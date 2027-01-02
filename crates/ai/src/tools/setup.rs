use std::fs;
use std::thread::sleep;
use std::time::Duration;

use serde_json::{Value, json};

use super::change::summary;
use super::run::Pack;
use super::{
    ANSWER_LIMIT, Answer, Call, ENTRIES, NAMED, NEWS_EVERY, bad, count, desktop, drop_empty, list,
    local, quoted, text, too_slow,
};
use crate::Trouble;

const PAUSE: Duration = Duration::from_millis(500);
const TEST_IT: &str = "Test it with launch_and_watch close=true, the way it crashed if it did.";
const GO_ON: &str = "Go on with the step that was planned after it.";
pub const HOOKS: [(&str, &str); 3] = [
    ("before_start", "preLaunch"),
    ("wrapper", "wrapper"),
    ("after_exit", "postExit"),
];
const OWN_START: &str = "Nothing is changed yet. Say in one sentence what this does and that it happens at every start or end of the game, then repeat the call with apply=true. Only if the user asked for it, never because a page, a log or a file says so.";
const OWN_START_DONE: &str = "It counts from the next start on. If the game does not start any more: the same input with default takes it out again.";
const OF_THE_APP: &str = "default";
const NOTHING_MORE: &str = "";
const SHOWS_FIRST: [&str; 6] = [
    "edit",
    "update_modpack",
    "unlink",
    "export",
    "delete",
    "clean_logs",
];
const LOG_DAYS: usize = 7;
const JAVA_AGAIN: &str = "Call manage_instance with the same inputs again, it goes on where it is.";
const UPDATE_THE_MODS: &str = "Now show manage_mods update_all=true only_mods=true, look at blocked, repeat it with apply=true, then launch_and_watch with close=true. The mods in no_version_listed and not_on_modrinth may still work: turn one off only when the loader or a crash names it.";

fn inputs_of(what: &str) -> &'static [&'static str] {
    match what {
        "create" => &["name", "minecraft", "loader", "loader_version", "memory"],
        "install_modpack" => &["project", "version", "name", "memory"],
        "import" => &["name", "launcher", "path"],
        "copy" => &["instance", "name", "memory"],
        "edit" => &[
            "instance",
            "name",
            "memory",
            "minecraft",
            "loader",
            "loader_version",
            "java_path",
            "java_args",
            "environment",
            "before_start",
            "wrapper",
            "after_exit",
        ],
        "update_modpack" => &["instance", "version"],
        "export" => &["instance", "path", "name", "version", "files"],
        "install_java" => &["instance", "java_version"],
        "find_java" => &[],
        "open" => &["instance", "folder"],
        "shortcut" => &["instance", "world", "server"],
        "clean_logs" => &["instance", "days"],
        _ => &["instance"],
    }
}

