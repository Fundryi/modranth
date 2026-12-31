use std::cmp::Reverse;
use std::collections::{BTreeSet, HashSet};
use std::fs::{self, File, Metadata};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{Cursor, ErrorKind, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::channel;
use std::thread::Builder;
use std::time::{Duration, Instant, SystemTime};

use flate2::Crc;
use flate2::read::DeflateDecoder;
use regex::Regex;
use serde_json::{Map, Value, json};

use crate::{Evidence, Kind, LogFile, SIGNS_OF_A_CRASH};

const LONGEST: Duration = Duration::from_secs(2);
const LONGEST_LOOK: Duration = Duration::from_millis(1800);
const MOST_BYTES: usize = 1024 * 1024 * 1024;
const MOST_ENTRIES: usize = 2_000_000;
const MOST_NAMES: usize = 60_000;
const MOST_OF_ONE: usize = 3000;
const MOST_TABLES: usize = 4;
const LONGEST_NAME: usize = 512;
const DEEPEST: usize = 3;
const PIECE: usize = 64 * 1024;
const LARGEST_LIST: usize = 16 * 1024 * 1024;
pub(crate) const LARGEST_TEXT: usize = 1024 * 1024;
const LARGEST_NESTED: usize = 16 * 1024 * 1024;
const LONGEST_END: u64 = 65_557;
const SHORTEST_END: usize = 22;
const STORED: usize = 0;
const DEFLATED: usize = 8;
const PACKAGE_PARTS: usize = 5;
const MOST_RUNS: usize = 5;
const MOST_CHANGED: usize = 5;
const STARTING: Duration = Duration::from_secs(60);
pub(crate) const LOADERS: [(&str, &str); 4] = [
    ("fabric.mod.json", "Fabric"),
    ("quilt.mod.json", "Quilt"),
    ("META-INF/mods.toml", "Forge"),
    ("META-INF/neoforge.mods.toml", "NeoForge"),
];
const FAILURES: [&str; 4] = [
    "Crash report saved to",
    "crash report has been saved to",
    "Game crashed!",
    "# A fatal error has been detected",
];

static IS_LOOKING: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Default)]
pub struct ModFiles {
    pub files: Vec<ModFile>,
    pub damaged: Vec<String>,
    pub complete: bool,
}

#[derive(Debug)]
pub struct ModFile {
    pub file: String,
    pub enabled: bool,
    pub loaders: Vec<&'static str>,
    pub changed: Option<SystemTime>,
    pub own: Content,
    pub inside: Content,
}

#[derive(Debug, Default)]
pub struct Content {
    pub ids: BTreeSet<String>,
    pub packages: BTreeSet<String>,
    pub classes: HashSet<u64>,
    pub configs: BTreeSet<String>,
    pub depends: BTreeSet<String>,
}

pub(crate) struct Entry {
    pub(crate) name: String,
    packed: usize,
    method: usize,
    sum: usize,
    at: u64,
}

struct Opened {
    file: ModFile,
    path: PathBuf,
    list: Vec<Entry>,
    print: Print,
}

type Print = (u64, Option<SystemTime>, Option<SystemTime>);

pub fn package_of(class: &str) -> Vec<&str> {
    class
        .split(['.', '/'])
        .take_while(|part| !part.starts_with(char::is_uppercase))
        .take(PACKAGE_PARTS)
        .collect()
}

pub fn print_of(class: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    class.hash(&mut hasher);
    hasher.finish()
}

#[derive(Debug, Default, PartialEq)]
pub struct Newer {
    pub names: Vec<String>,
    pub is_clear: bool,
}

pub(crate) struct Budget {
    end: Instant,
    bytes: usize,
    entries: usize,
    names: usize,
    complete: bool,
}

struct Free;

impl Drop for Free {
    fn drop(&mut self) {
        IS_LOOKING.store(false, Ordering::Release);
    }
}

pub fn read(instance: &Path) -> ModFiles {
    if IS_LOOKING.swap(true, Ordering::AcqRel) {
        return ModFiles::default();
    }
    let free = Free;
    let instance = instance.to_owned();
    let (sender, answer) = channel();
    let started = Builder::new().spawn(move || {
        let done = look(&instance, Instant::now() + LONGEST_LOOK);
        drop(free);
        sender.send(done)
    });
    started
        .ok()
        .and_then(|_| answer.recv_timeout(LONGEST).ok())
        .unwrap_or_default()
}

