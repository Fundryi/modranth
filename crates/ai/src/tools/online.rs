use serde_json::{Value, json};

use super::setup::refuse_unused;
use super::{Answer, Call, bad, count, list, local, not_done_yet, pick, quoted, text};
use crate::Trouble;

const COLLECTION_SHOWS_FIRST: [&str; 5] = ["create", "edit", "add", "remove", "delete"];
const SKIN_SHOWS_FIRST: [&str; 5] = ["use", "add", "cape", "remove", "default"];

pub fn manage_collections(call: &Call) -> Result<Answer, Trouble> {
    let what = call.text("do").unwrap_or_default();
    let used: &[&str] = match what {
        "show" | "delete" => &["collection"],
        "create" => &["name", "description", "visibility", "projects"],
        "edit" => &["collection", "name", "description", "visibility"],
        "add" | "remove" => &["collection", "projects"],
        "follow" | "unfollow" => &["projects"],
        _ => &[],
    };
    let is_change = COLLECTION_SHOWS_FIRST.contains(&what);
    refuse_unused(call, what, used, is_change)?;
    let projects = call.inputs.get("projects");
    let has_projects = projects
        .and_then(Value::as_array)
        .is_some_and(|all| !all.is_empty());
    if !has_projects && ["add", "remove", "follow", "unfollow"].contains(&what) {
        return Err(bad(format!("do={what} needs \"projects\".")));
    }
    if what == "create" && call.text("name").is_none() {
        return Err(bad("do=create needs \"name\".".to_owned()));
    }
    match what {
        "follow" | "unfollow" => return follow(call, what == "follow"),
        "notifications" => {
            let mut found = call.ask("notifications", json!({}))?;
            let updates = list(&mut found, "updates");
            let others = found["others"].as_u64().filter(|others| *others > 0);
            return Ok(Answer {
                say: format!(
                    "{} of projects the user follows.",
                    count(updates.len(), "update")
                ),
                data: json!({
                    "updates": updates,
                    "others": others,
                    "others_unread": found["others_unread"],
                    "more": found["more"],
                    "next": others.map(|_| "others are invitations or messages: the user reads them in the app."),
                }),
            });
        }
        "followed" => {
            let mut found = call.ask("follows", json!({}))?;
            let projects = list(&mut found, "projects");
            return Ok(Answer {
                say: format!("The user follows {}.", count(projects.len(), "project")),
                data: json!({"projects": projects}),
            });
        }
        _ => {}
    }
    let mut of = Value::Null;
    if what != "create" {
        let mut found = call.ask("collections", json!({}))?;
        let all = list(&mut found, "collections");
        if what == "list" {
            return Ok(Answer {
                say: format!("{}.", count(all.len(), "collection")),
                data: json!({"collections": all, "followed": found["followed"]}),
            });
        }
        of = pick(call, "collection", &all)?;
    }
    if what == "show" {
        let mut data = call.ask("collection", json!({"id": of["id"]}))?;
        let projects = list(&mut data, "projects");
        let say = format!(
            "{} with {}.",
            quoted(text(&data, "name")),
            count(projects.len(), "project")
        );
        data["projects"] = json!(projects);
        return Ok(Answer { say, data });
    }
    let mut with = json!({
        "do": what,
        "id": of["id"],
        "name": call.text("name"),
        "visibility": call.text("visibility"),
        "projects": projects.filter(|_| has_projects),
    });
    if let Some(about) = call.text("description") {
        with["description"] = json!(if about == "none" { "" } else { about });
    }
    let name = quoted(
        of["name"]
            .as_str()
            .or(call.text("name"))
            .unwrap_or_default(),
    );
    call.change("changeCollection", with, |applied| {
        let be = if applied { "is" } else { "would be" };
        let done = match what {
            "create" => "made",
            "delete" => "deleted for good",
            _ => "changed",
        };
        format!("The collection {name} {be} {done}.")
    })
}

fn follow(call: &Call, on: bool) -> Result<Answer, Trouble> {
    let with = json!({"projects": call.inputs["projects"], "on": on});
    let Some(mut data) = call.ask_in_time("follow", with)? else {
        return Ok(not_done_yet("manage_collections"));
    };
    let [done, already, failed] = ["done", "already", "failed"].map(|key| list(&mut data, key));
    let mut say = match (done.len(), on) {
        (0, _) => "Nothing was changed.".to_owned(),
        (new, true) => format!("The user now follows {} more.", count(new, "project")),
        (old, false) => format!("The user no longer follows {}.", count(old, "project")),
    };
    if !already.is_empty() {
        let already = count(already.len(), "project");
        say.push_str(&if on {
            format!(" He followed {already} already.")
        } else {
            format!(" He did not follow {already} anyway.")
        });
    }
    if !failed.is_empty() {
        say.push_str(&format!(" {} failed.", failed.len()));
    }
    data["done"] = json!(done);
    data["already"] = json!(already);
    data["failed"] = json!(failed);
    Ok(Answer { say, data })
}

pub fn manage_skins(call: &Call) -> Result<Answer, Trouble> {
    let what = call.text("do").unwrap_or_default();
    let used: &[&str] = match what {
        "use" | "remove" => &["skin"],
        "add" => &["path", "variant", "cape"],
        "cape" => &["cape"],
        _ => &[],
    };
    let is_change = SKIN_SHOWS_FIRST.contains(&what);
    refuse_unused(call, what, used, is_change)?;
    let path = match (what, call.text("path")) {
        ("add", None) => return Err(bad("do=add needs \"path\".".to_owned())),
        (_, path) => path.map(local::picture).transpose()?,
    };
    let mut found = call.ask("skins", json!({}))?;
    let [skins, capes] = ["skins", "capes"].map(|key| list(&mut found, key));
    if !is_change {
        return Ok(Answer {
            say: format!(
                "{} and {}.",
                count(skins.len(), "skin"),
                count(capes.len(), "cape")
            ),
            data: json!({"skins": skins, "capes": capes}),
        });
    }
    let mut with = json!({"do": what});
    if used.contains(&"skin") {
        with["id"] = pick(call, "skin", &skins)?["id"].take();
    }
    if call.text("cape") == Some("none") {
        with["cape"] = Value::Null;
    } else if what == "cape" || call.text("cape").is_some() {
        with["cape"] = pick(call, "cape", &capes)?["id"].take();
    }
    if let Some(path) = path {
        with["path"] = json!(path);
        with["variant"] = json!(call.text("variant"));
    }
    call.change("skin", with, |applied| {
        let be = if applied { "is" } else { "would be" };
        match what {
            "add" => format!("The skin {be} added."),
            "remove" => format!("The skin {be} removed from the app."),
            "cape" => format!("The cape {be} changed."),
            _ => format!("The skin of the player {be} changed."),
        }
    })
}
