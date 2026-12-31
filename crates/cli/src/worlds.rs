use std::collections::HashSet;
use std::fs::{self, File, Metadata};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Component, Path};
use std::sync::atomic::Ordering;
use std::thread;
use std::time::Duration;

use flate2::read::GzDecoder;
use serde_json::{Map, Value, json};
use zip::ZipArchive;
use zip::result::ZipError;

use crate::job::Progress;

const BACKUPS: &str = "backups";
const SAVES: &str = "saves";
const LEVEL: &str = "level.dat";
const SESSION_LOCK: &str = "session.lock";
const UNFINISHED: &str = ".modranth-back-";
const IN_USE: &str = "in-use";
const DATA_TAG: &[u8] = b"\x0a\x00\x04Data";
const NAME_TAG: &[u8] = b"\x08\x00\x09LevelName";
const LEVEL_LIMIT: u64 = 64 * 1024 * 1024;
const PIECE: usize = 256 * 1024;
const RESERVE: u64 = 512 * 1024 * 1024;
const PER_FILE: u64 = 4096;
const TRIES: usize = 10;
const TRY_AGAIN: Duration = Duration::from_millis(500);
const BEGINNING: Duration = Duration::from_secs(60);
const KEPT_NOTE: Duration = Duration::from_secs(24 * 60 * 60);

type Archive<'a> = ZipArchive<BufReader<Watched<'a>>>;

struct Watched<'a> {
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

fn open_zip<'a>(zip: &Path, progress: &'a Progress) -> Result<Archive<'a>, ZipError> {
    let file = File::open(zip)?;
    ZipArchive::new(BufReader::new(Watched { file, progress }))
}

pub enum Trouble {
    Missing,
    Damaged(String),
    NoWorld,
    Unreadable,
    Unsafe(String),
    NoSpace { needs: u64, free: u64 },
    System(String),
}

impl Trouble {
    pub fn told(self) -> Value {
        match self {
            Self::Missing => json!({"trouble": "missing"}),
            Self::Damaged(file) => json!({"trouble": "damaged", "about": file}),
            Self::NoWorld => json!({"trouble": "no-world"}),
            Self::Unreadable => json!({"trouble": "unreadable"}),
            Self::Unsafe(file) => json!({"trouble": "unsafe", "about": file}),
            Self::NoSpace { needs, free } => {
                json!({"trouble": "no-space", "needs": needs, "free": free})
            }
            Self::System(why) => json!({"trouble": "system", "about": why}),
        }
    }
}

impl From<io::Error> for Trouble {
    fn from(error: io::Error) -> Self {
        Self::System(error.to_string())
    }
}

struct Packed {
    at: usize,
    name: String,
    bytes: u64,
}

struct Found {
    folder: Option<String>,
    files: Vec<Packed>,
}

pub fn space(instance: &Path, world: &str, progress: &Progress) -> Result<Value, Trouble> {
    let mut parts = Path::new(world).components();
    let (Some(Component::Normal(_)), None) = (parts.next(), parts.next()) else {
        return Err(Trouble::Missing);
    };
    let saves = instance.join(SAVES);
    let mut bytes = 0;
    let mut folders = vec![saves.join(world)];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder)? {
            progress.moved();
            let entry = entry?;
            let kind = entry.file_type()?;
            if kind.is_dir() {
                folders.push(entry.path());
            } else if kind.is_file() {
                bytes += entry.metadata()?.len() + PER_FILE;
            }
        }
    }
    let backups = instance.join(BACKUPS);
    let place = if backups.exists() { &backups } else { instance };
    let free = free_space(place)?;
    ensure_space(bytes, free)?;
    Ok(json!({"free": free}))
}

