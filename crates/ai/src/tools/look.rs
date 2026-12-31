use std::collections::BTreeMap;
use std::thread::sleep;
use std::time::Duration;

use serde_json::{Value, json};

use super::{Answer, Call, ENTRIES, bad, count, drop_empty, list, quoted, setup, short, text};
use crate::{Look, Trouble};

const OPEN_LIMIT: Duration = Duration::from_secs(40);
const OPEN_CHECK: Duration = Duration::from_millis(500);
const WORLDS: usize = 20;
const LINES: usize = 80;
const LINE_LIMIT: usize = 400;
const AROUND: usize = 3;
const ABOUT_LIMIT: usize = 160;
const PAGE_LIMIT: usize = 2000;

pub fn status(call: &Call) -> Result<Answer, Trouble> {
    let mut look = call.host.look();
    let mut hello = call.ask("hello", json!({}));
    let no_door =
        |trouble: &Trouble| ["APP_CLOSED", "DOOR_FAILED"].contains(&trouble.code.as_str());
    let is_closed = !look.app_runs && hello.as_ref().is_err_and(no_door);
    let needs_repair = call.host.needs_repair();
    let starts = call.flag("open_app") && is_closed && look.app.is_some() && !needs_repair;
    if starts {
        call.host.open_app().map_err(|why| {
            let why = without_path(
                &why,
                "The Modrinth App could not be started from here. Ask the user to open it.",
            );
            Trouble::new("APP_ERROR", why)
        })?;
        while call.begin.elapsed() < OPEN_LIMIT && !(call.is_cancelled)() {
            sleep(OPEN_CHECK);
            hello = call.ask("hello", json!({}));
            match &hello {
                Err(trouble) if no_door(trouble) => {}
                _ => break,
            }
            (call.progress)("The Modrinth App is starting");
        }
        look = call.host.look();
    }
    let helper = match &hello {
        Ok(_) => "on",
        Err(trouble) if trouble.code == "SWITCHED_OFF" => "off",
        Err(trouble) if trouble.code == "NOT_INSTALLED" => "missing",
        Err(_) => "on",
    };
    let mut data = json!({
        "app": if hello.is_ok() || look.app_runs { "open" } else if look.app.is_none() { "missing" } else { "closed" },
        "app_version": look.app,
        "modranth": look.modranth,
        "mcp_server": helper,
        "ready": hello.is_ok(),
    });
    let say = match hello {
        Err(trouble) => {
            let say = advice(&look, &trouble, needs_repair, starts);
            data["next"] = json!(say);
            "The tools cannot be used yet.".to_owned()
        }
        Ok(mut hello) => {
            let ids = list(&mut hello, "running");
            data["asks_user"] = hello["asks"].take();
            data["set_to_never"] = hello["never"].take();
            data["off_at_first_until_the_user_allows_it"] = hello["offFromStart"].take();
            if ids.is_empty() {
                "Everything is ready. No game is running.".to_owned()
            } else {
                let mut answer = call.ask("instances", json!({}))?;
                let running: Vec<Value> = list(&mut answer, "instances")
                    .into_iter()
                    .filter(|instance| ids.contains(&instance["id"]))
                    .map(|instance| json!({"id": instance["id"], "name": instance["name"]}))
                    .collect();
                data["running"] = json!(running);
                format!("Everything is ready. {} running.", count(ids.len(), "game"))
            }
        }
    };
    Ok(Answer { say, data })
}

fn without_path<'a>(text: &'a str, instead: &'a str) -> &'a str {
    if text.contains(['/', '\\']) {
        instead
    } else {
        text
    }
}

