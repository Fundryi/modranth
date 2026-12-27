use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::LazyLock;

use regex::Regex;

use super::run::Text;
use super::{Mod, Named};
use crate::mod_files::{Content, ModFiles, package_of};

const NOT_MODS: [&str; 12] = [
    "minecraft",
    "java",
    "forge",
    "neoforge",
    "fabricloader",
    "fabric-loader",
    "quilt_loader",
    "fml",
    "mcp",
    "unknown",
    "(unknown)",
    "mixinextras",
];
const LOADERS: [&str; 9] = [
    "fabric",
    "forge",
    "neoforge",
    "quilt",
    "mod",
    "mc",
    "minecraft",
    "client",
    "universal",
];
const COMMON: [&str; 26] = [
    "client",
    "common",
    "server",
    "core",
    "main",
    "mods",
    "minecraft",
    "mixin",
    "mixins",
    "util",
    "utils",
    "impl",
    "api",
    "world",
    "entity",
    "block",
    "item",
    "render",
    "fabric",
    "forge",
    "neoforge",
    "quilt",
    "library",
    "config",
    "compat",
    "github",
];

const AUTHOR_PARTS: usize = 3;
const MOST_ROWS: usize = 2000;
const LONGEST_ID: usize = 100;
const MOST_WORDS: usize = 12;

pub struct Who {
    known: Vec<Known>,
    files: Files,
}

#[derive(Default)]
struct Files {
    own: HashMap<String, BTreeSet<usize>>,
    inside: HashMap<String, BTreeSet<usize>>,
    off: HashMap<String, BTreeSet<usize>>,
    authors: HashSet<String>,
    configs: HashMap<String, BTreeSet<usize>>,
    depends: HashMap<usize, BTreeSet<String>>,
    complete: bool,
}

struct Known {
    id: Option<String>,
    name: String,
    file: Option<String>,
    keys: Vec<String>,
    endings: Vec<String>,
    inside: BTreeSet<String>,
    on: bool,
}

static TABLES: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    [
        r"(?m)^[ \t]+(?P<file>[^|\n]+?\.jar) *\|(?P<name>[^|\n]+)\|(?P<id>[a-z0-9_]+) *\|",
        r"(?m)^\t\t(?P<name>[^\t\n]+?) [^ \n]+ \((?P<id>[a-z0-9_]+)\)$",
        r"(?m)^\t\t+(?P<id>[a-z][a-z0-9_-]+): (?P<name>[^\n]+?) [^ \n]+$",
        r"(?m)^[ \t]+- (?P<id>[a-z][a-z0-9_-]+) [^ \n]+(?: via: [^\n]*)?$",
        r"(?m)^\t*\| U?[A-Z]+ *\| (?P<id>[^| \n]+) +\| [^|\n]+\| (?P<file>[^|\n]+?\.jar) +\|",
    ]
    .iter()
    .filter_map(|table| Regex::new(table).ok())
    .collect()
});

impl Who {
    pub fn new(mods: &[Mod], files: &ModFiles, texts: &[Text]) -> Self {
        let mut known: Vec<Known> = mods
            .iter()
            .map(|entry| {
                let file = file_name(&entry.file);
                let mut keys = vec![key(&entry.name), stem(file)];
                keys.extend(entry.slug.as_deref().map(key));
                keys.extend(entry.slug.as_deref().map(stem));
                Known {
                    id: None,
                    name: entry.name.clone(),
                    file: Some(entry.file.clone()),
                    keys,
                    endings: endings(entry.slug.iter().chain([&entry.name])),
                    inside: BTreeSet::new(),
                    on: entry.enabled,
                }
            })
            .collect();
        let is_complete = files.complete;
        let mut files = Files::new(files, &mut known);
        files.complete = is_complete && files.has_all(mods);
        let listed = known.len();
        let mut seen: HashSet<String> = known.iter().filter_map(|entry| entry.id.clone()).collect();
        for (text, table) in texts
            .iter()
            .flat_map(|text| TABLES.iter().map(move |table| (text, table)))
        {
            for row in table.captures_iter(&text.body).take(MOST_ROWS) {
                let part = |group| row.name(group).map(|part| part.as_str().trim());
                let new = |id: &&str| !NOT_MODS.contains(id) && id.len() <= LONGEST_ID;
                let Some(id) = part("id").filter(new) else {
                    continue;
                };
                if !seen.insert(id.to_owned()) {
                    continue;
                }
                let name = part("name").unwrap_or(id);
                let file = part("file");
                let (by_id, by_name) = (key(id), key(name));
                let same = known[..listed].iter().position(|entry| {
                    file.is_some_and(|file| {
                        entry.file.as_deref().map(file_name) == Some(file_name(file))
                    }) || entry.keys.contains(&by_id)
                        || entry.keys.contains(&by_name)
                });
                let same = same.or_else(|| ends_with(&known[..listed], &by_id));
                if same.is_none() && only_inside(&known[..listed], id).is_some() {
                    continue;
                }
                if let Some(entry) = same.map(|at| &mut known[at]) {
                    entry.id.get_or_insert_with(|| id.to_owned());
                    entry.keys.push(by_id);
                } else if known.len() < listed + MOST_ROWS {
                    known.push(Known {
                        id: Some(id.to_owned()),
                        name: name.to_owned(),
                        file: file.map(|file| file_name(file).to_owned()),
                        keys: vec![key(id), key(name)],
                        endings: endings([id, name].iter()),
                        inside: BTreeSet::new(),
                        on: true,
                    });
                }
            }
        }
        for entry in &mut known {
            entry.keys.retain(|key| key.len() > 2);
        }
        Self { known, files }
    }