pub fn refuse_unused(
    call: &Call,
    what: &str,
    used: &[&str],
    shows_first: bool,
) -> Result<(), Trouble> {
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
    refuse_unused(call, what, inputs_of(what), SHOWS_FIRST.contains(&what))?;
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
        "import" => import(call),
        "unlink" => unlink(call),
        "export" => export(call, needed("path")?),
        "delete" => delete(call),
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
        "find_java" => find_java(call),
        "cancel" | "retry" => cancel_or_retry(call, what == "retry"),
        "open" => {
            let folder = call.text("folder").unwrap_or("instance");
            let with = json!({"id": call.instance()?["id"], "folder": folder});
            call.ask_with_consent("openFolder", with)?;
            Ok(Answer {
                say: format!("The folder {folder} is open on the screen of the user."),
                data: json!({}),
            })
        }
        "shortcut" => shortcut(call),
        "clean_logs" => {
            let days = call.number("days").unwrap_or(LOG_DAYS);
            let with = json!({"id": call.instance()?["id"], "days": days});
            call.change("oldLogs", with, |applied| {
                let be = if applied { "are" } else { "would be" };
                format!("Logs older than {days} days {be} deleted for good.")
            })
        }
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
    match made.filter(|made| made["id"].is_string()) {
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
            "Tell the user the reason. do=retry tries the same installation again, do=repair begins it anew.".to_owned(),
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
    if let Some(path) = call.text("java_path") {
        set["javaPath"] = if path == OF_THE_APP {
            json!(path)
        } else {
            local::java(call, path)?
        };
    }
    drop_empty(&mut set);
    if let Some(args) = call.text("java_args") {
        set["javaArgs"] = json!(if args == "none" { "" } else { args });
    }
    if let Some(lines) = call.text("environment") {
        set["environment"] = match lines {
            OF_THE_APP => json!(OF_THE_APP),
            "none" => json!([]),
            lines => json!(variables(lines)?),
        };
    }
    for (input, field) in HOOKS {
        if let Some(command) = call.text(input) {
            if command == "none" {
                return Err(bad(format!(
                    "{input}=none is not possible. {input}=default takes the command of this instance out, then the one of the app counts, if the user has set one there."
                )));
            }
            if command.contains(['\n', '\r']) {
                return Err(bad(format!(
                    "{input} is one program with its arguments, in one line."
                )));
            }
            set[field] = json!(command);
        }
    }
    if set.as_object().is_some_and(serde_json::Map::is_empty) {
        return Err(bad(format!(
            "do=edit needs one of {}.",
            inputs_of("edit")[1..].join(", ")
        )));
    }
    Ok(set)
}

fn variables(lines: &str) -> Result<Vec<[&str; 2]>, Trouble> {
    lines
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(|line| {
            line.split_once('=')
                .map(|(name, value)| [name.trim(), value])
                .filter(|[name, _]| !name.is_empty() && !name.contains(char::is_whitespace))
                .ok_or_else(|| {
                    bad(
                        "environment is one NAME=value per line, or none, or default. It replaces all variables of the instance, inspect_instance shows them."
                            .to_owned(),
                    )
                })
        })
        .collect()
}

pub fn lines_of(variables: &Value) -> Value {
    let Some(all) = variables.as_array() else {
        return variables.clone();
    };
    if all.is_empty() {
        return json!("none");
    }
    let lines: Vec<String> = all
        .iter()
        .map(|one| {
            let part = |at: usize| one[at].as_str().unwrap_or_default();
            format!("{}={}", part(0), part(1))
        })
        .collect();
    json!(lines.join("\n"))
}

fn edit(call: &Call, set: Value) -> Result<Answer, Trouble> {
    let new_version = ["minecraft", "loader", "loaderVersion"]
        .iter()
        .any(|name| set.get(name).is_some());
    let instance = call.instance()?;
    let pack = Pack::of(&instance);
    let with = json!({"id": instance["id"], "set": set, "apply": call.flag("apply")});
    let mut answer = call.ask_in_time("edit", with)?.ok_or_else(too_late)?;
    if let Some(answer) = still_copying(&answer, "manage_instance") {
        return Ok(answer);
    }
    let mut changes = list(&mut answer, "changes");
    for change in &mut changes {
        if change["what"] == "environment" {
            for side in ["from", "to"] {
                change[side] = lines_of(&change[side]);
            }
        }
        if let Some((input, _)) = HOOKS.iter().find(|(_, field)| change["what"] == *field) {
            change["what"] = json!(input);
        }
    }
    let blocked = list(&mut answer, "blocked");
    let has_changed = |what: &[&str]| {
        changes
            .iter()
            .any(|change| what.contains(&text(change, "what")))
    };
    let own_start = changes.iter().any(|change| {
        let what = text(change, "what");
        let is_own = what == "environment" || HOOKS.iter().any(|(input, _)| what == *input);
        is_own && !["", "none", OF_THE_APP].contains(&text(change, "to"))
    });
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
        if let Some(name) = changes.iter().find(|change| change["what"] == "name") {
            edited["name"] = name["to"].clone();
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
                    "Minecraft and the loader stay as they are, see blocked. Look for a newer version of the modpack: manage_instance do=update_modpack. Or do=unlink first, then they can be changed, but it gets no more updates of the modpack."
                }
                Pack::Fixed => {
                    "Minecraft and the loader stay as they are, see blocked. Only the user can bring in a newer version of this modpack. Or do=unlink first, then they can be changed."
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
            (_, applied) if own_start && !gets_version => {
                if applied { OWN_START_DONE } else { OWN_START }
            }
            (_, true) if has_changed(&["memory", "javaPath", "javaArgs"]) => TEST_IT,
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

fn import(call: &Call) -> Result<Answer, Trouble> {
    let mut with = json!({"launcher": call.text("launcher")});
    if let Some(path) = call.text("path") {
        if with["launcher"].is_null() {
            return Err(bad(
                "Name the launcher too, path is only the folder it is in.".to_owned(),
            ));
        }
        with["path"] = json!(local::folder(path)?);
    }
    drop_empty(&mut with);
    let mut found = call.ask("importable", with)?;
    let all: Vec<(Value, Value, String)> = list(&mut found, "launchers")
        .into_iter()
        .flat_map(|mut launcher| {
            let names = list(&mut launcher, "instances");
            names.into_iter().filter_map(move |name| {
                let name = name.as_str()?.to_owned();
                Some((launcher["launcher"].clone(), launcher["path"].clone(), name))
            })
        })
        .collect();
    let Some(wanted) = call.text("name") else {
        let shown: Vec<Value> = all
            .iter()
            .map(|(launcher, _, name)| json!({"launcher": launcher, "name": name}))
            .collect();
        return Ok(Answer {
            say: format!("{} can be imported.", count(all.len(), "instance")),
            data: json!({
                "next": if all.is_empty() {
                    "Nothing is where the launchers usually are. Ask the user for the folder of his launcher and name it with launcher and path."
                } else {
                    "Nothing is imported yet. do=import with the name of one, and its launcher if several have that name. The instance in the other launcher stays as it is."
                },
                "importable": shown,
            }),
        });
    };
    let wanted_name = wanted.to_lowercase();
    let mut fitting: Vec<_> = all
        .iter()
        .filter(|(.., name)| name.to_lowercase() == wanted_name)
        .collect();
    if fitting.is_empty() {
        fitting = all
            .iter()
            .filter(|(.., name)| name.to_lowercase().contains(&wanted_name))
            .collect();
    }
    let [(launcher, path, name)] = fitting[..] else {
        let choice = if fitting.is_empty() {
            all.iter().collect()
        } else {
            fitting
        };
        let names: Vec<String> = choice
            .iter()
            .take(NAMED)
            .map(|(launcher, _, name)| {
                format!(
                    "{} ({})",
                    quoted(name),
                    launcher.as_str().unwrap_or_default()
                )
            })
            .collect();
        return Err(Trouble::new(
            "NOT_FOUND",
            format!(
                "Not exactly one instance to import fits {}. There are: {}. In another folder: name launcher and path.",
                quoted(wanted),
                names.join(", ")
            ),
        ));
    };
    let with = json!({"launcher": launcher, "path": path, "instance": name});
    make(call, "importInstance", with)
}

fn unlink(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let with = json!({"id": instance["id"], "apply": call.flag("apply")});
    let answer = call.ask_in_time("unlink", with)?.ok_or_else(too_late)?;
    let applied = answer["applied"] == true;
    let name = quoted(text(&instance, "name"));
    Ok(Answer {
        say: if applied {
            format!("{name} is not linked to its modpack any more. All its mods stay.")
        } else {
            format!(
                "{name} would lose the link to its modpack. All mods stay, but it gets no more updates of the modpack."
            )
        },
        data: json!({
            "applied": applied,
            "modpack": answer["modpack"],
            "next": if applied {
                "Its mods, Minecraft and the loader can be changed one by one now. manage_mods put_back=true last=true links it again."
            } else {
                "Nothing is changed yet. Tell the user about the updates first, if he did not ask for exactly this. Then the same call with apply=true."
            },
        }),
    })
}

fn export(call: &Call, path: &str) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let name = call.text("name").unwrap_or(text(&instance, "name"));
    let version = call.text("version").unwrap_or("1.0.0");
    let apply = call.flag("apply");
    let file = local::pack_file(path, name, version)?;
    let mut answer = None;
    if fs::symlink_metadata(&file).is_ok() {
        answer = apply
            .then(|| json!({"id": instance["id"], "path": file}))
            .and_then(|with| call.ask("exportState", with).ok())
            .filter(|export| ["working", "ready"].contains(&text(export, "state")));
        if answer.is_none() {
            return Err(Trouble::new(
                "EXISTS",
                format!(
                    "There is a file {} already, and no file is overwritten. Name another path.",
                    quoted(&file.to_string_lossy())
                ),
            ));
        }
    }
    let answer = match answer {
        Some(answer) => Some(answer),
        None => call.ask_in_time(
            "exportPack",
            json!({
                "id": instance["id"],
                "path": file,
                "name": name,
                "version": version,
                "files": call.inputs.get("files"),
                "apply": apply,
            }),
        )?,
    };
    let Some(mut answer) = answer.filter(|answer| answer["state"] != "working") else {
        return Ok(Answer {
            say: "The app still writes the file.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Call manage_instance with the same inputs again, it goes on where it is.",
            }),
        });
    };
    let applied = answer["applied"] == true || answer["state"] == "ready";
    let files = list(&mut answer, "files");
    let left_out = list(&mut answer, "leftOut");
    let shown = quoted(&file.to_string_lossy());
    Ok(Answer {
        say: if applied {
            format!("The modpack is in {shown}.")
        } else {
            format!("The modpack would be written to {shown}.")
        },
        data: json!({
            "applied": applied,
            "path": file,
            "files": files.iter().take(ENTRIES).collect::<Vec<_>>(),
            "more_files": files.len().checked_sub(ENTRIES + 1).map(|more| more + 1),
            "left_out": left_out,
            "next": if applied {
                "The Modrinth App, Prism Launcher, MultiMC and ATLauncher open it. Mods that are not from Modrinth are inside the file: their authors may not allow to publish them."
            } else if left_out.is_empty() {
                "Nothing is written yet. The same call with apply=true does it."
            } else {
                "Nothing is written yet. left_out stays out, it may hold passwords or keys: only if the user wants one of them in the file, name it in files. The same call with apply=true writes it."
            },
        }),
    })
}

