use std::thread::sleep;
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use super::change::summary;
use super::run::Pack;
use super::{ANSWER_LIMIT, Answer, Call, ENTRIES, NEWS_EVERY, bad, drop_empty, list, text};
use crate::Trouble;

const PAUSE: Duration = Duration::from_millis(500);
const TEST_IT: &str = "Start it with launch_and_watch.";
const UPDATE_THE_MODS: &str = "Now manage_mods update_all=true with apply=true, then launch_and_watch with close=true. The mods in no_version_listed and not_on_modrinth may still work: turn one off only when the loader or a crash names it.";

pub fn manage_instance(call: &Call) -> Result<Answer, Trouble> {
    let begin = Instant::now();
    let what = call.text("do").unwrap_or_default();
    let needed = |name: &str| {
        call.text(name)
            .ok_or_else(|| bad(format!("do={what} needs \"{name}\".")))
    };
    match what {
        "create" => {
            let with = json!({
                "name": needed("name")?,
                "minecraft": needed("minecraft").map_err(|trouble| with_versions(call, trouble, &Value::Null))?,
                "loader": call.text("loader").unwrap_or("vanilla"),
                "loaderVersion": call.text("loader_version"),
            });
            make(call, begin, "create", with)
        }
        "install_modpack" => {
            let with = json!({
                "project": needed("project")?,
                "version": call.text("version"),
                "name": call.text("name"),
            });
            make(call, begin, "pack", with)
        }
        "copy" => {
            let with = json!({"id": call.instance()?["id"], "name": call.text("name")});
            make(call, begin, "copy", with)
        }
        "edit" => edit(call, begin, wanted(call)?),
        "update_modpack" => {
            let set = json!({"pack": call.text("version").unwrap_or("newest")});
            edit(call, begin, set)
        }
        "backup_world" => backup_world(call, begin, needed("world")?),
        "repair" => {
            let mut instance = call.instance()?;
            let with = json!({"id": instance["id"]});
            let mut answer = call
                .ask_in_time(begin, "repair", with)?
                .ok_or_else(too_late)?;
            instance["state"] = answer["state"].take();
            until_done(call, begin, &instance, TEST_IT)
        }
        "install_java" => install_java(call, begin),
        _ => until_done(call, begin, &call.instance()?, TEST_IT),
    }
}

fn make(call: &Call, begin: Instant, what: &str, mut with: Value) -> Result<Answer, Trouble> {
    drop_empty(&mut with);
    let made = call.ask_in_time(begin, what, with).map_err(|trouble| {
        match (what, trouble.code.as_str()) {
            ("create", "NOT_FOUND") => with_versions(call, trouble, &Value::Null),
            _ => trouble,
        }
    })?;
    match made {
        Some(made) => until_done(call, begin, &made, TEST_IT),
        None => Ok(Answer {
            say: "The app is not done yet.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Do not repeat it. Look for the new instance with list_instances, then call manage_instance with do=wait and its id.",
            }),
        }),
    }
}

fn until_done(
    call: &Call,
    begin: Instant,
    instance: &Value,
    next: &str,
) -> Result<Answer, Trouble> {
    let mut job = json!({"state": instance["state"]});
    while !["ready", "failed"].contains(&text(&job, "state")) {
        let left = ANSWER_LIMIT.saturating_sub(begin.elapsed());
        if left.is_zero() || (call.is_cancelled)() {
            break;
        }
        let wait = left.min(NEWS_EVERY).as_secs().max(1);
        job = call.ask("job", json!({"id": instance["id"], "wait": wait}))?;
        if text(&job, "state") == "working" {
            let percent = job["percent"]
                .as_f64()
                .map_or_else(String::new, |percent| format!(" {percent:.0} %"));
            (call.progress)(&format!("Installing: {}{percent}", text(&job, "step")));
            sleep(PAUSE);
        }
    }
    let name = text(instance, "name");
    let (state, say, next) = match text(&job, "state") {
        "ready" => ("ready", format!("\"{name}\" is ready."), next),
        "failed" => (
            "failed",
            format!("The app could not finish \"{name}\"."),
            "Tell the user the reason. do=repair tries it again.",
        ),
        _ => (
            "working",
            format!("The app still works at \"{name}\"."),
            "Call manage_instance with do=wait and this id.",
        ),
    };
    Ok(Answer {
        say,
        data: json!({
            "id": instance["id"],
            "name": name,
            "state": state,
            "step": job["step"],
            "percent": job["percent"],
            "why": job["why"],
            "next": next,
        }),
    })
}