    pub fn named(&self, name: Option<&str>, id: Option<&str>, file: Option<&str>) -> Option<Named> {
        let real =
            |text: &&str| !text.is_empty() && !NOT_MODS.contains(&text.to_lowercase().as_str());
        let id = id.filter(real);
        let file = file.map(file_name).filter(real);
        let name = name.filter(real);
        let by_file = |file: &str| {
            self.known
                .iter()
                .find(|entry| entry.file.as_deref().map(file_name) == Some(file))
        };
        let by_key = |text: &str| {
            let module = part_of_fabric_api(text).then_some("fabric-api");
            module
                .into_iter()
                .chain([text])
                .find_map(|text| self.known(text))
        };
        let known = file
            .and_then(by_file)
            .or_else(|| id.and_then(by_key))
            .or_else(|| name.and_then(by_key));
        match known {
            Some(known) => Some(known.named()),
            None => {
                let name = name.or(id).or(file)?;
                Some(Named {
                    name: name.to_owned(),
                    file: file.map(str::to_owned),
                })
            }
        }
    }

    fn known(&self, text: &str) -> Option<&Known> {
        self.search(text, true).or_else(|| self.search(text, false))
    }

    fn search(&self, text: &str, on: bool) -> Option<&Known> {
        let key = key(text);
        let known = || self.known.iter().filter(move |entry| entry.on == on);
        known()
            .find(|entry| entry.id.as_deref() == Some(text))
            .or_else(|| known().find(|entry| entry.keys.contains(&key)))
            .or_else(|| only_inside(&self.known, text).filter(|entry| entry.on == on))
            .or_else(|| {
                ends_with(&self.known, &key)
                    .map(|at| &self.known[at])
                    .filter(|entry| entry.on == on)
            })
    }

    pub fn installed(&self, id: &str) -> Option<Named> {
        self.search(id, true).map(Known::named)
    }

    pub fn turned_off_by_id(&self, id: &str) -> Option<Named> {
        match self.search(id, true) {
            Some(_) => None,
            None => self.search(id, false).map(Known::named),
        }
    }

    pub fn is_off(&self, named: &Named) -> bool {
        let same = |entry: &&Known| entry.name == named.name && entry.file == named.file;
        self.known.iter().find(same).is_some_and(|entry| !entry.on)
    }

    pub fn turned_off(&self, class: &str) -> Option<(Named, bool)> {
        if let Some(at) =
            find(class, |package| self.files.off.get(package)).and_then(BTreeSet::first)
        {
            return Some((self.known[*at].named(), true));
        }
        self.name_of_class(class, false)
            .map(|(named, _)| (named, false))
    }

    pub fn with_file(&self, file: &str) -> Option<Named> {
        self.known
            .iter()
            .find(|entry| entry.file.as_deref().map(file_name) == Some(file_name(file)))
            .map(Known::named)
    }

    pub fn by_class(&self, class: &str) -> Option<Named> {
        self.by_class_or_guess(class)
            .filter(|(_, is_guess)| !is_guess)
            .map(|(named, _)| named)
    }

    pub fn by_class_or_guess(&self, class: &str) -> Option<(Named, bool)> {
        match self.owners(class).as_slice() {
            [] => self.by_name_of_class(class),
            [owner] => Some((owner.clone(), false)),
            _ => None,
        }
    }

    pub fn owners(&self, class: &str) -> Vec<Named> {
        let (own, inside) = self.carriers(class);
        let all: BTreeSet<usize> = own.into_iter().chain(inside).collect();
        all.into_iter().map(|at| self.known[at].named()).collect()
    }

    pub fn wrote(&self, class: &str) -> Option<Named> {
        let (own, inside) = self.carriers(class);
        match own.as_slice() {
            [one] if inside.iter().all(|at| at == one) => Some(self.known[*one].named()),
            _ => None,
        }
    }

