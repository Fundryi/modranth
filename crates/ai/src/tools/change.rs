use serde_json::{Value, json};

use super::place::{self, Place};
use super::setup::still_copying;
use super::{Answer, Call, ENTRIES, bad, count, has_warning, list, local, quoted, run, text};
use crate::Trouble;

pub const UNDO: &str = "The way back: manage_mods put_back=true last=true undoes only the last change, without last all saved changes of an AI in this instance (ask the user first).";
const GONE: &str = "missing are mods that were on at the start and are not in the list any more, so they could not be put back: tell the user. A renamed file may still be off.";

pub fn manage_mods(call: &Call) -> Result<Answer, Trouble> {
    change_or_back(call, || call.instance())
}

pub fn change_or_back(
    call: &Call,
    find: impl Fn() -> Result<Value, Trouble>,
) -> Result<Answer, Trouble> {
    if call.flag("only_mods") && !call.flag("update_all") {
        return Err(bad(
            "only_mods works only together with update_all=true.".to_owned()
        ));
    }
    let last = call.flag("last");
    if last && !call.flag("put_back") {
        return Err(bad(
            "last works only together with put_back=true.".to_owned()
        ));
    }
    let only_mods = call.flag("only_mods").then_some("mod");
    let update_all = json!([{"do": "update", "all": true, "type": only_mods}]);
    let changes = call.inputs.get("changes").map(with_files).transpose()?;
    let put_back = call.flag("put_back");
    let (what, mut with) = match (changes, call.flag("update_all"), put_back) {
        (Some(changes), false, false) => ("change", json!({"changes": changes})),
        (None, true, false) => ("change", json!({"changes": update_all})),
        (None, false, true) if last => ("back", json!({"last": true})),
        (None, false, true) => ("back", json!({})),
        _ => {
            return Err(bad(
                "Name one of changes, update_all=true and put_back=true.".to_owned(),
            ));
        }
    };
    let instance = find()?;
    let apply = call.flag("apply");
    with["id"] = instance["id"].clone();
    with["apply"] = json!(apply);
    let answer = if what == "change" {
        local::change(call, with)?
    } else {
        call.ask_in_time(what, with)?
    };
    let Some(mut answer) = answer else {
        return Ok(Answer {
            say: "The app is not done yet.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Make the same call without apply: it answers when the app is done, and shows what is left to do.",
            }),
        });
    };
    if let Some(answer) = still_copying(&answer, "manage_mods") {
        return Ok(answer);
    }
    let left = list(&mut answer, "left");
    let mut changes = list(&mut answer, "changes");
    let blocked = list(&mut answer, "blocked");
    let applied = answer["applied"] == true;
    if applied {
        local::drop_old_copies(call);
    }
    let is_mod = |change: &Value| {
        !["shaderpacks/", "resourcepacks/", "saves/"]
            .iter()
            .any(|folder| text(change, "file").starts_with(folder))
    };
    let is_loss =
        |change: &Value| is_mod(change) && (change["do"] == "off" || change["do"] == "remove");
    let is_tested = |change: &Value| {
        is_mod(change) && !["freeze", "unfreeze", "note"].contains(&text(change, "do"))
    };
    let not_back = blocked
        .iter()
        .filter(|one| {
            put_back
                && apply
                && ["not back yet", "still installing"]
                    .iter()
                    .any(|why| text(one, "why").contains(why))
        })
        .count();
    let next = match (applied, changes.is_empty()) {
        _ if !left.is_empty() => Some(
            "The time for one call is over. Call manage_mods again with the same inputs and apply=true: it goes on with what is left, and what is done already comes back in blocked. Test only after that.".to_owned(),
        ),
        _ if not_back > 0 => Some(
            "Not everything is back yet. Make the same call again, it goes on with the rest.".to_owned(),
        ),
        (_, true) => None,
        (true, _) if last && answer["more"].as_u64() > Some(0) => {
            Some("The same call again goes one change further back.".to_owned())
        }
        (false, _) if last => Some(
            "Nothing is changed yet. The same call with apply=true undoes what is listed.".to_owned(),
        ),
        (true, _) if put_back || !changes.iter().any(is_tested) => None,
        (true, _) => Some(format!(
            "{} {UNDO}",
            place::last(&instance).map_or_else(
                || "Test it with launch_and_watch, in the world or on the server if it crashed there.".to_owned(),
                |place| format!("Test it with {}.{}", place.test(), place.untested()),
            )
        )),
        (false, _) if put_back => Some(format!(
            "Nothing is changed yet. This puts back every saved change of an AI in {}, last=true only the last one. If some of it is not from this task, ask the user first. Then the same with apply=true.",
            if instance["id"].is_null() {
                "the settings of the app"
            } else {
                "this instance"
            }
        )),
        (false, _) => Some(format!(
            "Nothing is changed yet.{}{} The same call with apply=true makes the listed changes.",
            if blocked.is_empty() || call.flag("update_all") {
                ""
            } else {
                " Read blocked first: never apply only the removal of a mod whose replacement is blocked. For another version of a mod use one update with file and version, not remove and add."
            },
            if changes.iter().any(is_loss) {
                " A world loses the blocks and items of a mod that is off or removed, so if it adds some, save the worlds first with manage_world do=backup."
            } else {
                ""
            }
        )),
    };
    let mut say = summary(changes.len(), blocked.len(), applied);
    if !left.is_empty() {
        say = format!(
            "{} made, {} left to do.",
            count(changes.len(), "change"),
            left.len()
        );
    }
    if not_back > 0 {
        say = format!(
            "{}{not_back} not back yet.",
            match summary(changes.len(), blocked.len() - not_back, applied) {
                nothing if nothing.starts_with("Nothing") => String::new(),
                done => format!("{done} "),
            }
        );
    }
    let more = changes.len().saturating_sub(ENTRIES);
    if more > 0 {
        changes.sort_by_key(|change| !has_warning(change));
    }
    changes.truncate(ENTRIES);
    for change in &mut changes {
        if change["from"] == change["to"] {
            change["from"].take();
            change["to"].take();
        }
    }
    Ok(Answer {
        say,
        data: json!({
            "applied": applied,
            "changes": changes,
            "more_changes": (more > 0).then_some(more),
            "blocked": blocked,
            "when": answer["when"],
            "what": answer["what"],
            "older_changes": last.then(|| answer["more"].take()),
            "left": left.iter().take(ENTRIES).collect::<Vec<_>>(),
            "next": next,
        }),
    })
}