fn too_late() -> Trouble {
    Trouble::new(
        "LOST",
        "The app did not answer in time. Look with inspect_instance whether the change is there before you repeat it.",
    )
}

fn versions(call: &Call, with: Value) -> Vec<String> {
    let found = call.ask("versions", with);
    let found = found.map_or_else(|_| Vec::new(), |mut found| list(&mut found, "versions"));
    found
        .iter()
        .filter_map(|version| version.as_str().map(str::to_owned))
        .collect()
}

fn with_versions(call: &Call, mut trouble: Trouble, instance: &Value) -> Trouble {
    let now = |key: &str| call.text(key).or(instance[key].as_str());
    let mut what = "loader";
    let mut valid = match (now("minecraft"), now("loader")) {
        (Some(minecraft), Some(loader)) if loader != "vanilla" => versions(
            call,
            json!({"of": "loader", "minecraft": minecraft, "loader": loader}),
        ),
        _ => Vec::new(),
    };
    if valid.is_empty() {
        what = "Minecraft";
        valid = versions(call, json!({"of": "minecraft"}));
    }
    if !valid.is_empty() {
        trouble.message.push_str(&format!(
            " The newest {what} versions: {}.",
            valid.join(", ")
        ));
    }
    trouble
}

fn wanted(call: &Call) -> Result<Value, Trouble> {
    let mut set = json!({
        "name": call.text("name"),
        "memory": call.number("memory"),
        "minecraft": call.text("minecraft"),
        "loader": call.text("loader"),
        "loaderVersion": call.text("loader_version"),
    });
    drop_empty(&mut set);
    if set.as_object().is_some_and(serde_json::Map::is_empty) {
        return Err(bad(
            "do=edit needs one of name, memory, minecraft, loader, loader_version.".to_owned(),
        ));
    }
    Ok(set)
}

