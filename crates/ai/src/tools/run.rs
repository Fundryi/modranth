use std::sync::LazyLock;
use std::thread::sleep;
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{Value, json};

use super::look::numbered;
use super::place::{self, Place, TRIES_TO_JOIN, WATCHED, report_of_run};
use super::{ANSWER_LIMIT, Answer, Call, NEWS_EVERY, bad, count, list, short, text};
use crate::Trouble;
use crate::crash::{self, Evidence, Kind};

const PAUSE: Duration = Duration::from_millis(500);
const SIGN_HOLDS: Duration = Duration::from_secs(WATCHED);
const QUIET: Duration = Duration::from_secs(25);
const LAST_LINES_WRITTEN: Duration = Duration::from_secs(1);
const LAST_LINE_LIMIT: usize = 200;
const QUIET_AFTER_ERROR: Duration = Duration::from_secs(5);
const ERROR_LINES: usize = 12;
const MEMORY_LINES: usize = 3;
const MEMORY_SIGNS: [&str; 3] = [
    "OutOfMemoryError",
    "GC overhead",
    "Failed to allocate memory",
];
const BEHIND: &str = "Can't keep up!";
const NO_REASON: &str = "Nothing shows why. The files of the game may be damaged: manage_instance do=repair, then launch again. The same again: tell the user that nothing shows why, and that a security program may block Java.";
const APP_SAYS_WHY: &str = "The app says why. If files of the game are missing or damaged: manage_instance do=repair, then launch again. Otherwise tell the user the reason.";
const PACK_DECIDES: &str = "The modpack decides the loader version. A newer version of the pack may bring the right one, or take a version of the mod for the loader that is there.";
const ERROR_SIGNS: [&str; 5] = ["ERROR", "FATAL", "Exception", "Caused by", "Error:"];

