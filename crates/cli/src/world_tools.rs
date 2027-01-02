use std::collections::HashSet;
use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::ops::Range;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use flate2::Compression;
use flate2::write::GzEncoder;
use serde_json::{Map, Value, json};

use crate::job::Progress;
use crate::worlds::{
    self, Archive, LEVEL, PER_FILE, PIECE, SAVES, SESSION_LOCK, Trouble, Unfinished,
};

const SETTINGS: &str = "data/minecraft/world_gen_settings.dat";
const LEVEL_NAME: [&str; 2] = ["Data", "LevelName"];
const LONG: u8 = 4;
const TEXT: u8 = 8;
const COMPOUND: u8 = 10;
const DEEPEST: usize = 512;
const COUNTING: Duration = Duration::from_secs(1);
const LOCK_TRIES: usize = 10;
const TRY_AGAIN: Duration = Duration::from_millis(100);
const LONGEST_NAME: usize = 200;
const LONGEST_COUNT: usize = 3;
const REPLACED_IN_BACKUPS: &str = "/\n\r\t\0\u{c}`?*\\<>|\":.";
const MOST_FILES: usize = 500_000;
const MOST_WORLDS: usize = 100;
const BOMB_FROM: u64 = 1024 * 1024 * 1024;
const BOMB_RATIO: u64 = 100;

pub fn work(
    instance: &Path,
    question: &Value,
    unfinished: Option<&mut io::Result<Unfinished>>,
    progress: &Progress,
) -> Value {
    progress.wait_longer(true);
    let answer = match (question["do"].as_str(), unfinished) {
        (Some("world-info"), _) => info(instance, question, progress),
        (Some(job), Some(Ok(unfinished))) => {
            worlds::sweep(instance, None);
            if job == "world-copy" {
                copy(instance, question, unfinished, progress)
            } else {
                import(instance, question, unfinished, progress)
            }
        }
        (_, Some(Err(error))) => Err(Trouble::System(error.to_string())),
        _ => Err(Trouble::Missing),
    };
    answer.unwrap_or_else(Trouble::told)
}

struct Nbt<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Nbt<'a> {
    fn take(&mut self, count: usize) -> Option<&'a [u8]> {
        let end = self.at.checked_add(count)?;
        let taken = self.bytes.get(self.at..end)?;
        self.at = end;
        Some(taken)
    }

    fn kind(&mut self) -> Option<u8> {
        self.take(1)?.first().copied()
    }

    fn count(&mut self) -> Option<usize> {
        let count = i32::from_be_bytes(self.take(4)?.try_into().ok()?);
        usize::try_from(count.max(0)).ok()
    }

    fn text(&mut self) -> Option<&'a [u8]> {
        let length = u16::from_be_bytes(self.take(2)?.try_into().ok()?);
        self.take(length.into())
    }

    fn skip(&mut self, kind: u8, depth: usize) -> Option<()> {
        let size = match kind {
            1 => 1,
            2 => 2,
            3 | 5 => 4,
            LONG | 6 => 8,
            7 => self.count()?,
            TEXT => return self.text().map(|_| ()),
            9 => {
                let kind = self.kind()?;
                for _ in 0..self.count()? {
                    self.skip(kind, depth.checked_sub(1)?)?;
                }
                0
            }
            COMPOUND => {
                loop {
                    let kind = self.kind()?;
                    if kind == 0 {
                        break;
                    }
                    self.text()?;
                    self.skip(kind, depth.checked_sub(1)?)?;
                }
                0
            }
            11 => self.count()?.checked_mul(4)?,
            12 => self.count()?.checked_mul(8)?,
            _ => return None,
        };
        self.take(size).map(|_| ())
    }
}

fn find(bytes: &[u8], path: &[&str], wanted: u8) -> Option<Range<usize>> {
    let mut nbt = Nbt { bytes, at: 0 };
    if nbt.kind()? != COMPOUND {
        return None;
    }
    nbt.text()?;
    for (at, name) in path.iter().enumerate() {
        let wanted = if at + 1 == path.len() {
            wanted
        } else {
            COMPOUND
        };
        loop {
            let kind = nbt.kind()?;
            if kind == 0 {
                return None;
            }
            if nbt.text()? == name.as_bytes() {
                if kind != wanted {
                    return None;
                }
                break;
            }
            nbt.skip(kind, DEEPEST)?;
        }
    }
    let start = nbt.at;
    nbt.skip(wanted, DEEPEST)?;
    Some(start..nbt.at)
}

