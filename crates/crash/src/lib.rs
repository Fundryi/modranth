mod folder;
pub mod mod_files;
mod mod_names;
mod mods;
mod patterns;
mod run;
mod trace;

use std::cell::LazyCell;
use std::cmp::Reverse;

use serde::{Deserialize, Serialize};

pub use folder::why_it_crashed;
use mod_files::{ModFiles, Newer};
pub use mod_names::{NamedFile, mod_names};
use mods::{Foreign, Who};
use patterns::{HIDDEN_VERSION, Hit, Pattern, Values, Weight, fill, joined, names_of};
pub use run::files_of_run;
use run::{CHAT, End, Run, STOPPED};
use trace::Behind;
pub use trace::SIGNS_OF_A_CRASH;

const TICKING: &str = "ticking-";
const LOADING_FAILED: &str = "mod-crashed";
const NEVER_GETS_BETTER: [&str; 4] = [
    "out-of-memory",
    "out-of-code-memory",
    "computer-out-of-memory",
    "disk-full",
];
const MOST_CAUSES: usize = 3;
const IN_A_WORLD: [&str; 3] = [" logged in with entity id ", " joined the game", CHAT];
const MOST_NAMES: usize = 24;
const MOST_SENTENCES: usize = 3;
const NAME_LIMIT: usize = 80;

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Evidence {
    pub instance: Instance,
    pub files: Vec<LogFile>,
    pub mods: Vec<Mod>,
    #[serde(skip)]
    pub mod_files: ModFiles,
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
    #[serde(default = "is_on")]
    pub enabled: bool,
}

fn is_on() -> bool {
    true
}

#[derive(Debug, Default, Serialize)]
pub struct Diagnosis {
    pub crashed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit: Option<String>,
    pub causes: Vec<Cause>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub newer_than_last_good_start: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub ignored_for_another_loader: Vec<String>,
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

#[derive(Clone, Debug, Serialize)]
pub struct Named {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    #[serde(skip)]
    pub is_guess: bool,
}

impl PartialEq for Named {
    fn eq(&self, other: &Self) -> bool {
        (&self.name, &self.file) == (&other.name, &other.file)
    }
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