pub fn look(instance: &Path, end: Instant) -> ModFiles {
    let mut budget = Budget::until(end);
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
        if kind.is_file() && (is_off || name.ends_with(".jar")) {
            names.push((is_off, name));
        } else {
            let name = name.to_lowercase();
            let is_mod = name.ends_with(".jar") || name.ends_with(".jar.disabled");
            budget.complete &= kind.is_file() && !is_mod;
        }
    }
    names.sort();
    let mut found = Vec::new();
    let mut damaged = Vec::new();
    for (is_off, name) in names {
        if budget.is_over() {
            break;
        }
        let path = folder.join(&name);
        match open(&path, &name, !is_off, &mut budget) {
            Some(opened) => found.push(opened),
            None => {
                budget.complete = false;
                if !is_off && is_damaged(&path, &mut budget) {
                    damaged.push(name);
                }
            }
        }
    }
    for opened in &mut found {
        if opened.list.is_empty() {
            continue;
        }
        if budget.is_over() {
            break;
        }
        if nested(opened, &mut budget).is_none() {
            budget.complete = false;
            (opened.file.own, opened.file.inside) = Default::default();
        }
    }
    ModFiles {
        files: found.into_iter().map(|opened| opened.file).collect(),
        damaged,
        complete: budget.complete,
    }
}

fn open(path: &Path, name: &str, enabled: bool, budget: &mut Budget) -> Option<Opened> {
    let mut jar = File::open(path).ok()?;
    let print = print(&jar.metadata().ok()?);
    let (raw, list) = entries(&mut jar, budget)?;
    let own = content(&mut jar, &list, !enabled, budget);
    let is_same = whole_list(&mut jar, budget)?.1 == raw && is_unchanged(path, &print);
    is_same.then(|| Opened {
        file: ModFile {
            file: name.trim_end_matches(".disabled").to_owned(),
            enabled,
            loaders: loaders_of(&list),
            changed: print.1.max(print.2),
            own,
            inside: Content::default(),
        },
        path: path.to_owned(),
        list: jars(list),
        print,
    })
}

fn nested(opened: &mut Opened, budget: &mut Budget) -> Option<()> {
    let mut jar = File::open(&opened.path).ok()?;
    if print(&jar.metadata().ok()?) != opened.print {
        return None;
    }
    let file = &mut opened.file;
    inside(
        &mut jar,
        &opened.list,
        (1, !file.enabled),
        &mut file.inside,
        budget,
    );
    is_unchanged(&opened.path, &opened.print).then_some(())
}

fn print(about: &Metadata) -> Print {
    (about.len(), about.modified().ok(), about.created().ok())
}

fn is_unchanged(path: &Path, before: &Print) -> bool {
    fs::metadata(path).is_ok_and(|about| print(&about) == *before)
}

fn is_damaged(path: &Path, budget: &mut Budget) -> bool {
    File::open(path)
        .ok()
        .and_then(|mut jar| end_of(&mut jar, budget))
        .is_some_and(|end| list_in(&end).is_none())
}

pub(crate) fn loaders_of(list: &[Entry]) -> Vec<&'static str> {
    LOADERS
        .iter()
        .filter(|(about, _)| list.iter().any(|entry| entry.name == *about))
        .map(|(_, loader)| *loader)
        .collect()
}

fn jars(entries: Vec<Entry>) -> Vec<Entry> {
    let is_jar = |entry: &Entry| entry.name.ends_with(".jar");
    entries.into_iter().filter(is_jar).collect()
}

fn inside(
    jar: &mut (impl Read + Seek),
    entries: &[Entry],
    (depth, with_classes): (usize, bool),
    found: &mut Content,
    budget: &mut Budget,
) {
    for entry in entries {
        let library = unpack(jar, entry, LARGEST_NESTED, budget).map(Cursor::new);
        let listed = library.and_then(|mut library| {
            let (_, entries) = self::entries(&mut library, budget)?;
            Some((library, entries))
        });
        let Some((mut library, entries)) = listed else {
            budget.complete = false;
            if budget.is_over() {
                return;
            }
            continue;
        };
        found.add(content(&mut library, &entries, with_classes, budget));
        let deeper = jars(entries);
        if deeper.is_empty() {
            continue;
        }
        if depth < DEEPEST {
            inside(
                &mut library,
                &deeper,
                (depth + 1, with_classes),
                found,
                budget,
            );
        } else {
            budget.complete = false;
        }
    }
}