fn with_files(changes: &Value) -> Result<Value, Trouble> {
    let mut changes = changes.clone();
    for change in changes.as_array_mut().into_iter().flatten() {
        if let Some(path) = change["path"].as_str() {
            change["path"] = json!(local::content_file(path)?);
        }
        if let Some(change) = change.as_object_mut() {
            if let Some(only_here) = change.remove("only_here") {
                change.insert("onlyHere".into(), only_here);
            }
            change.retain(|_, field| !field.is_null());
        }
    }
    Ok(changes)
}

pub fn summary(changes: usize, blocked: usize, applied: bool) -> String {
    if changes + blocked == 0 {
        return "Nothing to change.".to_owned();
    }
    format!(
        "{} {}{}.",
        count(changes, "change"),
        if applied {
            "made"
        } else {
            "possible, not made"
        },
        if blocked == 0 {
            String::new()
        } else {
            format!(", {blocked} not possible")
        }
    )
}

pub fn bisect_crash(call: &Call) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let step = call.text("step").unwrap_or_default();
    let mut with = json!({"id": instance["id"], "do": step});
    match step {
        "start" => with["place"] = json!(run::where_it_crashed(call, &instance)),
        "crashed" | "worked" => {
            with["place"] = json!(place::confirmed(&instance));
            if let Some(turn) = place::turn(&instance) {
                with["turn"] = json!(turn);
            }
        }
        _ => {}
    }
    let mut data = if step == "status" {
        call.ask("bisect", with)?
    } else if let Some(answer) = call.ask_in_time("bisect", with)? {
        answer
    } else {
        return Ok(Answer {
            say: "The app is not done switching the mods yet.".to_owned(),
            data: json!({
                "state": "working",
                "next": "Call bisect_crash with step \"status\": it answers when the app is done. Do not start the game before that.",
            }),
        });
    };
    if data["turn"].is_string() {
        place::keep_search(&instance, &data);
    }
    let is_gone = data["missing"]
        .as_array()
        .is_some_and(|all| !all.is_empty());
    let is_over = ["found", "nothing"].contains(&text(&data, "state"));
    let is_back = data["back"].take() == true;
    let off = data["off"].as_array().map_or(0, Vec::len);
    let test = place::last(&instance)
        .as_ref()
        .map_or_else(place::test_unknown, Place::test);
    let round = format!("Round {} of about {}", data["round"], data["rounds"]);
    let (say, next) = match (text(&data, "state"), text(&data, "test"), text(&data, "why")) {
        ("searching", kind, _) => (
            match kind {
                "all_off" => format!(
                    "{round}: all mods that can be off are off, to see whether one of them is behind it at all."
                ),
                "all_on" => format!(
                    "{round}: it never crashed in this search, so all mods are on again, to see whether it crashes at all."
                ),
                "without" => format!(
                    "{round}: one more check before a mod is named, all mods are on but {}.",
                    count(off, "mod")
                ),
                "with" => format!("{round}: last check, the mods of the last crash are on again."),
                _ => format!("{round}, {} off.", count(off, "mod")),
            },
            format!(
                "{}{test}, then bisect_crash with step \"crashed\" or \"worked\". starting, running and not_joined are neither.",
                if data["changed"] == true && !["without", "with"].contains(&kind) {
                    "The mods in the instance were changed during the search, so the result is checked once more at the end. "
                } else {
                    ""
                }
            ),
        ),
        ("unfinished", ..) => (
            format!(
                "{round} is not ready: switching the mods was cut off, {} off.",
                count(off, "mod")
            ),
            "Do not test it like this. When the game is closed: bisect_crash step=\"start\" goes on with this round, step=\"stop\" puts all mods back.".to_owned(),
        ),
        ("found", ..) => (
            "The mod is found: with it the game crashed, without it it ran.".to_owned(),
            format!(
                "Update it or turn it off with manage_mods, then {test}. Only that proves it."
            ),
        ),
        ("nothing", _, "never") => (
            "It did not crash once in this search, also with all mods on. No mod is named.".to_owned(),
            "The test does not reach the crash. Ask the user what he does before it crashes, and turn nothing off.".to_owned(),
        ),
        ("nothing", _, "none") => (
            "It crashes with all these mods off too, so none of them is behind it.".to_owned(),
            "Change no mods. read_log for the last error, inspect_instance for memory, Java and loader, manage_instance do=repair if the log names files of the game. Else tell the user what the log says.".to_owned(),
        ),
        ("nothing", _, "unclear" | "changed") => (
            if data["changed"] == true {
                "No mod is named: the mods in the instance were changed during the search, and the answers do not fit together."
            } else {
                "No mod is named, because the answers do not fit together: another mod crashes too, it crashes only sometimes, or an answer was wrong."
            }
            .to_owned(),
            "Turn nothing off. Tell the user, and ask whether it crashes every time. bisect_crash step=\"start\" searches again.".to_owned(),
        ),
        ("nothing", ..) => (
            "The mods that could still be the one are gone from the instance.".to_owned(),
            "Start the search again if it still crashes.".to_owned(),
        ),
        ("not_back", ..) => (
            format!(
                "{}, but not everything is back: {} off.",
                if data["culprit"].is_string() {
                    "The mod is found"
                } else {
                    "The search is over"
                },
                count(off, "mod")
            ),
            "bisect_crash step=\"stop\" puts them back.".to_owned(),
        ),
        _ if step == "stop" && is_gone => (
            "The search is over. All mods that are still there are back.".to_owned(),
            String::new(),
        ),
        _ if step == "stop" => ("The search is over. All mods are back.".to_owned(), String::new()),
        _ => ("No search is going on.".to_owned(), String::new()),
    };
    let next = if is_gone {
        format!("{next} {GONE}").trim_start().to_owned()
    } else {
        next
    };
    for only_for_us in ["test", "why", "place", "turn", "changed"] {
        data[only_for_us] = Value::Null;
    }
    data["mods_are_back"] = json!(is_over.then_some(is_back && !is_gone));
    data["off"] = json!((off > 0 && !is_back).then_some(off));
    data["next"] = json!(if is_over && !is_back {
        format!("Call bisect_crash with step \"stop\" first, that puts all mods back. {next}")
    } else {
        next
    });
    Ok(Answer { say, data })
}