    pub fn add_newer(&mut self, newer: Newer) {
        if let Some(cause) = self.causes.first_mut().filter(|_| newer.is_clear) {
            cause
                .mods
                .sort_by_key(|named| !newer.names.contains(&named.name));
        }
        self.newer_than_last_good_start = newer.names;
    }
}

pub fn quoted(name: &str) -> String {
    let plain = name.replace(char::is_control, " ").replace('"', "'");
    let line = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    let shown = match line.char_indices().nth(NAME_LIMIT - 1) {
        Some((end, _)) => format!("{}…", &line[..end]),
        None => line,
    };
    format!("\"{shown}\"")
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
    let who = Who::new(evidence, &run.texts);
    let mut found = patterns::search(&run.texts, &who);
    let (last, end) = trace::explain(&run.texts, &who);
    weigh(&mut found, &run.texts, last.as_ref(), end.as_ref());
    let hidden = look_behind(&mut found, &run.texts, &who);
    let last = last
        .filter(|cause| hidden.is_empty() || cause.id == "mixin-failed")
        .filter(|cause| end.is_some() || cause.id == "mixin-failed" || found.is_empty());
    let refused = found.iter().any(|(pattern, hits)| {
        pattern.entry.kind == Weight::Refused && hits.iter().any(|hit| !hit.survived)
    });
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
    let mut explained = false;
    while !open.is_empty() {
        let id = open[0].0.entry.id.clone();
        let weight = open[0].0.entry.kind;
        let (same, rest) = open
            .into_iter()
            .partition(|(pattern, _)| pattern.entry.id == id && pattern.entry.kind == weight);
        open = rest;
        let place = causes.len() + 1;
        let is_final = |hit: &Hit| hit.in_report || hit.in_last;
        let ended_it = same.iter().any(|(_, hits)| hits.iter().any(is_final));
        let is_other = (has_report || end.is_some() || last.is_some()) && !ended_it;
        let mut found = cause(same, &given, is_other, place);
        if let (Weight::Refused, "broken-mod-file", []) =
            (weight, found.1.id.as_str(), found.1.mods.as_slice())
        {
            name_the_damaged(&mut found.1, who.damaged());
        }
        explained |= ended_it
            && found.0.0 == Weight::Failed
            && found.1.mods.is_empty()
            && !found.1.id.starts_with(TICKING)
            && found.1.sure > Sure::Low;
        if found.1.id.starts_with(TICKING) {
            found.0.2 = Reverse(Sure::Low);
            found.1.sure = Sure::Low;
            found.1.noticed_in = std::mem::take(&mut found.1.mods);
        }
        causes.push(found);
    }
    let settings = last.as_ref().is_some_and(trace::is_about_settings);
    let has_named_file = causes
        .iter()
        .any(|(_, cause)| trace::is_about_settings(cause));
    if settings && !has_named_file {
        causes.retain(|(_, cause)| cause.id != LOADING_FAILED);
    }
    let named_by_log = explained
        || causes.iter().any(|((weight, outside, sure, _), cause)| {
            *weight == Weight::Refused
                || (*weight == Weight::Failed
                    && !outside
                    && *sure == Reverse(Sure::High)
                    && !cause.mods.is_empty())
        });
    if !named_by_log && let Some(cause) = last {
        let known = causes.iter().any(|((weight, outside, ..), other)| {
            *weight == Weight::Failed
                && !outside
                && !other.mods.is_empty()
                && !cause.mods.is_empty()
                && cause.mods.iter().all(|named| other.mods.contains(named))
        });
        let others = causes.iter().any(|((weight, outside, ..), other)| {
            *weight == Weight::Failed && !outside && !other.mods.is_empty()
        });
        let ticking = causes
            .iter_mut()
            .find(|((_, outside, ..), other)| !outside && other.id.starts_with(TICKING))
            .filter(|_| ["mod-crashed", "broke-here"].contains(&cause.id.as_str()));
        if let Some((place, ticking)) = ticking {
            blame_the_code(ticking, cause);
            place.2 = Reverse(ticking.sure);
        } else if !known {
            let fits = cause.id != "mods-do-not-fit";
            let place = if others && fits { causes.len() + 1 } else { 0 };
            causes.push(((Weight::Failed, false, Reverse(cause.sure), place), cause));
        }
    }
    if !hidden.is_empty() {
        notice(&mut causes, hidden);
    }
    let by_place = |(place, cause): &(Place, Cause)| {
        (place.0, place.1, place.2.max(Reverse(cause.sure)), place.3)
    };
    causes.sort_by_key(by_place);
    if let Some((_, cause)) = causes.first_mut() {
        trace::lacking(&run.texts, &who, cause);
        trace::native(&run.texts, &who, cause);
    }
    for (_, cause) in &mut causes {
        for_another_loader(cause, &who);
        turned_off(cause, &who);
    }
    causes.sort_by_key(by_place);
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
    let all: Vec<(String, Sure, Vec<Named>)> = causes
        .iter()
        .map(|(_, cause)| (cause.id.clone(), cause.sure, cause.mods.clone()))
        .collect();
    causes.retain(|(_, cause)| !is_only_general(cause, &all));
    let mut said: Vec<String> = Vec::new();
    causes.retain(|(_, cause)| {
        let new =
            cause.needs.is_empty() || cause.needs.iter().any(|need| !said.contains(&need.name));
        said.extend(cause.needs.iter().map(|need| need.name.clone()));
        new
    });
    causes.truncate(MOST_CAUSES);
    for (_, cause) in causes.iter_mut().skip(1) {
        cause.proof.truncate(1);
    }
    Diagnosis {
        crashed: true,
        exit: run
            .exit
            .map(|exit| exit.replace(&format!(" ({STOPPED})"), "")),
        causes: causes.into_iter().map(|(_, cause)| cause).collect(),
        newer_than_last_good_start: Vec::new(),
        ignored_for_another_loader: who.for_another_loader(),
    }
}

fn weigh(
    found: &mut [(&Pattern, Vec<Hit>)],
    texts: &[run::Text],
    named: Option<&Cause>,
    last: Option<&trace::Last>,
) {
    let played = LazyCell::new(|| played(texts));
    let died_in_java = texts.iter().any(|text| text.kind == Kind::Java);
    let named = named.filter(|cause| cause.id != "broke-here");
    for (pattern, hits) in found {
        let is_loading = pattern.entry.id == LOADING_FAILED;
        let stays = NEVER_GETS_BETTER.contains(&pattern.entry.id.as_str());
        for hit in hits.iter_mut() {
            hit.in_last = last.is_some_and(|last| last.holds(&hit.proof));
            if hit.in_report || hit.in_last {
                continue;
            }
            let is_earlier = last.is_some_and(|last| last.is_after(&hit.proof));
            let config = hit.values.get("config");
            let (number, at) = hit.at;
            let text = &texts[number];
            hit.survived = match (pattern.entry.kind, last, config) {
                (Weight::Refused, ..) => {
                    let is_another = |cause: &Cause| {
                        let named = [&cause.mods, &cause.noticed_in];
                        !named
                            .into_iter()
                            .flatten()
                            .any(|one| hit.mods.contains(one))
                    };
                    died_in_java
                        || text.is_advice(at)
                        || (hit.went_on && text.is_remark(at))
                        || played.contains(&hit.proof.file.as_str())
                        || (is_loading && is_earlier && named.is_some_and(is_another))
                }
                (_, _, Some(_)) if hit.is_warning => true,
                (_, Some(last), Some(config)) => {
                    let line = text.body[at..].lines().next().unwrap_or_default();
                    !last.is_about(config, line)
                }
                _ => {
                    (hit.is_warning && is_earlier)
                        || (hit.went_on && last.is_none() && (!stays || text.is_remark(at)))
                }
            };
        }
        if is_loading && hits.len() > 1 {
            let places: Vec<(&run::Text, usize)> = hits
                .iter()
                .map(|hit| (&texts[hit.at.0], hit.at.1))
                .collect();
            for (hit, follows) in hits.iter_mut().zip(trace::follow_from_another(&places)) {
                hit.follows = follows;
            }
        }
    }
}

fn look_behind(
    found: &mut Vec<(&Pattern, Vec<Hit>)>,
    texts: &[run::Text],
    who: &Who,
) -> Vec<(Named, Proof)> {
    let mut hidden: Vec<(Named, Proof)> = Vec::new();
    let mut cleared: Vec<Named> = Vec::new();
    for (pattern, hits) in found.iter_mut() {
        if pattern.entry.id != LOADING_FAILED {
            continue;
        }
        hits.retain_mut(|hit| {
            let (number, at) = hit.at;
            match trace::behind(&texts[number], at, &hit.mods, who) {
                Behind::Itself => true,
                Behind::Mixin => {
                    hidden.extend(
                        hit.mods
                            .iter()
                            .map(|named| (named.clone(), hit.proof.clone())),
                    );
                    hit.mods.is_empty()
                }
                Behind::Another(named) => {
                    hit.values.insert("mod".to_owned(), quoted(&named.name));
                    cleared.extend(hit.mods.iter().cloned());
                    hit.noticed_in = std::mem::replace(&mut hit.mods, vec![named]);
                    true
                }
            }
        });
    }
    cleared.extend(hidden.iter().map(|(named, _)| named.clone()));
    for (pattern, hits) in found.iter_mut() {
        if pattern.entry.id == LOADING_FAILED {
            hits.retain(|hit| {
                hit.mods.is_empty() || !hit.mods.iter().all(|named| cleared.contains(named))
            });
        }
    }
    found.retain(|(_, hits)| !hits.is_empty());
    hidden
}

fn notice(causes: &mut Vec<(Place, Cause)>, hidden: Vec<(Named, Proof)>) {
    let proof = hidden[0].1.clone();
    let mut names: Vec<Named> = Vec::new();
    for (named, _) in hidden {
        if !names.contains(&named) {
            names.push(named);
        }
    }
    let by_mixin = causes.iter_mut().find(|(_, cause)| {
        ["mixin-failed", "mods-do-not-fit"].contains(&cause.id.as_str()) && !cause.mods.is_empty()
    });
    if let Some((_, cause)) = by_mixin {
        names.retain(|named| !cause.mods.contains(named));
        cause.noticed_in.extend(names);
        return;
    }
    let joined = names_of(&names);
    let cause = Cause {
        id: "mixin-failed".to_owned(),
        what: format!(
            "A mod could not change the game the way it wants to, and that showed while {joined} was loading. Which mod it was, this report does not say; {joined} is only where it showed."
        ),
        sure: Sure::Low,
        mods: Vec::new(),
        noticed_in: names,
        needs: Vec::new(),
        fix: "Look for Mixin and failed with read_log, that line names the mod. Change nothing before."
            .to_owned(),
        proof: vec![proof],
    };
    causes.push(((Weight::Failed, false, Reverse(Sure::Low), 0), cause));
}

fn is_only_general(cause: &Cause, all: &[(String, Sure, Vec<Named>)]) -> bool {
    all.iter().any(|(id, sure, mods)| match cause.id.as_str() {
        "unknown-broken-config" => id == "broken-config",
        LOADING_FAILED => {
            id != LOADING_FAILED
                && *sure >= cause.sure
                && !cause.mods.is_empty()
                && cause.mods.iter().all(|named| mods.contains(named))
        }
        _ => false,
    })
}

fn name_the_damaged(cause: &mut Cause, damaged: &[Named]) {
    if damaged.is_empty() {
        return;
    }
    let names = names_of(damaged);
    cause.mods = damaged.to_vec();
    cause.what = format!("{} In the folder, {names} is empty or cut off.", cause.what);
    cause.fix = format!("Remove {names} and install it again.");
}

fn played<'a>(texts: &'a [run::Text]) -> Vec<&'a str> {
    let in_world = |text: &&run::Text| IN_A_WORLD.iter().any(|sign| text.body.contains(sign));
    texts
        .iter()
        .filter(in_world)
        .map(|text| text.name)
        .collect()
}

