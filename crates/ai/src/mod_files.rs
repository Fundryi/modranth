use std::cmp::Reverse;
use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{Cursor, ErrorKind, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::channel;
use std::thread::Builder;
use std::time::{Duration, Instant, SystemTime};

use flate2::read::DeflateDecoder;
use regex::Regex;
use serde_json::{Value, json};

use crate::crash::{Evidence, Kind, files_of_run};

const LONGEST: Duration = Duration::from_secs(2);
const LONGEST_LOOK: Duration = Duration::from_millis(1800);
const MOST_BYTES: usize = 1024 * 1024 * 1024;
const MOST_ENTRIES: usize = 2_000_000;
const MOST_PACKAGES: usize = 50_000;
const MOST_OF_ONE: usize = 3000;
const MOST_TABLES: usize = 4;
const LONGEST_NAME: usize = 512;
const DEEPEST: usize = 3;
const PIECE: usize = 64 * 1024;
const LARGEST_LIST: usize = 16 * 1024 * 1024;
const LARGEST_TEXT: usize = 1024 * 1024;
const LARGEST_NESTED: usize = 16 * 1024 * 1024;
const LONGEST_END: u64 = 65_557;
const STORED: usize = 0;
const DEFLATED: usize = 8;
const PACKAGE_PARTS: usize = 5;
const MOST_RUNS: usize = 5;
const MOST_CHANGED: usize = 5;
const STARTING: Duration = Duration::from_secs(60);
const FAILURES: [&str; 8] = [
    "/FATAL]",
    "---- Minecraft Crash Report ----",
    "Crash report saved to",
    "Game crashed!",
    "Exception in thread \"",
    "Reported exception thrown",
    "Unreported exception thrown",
    "Minecraft has crashed!",
];

static IS_LOOKING: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Default)]
pub struct ModFiles {
    pub files: Vec<ModFile>,
    pub complete: bool,
}

#[derive(Debug)]
pub struct ModFile {
    pub file: String,
    pub enabled: bool,
    pub changed: Option<SystemTime>,
    pub own: Content,
    pub inside: Content,
}

#[derive(Debug, Default)]
pub struct Content {
    pub ids: BTreeSet<String>,
    pub packages: BTreeSet<String>,
    pub configs: BTreeSet<String>,
    pub depends: BTreeSet<String>,
}

struct Entry {
    name: String,
    packed: usize,
    method: usize,
    at: u64,
}

pub fn package_of(class: &str) -> Vec<&str> {
    class
        .split(['.', '/'])
        .take_while(|part| !part.starts_with(char::is_uppercase))
        .take(PACKAGE_PARTS)
        .collect()
}

#[derive(Debug, Default, PartialEq)]
pub struct Newer {
    pub names: Vec<String>,
    pub is_clear: bool,
}

struct Budget {
    end: Instant,
    bytes: usize,
    entries: usize,
    packages: usize,
    complete: bool,
}

struct Free;

impl Drop for Free {
    fn drop(&mut self) {
        IS_LOOKING.store(false, Ordering::Release);
    }
}

pub fn read(instance: &Path) -> ModFiles {
    let instance = instance.to_owned();
    in_time(LONGEST, move || {
        look(&instance, Instant::now() + LONGEST_LOOK)
    })
    .unwrap_or_default()
}

fn in_time<T: Send + 'static>(
    longest: Duration,
    work: impl FnOnce() -> T + Send + 'static,
) -> Option<T> {
    if IS_LOOKING.swap(true, Ordering::AcqRel) {
        return None;
    }
    let free = Free;
    let (sender, answer) = channel();
    Builder::new()
        .spawn(move || {
            let done = work();
            drop(free);
            sender.send(done)
        })
        .ok()?;
    answer.recv_timeout(longest).ok()
}

