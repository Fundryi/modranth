use serde_json::{Value, json};

use super::{Answer, Call, bad, count, list, text};
use crate::Trouble;

pub fn manage_mods(call: &Call) -> Result<Answer, Trouble> {
    let changes = call.inputs.get("changes");
    let put_back = call.flag("put_back");
    if changes.is_some() == put_back {
        return Err(bad("Name either changes or put_back=true.".to_owned()));
    }
    let instance = call.instance()?;
    let apply = call.flag("apply");
    let (what, mut with) = if put_back {
        ("back", json!({}))
    } else {
        ("change", json!({"changes": changes}))
    };
    with["id"] = instance["id"].clone();
    with["apply"] = json!(apply);
    let mut answer = if apply {
        call.ask_with_consent(what, with)?
    } else {
        call.ask(what, with)?
    };
    let changes = list(&mut answer, "changes");
    let blocked = list(&mut answer, "blocked");
    let applied = answer["applied"] == true;
    let next = match (applied, changes.is_empty()) {
        (_, true) => None,
        (true, _) if put_back => None,
        (true, _) => Some("Test it with launch_and_watch. put_back=true undoes it."),
        (false, _) => Some(
            "Nothing is changed yet. Call manage_mods again with the same inputs and apply=true.",
        ),
    };
    Ok(Answer {
        say: format!(
            "{} {}{}.",
            count(changes.len(), "change"),
            if applied {
                "made"
            } else {
                "possible, not made"
            },
            if blocked.is_empty() {
                String::new()
            } else {
                format!(", {} not possible", blocked.len())
            }
        ),
        data: json!({"applied": applied, "changes": changes, "blocked": blocked, "next": next}),
    })
}

pub fn bisect_crash(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let step = call.text("step").unwrap_or_default();
    let with = json!({"id": instance["id"], "do": step});
    let mut data = if step == "status" {
        call.ask("bisect", with)?
    } else {
        call.ask_with_consent("bisect", with)?
    };
    let is_over = ["found", "nothing"].contains(&text(&data, "state"));
    let is_back = is_over
        && step != "status"
        && call
            .ask("bisect", json!({"id": instance["id"], "do": "stop"}))
            .is_ok();
    let off = data["off"].as_array().map_or(0, Vec::len);
    let (say, next) = match text(&data, "state") {
        "searching" => (
            format!(
                "Round {} of about {}, {} off.",
                data["round"],
                data["rounds"],
                count(off, "mod")
            ),
            "Call launch_and_watch with close=true, then bisect_crash with step \"crashed\" or \"worked\".",
        ),
        "found" => (
            "The mod is found.".to_owned(),
            "Tell the user. Then update the mod or turn it off with manage_mods, and test with launch_and_watch.",
        ),
        "nothing" => (
            "No single mod is behind it.".to_owned(),
            "Look at memory, Java and the loader with inspect_instance, and at the logs with read_log.",
        ),
        _ => ("No search is going on.".to_owned(), ""),
    };
    data["mods_are_back"] = json!(is_over.then_some(is_back));
    data["off"] = json!((off > 0 && !is_back).then_some(off));
    data["next"] = json!(if is_over && !is_back {
        format!("Call bisect_crash with step \"stop\" first, that puts all mods back. {next}")
    } else {
        next.to_owned()
    });
    Ok(Answer { say, data })
}

pub fn manage_modranth(call: &Call) -> Result<Answer, Trouble> {
    let on = call.inputs.get("on").and_then(Value::as_bool);
    match (call.text("feature"), on) {
        (None, None) => {
            let mut answer = call.ask("features", json!({}))?;
            let features = list(&mut answer, "features");
            let on = features
                .iter()
                .filter(|feature| feature["on"] == true)
                .count();
            Ok(Answer {
                say: format!("{}, {on} on.", count(features.len(), "feature")),
                data: json!({"features": features}),
            })
        }
        (Some(feature), Some(on)) => {
            let answer = call.ask_with_consent("feature", json!({"id": feature, "on": on}))?;
            let later = answer["reload"] == true;
            Ok(Answer {
                say: format!(
                    "The feature is {}{}.",
                    if answer["on"] == true { "on" } else { "off" },
                    if later {
                        ", from the next start of the app on"
                    } else {
                        ""
                    }
                ),
                data: answer,
            })
        }
        _ => Err(bad("Name both feature and on, or none of them.".to_owned())),
    }
}
