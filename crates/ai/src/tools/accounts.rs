use serde_json::{Value, json};

use super::{Answer, Call, bad, count, list, quoted, text};
use crate::Trouble;

const LOOK: &str = "manage_account do=status";

pub fn manage_account(call: &Call) -> Result<Answer, Trouble> {
    let service = call.text("service").unwrap_or("minecraft");
    let what = call.text("do").unwrap_or_default();
    let with = json!({"service": service});
    match what {
        "sign_in" => sign_in(call, service, with),
        "switch" | "sign_out" => change(call, service, what == "switch"),
        _ => {
            let answer = call.ask("accounts", with)?;
            Ok(state(service, answer, String::new()))
        }
    }
}

fn shown(service: &str) -> &'static str {
    if service == "modrinth" {
        "Modrinth"
    } else {
        "Minecraft"
    }
}

fn sign_in(call: &Call, service: &str, with: Value) -> Result<Answer, Trouble> {
    call.ask_with_consent("signIn", with)?;
    Ok(Answer {
        say: format!(
            "The app has opened {} to sign in to {}.",
            if service == "modrinth" {
                "the browser"
            } else {
                "a window"
            },
            shown(service)
        ),
        data: json!({
            "state": "open",
            "next": format!(
                "The user signs in there himself, within 10 minutes. Never ask for a password or code. Do not wait in a loop: when he says that he is done, {LOOK} service={service} shows how it went."
            ),
        }),
    })
}

fn change(call: &Call, service: &str, switch: bool) -> Result<Answer, Trouble> {
    let mut known = call.ask("accounts", json!({"service": service}))?;
    let accounts = list(&mut known, "accounts");
    let account = named(call, &accounts)?;
    let name = quoted(text(&account, "name"));
    if switch && account["active"] == true {
        known["accounts"] = json!(accounts);
        return Ok(state(
            service,
            known,
            format!("{name} is the active account already. "),
        ));
    }
    let what = if switch { "switchAccount" } else { "signOut" };
    let mut answer =
        call.ask_with_consent(what, json!({"service": service, "id": account["id"]}))?;
    answer["reachable"] = Value::Null;
    let done = if switch {
        format!("{name} is the active account now. ")
    } else {
        format!("{name} is signed out. ")
    };
    let reloads = answer["reload"].take() == true;
    let mut answer = state(service, answer, done);
    if reloads {
        answer.data["next"] = json!(
            "The page of the app loads again now. Wait some seconds before the next call. The app may ask the user again whether an AI may work in an instance."
        );
    }
    Ok(answer)
}

fn named(call: &Call, accounts: &[Value]) -> Result<Value, Trouble> {
    let choice = || {
        let names: Vec<String> = accounts
            .iter()
            .map(|one| format!("{} (id {})", quoted(text(one, "name")), text(one, "id")))
            .collect();
        if names.is_empty() {
            "No account is signed in.".to_owned()
        } else {
            format!("There are: {}.", names.join(", "))
        }
    };
    let Some(wanted) = call.text("account") else {
        return Err(bad(format!("Name the account. {}", choice())));
    };
    let found: Vec<&Value> = accounts
        .iter()
        .filter(|one| {
            one["id"] == wanted || text(one, "name").to_lowercase() == wanted.to_lowercase()
        })
        .collect();
    match found[..] {
        [only] => Ok(only.clone()),
        _ => Err(Trouble::new(
            "NOT_FOUND",
            format!(
                "{} account fits {}. {}",
                if found.is_empty() {
                    "No"
                } else {
                    "More than one"
                },
                quoted(wanted),
                choice()
            ),
        )),
    }
}

fn state(service: &str, mut answer: Value, done: String) -> Answer {
    let accounts: Vec<Value> = list(&mut answer, "accounts")
        .iter()
        .map(|one| {
            json!({
                "id": one["id"],
                "name": one["name"],
                "active": (one["active"] == true).then_some(true),
                "expired": (one["expired"] == true).then_some(true),
            })
        })
        .collect();
    let active = accounts.iter().find(|one| one["active"] == true);
    let is_expired = active.is_some_and(|one| one["expired"] == true);
    let signing_in = answer["signingIn"] == true;
    let service_name = shown(service);
    let unreachable = answer["reachable"] == false;
    let mut say = format!(
        "{done}{} for {service_name}.",
        count(accounts.len(), "account")
    );
    if unreachable {
        say.push_str(&format!(
            " The servers for signing in to {service_name} do not answer."
        ));
    }
    if is_expired {
        say.push_str(" The saved login of the active account is out of date.");
    }
    let next = if signing_in {
        "Signing in is not finished: the user goes on in the window that is open for it.".to_owned()
    } else if unreachable {
        "Signing in again does not help now. Ask the user to check his internet, a firewall or VPN, and to try later.".to_owned()
    } else if accounts.is_empty() {
        format!("Offer the user manage_account do=sign_in service={service}.")
    } else if is_expired {
        format!(
            "The app renews it by itself when it needs it. Only if that fails: manage_account do=sign_in service={service}."
        )
    } else if active.is_none() {
        "No account is active: ask the user which one, then manage_account do=switch.".to_owned()
    } else {
        String::new()
    };
    Answer {
        say,
        data: json!({
            "reachable": answer["reachable"],
            "signing_in": signing_in.then_some(true),
            "last_sign_in": answer["lastSignIn"],
            "accounts": accounts,
            "next": next,
        }),
    }
}
