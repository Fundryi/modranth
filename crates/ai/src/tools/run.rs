use std::collections::BTreeSet;
use std::path::Path;
use std::sync::LazyLock;
use std::thread::sleep;
use std::time::{Duration, Instant};

use modranth_crash::mod_files::{self, ModFiles};
use modranth_crash::{Evidence, Kind, LogFile};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::look::numbered;
use super::place::{self, Place, Tested, WATCHED, Way};
use super::{
    ANSWER_LIMIT, Answer, CALL_LIMIT, Call, NEWS_EVERY, bad, count, list, quoted, short, text,
};
use crate::Trouble;
use crate::close::{self, Closed};

const PAUSE: Duration = Duration::from_millis(500);
const SIGN_HOLDS: Duration = Duration::from_secs(WATCHED);
const QUIET: Duration = Duration::from_secs(25);
const LAST_LINES_WRITTEN: Duration = Duration::from_secs(1);
const LONGEST_LOOK: Duration = Duration::from_secs(15);
const LAST_LINE_LIMIT: usize = 200;
const CLOSES_IN: Duration = Duration::from_secs(25);
const TIME_TO_ANSWER: Duration = Duration::from_secs(4);
const QUIET_AFTER_ERROR: Duration = Duration::from_secs(5);
const ERROR_LINES: usize = 12;
const MEMORY_LINES: usize = 3;
const MEMORY_SIGNS: [&str; 3] = [
    "OutOfMemoryError",
    "GC overhead",
    "Failed to allocate memory",
];
const CHAT: &str = "[CHAT]";
const GAME_LOGGERS: [&str; 4] = ["net.minecraft", "minecraft", "com.mojang", "fml"];
const SHORT_NAME: usize = 5;
const BEHIND: &str = "Can't keep up!";
const NO_REASON: &str = "Nothing shows why. The files of the game may be damaged: manage_instance do=repair, then launch again. The same again: tell the user that nothing shows why, and that a security program may block Java.";
const APP_SAYS_WHY: &str = "The app says why. If files of the game are missing or damaged: manage_instance do=repair, then launch again. Otherwise tell the user the reason.";
const IGNORED: &str = "The mods in ignored_for_another_loader do nothing here and are not the cause. If the user wants one, bring in its version for this loader: manage_mods do=update with file and version, or for a file that is not from Modrinth do=off with file and do=add with project.";
const PACK_DECIDES: &str = "The modpack decides the loader version. A newer version of the pack may bring the right one, or take a version of the mod for the loader that is there.";
const ERROR_SIGNS: [&str; 5] = ["ERROR", "FATAL", "Exception", "Caused by", "Error:"];

