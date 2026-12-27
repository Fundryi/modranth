use std::collections::BTreeMap;
use std::sync::Mutex;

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
const DAY: u64 = 24 * 60 * 60;

#[derive(Clone, Debug, PartialEq)]
pub enum Place {
    Start,
    World {
        folder: Option<String>,
        after: Option<u64>,
        too_old: Option<String>,
    },
    Server {
        after: Option<u64>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Tested {
    Yes,
    Unknown,
    Elsewhere,
    TooShort,
}

#[derive(Default)]
pub struct Way {
    goal: Option<Goal>,
    is_inside: bool,
    since: Option<u64>,
    last: Option<u64>,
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
        self.last = now.or(self.last);
        let begins = if line.contains(OPENS_WORLD) {
            Some(Goal::World)
        } else if line.contains(TRIES_TO_JOIN) {
            Some(Goal::Server)
        } else {
            None
        };
        if begins.is_some() {
            (self.goal, self.is_inside, self.since) = (begins, false, None);
        }
        if shows(line, Goal::World)
            || (self.goal == Some(Goal::Server) && shows(line, Goal::Server))
        {
            self.goal = self.goal.or(Some(Goal::World));
            self.is_inside = true;
            self.since = self.since.or(now);
        }
    }

    pub fn inside(&self) -> Option<Goal> {
        self.goal.filter(|_| self.is_inside)
    }

    pub fn seconds(&self) -> Option<u64> {
        let (since, last) = self.since.zip(self.last)?;
        Some((last + DAY - since) % DAY)
    }
}

static LAST: Mutex<BTreeMap<String, Place>> = Mutex::new(BTreeMap::new());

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

pub fn learn(call: &Call, instance: &Value, evidence: &Evidence, tested: Option<Place>) -> Place {
    let place = match read(&files_of_run(evidence)) {
        Some((Goal::Server, after)) => Place::Server { after },
        Some((_, after)) => Place::World {
            folder: newest_world(call, instance),
            after,
            too_old: Some(text(instance, "minecraft"))
                .filter(|minecraft| !opens_worlds(minecraft))
                .map(str::to_owned),
        },
        None => Place::Start,
    };
    let place = place.with(tested);
    if let Some(kept) = kept(last(instance), &place) {
        keep(instance, kept);
    }
    place
}

fn kept(before: Option<Place>, now: &Place) -> Option<Place> {
    match before {
        Some(before) if now.is_start() && !before.is_start() => None,
        Some(before) if before.goal() == now.goal() => {
            Some(now.clone().at(before.after().max(now.after())))
        }
        _ => Some(now.clone()),
    }
}

pub fn went(evidence: &Evidence) -> (Goal, u64) {
    let files = files_of_run(evidence);
    let mut way = Way::default();
    for line in log_of(&files).iter().flat_map(|log| log.text.lines()) {
        way.see(line);
    }
    way.inside()
        .map_or((Goal::Menu, 0), |goal| (goal, way.seconds().unwrap_or(0)))
}

fn log_of<'a>(files: &[&'a LogFile]) -> Option<&'a LogFile> {
    [Kind::Launcher, Kind::Game]
        .iter()
        .find_map(|kind| files.iter().copied().find(|file| file.kind == *kind))
}