fn is_its_own_code(ticking: &Cause, code: &Cause) -> bool {
    let thing = ticking
        .proof
        .first()
        .map_or("", |proof| proof.text.as_str());
    let frame = code.proof.get(1).map_or("", |proof| proof.text.as_str());
    let class = thing.rsplit_once("// ").or_else(|| thing.rsplit_once('('));
    let class = class.map_or("", |(_, class)| class.trim_end_matches(')').trim());
    code.id == "mod-crashed" && class.contains('.') && frame.contains(&format!("{class}."))
}

fn blame_the_code(ticking: &mut Cause, mut code: Cause) {
    if code.mods.iter().all(|named| named.is_guess)
        && !ticking.noticed_in.is_empty()
        && is_its_own_code(ticking, &code)
    {
        code.mods.clone_from(&ticking.noticed_in);
        code.sure = Sure::Medium;
        let names = names_of(&code.mods);
        code.fix = format!("Update {names} or turn it off.");
    }
    ticking.what = if code.mods.is_empty() {
        format!("{} {}", ticking.what, code.what)
    } else {
        let names = names_of(&code.mods);
        format!("{} The code that failed belongs to {names}.", ticking.what)
    };
    ticking.fix = format!(
        "{} If the world crashes every time, go back to a backup of the world.",
        code.fix
    );
    ticking.sure = code.sure;
    ticking.noticed_in.extend(code.noticed_in);
    ticking
        .noticed_in
        .retain(|named| !code.mods.contains(named));
    ticking.mods = code.mods;
    ticking.proof.splice(0..0, code.proof);
    ticking.proof.truncate(3);
}