fn advice(look: &Look, trouble: &Trouble, needs_repair: bool, started: bool) -> String {
    let code = match trouble.code.as_str() {
        "DOOR_FAILED" if !look.app_runs => "APP_CLOSED",
        code => code,
    };
    match code {
        "DOOR_FAILED" => "The MCP server is on, but could not open its connection. Starting the app again does not help. Ask the user to switch it on again on the Modranth page of the app and to tell you what it says there.".to_owned(),
        "APP_CLOSED" if needs_repair => {
            "Modranth has to be repaired first, starting the app does not help. Ask the user to close the Modrinth App, open the program Modranth and click Repair.".to_owned()
        }
        "APP_CLOSED" if look.app.is_none() || look.turned_off => {
            let turn_on = if look.turned_off {
                " The user can turn it on again with: modranth safe-start off"
            } else {
                ""
            };
            let detail = without_path(
                &look.detail,
                "Modranth finds no Modrinth App that it can use. Ask the user to open the program Modranth, it says why.",
            );
            format!("{detail}{turn_on}")
        }
        "APP_CLOSED" if look.app_runs && started => {
            "The Modrinth App is still starting. Call status again, without open_app.".to_owned()
        }
        "APP_CLOSED" if started => {
            "The start of the Modrinth App was tried, but it did not open. Do not try it again. Ask the user to open it from the menu of the system and to tell you what he sees.".to_owned()
        }
        "APP_CLOSED" if look.app_runs => {
            "The Modrinth App is open, but Modranth does not answer in it. Ask the user to close the app completely and start it again from the menu of the system. If he did that already: the program Modranth says what is wrong and can repair it.".to_owned()
        }
        "APP_CLOSED" => {
            "The Modrinth App is closed. Call status with open_app=true to start it.".to_owned()
        }
        _ => trouble.message.clone(),
    }
}

pub fn list_instances(call: &Call) -> Result<Answer, Trouble> {
    let mut answer = call.ask("instances", json!({}))?;
    let mut all = list(&mut answer, "instances");
    all.sort_by(|a, b| text(b, "lastPlayed").cmp(text(a, "lastPlayed")));
    let more = all.len().saturating_sub(ENTRIES);
    let cut = if more > 0 {
        format!(
            " Only the {ENTRIES} played last are shown, {more} are left out: name one of them, or a part of its name, in instance."
        )
    } else {
        String::new()
    };
    Ok(Answer {
        say: format!("{}.{cut}", count(all.len(), "instance")),
        data: json!({
            "more": (more > 0).then_some(more),
            "instances": all.iter().take(ENTRIES).map(instance).collect::<Vec<_>>(),
        }),
    })
}

fn instance(of: &Value) -> Value {
    let only_if = |key: &str, wanted: bool| (of[key] == Value::Bool(wanted)).then_some(wanted);
    json!({
        "id": of["id"],
        "name": of["name"],
        "minecraft": of["minecraft"],
        "loader": loader(of),
        "ready": only_if("ready", false),
        "installing": only_if("installing", true),
        "running": only_if("running", true),
        "last_played": of["lastPlayed"],
        "modpack": of["modpack"],
    })
}