fn read(files: &[&LogFile]) -> Option<(Goal, Option<u64>)> {
    let mut way = Way::default();
    for line in log_of(files).iter().flat_map(|log| log.text.lines()) {
        way.see(line);
    }
    match way.goal {
        Some(Goal::World) if !way.is_inside => return Some((Goal::World, Some(0))),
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

pub fn tested(place: Option<&Place>, reached: Goal, seconds: u64) -> Tested {
    let Some(place) = place else {
        return Tested::Unknown;
    };
    if place.is_start() {
        return Tested::Yes;
    }
    if place.goal() != reached {
        return Tested::Elsewhere;
    }
    match place.after() {
        Some(after) if after <= seconds => Tested::Yes,
        _ => Tested::TooShort,
    }
}

impl Place {
    pub fn is_start(&self) -> bool {
        matches!(self, Place::Start)
    }

    fn goal(&self) -> Goal {
        match self {
            Place::Start => Goal::Menu,
            Place::World { .. } => Goal::World,
            Place::Server { .. } => Goal::Server,
        }
    }

    pub fn after(&self) -> Option<u64> {
        match self {
            Place::Start => None,
            Place::World { after, .. } | Place::Server { after } => *after,
        }
    }

    fn at(mut self, time: Option<u64>) -> Self {
        if let Place::World { after, .. } | Place::Server { after } = &mut self {
            *after = time;
        }
        self
    }

    fn with(self, tested: Option<Place>) -> Self {
        match tested {
            Some(tested) if self.is_start() => tested,
            Some(tested) if self.goal() == tested.goal() => {
                let after = self.after().or(tested.after());
                tested.at(after)
            }
            _ => self,
        }
    }

    pub fn name(&self) -> Option<String> {
        let (place, enters) = match self {
            Place::Start => return None,
            Place::World { .. } => ("world", "while it opened"),
            Place::Server { .. } => ("server", "while joining"),
        };
        Some(match self.after() {
            Some(0) => format!("{place}, {enters}"),
            Some(after) => format!("{place}, after {}", time(after)),
            None => place.to_owned(),
        })
    }

    pub fn test(&self) -> String {
        match self {
            Place::Start => "launch_and_watch close=true (with world= or server= if the user says that it crashes there)".to_owned(),
            Place::Server { .. } => {
                "launch_and_watch server=<name from inspect_instance> close=true (the menu proves nothing here)".to_owned()
            }
            Place::World {
                too_old: Some(minecraft),
                ..
            } => format!(
                "launch_and_watch without close, and ask the user to open the world and play as before (Minecraft {minecraft} cannot be started into a world, and the menu proves nothing here)"
            ),
            Place::World { folder, .. } => format!(
                "launch_and_watch world=\"{}\" close=true (the menu proves nothing here)",
                folder
                    .as_deref()
                    .unwrap_or("<folder from inspect_instance>")
            ),
        }
    }

    pub fn save_first(&self) -> String {
        match self {
            Place::World { folder, .. } => format!(
                "First save the world: manage_instance do=backup_world world=\"{}\". ",
                folder
                    .as_deref()
                    .unwrap_or("<folder from inspect_instance>")
            ),
            _ => String::new(),
        }
    }

    pub fn untested(&self) -> String {
        match self {
            Place::Start
            | Place::World {
                too_old: Some(_), ..
            } => String::new(),
            _ => self.too_short(),
        }
    }

    pub fn too_short(&self) -> String {
        match self.after() {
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

    pub fn play_on(&self) -> String {
        const THEN: &str =
            "ask the user to play on and then to close the game, then launch_and_watch go_on=true.";
        self.after().map_or_else(
            || {
                format!(
                    "This round is not decided yet: the logs do not show how late it crashed. Ask the user. If the game ran longer than that now: bisect_crash step=\"worked\". Else {THEN}"
                )
            },
            |after| {
                format!(
                    "This round is not decided yet: it crashed after {}. So {THEN}",
                    time(after)
                )
            },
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

    fn world(after: Option<u64>) -> Place {
        Place::World {
            folder: None,
            after,
            too_old: None,
        }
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
    fn a_start_counts_only_where_and_as_long_as_it_crashed() {
        let late = world(Some(240));
        assert_eq!(tested(Some(&late), Goal::Menu, 15), Tested::Elsewhere);
        assert_eq!(tested(Some(&late), Goal::Server, 900), Tested::Elsewhere);
        assert_eq!(tested(Some(&late), Goal::World, 15), Tested::TooShort);
        assert_eq!(tested(Some(&late), Goal::World, 240), Tested::Yes);
        assert_eq!(
            tested(Some(&world(None)), Goal::World, 15),
            Tested::TooShort
        );
        assert_eq!(tested(Some(&Place::Start), Goal::Menu, 15), Tested::Yes);
        assert_eq!(tested(None, Goal::Menu, 15), Tested::Unknown);
        assert_eq!(kept(Some(late.clone()), &Place::Start), None);
        assert_eq!(kept(Some(late.clone()), &world(Some(9))), Some(late));
    }
}
