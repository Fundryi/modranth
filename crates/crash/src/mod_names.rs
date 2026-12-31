use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::mod_files::{
    Budget, Content, Entry, LARGEST_TEXT, LOADERS, entries_if, loaders_of, own_id, parsed,
    provided, read_toml, unpack,
};

const LONGEST: Duration = Duration::from_secs(20);
const READERS: usize = 4;
const MOST_NAMES: usize = 1000;
const LONGEST_NAME: usize = 512;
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
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub needs: BTreeMap<String, BTreeSet<String>>,
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    pub holds: BTreeSet<String>,
    pub complete: bool,
}

impl NamedFile {
    fn has_too_many_names(&self) -> bool {
        let own = [&self.ids, &self.provides, &self.holds];
        own.into_iter().chain(self.needs.values()).any(|names| {
            names.len() > MOST_NAMES || names.iter().any(|name| name.len() > LONGEST_NAME)
        })
    }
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
                        let unread = one.clone();
                        one.complete = read(path, one, &mut Budget::until(end)).is_some();
                        if one.has_too_many_names() {
                            *one = unread;
                        }
                    }
                })
            })
            .collect();
        for reader in readers {
            let _ = reader.join();
        }
    });
    found.extend(open.into_iter().map(|(_, one)| one));
    let changed = with_changed_needs(&instance.join("config"));
    for one in found
        .iter_mut()
        .filter(|one| !one.ids.is_disjoint(&changed))
    {
        one.needs.clear();
    }
    found.sort_by(|a, b| a.file.cmp(&b.file));
    found
}

fn with_changed_needs(config: &Path) -> BTreeSet<String> {
    let text = |name: &str| {
        let mut text = String::new();
        let file = File::open(config.join(name)).ok()?;
        file.take(LARGEST_TEXT as u64)
            .read_to_string(&mut text)
            .ok()?;
        Some(text)
    };
    let fabric = text("fabric_loader_dependencies.json").and_then(|text| parsed(&text));
    let fabric = fabric.unwrap_or_default();
    let of_fabric = fabric["overrides"].as_object().into_iter().flatten();
    let of_fabric = of_fabric
        .filter(|(_, change)| {
            ["-depends", "depends"]
                .iter()
                .any(|key| change[*key].is_object())
        })
        .map(|(id, _)| id.clone());
    let neoforge = text("fml.toml").unwrap_or_default();
    let of_neoforge = neoforge.lines().filter_map(|line| {
        let (id, change) = line.split_once('=')?;
        let id = id.trim().trim_start_matches("dependencyOverrides.");
        let is_change = !id.starts_with('#') && change.contains("\"-");
        is_change.then(|| id.trim_matches('"').to_owned())
    });
    of_fabric.chain(of_neoforge).collect()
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
    let is_about = |name: &str| LOADERS.iter().any(|(about, _)| *about == name);
    let is_wanted =
        |name: &[u8]| name.ends_with(b".jar") || str::from_utf8(name).is_ok_and(is_about);
    let (_, entries): (_, Vec<Entry>) = entries_if(&mut jar, budget, is_wanted)?;
    let (abouts, jars): (Vec<Entry>, Vec<Entry>) =
        entries.into_iter().partition(|entry| is_about(&entry.name));
    if abouts.len() > LOADERS.len() {
        return None;
    }
    let name_of = |jar: Entry| Some(jar.name.rsplit('/').next()?.to_owned());
    one.holds = jars.into_iter().filter_map(name_of).collect();
    one.loaders = loaders_of(&abouts).into_iter().map(str::to_owned).collect();
    let mut is_whole = true;
    for about in &abouts {
        let text = unpack(&mut jar, about, LARGEST_TEXT, budget);
        let text = text.map(|text| String::from_utf8_lossy(&text).into_owned());
        let loader = LOADERS.iter().find(|(name, _)| *name == about.name)?.1;
        let is_read = text.and_then(|text| {
            if about.name.ends_with(".json") {
                let about = parsed(&text)?;
                one.needs.insert(loader.to_owned(), needs_in_json(&about));
                one.ids.insert(own_id(&about)?.to_owned());
                one.provides.extend(provided(&about));
            } else {
                let mut content = Content::default();
                read_toml(&text, &mut content, budget)?;
                one.ids.extend(content.ids);
                one.needs.insert(loader.to_owned(), needs_in_toml(&text));
            }
            Some(())
        });
        is_whole &= is_read.is_some();
    }
    is_whole.then_some(())
}

fn needs_in_json(about: &Value) -> BTreeSet<String> {
    let of_fabric = about["depends"].as_object().into_iter().flatten();
    let of_quilt = about["quilt_loader"]["depends"]
        .as_array()
        .into_iter()
        .flatten();
    let of_quilt = of_quilt
        .filter(|one| one["optional"].as_bool() != Some(true) && one["unless"].is_null())
        .filter_map(|one| one.as_str().or_else(|| one["id"].as_str()))
        .filter_map(|id| id.rsplit(':').next());
    of_fabric
        .map(|(id, _)| id.as_str())
        .chain(of_quilt)
        .map(str::to_owned)
        .collect()
}

fn needs_in_toml(about: &str) -> BTreeSet<String> {
    let mut needs = BTreeSet::new();
    let mut block: Option<HashMap<&str, &str>> = None;
    for line in about.lines().map(str::trim).chain(["["]) {
        if line.starts_with('[') {
            let need = block.take().unwrap_or_default();
            let is_needed = match (need.get("type"), need.get("mandatory")) {
                (Some(kind), _) => kind.eq_ignore_ascii_case("required"),
                (_, Some(is_needed)) => *is_needed == "true",
                _ => true,
            };
            let is_here = !need
                .get("side")
                .is_some_and(|side| side.eq_ignore_ascii_case("server"));
            if is_needed && is_here {
                needs.extend(need.get("modId").map(|id| (*id).to_owned()));
            }
            block = line.starts_with("[[dependencies").then(HashMap::new);
        } else if let (Some(block), Some((key, value))) = (&mut block, line.split_once('=')) {
            let value = value.split('#').next().unwrap_or_default().trim();
            block.insert(key.trim(), value.trim_matches(['"', '\'']));
        }
    }
    needs
}