#[derive(Deserialize)]
struct Sign {
    line: Vec<String>,
    reaches: Goal,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Goal {
    Menu,
    World,
    Server,
}

static SIGNS: LazyLock<Vec<Sign>> =
    LazyLock::new(|| serde_json::from_str(include_str!("signs.json")).unwrap_or_default());

pub fn shows(line: &str, goal: Goal) -> bool {
    let Some(said) = game_says(line) else {
        return false;
    };
    let begins = |sign: &str| {
        said.split_once(sign).is_some_and(|(before, _)| {
            before.is_empty() != sign.starts_with(' ') && !before.contains(": ")
        })
    };
    SIGNS.iter().any(|sign| {
        sign.reaches == goal
            && sign.line.first().is_some_and(|first| begins(first))
            && sign.line.iter().all(|part| said.contains(part))
    })
}

pub fn game_says(line: &str) -> Option<&str> {
    let mut rest = line.trim();
    let mut head = Vec::new();
    while let Some((group, after)) = rest.strip_prefix('[').and_then(|rest| rest.split_once(']')) {
        head.push(group);
        rest = after.trim_start();
        if let Some(said) = rest.strip_prefix(": ") {
            rest = said;
            break;
        }
    }
    if let Some((logger, said)) = rest
        .strip_prefix('(')
        .and_then(|rest| rest.split_once(") "))
    {
        head.push(logger);
        rest = said;
    }
    let time = head.iter().position(|group| group.contains(':'));
    let loggers = head.iter().skip(time.map_or(1, |time| time + 2));
    let is_game = !head.is_empty()
        && !line.contains(CHAT)
        && loggers.into_iter().all(|logger| is_of_game(logger));
    is_game.then_some(rest)
}

fn is_of_game(logger: &str) -> bool {
    let name = logger.trim_end_matches(|one: char| one.is_ascii_uppercase());
    let name = if name.ends_with('/') { name } else { logger }.trim_end_matches('/');
    let is_short = name.len() <= SHORT_NAME && !name.contains(|one: char| one.is_ascii_uppercase());
    is_short
        || GAME_LOGGERS
            .iter()
            .any(|own| name.to_lowercase().starts_with(own))
}

pub fn diagnose_crash(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let is_searching = search_of(call, &instance).is_some();
    let (crash, mut data) = diagnose(call, &instance, None, is_searching)?;
    let crashed = crash.is_some();
    let running = instance["running"] == true;
    if running {
        data["running"] = json!(true);
    }
    if !crashed {
        let first = if running {
            "The game runs right now: watch it with launch_and_watch go_on=true, or close it before a change with go_on=true close=true, the app asks the user. "
        } else {
            ""
        };
        data["next"] = json!(format!(
            "{first}It crashes: {}. It stutters or lags: ask whether only the picture hangs (then render distance, shaders, frame limit) or mobs and blocks too (then server_behind, memory), and change one thing at a time. A log without such lines proves nothing.",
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
        let is_searching = search_of(call, instance).is_some();
        diagnose(call, instance, None, is_searching).ok()?;
        place::last(instance)
    })
}

fn diagnose(
    call: &Call,
    instance: &Value,
    way: Option<&Way>,
    is_searching: bool,
) -> Result<(Option<Place>, Value), Trouble> {
    let mut found = call.ask("evidence", json!({"id": instance["id"]}))?;
    drop_nulls(&mut found);
    let folder = found.as_object_mut().and_then(|all| all.remove("folder"));
    let debug_log = text(&found, "debugLog").to_owned();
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
        if hide_names(call, instance, &mut evidence).is_none() {
            evidence.mod_files = ModFiles::default();
        }
    }
    let mut diagnosis = modranth_crash::explain(&evidence);
    let files = diagnosis.files_of_run(&evidence);
    if diagnosis.is_unsure() {
        let ask = |what: &str, mut with: Value| {
            with["id"] = instance["id"].clone();
            call.ask(what, with).ok()
        };
        let good = |line: &str| shows(line, Goal::Menu) || shows(line, Goal::World);
        diagnosis.add_newer(mod_files::newer_than_the_last_good_start(
            &evidence, &files, ask, good,
        ));
    }
    let unknown = diagnosis.causes.is_empty();
    let mut data = json!(&diagnosis);
    add_what_the_app_knows(&mut data, &installed, &Pack::of(instance));
    data["instance"] = instance["name"].clone();
    if !diagnosis.crashed {
        let way = place::went(&files);
        let ended_well = diagnosis
            .exit
            .as_ref()
            .is_some_and(|exit| exit.ends_with(": 0"));
        let is_fine = place::last(instance).is_some_and(|place| match way.tested(Some(&place)) {
            Tested::Yes | Tested::Unsure => true,
            Tested::TooShort => ended_well && place.after().is_none(),
            _ => false,
        });
        if is_fine && !is_searching {
            place::forget(instance);
        }
        data["lag"] = lag(&evidence);
        return Ok((None, data));
    }
    let cause = diagnosis.causes.first().map(|cause| cause.id.to_string());
    let place = place::learn(call, instance, &files, way, cause, is_searching);
    data["crashed_in"] = json!(place.name());
    data["next"] = json!(if unknown {
        let (file, lines) = last_errors(&files);
        let is_silent = lines.is_empty();
        data["last_errors"] = json!({"file": file, "lines": lines});
        if !debug_log.is_empty() {
            format!(
                "{debug_log} is from the same run and holds more: read_log file={debug_log} search=ERROR. If that does not show the cause: {}bisect_crash step=start, and test every round with {}.{}",
                place.save_first(),
                place.test(),
                place.untested()
            )
        } else if is_silent {
            NO_REASON.to_owned()
        } else {
            format!(
                "Read more with read_log once. If that does not show the cause: {}bisect_crash step=start, and test every round with {}.{}",
                place.save_first(),
                place.test(),
                place.untested()
            )
        }
    } else {
        way_out(
            &diagnosis.causes[0].id,
            &place,
            &Pack::of(instance),
            evidence.instance.memory,
            computer,
        )
    });
    if data["ignored_for_another_loader"].is_array()
        && diagnosis
            .causes
            .iter()
            .all(|cause| cause.id != "wrong-loader-mod")
        && let Some(next) = data["next"].as_str()
    {
        data["next"] = json!(format!("{next} {IGNORED}"));
    }
    Ok((Some(place), data))
}

fn hide_names(call: &Call, instance: &Value, evidence: &mut Evidence) -> Option<()> {
    let is_listed = |name: &str| {
        evidence.mods.iter().any(|one| {
            let file = one.file.trim_end_matches(".disabled");
            file.rsplit(['/', '\\']).next() == Some(name)
        })
    };
    let ModFiles { files, damaged, .. } = &mut evidence.mod_files;
    let mut unseen: Vec<&mut String> = files
        .iter_mut()
        .map(|file| &mut file.file)
        .chain(damaged)
        .filter(|name| !is_listed(name))
        .collect();
    let names: Vec<String> = unseen.iter().map(|name| name.to_string()).collect();
    let shown = shown_names(call, instance, &names)?;
    for (name, shown) in unseen.iter_mut().zip(shown) {
        **name = shown;
    }
    let is_plain = |id: &str| {
        id.bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"_-".contains(&byte))
    };
    let odd: BTreeSet<String> = files
        .iter()
        .flat_map(|file| file.own.ids.iter().chain(&file.inside.ids))
        .filter(|id| !is_plain(id))
        .cloned()
        .collect();
    let odd: Vec<String> = odd.into_iter().collect();
    let shown = shown_names(call, instance, &odd)?;
    for (id, shown) in odd.iter().zip(&shown).filter(|(id, shown)| id != shown) {
        for file in files.iter_mut() {
            for ids in [&mut file.own.ids, &mut file.inside.ids] {
                if ids.remove(id) {
                    ids.insert(shown.clone());
                }
            }
        }
    }
    Some(())
}

