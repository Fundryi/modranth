use std::path::Path;
use std::sync::LazyLock;
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{Value, json};

use super::look::numbered;
use super::{ANSWER_LIMIT, Answer, Call, NEWS_EVERY, bad, count, list, short, text};
use crate::Trouble;
use crate::crash::{self, Evidence, Kind};
use crate::mod_files;

const PAUSE: Duration = Duration::from_millis(500);
const SIGN_HOLDS: Duration = Duration::from_secs(15);
const QUIET: Duration = Duration::from_secs(25);
const LAST_LINES_WRITTEN: Duration = Duration::from_secs(1);
const LAST_LINE_LIMIT: usize = 200;
const QUIET_AFTER_ERROR: Duration = Duration::from_secs(5);
const ERROR_LINES: usize = 12;
const TRIES_TO_JOIN: &str = "Connecting to ";
const ERROR_SIGNS: [&str; 5] = ["ERROR", "FATAL", "Exception", "Caused by", "Error:"];

#[derive(Deserialize)]
struct Sign {
    line: Vec<String>,
    reaches: Goal,
}

#[derive(Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Goal {
    Menu,
    World,
    Server,
}

static SIGNS: LazyLock<Vec<Sign>> =
    LazyLock::new(|| serde_json::from_str(include_str!("signs.json")).unwrap_or_default());

fn shows(line: &str, goal: Goal) -> bool {
    SIGNS
        .iter()
        .any(|sign| sign.reaches == goal && sign.line.iter().all(|part| line.contains(part)))
}

pub fn diagnose_crash(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let (crashed, data) = diagnose(call, &instance)?;
    let running = instance["running"] == true;
    let say = match data["causes"].as_array().map_or(0, Vec::len) {
        _ if running => "The game runs right now, so this is about the log until now.".to_owned(),
        0 if crashed => "The game crashed. No known cause.".to_owned(),
        0 => "The last run shows no crash.".to_owned(),
        causes => format!("{}, most likely first.", count(causes, "cause")),
    };
    Ok(Answer { say, data })
}

fn diagnose(call: &Call, instance: &Value) -> Result<(bool, Value), Trouble> {
    let mut found = call.ask("evidence", json!({"id": instance["id"]}))?;
    drop_nulls(&mut found);
    let folder = found.as_object_mut().and_then(|all| all.remove("folder"));
    let installed = found["mods"].clone();
    let computer = found["instance"]["memoryOfComputer"].as_u64();
    let mut evidence: Evidence = serde_json::from_value(found).map_err(|error| {
        Trouble::new(
            "APP_ERROR",
            format!("The logs of the app cannot be read: {error}"),
        )
    })?;
    if let Some(folder) = folder.as_ref().and_then(Value::as_str) {
        evidence.mod_files = mod_files::read(Path::new(folder));
    }
    let mut diagnosis = crash::explain(&evidence);
    if diagnosis.is_unsure() {
        let ask = |what: &str, mut with: Value| {
            with["id"] = instance["id"].clone();
            call.ask(what, with).ok()
        };
        let good = |line: &str| shows(line, Goal::Menu) || shows(line, Goal::World);
        diagnosis.add_changes(mod_files::changed_since_it_worked(&evidence, ask, good));
    }
    let crashed = diagnosis.crashed;
    let unknown = diagnosis.causes.is_empty();
    let mut data = json!(&diagnosis);
    add_what_the_app_knows(&mut data, &installed);
    data["instance"] = instance["name"].clone();
    if unknown {
        let (file, lines) = last_errors(&evidence);
        data["last_errors"] = json!({"file": file, "lines": lines});
        data["next"] = json!(if crashed {
            "Read more with read_log. If that does not show the cause, find the mod with bisect_crash."
        } else {
            "Start the game with launch_and_watch to see whether it crashes."
        });
    } else {
        data["next"] = json!(way_out(
            &diagnosis.causes[0].id,
            evidence.instance.memory,
            computer
        ));
    }
    Ok((crashed, data))
}

fn way_out(cause: &str, memory: Option<u32>, computer: Option<u64>) -> String {
    let way = match cause {
        "wrong-java" | "java-too-new" => {
            "manage_instance do=install_java, that is the Java this Minecraft needs. If a mod needs another one, only the user can choose it: in the settings of the instance, under Java and memory"
        }
        "out-of-memory" | "too-much-memory" | "computer-out-of-memory" => {
            let now = memory.map_or_else(String::new, |now| format!(", now {now}"));
            let most = computer.map_or_else(String::new, |all| format!(", at most {}", all / 2));
            return format!(
                "Follow fix with manage_instance do=edit memory=<MiB>{now}{most}. Then test it with launch_and_watch and close=true."
            );
        }
        "broken-config" => {
            "config_files: find the file with search, then file=... remove=true, the mod makes a new one"
        }
        "wrong-loader-version" => "manage_instance do=edit loader_version=...",
        "wrong-java-options"
        | "java-crash"
        | "native-crash"
        | "graphics-driver"
        | "no-opengl"
        | "not-responding"
        | "disk-full"
        | "world-open-twice"
        | "world-broken"
        | "world-other-version" => {
            return "This is something for the user: tell him the fix.".to_owned();
        }
        "debug-crash" => return "Nothing to fix.".to_owned(),
        _ => "manage_mods",
    };
    format!("Fix it with {way}. Then test it with launch_and_watch and close=true.")
}