fn for_another_loader(cause: &mut Cause, who: &Who) {
    if !["missing-mod", "missing-or-wrong-mod"].contains(&cause.id.as_str()) {
        return;
    }
    let needs = cause.needs.iter();
    let found: Vec<Foreign> = needs
        .filter_map(|need| who.foreign_by_id(&need.name))
        .collect();
    let Some(Foreign { made_for, runs, .. }) = found.first() else {
        return;
    };
    let names = names_of(found.iter().map(|one| &one.named));
    let what = cause.what.replace(", which is not installed", "");
    let replace = format!("Replace {names} by its version for {runs}.");
    cause.what = format!(
        "{what} {names} is in the folder, but as a mod for {made_for}, and this game runs {runs}."
    );
    if found.len() == cause.needs.len() {
        cause.id = "wrong-loader-mod".to_owned();
        cause.fix = format!("{replace} Keep the mod that asks for it.");
        cause.noticed_in.append(&mut cause.mods);
        cause.mods = found.into_iter().map(|one| one.named).collect();
    } else {
        cause.fix = format!("{} {replace}", cause.fix);
    }
}

fn turned_off(cause: &mut Cause, who: &Who) {
    let mut said: Vec<Named> = Vec::new();
    cause.noticed_in.retain(|named| {
        let is_new = !said.contains(named);
        said.push(named.clone());
        is_new
    });
    let (off, on): (Vec<Named>, Vec<Named>) =
        cause.mods.drain(..).partition(|named| who.is_off(named));
    cause.mods = on;
    if !off.is_empty() {
        let names = names_of(&off);
        cause.what = format!("{} By now {names} is turned off.", cause.what);
        cause.noticed_in.extend(off);
        if cause.mods.is_empty() {
            cause.sure = Sure::Low;
            cause.fix = format!("Start the game again: {names} was on in this run and is off now.");
        }
    }
    let known: Vec<Named> = cause
        .needs
        .iter()
        .filter_map(|need| who.turned_off_by_id(&need.name))
        .filter(|named| {
            !cause.what.contains(&format!(
                "{}, and that mod is turned off",
                quoted(&named.name)
            ))
        })
        .collect();
    if !known.is_empty() {
        let names = names_of(&known);
        cause.what = format!("{} {names} is installed, but turned off.", cause.what);
        cause.fix = format!(
            "Turn {names} on again, in the version that is asked for. {}",
            cause.fix
        );
    }
}