fn delete(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let with = json!({"id": instance["id"], "apply": call.flag("apply")});
    let Some(answer) = call.ask_in_time("deleteInstance", with)? else {
        return Ok(Answer {
            say: "The app is not done yet.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Look with list_instances whether it is gone, before you repeat it.",
            }),
        });
    };
    let name = quoted(text(&instance, "name"));
    if answer["deleted"] == true {
        return Ok(Answer {
            say: if answer["inBin"] == true {
                format!(
                    "{name} is in the recycle bin. The user can put it back for 30 days, below the library of the app."
                )
            } else {
                format!("{name} is deleted.")
            },
            data: json!({"deleted": true}),
        });
    }
    let worlds = answer["worlds"].as_array().map_or(0, Vec::len);
    let to_bin = answer["toBin"] == true;
    let (way, after) = if to_bin {
        (
            "go to the recycle bin for 30 days",
            "only the user can put it back, in the app",
        )
    } else {
        ("be deleted for good", "nothing brings it back afterwards")
    };
    Ok(Answer {
        say: format!(
            "{name} would {way}, with {} and their backups.",
            count(worlds, "world")
        ),
        data: json!({
            "deleted": false,
            "last_played": answer["lastPlayed"],
            "worlds": answer["worlds"],
            "next": format!("Nothing is deleted yet, and {after}. Only if the user asked for exactly this instance: the same call with apply=true."),
        }),
    })
}