pub fn inspect_instance(call: &Call) -> Result<Answer, Trouble> {
    let found = call.instance()?;
    if call.flag("check") {
        return Ok(leave_out(
            check(call, &found)?,
            call,
            &["compare_with", "search"],
        ));
    }
    let mut answer = call.ask("instance", json!({"id": found["id"]}))?;
    if let Some(other) = call.text("compare_with") {
        return Ok(leave_out(compare(call, answer, other)?, call, &["search"]));
    }
    let mods = list(&mut answer, "mods");
    let wanted = call.text("search").map(str::to_lowercase);
    let fits = |entry: &&Value| {
        wanted.as_ref().is_none_or(|wanted| {
            let kind = wanted.replace(' ', "");
            let kind = kind.trim_end_matches('s');
            wanted == "off" && entry["enabled"] == false
                || kind.len() > 2 && text(entry, "type").starts_with(kind)
                || ["name", "file", "slug", "author", "type", "side"]
                    .iter()
                    .any(|key| text(entry, key).to_lowercase().contains(wanted))
        })
    };
    let from = call.number("from").unwrap_or(0);
    let fitting: Vec<&Value> = mods.iter().filter(fits).collect();
    let shown: Vec<Value> = fitting
        .iter()
        .skip(from)
        .take(ENTRIES)
        .map(|entry| content(entry))
        .collect();
    let next = from + shown.len();
    let mut data = instance(&answer);
    data["memory_mb"] = answer["memory"].take();
    data["java"] = answer["java"].take();
    data["java_path"] = answer["javaPath"].take();
    data["java_args"] = answer["javaArgs"].take();
    data["environment"] = setup::lines_of(&answer["environment"]);
    for (input, field) in setup::HOOKS {
        data[input] = answer[field].take();
    }
    data["computer_memory_mb"] = answer["memoryOfComputer"].take();
    if answer["pack"].is_object() {
        let mut pack = answer["pack"].take();
        let update = pack["updateId"].take();
        if let Some(update) = update.as_str().filter(|_| answer["packUpdates"] == true) {
            data["next"] = json!(format!(
                "What is new in the modpack: search_modrinth version={update}. Update it: manage_instance do=update_modpack version={update}."
            ));
        }
        data["modpack"] = pack;
    }
    let mut cut = String::new();
    if from == 0 && wanted.is_none() {
        match call.ask("worlds", json!({"id": found["id"]})) {
            Ok(mut played) => {
                let [worlds, servers] = ["worlds", "servers"].map(|key| {
                    let mut all = list(&mut played, key);
                    if all.len() > WORLDS {
                        cut.push_str(&format!(
                            " Only the first {WORLDS} of {} {key} are shown, the user knows the names of the others.",
                            all.len()
                        ));
                        all.truncate(WORLDS);
                    }
                    all
                });
                data["worlds"] = json!(worlds);
                data["servers"] = json!(
                    servers
                        .iter()
                        .map(|server| &server["name"])
                        .collect::<Vec<_>>()
                );
            }
            Err(trouble) => {
                data["worlds_unknown"] = json!(without_path(
                    &trouble.message,
                    "The app could not read the worlds and servers."
                ));
            }
        }
    }
    data["entries"] = json!(mods.len());
    data["found"] = json!(wanted.map(|_| fitting.len()));
    data["next_from"] = json!((next < fitting.len()).then_some(next));
    let off = mods
        .iter()
        .filter(|entry| entry["enabled"] == false)
        .count();
    let updates = mods
        .iter()
        .filter(|entry| !entry["update"].is_null())
        .count();
    let say = format!(
        "{} on Minecraft {} with {}, {off} of them off, {updates} with an update. Shown: {}.{cut}",
        quoted(text(&answer, "name")),
        text(&answer, "minecraft"),
        count(mods.len(), "entry").replace("entrys", "entries"),
        shown.len()
    );
    data["content"] = json!(shown);
    Ok(Answer { say, data })
}

fn leave_out(mut answer: Answer, call: &Call, names: &[&str]) -> Answer {
    let names: Vec<&str> = names
        .iter()
        .filter(|name| call.text(name).is_some())
        .copied()
        .collect();
    if !names.is_empty() {
        answer.say.push_str(&format!(
            " Left out: {}. Ask for each in a call of its own.",
            names.join(" and ")
        ));
    }
    answer
}

fn check(call: &Call, instance: &Value) -> Result<Answer, Trouble> {
    let mut data = call.ask("check", json!({"id": instance["id"]}))?;
    let [missing, conflicts, wrong, leftover] = ["missing", "conflicts", "wrong", "leftover"]
        .map(|key| data[key].as_array().map_or(0, Vec::len));
    let mut cut = String::new();
    for (key, all) in [
        ("missing", missing),
        ("conflicts", conflicts),
        ("wrong", wrong),
        ("leftover", leftover),
    ] {
        if let Some(shown) = data[key].as_array_mut()
            && all > ENTRIES
        {
            shown.truncate(ENTRIES);
            cut.push_str(&format!(
                " Of {key} only the first {ENTRIES} are shown: deal with them, then check again."
            ));
        }
    }
    let is_good = missing + conflicts + wrong == 0;
    data["next"] = json!(if is_good {
        None
    } else {
        Some(
            "Only if the user wants it repaired, with manage_mods: add what is missing by its project, or turn it on if off names its file. Of two that clash, update one or turn one off. wrong is only what Modrinth lists: leave it unless a crash names it.",
        )
    });
    let unused = if data["leftover"].is_null() {
        "whether a library is unused cannot be told, because Modrinth does not know every mod here"
            .to_owned()
    } else {
        format!("{leftover} not needed by any mod")
    };
    let unchecked = match data["unknown"].as_u64().unwrap_or(0) {
        0 => String::new(),
        unknown => format!(
            " Not checked: {}, because Modrinth does not know {}. Something can still be missing or clash there.",
            count(unknown as usize, "mod"),
            if unknown == 1 { "it" } else { "them" }
        ),
    };
    Ok(Answer {
        say: format!(
            "{missing} missing, {}, {wrong} for another Minecraft, loader or version, {unused}.{cut}{unchecked}",
            count(conflicts, "conflict")
        ),
        data,
    })
}