pub fn shown_names(call: &Call, instance: &Value, names: &[String]) -> Option<Vec<String>> {
    if names.is_empty() {
        return Some(Vec::new());
    }
    let with = json!({"id": instance["id"], "names": names});
    let shown: Vec<String> = list(&mut call.ask("names", with).ok()?, "names")
        .iter()
        .filter_map(|name| name.as_str().map(str::to_owned))
        .collect();
    (shown.len() == names.len()).then_some(shown)
}

fn way_out(
    cause: &str,
    place: &Place,
    pack: &Pack,
    memory: Option<u32>,
    computer: Option<u64>,
) -> String {
    let test = format!("Then test it with {}.{}", place.test(), place.untested());
    let way = match cause {
        "wrong-java" | "java-too-new" => {
            "manage_instance do=install_java, that is the Java this Minecraft needs. If a mod needs another one: do=install_java java_version=<number>, then do=edit java_path=<the same number>"
        }
        "out-of-memory" | "too-much-memory" | "computer-out-of-memory" => {
            let now = memory.map_or_else(String::new, |now| format!(", now {now}"));
            let most = computer.map_or_else(String::new, |all| format!(", the computer has {all}"));
            return format!(
                "Follow fix. Memory is changed with manage_instance do=edit memory=<MiB>{now}{most}. {test}"
            );
        }
        "broken-config" => {
            "config_files: find the file with search and read it. Repair the damaged place with edits. Only if it is empty or cut off: file=... remove=true, fix says what happens without it"
        }
        "unknown-broken-config" => {
            return format!(
                "Find the damaged file first: read the settings files with config_files. Only when one is empty or cut off: config_files file=... remove=true. {test}"
            );
        }
        "broken-data-pack" => {
            return format!(
                "Turn the data pack off: manage_mods do=off with its file, saves/<world>/datapacks/<name> from inspect_instance. The app backs up the world first. {test}"
            );
        }
        "wrong-minecraft" | "wrong-loader-mod" => {
            return format!(
                "{}search_modrinth with query=<name of the mod> and instance finds its project, then with project and instance whether it has a version for this Minecraft and loader. Then manage_mods do=update with its file and that version, or for a file that is not from Modrinth do=off with file and do=add with project and version. None there: turn it off. {test}",
                place.save_first()
            );
        }
        "world-needs-mod" => {
            return format!(
                "{}If the first cause names something in needs: search_modrinth for it, then manage_mods do=add. Else tell the user the fix and change no mods. {test}",
                place.save_first()
            );
        }
        "mod-versions-differ" => {
            return format!(
                "Ask the user which version of the mod the server runs, then manage_mods do=update with its file and that version. Not simply the newest. {test}"
            );
        }
        "wrong-loader-version" if *pack == Pack::Updates => {
            "manage_instance do=update_modpack, or with manage_mods and another version of the mod"
        }
        "wrong-loader-version" if *pack == Pack::Fixed => {
            "manage_mods and another version of the mod. Else only the user can bring in a newer version of the modpack"
        }
        "wrong-loader-version" => "manage_instance do=edit loader_version=...",
        "wrong-java-options" => {
            "manage_instance do=edit java_args: inspect_instance shows them now, leave out what fix names, or java_args=default for those of the app"
        }
        "needs-older-java" | "java-crash" | "native-crash" | "graphics-driver" | "no-opengl"
        | "not-responding" | "out-of-code-memory" | "shader-broken" | "disk-full"
        | "world-open-twice" => {
            return "This is something for the user: tell him the fix.".to_owned();
        }
        "world-broken" | "world-other-version" => {
            return format!(
                "{}This is something for the user: tell him the fix.",
                place.save_first()
            );
        }
        "broken-game-file" => "manage_instance do=repair",
        "debug-crash" => return "Nothing to fix.".to_owned(),
        "broke-here" => {
            return "Change nothing yet: follow fix and look for the first error with read_log."
                .to_owned();
        }
        "mod-crashed" | "mods-do-not-fit" | "mods-conflict" | "mixin-failed"
        | "broken-mod-file" | "ticking-block" | "ticking-entity" => {
            return format!(
                "If the first cause has no mods or is only sure=low: change nothing yet, follow fix and read_log. Else: {}Fix it with manage_mods. {test}",
                place.save_first()
            );
        }
        _ => return format!("{}Fix it with manage_mods. {test}", place.save_first()),
    };
    format!("Fix it with {way}. {test}")
}

