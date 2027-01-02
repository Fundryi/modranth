use std::collections::HashSet;
use std::fs::{self, DirEntry, File, FileType, Metadata};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::Ordering;
use std::thread;
use std::time::{Duration, UNIX_EPOCH};

use flate2::read::GzDecoder;
use serde_json::{Value, json};
use zip::ZipArchive;
use zip::result::ZipError;

use crate::job::Progress;
use crate::world_tools;

const BACKUPS: &str = "backups";
pub const SAVES: &str = "saves";
pub const LEVEL: &str = "level.dat";
pub const SESSION_LOCK: &str = "session.lock";
const UNFINISHED: &str = ".modranth-back-";
const IN_USE: &str = "in-use";
const DATA_TAG: &[u8] = b"\x0a\x00\x04Data";
pub const LEVEL_LIMIT: u64 = 64 * 1024 * 1024;
pub const PIECE: usize = 256 * 1024;
pub const RESERVE: u64 = 512 * 1024 * 1024;
pub const PER_FILE: u64 = 4096;
const TRIES: usize = 10;
const TRY_AGAIN: Duration = Duration::from_millis(500);
const NOT_ON_WINDOWS: &str = "<>\"|?*";
const BEGINNING: Duration = Duration::from_secs(60);
const KEPT_NOTE: Duration = Duration::from_secs(24 * 60 * 60);

pub type Archive<'a> = ZipArchive<BufReader<Watched<'a>>>;

pub struct Watched<'a> {
    file: File,
    progress: &'a Progress,
}

impl Read for Watched<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let read = self.file.read(buffer)?;
        self.progress.moved();
        Ok(read)
    }
}

impl Seek for Watched<'_> {
    fn seek(&mut self, to: SeekFrom) -> io::Result<u64> {
        self.file.seek(to)
    }
}

pub fn open_zip<'a>(zip: &Path, progress: &'a Progress) -> Result<Archive<'a>, ZipError> {
    let file = File::open(zip)?;
    ZipArchive::new(BufReader::new(Watched { file, progress }))
}

pub enum Trouble {
    Missing,
    InUse,
    Changed,
    TooBig,
    Damaged(String),
    NoWorld,
    Unreadable,
    Unsafe(String),
    NoSpace { needs: u64, free: u64 },
    System(String),
    Word(&'static str),
}

impl Trouble {
    pub fn told(self) -> Value {
        match self {
            Self::Missing => json!({"trouble": "missing"}),
            Self::InUse => json!({"trouble": "in-use"}),
            Self::Changed => json!({"trouble": "changed"}),
            Self::TooBig => json!({"trouble": "too-big"}),
            Self::Damaged(file) => json!({"trouble": "damaged", "about": file}),
            Self::NoWorld => json!({"trouble": "no-world"}),
            Self::Unreadable => json!({"trouble": "unreadable"}),
            Self::Unsafe(file) => json!({"trouble": "unsafe", "about": file}),
            Self::NoSpace { needs, free } => {
                json!({"trouble": "no-space", "needs": needs, "free": free})
            }
            Self::System(why) => json!({"trouble": "system", "about": why}),
            Self::Word(word) => json!({"trouble": word}),
        }
    }
}

impl From<io::Error> for Trouble {
    fn from(error: io::Error) -> Self {
        Self::System(error.to_string())
    }
}

pub struct Packed {
    at: usize,
    pub name: String,
    pub bytes: u64,
}

pub struct Found {
    pub folder: Option<String>,
    files: Vec<Packed>,
}

impl Found {
    pub fn bytes(&self) -> u64 {
        self.files
            .iter()
            .fold(0, |sum, packed| sum.saturating_add(packed.bytes))
    }

    pub fn ensure_space(&self, instance: &Path) -> Result<(), Trouble> {
        let extra = self.files.len() as u64 * PER_FILE;
        ensure_space(
            self.bytes().saturating_add(extra),
            free_space(&instance.join(SAVES))?,
        )
    }
}

pub fn place_of(instance: &Path, world: &str) -> Result<PathBuf, Trouble> {
    let mut parts = Path::new(world).components();
    let (Some(Component::Normal(_)), None) = (parts.next(), parts.next()) else {
        return Err(Trouble::Missing);
    };
    Ok(instance.join(SAVES).join(world))
}

pub fn walk<E: From<io::Error>>(
    folder: PathBuf,
    progress: &Progress,
    mut each: impl FnMut(&DirEntry, FileType) -> Result<(), E>,
) -> Result<(), E> {
    let mut folders = vec![folder];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder)? {
            progress.moved();
            let entry = entry?;
            let kind = entry.file_type()?;
            if kind.is_dir() {
                folders.push(entry.path());
            } else {
                each(&entry, kind)?;
            }
        }
    }
    Ok(())
}