fn compare(call: &Call, mut here: Value, other: &str) -> Result<Answer, Trouble> {
    let there = call.named(other)?;
    let mut there = call.ask("instance", json!({"id": there["id"]}))?;
    let mut entries: BTreeMap<String, [Vec<Value>; 2]> = BTreeMap::new();
    for (side, of) in [&mut here, &mut there].into_iter().enumerate() {
        for entry in list(of, "mods") {
            let key = ["project", "file"]
                .iter()
                .find_map(|key| entry[key].as_str())
                .unwrap_or_default()
                .trim_end_matches(".disabled")
                .to_owned();
            entries.entry(key).or_default()[side].push(entry);
        }
    }
    let mut only_here = Vec::new();
    let mut only_there = Vec::new();
    let mut other_version = Vec::new();
    let mut other_state = Vec::new();
    let mut several = Vec::new();
    for [here, there] in entries.values() {
        match (&here[..], &there[..]) {
            ([entry, ..], []) => only_here.push(entry["name"].clone()),
            ([], [entry, ..]) => only_there.push(entry["name"].clone()),
            ([one], [two]) => {
                let name = &one["name"];
                if one["version"] != two["version"] {
                    other_version.push(
                        json!({"name": name, "here": one["version"], "there": two["version"]}),
                    );
                }
                if one["enabled"] != two["enabled"] {
                    let off = if one["enabled"] == false {
                        "here"
                    } else {
                        "there"
                    };
                    other_state.push(json!({"name": name, "off": off}));
                }
            }
            ([], []) => {}
            ([one, ..], _) => {
                let [here, there] = [here, there].map(|all| {
                    let mut files: Vec<&str> =
                        all.iter().map(|entry| text(entry, "file")).collect();
                    files.sort_unstable();
                    files
                });
                if here != there {
                    several.push(json!({"name": one["name"], "here": here, "there": there}));
                }
            }
        }
    }
    let mut say = format!(
        "Only in {}: {}. Only in {}: {}. Other version: {}. Off in one of them: {}. There several times and not the same: {}.",
        quoted(text(&here, "name")),
        only_here.len(),
        quoted(text(&there, "name")),
        only_there.len(),
        other_version.len(),
        other_state.len(),
        several.len()
    );
    let all = [
        &mut only_here,
        &mut only_there,
        &mut other_version,
        &mut other_state,
        &mut several,
    ];
    if all.iter().any(|part| part.len() > ENTRIES) {
        say.push_str(&format!(" Of each only the first {ENTRIES} are shown. inspect_instance of both shows all, page by page."));
    }
    all.into_iter().for_each(|part| part.truncate(ENTRIES));
    let about = |of: &Value| {
        json!({
            "name": of["name"],
            "minecraft": of["minecraft"],
            "loader": loader(of),
            "memory_mb": of["memory"],
        })
    };
    Ok(Answer {
        say,
        data: json!({
            "here": about(&here),
            "there": about(&there),
            "only_here": only_here,
            "only_there": only_there,
            "other_version": other_version,
            "off_in_one": other_state,
            "several_files": several,
        }),
    })
}

fn loader(of: &Value) -> String {
    let both = format!("{} {}", text(of, "loader"), text(of, "loaderVersion"));
    both.trim().to_owned()
}