pub fn manage_modranth(call: &Call) -> Result<Answer, Trouble> {
    let on = call.inputs.get("on").and_then(Value::as_bool);
    if let (Some(feature), Some(option), Some(value), None) = (
        call.text("feature"),
        call.text("option"),
        call.text("value"),
        on,
    ) {
        let with = json!({"id": feature, "option": option, "value": value});
        let data = call.ask_with_consent("feature", with)?;
        return Ok(Answer {
            say: format!(
                "{} is {}{}.",
                quoted(option),
                quoted(value),
                if data["reload"] == true {
                    ", from the next start of the app on"
                } else {
                    " now"
                }
            ),
            data,
        });
    }
    if call.text("option").or(call.text("value")).is_some() {
        return Err(bad(
            "An option needs feature, option and value, without on.".to_owned(),
        ));
    }
    match (call.text("feature"), on) {
        (Some(feature), None) => {
            let mut answer = call.ask("features", json!({}))?;
            let found = list(&mut answer, "features")
                .into_iter()
                .find(|one| one["id"] == feature);
            let found = found.ok_or_else(|| {
                Trouble::new(
                    "NOT_FOUND",
                    format!(
                        "There is no feature {}. Without inputs: the list.",
                        quoted(feature)
                    ),
                )
            })?;
            Ok(Answer {
                say: format!("The feature {}.", quoted(text(&found, "name"))),
                data: found,
            })
        }
        (None, None) => {
            let mut answer = call.ask("features", json!({}))?;
            let mut features = list(&mut answer, "features");
            for feature in &mut features {
                feature["options"] = list(feature, "options")
                    .iter()
                    .map(|option| option["id"].clone())
                    .collect();
            }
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
        (None, Some(_)) => Err(bad("Name the feature too.".to_owned())),
    }
}