fn add_what_the_app_knows(data: &mut Value, installed: &Value) {
    let installed = installed.as_array().map_or(&[][..], Vec::as_slice);
    let causes = data["causes"].as_array_mut().into_iter().flatten();
    for cause in causes {
        for blamed in cause["mods"].as_array_mut().into_iter().flatten() {
            if installed
                .iter()
                .any(|one| one["file"] == blamed["file"] && one.get("update").is_some())
            {
                blamed["update_available"] = json!(true);
            }
        }
        for need in cause["needs"].as_array_mut().into_iter().flatten() {
            let off = installed.iter().find(|one| {
                one["enabled"] == false
                    && (one["slug"] == need["name"]
                        || one["name"] == need["title"]
                        || one["name"] == need["name"])
            });
            if let Some(off) = off {
                need["turned_off"] = off["file"].clone();
            }
        }
    }
}

fn last_errors(evidence: &Evidence) -> (&str, Vec<String>) {
    for kind in [Kind::Launcher, Kind::Game] {
        let Some(file) = evidence.files.iter().find(|file| file.kind == kind) else {
            continue;
        };
        let lines: Vec<&str> = file.text.lines().collect();
        let mut errors: Vec<usize> = (0..lines.len())
            .rev()
            .filter(|&line| ERROR_SIGNS.iter().any(|sign| lines[line].contains(sign)))
            .take(ERROR_LINES)
            .collect();
        errors.reverse();
        if !errors.is_empty() {
            return (&file.name, numbered(&lines, &errors));
        }
    }
    ("", Vec::new())
}

fn drop_nulls(value: &mut Value) {
    match value {
        Value::Object(fields) => {
            fields.retain(|_, field| !field.is_null());
            fields.values_mut().for_each(drop_nulls);
        }
        Value::Array(items) => items.iter_mut().for_each(drop_nulls),
        _ => {}
    }
}

pub fn launch_and_watch(call: &Call) -> Result<Answer, Trouble> {
    let begin = Instant::now();
    let (world, server) = (call.text("world"), call.text("server"));
    let goal = match (world, server) {
        (None, None) => Goal::Menu,
        (Some(_), None) => Goal::World,
        (None, Some(_)) => Goal::Server,
        _ => return Err(bad("Name only one of world and server.".to_owned())),
    };
    let instance = call.instance()?;
    let id = &instance["id"];
    if !call.flag("go_on") && (instance["running"] != true || goal != Goal::Menu) {
        (call.progress)("Starting the game");
        let mut with = json!({"id": id});
        for (name, value) in [("world", world), ("server", server)] {
            if let Some(value) = value {
                with[name] = json!(value);
            }
        }
        match call.ask_in_time(begin, "start", with) {
            Ok(Some(answer)) if answer["started"] != true && answer["log"] == false => {
                return Ok(never_began(text(&answer, "why")));
            }
            Ok(Some(answer)) if answer["started"] != true => {
                return ended(call, &instance, None, answer["why"].as_str());
            }
            Err(trouble) if trouble.code != "RUNNING" || goal != Goal::Menu => {
                return Err(trouble);
            }
            _ => {}
        }
    }
    let mut mark = json!(0);
    let mut lines = 0;
    let mut last_line = String::new();
    let mut last_news = Instant::now();
    let mut menu: Option<Instant> = None;
    let mut inside: Option<Instant> = None;
    let mut has_new_error = false;
    let mut tries_to_join = false;
    while begin.elapsed() < ANSWER_LIMIT && !(call.is_cancelled)() {
        let left = ANSWER_LIMIT.saturating_sub(begin.elapsed()).min(NEWS_EVERY);
        let mut answer = call.ask(
            "watch",
            json!({"id": id, "from": mark, "wait": left.as_secs().max(1)}),
        )?;
        let new = list(&mut answer, "lines");
        mark = answer["from"].take();
        lines += new.len();
        for line in new.iter().filter_map(Value::as_str) {
            if shows(line, Goal::Menu) {
                menu = Some(Instant::now());
            }
            if shows(line, Goal::World) || (goal == Goal::Server && shows(line, Goal::Server)) {
                inside = Some(Instant::now());
            }
            tries_to_join |= goal == Goal::Server && line.contains(TRIES_TO_JOIN);
            has_new_error |= ERROR_SIGNS.iter().any(|sign| line.contains(sign));
        }
        if let Some(line) = new.last().and_then(Value::as_str) {
            last_news = Instant::now();
            last_line = short(line, LAST_LINE_LIMIT);
        }
        let reached = if inside.is_some() {
            Some("in_game")
        } else {
            menu.map(|_| "menu")
        };
        if has_new_error
            && reached.is_none()
            && text(&answer, "state") == "running"
            && last_news.elapsed() >= QUIET_AFTER_ERROR
        {
            has_new_error = false;
            if let Some(answer) = stuck_in_error_window(call, &instance)? {
                return Ok(answer);
            }
        }
        let holds = |sign: Option<Instant>| sign.is_some_and(|seen| seen.elapsed() >= SIGN_HOLDS);
        match text(&answer, "state") {
            "ended" => {
                sleep(LAST_LINES_WRITTEN);
                return ended(call, &instance, reached, None);
            }
            _ if holds(inside) => {
                return settled(call, id, "in_game", "The game is in the world and runs.");
            }
            _ if goal == Goal::Menu && inside.is_none() && holds(menu) => {
                return settled(call, id, "menu", "The game reached the main menu.");
            }
            "running" if inside.is_none() && last_news.elapsed() >= QUIET => {
                return if tries_to_join {
                    settled(
                        call,
                        id,
                        "menu",
                        "The game tried to join the server, but there is no sign that it got in. The server may be offline or may have turned the player away, so ask the user what the game shows.",
                    )
                } else if reached.is_some() {
                    settled(
                        call,
                        id,
                        "menu",
                        "The game reached the main menu, but there is no sign that it went on into the world or to the server. At the very first start of an instance Minecraft shows a welcome screen, and the user has to click Continue there.",
                    )
                } else {
                    settled(
                        call,
                        id,
                        "running",
                        "The game runs and is quiet. No known sign of the main menu, so ask the user whether it is there.",
                    )
                };
            }
            _ => {}
        }
        (call.progress)(&format!(
            "The game is loading, {} so far",
            count(lines, "log line")
        ));
        sleep(PAUSE);
    }
    Ok(Answer {
        say: "The game is still loading.".to_owned(),
        data: json!({
            "state": "starting",
            "log_lines": lines,
            "last_line": last_line,
            "next": "Call launch_and_watch again with the same inputs and go_on=true.",
        }),
    })
}