fn edit(call: &Call, begin: Instant, set: Value) -> Result<Answer, Trouble> {
    let new_version = ["minecraft", "loader", "loaderVersion"]
        .iter()
        .any(|name| set.get(name).is_some());
    let new_pack = set.get("pack").is_some();
    let instance = call.instance()?;
    let pack = Pack::of(&instance);
    if let Some(memory) = set["memory"].as_u64() {
        let looked = call.ask("instance", json!({"id": instance["id"]}))?;
        if let Some(computer) = looked["memoryOfComputer"].as_u64()
            && memory > computer / 2
        {
            return Err(bad(format!(
                "This computer has {computer} MiB. Give the game at most half of it: {}.",
                computer / 2
            )));
        }
    }
    let with = json!({"id": instance["id"], "set": set, "apply": call.flag("apply")});
    let mut answer = call
        .ask_in_time(begin, "edit", with)?
        .ok_or_else(too_late)?;
    let changes = list(&mut answer, "changes");
    let blocked = list(&mut answer, "blocked");
    let mods = list(&mut answer, "mods");
    let applied = answer["applied"] == true;
    let which = |fits: Value| -> Vec<Value> {
        mods.iter()
            .filter(|one| one["fits"] == fits)
            .map(|one| json!({"name": one["name"], "file": one["file"]}))
            .collect()
    };
    let [unlisted, unknown] = [json!(false), Value::Null].map(which);
    let mut say = summary(changes.len(), blocked.len(), applied);
    if !mods.is_empty() {
        say.push_str(&format!(
            " {} of {} mods have a version for it. None listed: {}. Not known to Modrinth: {}.",
            mods.len() - unlisted.len() - unknown.len(),
            mods.len(),
            unlisted.len(),
            unknown.len()
        ));
    }
    let mut data = json!({});
    if new_version && changes.is_empty() && !blocked.is_empty() && pack == Pack::None {
        say = with_versions(call, bad(say), &instance).message;
    }
    if applied && (new_version || new_pack) {
        let mut edited = instance;
        edited["state"] = answer["state"].take();
        if let Some(name) = set["name"].as_str() {
            edited["name"] = json!(name);
        }
        let done = until_done(
            call,
            begin,
            &edited,
            if new_version {
                UPDATE_THE_MODS
            } else {
                TEST_IT
            },
        )?;
        say = format!("{say} {}", done.say);
        data = done.data;
    } else {
        let changelog = format!(
            "Nothing is changed yet. What is new: search_modrinth version={0}. First make a copy with do=copy, it keeps settings and worlds; do=backup_world saves only a world. Then do=update_modpack version={0} apply=true.",
            changes.first().map_or("", |pack| text(pack, "version"))
        );
        data["next"] = json!(match (changes.is_empty(), applied) {
            (true, _) if new_version && pack == Pack::Updates => {
                "Look for a newer version of the modpack: manage_instance do=update_modpack."
            }
            (true, _) if new_version && pack == Pack::Fixed => {
                "Only the user can bring in a newer version of this modpack."
            }
            (true, _) => "",
            (_, true) => TEST_IT,
            (_, false) if new_version => {
                "Nothing is changed yet. Better make a copy with do=copy and edit the copy: this instance and its worlds stay safe. Then the same with apply=true."
            }
            (_, false) if new_pack => &changelog,
            (_, false) => {
                "Nothing is changed yet. Call manage_instance again with the same inputs and apply=true."
            }
        });
    }
    data["applied"] = json!(applied);
    data["changes"] = json!(changes);
    data["blocked"] = json!(blocked);
    for (name, all) in [
        ("no_version_listed", unlisted),
        ("not_on_modrinth", unknown),
    ] {
        data[name] = json!(all.iter().take(ENTRIES).collect::<Vec<_>>());
        data[format!("more_{name}")] =
            json!(all.len().checked_sub(ENTRIES + 1).map(|more| more + 1));
    }
    Ok(Answer { say, data })
}

fn backup_world(call: &Call, begin: Instant, world: &str) -> Result<Answer, Trouble> {
    let with = json!({"id": call.instance()?["id"], "world": world});
    Ok(match call.ask_in_time(begin, "backupWorld", with)? {
        Some(made) => Answer {
            say: format!(
                "The app made a backup of \"{world}\". It is in the folder backups of the instance."
            ),
            data: json!({"bytes": made["size"]}),
        },
        None => Answer {
            say: "The app still makes the backup.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Call manage_instance with the same inputs again, it goes on where it is.",
            }),
        },
    })
}

fn install_java(call: &Call, begin: Instant) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let with = json!({"id": instance["id"], "install": true});
    let Some(mut data) = call.ask_in_time(begin, "java", with)? else {
        return Ok(Answer {
            say: "The app still loads Java.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Call manage_instance with do=install_java again, it goes on where it is.",
            }),
        });
    };
    let is_there = data["installed"] == true;
    let needs = data["needs"].to_string().replace('"', "");
    data["next"] = json!(if is_there {
        "Start it with launch_and_watch. If it still runs with a wrong Java, only the user can change that: in the settings of the instance, under Java and memory."
    } else {
        "Tell the user: Settings of the Modrinth App, Java and memory, the button \"Install Java\"."
    });
    Ok(Answer {
        say: if is_there {
            format!("Java {needs} is installed.")
        } else {
            format!("Java {needs} could not be installed.")
        },
        data,
    })
}
