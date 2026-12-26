use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::Path;

use hook_core::{BUNDLE_FILE, ai_is_on, door_file};
use serde_json::{Value, json};

use crate::Trouble;

const QUESTION_LIMIT: usize = 64 * 1024;

pub fn ask(home: &Path, what: &str, with: Value) -> Result<Value, Trouble> {
    let question = json!({"do": what, "with": with}).to_string();
    if question.len() >= QUESTION_LIMIT {
        return Err(Trouble::new(
            "BAD_REQUEST",
            "This is too much for one request. Split it into smaller ones.",
        ));
    }
    let mut door = enter(home)?;
    door.get_mut()
        .write_all(format!("{question}\n").as_bytes())
        .map_err(|_| closed())?;
    let mut answer = String::new();
    if door.read_line(&mut answer).is_err() || !answer.ends_with('\n') {
        return Err(Trouble::new(
            "LOST",
            "The Modrinth App closed before it answered. A change may have happened: look before you repeat it.",
        ));
    }
    let mut answer: Value = serde_json::from_str(&answer).map_err(|_| unreadable())?;
    if let Some(error) = answer.get("error") {
        let text = |key| error.get(key).and_then(Value::as_str);
        return Err(Trouble::new(
            text("code").unwrap_or("APP_ERROR"),
            text("message").unwrap_or("The Modrinth App reported an error without a text."),
        ));
    }
    answer.get_mut("ok").map(Value::take).ok_or_else(unreadable)
}

fn enter(home: &Path) -> Result<BufReader<impl Read + Write + use<>>, Trouble> {
    if !ai_is_on(home) {
        return Err(if home.join(BUNDLE_FILE).exists() {
            Trouble::new(
                "SWITCHED_OFF",
                "The AI helper is switched off. Only the user can switch it on: in the Modrinth App, page \"Modranth\", \"Modranth itself\", \"AI helper\".",
            )
        } else {
            Trouble::new(
                "NOT_INSTALLED",
                "Modranth is not installed on this computer. The user gets it from https://github.com/Fundryi/modranth/releases.",
            )
        });
    }
    let door = fs::read_to_string(door_file(home)).map_err(|_| closed())?;
    let (address, secret) = door.split_once('\n').ok_or_else(closed)?;
    let mut door = open(address.trim_end()).map_err(|_| closed())?;
    door.write_all(format!("{}\n", secret.trim_end()).as_bytes())
        .map_err(|_| closed())?;
    Ok(BufReader::new(door))
}

#[cfg(windows)]
fn open(address: &str) -> io::Result<fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    use std::thread::sleep;
    use std::time::Duration;

    const PIPE_BUSY: i32 = 231;
    const IDENTIFY_ONLY: u32 = 0x0001_0000;
    const TRIES: usize = 40;
    const PAUSE: Duration = Duration::from_millis(50);

    let mut options = fs::OpenOptions::new();
    options
        .read(true)
        .write(true)
        .security_qos_flags(IDENTIFY_ONLY);
    for _ in 0..TRIES {
        match options.open(address) {
            Err(error) if error.raw_os_error() == Some(PIPE_BUSY) => sleep(PAUSE),
            opened => return opened,
        }
    }
    options.open(address)
}

#[cfg(unix)]
fn open(address: &str) -> io::Result<std::os::unix::net::UnixStream> {
    std::os::unix::net::UnixStream::connect(address)
}

fn closed() -> Trouble {
    Trouble::new(
        "APP_CLOSED",
        "The Modrinth App is not open, or it runs without Modranth. Call status with open_app=true to start it.",
    )
}

fn unreadable() -> Trouble {
    Trouble::new(
        "APP_ERROR",
        "The Modrinth App gave an answer that this version of Modranth cannot read.",
    )
}