    fn carriers(&self, class: &str) -> (Vec<usize>, Vec<usize>) {
        let parts = package_of(class);
        (1..=parts.len())
            .rev()
            .map(|length| {
                let package = parts[..length].join(".");
                [&self.files.own, &self.files.inside].map(|packages| {
                    let at = packages.get(&package).into_iter().flatten();
                    at.copied().collect::<Vec<usize>>()
                })
            })
            .find(|carriers| carriers.iter().any(|at| !at.is_empty()))
            .map(|[own, inside]| (own, inside))
            .unwrap_or_default()
    }

    pub fn has_nothing_of(&self, class: &str) -> bool {
        let parts = package_of(class);
        let author = parts[..parts.len().min(AUTHOR_PARTS)].join(".");
        self.files.complete
            && self.owners(class).is_empty()
            && !self.files.authors.contains(&author)
    }

    pub fn has_files(&self) -> bool {
        !self.files.own.is_empty()
    }

    pub fn builds_on(&self, one: &Named, other: &Named) -> bool {
        let at = |named: &Named| self.known.iter().position(|entry| entry.named() == *named);
        let (Some(one), Some(other)) = (at(one), at(other)) else {
            return false;
        };
        let other = &self.known[other];
        self.files.depends.get(&one).is_some_and(|depends| {
            depends
                .iter()
                .any(|id| other.id.as_ref() == Some(id) || other.keys.contains(&key(id)))
        })
    }

    pub fn by_name_of_class(&self, class: &str) -> Option<(Named, bool)> {
        self.name_of_class(class, true)
    }

    fn name_of_class(&self, class: &str, on: bool) -> Option<(Named, bool)> {
        let class = class.replace('/', ".");
        let parts: Vec<String> = class
            .split('.')
            .take_while(|part| !part.starts_with(char::is_uppercase))
            .map(key)
            .collect();
        if parts.first().is_some_and(|first| first == "net")
            && parts.get(1).is_some_and(|second| second == "minecraft")
        {
            return None;
        }
        let own = |part: &String| part.len() > 2 && !COMMON.contains(&part.as_str());
        let country = usize::from(parts.first().is_some_and(|first| first.len() < 5));
        let own = || {
            let numbered = parts.iter().enumerate().skip(country);
            numbered.filter(|(_, part)| own(part))
        };
        let exact = own().find_map(|(at, part)| {
            let mut known = self.known.iter().filter(|entry| entry.on == on);
            let entry = known.find(|entry| entry.keys.contains(part))?;
            Some((entry, at))
        });
        exact
            .or_else(|| {
                own().find_map(|(at, part)| {
                    let entry = &self.known[ends_with(&self.known, part)?];
                    (entry.on == on).then_some((entry, at))
                })
            })
            .map(|(entry, at)| (entry.named(), at == 0))
    }

    pub fn by_config(&self, config: &str) -> Option<Named> {
        if let Some(owners) = self.files.configs.get(config)
            && let [owner] = Vec::from_iter(owners).as_slice()
        {
            return Some(self.known[**owner].named());
        }
        let parts: Vec<&str> = config
            .split('.')
            .filter(|part| !["json", "json5"].contains(part) && !COMMON.contains(part))
            .collect();
        let whole = parts
            .iter()
            .map(|part| stem(part))
            .find(|part| part.len() > 2)?;
        let mut on = self.known.iter().filter(|entry| entry.on);
        let known = on.find(|entry| entry.keys.contains(&whole));
        Some(known.map_or_else(
            || Named {
                name: parts[0].to_owned(),
                file: None,
            },
            Known::named,
        ))
    }
}

fn find<'a>(
    class: &str,
    owners: impl Fn(&str) -> Option<&'a BTreeSet<usize>>,
) -> Option<&'a BTreeSet<usize>> {
    let parts = package_of(class);
    (1..=parts.len())
        .rev()
        .find_map(|length| owners(&parts[..length].join(".")))
}

impl Files {
    fn has_all(&self, mods: &[Mod]) -> bool {
        let is_mod = |entry: &Mod| {
            let file = entry.file.replace('\\', "/");
            entry.enabled && file.starts_with("mods/") && file.ends_with(".jar")
        };
        let mut wanted = mods.iter().enumerate().filter(|(_, entry)| is_mod(entry));
        !self.own.is_empty()
            && mods.iter().any(is_mod)
            && wanted.all(|(at, _)| self.depends.contains_key(&at))
    }