pub fn look(instance: &Path, end: Instant) -> ModFiles {
    let mut budget = Budget {
        end,
        bytes: MOST_BYTES,
        entries: MOST_ENTRIES,
        packages: MOST_PACKAGES,
        complete: true,
    };
    let folder = instance.join("mods");
    if !fs::symlink_metadata(&folder).is_ok_and(|folder| folder.is_dir()) {
        return ModFiles::default();
    }
    let Ok(listed) = fs::read_dir(&folder) else {
        return ModFiles::default();
    };
    let mut names: Vec<(bool, String)> = Vec::new();
    for file in listed {
        let kind = file.as_ref().map(fs::DirEntry::file_type);
        let (Ok(file), Ok(Ok(kind))) = (&file, kind) else {
            budget.complete = false;
            continue;
        };
        if budget.spend(0, 1).is_none() {
            break;
        }
        let name = file.file_name().to_string_lossy().into_owned();
        let is_off = name.ends_with(".jar.disabled");
        let is_mod = is_off || name.ends_with(".jar");
        if kind.is_file() && is_mod {
            names.push((is_off, name));
        } else if is_mod || !kind.is_file() {
            budget.complete = false;
        }
    }
    names.sort();
    let mut found = Vec::new();
    let mut nested: Vec<(usize, PathBuf, Vec<Entry>)> = Vec::new();
    for (is_off, name) in names {
        let path = folder.join(&name);
        let Some((file, jars)) = open(&path, name, !is_off, &mut budget) else {
            budget.complete = false;
            if Instant::now() > budget.end {
                break;
            }
            continue;
        };
        found.push(file);
        if !jars.is_empty() {
            nested.push((found.len() - 1, path, jars));
        }
    }
    for (at, path, jars) in nested {
        match File::open(path) {
            Ok(mut jar) => inside(&mut jar, &jars, 1, &mut found[at].inside, &mut budget),
            Err(_) => budget.complete = false,
        }
    }
    ModFiles {
        files: found,
        complete: budget.complete,
    }
}

fn open(
    path: &Path,
    name: String,
    enabled: bool,
    budget: &mut Budget,
) -> Option<(ModFile, Vec<Entry>)> {
    let mut jar = File::open(path).ok()?;
    let about = jar.metadata().ok()?;
    let entries = entries(&mut jar, budget)?;
    let times = [about.modified().ok(), about.created().ok()];
    let file = ModFile {
        file: name.trim_end_matches(".disabled").to_owned(),
        enabled,
        changed: times.into_iter().flatten().max(),
        own: content(&mut jar, &entries, budget),
        inside: Content::default(),
    };
    Some((file, jars(entries)))
}

fn jars(entries: Vec<Entry>) -> Vec<Entry> {
    let is_jar = |entry: &Entry| entry.name.ends_with(".jar");
    entries.into_iter().filter(is_jar).collect()
}

fn inside(
    jar: &mut (impl Read + Seek),
    entries: &[Entry],
    depth: usize,
    found: &mut Content,
    budget: &mut Budget,
) {
    for entry in entries {
        let library = unpack(jar, entry, LARGEST_NESTED, budget).map(Cursor::new);
        let listed = library.and_then(|mut library| {
            let entries = self::entries(&mut library, budget)?;
            Some((library, entries))
        });
        let Some((mut library, entries)) = listed else {
            budget.complete = false;
            if Instant::now() > budget.end {
                return;
            }
            continue;
        };
        found.add(content(&mut library, &entries, budget));
        let deeper = jars(entries);
        if deeper.is_empty() {
            continue;
        }
        if depth < DEEPEST {
            let mut library: Box<dyn ReadSeek> = Box::new(library);
            inside(&mut library, &deeper, depth + 1, found, budget);
        } else {
            budget.complete = false;
        }
    }
}

trait ReadSeek: Read + Seek {}

impl<T: Read + Seek> ReadSeek for T {}

impl Budget {
    fn spend(&mut self, bytes: usize, entries: usize) -> Option<()> {
        let left = self
            .bytes
            .checked_sub(bytes)
            .zip(self.entries.checked_sub(entries));
        let Some((bytes, entries)) = left.filter(|_| Instant::now() <= self.end) else {
            self.complete = false;
            return None;
        };
        (self.bytes, self.entries) = (bytes, entries);
        Some(())
    }
}

pub fn newer_than_the_last_good_start(
    evidence: &Evidence,
    ask: impl Fn(&str, Value) -> Option<Value>,
    good: impl Fn(&str) -> bool,
) -> Newer {
    let files = &evidence.mod_files.files;
    if files.is_empty() {
        return Newer::default();
    }
    let listed = ask("logs", json!({})).unwrap_or_default();
    let runs: Vec<&Value> = listed["files"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|log| log["kind"] == "game" && log["name"].as_str().is_some_and(is_old_run))
        .take(MOST_RUNS + 1)
        .collect();
    let failed = |line: &str| FAILURES.iter().any(|failure| line.contains(failure));
    let worked = |text: &str| text.lines().any(&good) && !text.lines().any(failed);
    let of_this_run = files_of_run(evidence);
    let of_the_run_before = evidence.files.iter().find(|log| {
        log.kind == Kind::Game && !of_this_run.iter().any(|this| std::ptr::eq(*this, *log))
    });
    let start_of = |run: Option<&&Value>| time(run?["at"].as_str()?);
    let start = if of_the_run_before.is_some_and(|log| worked(&log.text)) {
        start_of(runs.first())
    } else {
        let run = runs.windows(2).find(|pair| {
            let log = ask("log", json!({"kind": "game", "name": pair[0]["name"]}));
            log.is_some_and(|log| log["text"].as_str().is_some_and(worked))
        });
        start_of(run.map(|pair| &pair[1]))
    };
    let Some(start) = start else {
        return Newer::default();
    };
    let mut newer: Vec<(SystemTime, &ModFile)> = files
        .iter()
        .filter(|file| file.enabled)
        .filter_map(|file| Some((file.changed?, file)))
        .filter(|(changed, _)| *changed > start + STARTING)
        .collect();
    newer.sort_by_key(|(changed, _)| Reverse(*changed));
    if newer.len() > MOST_CHANGED {
        return Newer::default();
    }
    let is_clear = newer.len() < files.len()
        && newer
            .iter()
            .all(|(changed, _)| *changed <= SystemTime::now());
    let names = newer.into_iter().map(|(_, file)| {
        let known = evidence
            .mods
            .iter()
            .find(|one| one.file.rsplit(['/', '\\']).next() == Some(file.file.as_str()));
        known.map_or_else(|| file.file.clone(), |known| known.name.clone())
    });
    Newer {
        names: names.collect(),
        is_clear,
    }
}

