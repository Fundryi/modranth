use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::run::{Goal, shows};
use super::{Call, list, text};
use crate::crash::{Evidence, Kind, LogFile, files_of_run};

pub const WATCHED: u64 = 15;
const OPENS_WORLD: &str = "Starting integrated minecraft server version";
pub const TRIES_TO_JOIN: &str = "Connecting to ";
const IN_LEVEL: [&str; 2] = ["-- Affected level --", "Player Count: 1 /"];
const ON_SERVER: &str = "Non-integrated multiplayer server";
const WORLD_SINCE: [u32; 2] = [1, 20];
const HOUR: u64 = 60 * 60;
const DAY: u64 = 24 * HOUR;
const GAP: u64 = 60;
const OUT_OF_ORDER: u64 = 5;
const LEAVES: [&str; 4] = [
    "Stopping singleplayer server",
    "Stopping integrated server",
    "Stopping integrated minecraft server",
    "Client disconnected with reason",
];
const LEAVES_AT_END: [&str; 2] = ["]: Stopping server", "]: Stopping!"];
const CHAT: &str = "[CHAT]";

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Place {
    goal: Goal,
    name: Option<String>,
    last_played: Option<String>,
    after: Option<u64>,
    too_old: Option<String>,
    cause: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Tested {
    Yes,
    Unknown,
    Elsewhere,
    TooShort,
    Unsure,
}

#[derive(Default)]
pub struct Way {
    goal: Option<Goal>,
    is_inside: bool,
    has_left: bool,
    visits: u32,
    last: Option<u64>,
    span: Option<u64>,
    played: u64,
}

impl Way {
    pub fn to(goal: Goal) -> Self {
        Self {
            goal: Some(goal).filter(|goal| *goal == Goal::Server),
            ..Self::default()
        }
    }

    pub fn see(&mut self, line: &str) {
        let now = clock(line);
        if let Some(now) = now {
            self.pass(now);
        }
        let begins = if line.contains(OPENS_WORLD) {
            Some(Goal::World)
        } else if line.contains(TRIES_TO_JOIN) {
            Some(Goal::Server)
        } else {
            None
        };
        if begins.is_some() {
            *self = Self {
                goal: begins,
                visits: self.visits + 1,
                last: self.last,
                ..Self::default()
            };
        }
        let enters = shows(line, Goal::World)
            || (self.goal == Some(Goal::Server) && shows(line, Goal::Server));
        if enters && !self.is_inside && !self.has_left {
            self.goal = self.goal.or(Some(Goal::World));
            self.is_inside = true;
            self.span = now.map(|_| 0);
        } else if self.is_inside && leaves(line) {
            self.is_inside = false;
            self.has_left = true;
        }
    }

    fn pass(&mut self, now: u64) {
        let passed = self.last.map(|last| passed(last, now));
        if self.is_inside
            && let Some(passed) = passed
        {
            self.span = self.span.zip(passed).map(|(span, passed)| span + passed);
            self.played += passed.filter(|passed| *passed <= GAP).unwrap_or(0);
        }
        let is_late = self
            .last
            .is_some_and(|last| now < last && last - now <= OUT_OF_ORDER);
        if !is_late {
            self.last = Some(now);
        }
    }

    pub fn inside(&self) -> Option<Goal> {
        self.goal.filter(|_| self.is_inside)
    }

    pub fn been(&self) -> Option<Goal> {
        self.goal.filter(|_| self.is_inside || self.has_left)
    }

    pub fn visits(&self) -> u32 {
        self.visits
    }

    pub fn seconds(&self) -> Option<u64> {
        self.span
    }

    pub fn played(&self) -> u64 {
        self.played
    }
}

fn leaves(line: &str) -> bool {
    let line = line.trim_end();
    !line.contains(CHAT)
        && (LEAVES.iter().any(|sign| line.contains(sign))
            || LEAVES_AT_END.iter().any(|sign| line.ends_with(sign)))
}

fn passed(last: u64, now: u64) -> Option<u64> {
    if now >= last {
        Some(now - last)
    } else if last - now <= OUT_OF_ORDER {
        Some(0)
    } else {
        (last >= DAY - HOUR && now < HOUR).then(|| now + DAY - last)
    }
}

static LAST: Mutex<BTreeMap<String, Place>> = Mutex::new(BTreeMap::new());
static TURNS: Mutex<BTreeMap<String, String>> = Mutex::new(BTreeMap::new());

pub fn last(instance: &Value) -> Option<Place> {
    let known = LAST.lock().ok()?;
    known.get(text(instance, "id")).cloned()
}

fn keep(instance: &Value, place: Place) {
    if let Ok(mut known) = LAST.lock() {
        known.insert(text(instance, "id").to_owned(), place);
    }
}

pub fn forget(instance: &Value) {
    if let Ok(mut known) = LAST.lock() {
        known.remove(text(instance, "id"));
    }
}

pub fn turn(instance: &Value) -> Option<String> {
    let known = TURNS.lock().ok()?;
    known.get(text(instance, "id")).cloned()
}

pub fn keep_search(instance: &Value, search: &Value) {
    if let Ok(mut known) = TURNS.lock() {
        known.insert(
            text(instance, "id").to_owned(),
            text(search, "turn").to_owned(),
        );
    }
    let searched: Option<Place> = serde_json::from_value(search["place"].clone()).ok();
    match (searched, last(instance)) {
        (Some(searched), last) => {
            let later = last.and_then(|last| kept(Some(searched.clone()), &last, true));
            keep(instance, later.unwrap_or(searched));
        }
        (None, _) => forget(instance),
    }
}

pub fn learn(
    call: &Call,
    instance: &Value,
    evidence: &Evidence,
    tested: Option<Place>,
    cause: Option<String>,
    is_searching: bool,
) -> Place {
    let mut place = match read(&files_of_run(evidence)) {
        Some((goal, after)) => Place {
            after,
            ..Place::of(goal)
        },
        None => Place::of(Goal::Menu),
    }
    .with(tested);
    place.cause = cause;
    if place.goal == Goal::World {
        place.too_old = Some(text(instance, "minecraft"))
            .filter(|minecraft| !opens_worlds(minecraft))
            .map(str::to_owned);
        if place.name.is_none() {
            place.last_played = newest_world(call, instance);
        }
    }
    if let Some(kept) = kept(last(instance), &place, is_searching) {
        keep(instance, kept);
    }
    place
}

fn kept(before: Option<Place>, now: &Place, is_searching: bool) -> Option<Place> {
    let Some(before) = before else {
        return (!is_searching).then(|| now.clone());
    };
    let after = before.after.max(now.after);
    if is_searching {
        return before.is_same_crash(now).then(|| Place {
            after,
            name: before.name.clone().or_else(|| now.name.clone()),
            ..before
        });
    }
    if now.is_start() && !before.is_start() {
        return None;
    }
    if !before.is_same_place(now) {
        return Some(now.clone());
    }
    Some(Place {
        after,
        name: now.name.clone().or(before.name),
        ..now.clone()
    })
}

pub fn went(evidence: &Evidence) -> (Goal, u64) {
    let way = way_of(&files_of_run(evidence));
    way.been()
        .map_or((Goal::Menu, 0), |goal| (goal, way.played()))
}

fn way_of(files: &[&LogFile]) -> Way {
    let mut way = Way::default();
    for line in log_of(files).iter().flat_map(|log| log.text.lines()) {
        way.see(line);
    }
    way
}

fn log_of<'a>(files: &[&'a LogFile]) -> Option<&'a LogFile> {
    [Kind::Launcher, Kind::Game]
        .iter()
        .find_map(|kind| files.iter().copied().find(|file| file.kind == *kind))
}

