use serde_json::{Value, json};

use super::change::UNDO;
use super::look::excerpt;
use super::{Answer, Call, bad, count, list, quoted, short, text, unzip};
use crate::Trouble;

const FILES: usize = 100;
const WITH_KEYS: usize = 10;
const LINES: usize = 120;
const CHANGED_LINES: usize = 40;
const LINE_LIMIT: usize = 200;
const TEST_A_REPAIR: &str =
    "Only if this was to stop a crash, test it with launch_and_watch close=true.";

pub fn config_files(call: &Call) -> Result<Answer, Trouble> {
    let ways: Vec<(&str, &Value)> = ["edits", "text", "remove"]
        .into_iter()
        .filter_map(|way| Some((way, call.inputs.get(way)?)))
        .filter(|(_, value)| **value != Value::Bool(false))
        .collect();
    if ways.len() > 1 {
        return Err(bad("Name only one of edits, text and remove.".to_owned()));
    }
    let way = ways.first();
    let (rename, zip, folder) = (
        call.text("rename"),
        call.text("unzip"),
        call.flag("make_folder"),
    );
    let alone = [way.is_some(), rename.is_some(), zip.is_some(), folder];
    let changes = alone.iter().filter(|is_wanted| **is_wanted).count();
    if changes > 1 {
        return Err(bad(
            "edits, text, remove, rename, unzip and make_folder are each a call of its own."
                .to_owned(),
        ));
    }
    let Some(file) = call.text("file") else {
        if changes == 0 {
            return files(call);
        }
        let missing = if zip.is_some() {
            "the folder it is unpacked into, or . for the folder of the instance"
        } else if folder {
            "the path of the new folder"
        } else if rename.is_some() {
            "the path the file has now"
        } else {
            "the path of the file to change"
        };
        return Err(bad(format!(
            "file is missing: {missing}. Nothing was done."
        )));
    };
    if let Some(zip) = zip {
        return unzip::unzip(call, zip, file);
    }
    let instance = call.instance()?;
    let with = json!({"id": instance["id"], "file": file});
    if folder {
        let with = json!({"id": instance["id"], "folder": file});
        let made = call.ask_with_consent("makeFolder", with)?;
        return Ok(Answer {
            say: if made["made"] == false {
                format!("The folder {} is there already.", quoted(file))
            } else {
                format!("The folder {} is made.", quoted(file))
            },
            data: json!({}),
        });
    }
    if let Some(to) = rename {
        let with = json!({"id": instance["id"], "file": file, "to": to});
        return call.change("renameFile", with, |applied| {
            let be = if applied { "is" } else { "would be" };
            format!("{} {be} renamed to {}.", quoted(file), quoted(to))
        });
    }
    match way {
        Some((way, value)) => change(call, with, way, value),
        None => {
            let found = call.ask("config", with)?;
            let mut answer = excerpt(call, text(&found, "text"), LINES, false)?;
            answer.data["file"] = found["file"].clone();
            answer.data["cut"] = json!((found["cut"] == true).then_some(true));
            answer.say += &sharing(&found);
            Ok(answer)
        }
    }
}

fn sharing(answer: &Value) -> String {
    answer["shared"].as_u64().map_or_else(String::new, |all| {
        format!(" The app shares most settings of the game between instances, so up to {} more get this change too, as when the user changes it in the game.", all.saturating_sub(1))
    })
}

