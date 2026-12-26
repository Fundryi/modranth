use std::sync::LazyLock;

use regex::Regex;

use super::run::Text;
use super::{Mod, Named};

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

pub struct Who {
    known: Vec<Known>,
}

struct Known {
    id: Option<String>,
    name: String,
    file: Option<String>,
    keys: Vec<String>,
}

static TABLES: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    [
        r"(?m)^[ \t]+(?P<file>[^|\n]+?\.jar) *\|(?P<name>[^|\n]+)\|(?P<id>[a-z0-9_]+) *\|",
        r"(?m)^\t\t(?P<name>[^\t\n]+?) [^ \n]+ \((?P<id>[a-z0-9_]+)\)$",
        r"(?m)^\t\t+(?P<id>[a-z][a-z0-9_-]+): (?P<name>[^\n]+?) [^ \n]+$",
        r"(?m)^\t*\| U?[A-Z]+ *\| (?P<id>[^| \n]+) +\| [^|\n]+\| (?P<file>[^|\n]+?\.jar) +\|",
    ]
    .iter()
    .filter_map(|table| Regex::new(table).ok())
    .collect()
});

impl Who {
    pub fn new(mods: &[Mod], texts: &[Text]) -> Self {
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
                }
            })
            .collect();
        let listed = known.len();
        for (text, table) in texts
            .iter()
            .flat_map(|text| TABLES.iter().map(move |table| (text, table)))
        {
            for row in table.captures_iter(&text.body) {
                let part = |group| row.name(group).map(|part| part.as_str().trim());
                let Some(id) = part("id").filter(|id| !NOT_MODS.contains(id)) else {
                    continue;
                };
                let name = part("name").unwrap_or(id);
                let file = part("file");
                let same = known[..listed].iter().position(|entry| {
                    file.is_some_and(|file| {
                        entry.file.as_deref().map(file_name) == Some(file_name(file))
                    }) || entry.keys.contains(&key(id))
                        || entry.keys.contains(&key(name))
                });
                if let Some(entry) = same.map(|at| &mut known[at]) {
                    entry.id.get_or_insert_with(|| id.to_owned());
                    entry.keys.push(key(id));
                } else if !known.iter().any(|entry| entry.id.as_deref() == Some(id)) {
                    known.push(Known {
                        id: Some(id.to_owned()),
                        name: name.to_owned(),
                        file: file.map(|file| file_name(file).to_owned()),
                        keys: vec![key(id), key(name)],
                    });
                }
            }
        }
        for entry in &mut known {
            entry.keys.retain(|key| key.len() > 2);
        }
        Self { known }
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
            let key = key(text);
            self.known
                .iter()
                .find(|entry| entry.id.as_deref() == Some(text))
                .or_else(|| self.known.iter().find(|entry| entry.keys.contains(&key)))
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

    pub fn with_file(&self, file: &str) -> Option<Named> {
        self.known
            .iter()
            .find(|entry| entry.file.as_deref().map(file_name) == Some(file_name(file)))
            .map(Known::named)
    }

    pub fn by_class(&self, class: &str) -> Option<Named> {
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
        parts
            .iter()
            .skip(1)
            .filter(|part| own(part))
            .find_map(|part| self.known.iter().find(|entry| entry.keys.contains(part)))
            .map(Known::named)
    }

    pub fn by_config(&self, config: &str) -> Option<Named> {
        let parts: Vec<&str> = config
            .split('.')
            .filter(|part| !["json", "json5"].contains(part) && !COMMON.contains(part))
            .collect();
        let whole = parts
            .iter()
            .map(|part| stem(part))
            .find(|part| part.len() > 2)?;
        let known = self.known.iter().find(|entry| entry.keys.contains(&whole));
        Some(known.map_or_else(
            || Named {
                name: parts[0].to_owned(),
                file: None,
            },
            Known::named,
        ))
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