pub fn space(instance: &Path, world: &str, progress: &Progress) -> Result<Value, Trouble> {
    let mut bytes = 0;
    walk(place_of(instance, world)?, progress, |entry, kind| {
        if kind.is_file() {
            bytes += entry.metadata()?.len() + PER_FILE;
        }
        Ok::<_, Trouble>(())
    })?;
    let backups = instance.join(BACKUPS);
    let place = if backups.exists() { &backups } else { instance };
    let free = free_space(place)?;
    ensure_space(bytes, free)?;
    Ok(json!({"free": free}))
}

pub struct Unfinished {
    folder: PathBuf,
    in_use: File,
    mark: Option<PathBuf>,
}

impl Unfinished {
    pub fn begin(instance: &Path, token: &str) -> io::Result<Self> {
        let folder = instance.join(SAVES).join(format!("{UNFINISHED}{token}"));
        fs::create_dir_all(&folder)?;
        let in_use = File::create_new(folder.join(IN_USE))?;
        in_use.lock()?;
        Ok(Self {
            folder,
            in_use,
            mark: None,
        })
    }

    pub fn tidy_up(self) {
        if self.mark.is_none_or(|mark| fs::remove_file(mark).is_ok()) {
            drop(self.in_use);
            remove_folder(&self.folder);
        }
    }
}

fn ours_in(place: &Path, folder: &Path) -> PathBuf {
    place.join(folder.file_name().unwrap_or_default())
}

pub fn restore(
    instance: &Path,
    file: &str,
    unfinished: &mut io::Result<Unfinished>,
    progress: &Progress,
) -> Result<Value, Trouble> {
    let unfinished = unfinished
        .as_mut()
        .map_err(|error| Trouble::System(error.to_string()))?;
    progress.wait_longer(true);
    sweep(instance, None);
    let backup = instance.join(BACKUPS).join(file);
    let about = fs::symlink_metadata(&backup)
        .ok()
        .filter(|about| is_plain(file) && about.is_file())
        .ok_or(Trouble::Missing)?;
    progress.wait_longer(is_far_away(&about));
    let mut zip = open_zip(&backup, progress).map_err(|error| broken(error, file))?;
    let found = find_world(&mut zip, file)?;
    found.ensure_space(instance)?;
    progress
        .all
        .store(found.bytes().saturating_mul(2), Ordering::Relaxed);
    check(&mut zip, &found, progress)?;
    make_world(instance, unfinished, progress, |world| {
        unpack(&mut zip, &found, world, progress)?;
        let wanted = found.folder.as_deref().unwrap_or_else(|| name_in(file));
        Ok((wanted.to_owned(), backed_up(instance)?))
    })
}

pub fn make_world(
    instance: &Path,
    unfinished: &mut Unfinished,
    progress: &Progress,
    make: impl FnOnce(&Path) -> Result<(String, HashSet<String>), Trouble>,
) -> Result<Value, Trouble> {
    let saves = instance.join(SAVES);
    let world = ours_in(&unfinished.folder, &unfinished.folder);
    let made = make(&world).and_then(|(wanted, backed_up)| {
        Ok(move_to_worlds(
            &world, &saves, &wanted, &backed_up, unfinished,
        )?)
    });
    if made.is_err() {
        progress.wait_longer(true);
        remove_folder(&world);
    }
    made.map(|world| told_of(&saves, &world))
}

pub fn is_plain(name: &str) -> bool {
    !name.is_empty() && !name.contains('/') && stays_inside(name)
}

fn stays_inside(name: &str) -> bool {
    !name.contains(['\\', '\0'])
        && !(cfg!(windows) && name.contains(':'))
        && name.split('/').all(|part| !["", ".", ".."].contains(&part))
}

