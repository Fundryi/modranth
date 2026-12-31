use std::collections::HashSet;
use std::fs::{self, DirEntry, File};
use std::io::{self, BufReader, Read, Seek, Write};
use std::path::Path;
use std::sync::atomic::Ordering;
use std::thread;
use std::time::Duration;

use flate2::read::GzDecoder;
use serde_json::{Value, json};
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
const LEVEL_LIMIT: u64 = 64 * 1024 * 1024;
const PIECE: usize = 256 * 1024;
const RESERVE: u64 = 512 * 1024 * 1024;
const PER_FILE: u64 = 4096;
const TRIES: usize = 10;
const TRY_AGAIN: Duration = Duration::from_millis(500);
const BEGINNING: Duration = Duration::from_secs(60);

type Archive = ZipArchive<BufReader<File>>;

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

pub fn space(instance: &Path, world: &str) -> Result<Value, Trouble> {
    if !is_plain(world) {
        return Err(Trouble::Missing);
    }
    let saves = instance.join(SAVES);
    let mut bytes = 0;
    let mut folders = vec![saves.join(world)];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(folder)? {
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
    sweep(instance);
    let saves = instance.join(SAVES);
    let backup = instance.join(BACKUPS).join(file);
    if !is_plain(file) || !fs::symlink_metadata(&backup).is_ok_and(|found| found.is_file()) {
        return Err(Trouble::Missing);
    }
    let zip = BufReader::new(File::open(&backup)?);
    let mut zip = ZipArchive::new(zip).map_err(|error| broken(error, file))?;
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
    !name.contains(['\\', ':', '\0'])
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
    let depth = |name: &str| name.matches('/').count();
    let folders: Vec<(usize, &str)> = all
        .iter()
        .filter_map(|packed| {
            let folder = packed.name.strip_suffix(LEVEL)?;
            (folder.is_empty() || folder.ends_with('/')).then_some((depth(folder), folder))
        })
        .collect();
    let top = folders.iter().map(|(depth, _)| *depth).min();
    let mut highest = folders.iter().filter(|(depth, _)| Some(*depth) == top);
    let (Some((_, folder)), None) = (highest.next(), highest.next()) else {
        return Err(Trouble::NoWorld);
    };
    let folder = (*folder).to_owned();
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
        folder: folder
            .trim_end_matches('/')
            .rsplit('/')
            .next()
            .filter(|name| !name.is_empty())
            .map(str::to_owned),
        files,
    })
}

fn check(zip: &mut Archive, found: &Found, progress: &Progress) -> Result<(), Trouble> {
    for packed in &found.files {
        if packed.name == LEVEL {
            if packed.bytes > LEVEL_LIMIT {
                return Err(Trouble::Unreadable);
            }
            let mut level = Vec::new();
            copy(zip, packed, &mut level, progress)?;
            if !is_level(&level) {
                return Err(Trouble::Unreadable);
            }
        } else {
            copy(zip, packed, &mut io::sink(), progress)?;
        }
    }
    Ok(())
}

fn is_level(packed: &[u8]) -> bool {
    let mut level = Vec::new();
    GzDecoder::new(packed)
        .take(LEVEL_LIMIT)
        .read_to_end(&mut level)
        .is_ok()
        && level.windows(DATA_TAG.len()).any(|part| part == DATA_TAG)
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
    let wanted = wanted.trim_end_matches(['.', ' ']);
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
    let (base, first) = counted.unwrap_or((wanted, 0));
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
        count = count.saturating_add(1);
        name = format!("{base} ({count})");
    }
}

fn write_name(in_use: &mut File, name: &str) -> io::Result<()> {
    in_use.set_len(0)?;
    in_use.rewind()?;
    in_use.write_all(name.as_bytes())?;
    in_use.sync_all()
}

pub fn sweep(instance: &Path) {
    let Ok(entries) = fs::read_dir(instance.join(SAVES)) else {
        return;
    };
    for entry in entries.flatten() {
        let is_ours = entry.file_name().to_string_lossy().starts_with(UNFINISHED)
            && entry.file_type().is_ok_and(|kind| kind.is_dir());
        if !is_ours || is_beginning(&entry) {
            continue;
        }
        let is_in_use =
            File::open(entry.path().join(IN_USE)).is_ok_and(|in_use| in_use.try_lock().is_err());
        if !is_in_use {
            remove_folder(&entry.path());
        }
    }
}

fn is_beginning(folder: &DirEntry) -> bool {
    let is_young = folder
        .metadata()
        .and_then(|about| about.modified())
        .is_ok_and(|at| at.elapsed().is_ok_and(|age| age < BEGINNING));
    is_young && is_still_empty(&folder.path()).unwrap_or(false)
}

fn is_still_empty(folder: &Path) -> io::Result<bool> {
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if entry.file_name() != IN_USE || entry.metadata()?.len() > 0 {
            return Ok(false);
        }
    }
    Ok(true)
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
fn free_space(folder: &Path) -> io::Result<u64> {
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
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
