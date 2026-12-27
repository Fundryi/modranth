use std::collections::BTreeMap;
use std::sync::Mutex;

use serde_json::{Value, json};

use super::run::{Goal, shows};
use super::{Call, list, text};
use crate::crash::{Evidence, Kind, LogFile};

pub const WATCHED: u64 = 15;
const OPENS_WORLD: &str = "Starting integrated minecraft server version";
pub const TRIES_TO_JOIN: &str = "Connecting to ";
const IN_LEVEL: [&str; 2] = ["-- Affected level --", "Player Count: 1 /"];
const ON_SERVER: &str = "Non-integrated multiplayer server";
const WORLD_SINCE: [u32; 2] = [1, 20];
const DAY: u64 = 24 * 60 * 60;

#[derive(Clone)]
pub enum Place {
    Start,
    World {
        folder: Option<String>,
        after: Option<u64>,
        too_old: Option<String>,
    },
    Server,
}

static LAST: Mutex<BTreeMap<String, Place>> = Mutex::new(BTreeMap::new());

pub fn last(instance: &Value) -> Option<Place> {
    let known = LAST.lock().ok()?;
    known.get(text(instance, "id")).cloned()
}

pub fn learn(call: &Call, instance: &Value, evidence: &Evidence, tested: Option<Place>) -> Place {
    let place = match read(&evidence.files) {
        Some((Goal::Server, _)) => Place::Server,
        Some((_, after)) => Place::World {
            folder: newest_world(call, instance),
            after,
            too_old: Some(text(instance, "minecraft"))
                .filter(|minecraft| !opens_worlds(minecraft))
                .map(str::to_owned),
        },
        None => tested.unwrap_or(Place::Start),
    };
    if let Ok(mut known) = LAST.lock() {
        known.insert(text(instance, "id").to_owned(), place.clone());
    }
    place
}

fn read(files: &[LogFile]) -> Option<(Goal, Option<u64>)> {
    let of = |kind| files.iter().find(|file| file.kind == kind);
    let log = of(Kind::Launcher).or(of(Kind::Game));
    let mut found = None;
    let mut since = None;
    let mut last = None;
    for line in log.iter().flat_map(|log| log.text.lines()) {
        let now = clock(line);
        last = now.or(last);
        if line.contains(OPENS_WORLD) {
            (found, since) = (Some(Goal::World), None);
        } else if line.contains(TRIES_TO_JOIN) {
            (found, since) = (Some(Goal::Server), None);
        }
        let is_inside =
            shows(line, Goal::World) || (found == Some(Goal::Server) && shows(line, Goal::Server));
        if is_inside {
            found = found.or(Some(Goal::World));
            since = since.or(now);
        }
    }
    if let Some(goal) = found {
        let after = since.zip(last);
        return Some((goal, after.map(|(since, last)| (last + DAY - since) % DAY)));
    }
    let report = report_of_run(files)?;
    IN_LEVEL
        .iter()
        .any(|sign| report.text.contains(sign))
        .then(|| {
            let is_server = report.text.contains(ON_SERVER);
            (if is_server { Goal::Server } else { Goal::World }, None)
        })
}

pub fn report_of_run(files: &[LogFile]) -> Option<&LogFile> {
    let report = files.iter().find(|file| file.kind == Kind::Crash)?;
    let mut logs = files
        .iter()
        .filter(|file| matches!(file.kind, Kind::Launcher | Kind::Game))
        .peekable();
    (logs.peek().is_none() || logs.any(|log| log.text.contains(&report.name))).then_some(report)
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

impl Place {
    pub fn is_start(&self) -> bool {
        matches!(self, Place::Start)
    }

    pub fn name(&self) -> Option<String> {
        match self {
            Place::Start => None,
            Place::Server => Some("server".to_owned()),
            Place::World { after, .. } => Some(match after {
                Some(after) => format!("world, {} after it was open", time(*after)),
                None => "world".to_owned(),
            }),
        }
    }

    pub fn test(&self) -> String {
        match self {
            Place::Start => "launch_and_watch close=true (with world= or server= if the user says that it crashes there)".to_owned(),
            Place::Server => {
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
            Place::World {
                after: Some(after), ..
            } if *after <= WATCHED => String::new(),
            Place::World {
                after: Some(after),
                too_old: None,
                ..
            } => format!(
                " It crashed after {} in the world, the test watches {WATCHED} seconds: ask the user to play that long, or say that this is not tested.",
                time(*after)
            ),
            Place::World { too_old: None, .. } => {
                " A crash after minutes of play does not show in this test: say so.".to_owned()
            }
            _ => String::new(),
        }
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

    fn place(kind: &str, text: &str) -> Option<(Goal, Option<u64>)> {
        read(
            &serde_json::from_value::<Vec<LogFile>>(
                json!([{"kind": kind, "name": "crash-1.txt", "text": text}]),
            )
            .unwrap(),
        )
    }

    #[test]
    fn the_log_tells_where_it_crashed_and_how_late() {
        assert_eq!(
            place(
                "launcher",
                "[12:00:20] [Render thread/INFO]: Sound engine started\nException"
            ),
            None
        );
        assert_eq!(
            place(
                "launcher",
                "[23:59:00] [Server thread/INFO]: Starting integrated minecraft server version 1.21.1\n[23:59:10] [Server thread/INFO]: Steve joined the game\n[00:03:10] [Render thread/FATAL]: Reported exception thrown!"
            ),
            Some((Goal::World, Some(240)))
        );
        assert_eq!(
            place(
                "game",
                "[12:00:00] [Render thread/INFO]: Connecting to {SERVER_ADDRESS}, 25565\n[12:00:05] [Render thread/INFO]: Loaded 12 advancements\n[12:00:06] [Render thread/INFO]: bye"
            ),
            Some((Goal::Server, Some(1)))
        );
        assert_eq!(
            place(
                "crash",
                "Description: Ticking entity\n-- Affected level --\nDetails:"
            ),
            Some((Goal::World, None))
        );
    }
}