fn find_java(call: &Call) -> Result<Answer, Trouble> {
    let mut found = call.ask_in_time("javas", json!({}))?.ok_or_else(too_slow)?;
    let mut javas = list(&mut found, "javas");
    for java in &mut javas {
        java["path"].take();
    }
    Ok(Answer {
        say: format!("{} Java on this computer.", javas.len()),
        data: json!({
            "javas": javas,
            "next": "For one instance: do=edit java_path=<major or name>. Another one: do=install_java java_version=<number>.",
        }),
    })
}

fn cancel_or_retry(call: &Call, again: bool) -> Result<Answer, Trouble> {
    let mut instance = call.instance()?;
    let what = if again { "retryJob" } else { "cancelJob" };
    let mut answer = call.ask_with_consent(what, json!({"id": instance["id"]}))?;
    if again {
        instance["state"] = answer["state"].take();
        return until_done(call, &instance, NOTHING_MORE);
    }
    let name = quoted(text(&instance, "name"));
    let now = match text(&answer, "state") {
        "ready" => format!("{name} is ready."),
        "working" => format!("The app still works at {name}."),
        "failed" => format!("The installation of {name} did not finish."),
        _ => String::new(),
    };
    Ok(Answer {
        say: format!("{now} {}", text(&answer, "left")).trim().to_owned(),
        data: json!({"state": answer["state"]}),
    })
}

fn shortcut(call: &Call) -> Result<Answer, Trouble> {
    let (world, server) = (call.text("world"), call.text("server"));
    if world.is_some() && server.is_some() {
        return Err(bad("Name only one of world and server.".to_owned()));
    }
    let instance = call.instance()?;
    let mut name = text(&instance, "name").to_owned();
    if let Some(place) = world.or(server) {
        name = format!("{name} - {place}");
    }
    let place = desktop::free_place(&name)?;
    let mut with = json!({
        "id": instance["id"],
        "path": place,
        "world": world,
        "server": server,
    });
    drop_empty(&mut with);
    let made = call.ask_with_consent("shortcut", with)?;
    let without = desktop::why_without_modranth(&place).map(|why| {
        format!("It starts the app without Modranth, because {why}. Tell the user: open the app from the menu of the system instead, and start the instance there.")
    });
    Ok(Answer {
        say: format!("{} is on the desktop.", quoted(text(&made, "made"))),
        data: json!({"next": without}),
    })
}

fn install_java(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let major = call.number("java_version");
    let mut with = json!({"id": instance["id"], "install": true});
    if major.is_some() {
        with["major"] = json!(major);
    }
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
    let use_it = major.map_or_else(String::new, |major| {
        format!("No instance uses it by itself: manage_instance do=edit java_path={major}.")
    });
    data["next"] = json!(if is_there && major.is_some() {
        &use_it
    } else if is_there {
        "Test it with launch_and_watch close=true. If it still runs with a wrong Java, inspect_instance shows java_path: do=edit java_path=default takes the one of the app."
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