fn read(files: &[&LogFile]) -> Option<(Goal, Option<u64>)> {
    let way = way_of(files);
    match way.goal {
        Some(Goal::World) if way.been().is_none() => return Some((Goal::World, Some(0))),
        Some(goal) => return Some((goal, way.seconds())),
        None => {}
    }
    let report = files.iter().find(|file| file.kind == Kind::Crash)?;
    IN_LEVEL
        .iter()
        .any(|sign| report.text.contains(sign))
        .then(|| {
            let is_server = report.text.contains(ON_SERVER);
            (if is_server { Goal::Server } else { Goal::World }, None)
        })
}

fn clock(line: &str) -> Option<u64> {
    let start = line.find(':')?.checked_sub(2)?;
    let mut parts = line.get(start..start + 8)?.split(':');
    let mut next = || {
        parts
            .next()
            .filter(|part| part.len() == 2)?
            .parse::<u64>()
            .ok()
    };
    let (hours, minutes, seconds) = (next()?, next()?, next()?);
    Some((hours * 60 + minutes) * 60 + seconds)
}

fn opens_worlds(minecraft: &str) -> bool {
    let parts: Option<Vec<u32>> = minecraft
        .split('.')
        .take(2)
        .map(|part| part.parse().ok())
        .collect();
    parts.is_none_or(|parts| parts.as_slice() >= &WORLD_SINCE[..])
}

