use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::{Answer, Call, bad, count, list, short, text};
use crate::{Look, Trouble};

const OPEN_LIMIT: Duration = Duration::from_secs(40);
const OPEN_CHECK: Duration = Duration::from_millis(500);
const ENTRIES: usize = 60;
const LINES: usize = 80;
const LINE_LIMIT: usize = 400;
const AROUND: usize = 3;
const ABOUT_LIMIT: usize = 160;

pub fn status(call: &Call) -> Result<Answer, Trouble> {
    let mut look = call.host.look();
    let mut hello = call.ask("hello", json!({}));
    let is_closed = matches!(&hello, Err(trouble) if trouble.code == "APP_CLOSED");
    if call.flag("open_app") && is_closed && !look.app_runs && look.app.is_some() {
        call.host
            .open_app()
            .map_err(|why| Trouble::new("APP_ERROR", why))?;
        let start = Instant::now();
        while start.elapsed() < OPEN_LIMIT && !(call.is_cancelled)() {
            sleep(OPEN_CHECK);
            hello = call.ask("hello", json!({}));
            match &hello {
                Err(trouble) if trouble.code == "APP_CLOSED" => {}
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
        "helper": helper,
        "ready": hello.is_ok(),
    });
    let say = match hello {
        Err(trouble) => {
            let say = advice(&look, &trouble);
            data["next"] = json!(say);
            "The AI helper cannot be used yet.".to_owned()
        }
        Ok(mut hello) => {
            let ids = list(&mut hello, "running");
            data["asks_user"] = hello["asks"].take();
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

fn advice(look: &Look, trouble: &Trouble) -> String {
    match trouble.code.as_str() {
        "APP_CLOSED" if look.app.is_none() || look.turned_off => {
            let turn_on = if look.turned_off {
                " The user can turn it on again with: modranth safe-start off"
            } else {
                ""
            };
            format!("{}{turn_on}", look.detail)
        }
        "APP_CLOSED" if look.app_runs => {
            "The Modrinth App is open, but Modranth does not answer in it. Ask the user to close the app completely and start it again.".to_owned()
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
    Ok(Answer {
        say: format!("{}.", count(all.len(), "instance")),
        data: json!({"instances": all.iter().map(instance).collect::<Vec<_>>()}),
    })
}

fn instance(of: &Value) -> Value {
    let only_if = |key: &str, wanted: bool| (of[key] == Value::Bool(wanted)).then_some(wanted);
    json!({
        "id": of["id"],
        "name": of["name"],
        "minecraft": of["minecraft"],
        "loader": format!("{} {}", text(of, "loader"), text(of, "loaderVersion")).trim(),
        "ready": only_if("ready", false),
        "running": only_if("running", true),
        "last_played": of["lastPlayed"],
        "modpack": of["modpack"],
    })
}

pub fn inspect_instance(call: &Call) -> Result<Answer, Trouble> {
    let found = call.instance()?;
    let mut answer = call.ask("instance", json!({"id": found["id"]}))?;
    let mods = list(&mut answer, "mods");
    let wanted = call.text("search").map(str::to_lowercase);
    let fits = |entry: &&Value| {
        wanted.as_ref().is_none_or(|wanted| {
            ["name", "file", "slug", "author"]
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
        "{} on Minecraft {} with {}, {off} of them off, {updates} with an update. Shown: {}.",
        text(&answer, "name"),
        text(&answer, "minecraft"),
        count(mods.len(), "entry").replace("entrys", "entries"),
        shown.len()
    );
    data["content"] = json!(shown);
    Ok(Answer { say, data })
}

fn content(of: &Value) -> Value {
    json!({
        "name": of["name"],
        "version": of["version"],
        "file": of["file"],
        "type": Some(text(of, "type")).filter(|kind| *kind != "mod"),
        "off": (of["enabled"] == false).then_some(true),
        "update": (!of["update"].is_null()).then_some(true),
        "from_pack": (of["fromPack"] == true).then_some(true),
    })
}

pub fn read_log(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let mut answer = call.ask("logs", json!({"id": instance["id"]}))?;
    let files = list(&mut answer, "files");
    let Some(wanted) = call.text("file") else {
        return Ok(Answer {
            say: format!(
                "{} of {}. Name one with file.",
                count(files.len(), "log"),
                text(&instance, "name")
            ),
            data: json!({"files": files.iter().take(ENTRIES).collect::<Vec<_>>()}),
        });
    };
    let Some(file) = files
        .iter()
        .find(|file| text(file, "name").eq_ignore_ascii_case(wanted))
    else {
        let names: Vec<&str> = files
            .iter()
            .take(20)
            .map(|file| text(file, "name"))
            .collect();
        return Err(Trouble::new(
            "NOT_FOUND",
            format!(
                "There is no log \"{wanted}\". There are: {}",
                names.join(", ")
            ),
        ));
    };
    let log = call.ask(
        "log",
        json!({"id": instance["id"], "kind": file["kind"], "name": file["name"]}),
    )?;
    let lines: Vec<&str> = text(&log, "text").lines().collect();
    let first = call.number("from").map(|line| line - 1);
    if first.is_some_and(|line| line >= lines.len()) {
        return Err(bad(format!(
            "The log has only {}.",
            count(lines.len(), "line")
        )));
    }
    let mut data = json!({
        "file": file["name"],
        "at": file["at"],
        "lines_in_file": lines.len(),
        "middle_is_missing": (log["cut"] == true).then_some(true),
    });
    let (shown, say) = match call.text("search") {
        None => {
            let start = first.unwrap_or(lines.len().saturating_sub(LINES));
            let end = lines.len().min(start + LINES);
            data["next_from"] = json!((end < lines.len()).then_some(end + 1));
            (
                (start..end).collect(),
                format!("Lines {} to {end}.", start + 1),
            )
        }
        Some(search) => {
            let (shown, hits, next) = around(&lines, search, first.unwrap_or(0));
            data["next_from"] = json!(next.map(|line| line + 1));
            (shown, format!("{} for \"{search}\".", count(hits, "hit")))
        }
    };
    data["lines"] = json!(numbered(&lines, &shown));
    Ok(Answer { say, data })
}

fn around(lines: &[&str], search: &str, first: usize) -> (Vec<usize>, usize, Option<usize>) {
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
        if shown.len() + end.saturating_sub(start) > LINES {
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
    if query.is_some() == project.is_some() {
        return Err(bad("Name either query or project.".to_owned()));
    }
    let instance = call.instance()?;
    let fitting = format!(
        "for Minecraft {} with {}",
        text(&instance, "minecraft"),
        text(&instance, "loader")
    );
    if let Some(project) = project {
        let mut answer = call.ask(
            "versions",
            json!({"id": instance["id"], "project": project}),
        )?;
        let versions = list(&mut answer, "versions");
        return Ok(Answer {
            say: format!(
                "{} {fitting}, newest first.",
                count(versions.len(), "version")
            ),
            data: json!({"versions": versions}),
        });
    }
    let limit = call.number("limit").unwrap_or(5);
    let mut answer = call.ask(
        "search",
        json!({"id": instance["id"], "query": query, "limit": limit}),
    )?;
    let mut projects = list(&mut answer, "projects");
    for project in &mut projects {
        project["about"] = json!(short(text(project, "about"), ABOUT_LIMIT));
    }
    Ok(Answer {
        say: format!("{} {fitting}.", count(projects.len(), "project")),
        data: json!({"projects": projects}),
    })
}
