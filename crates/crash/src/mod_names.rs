use std::collections::{BTreeSet, HashMap};
use std::fs::{self, File};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};

use crate::mod_files::{
    Budget, Content, Entry, LARGEST_TEXT, LOADERS, entries_if, loaders_of, own_id, parsed,
    provided, read_toml, unpack,
};

const LONGEST: Duration = Duration::from_secs(20);
const READERS: usize = 4;
const TURNED_OFF: &str = ".disabled";

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct NamedFile {
    pub file: String,
    pub enabled: bool,
    pub size: u64,
    pub changed: u64,
    pub loaders: Vec<String>,
    pub ids: BTreeSet<String>,
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    pub provides: BTreeSet<String>,
    pub complete: bool,
}

pub fn mod_names(instance: &Path, known: Vec<NamedFile>) -> Vec<NamedFile> {
    let end = Instant::now() + LONGEST;
    let known: HashMap<(String, u64, u64), NamedFile> = known
        .into_iter()
        .filter(|one| one.complete)
        .map(|one| ((one.file.clone(), one.size, one.changed), one))
        .collect();
    let mut found = Vec::new();
    let mut open = Vec::new();
    for (path, about) in listed(&instance.join("mods")) {
        let key = (about.file, about.size, about.changed);
        match known.get(&key) {
            Some(one) => found.push(NamedFile {
                enabled: about.enabled,
                ..one.clone()
            }),
            None => open.push((
                path,
                NamedFile {
                    file: key.0,
                    ..about
                },
            )),
        }
    }
    let part = open.len().div_ceil(READERS).max(1);
    thread::scope(|scope| {
        let readers: Vec<_> = open
            .chunks_mut(part)
            .map(|part| {
                scope.spawn(move || {
                    for (path, one) in part {
                        one.complete = read(path, one, &mut Budget::until(end)).is_some();
                    }
                })
            })
            .collect();
        for reader in readers {
            let _ = reader.join();
        }
    });
    found.extend(open.into_iter().map(|(_, one)| one));
    found.sort_by(|a, b| a.file.cmp(&b.file));
    found
}

fn listed(folder: &Path) -> Vec<(PathBuf, NamedFile)> {
    let files = fs::read_dir(folder).into_iter().flatten().flatten();
    files
        .filter_map(|entry| {
            let name = entry.file_name().into_string().ok()?;
            let file = name.strip_suffix(TURNED_OFF).unwrap_or(&name);
            let about = entry.metadata().ok().filter(fs::Metadata::is_file)?;
            let since = about
                .modified()
                .ok()?
                .duration_since(SystemTime::UNIX_EPOCH);
            file.ends_with(".jar").then(|| {
                let one = NamedFile {
                    file: file.to_owned(),
                    enabled: file.len() == name.len(),
                    size: about.len(),
                    changed: since.map_or(0, |since| since.as_millis() as u64),
                    ..NamedFile::default()
                };
                (entry.path(), one)
            })
        })
        .collect()
}

fn read(path: &Path, one: &mut NamedFile, budget: &mut Budget) -> Option<()> {
    let mut jar = File::open(path).ok()?;
    let is_about = |name: &[u8]| LOADERS.iter().any(|(about, _)| about.as_bytes() == name);
    let (_, abouts): (_, Vec<Entry>) = entries_if(&mut jar, budget, is_about)?;
    one.loaders = loaders_of(&abouts).into_iter().map(str::to_owned).collect();
    let mut is_whole = true;
    for about in &abouts {
        let text = unpack(&mut jar, about, LARGEST_TEXT, budget);
        let text = text.map(|text| String::from_utf8_lossy(&text).into_owned());
        let is_read = text.and_then(|text| {
            if about.name.ends_with(".json") {
                let about = parsed(&text)?;
                one.ids.insert(own_id(&about)?.to_owned());
                one.provides.extend(provided(&about));
            } else {
                let mut content = Content::default();
                read_toml(&text, &mut content, budget)?;
                one.ids.extend(content.ids);
            }
            Some(())
        });
        is_whole &= is_read.is_some();
    }
    is_whole.then_some(())
}