fn newest_world(call: &Call, instance: &Value) -> Option<String> {
    let mut answer = call.ask("worlds", json!({"id": instance["id"]})).ok()?;
    list(&mut answer, "worlds")
        .iter()
        .max_by(|a, b| text(a, "lastPlayed").cmp(text(b, "lastPlayed")))
        .and_then(|world| world["folder"].as_str())
        .map(str::to_owned)
}

pub fn test_unknown() -> String {
    "launch_and_watch close=true, the way it crashed (world=, server= or neither)".to_owned()
}

pub fn tested(place: Option<&Place>, reached: Goal, name: Option<&str>, seconds: u64) -> Tested {
    let Some(place) = place else {
        return Tested::Unknown;
    };
    if place.is_start() {
        return Tested::Yes;
    }
    if place.goal != reached {
        return Tested::Elsewhere;
    }
    if place.after.is_none_or(|after| after > seconds) {
        return Tested::TooShort;
    }
    if name.is_some() && place.name.as_deref() == name {
        Tested::Yes
    } else {
        Tested::Unsure
    }
}

impl Place {
    fn of(goal: Goal) -> Self {
        Self {
            goal,
            name: None,
            last_played: None,
            after: None,
            too_old: None,
            cause: None,
        }
    }

    pub fn tested_at(goal: Goal, name: &str, after: Option<u64>) -> Self {
        Self {
            name: Some(name.to_owned()),
            after,
            ..Self::of(goal)
        }
    }

    pub fn is_start(&self) -> bool {
        self.goal == Goal::Menu
    }

    pub fn after(&self) -> Option<u64> {
        self.after
    }

    fn is_same_place(&self, other: &Place) -> bool {
        self.goal == other.goal
            && (self.name.is_none() || other.name.is_none() || self.name == other.name)
    }

    pub fn is_same_crash(&self, other: &Place) -> bool {
        let is_same_stage = match (self.after, other.after) {
            (Some(0), Some(late)) | (Some(late), Some(0)) => late <= WATCHED,
            _ => true,
        };
        self.is_same_place(other) && is_same_stage && self.cause == other.cause
    }

    fn with(self, tested: Option<Place>) -> Self {
        match tested {
            Some(tested) if self.is_start() => tested,
            Some(tested) if self.goal == tested.goal => Self {
                after: self.after.or(tested.after),
                name: tested.name,
                ..self
            },
            _ => self,
        }
    }

    pub fn name(&self) -> Option<String> {
        let (place, enters) = match self.goal {
            Goal::Menu => return None,
            Goal::World => ("world", "while it opened"),
            Goal::Server => ("server", "while joining"),
        };
        Some(match self.after {
            Some(0) => format!("{place}, {enters}"),
            Some(after) => format!("{place}, after {}", time(after)),
            None => place.to_owned(),
        })
    }

    pub fn crash(&self) -> String {
        format!(
            "{}{} ({})",
            self.name().unwrap_or_else(|| "at the start".to_owned()),
            self.name
                .as_ref()
                .map_or_else(String::new, |name| format!(", in \"{name}\"")),
            self.cause.as_deref().unwrap_or("no known cause")
        )
    }

    fn ask_which(&self) -> String {
        format!(
            "ask the user which world it was{}",
            self.last_played
                .as_ref()
                .map_or_else(String::new, |world| format!(", last played is \"{world}\""))
        )
    }

    pub fn test(&self) -> String {
        match (self.goal, &self.name, &self.too_old) {
            (Goal::Menu, ..) => "launch_and_watch close=true (with world= or server= if the user says that it crashes there)".to_owned(),
            (Goal::Server, Some(name), _) => format!(
                "launch_and_watch server=\"{name}\" close=true (the menu proves nothing here)"
            ),
            (Goal::Server, None, _) => {
                "launch_and_watch server=<name from inspect_instance> close=true (the menu proves nothing here)".to_owned()
            }
            (Goal::World, _, Some(minecraft)) => format!(
                "launch_and_watch without close, and ask the user to open the world and play as before (Minecraft {minecraft} cannot be started into a world, and the menu proves nothing here)"
            ),
            (Goal::World, Some(name), None) => format!(
                "launch_and_watch world=\"{name}\" close=true (the menu proves nothing here)"
            ),
            (Goal::World, None, None) => format!(
                "launch_and_watch world=<folder from inspect_instance> close=true (the menu proves nothing here; {})",
                self.ask_which()
            ),
        }
    }

