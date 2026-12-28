use serde_json::{Value, json};

use super::change::change_or_back;
use super::{Answer, Call, bad, count, list, local, quoted, text};
use crate::Trouble;

const PICTURE: &str = "icon";
const WAY_BACK: &str = "The way back: manage_settings put_back=true last=true, with the same instance if one was named.";
const WORDS: [&str; 2] = ["default", "none"];

pub fn manage_settings(call: &Call) -> Result<Answer, Trouble> {
    let of = match call.text("instance") {
        Some(_) => call.instance()?,
        None => Value::Null,
    };
    let place = if of.is_null() {
        "for the whole app".to_owned()
    } else {
        format!("for {}", quoted(text(&of, "name")))
    };
    if call.flag("put_back") || call.flag("last") {
        if call.text("setting").or(call.text("value")).is_some() {
            return Err(bad(
                "put_back is a call of its own, without setting and value.".to_owned(),
            ));
        }
        return change_or_back(call, || Ok(of.clone()));
    }
    let Some(value) = call.text("value") else {
        if call.flag("apply") {
            return Err(bad("Name the value too, none for empty.".to_owned()));
        }
        return all(call, &of, &place);
    };
    let Some(setting) = call.text("setting") else {
        return Err(bad(
            "Name the setting too, by its id from the list.".to_owned()
        ));
    };
    let mut value = json!(value);
    if setting == PICTURE && !WORDS.iter().any(|word| value == *word) {
        value = json!(local::picture(text(&json!({"path": value}), "path"))?);
    }
    let is_java = setting
        .strip_prefix("java_")
        .is_some_and(|major| major.bytes().all(|one| one.is_ascii_digit()));
    if is_java && !WORDS.iter().any(|word| value == *word) {
        value = local::java(call, text(&json!({"path": value}), "path"))?;
    }
    let with = json!({"id": of["id"], "setting": setting, "value": value});
    let mut answer = call.change("setting", with, |applied| {
        let be = if applied { "is" } else { "would be" };
        format!("The setting {} {be} changed {place}.", quoted(setting))
    })?;
    if answer.data["already"] == true {
        answer.say = format!(
            "The setting {} is like this already {place}, so nothing changes.",
            quoted(setting)
        );
        answer.data["next"] = Value::Null;
    } else if answer.data["applied"] == true {
        answer.data["next"] = json!(WAY_BACK);
    }
    Ok(answer)
}

fn all(call: &Call, of: &Value, place: &str) -> Result<Answer, Trouble> {
    let mut found = call.ask("settings", json!({"id": of["id"]}))?;
    let mut settings = list(&mut found, "settings");
    if let Some(wanted) = call.text("setting").map(str::to_lowercase) {
        settings.retain(|one| {
            ["id", "name", "about"]
                .iter()
                .any(|key| text(one, key).to_lowercase().contains(&wanted))
        });
    }
    Ok(Answer {
        say: format!("{} {place}.", count(settings.len(), "setting")),
        data: json!({
            "settings": settings,
            "next": if of.is_null() {
                "These are for the whole app. Those of one instance: name it with instance."
            } else {
                "Name, memory, versions, Java and what runs with the game: manage_instance do=edit."
            },
        }),
    })
}