#[derive(Deserialize)]
struct Sign {
    line: Vec<String>,
    reaches: Goal,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Goal {
    Menu,
    World,
    Server,
}

static SIGNS: LazyLock<Vec<Sign>> =
    LazyLock::new(|| serde_json::from_str(include_str!("signs.json")).unwrap_or_default());

pub fn shows(line: &str, goal: Goal) -> bool {
    SIGNS
        .iter()
        .any(|sign| sign.reaches == goal && sign.line.iter().all(|part| line.contains(part)))
}

pub fn diagnose_crash(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let (crashed, mut data) = diagnose(call, &instance, None)?;
    let running = instance["running"] == true;
    if !crashed {
        data["next"] = json!(format!(
            "It crashes: {}. It stutters or lags: ask whether only the picture hangs (then render distance, shaders, frame limit) or mobs and blocks too (then server_behind, memory), and change one thing at a time. A log without such lines proves nothing.",
            place::test_unknown()
        ));
        settings(call, &instance, &mut data);
    }
    let say = match data["causes"].as_array().map_or(0, Vec::len) {
        _ if running => "The game runs right now, so this is about the log until now.".to_owned(),
        0 if crashed => "The game crashed. No known cause.".to_owned(),
        0 => "The last run shows no crash.".to_owned(),
        causes => format!("{}, most likely first.", count(causes, "cause")),
    };
    Ok(Answer { say, data })
}

pub fn where_it_crashed(call: &Call, instance: &Value) -> Option<Place> {
    place::last(instance).or_else(|| {
        diagnose(call, instance, None).ok()?;
        place::last(instance)
    })
}

fn diagnose(
    call: &Call,
    instance: &Value,
    tested: Option<Place>,
) -> Result<(bool, Value), Trouble> {
    let mut found = call.ask("evidence", json!({"id": instance["id"]}))?;
    drop_nulls(&mut found);
    let installed = found["mods"].clone();
    let computer = found["instance"]["memoryOfComputer"].as_u64();
    let evidence: Evidence = serde_json::from_value(found).map_err(|error| {
        Trouble::new(
            "APP_ERROR",
            format!("The logs of the app cannot be read: {error}"),
        )
    })?;
    let diagnosis = crash::explain(&evidence);
    let crashed = diagnosis.crashed;
    let unknown = diagnosis.causes.is_empty();
    let mut data = json!(&diagnosis);
    add_what_the_app_knows(&mut data, &installed, !instance["modpack"].is_null());
    data["instance"] = instance["name"].clone();
    if !crashed {
        data["lag"] = lag(&evidence);
        return Ok((crashed, data));
    }
    let place = place::learn(call, instance, &evidence, tested);
    data["crashed_in"] = json!(place.name());
    data["next"] = json!(if unknown {
        let (file, lines) = last_errors(&evidence);
        let is_silent = lines.is_empty();
        data["last_errors"] = json!({"file": file, "lines": lines});
        if is_silent {
            NO_REASON.to_owned()
        } else {
            format!(
                "Read more with read_log once. If that does not show the cause: {}bisect_crash step=start, and test every round with {}.",
                place.save_first(),
                place.test()
            )
        }
    } else {
        way_out(
            &diagnosis.causes[0].id,
            &place,
            !instance["modpack"].is_null(),
            evidence.instance.memory,
            computer,
        )
    });
    Ok((crashed, data))
}

fn way_out(
    cause: &str,
    place: &Place,
    in_pack: bool,
    memory: Option<u32>,
    computer: Option<u64>,
) -> String {
    let test = format!("Then test it with {}.{}", place.test(), place.untested());
    let way = match cause {
        "wrong-java" | "java-too-new" => {
            "manage_instance do=install_java, that is the Java this Minecraft needs. If a mod needs another one, only the user can choose it: in the settings of the instance, under Java and memory"
        }
        "out-of-memory" | "too-much-memory" | "computer-out-of-memory" => {
            let now = memory.map_or_else(String::new, |now| format!(", now {now}"));
            let most = computer.map_or_else(String::new, |all| format!(", at most {}", all / 2));
            return format!(
                "Follow fix with manage_instance do=edit memory=<MiB>{now}{most}. {test}"
            );
        }
        "broken-config" => {
            "config_files: find the file with search, then file=... remove=true, the mod makes a new one"
        }
        "wrong-loader-version" if in_pack => {
            "manage_instance do=update_modpack, or with manage_mods and another version of the mod"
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
        _ => return format!("{}Fix it with manage_mods. {test}", place.save_first()),
    };
    format!("Fix it with {way}. {test}")
}

fn add_what_the_app_knows(data: &mut Value, installed: &Value, in_pack: bool) {
    let installed = installed.as_array().map_or(&[][..], Vec::as_slice);
    let causes = data["causes"].as_array_mut().into_iter().flatten();
    for cause in causes {
        if in_pack && cause["id"] == "wrong-loader-version" {
            cause["fix"] = json!(PACK_DECIDES);
        }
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

fn lag(evidence: &Evidence) -> Value {
    let log = [Kind::Launcher, Kind::Game]
        .iter()
        .find_map(|kind| evidence.files.iter().find(|file| file.kind == *kind));
    let lines: Vec<&str> = log.map_or_else(Vec::new, |log| log.text.lines().collect());
    let late: Vec<u64> = lines
        .iter()
        .filter(|line| line.contains(BEHIND))
        .filter_map(|line| {
            line.split("Running ")
                .nth(1)?
                .split("ms")
                .next()?
                .parse()
                .ok()
        })
        .collect();
    let memory: Vec<usize> = (0..lines.len())
        .filter(|&line| MEMORY_SIGNS.iter().any(|sign| lines[line].contains(sign)))
        .take(MEMORY_LINES)
        .collect();
    json!({
        "memory_mb": evidence.instance.memory,
        "server_behind": late.iter().max().map(|worst| json!({"times": late.len(), "worst_ms": worst})),
        "memory_lines": numbered(&lines, &memory),
    })
}

fn settings(call: &Call, instance: &Value, data: &mut Value) {
    let with = json!({"id": instance["id"], "file": "options.txt"});
    let Ok(options) = call.ask("config", with) else {
        return;
    };
    for (key, name) in [
        ("renderDistance", "render_distance"),
        ("simulationDistance", "simulation_distance"),
        ("maxFps", "frame_limit"),
        ("enableVsync", "vsync"),
    ] {
        data["lag"][name] = json!(
            text(&options, "text")
                .lines()
                .find_map(|line| line.strip_prefix(key)?.strip_prefix(':'))
        );
    }
}

fn last_errors(evidence: &Evidence) -> (&str, Vec<String>) {
    if let Some(report) = report_of_run(&evidence.files) {
        let lines: Vec<&str> = report.text.lines().collect();
        let first = |sign: &str| lines.iter().position(|line| line.starts_with(sign));
        let about = first("Description:");
        let error = about.and_then(|about| {
            (about + 1..lines.len()).find(|&line| !lines[line].trim().is_empty())
        });
        let shown: Vec<usize> = [about, error, first("Caused by:")]
            .into_iter()
            .flatten()
            .collect();
        if !shown.is_empty() {
            return (&report.name, numbered(&lines, &shown));
        }
    }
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
                return ended(call, &instance, goal, None, answer["why"].as_str());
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
                return ended(call, &instance, goal, reached, None);
            }
            _ if holds(inside) => return settled(call, &instance, true),
            _ if goal == Goal::Menu && inside.is_none() && holds(menu) => {
                return settled(call, &instance, false);
            }
            "running" if inside.is_none() && last_news.elapsed() >= QUIET => {
                let (state, say) = if tries_to_join {
                    (
                        "not_joined",
                        "The game tried to join the server, but there is no sign that it got in. The server may be offline or may have turned the player away.",
                    )
                } else if reached.is_some() {
                    (
                        "not_joined",
                        "The game reached the main menu, but there is no sign that it went on into the world or to the server. At the very first start of an instance Minecraft shows a welcome screen, and the user has to click Continue there.",
                    )
                } else {
                    (
                        "running",
                        "The game runs and is quiet, without a known sign of the main menu.",
                    )
                };
                return Ok(Answer {
                    say: say.to_owned(),
                    data: json!({
                        "state": state,
                        "last_line": last_line,
                        "next": "This is neither a crash nor a success. The game stays open: ask the user what it shows, and to close it before a change.",
                    }),
                });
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
    let (crashed, mut data) = diagnose(call, instance, None)?;
    if !crashed {
        return Ok(None);
    }
    data["state"] = json!("crashed");
    data["reached_menu"] = json!(false);
    in_search(call, instance, "crashed", &mut data);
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

fn settled(call: &Call, instance: &Value, is_inside: bool) -> Result<Answer, Trouble> {
    let is_menu = !is_inside;
    let state = if is_menu { "menu" } else { "in_game" };
    let place = place::last(instance).filter(|place| !place.is_start());
    let mut data = json!({"state": state});
    let mut say = match (&place, is_menu) {
        (Some(_), true) => {
            "The game starts and reached the main menu. It did not crash there but later, so this proves nothing yet.".to_owned()
        }
        (None, true) => "The game starts and reached the main menu. More is not tested.".to_owned(),
        _ => format!("The game was in the world or on the server for {WATCHED} seconds and ran."),
    };
    data["next"] = json!(match (&place, is_menu) {
        (Some(place), true) => Some(format!(
            "Test it with {}.{}",
            place.test(),
            place.untested()
        )),
        (Some(place), false) => Some(place.untested().trim().to_owned()),
        _ => None,
    });
    if place.is_none() || !is_menu {
        in_search(call, instance, "worked", &mut data);
    }
    if call.flag("close") {
        match call.ask_with_consent("stop", json!({"id": instance["id"]})) {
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

fn in_search(call: &Call, instance: &Value, step: &str, data: &mut Value) {
    let search = call.ask("bisect", json!({"id": instance["id"], "do": "status"}));
    if search.is_ok_and(|search| search["state"] == "searching") {
        data["next"] = json!(format!(
            "A search is going on: bisect_crash step=\"{step}\"."
        ));
    }
}

fn ended(
    call: &Call,
    instance: &Value,
    goal: Goal,
    reached: Option<&str>,
    why: Option<&str>,
) -> Result<Answer, Trouble> {
    let tested = match goal {
        Goal::Menu => None,
        Goal::Server => Some(Place::Server),
        Goal::World => Some(Place::World {
            folder: call.text("world").map(str::to_owned),
            after: None,
            too_old: None,
        }),
    };
    let (found, mut data) = diagnose(call, instance, tested)?;
    data["lag"] = Value::Null;
    let crashed = found || why.is_some();
    data["state"] = json!(if crashed { "crashed" } else { "closed" });
    data["reached_menu"] = json!(reached.is_some());
    data["why"] = json!(why.map(|why| short(why, 2 * LAST_LINE_LIMIT)));
    let say = match (crashed, reached) {
        (true, Some("in_game")) => "The game crashed in the world.",
        (true, Some(_)) => "The game crashed after the main menu.",
        (true, None) => "The game crashed before the main menu.",
        (false, Some("in_game")) => "The game was closed in the world, without a crash.",
        (false, Some(_)) if goal != Goal::Menu => {
            "The game was closed without a crash, but it did not get into the world or to the server."
        }
        (false, Some(_)) => "The game was closed without a crash.",
        (false, None) => "The game ended before the main menu, without a sign of a crash.",
    };
    if !found && reached.is_none() {
        data["next"] = json!(if why.is_some() {
            APP_SAYS_WHY
        } else {
            NO_REASON
        });
    }
    if crashed {
        in_search(call, instance, "crashed", &mut data);
    }
    Ok(Answer {
        say: say.to_owned(),
        data,
    })
}
