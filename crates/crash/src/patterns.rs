use std::cmp::Ordering;
use std::collections::HashMap;
use std::sync::LazyLock;

use regex::{Captures, Regex, RegexBuilder};
use serde::Deserialize;

use super::mods::{Who, part_of_fabric_api};
use super::run::Text;
use super::{Kind, Named, Need, Proof, Sure};
use crate::quoted;

pub const FILES: [(&str, &str); 8] = [
    ("java", include_str!("patterns/java.json")),
    ("memory", include_str!("patterns/memory.json")),
    ("graphics", include_str!("patterns/graphics.json")),
    ("mixin", include_str!("patterns/mixin.json")),
    ("fabric", include_str!("patterns/fabric.json")),
    ("forge", include_str!("patterns/forge.json")),
    ("quilt", include_str!("patterns/quilt.json")),
    ("world", include_str!("patterns/world.json")),
];

const MOST_HITS: usize = 40;
const MOST_LISTED: usize = 200;
const LONGEST_VALUE: usize = 120;
const LONGEST_PROOF: usize = 200;
const HIDDEN_BY_APP: &str = "{IPV4_ADDRESS}";
pub const HIDDEN_VERSION: &str = "a version hidden by the app";

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Weight {
    Refused,
    Failed,
    Hint,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Entry {
    pub id: String,
    pub kind: Weight,
    pub sure: Sure,
    #[serde(default, rename = "in")]
    pub kinds: Vec<Kind>,
    pub find: Vec<String>,
    pub what: String,
    pub fix: String,
}

pub struct Pattern {
    pub entry: Entry,
    find: Vec<Regex>,
}

pub struct Hit {
    pub mods: Vec<Named>,
    pub needs: Vec<Need>,
    pub values: Values,
    pub proof: Proof,
    pub at: (usize, usize),
    pub is_warning: bool,
    pub went_on: bool,
    pub in_report: bool,
    pub in_last: bool,
    pub survived: bool,
    pub follows: bool,
    pub noticed_in: Vec<Named>,
}

pub type Values = HashMap<String, String>;

static PATTERNS: LazyLock<Vec<Pattern>> = LazyLock::new(|| {
    FILES
        .iter()
        .filter_map(|(_, json)| serde_json::from_str::<Vec<Entry>>(json).ok())
        .flatten()
        .map(|entry| Pattern {
            find: entry
                .find
                .iter()
                .filter_map(|find| compile(find).ok())
                .collect(),
            entry,
        })
        .collect()
});

pub fn compile(find: &str) -> Result<Regex, regex::Error> {
    RegexBuilder::new(find).multi_line(true).build()
}

pub fn search(texts: &[Text], who: &Who) -> Vec<(&'static Pattern, Vec<Hit>)> {
    let mut taken: Vec<Vec<(usize, usize)>> = vec![Vec::new(); texts.len()];
    PATTERNS
        .iter()
        .enumerate()
        .map(|(index, pattern)| {
            let mut hits = Vec::new();
            for (number, (text, taken)) in texts.iter().zip(&mut taken).enumerate() {
                if !pattern.entry.kinds.is_empty() && !pattern.entry.kinds.contains(&text.kind) {
                    continue;
                }
                for find in &pattern.find {
                    for found in find.captures_iter(&text.body).take(MOST_HITS) {
                        let line = text.line_start(found.get_match().start());
                        if taken.iter().any(|(at, by)| *at == line && *by != index) {
                            continue;
                        }
                        taken.push((line, index));
                        hits.push(hit((number, text), find, &found, who));
                    }
                }
            }
            (pattern, hits)
        })
        .filter(|(_, hits)| !hits.is_empty())
        .collect()
}

fn hit((number, text): (usize, &Text), find: &Regex, found: &Captures, who: &Who) -> Hit {
    let named = || {
        find.capture_names()
            .flatten()
            .filter_map(|name| Some((name, found.name(name)?)))
    };
    let mut values: Values = named()
        .map(|(name, part)| (name.to_owned(), short(part.as_str().trim(), LONGEST_VALUE)))
        .filter(|(_, value)| !value.is_empty())
        .collect();
    for key in ["version", "found"] {
        if let Some(version) = values.get_mut(key)
            && version.contains(HIDDEN_BY_APP)
        {
            HIDDEN_VERSION.clone_into(version);
        }
    }
    let at = named()
        .map(|(_, part)| part.start())
        .min()
        .unwrap_or_else(|| found.get_match().start());

    let mut mods = Vec::new();
    for (name, id, file, key) in [
        ("mod", "id", "file", "mod"),
        ("mod2", "id2", "file2", "mod2"),
    ] {
        let value = |group: &str| found.name(group).map(|part| part.as_str().trim());
        let named = who.named(value(name), value(id), value(file)).or_else(|| {
            if key == "mod" {
                value("config").and_then(|config| who.by_config(config))
            } else {
                value("class").and_then(|class| who.by_class(class))
            }
        });
        values.remove(key);
        if let Some(named) = named.filter(|named| !mods.contains(named)) {
            values.insert(key.to_owned(), quoted(&named.name));
            mods.push(named);
        }
    }
    if let Some(files) = found.name("files") {
        let listed: Vec<Named> = files
            .as_str()
            .split(['\n', ','])
            .map(|file| file.trim().trim_start_matches("- "))
            .filter(|file| !file.is_empty())
            .take(MOST_LISTED)
            .filter_map(|file| who.named(None, None, Some(file)))
            .collect();
        mods = listed;
        values.insert("mod".to_owned(), names_of(&mods));
    }

    let needs = needs(found, &values);
    if !needs.is_empty() {
        let is_hidden = values
            .get("version")
            .is_some_and(|version| version == HIDDEN_VERSION);
        if !is_hidden && needs.iter().all(|need| need.version.is_none()) {
            values.remove("version");
        }
        let needed: Vec<String> = needs.iter().map(|need| quoted(need.readable())).collect();
        values.insert("need".to_owned(), joined(needed.iter().map(String::as_str)));
    }
    if let Some(turn) = turn(&values) {
        values.insert("turn".to_owned(), turn.to_owned());
    }
    if let Some(class) = values.get_mut("class") {
        *class = class.replace('/', ".");
    }
    if let Some(java) = values
        .get("classfile")
        .and_then(|class| class.parse::<u32>().ok())
    {
        values.insert(
            "java_needed".to_owned(),
            java.saturating_sub(44).to_string(),
        );
    }
    if values
        .get("version")
        .is_some_and(|version| ["any version", "*"].contains(&version.as_str()))
    {
        values.remove("version");
    }
    Hit {
        mods,
        needs,
        values,
        proof: text.proof(at),
        at: (number, at),
        is_warning: text.is_warning(at),
        went_on: text.went_on_after(at),
        in_report: matches!(text.kind, Kind::Crash | Kind::Java),
        in_last: false,
        survived: false,
        follows: false,
        noticed_in: Vec::new(),
    }
}

fn turn(values: &Values) -> Option<&'static str> {
    let numbers = |name: &str| -> Option<Vec<u32>> {
        let mut parts = values
            .get(name)?
            .split(|letter: char| !(letter.is_ascii_digit() || letter == '.'));
        let version = parts.find(|part| {
            part.contains('.') && part.starts_with(|first: char| first.is_ascii_digit())
        })?;
        Some(
            version
                .split('.')
                .filter_map(|part| part.parse().ok())
                .collect(),
        )
    };
    let (wanted, found) = (numbers("version")?, numbers("found")?);
    let length = wanted.len().min(found.len());
    match found[..length].cmp(&wanted[..length]) {
        Ordering::Greater => Some("an older"),
        Ordering::Less => Some("a newer"),
        Ordering::Equal => None,
    }
}