fn never_began(why: &str) -> Answer {
    let next = if why.to_lowercase().contains("java") {
        "Java is missing for this instance: manage_instance do=install_java, then start again."
    } else {
        "The game itself never ran, so there is no log of this start. Files of the game missing or damaged: manage_instance do=repair. Otherwise tell the user the reason."
    };
    Answer {
        say: "The Modrinth App could not start the game.".to_owned(),
        data: json!({"state": "not_started", "why": short(why, 2 * LAST_LINE_LIMIT), "next": next}),
    }
}

fn stuck_in_error_window(call: &Call, instance: &Value) -> Result<Option<Answer>, Trouble> {
    let (crashed, mut data) = diagnose(call, instance)?;
    if !crashed {
        return Ok(None);
    }
    data["state"] = json!("crashed");
    data["reached_menu"] = json!(false);
    let stopped = call.ask_with_consent("stop", json!({"id": instance["id"]}));
    let say = match stopped {
        Ok(_) => "The game did not start. Its error window is closed again.",
        Err(trouble) => {
            data["not_closed"] = json!(trouble.message);
            "The game did not start and still shows its error window. It must be closed before a change."
        }
    };
    Ok(Some(Answer {
        say: say.to_owned(),
        data,
    }))
}

fn settled(call: &Call, id: &Value, state: &str, say: &str) -> Result<Answer, Trouble> {
    let mut say = say.to_owned();
    let mut data = json!({"state": state});
    if call.flag("close") {
        match call.ask_with_consent("stop", json!({"id": id})) {
            Ok(_) => {
                say.push_str(" It is closed again.");
                data["closed"] = json!(true);
            }
            Err(trouble) => data["not_closed"] = json!(trouble.message),
        }
    } else {
        say.push_str(" It stays open.");
    }
    Ok(Answer { say, data })
}

fn ended(
    call: &Call,
    instance: &Value,
    reached: Option<&str>,
    why: Option<&str>,
) -> Result<Answer, Trouble> {
    let (crashed, mut data) = diagnose(call, instance)?;
    let crashed = crashed || why.is_some();
    data["state"] = json!(if crashed { "crashed" } else { "closed" });
    data["reached_menu"] = json!(reached.is_some());
    data["why"] = json!(why.map(|why| short(why, 2 * LAST_LINE_LIMIT)));
    let say = match (crashed, reached.is_some()) {
        (true, true) if reached == Some("in_game") => "The game crashed in the world.",
        (true, true) => "The game crashed after the main menu.",
        (true, false) => "The game crashed before the main menu.",
        (false, true) => "The game was closed without a crash.",
        (false, false) => "The game ended before the main menu, without a sign of a crash.",
    };
    if !crashed {
        data["next"] = Value::Null;
    }
    Ok(Answer {
        say: say.to_owned(),
        data,
    })
}