fn is_old_run(log: &str) -> bool {
    log.ends_with(".log.gz") && log.starts_with(|letter: char| letter.is_ascii_digit())
}

fn time(iso: &str) -> Option<SystemTime> {
    let part = |from: usize, to: usize| iso.get(from..to)?.parse::<i64>().ok();
    let (year, month, day) = (part(0, 4)?, part(5, 7)?, part(8, 10)?);
    let (year, month) = if month > 2 {
        (year, month - 3)
    } else {
        (year - 1, month + 9)
    };
    let days =
        365 * year + year / 4 - year / 100 + year / 400 + (153 * month + 2) / 5 + day - 719_469;
    let seconds = days * 86_400 + part(11, 13)? * 3600 + part(14, 16)? * 60 + part(17, 19)?;
    SystemTime::UNIX_EPOCH.checked_add(Duration::from_secs(u64::try_from(seconds).ok()?))
}

impl Content {
    fn add(&mut self, other: Self) {
        self.ids.extend(other.ids);
        self.packages.extend(other.packages);
        self.configs.extend(other.configs);
        self.depends.extend(other.depends);
    }
}

fn content(jar: &mut (impl Read + Seek), entries: &[Entry], budget: &mut Budget) -> Content {
    let mut content = Content::default();
    let mut tables = 0;
    for entry in entries {
        if budget.spend(0, 0).is_none() {
            break;
        }
        let name = entry.name.as_str();
        let is_json = ["fabric.mod.json", "quilt.mod.json"].contains(&name);
        let is_toml = name.starts_with("META-INF/") && name.ends_with("mods.toml");
        tables += usize::from(is_json || is_toml);
        let is_full = content.packages.len() + content.configs.len() >= MOST_OF_ONE;
        if is_full || tables > MOST_TABLES {
            budget.complete = false;
            break;
        }
        if let Some(class) = name.strip_suffix(".class") {
            let class = match class.strip_prefix("META-INF/versions/") {
                Some(class) => class.split_once('/').map_or(class, |(_, class)| class),
                None => class,
            };
            if let Some((package, _)) = class.rsplit_once('/') {
                let parts: Vec<&str> = package.split('/').take(PACKAGE_PARTS).collect();
                if content.packages.insert(parts.join(".")) {
                    match budget.packages.checked_sub(1) {
                        Some(left) => budget.packages = left,
                        None => {
                            budget.complete = false;
                            break;
                        }
                    }
                }
            }
        } else if name.ends_with(".json") && name.contains("mixin") && !name.contains("refmap") {
            let config = name.rsplit('/').next().unwrap_or(name);
            content.configs.insert(config.to_owned());
        } else if is_json {
            let about = text(jar, entry, budget);
            if about
                .and_then(|about| read_json(&about, &mut content))
                .is_none()
            {
                budget.complete = false;
            }
        } else if is_toml {
            match text(jar, entry, budget) {
                Some(about) => read_toml(&about, &mut content),
                None => budget.complete = false,
            }
        }
    }
    content
}

