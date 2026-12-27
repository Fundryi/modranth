use std::cmp::Reverse;
use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{Cursor, Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::LazyLock;
use std::time::{Duration, Instant, SystemTime};

use flate2::read::DeflateDecoder;
use regex::Regex;
use serde_json::{Value, json};

use crate::crash::Evidence;

const LONGEST: Duration = Duration::from_secs(2);
const MOST_FILES: usize = 1000;
const MOST_NESTED: usize = 80;
const MOST_ENTRIES: usize = 100_000;
const LARGEST_LIST: usize = 16 * 1024 * 1024;
const LARGEST_TEXT: usize = 1024 * 1024;
const LARGEST_NESTED: usize = 16 * 1024 * 1024;
const LONGEST_END: u64 = 65_557;
const PACKAGE_PARTS: usize = 5;
const MOST_RUNS: usize = 5;
const MOST_CHANGED: usize = 5;
const STARTING: Duration = Duration::from_secs(60);

#[derive(Debug)]
pub struct ModFile {
    pub file: String,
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
    deflated: bool,
    at: u64,
}

pub fn package_of(class: &str) -> Vec<&str> {
    class
        .split(['.', '/'])
        .take_while(|part| !part.starts_with(char::is_uppercase))
        .take(PACKAGE_PARTS)
        .collect()
}

pub fn read(instance: &Path) -> Vec<ModFile> {
    let end = Instant::now() + LONGEST;
    let folder = instance.join("mods");
    if !fs::symlink_metadata(&folder).is_ok_and(|folder| folder.is_dir()) {
        return Vec::new();
    }
    let Ok(files) = fs::read_dir(&folder) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    let mut nested: Vec<(usize, File, Vec<Entry>)> = Vec::new();
    for file in files.flatten().take(MOST_FILES) {
        if Instant::now() > end {
            break;
        }
        let name = file.file_name().to_string_lossy().into_owned();
        let Ok(about) = file.metadata() else { continue };
        if !name.ends_with(".jar") || !file.file_type().is_ok_and(|kind| kind.is_file()) {
            continue;
        }
        let Ok(mut jar) = File::open(file.path()) else {
            continue;
        };
        let Some(entries) = entries(&mut jar) else {
            continue;
        };
        let times = [about.modified().ok(), about.created().ok()];
        found.push(ModFile {
            file: name,
            changed: times.into_iter().flatten().max(),
            own: content(&mut jar, &entries),
            inside: Content::default(),
        });
        let jars: Vec<Entry> = entries
            .into_iter()
            .filter(|entry| entry.name.ends_with(".jar"))
            .take(MOST_NESTED)
            .collect();
        if !jars.is_empty() {
            nested.push((found.len() - 1, jar, jars));
        }
    }
    for (at, mut jar, entries) in nested {
        for entry in entries {
            if Instant::now() > end {
                return found;
            }
            if let Some(bytes) = unpack(&mut jar, &entry, LARGEST_NESTED) {
                let mut library = Cursor::new(bytes);
                if let Some(entries) = self::entries(&mut library) {
                    let content = content(&mut library, &entries);
                    found[at].inside.add(content);
                }
            }
        }
    }
    found
}

pub fn changed_since_it_worked(
    evidence: &Evidence,
    ask: impl Fn(&str, Value) -> Option<Value>,
    good: impl Fn(&str) -> bool,
) -> Vec<String> {
    if evidence.mod_files.is_empty() {
        return Vec::new();
    }
    let listed = ask("logs", json!({})).unwrap_or_default();
    let runs: Vec<&Value> = listed["files"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|log| log["kind"] == "game" && log["name"].as_str().is_some_and(is_old_run))
        .take(MOST_RUNS + 1)
        .collect();
    let worked = runs.windows(2).find(|pair| {
        let log = ask("log", json!({"kind": "game", "name": pair[0]["name"]}));
        log.is_some_and(|log| {
            log["text"]
                .as_str()
                .is_some_and(|text| text.lines().any(&good))
        })
    });
    let start = worked.and_then(|pair| time(pair[1]["at"].as_str()?));
    let Some(start) = start else {
        return Vec::new();
    };
    let mut changed: Vec<&ModFile> = evidence
        .mod_files
        .iter()
        .filter(|file| {
            file.changed
                .is_some_and(|changed| changed > start + STARTING)
        })
        .collect();
    changed.sort_by_key(|file| Reverse(file.changed));
    changed
        .into_iter()
        .take(MOST_CHANGED)
        .map(|file| {
            let known = evidence
                .mods
                .iter()
                .find(|one| one.file.rsplit(['/', '\\']).next() == Some(file.file.as_str()));
            known.map_or_else(|| file.file.clone(), |known| known.name.clone())
        })
        .collect()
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

fn content(jar: &mut (impl Read + Seek), entries: &[Entry]) -> Content {
    let mut content = Content::default();
    for entry in entries {
        let name = entry.name.as_str();
        if let Some(class) = name.strip_suffix(".class") {
            if let Some((package, _)) = class.rsplit_once('/')
                && !package.starts_with("META-INF")
            {
                let parts: Vec<&str> = package.split('/').take(PACKAGE_PARTS).collect();
                content.packages.insert(parts.join("."));
            }
        } else if name.ends_with(".json") && name.contains("mixin") && !name.contains("refmap") {
            let config = name.rsplit('/').next().unwrap_or(name);
            content.configs.insert(config.to_owned());
        } else if ["fabric.mod.json", "quilt.mod.json"].contains(&name) {
            if let Some(about) = text(jar, entry) {
                read_json(&about, &mut content);
            }
        } else if name.starts_with("META-INF/")
            && name.ends_with("mods.toml")
            && let Some(about) = text(jar, entry)
        {
            read_toml(&about, &mut content);
        }
    }
    content
}

fn text(jar: &mut (impl Read + Seek), entry: &Entry) -> Option<String> {
    let bytes = unpack(jar, entry, LARGEST_TEXT)?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

fn read_json(about: &str, content: &mut Content) {
    let Ok(about) = serde_json::from_str::<Value>(about.trim_start_matches('\u{feff}')) else {
        return;
    };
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

fn entries(jar: &mut (impl Read + Seek)) -> Option<Vec<Entry>> {
    let size = jar.seek(SeekFrom::End(0)).ok()?;
    let end = bytes(
        jar,
        size.saturating_sub(LONGEST_END),
        size.min(LONGEST_END) as usize,
    )?;
    let at = end.windows(4).rposition(|sign| sign == b"PK\x05\x06")?;
    let count = number(&end, at + 10, 2)?.min(MOST_ENTRIES);
    let length = number(&end, at + 12, 4).filter(|length| *length <= LARGEST_LIST)?;
    let list = bytes(jar, number(&end, at + 16, 4)? as u64, length)?;
    let mut entries = Vec::with_capacity(count);
    let mut at = 0;
    while list.get(at..at + 4) == Some(b"PK\x01\x02") && entries.len() < MOST_ENTRIES {
        let name = number(&list, at + 28, 2)?;
        let more = number(&list, at + 30, 2)? + number(&list, at + 32, 2)?;
        entries.push(Entry {
            name: String::from_utf8_lossy(list.get(at + 46..at + 46 + name)?).into_owned(),
            packed: number(&list, at + 20, 4)?,
            deflated: number(&list, at + 10, 2)? == 8,
            at: number(&list, at + 42, 4)? as u64,
        });
        at += 46 + name + more;
    }
    Some(entries)
}

fn unpack(jar: &mut (impl Read + Seek), entry: &Entry, largest: usize) -> Option<Vec<u8>> {
    let head = bytes(jar, entry.at, 30).filter(|head| head.starts_with(b"PK\x03\x04"))?;
    let start = 30 + number(&head, 26, 2)? + number(&head, 28, 2)?;
    if entry.packed > largest {
        return None;
    }
    let packed = bytes(jar, entry.at + start as u64, entry.packed)?;
    if !entry.deflated {
        return Some(packed);
    }
    let mut out = Vec::new();
    let mut unpacked = DeflateDecoder::new(packed.as_slice()).take(largest as u64 + 1);
    unpacked.read_to_end(&mut out).ok()?;
    (out.len() <= largest).then_some(out)
}

fn bytes(jar: &mut (impl Read + Seek), at: u64, length: usize) -> Option<Vec<u8>> {
    jar.seek(SeekFrom::Start(at)).ok()?;
    let mut out = Vec::new();
    jar.take(length as u64).read_to_end(&mut out).ok()?;
    (out.len() == length).then_some(out)
}

fn number(bytes: &[u8], at: usize, length: usize) -> Option<usize> {
    let part = bytes.get(at..at + length)?;
    Some(
        part.iter()
            .rev()
            .fold(0, |all, byte| (all << 8) | usize::from(*byte)),
    )
}