fn content(of: &Value) -> Value {
    json!({
        "name": of["name"],
        "version": of["version"],
        "file": of["file"],
        "type": Some(text(of, "type")).filter(|kind| *kind != "mod"),
        "off": (of["enabled"] == false).then_some(true),
        "update": (!of["update"].is_null()).then_some(true),
        "frozen": (of["frozen"] == true).then_some(true),
        "side": Some(text(of, "side")).filter(|side| *side != "both"),
        "from_pack": (of["fromPack"] == true).then_some(true),
        "shared_with": of["shared_with"],
        "note": of["note"],
        "unpacked_folder": (of["folder"] == true).then_some(true),
        "off_in_world": of["offInWorld"],
        "only_files_looked_at": of["onlyFiles"],
    })
}

pub fn read_log(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let mut answer = call.ask("logs", json!({"id": instance["id"]}))?;
    let files = list(&mut answer, "files");
    let Some(wanted) = call.text("file") else {
        let next = if files.is_empty() {
            "Ask the user what he saw before the game stopped."
        } else if call.text("search").is_some() {
            "Nothing was searched: name one with file, together with search."
        } else {
            "Name one with file."
        };
        let shown = if files.len() > ENTRIES {
            format!(" The newest {ENTRIES} are shown, an older one opens by its name.")
        } else {
            String::new()
        };
        return Ok(Answer {
            say: format!(
                "{} of {}.{shown} {next}",
                count(files.len(), "log"),
                quoted(text(&instance, "name"))
            ),
            data: json!({"files": files.iter().take(ENTRIES).collect::<Vec<_>>()}),
        });
    };
    let exact = files.iter().find(|file| text(file, "name") == wanted);
    let Some(file) = exact.or_else(|| {
        let mut alike = files
            .iter()
            .filter(|file| text(file, "name").eq_ignore_ascii_case(wanted));
        alike.next().filter(|_| alike.next().is_none())
    }) else {
        let names: Vec<String> = files
            .iter()
            .take(20)
            .map(|file| quoted(text(file, "name")))
            .collect();
        let more = files.len() - names.len();
        return Err(Trouble::new(
            "NOT_FOUND",
            format!(
                "There is no log \"{wanted}\". There are: {}{}",
                names.join(", "),
                if more > 0 {
                    format!(" and {more} older ones")
                } else {
                    String::new()
                }
            ),
        ));
    };
    let log = call.ask(
        "log",
        json!({
            "id": instance["id"],
            "kind": file["kind"],
            "name": file["name"],
            "search": call.text("search"),
            "from": call.number("from"),
        }),
    )?;
    if let Some(lines) = log["lines"].as_array() {
        return Ok(part_of(call, file, &log, lines));
    }
    let mut answer = excerpt(call, text(&log, "text"), LINES, true)?;
    answer.data["file"] = file["name"].clone();
    answer.data["at"] = file["at"].clone();
    answer.data["middle_is_missing"] = json!((log["cut"] == true).then_some(true));
    Ok(answer)
}

fn part_of(call: &Call, file: &Value, log: &Value, all: &[Value]) -> Answer {
    let number = |line: Option<&Value>| line.map_or(0, |line| line["line"].as_u64().unwrap_or(0));
    let lines = &all[..all.len().min(LINES)];
    let next = all
        .get(LINES)
        .map_or_else(|| log["next"].clone(), |line| line["line"].clone());
    let say = match call.text("search") {
        Some(search) => {
            let hits = log["hits"].as_u64().unwrap_or(0) as usize;
            format!("{} for \"{search}\".", count(hits, "hit"))
        }
        None => format!(
            "Lines {} to {}.",
            number(lines.first()),
            number(lines.last())
        ),
    };
    let is_cut = log["cut"] == true;
    Answer {
        say,
        data: json!({
            "file": file["name"],
            "at": file["at"],
            "lines_in_file": (!is_cut).then(|| log["linesInFile"].clone()),
            "searched_only_to_line": is_cut.then(|| log["linesInFile"].clone()),
            "next_from": next,
            "next": log["lookIn"].as_str().map(|other| format!("{other} is from the same run and holds more: read_log file={other}, same search.")),
            "lines": lines
                .iter()
                .map(|line| format!("{}: {}", number(Some(line)), short(text(line, "text"), LINE_LIMIT)))
                .collect::<Vec<_>>(),
        }),
    }
}

