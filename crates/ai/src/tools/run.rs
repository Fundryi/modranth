use std::sync::LazyLock;
use std::sync::mpsc::channel;
use std::thread::{sleep, spawn};
use std::time::{Duration, Instant};

use serde::Deserialize;
use serde_json::{Value, json};

use super::look::numbered;
use super::{Answer, Call, WAITING, count, list, short, text};
use crate::crash::{self, Evidence, Kind};
use crate::{Trouble, door};

const WATCH_LIMIT: Duration = Duration::from_secs(50);
const ASK_AGAIN_UNTIL: Duration = Duration::from_secs(25);
const WAIT_LIMIT: Duration = Duration::from_secs(5);
const PAUSE: Duration = Duration::from_millis(500);
const MENU_HOLDS: Duration = Duration::from_secs(15);
const QUIET: Duration = Duration::from_secs(25);
const LAST_LINES_WRITTEN: Duration = Duration::from_secs(1);
const LAST_LINE_LIMIT: usize = 200;
const QUIET_AFTER_ERROR: Duration = Duration::from_secs(5);
const ERROR_LINES: usize = 12;
const ERROR_SIGNS: [&str; 5] = ["ERROR", "FATAL", "Exception", "Caused by", "Error:"];

#[derive(Deserialize)]
struct MenuSign {
    line: Vec<String>,
}

static MENU: LazyLock<Vec<MenuSign>> =
    LazyLock::new(|| serde_json::from_str(include_str!("menu.json")).unwrap_or_default());

fn is_menu(line: &str) -> bool {
    MENU.iter()
        .any(|sign| sign.line.iter().all(|part| line.contains(part)))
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
    let installed = found["mods"].clone();
    let evidence: Evidence = serde_json::from_value(found).map_err(|error| {
        Trouble::new(
            "APP_ERROR",
            format!("The logs of the app cannot be read: {error}"),
        )
    })?;
    let diagnosis = crash::explain(&evidence);
    let crashed = diagnosis.crashed;
    let unknown = diagnosis.causes.is_empty();
    let mut data = json!(diagnosis);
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
        data["next"] =
            json!("Fix it with manage_mods, then test it with launch_and_watch and close=true.");
    }
    Ok((crashed, data))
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
    let instance = call.instance()?;
    let id = &instance["id"];
    if instance["running"] != true && !call.flag("go_on") {
        (call.progress)("Starting the game");
        match start(call, id, begin) {
            Some(Ok(answer)) if answer["started"] != true && answer["log"] == false => {
                return Ok(never_began(text(&answer, "why")));
            }
            Some(Ok(answer)) if answer["started"] != true => {
                return ended(call, &instance, false, answer["why"].as_str());
            }
            Some(Err(trouble)) if trouble.code != "RUNNING" => return Err(trouble),
            _ => {}
        }
    }
    let mut mark = json!(0);
    let mut lines = 0;
    let mut last_line = String::new();
    let mut last_news = Instant::now();
    let mut menu: Option<Instant> = None;
    let mut has_new_error = false;
    while begin.elapsed() < WATCH_LIMIT && !(call.is_cancelled)() {
        let left = WATCH_LIMIT.saturating_sub(begin.elapsed()).min(WAIT_LIMIT);
        let mut answer = call.ask(
            "watch",
            json!({"id": id, "from": mark, "wait": left.as_secs().max(1)}),
        )?;
        let new = list(&mut answer, "lines");
        mark = answer["from"].take();
        lines += new.len();
        if new.iter().filter_map(Value::as_str).any(is_menu) {
            menu = Some(Instant::now());
        }
        if let Some(line) = new.last().and_then(Value::as_str) {
            last_news = Instant::now();
            last_line = short(line, LAST_LINE_LIMIT);
        }
        has_new_error |= new
            .iter()
            .filter_map(Value::as_str)
            .any(|line| ERROR_SIGNS.iter().any(|sign| line.contains(sign)));
        if has_new_error
            && menu.is_none()
            && text(&answer, "state") == "running"
            && last_news.elapsed() >= QUIET_AFTER_ERROR
        {
            has_new_error = false;
            if let Some(answer) = stuck_in_error_window(call, &instance)? {
                return Ok(answer);
            }
        }
        match text(&answer, "state") {
            "ended" => {
                sleep(LAST_LINES_WRITTEN);
                return ended(call, &instance, menu.is_some(), None);
            }
            _ if menu.is_some_and(|seen| seen.elapsed() >= MENU_HOLDS) => {
                return settled(call, id, "menu");
            }
            "running" if menu.is_none() && last_news.elapsed() >= QUIET => {
                return settled(call, id, "running");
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
            "next": "Call launch_and_watch again with go_on=true.",
        }),
    })
}

fn never_began(why: &str) -> Answer {
    let next = if why.contains("java") {
        "Java is missing for this instance. The user installs it in the Modrinth App: Settings, Java and memory, the button \"Install Java\" of the version this Minecraft needs. Start again after that."
    } else {
        "The game itself never ran, so there is no log of this start. Tell the user the reason."
    };
    Answer {
        say: "The Modrinth App could not start the game.".to_owned(),
        data: json!({"state": "not_started", "why": short(why, 2 * LAST_LINE_LIMIT), "next": next}),
    }
}

fn start(call: &Call, id: &Value, begin: Instant) -> Option<Result<Value, Trouble>> {
    loop {
        let (sender, answer) = channel();
        let (home, with) = (call.host.home().to_owned(), json!({"id": id}));
        spawn(move || sender.send(door::ask(&home, "start", with)));
        let answer = answer
            .recv_timeout(WATCH_LIMIT.saturating_sub(begin.elapsed()))
            .ok();
        match &answer {
            Some(Err(trouble))
                if trouble.code == "WAITING_FOR_USER"
                    && begin.elapsed() < ASK_AGAIN_UNTIL
                    && !(call.is_cancelled)() =>
            {
                (call.progress)(WAITING);
            }
            _ => return answer,
        }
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

fn settled(call: &Call, id: &Value, state: &str) -> Result<Answer, Trouble> {
    let mut say = if state == "menu" {
        "The game reached the main menu."
    } else {
        "The game runs and is quiet. No known sign of the main menu, so ask the user whether it is there."
    }
    .to_owned();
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
    menu_seen: bool,
    why: Option<&str>,
) -> Result<Answer, Trouble> {
    let (crashed, mut data) = diagnose(call, instance)?;
    let crashed = crashed || why.is_some();
    data["state"] = json!(if crashed { "crashed" } else { "closed" });
    data["reached_menu"] = json!(menu_seen);
    data["why"] = json!(why.map(|why| short(why, 2 * LAST_LINE_LIMIT)));
    let say = match (crashed, menu_seen) {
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