fn seed_of(world: &Path) -> Option<String> {
    let read = |file: &str| worlds::unzipped(File::open(world.join(file)).ok()?);
    let long = |bytes: &[u8], path: &[&str]| {
        let seed = bytes.get(find(bytes, path, LONG)?)?;
        Some(i64::from_be_bytes(seed.try_into().ok()?).to_string())
    };
    let level = read(LEVEL)?;
    long(&level, &["Data", "WorldGenSettings", "seed"])
        .or_else(|| long(&level, &["Data", "RandomSeed"]))
        .or_else(|| long(&read(SETTINGS)?, &["data", "seed"]))
}

fn info(instance: &Path, question: &Value, progress: &Progress) -> Result<Value, Trouble> {
    worlds::sweep(instance, None);
    if let Some(world) = question["copy"].as_str() {
        return before_copy(instance, world, progress);
    }
    let asked = question["worlds"].as_array().ok_or(Trouble::Missing)?;
    let mut told = Map::new();
    for world in asked.iter().filter_map(Value::as_str) {
        let seed = worlds::place_of(instance, world)
            .ok()
            .and_then(|world| seed_of(&world));
        progress.moved();
        told.insert(world.to_owned(), json!({"seed": seed}));
    }
    let begun = Instant::now();
    for (world, told) in &mut told {
        if begun.elapsed() > COUNTING {
            break;
        }
        told["size"] = json!(size_of(instance, world, progress).ok());
    }
    Ok(json!({"worlds": told}))
}

fn size_of(instance: &Path, world: &str, progress: &Progress) -> Result<u64, Trouble> {
    let mut bytes = 0;
    worlds::walk(worlds::place_of(instance, world)?, progress, |entry, _| {
        bytes += entry.metadata()?.len();
        Ok::<_, Trouble>(())
    })?;
    Ok(bytes)
}

fn before_copy(instance: &Path, world: &str, progress: &Progress) -> Result<Value, Trouble> {
    let from = worlds::place_of(instance, world)?;
    let files = files_of(&from, progress)?;
    let free = ensure_space(instance, &files)?;
    let level = File::open(from.join(LEVEL)).ok();
    let level = level
        .and_then(worlds::read_level)
        .ok_or(Trouble::Unreadable)?;
    let (folder, name) = numbered(instance, world, &level, 2)?;
    let name = name.and_then(|name| worlds::from_java(&name));
    Ok(json!({"size": size(&files), "free": free, "name": name.unwrap_or(folder)}))
}

#[derive(PartialEq, Eq, Hash)]
struct Seen {
    path: PathBuf,
    bytes: u64,
    changed: Option<SystemTime>,
}

fn size(files: &HashSet<Seen>) -> u64 {
    files.iter().map(|file| file.bytes).sum()
}

fn ensure_space(instance: &Path, files: &HashSet<Seen>) -> Result<u64, Trouble> {
    let free = worlds::free_space(&instance.join(SAVES))?;
    worlds::ensure_space(size(files) + files.len() as u64 * PER_FILE, free)?;
    Ok(free)
}

fn files_of(world: &Path, progress: &Progress) -> Result<HashSet<Seen>, Trouble> {
    let mut files = HashSet::new();
    let lock = world.join(SESSION_LOCK);
    worlds::walk(world.to_owned(), progress, |entry, kind| {
        let path = entry.path();
        if path == lock {
            return Ok(());
        }
        let path = path.strip_prefix(world).unwrap_or(&path).to_owned();
        if !kind.is_file() {
            return Err(Trouble::Unsafe(path.to_string_lossy().into_owned()));
        }
        let about = fs::symlink_metadata(entry.path())?;
        files.insert(Seen {
            path,
            bytes: about.len(),
            changed: about.modified().ok(),
        });
        Ok(())
    })?;
    Ok(files)
}

fn keep_closed(world: &Path) -> Result<Option<File>, Trouble> {
    let lock = match File::open(world.join(SESSION_LOCK)) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        lock => lock?,
    };
    for _ in 0..LOCK_TRIES {
        if is_held(&lock)? {
            return Ok(Some(lock));
        }
        thread::sleep(TRY_AGAIN);
    }
    Err(Trouble::InUse)
}

pub fn is_open(world: &Path) -> bool {
    let lock = File::open(world.join(SESSION_LOCK));
    lock.is_ok_and(|lock| matches!(is_held(&lock), Ok(false)))
}