fn add_what_the_app_knows(data: &mut Value, installed: &Value, pack: &Pack) {
    let installed = installed.as_array().map_or(&[][..], Vec::as_slice);
    let causes = data["causes"].as_array_mut().into_iter().flatten();
    for cause in causes {
        if *pack != Pack::None && cause["id"] == "wrong-loader-version" {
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

fn last_errors<'a>(files: &[&'a LogFile]) -> (&'a str, Vec<String>) {
    if let Some(report) = files.iter().find(|file| file.kind == Kind::Crash) {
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
        let Some(file) = files.iter().find(|file| file.kind == kind) else {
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

#[derive(PartialEq)]
pub enum Pack {
    None,
    Updates,
    Fixed,
}

impl Pack {
    pub fn of(instance: &Value) -> Self {
        if instance["packUpdates"] == true {
            Pack::Updates
        } else if instance["modpack"].is_null() {
            Pack::None
        } else {
            Pack::Fixed
        }
    }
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
    let (world, server) = (call.text("world"), call.text("server"));
    let goal = match (world, server) {
        (None, None) => Goal::Menu,
        (Some(_), None) => Goal::World,
        (None, Some(_)) => Goal::Server,
        _ => return Err(bad("Name only one of world and server.".to_owned())),
    };
    let instance = call.instance()?;
    let id = &instance["id"];
    let mut first = None;
    if !call.flag("go_on") && (instance["running"] != true || goal != Goal::Menu) {
        (call.progress)("Starting the game");
        if instance["running"] != true {
            let is_searching = search_of(call, &instance).is_some();
            let _ = diagnose(call, &instance, None, is_searching);
        }
        let mut with = json!({"id": id});
        for (name, value) in [("world", world), ("server", server)] {
            if let Some(value) = value {
                with[name] = json!(value);
            }
        }
        let ran_at = call
            .ask("watch", json!({"id": id, "from": 0, "wait": 0}))
            .map_or(Value::Null, |before| before["at"].clone());
        match call.ask_in_time("start", with) {
            Ok(Some(answer)) if answer["started"] != true && answer["log"] == false => {
                return Ok(never_began(text(&answer, "why")));
            }
            Ok(Some(answer)) if answer["started"] != true => {
                return ended(
                    call,
                    &instance,
                    &Way::of(call),
                    None,
                    answer["why"].as_str(),
                );
            }
            Err(trouble) if trouble.code != "RUNNING" || goal != Goal::Menu => {
                return Err(trouble);
            }
            Ok(None) => {
                let now = call.ask("watch", json!({"id": id, "from": 0, "wait": 0}))?;
                if now["state"] == "ended" && now.get("log").is_none() && now["at"] == ran_at {
                    return Err(Trouble::new(
                        "LOST",
                        "The app was busy for too long, so the game was not started. Look with status, then try again.",
                    ));
                }
                first = Some(now);
            }
            _ => {}
        }
    }
    let mut mark = json!(0);
    let mut lines = 0;
    let mut last_line = String::new();
    let mut last_news = Instant::now();
    let mut menu: Option<Duration> = None;
    let mut looked = Instant::now();
    let mut way = Way::of(call);
    let mut has_new_error = false;
    while first.is_some() || (call.begin.elapsed() < ANSWER_LIMIT && !(call.is_cancelled)()) {
        let left = ANSWER_LIMIT
            .saturating_sub(call.begin.elapsed())
            .min(NEWS_EVERY);
        let mut answer = match first.take() {
            Some(answer) => answer,
            None => call.ask(
                "watch",
                json!({"id": id, "from": mark, "wait": left.as_secs().max(1)}),
            )?,
        };
        if (call.is_cancelled)() {
            break;
        }
        let watched = Some(looked.elapsed())
            .filter(|passed| *passed <= LONGEST_LOOK)
            .unwrap_or_default();
        looked = Instant::now();
        menu = menu.map(|before| before + watched);
        let new = list(&mut answer, "lines");
        mark = answer["from"].take();
        lines += new.len();
        for line in new.iter().filter_map(Value::as_str) {
            if shows(line, Goal::Menu) {
                menu = menu.or(Some(Duration::ZERO));
            }
            has_new_error |= ERROR_SIGNS.iter().any(|sign| line.contains(sign));
        }
        way.look(new.iter().filter_map(Value::as_str), watched);
        if let Some(line) = new.last().and_then(Value::as_str) {
            last_news = Instant::now();
            last_line = short(line, LAST_LINE_LIMIT);
        }
        let reached = if way.been().is_some() {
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
        if call.flag("close") && answer["own"] == false && text(&answer, "state") == "running" {
            return close_for_user(call, &instance);
        }
        match text(&answer, "state") {
            "ended" => {
                let said: Vec<&str> = new.iter().filter_map(Value::as_str).collect();
                let why = answer["log"].is_boolean().then(|| said.join("\n"));
                if let (Some(why), Some(false)) = (&why, answer["log"].as_bool()) {
                    return Ok(never_began(why));
                }
                sleep(LAST_LINES_WRITTEN);
                return ended(call, &instance, &way, reached, why.as_deref());
            }
            _ if way.inside().is_some() && way.watched() >= SIGN_HOLDS => {
                return Ok(settled(call, &instance, &way));
            }
            _ if goal == Goal::Menu
                && way.inside().is_none()
                && menu.is_some_and(|menu| menu >= SIGN_HOLDS) =>
            {
                return Ok(settled(call, &instance, &way));
            }
            "running" if way.inside().is_none() && last_news.elapsed() >= QUIET => {
                let (state, say) = if way.been().is_some() {
                    (
                        "running",
                        "The player was in the world or on the server and left it again before the test was over.",
                    )
                } else if way.joins() {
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

fn close_for_user(call: &Call, instance: &Value) -> Result<Answer, Trouble> {
    let id = &instance["id"];
    let asked = call.ask_with_consent("closeGame", json!({"id": id}))?;
    let closed = match (asked["folder"].as_str(), asked["started"].as_u64()) {
        _ if asked["closed"] == true => Closed::Yes,
        (Some(folder), Some(started)) => {
            (call.progress)("Closing the game");
            let left = CALL_LIMIT.saturating_sub(call.begin.elapsed() + TIME_TO_ANSWER);
            let limit = left.min(CLOSES_IN);
            close::gently(Path::new(folder), started, limit, call.is_cancelled)
        }
        _ => Closed::NotFound,
    };
    let is_listed = || {
        sleep(LAST_LINES_WRITTEN);
        let hello = call.ask("hello", json!({}));
        hello.is_ok_and(|hello| {
            hello["running"]
                .as_array()
                .is_some_and(|all| all.contains(id))
        })
    };
    let name = quoted(text(instance, "name"));
    let still = match closed {
        Closed::Yes if !is_listed() => {
            return Ok(Answer {
                say: format!("{name} is closed, in the same way as when the user closes it."),
                data: json!({
                    "state": "closed",
                    "closed": true,
                    "next": "Make the change now. If he was playing, start it again afterwards with launch_and_watch, without close.",
                }),
            });
        }
        Closed::Yes => "is closed, but the app still lists it as running",
        Closed::StillOpen => "was asked to close and is still open",
        Closed::NotFound => "could not be closed from here: its window was not found",
    };
    Ok(Answer {
        say: format!("{name} {still}. Nothing was forced, that could damage the world."),
        data: json!({
            "state": "running",
            "next": "Do not change anything yet. status shows whether it is closed by now. If not, ask the user to save and quit himself.",
        }),
    })
}

fn never_began(why: &str) -> Answer {
    let next = "The game itself never ran, so there is no log of this start. Only if the reason says that Java is missing: manage_instance do=install_java, once. Files of the game missing or damaged: manage_instance do=repair, once. It is about the account or signing in: manage_account. Any other reason, or the same one again: tell the user the reason.";
    Answer {
        say: "The Modrinth App could not start the game.".to_owned(),
        data: json!({"state": "not_started", "why": short(why, 2 * LAST_LINE_LIMIT), "next": next}),
    }
}

fn stuck_in_error_window(call: &Call, instance: &Value) -> Result<Option<Answer>, Trouble> {
    let search = search_of(call, instance);
    let before = place::last(instance);
    let (now, mut data) = diagnose(call, instance, None, search.is_some())?;
    if now.is_none() || (call.is_cancelled)() {
        return Ok(None);
    }
    data["state"] = json!("crashed");
    data["reached_menu"] = json!(false);
    let stopped = call.ask_with_consent("stop", json!({"id": instance["id"]}));
    if let Some(search) = search {
        let next = crash_in(&search, before.as_ref(), now.as_ref(), stopped.is_err());
        data["next"] = json!(next);
    }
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

fn settled(call: &Call, instance: &Value, way: &Way) -> Answer {
    let search = search_of(call, instance);
    let place = place::last(instance);
    let reached = way.inside().unwrap_or(Goal::Menu);
    let tested = way.tested(place.as_ref());
    let seconds = way.seconds();
    let (state, mut say) = match reached {
        Goal::Menu => (
            "menu",
            "The game starts and reached the main menu.".to_owned(),
        ),
        Goal::World => (
            "in_game",
            format!("The game was in the world for {seconds} seconds and ran."),
        ),
        Goal::Server => (
            "in_game",
            format!("The game was on the server for {seconds} seconds and ran."),
        ),
    };
    match tested {
        Tested::Elsewhere => {
            say.push_str(" It did not crash there but somewhere else, so this proves nothing yet.");
        }
        _ if reached == Goal::Menu => say.push_str(" More is not tested."),
        _ => {}
    }
    let mut data = json!({"state": state});
    let goes_on = search.is_some() && tested == Tested::TooShort;
    if call.flag("close") && !goes_on && !(call.is_cancelled)() {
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
    let is_open = data["closed"] != true;
    data["next"] = json!(what_now(
        place.as_ref(),
        tested,
        search.as_ref(),
        is_open,
        way
    ));
    if search.is_some() {
        place::tried(instance, way);
    } else if matches!(tested, Tested::Yes | Tested::Unsure) {
        place::forget(instance);
    }
    Answer { say, data }
}

fn what_now(
    place: Option<&Place>,
    tested: Tested,
    search: Option<&Value>,
    is_open: bool,
    way: &Way,
) -> Option<String> {
    let there = |place: &Place| format!("Test it with {}.{}", place.test(), place.untested());
    let Some(search) = search else {
        return place.and_then(|place| match tested {
            Tested::Elsewhere => Some(there(place)),
            Tested::TooShort if place.too_short().is_empty() => Some(format!(
                "The log shows only {} seconds of play: ask the user how long he really played, and only if that was shorter than it took to crash, test it again with {}.",
                way.seconds(),
                place.test()
            )),
            Tested::TooShort => Some(place.too_short().trim().to_owned()),
            Tested::Unsure => Some(place.only_the_same()),
            Tested::Yes | Tested::Unknown => None,
        });
    };
    if is_unfinished(search) {
        return Some(NOT_SWITCHED.to_owned());
    }
    match (tested, place) {
        (Tested::Yes, _) => Some(report_it("worked", is_open)),
        (Tested::Unknown, _) | (_, None) => Some(format!(
            "A search is going on. Where and how late it crashed is not known here: {}bisect_crash step=\"worked\" only if this test went there for that long, else test it there.",
            close_first(is_open)
        )),
        (Tested::Elsewhere, Some(place)) => {
            Some(format!("This round is not decided yet. {}", there(place)))
        }
        (Tested::TooShort, Some(place)) => Some(place.play_on(is_open, way)),
        (Tested::Unsure, Some(place)) => Some(format!(
            "A search is going on. {} If it was one: {}bisect_crash step=\"worked\". Else {}.",
            place.only_the_same(),
            close_first(is_open),
            place.test()
        )),
    }
}

fn crash_in(search: &Value, before: Option<&Place>, now: Option<&Place>, is_open: bool) -> String {
    if is_unfinished(search) {
        return NOT_SWITCHED.to_owned();
    }
    match (before, now) {
        (Some(before), Some(now)) if before.is_same_crash(now) => report_it("crashed", is_open),
        (None, _) => format!(
            "A search is going on. Where it crashed at first is not known here: {}bisect_crash step=\"crashed\" only if this is the crash you search.",
            close_first(is_open)
        ),
        (Some(before), now) => format!(
            "A search is going on, but this may be another crash. The one you search: {}. This one: {}. The same one, for example in a copy of that world: {}bisect_crash step=\"crashed\". Another one: this round stays open, tell the user what happened and test the round again. Ask the user if you do not know.",
            before.crash(),
            now.map_or_else(|| "nothing shows where".to_owned(), Place::crash),
            close_first(is_open)
        ),
    }
}

const NOT_SWITCHED: &str = "A search is going on, but not every mod was switched for this round, so this start does not count. Close the game, then bisect_crash step=\"start\" goes on.";

fn is_unfinished(search: &Value) -> bool {
    search["state"] == "unfinished"
}

fn close_first(is_open: bool) -> &'static str {
    if is_open {
        "ask the user to close the game, then "
    } else {
        ""
    }
}

fn report_it(step: &str, is_open: bool) -> String {
    format!(
        "A search is going on: {}bisect_crash step=\"{step}\".",
        close_first(is_open)
    )
}

fn search_of(call: &Call, instance: &Value) -> Option<Value> {
    let search = call
        .ask("bisect", json!({"id": instance["id"], "do": "status"}))
        .ok()
        .filter(|search| search["state"] == "searching" || is_unfinished(search))?;
    place::keep_search(instance, &search);
    Some(search)
}

fn ended(
    call: &Call,
    instance: &Value,
    way: &Way,
    reached: Option<&str>,
    why: Option<&str>,
) -> Result<Answer, Trouble> {
    let search = search_of(call, instance);
    let before = place::last(instance);
    let (now, mut data) = match diagnose(call, instance, Some(way), search.is_some()) {
        Err(trouble) if call.begin.elapsed() >= ANSWER_LIMIT => {
            return Ok(Answer {
                say: "The game has ended, but the time for this call was over before its logs were read.".to_owned(),
                data: json!({
                    "state": "ended",
                    "reached_menu": reached.is_some(),
                    "why": why.map(|why| short(why, 2 * LAST_LINE_LIMIT)),
                    "not_read": trouble.message,
                    "next": "Call launch_and_watch again with the same inputs and go_on=true: it says how the game ended.",
                }),
            });
        }
        found => found?,
    };
    let is_asked = call.text("world").or(call.text("server")).is_some();
    let found = now.is_some();
    data["lag"] = Value::Null;
    let crashed = found || why.is_some();
    data["state"] = json!(if crashed { "crashed" } else { "closed" });
    data["reached_menu"] = json!(reached.is_some());
    data["why"] = json!(why.map(|why| short(why, 2 * LAST_LINE_LIMIT)));
    let say = match (crashed, reached) {
        (true, Some("in_game")) => "The game crashed in the world or on the server.",
        (true, Some(_)) => "The game crashed after the main menu.",
        (true, None) => "The game crashed before the main menu.",
        (false, Some("in_game")) => {
            "The game was closed in the world or on the server, without a crash."
        }
        (false, Some(_)) if is_asked => {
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
        if let Some(search) = &search {
            data["next"] = json!(crash_in(search, before.as_ref(), now.as_ref(), false));
        }
    } else if reached.is_some() {
        data["next"] = json!(what_now(
            before.as_ref(),
            way.tested(before.as_ref()),
            search.as_ref(),
            false,
            way
        ));
    } else if let Some(search) = &search {
        data["next"] = json!(if is_unfinished(search) {
            NOT_SWITCHED.to_owned()
        } else {
            format!(
                "A search is going on, and this start shows nothing, so this round is not decided. Test it again: {}. The same again: tell the user, bisect_crash step=\"stop\" puts all mods back.",
                before
                    .as_ref()
                    .map_or_else(place::test_unknown, Place::test)
            )
        });
    }
    if search.is_some() {
        place::tried(instance, way);
    }
    Ok(Answer {
        say: say.to_owned(),
        data,
    })
}