impl Budget {
    pub(crate) fn until(end: Instant) -> Self {
        Self {
            end,
            bytes: MOST_BYTES,
            entries: MOST_ENTRIES,
            names: MOST_NAMES,
            complete: true,
        }
    }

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

    fn is_over(&mut self) -> bool {
        self.spend(0, 0).is_none()
    }

    fn keep(&mut self, names: &mut BTreeSet<String>, name: &str) -> Option<()> {
        if names.contains(name) {
            return Some(());
        }
        let left = self.names.checked_sub(1);
        let Some(left) = left.filter(|_| name.len() <= LONGEST_NAME) else {
            self.complete = false;
            return None;
        };
        self.names = left;
        names.insert(name.to_owned());
        Some(())
    }
}

pub fn newer_than_the_last_good_start(
    evidence: &Evidence,
    of_this_run: &[&LogFile],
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
    let failed = |line: &str| {
        let mut signs = FAILURES.iter().chain(&SIGNS_OF_A_CRASH);
        signs.any(|sign| line.contains(sign))
    };
    let worked = |text: &str| text.lines().any(&good) && !text.lines().any(failed);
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
    let dated = files.iter().filter(|file| file.enabled);
    let dated = dated.filter(|file| file.changed.is_some()).count();
    let is_clear = evidence.mod_files.complete
        && newer.len() < dated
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
        self.classes.extend(other.classes);
        self.configs.extend(other.configs);
        self.depends.extend(other.depends);
    }
}

fn content(
    jar: &mut (impl Read + Seek),
    entries: &[Entry],
    with_classes: bool,
    budget: &mut Budget,
) -> Content {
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
            if with_classes {
                content.classes.insert(print_of(class));
            }
            if let Some((package, _)) = class.rsplit_once('/') {
                let parts: Vec<&str> = package.split('/').take(PACKAGE_PARTS).collect();
                if budget
                    .keep(&mut content.packages, &parts.join("."))
                    .is_none()
                {
                    break;
                }
            }
        } else if (name.ends_with(".json") || name.ends_with(".json5"))
            && name.contains("mixin")
            && !name.contains("refmap")
        {
            let config = name.rsplit('/').next().unwrap_or(name);
            if budget.keep(&mut content.configs, config).is_none() {
                break;
            }
        } else if is_json || is_toml {
            let read = if is_json { read_json } else { read_toml };
            let about = unpack(jar, entry, LARGEST_TEXT, budget);
            if about
                .and_then(|about| read(&String::from_utf8_lossy(&about), &mut content, budget))
                .is_none()
            {
                budget.complete = false;
            }
        }
    }
    content
}

pub(crate) fn parsed(about: &str) -> Option<Value> {
    let about = about.replace(char::is_control, " ");
    serde_json::from_str(about.trim_start_matches('\u{feff}')).ok()
}

pub(crate) fn own_id(about: &Value) -> Option<&str> {
    let quilt = &about["quilt_loader"]["id"];
    about["id"].as_str().or_else(|| quilt.as_str())
}

fn ids_in(all: &Value) -> Vec<String> {
    let named = |one: &Value| {
        let id = one.as_str().or_else(|| one["id"].as_str());
        id.map(str::to_owned)
    };
    let all = all.as_array().into_iter().flatten();
    all.filter_map(named).collect()
}

pub(crate) fn provided(about: &Value) -> Vec<String> {
    let mut ids = ids_in(&about["provides"]);
    ids.extend(ids_in(&about["quilt_loader"]["provides"]));
    ids
}