fn needs(found: &Captures, values: &Values) -> Vec<Need> {
    static ONE: LazyLock<Option<Regex>> =
        LazyLock::new(|| Regex::new(r"([A-Za-z0-9_.-]+)(?:@([\[(][^\])]*[\])])?)?").ok());
    if let (Some(list), Some(one)) = (found.name("needs"), ONE.as_ref()) {
        return one
            .captures_iter(list.as_str())
            .take(MOST_LISTED)
            .map(|part| Need::new(&part[1], None, part.get(2).map(|version| version.as_str())))
            .collect();
    }
    let readable = values.get("need_name").map(String::as_str);
    let version = values.get("version").map(String::as_str);
    let id = values.get("need").map(String::as_str).or(readable);
    id.map(|id| Need::new(id, readable.filter(|name| *name != id), version))
        .into_iter()
        .collect()
}

pub fn names_of<'a>(mods: impl IntoIterator<Item = &'a Named>) -> String {
    let names: Vec<String> = mods.into_iter().map(|named| quoted(&named.name)).collect();
    joined(names.iter().map(String::as_str))
}

pub fn joined<'a>(parts: impl Iterator<Item = &'a str>) -> String {
    let mut all: Vec<&str> = Vec::new();
    for part in parts {
        if !all.contains(&part) {
            all.push(part);
        }
    }
    let more = all.len().saturating_sub(6);
    all.truncate(6);
    match (all.split_last(), more) {
        (Some((last, [])), _) => (*last).to_owned(),
        (Some((last, rest)), 0) => format!("{} and {last}", rest.join(", ")),
        (Some(_), more) => format!("{} and {more} more", all.join(", ")),
        (None, _) => String::new(),
    }
}