#[cfg(windows)]
fn is_held(lock: &File) -> io::Result<bool> {
    match lock.try_lock_shared() {
        Ok(()) => Ok(true),
        Err(fs::TryLockError::WouldBlock) => Ok(false),
        Err(fs::TryLockError::Error(error)) => Err(error),
    }
}

#[cfg(unix)]
#[allow(clippy::unnecessary_cast)]
fn is_held(lock: &File) -> io::Result<bool> {
    use std::os::fd::AsRawFd;
    let held = unsafe {
        let mut shared: libc::flock = std::mem::zeroed();
        shared.l_type = libc::F_RDLCK as _;
        shared.l_whence = libc::SEEK_SET as _;
        libc::fcntl(lock.as_raw_fd(), libc::F_SETLK, &shared)
    };
    if held != -1 {
        return Ok(true);
    }
    let error = io::Error::last_os_error();
    match error.raw_os_error() {
        Some(libc::EACCES | libc::EAGAIN) => Ok(false),
        _ => Err(error),
    }
}

fn copy(
    instance: &Path,
    question: &Value,
    unfinished: &mut Unfinished,
    progress: &Progress,
) -> Result<Value, Trouble> {
    let world = question["world"].as_str().ok_or(Trouble::Missing)?;
    let from = worlds::place_of(instance, world)?;
    if !from.join(LEVEL).is_file() {
        return Err(Trouble::Missing);
    }
    let _closed = keep_closed(&from)?;
    let files = files_of(&from, progress)?;
    ensure_space(instance, &files)?;
    progress.all.store(size(&files), Ordering::Relaxed);
    worlds::make_world(instance, unfinished, progress, |to| {
        let mut piece = vec![0; PIECE];
        for file in &files {
            copy_file(&from, to, file, &mut piece, progress)?;
        }
        if files_of(&from, progress)? != files {
            return Err(Trouble::Changed);
        }
        named(instance, to, world, 2)
    })
}

fn copy_file(
    from: &Path,
    to: &Path,
    file: &Seen,
    piece: &mut [u8],
    progress: &Progress,
) -> Result<(), Trouble> {
    let path = to.join(&file.path);
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    let mut from = File::open(from.join(&file.path))?;
    let mut to = File::create_new(path)?;
    let mut bytes = 0;
    loop {
        let read = from.read(piece)?;
        if read == 0 {
            break;
        }
        to.write_all(&piece[..read])?;
        bytes += read as u64;
        progress.add(read);
    }
    to.sync_all()?;
    if bytes == file.bytes {
        Ok(())
    } else {
        Err(Trouble::Changed)
    }
}

fn named(
    instance: &Path,
    world: &Path,
    folder: &str,
    first: u32,
) -> Result<(String, HashSet<String>), Trouble> {
    let file = world.join(LEVEL);
    let level = worlds::read_level(File::open(&file)?).ok_or(Trouble::Unreadable)?;
    let (folder, name) = numbered(instance, folder, &level, first)?;
    if let Some(name) = name {
        let level = with_name(&level, &name).ok_or(Trouble::Unreadable)?;
        let mut packed = GzEncoder::new(File::create(&file)?, Compression::default());
        packed.write_all(&level)?;
        packed.finish()?.sync_all()?;
    }
    Ok((folder, worlds::backed_up(instance)?))
}

pub fn name_in(level: &[u8]) -> Option<&[u8]> {
    let name = level.get(find(level, &LEVEL_NAME, TEXT)?)?.get(2..)?;
    (!name.is_empty()).then_some(name)
}

fn with_name(level: &[u8], name: &[u8]) -> Option<Vec<u8>> {
    let old = find(level, &LEVEL_NAME, TEXT)?;
    let length = u16::try_from(name.len()).ok()?.to_be_bytes();
    Some([&level[..old.start], &length, name, &level[old.end..]].concat())
}

fn without_count(name: &[u8]) -> &[u8] {
    let counted = name.strip_suffix(b")").and_then(|name| {
        let digits = name.iter().rev().take_while(|byte| byte.is_ascii_digit());
        let digits = digits.count();
        let name = name[..name.len() - digits].strip_suffix(b" (")?;
        ((1..=LONGEST_COUNT).contains(&digits) && !name.is_empty()).then_some(name)
    });
    counted.unwrap_or(name)
}

fn short(name: &str) -> &str {
    let end = (0..=name.len().min(LONGEST_NAME))
        .rev()
        .find(|end| name.is_char_boundary(*end));
    &name[..end.unwrap_or_default()]
}

type Numbered = (String, Option<Vec<u8>>);