pub fn restore(
    instance: &Path,
    file: &str,
    token: &str,
    progress: &Progress,
) -> Result<Value, Trouble> {
    progress.wait_longer(true);
    sweep(instance, None);
    let saves = instance.join(SAVES);
    let backup = instance.join(BACKUPS).join(file);
    let about = fs::symlink_metadata(&backup)
        .ok()
        .filter(|about| is_plain(file) && about.is_file())
        .ok_or(Trouble::Missing)?;
    progress.wait_longer(is_far_away(&about));
    let mut zip = open_zip(&backup, progress).map_err(|error| broken(error, file))?;
    let found = find_world(&mut zip, file)?;
    let bytes = found
        .files
        .iter()
        .fold(0u64, |sum, packed| sum.saturating_add(packed.bytes));
    let place = if saves.exists() { &saves } else { instance };
    ensure_space(
        bytes.saturating_add(found.files.len() as u64 * PER_FILE),
        free_space(place)?,
    )?;
    progress
        .all
        .store(bytes.saturating_mul(2), Ordering::Relaxed);
    check(&mut zip, &found, progress)?;
    fs::create_dir_all(&saves)?;
    let unfinished = saves.join(format!("{UNFINISHED}{token}"));
    fs::create_dir(&unfinished)?;
    let made = File::create_new(unfinished.join(IN_USE))
        .and_then(|in_use| in_use.lock().map(|()| in_use))
        .map_err(Trouble::from)
        .and_then(|mut in_use| {
            let world = unfinished.join(format!("{UNFINISHED}{token}"));
            unpack(&mut zip, &found, &world, progress)?;
            let wanted = found.folder.as_deref().unwrap_or_else(|| name_in(file));
            let backed_up = backed_up(instance)?;
            Ok(move_to_worlds(
                &world,
                &saves,
                wanted,
                &backed_up,
                &mut in_use,
            )?)
        });
    if made.is_err() {
        remove_folder(&unfinished);
    }
    made.map(|world| json!({"world": world}))
}

pub fn is_plain(name: &str) -> bool {
    !name.is_empty() && !name.contains('/') && stays_inside(name)
}

fn stays_inside(name: &str) -> bool {
    !name.contains(['\\', '\0'])
        && !(cfg!(windows) && name.contains(':'))
        && name.split('/').all(|part| !["", ".", ".."].contains(&part))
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
    !is_numbered && !is_device && !name.ends_with(['.', ' '])
}

fn broken(error: ZipError, file: &str) -> Trouble {
    match error {
        ZipError::Io(error) if error.raw_os_error().is_some() => error.into(),
        _ => Trouble::Damaged(file.to_owned()),
    }
}

fn find_world(zip: &mut Archive, file: &str) -> Result<Found, Trouble> {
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
    let folder = place_of_world(all.iter().map(|packed| packed.name.as_str()))
        .ok_or(Trouble::NoWorld)?
        .to_owned();
    let files: Vec<Packed> = all
        .into_iter()
        .filter_map(|packed| {
            let name = packed.name.strip_prefix(&folder)?.to_owned();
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
        folder: last_folder(&folder).map(str::to_owned),
        files,
    })
}

fn place_of_world<'a>(names: impl Iterator<Item = &'a str>) -> Option<&'a str> {
    let depth = |folder: &str| folder.matches('/').count();
    let folders: Vec<&str> = names
        .filter_map(|name| name.strip_suffix(LEVEL))
        .filter(|folder| folder.is_empty() || folder.ends_with('/'))
        .collect();
    let top = folders.iter().map(|folder| depth(folder)).min()?;
    let mut highest = folders.into_iter().filter(|folder| depth(folder) == top);
    let folder = highest.next()?;
    highest.next().is_none().then_some(folder)
}

fn last_folder(path: &str) -> Option<&str> {
    let name = path.trim_end_matches('/').rsplit('/').next()?;
    (!name.is_empty()).then_some(name)
}

pub fn whose<'a>(
    instance: &Path,
    files: impl Iterator<Item = &'a str>,
    progress: &Progress,
) -> Map<String, Value> {
    let backups = instance.join(BACKUPS);
    let look = |file: &str| {
        let backup = backups.join(file);
        let about = fs::symlink_metadata(&backup).ok()?;
        if !is_plain(file) || !about.is_file() || is_far_away(&about) {
            return None;
        }
        let mut zip = open_zip(&backup, progress).ok()?;
        let names = zip.file_names().collect::<Result<Vec<_>, _>>().ok()?;
        let place = place_of_world(names.iter().map(|name| name.as_ref()))?.to_owned();
        let folder = last_folder(&place)?.to_owned();
        let name = zip
            .by_name(&format!("{place}{LEVEL}"))
            .ok()
            .and_then(|level| read_level(level))
            .and_then(|level| name_of_level(&level));
        Some(json!({"folder": folder, "name": name}))
    };
    files
        .filter_map(|file| Some((file.to_owned(), look(file)?)))
        .collect()
}

fn check(zip: &mut Archive, found: &Found, progress: &Progress) -> Result<(), Trouble> {
    for packed in &found.files {
        if packed.name == LEVEL {
            if packed.bytes > LEVEL_LIMIT {
                return Err(Trouble::Unreadable);
            }
            let mut level = Vec::new();
            copy(zip, packed, &mut level, progress)?;
            if read_level(&level[..]).is_none() {
                return Err(Trouble::Unreadable);
            }
        } else {
            copy(zip, packed, &mut io::sink(), progress)?;
        }
    }
    Ok(())
}