    pub fn save_first(&self) -> String {
        match (self.goal, &self.name) {
            (Goal::World, Some(name)) => {
                format!("First save the world: manage_instance do=backup_world world=\"{name}\". ")
            }
            (Goal::World, None) => format!(
                "First {}, and save it: manage_instance do=backup_world world=<folder from inspect_instance>. ",
                self.ask_which()
            ),
            _ => String::new(),
        }
    }

    pub fn untested(&self) -> String {
        if self.is_start() || self.too_old.is_some() {
            String::new()
        } else {
            self.too_short()
        }
    }

    pub fn too_short(&self) -> String {
        match self.after {
            Some(after) if after <= WATCHED => String::new(),
            Some(after) => format!(
                " It crashed after {}, the test watches {WATCHED} seconds: ask the user to play that long, or say that this is not tested.",
                time(after)
            ),
            None => format!(
                " The logs do not show how late it crashed, and the test watches {WATCHED} seconds: say that a later crash is not tested."
            ),
        }
    }

    fn where_it_was(&self) -> String {
        let (place, or_copy) = if self.goal == Goal::Server {
            ("on the server", "")
        } else {
            ("in the world", " or in a copy of it")
        };
        self.name.as_ref().map_or_else(
            || format!("{place} where it crashed{or_copy}"),
            |name| format!("{place} \"{name}\"{or_copy}"),
        )
    }

    pub fn only_the_same(&self) -> String {
        format!(
            "It ran long enough, but only a test {} counts. Ask the user if you do not know whether this was one.",
            self.where_it_was()
        )
    }

    pub fn play_on(&self, is_open: bool, seconds: u64) -> String {
        let late = self.after.map_or_else(
            || "the logs do not show how late it crashed".to_owned(),
            |after| format!("it crashed after {}", time(after)),
        );
        if is_open {
            return format!(
                "This round is not decided yet: {late}. Ask the user to play {} for longer than that and then to close the game, then launch_and_watch go_on=true.",
                self.where_it_was()
            );
        }
        format!(
            "This round is not decided yet: {late}, and the log shows only {} of play. Ask the user how long he really played {}. Longer than it took to crash: bisect_crash step=\"worked\". Else play the same round again: {}.",
            time(seconds),
            self.where_it_was(),
            self.test()
        )
    }
}

