use serde_json::{Value, json};

use super::setup::refuse_unused;
use super::{Answer, Call, bad, count, list, quoted, text};
use crate::Trouble;

const SHOWS_FIRST: [&str; 3] = ["add", "edit", "remove"];

pub fn manage_servers(call: &Call) -> Result<Answer, Trouble> {
    let what = call.text("do").unwrap_or_default();
    let used: &[&str] = match what {
        "check" | "remove" => &["instance", "server"],
        "add" => &["instance", "name", "address"],
        "edit" => &["instance", "server", "name", "address"],
        _ => &["instance"],
    };
    let is_change = SHOWS_FIRST.contains(&what);
    refuse_unused(call, what, used, is_change)?;
    if let Some(missing) = used
        .iter()
        .find(|name| what != "edit" && call.text(name).is_none())
    {
        return Err(bad(format!("do={what} needs \"{missing}\".")));
    }
    let id = call.instance()?["id"].take();
    let server = call.text("server");
    match what {
        "check" => check(call, json!({"id": id, "server": server})),
        _ if is_change => {
            let (name, address) = (call.text("name"), call.text("address"));
            if what == "edit" && (server.is_none() || name.or(address).is_none()) {
                return Err(bad(
                    "do=edit needs server, and a new name or address.".to_owned()
                ));
            }
            let with =
                json!({"id": id, "do": what, "server": server, "name": name, "address": address});
            let shown = quoted(server.or(name).unwrap_or_default());
            call.change("server", with, |applied| {
                let done = match what {
                    "add" => "added",
                    "edit" => "changed",
                    _ => "removed",
                };
                let be = if applied { "is" } else { "would be" };
                format!("The server {shown} {be} {done}.")
            })
        }
        _ => {
            let mut found = call.ask("servers", json!({"id": id}))?;
            let servers = list(&mut found, "servers");
            Ok(Answer {
                say: format!("{} in the list.", count(servers.len(), "server")),
                data: json!({"servers": servers}),
            })
        }
    }
}

fn check(call: &Call, with: Value) -> Result<Answer, Trouble> {
    let shown = quoted(text(&with, "server"));
    let data = call
        .ask_in_time("serverStatus", with)?
        .ok_or_else(super::too_slow)?;
    Ok(Answer {
        say: if data["online"] == true {
            format!("The server {shown} is online.")
        } else {
            format!("The server {shown} does not answer. It may be off, or the address is wrong.")
        },
        data,
    })
}