fn text(jar: &mut (impl Read + Seek), entry: &Entry, budget: &mut Budget) -> Option<String> {
    let bytes = unpack(jar, entry, LARGEST_TEXT, budget)?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

fn read_json(about: &str, content: &mut Content) -> Option<()> {
    let about: Value = serde_json::from_str(about.trim_start_matches('\u{feff}')).ok()?;
    let quilt = &about["quilt_loader"];
    let id = about["id"].as_str().or_else(|| quilt["id"].as_str());
    content.ids.extend(id.map(str::to_owned));
    let provides = [&about["provides"], &quilt["provides"]];
    let provided = provides
        .into_iter()
        .filter_map(Value::as_array)
        .flatten()
        .filter_map(|one| one.as_str().or_else(|| one["id"].as_str()));
    content.ids.extend(provided.map(str::to_owned));
    let depends = about["depends"].as_object();
    content
        .depends
        .extend(depends.into_iter().flat_map(|list| list.keys().cloned()));
    let depends = quilt["depends"].as_array().into_iter().flatten();
    content.depends.extend(
        depends
            .filter_map(|one| one.as_str().or_else(|| one["id"].as_str()))
            .map(|id| id.rsplit(':').next().unwrap_or(id).to_owned()),
    );
    Some(())
}

fn read_toml(about: &str, content: &mut Content) {
    static ID: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r#"^\s*modId\s*=\s*["']([^"']+)["']"#).ok());
    let mut dependency = false;
    for line in about.lines() {
        if line.trim_start().starts_with('[') {
            dependency = line.contains("dependencies");
        }
        let id = ID.as_ref().and_then(|id| id.captures(line));
        if let Some(id) = id.map(|id| id[1].to_owned()) {
            let list = if dependency {
                &mut content.depends
            } else {
                &mut content.ids
            };
            list.insert(id);
        }
    }
}

fn entries(jar: &mut (impl Read + Seek), budget: &mut Budget) -> Option<Vec<Entry>> {
    let size = jar.seek(SeekFrom::End(0)).ok()?;
    let start = size.saturating_sub(LONGEST_END);
    let end = bytes(jar, start, (size - start) as usize, budget)?;
    let at = end.windows(4).rposition(|sign| sign == b"PK\x05\x06")?;
    let count = number(&end, at + 10, 2)?;
    let length = number(&end, at + 12, 4).filter(|length| *length <= LARGEST_LIST)?;
    let list = bytes(jar, number(&end, at + 16, 4)? as u64, length, budget)?;
    let mut entries = Vec::with_capacity(count);
    let (mut at, mut seen) = (0, 0);
    while list.get(at..at + 4) == Some(b"PK\x01\x02") {
        budget.spend(0, 1)?;
        let name = number(&list, at + 28, 2)?;
        let more = number(&list, at + 30, 2)? + number(&list, at + 32, 2)?;
        seen += 1;
        if name > LONGEST_NAME {
            budget.complete = false;
            at += 46 + name + more;
            continue;
        }
        entries.push(Entry {
            name: String::from_utf8_lossy(list.get(at + 46..at + 46 + name)?).into_owned(),
            packed: number(&list, at + 20, 4)?,
            method: number(&list, at + 10, 2)?,
            at: number(&list, at + 42, 4)? as u64,
        });
        at += 46 + name + more;
    }
    (at == length && seen >= count).then_some(entries)
}

fn unpack(
    jar: &mut (impl Read + Seek),
    entry: &Entry,
    largest: usize,
    budget: &mut Budget,
) -> Option<Vec<u8>> {
    let head = bytes(jar, entry.at, 30, budget).filter(|head| head.starts_with(b"PK\x03\x04"))?;
    let start = 30 + number(&head, 26, 2)? + number(&head, 28, 2)?;
    if entry.packed > largest || ![STORED, DEFLATED].contains(&entry.method) {
        return None;
    }
    let packed = bytes(jar, entry.at + start as u64, entry.packed, budget)?;
    if entry.method == STORED {
        return Some(packed);
    }
    let unpacked = pieces(
        &mut DeflateDecoder::new(packed.as_slice()),
        largest + 1,
        budget,
    )?;
    (unpacked.len() <= largest).then_some(unpacked)
}

fn bytes(
    jar: &mut (impl Read + Seek),
    at: u64,
    length: usize,
    budget: &mut Budget,
) -> Option<Vec<u8>> {
    jar.seek(SeekFrom::Start(at)).ok()?;
    pieces(jar, length, budget).filter(|out| out.len() == length)
}

fn pieces(from: &mut impl Read, most: usize, budget: &mut Budget) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    let mut piece = vec![0; PIECE.min(most)];
    while out.len() < most {
        budget.spend(0, 0)?;
        let next = PIECE.min(most - out.len());
        let read = match from.read(&mut piece[..next]) {
            Ok(0) => break,
            Ok(read) => read,
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            Err(_) => return None,
        };
        budget.spend(read, 0)?;
        out.extend_from_slice(&piece[..read]);
    }
    Some(out)
}

fn number(bytes: &[u8], at: usize, length: usize) -> Option<usize> {
    let part = bytes.get(at..at + length)?;
    Some(
        part.iter()
            .rev()
            .fold(0, |all, byte| (all << 8) | usize::from(*byte)),
    )
}