fn is_usable(letter: char) -> bool {
    !cfg!(windows) || (letter >= ' ' && !NOT_ON_WINDOWS.contains(letter))
}

fn is_free_to_use(name: &str) -> bool {
    if !cfg!(windows) {
        return true;
    }
    let device = name.split('.').next().unwrap_or(name).trim_end();
    let device = device.to_ascii_uppercase();
    let is_numbered = ["COM", "LPT"].iter().any(|kind| {
        device.strip_prefix(kind).is_some_and(|number| {
            number.chars().count() == 1 && number.contains(|c| "123456789¹²³".contains(c))
        })
    });
    let is_device = ["CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"].contains(&device.as_str());
    !is_numbered && !is_device && !name.ends_with(['.', ' ']) && name.chars().all(is_usable)
}

pub fn broken(error: ZipError, file: &str) -> Trouble {
    match error {
        ZipError::Io(error) if error.raw_os_error().is_some() => error.into(),
        _ => Trouble::Damaged(file.to_owned()),
    }
}

fn find_world(zip: &mut Archive, file: &str) -> Result<Found, Trouble> {
    let all = packed_in(zip, file)?;
    let folder = place_of_world(all.iter().map(|packed| packed.name.as_str()))
        .ok_or(Trouble::NoWorld)?
        .to_owned();
    world_at(all, &folder)
}

pub fn packed_in(zip: &mut Archive, file: &str) -> Result<Vec<Packed>, Trouble> {
    let mut all = Vec::with_capacity(zip.len());
    for at in 0..zip.len() {
        let entry = zip.by_index_raw(at).map_err(|error| broken(error, file))?;
        let name = entry
            .name()
            .map_err(|error| broken(error, file))?
            .into_owned();
        if name.ends_with('/') {
            continue;
        }
        if entry.is_symlink() || entry.encrypted() || !stays_inside(&name) {
            return Err(Trouble::Unsafe(name));
        }
        all.push(Packed {
            at,
            bytes: entry.size(),
            name,
        });
    }
    Ok(all)
}

pub fn world_at(all: Vec<Packed>, folder: &str) -> Result<Found, Trouble> {
    let files: Vec<Packed> = all
        .into_iter()
        .filter_map(|packed| {
            let name = packed.name.strip_prefix(folder)?.to_owned();
            (name != SESSION_LOCK).then_some(Packed { name, ..packed })
        })
        .collect();
    if let Some(packed) = files
        .iter()
        .find(|packed| !packed.name.split('/').all(is_free_to_use))
    {
        return Err(Trouble::Unsafe(packed.name.clone()));
    }
    Ok(Found {
        folder: last_folder(folder).map(str::to_owned),
        files,
    })
}

pub fn places_of_worlds<'a>(names: impl Iterator<Item = &'a str>) -> impl Iterator<Item = &'a str> {
    names
        .filter_map(|name| name.strip_suffix(LEVEL))
        .filter(|folder| folder.is_empty() || folder.ends_with('/'))
}

fn place_of_world<'a>(names: impl Iterator<Item = &'a str>) -> Option<&'a str> {
    let depth = |folder: &str| folder.matches('/').count();
    let folders: Vec<&str> = places_of_worlds(names).collect();
    let top = folders.iter().map(|folder| depth(folder)).min()?;
    let mut highest = folders.into_iter().filter(|folder| depth(folder) == top);
    let folder = highest.next()?;
    highest.next().is_none().then_some(folder)
}

pub fn last_folder(path: &str) -> Option<&str> {
    let name = path.trim_end_matches('/').rsplit('/').next()?;
    (!name.is_empty()).then_some(name)
}

pub fn entries(folder: &Path) -> io::Result<Vec<DirEntry>> {
    match fs::read_dir(folder) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        entries => entries?.collect(),
    }
}