pub fn excerpt(call: &Call, of: &str, most: usize, from_end: bool) -> Result<Answer, Trouble> {
    let lines: Vec<&str> = of.lines().collect();
    let first = call.number("from").map(|line| line - 1);
    if first.is_some_and(|line| line >= lines.len()) {
        return Err(bad(format!(
            "The file has only {}.",
            count(lines.len(), "line")
        )));
    }
    let (shown, next, say) = match call.text("search") {
        None => {
            let last_page = if from_end {
                lines.len().saturating_sub(most)
            } else {
                0
            };
            let start = first.unwrap_or(last_page);
            let end = lines.len().min(start + most);
            let next = (end < lines.len()).then_some(end);
            let say = if lines.is_empty() {
                "The file is empty.".to_owned()
            } else {
                format!("Lines {} to {end}.", start + 1)
            };
            ((start..end).collect(), next, say)
        }
        Some(search) => {
            let (shown, hits, next) = around(&lines, search, first.unwrap_or(0), most);
            (
                shown,
                next,
                format!("{} for \"{search}\".", count(hits, "hit")),
            )
        }
    };
    Ok(Answer {
        say,
        data: json!({
            "lines_in_file": lines.len(),
            "next_from": next.map(|line| line + 1),
            "lines": numbered(&lines, &shown),
        }),
    })
}

fn around(
    lines: &[&str],
    search: &str,
    first: usize,
    most: usize,
) -> (Vec<usize>, usize, Option<usize>) {
    let search = search.to_lowercase();
    let hits: Vec<usize> = (first..lines.len())
        .filter(|&line| lines[line].to_lowercase().contains(&search))
        .collect();
    let mut shown: Vec<usize> = Vec::new();
    for &hit in &hits {
        let start = shown
            .last()
            .map_or(0, |last| last + 1)
            .max(hit.saturating_sub(AROUND))
            .max(first);
        let end = lines.len().min(hit + AROUND + 1);
        if shown.len() + end.saturating_sub(start) > most {
            return (shown, hits.len(), Some(hit));
        }
        shown.extend(start..end);
    }
    (shown, hits.len(), None)
}

pub fn numbered(lines: &[&str], shown: &[usize]) -> Vec<String> {
    shown
        .iter()
        .map(|&line| format!("{}: {}", line + 1, short(lines[line], LINE_LIMIT)))
        .collect()
}

pub fn search_modrinth(call: &Call) -> Result<Answer, Trouble> {
    let (query, project) = (call.text("query"), call.text("project"));
    if let Some(version) = call.text("version") {
        let data = call.ask("versions", json!({"version": version}))?;
        let what = if text(&data, "changelog").is_empty() {
            "There are no notes for"
        } else {
            "The changelog of"
        };
        return Ok(Answer {
            say: format!("{what} {}.", quoted(text(&data, "number"))),
            data,
        });
    }
    let is_popular = ["type", "instance"]
        .iter()
        .any(|key| call.text(key).is_some());
    if query.is_some() && project.is_some() || query.or(project).is_none() && !is_popular {
        return Err(bad(
            "Name one of query, project and version. For the most downloaded name type or instance."
                .to_owned(),
        ));
    }
    let mut instance = match call.text("instance") {
        Some(_) => call.instance()?,
        None => json!({}),
    };
    for key in ["minecraft", "loader"] {
        if let Some(wanted) = call.text(key) {
            instance[key] = json!(wanted);
        }
    }
    let limit = call.number("limit").unwrap_or(5);
    if let Some(project) = project {
        return page(call, project, &instance, limit);
    }
    let kind = call.text("type").unwrap_or("mod");
    let fitting = fitting(&instance, kind);
    let mut with = json!({
        "id": instance["id"],
        "query": query,
        "type": kind,
        "limit": limit,
        "minecraft": call.text("minecraft"),
        "loader": call.text("loader"),
    });
    drop_empty(&mut with);
    let mut answer = call.ask("search", with)?;
    let hidden = list(&mut answer, "hidden_by_the_user");
    let mut projects = list(&mut answer, "projects");
    for project in &mut projects {
        project["about"] = json!(short(text(project, "about"), ABOUT_LIMIT));
    }
    let others = projects
        .iter()
        .filter(|project| project["fits"] == false)
        .count();
    let mut say = format!("{}{fitting}.", count(projects.len() - others, "project"));
    if others > 0 {
        say.push_str(&format!(
            " Also shown, but without a version for it (fits: false): {others}."
        ));
    }
    if !hidden.is_empty() {
        let hidden: Vec<&str> = hidden.iter().filter_map(Value::as_str).collect();
        say.push_str(&format!(
            " Left out, because the user hides it in Discover: {}.",
            hidden.join(", ")
        ));
    }
    let next = if projects.is_empty() && query.is_some() {
        Some(if call.text("instance").is_some() {
            "No match: check the name. Not every mod is on Modrinth."
        } else {
            "No match: check the name. Not every mod is on Modrinth. If the user meant one of the instances, name it in instance."
        })
    } else if kind == "modpack" && projects.len() > others {
        Some(
            "Install one with manage_instance do=install_modpack. It takes the newest version; for a certain Minecraft version give it the version id, from search_modrinth with project and minecraft.",
        )
    } else {
        None
    };
    Ok(Answer {
        say,
        data: json!({"projects": projects, "next": next}),
    })
}

