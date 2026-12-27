use std::thread::sleep;
use std::time::Duration;

use serde_json::{Value, json};

use super::change::summary;
use super::run::Pack;
use super::{ANSWER_LIMIT, Answer, Call, ENTRIES, NEWS_EVERY, bad, drop_empty, list, quoted, text};
use crate::Trouble;

const PAUSE: Duration = Duration::from_millis(500);
const TEST_IT: &str = "Test it with launch_and_watch close=true, the way it crashed if it did.";
const GO_ON: &str = "Go on with the step that was planned after it.";
const NOTHING_MORE: &str = "";
const JAVA_AGAIN: &str = "Call manage_instance with do=install_java again, it goes on where it is.";
const UPDATE_THE_MODS: &str = "Now show manage_mods update_all=true only_mods=true, look at blocked, repeat it with apply=true, then launch_and_watch with close=true. The mods in no_version_listed and not_on_modrinth may still work: turn one off only when the loader or a crash names it.";

fn refuse_unused(call: &Call, what: &str) -> Result<(), Trouble> {
    let used: &[&str] = match what {
        "create" => &["name", "minecraft", "loader", "loader_version", "memory"],
        "install_modpack" => &["project", "version", "name", "memory"],
        "copy" => &["instance", "name", "memory"],
        "edit" => &[
            "instance",
            "name",
            "memory",
            "minecraft",
            "loader",
            "loader_version",
        ],
        "update_modpack" => &["instance", "version"],
        "backup_world" => &["instance", "world"],
        _ => &["instance"],
    };
    let shows_first = ["edit", "update_modpack"].contains(&what);
    let unused: Vec<&str> = call
        .inputs
        .iter()
        .filter(|(name, value)| match name.as_str() {
            "do" => false,
            "apply" => !shows_first && **value == json!(false),
            name => {
                !used.contains(&name) && value.as_str().is_none_or(|text| !text.trim().is_empty())
            }
        })
        .map(|(name, _)| name.as_str())
        .collect();
    if unused.is_empty() {
        return Ok(());
    }
    let mut message = format!(
        "do={what} does not use {}, so nothing was done. It takes {}.",
        unused.join(", "),
        used.join(", ")
    );
    if what == "install_modpack"
        && unused
            .iter()
            .any(|name| ["minecraft", "loader"].contains(name))
    {
        message.push_str(" The version of the modpack decides Minecraft and the loader: search_modrinth with project and minecraft gives its id.");
    }
    if unused.contains(&"apply") {
        message.push_str(" It has no preview and acts at once.");
    }
    Err(bad(message))
}

pub fn manage_instance(call: &Call) -> Result<Answer, Trouble> {
    let what = call.text("do").unwrap_or_default();
    refuse_unused(call, what)?;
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
                "memory": call.number("memory"),
            });
            make(call, "create", with)
        }
        "install_modpack" => {
            let with = json!({
                "project": needed("project")?,
                "version": call.text("version"),
                "name": call.text("name"),
                "memory": call.number("memory"),
            });
            make(call, "pack", with)
        }
        "copy" => {
            let with = json!({
                "id": call.instance()?["id"],
                "name": call.text("name"),
                "memory": call.number("memory"),
            });
            make(call, "copy", with)
        }
        "edit" => edit(call, wanted(call)?),
        "update_modpack" => {
            let set = json!({"pack": call.text("version").unwrap_or("newest")});
            edit(call, set)
        }
        "backup_world" => backup_world(call, needed("world")?),
        "repair" => {
            let mut instance = call.instance()?;
            let with = json!({"id": instance["id"]});
            let mut answer = call.ask_in_time("repair", with)?.ok_or_else(too_late)?;
            if let Some(answer) = still_copying(&answer, "manage_instance") {
                return Ok(answer);
            }
            instance["state"] = answer["state"].take();
            let mut done = until_done(call, &instance, TEST_IT)?;
            add_copy(&mut done, &answer);
            Ok(done)
        }
        "install_java" => install_java(call),
        _ => until_done(call, &call.instance()?, GO_ON),
    }
}

fn make(call: &Call, what: &str, mut with: Value) -> Result<Answer, Trouble> {
    drop_empty(&mut with);
    let made =
        call.ask_in_time(what, with)
            .map_err(|trouble| match (what, trouble.code.as_str()) {
                ("create", "NOT_FOUND") => with_versions(call, trouble, &Value::Null),
                _ => trouble,
            })?;
    match made {
        Some(made) => until_done(call, &made, NOTHING_MORE),
        None => Ok(Answer {
            say: "The app is not done yet.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Do not repeat it. Look for the new instance with list_instances, then call manage_instance with do=wait and its id.",
            }),
        }),
    }
}