pub fn list(instance: &Path, known: &HashSet<&str>, progress: &Progress) -> io::Result<Value> {
    let folders: Vec<String> = entries(&instance.join(SAVES))?
        .into_iter()
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()) || entry.path().is_dir())
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .filter(|name| !name.starts_with(UNFINISHED))
        .collect();
    let mut files = Vec::new();
    for entry in entries(&instance.join(BACKUPS))? {
        let file = entry.file_name().to_string_lossy().into_owned();
        let Ok(about) = entry.metadata() else {
            continue;
        };
        if !about.is_file() || !file.to_ascii_lowercase().ends_with(".zip") {
            continue;
        }
        let changed = about.modified().ok();
        let changed = changed.and_then(|at| at.duration_since(UNIX_EPOCH).ok());
        let (size, at) = (about.len(), changed.unwrap_or_default().as_millis());
        let mut told = json!({"file": file, "size": size, "at": at as u64});
        let is_known = known.contains(format!("{file}\n{size}\n{at}").as_str());
        if !is_known
            && !is_far_away(&about)
            && let Some(inside) = look_inside(&entry.path(), progress)
        {
            told["inside"] = inside;
        }
        files.push(told);
    }
    Ok(json!({"files": files, "folders": folders}))
}

fn look_inside(backup: &Path, progress: &Progress) -> Option<Value> {
    let mut zip = open_zip(backup, progress).ok()?;
    let names = zip.file_names().collect::<Result<Vec<_>, _>>().ok()?;
    let place = place_of_world(names.iter().map(|name| name.as_ref()))?.to_owned();
    let level = zip.by_name(&format!("{place}{LEVEL}")).ok();
    let name = level
        .and_then(read_level)
        .and_then(|level| name_of_level(&level));
    Some(json!({"folder": last_folder(&place).unwrap_or_default(), "name": name}))
}

pub fn check(zip: &mut Archive, found: &Found, progress: &Progress) -> Result<(), Trouble> {
    let mut piece = vec![0; PIECE];
    for packed in &found.files {
        if packed.name == LEVEL {
            if packed.bytes > LEVEL_LIMIT {
                return Err(Trouble::Unreadable);
            }
            let mut level = Vec::new();
            copy(zip, packed, &mut level, &mut piece, progress)?;
            if read_level(&level[..]).is_none() {
                return Err(Trouble::Unreadable);
            }
        } else {
            copy(zip, packed, &mut io::sink(), &mut piece, progress)?;
        }
    }
    Ok(())
}

pub fn unzipped(packed: impl Read) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    GzDecoder::new(packed)
        .take(LEVEL_LIMIT)
        .read_to_end(&mut bytes)
        .ok()?;
    Some(bytes)
}

pub fn read_level(packed: impl Read) -> Option<Vec<u8>> {
    unzipped(packed).filter(|level| find(level, DATA_TAG).is_some())
}

fn find(level: &[u8], tag: &[u8]) -> Option<usize> {
    level.windows(tag.len()).position(|part| part == tag)
}

pub fn name_of_level(level: &[u8]) -> Option<String> {
    from_java(world_tools::name_in(level)?)
}

pub fn from_java(text: &[u8]) -> Option<String> {
    let mut letters = Vec::with_capacity(text.len());
    let mut bytes = text.iter().map(|byte| u16::from(*byte));
    while let Some(first) = bytes.next() {
        let mut next = || bytes.next().map(|byte| byte & 0x3f);
        letters.push(match first {
            0..=0x7f => first,
            0xc0..=0xdf => (first & 0x1f) << 6 | next()?,
            0xe0..=0xef => (first & 0x0f) << 12 | next()? << 6 | next()?,
            _ => return None,
        });
    }
    String::from_utf16(&letters).ok()
}

fn copy(
    zip: &mut Archive,
    packed: &Packed,
    to: &mut impl Write,
    piece: &mut [u8],
    progress: &Progress,
) -> Result<(), Trouble> {
    let mut from = zip
        .by_index(packed.at)
        .map_err(|error| broken(error, &packed.name))?;
    let mut bytes = 0;
    loop {
        let read = from
            .read(piece)
            .map_err(|error| broken(error.into(), &packed.name))?;
        if read == 0 {
            break;
        }
        bytes += read as u64;
        if bytes > packed.bytes {
            break;
        }
        to.write_all(&piece[..read])?;
        progress.add(read);
    }
    if bytes == packed.bytes {
        Ok(())
    } else {
        Err(Trouble::Damaged(packed.name.clone()))
    }
}