    fn new(files: &ModFiles, known: &mut Vec<Known>) -> Self {
        let mut table = Self::default();
        for file in &files.files {
            let same = known.iter().position(|entry| {
                entry.file.as_deref().map(file_name) == Some(&file.file) && entry.on == file.enabled
            });
            let at = same.unwrap_or_else(|| {
                let name = file.own.ids.first().unwrap_or(&file.file).clone();
                let end = if file.enabled { "" } else { ".disabled" };
                known.push(Known {
                    id: None,
                    keys: vec![stem(&file.file)],
                    endings: endings([&name].iter()),
                    name,
                    file: Some(format!("mods/{}{end}", file.file)),
                    inside: BTreeSet::new(),
                    on: file.enabled,
                });
                known.len() - 1
            });
            let entry = &mut known[at];
            entry.id = file.own.ids.first().cloned();
            entry.keys.extend(file.own.ids.iter().map(|id| key(id)));
            if !file.enabled {
                add_packages(&mut table.off, &file.own, at);
                continue;
            }
            entry.inside.clone_from(&file.inside.ids);
            table.depends.insert(at, file.own.depends.clone());
            for (packages, content) in [
                (&mut table.own, &file.own),
                (&mut table.inside, &file.inside),
            ] {
                add_packages(packages, content, at);
                table.authors.extend(content.packages.iter().map(|package| {
                    let parts: Vec<&str> = package.split('.').take(AUTHOR_PARTS).collect();
                    parts.join(".")
                }));
                for config in &content.configs {
                    table.configs.entry(config.clone()).or_default().insert(at);
                }
            }
        }
        table
    }
}

fn add_packages(packages: &mut HashMap<String, BTreeSet<usize>>, content: &Content, at: usize) {
    for package in &content.packages {
        packages.entry(package.clone()).or_default().insert(at);
    }
}

fn only_inside<'a>(known: &'a [Known], id: &str) -> Option<&'a Known> {
    let mut found = known.iter().filter(|entry| entry.inside.contains(id));
    let first = found.next()?;
    found.next().is_none().then_some(first)
}

impl Named {
    pub fn same_as(&self, other: &Self) -> bool {
        self == other || key(&self.name) == key(&other.name)
    }
}

impl Known {
    fn named(&self) -> Named {
        Named {
            name: self.name.clone(),
            file: self.file.clone(),
        }
    }
}

pub fn part_of_fabric_api(id: &str) -> bool {
    let module = id.starts_with("fabric-") || id.starts_with("fabric_");
    module
        && id
            .rsplit_once(['-', '_'])
            .and_then(|(_, last)| last.strip_prefix('v'))
            .is_some_and(|number| number.parse::<u8>().is_ok())
}

pub fn is_code_of(package: &str, named: &Named) -> Option<bool> {
    let name = key(&named.name);
    package
        .split('.')
        .enumerate()
        .filter(|(at, part)| *at > 0 || part.len() > 4)
        .filter(|(_, part)| !COMMON.contains(part))
        .find(|(_, part)| key(part) == name)
        .map(|(at, _)| at == 0)
}

fn ends_with(known: &[Known], key: &str) -> Option<usize> {
    if key.len() < 5 {
        return None;
    }
    let ends = |entry: &Known| entry.endings.iter().any(|ending| ending == key);
    let mut found = known.iter().enumerate().filter(|(_, entry)| ends(entry));
    let (at, _) = found.next()?;
    found.next().is_none().then_some(at)
}

fn endings(titles: impl Iterator<Item = impl AsRef<str>>) -> Vec<String> {
    let mut endings = Vec::new();
    for title in titles {
        let parts = title.as_ref().split(['-', '_', ' ']).take(MOST_WORDS);
        let mut words: Vec<String> = parts.map(key).collect();
        while words
            .last()
            .is_some_and(|last| last.is_empty() || LOADERS.contains(&last.as_str()))
        {
            words.pop();
        }
        endings.extend((1..words.len()).map(|start| words[start..].concat()));
    }
    endings
}

fn file_name(path: &str) -> &str {
    let name = path.trim().rsplit(['/', '\\']).next().unwrap_or(path);
    name.strip_suffix(".disabled").unwrap_or(name)
}

fn key(text: &str) -> String {
    text.chars()
        .filter(|letter| letter.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

fn stem(file: &str) -> String {
    let file = file.strip_suffix(".jar").unwrap_or(file);
    let mut parts: Vec<&str> = file
        .split(['-', '_', ' ', '+'])
        .take_while(|part| {
            let number = part
                .trim_start_matches(['v', 'V'])
                .trim_start_matches("mc")
                .trim_start_matches("MC");
            !number.starts_with(|letter: char| letter.is_ascii_digit())
        })
        .collect();
    while parts.len() > 1
        && parts
            .last()
            .is_some_and(|last| LOADERS.contains(&last.to_lowercase().as_str()))
    {
        parts.pop();
    }
    key(&parts.concat())
}