fn numbered(instance: &Path, folder: &str, level: &[u8], first: u32) -> io::Result<Numbered> {
    let mut folders = HashSet::new();
    let mut names = HashSet::new();
    for entry in worlds::entries(&instance.join(SAVES))? {
        folders.insert(entry.file_name().to_string_lossy().to_lowercase());
        let level = File::open(entry.path().join(LEVEL)).ok();
        let name = level
            .and_then(worlds::read_level)
            .and_then(|level| worlds::name_of_level(&level));
        names.extend(name.map(|name| name.to_lowercase()));
    }
    let backed_up = worlds::backed_up(instance)?;
    let folder = worlds::usable(folder);
    let name = name_in(level);
    let is_free = |folder: &str, name: Option<&[u8]>| {
        let in_backups = folder.replace(|letter| REPLACED_IN_BACKUPS.contains(letter), "_");
        let name = name.and_then(worlds::from_java);
        !folders.contains(&folder.to_lowercase())
            && !backed_up.contains(&in_backups.to_lowercase())
            && !name.is_some_and(|name| names.contains(&name.to_lowercase()))
    };
    if first < 2 && is_free(&folder, name) {
        return Ok((folder, None));
    }
    let base = str::from_utf8(without_count(folder.as_bytes())).unwrap_or(&folder);
    let mut count = 2;
    loop {
        let counted = format!("{} ({count})", short(base));
        let name = name.map(|name| {
            let count = format!(" ({count})");
            [without_count(name), count.as_bytes()].concat()
        });
        if is_free(&counted, name.as_deref()) {
            return Ok((counted, name));
        }
        count += 1;
    }
}

fn places_in<'a>(names: impl Iterator<Item = &'a str>) -> Vec<String> {
    let mut all: Vec<&str> = worlds::places_of_worlds(names).collect();
    all.sort_unstable();
    let mut places: Vec<String> = Vec::new();
    for place in all {
        let is_inside = |outer: &String| place.starts_with(outer.as_str());
        if !places.last().is_some_and(is_inside) {
            places.push(place.to_owned());
        }
    }
    places
}

fn import(
    instance: &Path,
    question: &Value,
    unfinished: &mut Unfinished,
    progress: &Progress,
) -> Result<Value, Trouble> {
    let path = Path::new(question["file"].as_str().unwrap_or_default());
    let about = fs::metadata(path)
        .ok()
        .filter(|about| path.is_absolute() && about.is_file())
        .ok_or(Trouble::Missing)?;
    let word = |part: Option<&OsStr>| part.unwrap_or_default().to_string_lossy().into_owned();
    let (file, stem) = (word(path.file_name()), word(path.file_stem()));
    let mut zip = worlds::open_zip(path, progress).map_err(|error| worlds::broken(error, &file))?;
    if zip.len() > MOST_FILES {
        return Err(Trouble::TooBig);
    }
    let all = worlds::packed_in(&mut zip, &file)?;
    let places = places_in(all.iter().map(|packed| packed.name.as_str()));
    let place = match (question["place"].as_str(), places.as_slice()) {
        (Some(place), places) if places.iter().any(|one| one == place) => place.to_owned(),
        (_, []) => return Err(Trouble::NoWorld),
        (_, [place]) => place.clone(),
        (_, places) => return Ok(json!({"worlds": to_pick(&mut zip, places)})),
    };
    let found = worlds::world_at(all, &place)?;
    let bytes = found.bytes();
    if bytes > BOMB_FROM && bytes / BOMB_RATIO > about.len() {
        return Err(Trouble::TooBig);
    }
    found.ensure_space(instance)?;
    progress
        .all
        .store(bytes.saturating_mul(2), Ordering::Relaxed);
    worlds::check(&mut zip, &found, progress)?;
    worlds::make_world(instance, unfinished, progress, |world| {
        worlds::unpack(&mut zip, &found, world, progress)?;
        named(instance, world, found.folder.as_deref().unwrap_or(&stem), 1)
    })
}

fn to_pick(zip: &mut Archive, places: &[String]) -> Vec<Value> {
    let mut all = Vec::new();
    for place in places.iter().take(MOST_WORLDS) {
        let level = zip.by_name(&format!("{place}{LEVEL}")).ok();
        let name = level
            .and_then(worlds::read_level)
            .and_then(|level| worlds::name_of_level(&level));
        let folder = worlds::last_folder(place).unwrap_or_default();
        all.push(json!({"place": place, "folder": folder, "name": name}));
    }
    all
}

#[cfg(test)]
mod tests;