fn fitting(instance: &Value, kind: &str) -> String {
    let has_loader = ["mod", "modpack"].contains(&kind);
    [(" for Minecraft ", "minecraft"), (" with ", "loader")]
        .iter()
        .filter(|(_, key)| instance[key].is_string() && (*key == "minecraft" || has_loader))
        .map(|(word, key)| format!("{word}{}", text(instance, key)))
        .collect()
}

fn page(call: &Call, project: &str, instance: &Value, limit: usize) -> Result<Answer, Trouble> {
    let mut data = call.ask("project", json!({"project": project}))?;
    data["text"] = json!(short(text(&data, "text"), PAGE_LIMIT));
    let name = quoted(text(&data, "name"));
    let kind = text(&data, "type").to_owned();
    let fitting = fitting(instance, &kind);
    if !["minecraft", "loader"]
        .iter()
        .any(|key| instance[key].is_string())
    {
        return Ok(Answer {
            say: format!("The page of {name}."),
            data,
        });
    }
    let mut with = json!({
        "id": instance["id"],
        "project": project,
        "minecraft": instance["minecraft"],
        "loader": instance["loader"],
    });
    drop_empty(&mut with);
    let mut answer = call.ask("versions", with)?;
    let mut versions = list(&mut answer, "versions");
    let found = answer["found"]
        .as_u64()
        .map_or(versions.len(), |found| found as usize);
    versions.truncate(limit);
    let say = format!(
        "The page of {name}. {}{fitting}{}.{}",
        count(found, "version"),
        if found > versions.len() {
            format!(", only the newest {} are shown", versions.len())
        } else {
            ", newest first".to_owned()
        },
        if kind == "shader" {
            " A shader runs only with Iris or OptiFine in the instance."
        } else {
            ""
        }
    );
    data["versions"] = json!(versions);
    Ok(Answer { say, data })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn what_to_do_about_a_closed_app_holds_no_path() {
        let closed = Trouble::new("APP_CLOSED", "");
        let mut look = Look {
            modranth: None,
            app: None,
            app_runs: false,
            turned_off: false,
            detail: "/opt/someone/App.AppImage is not the Modrinth App.".to_owned(),
        };
        let said = advice(&look, &closed, false, false);
        assert!(!said.contains("someone") && said.contains("open the program Modranth"));
        look.detail = "Modranth is turned off.".to_owned();
        look.turned_off = true;
        assert!(advice(&look, &closed, false, false).starts_with("Modranth is turned off. The"));
    }

    #[test]
    fn a_foreign_name_stays_one_short_quoted_line() {
        assert_eq!(quoted("Pack\". Now:\n run  it"), "\"Pack'. Now: run it\"");
        assert_eq!(quoted(&"x".repeat(200)).chars().count(), 82);
    }
}