pub fn unpack(
    zip: &mut Archive,
    found: &Found,
    world: &Path,
    progress: &Progress,
) -> Result<(), Trouble> {
    let mut piece = vec![0; PIECE];
    for packed in &found.files {
        let path = world.join(&packed.name);
        if let Some(folder) = path.parent() {
            fs::create_dir_all(folder)?;
        }
        let mut file = File::create_new(&path)?;
        copy(zip, packed, &mut file, &mut piece, progress)?;
        file.sync_all()?;
    }
    Ok(())
}

fn name_in(backup: &str) -> &str {
    const DATE: &str = "2026-12-31_23-59-59_";
    let name = backup
        .rsplit_once('.')
        .map_or(backup, |(name, _ending)| name);
    let is_dated = name.len() > DATE.len()
        && name.bytes().zip(DATE.bytes()).all(|(is, like)| {
            if like.is_ascii_digit() {
                is.is_ascii_digit()
            } else {
                is == like
            }
        });
    if is_dated { &name[DATE.len()..] } else { name }
}

pub fn backed_up(instance: &Path) -> io::Result<HashSet<String>> {
    Ok(entries(&instance.join(BACKUPS))?
        .iter()
        .map(|entry| name_in(&entry.file_name().to_string_lossy()).to_lowercase())
        .collect())
}

pub fn usable(wanted: &str) -> String {
    let usable = wanted.replace(|letter| !is_usable(letter), "_");
    match usable
        .trim_start_matches(UNFINISHED)
        .trim_end_matches(['.', ' '])
    {
        "" => "World".to_owned(),
        name if is_free_to_use(name) => name.to_owned(),
        name => format!("_{name}_"),
    }
}

fn move_to_worlds(
    world: &Path,
    saves: &Path,
    wanted: &str,
    backed_up: &HashSet<String>,
    unfinished: &mut Unfinished,
) -> io::Result<String> {
    File::create_new(ours_in(world, &unfinished.folder))?.sync_all()?;
    let wanted = usable(wanted);
    let counted = wanted
        .strip_suffix(')')
        .and_then(|name| name.rsplit_once(" ("))
        .and_then(|(name, count)| Some((name, count.parse::<u32>().ok()?)));
    let (base, first) = counted.map_or((wanted.as_str(), 0), |(base, count)| {
        (base, u64::from(count))
    });
    let mut tries = 0;
    let mut name = wanted.clone();
    let mut count = first;
    loop {
        let to = saves.join(&name);
        let is_taken = fs::symlink_metadata(&to).is_ok()
            || (count > first && backed_up.contains(&name.to_lowercase()));
        if !is_taken {
            write_note(&mut unfinished.in_use, &name)?;
            match fs::rename(world, &to) {
                Ok(()) => {
                    unfinished.mark = Some(ours_in(&to, &unfinished.folder));
                    return Ok(name);
                }
                Err(_) if fs::symlink_metadata(&to).is_ok() => {}
                Err(error) if tries == TRIES => return Err(error),
                Err(_) => {
                    tries += 1;
                    thread::sleep(TRY_AGAIN);
                    continue;
                }
            }
        }
        count += 1;
        name = format!("{base} ({count})");
    }
}

fn write_note(in_use: &mut File, note: &str) -> io::Result<()> {
    in_use.set_len(0)?;
    in_use.rewind()?;
    in_use.write_all(note.as_bytes())?;
    in_use.sync_all()
}

pub fn ended(instance: &Path, question: &Path, token: &str) -> Value {
    let is_gone = |error: &io::Error| error.kind() == io::ErrorKind::NotFound;
    let busy = json!({"busy": true});
    let is_claimed = fs::remove_file(question).map_or_else(|error| is_gone(&error), |()| true);
    let saves = instance.join(SAVES);
    let folder = saves.join(format!("{UNFINISHED}{token}"));
    let mut in_use = match File::open(folder.join(IN_USE)) {
        Ok(in_use) if in_use.try_lock().is_ok() => in_use,
        Err(error) if is_claimed && is_gone(&error) => return json!({"rest": folder.exists()}),
        _ => return busy,
    };
    let mut world = String::new();
    if in_use.read_to_string(&mut world).is_err() {
        return busy;
    }
    if ours_in(&saves.join(&world), &folder).is_file() {
        return told_of(&saves, &world);
    }
    remove_folder(&ours_in(&folder, &folder));
    json!({"rest": true})
}