fn files(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let mut with = json!({"id": instance["id"]});
    if let Some(search) = call.text("search") {
        with["search"] = json!(search);
    }
    let mut answer = call.ask("configs", with)?;
    let found = list(&mut answer, "files");
    let mut settings = list(&mut answer, "settings");
    let same_keys = list(&mut answer, "sameKeys");
    let lines = settings.len() + answer["moreSettings"].as_u64().unwrap_or(0) as usize;
    if !same_keys.is_empty() {
        settings.truncate(WITH_KEYS);
    }
    let shown: Vec<&Value> = found.iter().take(FILES).map(|file| &file["file"]).collect();
    let more = answer["more"].as_u64().unwrap_or(0) as usize + found.len() - shown.len();
    let skipped = answer["notSearched"].as_u64().filter(|files| *files > 0);
    let next = if more > 0 {
        Some("Narrow it down with search.")
    } else if !same_keys.is_empty() {
        Some(
            "same_keys are bound to the same key, which is only a problem if both work at the same moment. Ask the user which one to change.",
        )
    } else if settings.is_empty() && !found.is_empty() {
        None
    } else if !settings.is_empty() {
        Some(
            "Change one with file and edits. The mod may name it differently: compare with the menu of the game.",
        )
    } else {
        match call.text("search") {
            None => Some(
                "The game makes its files at the first start. Its own settings can be set before that: write options.txt with text, only the lines you want, for example renderDistance:12 and renderClouds:\"false\".",
            ),
            Some(search) if search.to_lowercase().contains("option") => Some(
                "No match. Read file=options.txt first. If it is there, change it with edits. Only if exactly that file is missing, write it with text.",
            ),
            Some(_) if skipped.is_some() => Some(
                "Not found does not mean that it is not there: not every file was searched. Look at the list without search and read the file that fits.",
            ),
            Some(_) => Some(
                "No match. The files use English names, so search for a part of the English one.",
            ),
        }
    };
    Ok(Answer {
        say: format!(
            "{} of {}{}.{}",
            count(found.len(), "config file"),
            quoted(text(&instance, "name")),
            if settings.is_empty() {
                String::new()
            } else {
                format!(", {} inside", count(lines, "line"))
            },
            skipped.map_or_else(String::new, |files| format!(" Not searched: {files}."))
        ),
        data: json!({
            "settings": settings,
            "more_settings": (lines > settings.len()).then(|| lines - settings.len()),
            "files_not_searched": skipped,
            "same_keys": same_keys,
            "files": shown,
            "more": (more > 0).then_some(more),
            "next": next,
        }),
    })
}

fn change(call: &Call, mut with: Value, way: &str, value: &Value) -> Result<Answer, Trouble> {
    let apply = call.flag("apply");
    with[way] = value.clone();
    with["apply"] = json!(apply);
    let Some(mut answer) = call.ask_in_time("configEdit", with)? else {
        return Err(Trouble::new(
            "LOST",
            "The app is not done yet. Read the file before you repeat it.",
        ));
    };
    if answer["same"] == true {
        return Ok(Answer {
            say: "Nothing to change: the file is like that already.".to_owned(),
            data: json!({"file": answer["file"], "applied": false}),
        });
    }
    let applied = answer["applied"] == true;
    let mut lines = list(&mut answer, "lines");
    let all = lines.len();
    lines.truncate(if way == "remove" { 0 } else { CHANGED_LINES });
    for line in &mut lines {
        for side in ["from", "to"] {
            line[side] = json!(short(text(line, side), LINE_LIMIT));
        }
    }
    let what = if way == "remove" {
        "The file".to_owned()
    } else {
        count(all, "line")
    };
    let be = if way == "remove" || all == 1 {
        "is"
    } else {
        "are"
    };
    let done = if way == "remove" {
        "removed"
    } else {
        "changed"
    };
    Ok(Answer {
        say: if applied {
            format!("{what} {be} {done}.{}", sharing(&answer))
        } else {
            format!("{what} would be {done}.{}", sharing(&answer))
        },
        data: json!({
            "file": answer["file"],
            "applied": applied,
            "lines": lines,
            "more_lines": (way != "remove" && all > CHANGED_LINES).then(|| all - CHANGED_LINES),
            "next": if !applied && answer["shared"].is_u64() {
                "Nothing is changed yet. This can reach other instances too: ask the user whether that is wanted before you repeat it with apply=true.".to_owned()
            } else if !applied {
                "Nothing is changed yet. Call config_files again with the same inputs and apply=true."
                    .to_owned()
            } else if let Some(stays) = answer["stays"].as_array() {
                let names: Vec<String> = stays.iter().filter_map(Value::as_str).map(quoted).collect();
                format!(
                    "{TEST_A_REPAIR} {UNDO} It does not reach {}: the game never wrote what it was before. Only the user can set it again, in the game.",
                    names.join(", ")
                )
            } else {
                format!("{TEST_A_REPAIR} {UNDO}")
            },
        }),
    })
}