fn cause(
    found: Vec<(&Pattern, Vec<Hit>)>,
    given: &Values,
    is_other: bool,
    place: usize,
) -> (Place, Cause) {
    let entry = &found[0].0.entry;
    let all = || {
        found
            .iter()
            .flat_map(|(pattern, hits)| hits.iter().map(move |hit| (*pattern, hit)))
    };
    let survived = all().all(|(_, hit)| hit.survived);
    let hits = || all().filter(move |(_, hit)| survived || !hit.survived);
    let outside = survived || is_other;
    let weight = if survived && entry.kind == Weight::Refused {
        Weight::Failed
    } else {
        entry.kind
    };
    let mut sure = hits()
        .map(|(pattern, _)| pattern.entry.sure)
        .max()
        .unwrap_or(entry.sure);
    if hits().any(|(_, hit)| !hit.noticed_in.is_empty()) {
        sure = sure.min(Sure::Medium);
    }
    if outside && weight == Weight::Failed {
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
    let (victims, mut hits): (Vec<_>, Vec<(&Pattern, &Hit)>) =
        hits().partition(|(_, hit)| hit.follows);
    hits.sort_by_key(|(_, hit)| (!hit.in_last, hit.mods.is_empty() && hit.needs.is_empty()));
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
        cause.noticed_in.extend(hit.noticed_in.iter().cloned());
        if cause.proof.len() < 3 {
            cause.proof.push(hit.proof.clone());
        }
        match fixes.iter_mut().find(|(fix, _)| *fix == pattern.entry.fix) {
            Some((_, all)) => all.push(values),
            None => fixes.push((&pattern.entry.fix, vec![values])),
        }
    }
    let victims = victims.iter().flat_map(|(_, hit)| &hit.mods);
    let victims: Vec<Named> = victims
        .filter(|named| !cause.mods.contains(named))
        .cloned()
        .collect();
    let more = sentences.len().saturating_sub(MOST_SENTENCES);
    sentences.truncate(MOST_SENTENCES);
    if more > 0 {
        sentences.push(format!("And {more} more like this."));
    }
    if !victims.is_empty() {
        let names = names_of(&victims);
        sentences.push(format!("{names} broke only after that."));
    }
    cause.noticed_in.extend(victims);
    if cause.mods.iter().any(|named| named.is_guess) {
        cause.sure = cause.sure.min(Sure::Medium);
    }
    cause.what = sentences.join(" ");
    cause.fix = fixes
        .iter()
        .take(2)
        .map(|(fix, all)| fill(fix, &together(all)))
        .collect::<Vec<_>>()
        .join(" ");
    if survived {
        cause.noticed_in.splice(0..0, cause.mods.drain(..));
        cause.what = format!("{} But the game went on after that.", cause.what);
        cause.fix =
            "Look for a later error with read_log; this one may have nothing to do with the crash."
                .to_owned();
    }
    cause.mods.truncate(MOST_NAMES);
    cause.needs.truncate(MOST_NAMES);
    ((weight, outside, Reverse(cause.sure), place), cause)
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
            let one = values.iter().all(|value| *value == values[0])
                && values.len() == all.len()
                && values[0] != HIDDEN_VERSION;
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