fn told_of(saves: &Path, world: &str) -> Value {
    let level = File::open(saves.join(world).join(LEVEL)).ok();
    let name = level
        .and_then(read_level)
        .and_then(|level| name_of_level(&level));
    json!({"world": world, "name": name})
}

pub fn sweep(instance: &Path, ended: Option<&str>) {
    let Ok(entries) = fs::read_dir(instance.join(SAVES)) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(token) = name.to_str().and_then(|name| name.strip_prefix(UNFINISHED)) else {
            continue;
        };
        let folder = entry.path();
        let is_folder = entry.file_type().is_ok_and(|kind| kind.is_dir());
        let is_ended = ended == Some(token);
        if !is_folder || !is_left_over(&folder, is_ended).unwrap_or(false) {
            continue;
        }
        let world = match fs::read_to_string(folder.join(IN_USE)) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => String::new(),
            Err(_) => continue,
            Ok(world) => world,
        };
        let mark = ours_in(&instance.join(SAVES).join(world), &folder);
        if !mark.is_file() || fs::remove_file(mark).is_ok() {
            remove_folder(&folder);
        }
    }
}

fn is_left_over(folder: &Path, is_ended: bool) -> io::Result<bool> {
    let mut has_files = false;
    let mut note = None;
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        if kind.is_dir() && Some(entry.file_name().as_os_str()) == folder.file_name() {
            has_files = true;
        } else if kind.is_file() && entry.file_name() == IN_USE {
            note = Some(File::open(entry.path())?);
        } else {
            return Ok(false);
        }
    }
    if note.as_ref().is_some_and(|note| note.try_lock().is_err()) {
        return Ok(false);
    }
    let kept_for = match &note {
        Some(_) if has_files || is_ended => return Ok(true),
        Some(note) if note.metadata()?.len() > 0 => KEPT_NOTE,
        _ => BEGINNING,
    };
    let changed = fs::metadata(folder)?.modified()?;
    Ok(changed.elapsed().is_ok_and(|age| age >= kept_for))
}

pub fn remove_folder(folder: &Path) {
    for _ in 0..TRIES {
        if fs::remove_dir_all(folder).is_ok() || fs::symlink_metadata(folder).is_err() {
            return;
        }
        thread::sleep(TRY_AGAIN);
    }
}

pub fn ensure_space(bytes: u64, free: u64) -> Result<(), Trouble> {
    let needs = bytes.saturating_add(RESERVE);
    if free < needs {
        return Err(Trouble::NoSpace { needs, free });
    }
    Ok(())
}

#[cfg(windows)]
fn is_far_away(about: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    use windows_sys::Win32::Storage::FileSystem::{
        FILE_ATTRIBUTE_OFFLINE, FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS, FILE_ATTRIBUTE_RECALL_ON_OPEN,
    };
    const FAR_AWAY: u32 = FILE_ATTRIBUTE_OFFLINE
        | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS
        | FILE_ATTRIBUTE_RECALL_ON_OPEN;
    about.file_attributes() & FAR_AWAY != 0
}

#[cfg(target_os = "macos")]
fn is_far_away(about: &Metadata) -> bool {
    use std::os::macos::fs::MetadataExt;
    const DATALESS: u32 = 0x4000_0000;
    about.st_flags() & DATALESS != 0
}

#[cfg(not(any(windows, target_os = "macos")))]
fn is_far_away(_about: &Metadata) -> bool {
    false
}

#[cfg(windows)]
pub fn free_space(folder: &Path) -> io::Result<u64> {
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let folder = folder.canonicalize().unwrap_or_else(|_| folder.to_owned());
    let folder = crate::platform::wide(folder.join(""));
    let mut free = 0;
    let is_known = unsafe {
        GetDiskFreeSpaceExW(
            folder.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if is_known == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(free)
}

#[cfg(unix)]
#[allow(clippy::unnecessary_cast)]
pub fn free_space(folder: &Path) -> io::Result<u64> {
    use std::os::unix::ffi::OsStrExt;
    let folder = std::ffi::CString::new(folder.as_os_str().as_bytes())?;
    unsafe {
        let mut found: libc::statvfs = std::mem::zeroed();
        if libc::statvfs(folder.as_ptr(), &mut found) != 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(found.f_bavail as u64 * found.f_frsize as u64)
    }
}