fn read_level(packed: impl Read) -> Option<Vec<u8>> {
    let mut level = Vec::new();
    GzDecoder::new(packed)
        .take(LEVEL_LIMIT)
        .read_to_end(&mut level)
        .ok()?;
    find(&level, DATA_TAG).map(|_| level)
}

fn find(level: &[u8], tag: &[u8]) -> Option<usize> {
    level.windows(tag.len()).position(|part| part == tag)
}

fn name_of_level(level: &[u8]) -> Option<String> {
    let (length, rest) = level
        .get(find(level, NAME_TAG)? + NAME_TAG.len()..)?
        .split_first_chunk::<2>()?;
    let name = rest.get(..u16::from_be_bytes(*length).into())?;
    String::from_utf8(name.to_vec()).ok()
}

fn copy(
    zip: &mut Archive,
    packed: &Packed,
    to: &mut impl Write,
    progress: &Progress,
) -> Result<(), Trouble> {
    let mut from = zip
        .by_index(packed.at)
        .map_err(|error| broken(error, &packed.name))?;
    let mut piece = vec![0; PIECE];
    let mut bytes = 0;
    loop {
        let read = from.read(&mut piece).map_err(|error| {
            if error.raw_os_error().is_some() {
                error.into()
            } else {
                Trouble::Damaged(packed.name.clone())
            }
        })?;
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

fn unpack(
    zip: &mut Archive,
    found: &Found,
    world: &Path,
    progress: &Progress,
) -> Result<(), Trouble> {
    for packed in &found.files {
        let path = world.join(&packed.name);
        if let Some(folder) = path.parent() {
            fs::create_dir_all(folder)?;
        }
        let mut file = File::create_new(&path)?;
        copy(zip, packed, &mut file, progress)?;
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

fn backed_up(instance: &Path) -> io::Result<HashSet<String>> {
    fs::read_dir(instance.join(BACKUPS))?
        .map(|entry| Ok(name_in(&entry?.file_name().to_string_lossy()).to_lowercase()))
        .collect()
}

fn move_to_worlds(
    world: &Path,
    saves: &Path,
    wanted: &str,
    backed_up: &HashSet<String>,
    in_use: &mut File,
) -> io::Result<String> {
    let wanted = wanted
        .trim_start_matches(UNFINISHED)
        .trim_end_matches(['.', ' ']);
    let safe = format!("_{wanted}_");
    let wanted = match wanted {
        "" => "World",
        name if is_free_to_use(name) => name,
        _ => &safe,
    };
    let counted = wanted
        .strip_suffix(')')
        .and_then(|name| name.rsplit_once(" ("))
        .and_then(|(name, count)| Some((name, count.parse::<u32>().ok()?)));
    let (base, first) = counted.map_or((wanted, 0), |(base, count)| (base, u64::from(count)));
    let mut tries = 0;
    let mut name = wanted.to_owned();
    let mut count = first;
    loop {
        let to = saves.join(&name);
        let is_taken = fs::symlink_metadata(&to).is_ok()
            || (count > first && backed_up.contains(&name.to_lowercase()));
        if !is_taken {
            write_name(in_use, &name)?;
            match fs::rename(world, &to) {
                Ok(()) => return Ok(name),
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

fn write_name(in_use: &mut File, name: &str) -> io::Result<()> {
    in_use.set_len(0)?;
    in_use.rewind()?;
    in_use.write_all(name.as_bytes())?;
    in_use.sync_all()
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
        let is_folder = entry.file_type().is_ok_and(|kind| kind.is_dir());
        let is_ended = ended == Some(token);
        if is_folder && is_left_over(&entry.path(), is_ended).unwrap_or(false) {
            remove_folder(&entry.path());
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
    if has_files || is_ended {
        return Ok(true);
    }
    let names_a_world = match &note {
        Some(note) => note.metadata()?.len() > 0,
        None => false,
    };
    let kept_for = if names_a_world { KEPT_NOTE } else { BEGINNING };
    let changed = fs::metadata(folder)?.modified()?;
    Ok(changed.elapsed().is_ok_and(|age| age >= kept_for))
}

fn remove_folder(folder: &Path) {
    for _ in 0..TRIES {
        if fs::remove_dir_all(folder).is_ok() || fs::symlink_metadata(folder).is_err() {
            return;
        }
        thread::sleep(TRY_AGAIN);
    }
}

fn ensure_space(bytes: u64, free: u64) -> Result<(), Trouble> {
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
fn free_space(folder: &Path) -> io::Result<u64> {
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
fn free_space(folder: &Path) -> io::Result<u64> {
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