fn read_json(about: &str, content: &mut Content, budget: &mut Budget) -> Option<()> {
    let about = parsed(about)?;
    let quilt = &about["quilt_loader"];
    budget.keep(&mut content.ids, own_id(&about)?)?;
    for id in &provided(&about) {
        budget.keep(&mut content.ids, id)?;
    }
    for one in [&about["mixins"], &about["mixin"], &quilt["mixin"]] {
        let more = one
            .as_array()
            .map_or(std::slice::from_ref(one), Vec::as_slice);
        for config in more
            .iter()
            .filter_map(|one| one.as_str().or_else(|| one["config"].as_str()))
        {
            budget.keep(&mut content.configs, config)?;
        }
    }
    for id in about["depends"].as_object().into_iter().flat_map(Map::keys) {
        budget.keep(&mut content.depends, id)?;
    }
    for id in &ids_in(&quilt["depends"]) {
        budget.keep(&mut content.depends, id.rsplit(':').next().unwrap_or(id))?;
    }
    Some(())
}

pub(crate) fn read_toml(about: &str, content: &mut Content, budget: &mut Budget) -> Option<()> {
    static ID: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r#"^\s*modId\s*=\s*["']([^"']+)["']"#).ok());
    let mut dependency = false;
    let mut is_named = false;
    for line in about.lines() {
        if line.trim_start().starts_with('[') {
            dependency = line.contains("dependencies");
        }
        let Some(id) = ID.as_ref()?.captures(line) else {
            if line.trim_start().starts_with("modId") {
                return None;
            }
            continue;
        };
        let list = if dependency {
            &mut content.depends
        } else {
            is_named = true;
            &mut content.ids
        };
        budget.keep(list, &id[1])?;
    }
    is_named.then_some(())
}

fn end_of(jar: &mut (impl Read + Seek), budget: &mut Budget) -> Option<Vec<u8>> {
    budget.spend(0, 0)?;
    let size = jar.seek(SeekFrom::End(0)).ok()?;
    let start = size.saturating_sub(LONGEST_END);
    bytes(jar, start, (size - start) as usize, budget)
}

fn list_in(end: &[u8]) -> Option<(usize, usize, u64)> {
    let at = end.windows(4).rposition(|sign| sign == b"PK\x05\x06")?;
    let note = number(end, at + 20, 2)?;
    let list = (
        number(end, at + 10, 2)?,
        number(end, at + 12, 4)?,
        number(end, at + 16, 4)? as u64,
    );
    (at + SHORTEST_END + note <= end.len()).then_some(list)
}

fn entries(jar: &mut (impl Read + Seek), budget: &mut Budget) -> Option<(Vec<u8>, Vec<Entry>)> {
    entries_if(jar, budget, |_| true)
}

fn whole_list(jar: &mut (impl Read + Seek), budget: &mut Budget) -> Option<(usize, Vec<u8>)> {
    let (count, length, at) = list_in(&end_of(jar, budget)?)?;
    let list = (length <= LARGEST_LIST).then(|| bytes(jar, at, length, budget))?;
    Some((count, list?))
}

pub(crate) fn entries_if(
    jar: &mut (impl Read + Seek),
    budget: &mut Budget,
    is_wanted: impl Fn(&[u8]) -> bool,
) -> Option<(Vec<u8>, Vec<Entry>)> {
    let (count, list) = whole_list(jar, budget)?;
    let mut entries = Vec::new();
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
        let bytes = list.get(at + 46..at + 46 + name)?;
        if !is_wanted(bytes) {
            at += 46 + name + more;
            continue;
        }
        entries.push(Entry {
            name: String::from_utf8_lossy(bytes).into_owned(),
            packed: number(&list, at + 20, 4)?,
            method: number(&list, at + 10, 2)?,
            sum: number(&list, at + 16, 4)?,
            at: number(&list, at + 42, 4)? as u64,
        });
        at += 46 + name + more;
    }
    (at == list.len() && seen >= count).then_some((list, entries))
}

pub(crate) fn unpack(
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
    let unpacked = if entry.method == STORED {
        packed
    } else {
        let mut packed = DeflateDecoder::new(packed.as_slice());
        pieces(&mut packed, largest + 1, budget)?
    };
    let mut sum = Crc::new();
    sum.update(&unpacked);
    let is_whole = entry.sum == 0 || sum.sum() as usize == entry.sum;
    (is_whole && unpacked.len() <= largest).then_some(unpacked)
}

fn bytes(
    jar: &mut (impl Read + Seek),
    at: u64,
    length: usize,
    budget: &mut Budget,
) -> Option<Vec<u8>> {
    budget.spend(0, 0)?;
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