fn time(seconds: u64) -> String {
    if seconds < 120 {
        format!("{seconds} seconds")
    } else {
        format!("{} minutes", seconds / 60)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(kind: &str, name: &str, text: &str) -> Value {
        json!({"kind": kind, "name": name, "text": text})
    }

    fn place(files: Value) -> Option<(Goal, Option<u64>)> {
        read(&files_of_run(
            &serde_json::from_value(json!({"files": files})).unwrap(),
        ))
    }

    fn world(name: Option<&str>, after: Option<u64>) -> Place {
        Place {
            name: name.map(str::to_owned),
            after,
            ..Place::of(Goal::World)
        }
    }

    fn played(text: &str) -> (Option<Goal>, Option<u64>, u64) {
        let mut way = Way::default();
        text.lines().for_each(|line| way.see(line));
        (way.been(), way.seconds(), way.played())
    }

    #[test]
    fn the_log_tells_where_it_crashed_and_how_late() {
        let of = |kind, text| place(json!([file(kind, "crash-1.txt", text)]));
        assert_eq!(
            of(
                "launcher",
                "[12:00:20] [Render thread/INFO]: Sound engine started\nException"
            ),
            None
        );
        assert_eq!(
            of(
                "launcher",
                "[23:59:00] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1\n[23:59:10] [Server thread/INFO]: Steve joined the game\n[00:03:10] [Render thread/FATAL]: Reported exception thrown!"
            ),
            Some((Goal::World, Some(240)))
        );
        assert_eq!(
            of(
                "game",
                "[12:00:00] [Render thread/INFO]: Connecting to {SERVER_ADDRESS}, 25565\n[12:00:05] [Render thread/INFO]: Loaded 12 advancements\n[12:10:05] [Render thread/INFO]: bye"
            ),
            Some((Goal::Server, Some(600)))
        );
        assert_eq!(
            of(
                "crash",
                "Description: Ticking entity\n-- Affected level --\nDetails:"
            ),
            Some((Goal::World, None))
        );
    }

    #[test]
    fn a_log_of_yesterday_says_nothing_about_today() {
        let today = file(
            "launcher",
            "launcher_log.txt",
            "[08:00:01] [main/ERROR]: Something broke early\n# Process exited with status: exit code: 1\n",
        );
        let yesterday = file(
            "game",
            "latest.log",
            "[20:00:01] [main/INFO]: Loading Minecraft\nCrash report saved to: crash-1.txt",
        );
        let report = file("crash", "crash-1.txt", "-- Affected level --");
        assert_eq!(place(json!([today, yesterday, report])), None);
    }

    #[test]
    fn only_time_in_the_world_counts_as_played() {
        const JOIN: &str = "[Server thread/INFO]: Steve joined the game";
        let of = |join: &str, rest: &str| played(&format!("[{join}] {JOIN}\n{rest}"));
        let in_world = Some(Goal::World);
        assert_eq!(
            of(
                "12:00:10",
                "[12:00:15] [Render thread/INFO]: [CHAT] ]: Stopping server\n[12:00:20] [Server thread/INFO]: Stopping server\n[12:04:10] [Render thread/INFO]: Stopping!"
            ),
            (in_world, Some(10), 10)
        );
        assert_eq!(
            of("12:00:00", "[12:00:02] [a/INFO]: b\n[12:05:02] [a/INFO]: b"),
            (in_world, Some(302), 2)
        );
        assert_eq!(
            of("02:59:55", "[02:00:10] [a/INFO]: b\n[02:00:20] [a/INFO]: b"),
            (in_world, None, 10)
        );
        assert_eq!(
            of("12:00:01", "[12:00:00] [a/INFO]: b\n[12:00:11] [a/INFO]: b"),
            (in_world, Some(10), 10)
        );
        assert_eq!(
            of("23:59:50", "[00:00:10] [a/INFO]: b"),
            (in_world, Some(20), 20)
        );
    }

    #[test]
    fn a_start_counts_only_where_and_as_long_as_it_crashed() {
        let late = world(Some("A"), Some(240));
        let of =
            |place: &Place, reached, name, seconds| tested(Some(place), reached, name, seconds);
        assert_eq!(of(&late, Goal::Menu, None, 15), Tested::Elsewhere);
        assert_eq!(of(&late, Goal::Server, Some("A"), 900), Tested::Elsewhere);
        assert_eq!(of(&late, Goal::World, Some("A"), 15), Tested::TooShort);
        assert_eq!(of(&late, Goal::World, Some("A"), 240), Tested::Yes);
        assert_eq!(of(&late, Goal::World, Some("B"), 240), Tested::Unsure);
        assert_eq!(of(&late, Goal::World, None, 240), Tested::Unsure);
        let unknown = world(None, Some(9));
        assert_eq!(of(&unknown, Goal::World, Some("A"), 15), Tested::Unsure);
        assert_eq!(
            of(&world(Some("A"), None), Goal::World, Some("A"), 15),
            Tested::TooShort
        );
        let start = Place::of(Goal::Menu);
        assert_eq!(of(&start, Goal::Menu, None, 15), Tested::Yes);
        assert_eq!(tested(None, Goal::Menu, None, 15), Tested::Unknown);
        assert_eq!(kept(Some(late.clone()), &start, false), None);
        assert_eq!(
            kept(Some(late.clone()), &unknown, false),
            Some(late.clone())
        );
        assert_eq!(
            kept(Some(late.clone()), &world(Some("B"), Some(9)), true),
            None
        );
        assert_eq!(kept(None, &late, true), None);
    }

    #[test]
    fn another_crash_is_not_the_one_that_is_searched() {
        let late = world(Some("A"), Some(240));
        let memory = Place {
            cause: Some("out-of-memory".to_owned()),
            ..late.clone()
        };
        assert!(late.is_same_crash(&world(None, Some(30))));
        assert!(late.is_same_crash(&world(Some("A"), None)));
        assert!(!late.is_same_crash(&world(Some("A"), Some(0))));
        assert!(!late.is_same_crash(&world(Some("B"), Some(240))));
        assert!(!late.is_same_crash(&memory));
        assert!(!late.is_same_crash(&Place::of(Goal::Menu)));
    }
}
