use serde_json::json;

use super::setup::refuse_unused;
use super::{Answer, Call, ENTRIES, bad, count, list, quoted, text};
use crate::Trouble;

const SHOWS_FIRST: [&str; 2] = ["restore", "delete"];

pub fn manage_world(call: &Call) -> Result<Answer, Trouble> {
    let what = call.text("do").unwrap_or_default();
    let used: &[&str] = match what {
        "backup" => &["instance", "world"],
        "restore" => &["instance", "backup"],
        "rename" => &["instance", "world", "name"],
        "delete" => &["instance", "world"],
        _ => &["instance"],
    };
    refuse_unused(call, what, used, SHOWS_FIRST.contains(&what))?;
    let needed = |name: &str| {
        call.text(name)
            .ok_or_else(|| bad(format!("do={what} needs \"{name}\", do=list shows it.")))
    };
    match what {
        "backup" => backup(call, needed("world")?),
        "restore" => restore(call, needed("backup")?),
        "rename" => rename(
            call,
            needed("world")?,
            call.text("name")
                .ok_or_else(|| bad("do=rename needs \"name\".".to_owned()))?,
        ),
        "delete" => delete(call, needed("world")?),
        _ => all(call),
    }
}

fn all(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let mut found = call.ask("worlds", json!({"id": instance["id"]}))?;
    let worlds = list(&mut found, "worlds");
    let backups = list(&mut found, "backups");
    let more = backups.len().saturating_sub(ENTRIES);
    Ok(Answer {
        say: format!(
            "{} and {} in {}.",
            count(worlds.len(), "world"),
            count(backups.len(), "backup"),
            quoted(text(&instance, "name"))
        ),
        data: json!({
            "worlds": worlds,
            "backups": backups.iter().take(ENTRIES).collect::<Vec<_>>(),
            "older_backups": (more > 0).then_some(more),
        }),
    })
}

fn not_done_yet() -> Answer {
    Answer {
        say: "The app is not done yet.".to_owned(),
        data: json!({
            "state": "working",
            "next": "Call manage_world with the same inputs again, it goes on where it is.",
        }),
    }
}

fn backup(call: &Call, world: &str) -> Result<Answer, Trouble> {
    let with = json!({"id": call.instance()?["id"], "world": world});
    let Some(mut made) = call.ask_in_time("backupWorld", with)? else {
        return Ok(not_done_yet());
    };
    if made["lacks"].is_array() {
        return Ok(Answer {
            say: format!(
                "The app made a backup of {}, but it is not complete: links to other places are left out.",
                quoted(world)
            ),
            data: json!({
                "state": "incomplete",
                "bytes": made["size"],
                "left_out": list(&mut made, "lacks"),
                "next": "This world is not safe yet. Tell the user to copy its folder, with what the links lead to, before anything changes it.",
            }),
        });
    }
    Ok(Answer {
        say: format!(
            "The app made a backup of {}. It is in the folder backups of the instance.",
            quoted(world)
        ),
        data: json!({
            "bytes": made["size"],
            "next": "The way back is manage_world do=restore.",
        }),
    })
}

fn restore(call: &Call, backup: &str) -> Result<Answer, Trouble> {
    let with = json!({"id": call.instance()?["id"], "backup": backup, "apply": call.flag("apply")});
    let Some(made) = call.ask_in_time("restoreWorld", with)? else {
        return Ok(not_done_yet());
    };
    let applied = made["applied"] == true;
    Ok(Answer {
        say: if applied {
            format!(
                "The backup is back as a new world in the folder {}. The other worlds are as they were.",
                quoted(text(&made, "world"))
            )
        } else {
            format!(
                "The backup {} would come back as a new world beside the others. Nothing is replaced.",
                quoted(backup)
            )
        },
        data: json!({
            "applied": applied,
            "world": made["world"],
            "name": made["name"],
            "notes": made["notes"],
            "next": if applied {
                "Tell the user which of the worlds is the restored one. Delete the other one only if he asks for it."
            } else {
                "Nothing is changed yet. The same call with apply=true does it."
            },
        }),
    })
}

fn rename(call: &Call, world: &str, name: &str) -> Result<Answer, Trouble> {
    let with = json!({"id": call.instance()?["id"], "world": world, "name": name});
    let made = call
        .ask_in_time("renameWorld", with)?
        .ok_or_else(super::too_slow)?;
    Ok(Answer {
        say: format!(
            "The world is called {} now. Its folder is still {}.",
            quoted(name),
            quoted(world)
        ),
        data: json!({"from": made["from"], "folder": world}),
    })
}

fn delete(call: &Call, world: &str) -> Result<Answer, Trouble> {
    let with = json!({"id": call.instance()?["id"], "world": world, "apply": call.flag("apply")});
    let Some(made) = call.ask_in_time("deleteWorld", with)? else {
        return Ok(not_done_yet());
    };
    let applied = made["applied"] == true;
    let shown = quoted(made["name"].as_str().unwrap_or(world));
    Ok(Answer {
        say: if applied {
            format!("The world {shown} is deleted. A backup was made before.")
        } else {
            format!("The world {shown} would be deleted. The app makes a backup of it first.")
        },
        data: json!({
            "applied": applied,
            "last_played": made["lastPlayed"],
            "megabytes": made["megabytes"],
            "backup": made["backup"],
            "notes": made["notes"],
            "next": if applied {
                "The way back is manage_world do=restore with this backup."
            } else {
                "Nothing is deleted yet. Is it really this world? Then the same call with apply=true."
            },
        }),
    })
}
