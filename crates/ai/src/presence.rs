use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use hook_core::{ai_is_on, door_file, why_door_failed};
use rmcp::model::Implementation;
use serde_json::{Value, json};

use crate::tools::{CALLER, TERMINAL};
use crate::{Host, door};

const LOOK_EVERY: Duration = Duration::from_secs(5);
const SAY_EVERY: Duration = Duration::from_secs(20);
const SAY_LIMIT: Duration = Duration::from_secs(3);
const LONGEST_NAME: usize = 100;

#[derive(Clone, Default, PartialEq)]
struct Program {
    name: String,
    title: String,
}

static PROGRAM: Mutex<Option<Program>> = Mutex::new(None);

fn program() -> MutexGuard<'static, Option<Program>> {
    PROGRAM.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn note_program(client: Option<Implementation>) {
    let Some(client) = client else {
        return;
    };
    let cut = |text: String| text.chars().take(LONGEST_NAME).collect();
    *program() = Some(Program {
        name: cut(client.name),
        title: cut(client.title.unwrap_or_default()),
    });
}

pub fn who() -> Value {
    let Some(id) = CALLER.get() else {
        return json!(TERMINAL);
    };
    let Program { name, title } = program().clone().unwrap_or_default();
    json!({"id": id, "name": name, "title": title})
}

pub async fn stay(host: Arc<dyn Host>) {
    let mut said = None;
    loop {
        if let Some(door) = open_door(host.home()) {
            let now = (door, program().clone());
            let is_news = said.as_ref().is_none_or(|(before, at): &(_, Instant)| {
                *before != now || at.elapsed() >= SAY_EVERY
            });
            if is_news {
                let host = host.clone();
                let _ = tokio::task::spawn_blocking(move || say(&*host, "here")).await;
                said = Some((now, Instant::now()));
            }
        }
        tokio::time::sleep(LOOK_EVERY).await;
    }
}

pub fn leave(host: &dyn Host) {
    say(host, "left");
}

fn open_door(home: &Path) -> Option<String> {
    let door = ai_is_on(home).then(|| fs::read_to_string(door_file(home)))?;
    door.ok().filter(|door| why_door_failed(door).is_none())
}

fn say(host: &dyn Host, what: &str) {
    let begin = Instant::now();
    let is_wanted = || begin.elapsed() < SAY_LIMIT;
    if let Ok(door) = door::enter(host.home(), host.version(), &is_wanted) {
        let _ = door::ask(door, host.version(), what, json!({}), &is_wanted);
    }
}