fn until_done(call: &Call, instance: &Value, next: &str) -> Result<Answer, Trouble> {
    let mut job = json!({"state": instance["state"]});
    while !["ready", "failed"].contains(&text(&job, "state")) {
        let left = ANSWER_LIMIT.saturating_sub(call.begin.elapsed());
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
    let shown = quoted(name);
    let (state, say, next) = match text(&job, "state") {
        "ready" => ("ready", format!("{shown} is ready."), next.to_owned()),
        "failed" => (
            "failed",
            format!("The app could not finish {shown}."),
            "Tell the user the reason. do=repair tries a failed installation again.".to_owned(),
        ),
        _ => (
            "working",
            format!("The app still works at {shown}."),
            if next.is_empty() {
                "Call manage_instance with do=wait and this id.".to_owned()
            } else {
                format!("Call manage_instance with do=wait and this id. When it is ready: {next}")
            },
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

pub fn still_copying(answer: &Value, tool: &str) -> Option<Answer> {
    (answer["state"] == "working" && answer["applied"] == false).then(|| Answer {
        say: format!(
            "First the app copies the instance, as {}. That goes on, and the instance stays as it is until then.",
            quoted(text(answer, "copy"))
        ),
        data: json!({
            "state": "working",
            "copy": answer["copy"],
            "changes": answer["changes"],
            "next": format!("Call {tool} again with the same inputs, it goes on where it is."),
        }),
    })
}

fn not_in_the_copy(answer: &Value) -> String {
    let shared: Vec<&str> = answer["shared"].as_array().map_or_else(Vec::new, |all| {
        all.iter().filter_map(Value::as_str).collect()
    });
    if shared.is_empty() {
        return String::new();
    }
    format!(
        " The app shares {} between instances. They stay shared, so the copy does not keep how they are now.",
        shared.join(", ")
    )
}

fn add_copy(done: &mut Answer, answer: &Value) {
    if let Some(copy) = answer["copy"].as_str() {
        done.say.push_str(&format!(
            " The way back is the instance {}, as it was before.{}",
            quoted(copy),
            not_in_the_copy(answer)
        ));
        done.data["copy"] = json!(copy);
    }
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

fn edit(call: &Call, set: Value) -> Result<Answer, Trouble> {
    let new_version = ["minecraft", "loader", "loaderVersion"]
        .iter()
        .any(|name| set.get(name).is_some());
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
    let mut answer = call.ask_in_time("edit", with)?.ok_or_else(too_late)?;
    if let Some(answer) = still_copying(&answer, "manage_instance") {
        return Ok(answer);
    }
    let changes = list(&mut answer, "changes");
    let blocked = list(&mut answer, "blocked");
    let has_changed = |what: &[&str]| {
        changes
            .iter()
            .any(|change| what.contains(&text(change, "what")))
    };
    let gets_version = has_changed(&["minecraft", "loader", "loaderVersion"]);
    let gets_pack = has_changed(&["pack"]);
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
    if applied && (gets_version || gets_pack) {
        let mut edited = instance;
        edited["state"] = answer["state"].take();
        if let Some(name) = set["name"].as_str() {
            edited["name"] = json!(name);
        }
        let mut done = until_done(
            call,
            &edited,
            if gets_version {
                UPDATE_THE_MODS
            } else {
                TEST_IT
            },
        )?;
        add_copy(&mut done, &answer);
        say = format!("{say} {}", done.say);
        data = done.data;
    } else {
        let changelog = format!(
            "Nothing is changed yet. What is new: search_modrinth version={0}. An update can replace config files, an own server list and worlds that come with the pack. So do=update_modpack version={0} apply=true first makes a complete copy, {1}, which is the way back. Only when that is done it updates.{2}",
            changes.first().map_or("", |pack| text(pack, "version")),
            quoted(&format!("{} (before update)", text(&instance, "name"))),
            not_in_the_copy(&answer)
        );
        let stays = if new_version && !gets_version && !blocked.is_empty() {
            match pack {
                Pack::Updates => {
                    "Minecraft and the loader stay as they are, see blocked. Look for a newer version of the modpack: manage_instance do=update_modpack."
                }
                Pack::Fixed => {
                    "Minecraft and the loader stay as they are, see blocked. Only the user can bring in a newer version of this modpack."
                }
                Pack::None => "Minecraft and the loader stay as they are, see blocked.",
            }
        } else {
            ""
        };
        let only_these = format!(
            "{stays} {}",
            if applied {
                "Only the listed changes were made, so do not update the mods for another version."
            } else {
                "Nothing is changed yet. With apply=true only the listed changes are made."
            }
        );
        data["next"] = json!(match (changes.is_empty(), applied) {
            (true, _) => stays,
            _ if !stays.is_empty() => &only_these,
            (_, true) if has_changed(&["memory"]) => TEST_IT,
            (_, true) => NOTHING_MORE,
            (_, false) if gets_version => {
                "Nothing is changed yet. Better make a copy with do=copy and edit that one, then this instance and its worlds stay safe. To change this one itself, repeat it with apply=true."
            }
            (_, false) if gets_pack => &changelog,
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

fn backup_world(call: &Call, world: &str) -> Result<Answer, Trouble> {
    let with = json!({"id": call.instance()?["id"], "world": world});
    Ok(match call.ask_in_time("backupWorld", with)? {
        Some(mut made) if made["lacks"].is_array() => Answer {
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
        },
        Some(made) => Answer {
            say: format!(
                "The app made a backup of {}. It is in the folder backups of the instance.",
                quoted(world)
            ),
            data: json!({"bytes": made["size"]}),
        },
        None => Answer {
            say: "The app is not done with the backup yet.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Call manage_instance with the same inputs again, it goes on where it is.",
            }),
        },
    })
}

fn install_java(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let with = json!({"id": instance["id"], "install": true});
    let Some(mut data) = call.ask_in_time("java", with)? else {
        return Ok(Answer {
            say: "The app did not answer in time, so it is not known whether it loads Java."
                .to_owned(),
            data: json!({"state": "unknown", "next": JAVA_AGAIN}),
        });
    };
    if data["loading"] == true {
        return Ok(Answer {
            say: "The app still loads Java.".to_owned(),
            data: json!({"state": "working", "next": JAVA_AGAIN}),
        });
    }
    let is_there = data["installed"] == true;
    let needs = data["needs"].to_string().replace('"', "");
    data["next"] = json!(if is_there {
        "Test it with launch_and_watch close=true. If it still runs with a wrong Java, only the user can change that: in the settings of the instance, under Java and memory."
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