pub fn fill(template: &str, values: &Values) -> String {
    let mut out = String::new();
    let mut rest = template;
    while let Some(open) = rest.find('[') {
        let close = rest[open..]
            .find(']')
            .map_or(rest.len(), |close| open + close);
        out.push_str(&put(&rest[..open], values).unwrap_or_else(|text| text));
        if let Some(text) = rest[open + 1..close]
            .split('|')
            .find_map(|text| put(text, values).ok())
        {
            out.push_str(&text);
        }
        rest = rest.get(close + 1..).unwrap_or_default();
    }
    out.push_str(&put(rest, values).unwrap_or_else(|text| text));
    let first = template.trim_start_matches('[').split(']').next();
    let mut names = first.unwrap_or_default().split('|');
    if names.any(|name| {
        let name = name
            .strip_prefix('{')
            .and_then(|name| name.split('}').next());
        name.is_some_and(|name| values.contains_key(name))
    }) {
        return out;
    }
    let mut letters = out.chars();
    letters
        .next()
        .map(|first| first.to_uppercase().chain(letters).collect())
        .unwrap_or_default()
}

fn put(template: &str, values: &Values) -> Result<String, String> {
    let mut out = String::new();
    let mut complete = true;
    for (index, part) in template.split(['{', '}']).enumerate() {
        if index % 2 == 0 {
            out.push_str(part);
        } else if let Some(value) = values.get(part) {
            out.push_str(value);
        } else {
            complete = false;
            out.push_str(match part {
                "mod" => "a mod",
                "mod2" | "need" => "another mod",
                "version" => "in another version",
                _ => "something unknown",
            });
        }
    }
    if complete { Ok(out) } else { Err(out) }
}

pub fn short(text: &str, most: usize) -> String {
    match text.char_indices().nth(most) {
        Some((end, _)) => format!("{}...", &text[..end]),
        None => text.to_owned(),
    }
}

pub fn proof_line(line: &str) -> String {
    short(line.trim(), LONGEST_PROOF)
}

impl Need {
    pub fn new(id: &str, title: Option<&str>, version: Option<&str>) -> Self {
        let part_of_fabric_api = ["fabric", "fabric-api"].contains(&id) || part_of_fabric_api(id);
        Self {
            name: if part_of_fabric_api { "fabric-api" } else { id }.to_owned(),
            title: if part_of_fabric_api {
                Some("Fabric API".to_owned())
            } else {
                title.map(str::to_owned)
            },
            version: version
                .filter(|_| !part_of_fabric_api || id == "fabric-api")
                .filter(|version| !version.contains(HIDDEN_BY_APP) && *version != HIDDEN_VERSION)
                .map(|version| version.trim_start_matches("version ").to_owned()),
        }
    }

    fn readable(&self) -> &str {
        self.title.as_deref().unwrap_or(&self.name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const GIVEN: [&str; 7] = [
        "minecraft",
        "loader",
        "loader_version",
        "memory",
        "java",
        "java_needed",
        "turn",
    ];

    #[test]
    fn every_pattern_can_be_used() {
        for (file, json) in FILES {
            let entries: Vec<Entry> =
                serde_json::from_str(json).unwrap_or_else(|error| panic!("{file}.json: {error}"));
            for entry in entries {
                for find in &entry.find {
                    let find = compile(find)
                        .unwrap_or_else(|error| panic!("{file}.json, {}: {error}", entry.id));
                    let groups: Vec<&str> = find.capture_names().flatten().collect();
                    for text in [&entry.what, &entry.fix] {
                        let needed = text
                            .split('[')
                            .map(|part| part.rsplit_once(']').map_or(part, |(_, after)| after));
                        let first = text.split('[').next().unwrap_or_default();
                        let names = needed
                            .skip(1)
                            .chain([first])
                            .flat_map(|part| part.split(['{', '}']).skip(1).step_by(2));
                        for name in names {
                            let known = GIVEN.contains(&name)
                                || groups.contains(&name)
                                || match name {
                                    "mod" => ["id", "file", "files", "config"]
                                        .iter()
                                        .any(|group| groups.contains(group)),
                                    "mod2" => {
                                        ["id2", "class"].iter().any(|group| groups.contains(group))
                                    }
                                    "need" => ["need_name", "needs"]
                                        .iter()
                                        .any(|group| groups.contains(group)),
                                    _ => false,
                                };
                            assert!(
                                known,
                                "{file}.json, {}: nothing gives {{{name}}} for {}",
                                entry.id,
                                find.as_str()
                            );
                        }
                    }
                }
            }
        }
    }
}
