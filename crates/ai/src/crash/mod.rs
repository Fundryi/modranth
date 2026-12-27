mod mods;
mod patterns;
mod run;
mod trace;

use std::cmp::Reverse;

use serde::{Deserialize, Serialize};

use crate::mod_files::ModFile;
use mods::Who;
use patterns::{Hit, Pattern, Values, Weight, fill, joined};
pub use run::files_of_run;
use run::{End, Run, STOPPED};

const MOST_CAUSES: usize = 3;
const MOST_NAMES: usize = 24;
const MOST_SENTENCES: usize = 3;

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Evidence {
    pub instance: Instance,
    pub files: Vec<LogFile>,
    pub mods: Vec<Mod>,
    #[serde(skip)]
    pub mod_files: Vec<ModFile>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Instance {
    pub name: String,
    pub minecraft: Option<String>,
    pub loader: Option<String>,
    pub loader_version: Option<String>,
    pub memory: Option<u32>,
    pub java: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct LogFile {
    pub kind: Kind,
    pub name: String,
    pub at: Option<String>,
    pub text: String,
    #[serde(default)]
    pub cut: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Launcher,
    Game,
    Crash,
    Java,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Mod {
    pub name: String,
    pub file: String,
    pub project: Option<String>,
    pub slug: Option<String>,
    pub version: Option<String>,
    pub enabled: bool,
}

#[derive(Debug, Default, Serialize)]
pub struct Diagnosis {
    pub crashed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit: Option<String>,
    pub causes: Vec<Cause>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub changed_since: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct Cause {
    pub id: String,
    pub what: String,
    pub sure: Sure,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub mods: Vec<Named>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub noticed_in: Vec<Named>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub needs: Vec<Need>,
    pub fix: String,
    pub proof: Vec<Proof>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Sure {
    Low,
    Medium,
    High,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Named {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Need {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Proof {
    pub file: String,
    pub line: usize,
    pub text: String,
}

impl Diagnosis {
    pub fn is_unsure(&self) -> bool {
        self.crashed
            && self
                .causes
                .first()
                .is_none_or(|cause| cause.sure == Sure::Low)
    }

    pub fn add_changes(&mut self, changed: Vec<String>) {
        if let Some(cause) = self.causes.first_mut() {
            cause
                .mods
                .sort_by_key(|named| !changed.contains(&named.name));
        }
        self.changed_since = changed;
    }
}

type Place = (Weight, bool, Reverse<Sure>, usize);

pub fn explain(evidence: &Evidence) -> Diagnosis {
    let run = Run::read(evidence);
    if run.end == End::Fine {
        return Diagnosis {
            exit: run.exit,
            ..Diagnosis::default()
        };
    }
    let who = Who::new(&evidence.mods, &evidence.mod_files, &run.texts);
    let found = patterns::search(&run.texts, &who);
    let refused = found
        .iter()
        .any(|(pattern, _)| pattern.entry.kind == Weight::Refused);
    if run.end == End::Open && !refused {
        return Diagnosis {
            exit: run.exit,
            ..Diagnosis::default()
        };
    }

    let has_report = run
        .texts
        .iter()
        .any(|text| matches!(text.kind, Kind::Crash | Kind::Java));
    let given = given(&evidence.instance);
    let mut causes: Vec<(Place, Cause)> = Vec::new();
    let mut open: Vec<(&Pattern, Vec<Hit>)> = found;
    let died_in_java = run.texts.iter().any(|text| text.kind == Kind::Java);
    while !open.is_empty() {
        let id = open[0].0.entry.id.clone();
        let weight = open[0].0.entry.kind;
        let (same, rest) = open
            .into_iter()
            .partition(|(pattern, _)| pattern.entry.id == id && pattern.entry.kind == weight);
        open = rest;
        let place = causes.len() + 1;
        let mut found = cause(same, &given, has_report, place);
        if died_in_java && weight == Weight::Refused && found.0.1 {
            found.0 = (Weight::Failed, true, Reverse(Sure::Low), place);
            found.1.sure = Sure::Low;
        }
        causes.push(found);
    }
    let named_by_log = causes.iter().any(|((weight, outside, sure, _), cause)| {
        *weight == Weight::Refused
            || (*weight == Weight::Failed
                && !outside
                && *sure == Reverse(Sure::High)
                && !cause.mods.is_empty())
    });
    if !named_by_log && let Some(cause) = trace::explain(&run.texts, &who) {
        let known = causes.iter().any(|((weight, outside, ..), other)| {
            *weight == Weight::Failed
                && !outside
                && !other.mods.is_empty()
                && cause.mods.iter().all(|named| other.mods.contains(named))
        });
        let others = causes.iter().any(|((weight, outside, ..), other)| {
            *weight == Weight::Failed && !outside && !other.mods.is_empty()
        });
        let ticking = causes
            .iter_mut()
            .find(|((_, outside, ..), other)| !outside && other.id.starts_with("ticking-"));
        if !known
            && cause.sure > Sure::Low
            && cause.id == "mod-crashed"
            && let Some((_, ticking)) = ticking
        {
            let names = joined(cause.mods.iter().map(|named| named.name.as_str()));
            ticking.what = format!("{} The code that failed belongs to {names}.", ticking.what);
            ticking.fix = format!(
                "{} If the world still crashes, go back to a backup of the world.",
                cause.fix
            );
            ticking.noticed_in = std::mem::replace(&mut ticking.mods, cause.mods);
            ticking.proof.extend(cause.proof);
            ticking.proof.truncate(3);
        } else if !known {
            let fits = cause.id != "mods-do-not-fit";
            let place = if others && fits { causes.len() + 1 } else { 0 };
            causes.push(((Weight::Failed, false, Reverse(cause.sure), place), cause));
        }
    }
    causes.sort_by_key(|(place, _)| *place);
    if let Some((first, ..)) = causes.first().map(|(place, _)| *place) {
        causes.retain(|((weight, ..), _)| {
            *weight == first || (first == Weight::Failed && *weight == Weight::Failed)
        });
    }
    if causes
        .first()
        .is_some_and(|(_, cause)| cause.sure > Sure::Low)
    {
        causes.retain(|(_, cause)| cause.sure > Sure::Low);
    }
    let mut said: Vec<String> = Vec::new();
    causes.retain(|(_, cause)| {
        let new =
            cause.needs.is_empty() || cause.needs.iter().any(|need| !said.contains(&need.name));
        said.extend(cause.needs.iter().map(|need| need.name.clone()));
        new
    });
    causes.truncate(MOST_CAUSES);
    if let Some((_, cause)) = causes.first_mut() {
        trace::lacking(&run.texts, &who, cause);
        trace::native(&run.texts, &who, cause);
    }
    for (_, cause) in causes.iter_mut().skip(1) {
        cause.proof.truncate(1);
    }
    Diagnosis {
        crashed: true,
        exit: run
            .exit
            .map(|exit| exit.replace(&format!(" ({STOPPED})"), "")),
        causes: causes.into_iter().map(|(_, cause)| cause).collect(),
        changed_since: Vec::new(),
    }
}

fn cause(
    found: Vec<(&Pattern, Vec<Hit>)>,
    given: &Values,
    has_report: bool,
    place: usize,
) -> (Place, Cause) {
    let entry = &found[0].0.entry;
    let outside = has_report
        && !found
            .iter()
            .flat_map(|(_, hits)| hits)
            .any(|hit| hit.in_report);
    let mut sure = found
        .iter()
        .map(|(pattern, _)| pattern.entry.sure)
        .max()
        .unwrap_or(entry.sure);
    if outside && entry.kind == Weight::Failed {
        sure = Sure::Low;
    }
    let mut cause = Cause {
        id: entry.id.clone(),
        what: String::new(),
        sure,
        mods: Vec::new(),
        noticed_in: Vec::new(),
        needs: Vec::new(),
        fix: String::new(),
        proof: Vec::new(),
    };
    let mut sentences: Vec<String> = Vec::new();
    let mut fixes: Vec<(&str, Vec<Values>)> = Vec::new();
    let mut hits: Vec<(&Pattern, &Hit)> = found
        .iter()
        .flat_map(|(pattern, hits)| hits.iter().map(move |hit| (*pattern, hit)))
        .collect();
    hits.sort_by_key(|(_, hit)| hit.mods.is_empty() && hit.needs.is_empty());
    for (pattern, hit) in hits {
        let mut values = given.clone();
        values.extend(hit.values.clone());
        let known = !(cause.mods.is_empty() && cause.needs.is_empty())
            && hit
                .mods
                .iter()
                .all(|named| cause.mods.iter().any(|other| named.same_as(other)))
            && hit
                .needs
                .iter()
                .all(|need| cause.needs.iter().any(|other| other.name == need.name));
        let sentence = fill(&pattern.entry.what, &values);
        if known || sentences.contains(&sentence) {
            continue;
        }
        sentences.push(sentence);
        cause.mods.extend(
            hit.mods
                .iter()
                .filter(|named| !cause.mods.iter().any(|other| named.same_as(other)))
                .cloned()
                .collect::<Vec<_>>(),
        );
        for need in &hit.needs {
            match cause.needs.iter_mut().find(|other| other.name == need.name) {
                Some(other) if other.version.is_none() => other.version.clone_from(&need.version),
                Some(_) => {}
                None => cause.needs.push(need.clone()),
            }
        }
        if cause.proof.len() < 3 {
            cause.proof.push(hit.proof.clone());
        }
        match fixes.iter_mut().find(|(fix, _)| *fix == pattern.entry.fix) {
            Some((_, all)) => all.push(values),
            None => fixes.push((&pattern.entry.fix, vec![values])),
        }
    }
    let more = sentences.len().saturating_sub(MOST_SENTENCES);
    sentences.truncate(MOST_SENTENCES);
    if more > 0 {
        sentences.push(format!("And {more} more like this."));
    }
    cause.what = sentences.join(" ");
    cause.fix = fixes
        .iter()
        .take(2)
        .map(|(fix, all)| fill(fix, &together(all)))
        .collect::<Vec<_>>()
        .join(" ");
    cause.mods.truncate(MOST_NAMES);
    cause.needs.truncate(MOST_NAMES);
    ((entry.kind, outside, Reverse(sure), place), cause)
}

fn together(all: &[Values]) -> Values {
    let mut names: Vec<&String> = all.iter().flat_map(Values::keys).collect();
    names.sort_unstable();
    names.dedup();
    names
        .into_iter()
        .filter_map(|name| {
            let values: Vec<&str> = all
                .iter()
                .filter_map(|values| values.get(name))
                .map(String::as_str)
                .collect();
            let one = values.iter().all(|value| *value == values[0]) && values.len() == all.len();
            (one || ["mod", "mod2", "need"].contains(&name.as_str()))
                .then(|| (name.clone(), joined(values.into_iter())))
        })
        .collect()
}

fn given(instance: &Instance) -> Values {
    [
        ("minecraft", instance.minecraft.clone()),
        ("loader", instance.loader.clone()),
        ("loader_version", instance.loader_version.clone()),
        ("memory", instance.memory.map(|memory| memory.to_string())),
        ("java", instance.java.clone()),
    ]
    .into_iter()
    .filter_map(|(name, value)| Some((name.to_owned(), value?)))
    .collect()
}

#[cfg(test)]
mod tests;
