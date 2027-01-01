use std::fs;
use std::io::{self, Read, Write};
use std::path::Path;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use hook_core::{BUNDLE_FILE, ai_is_on, door_file, why_door_failed};
use serde_json::{Value, json};

use crate::{Trouble, presence};

const QUESTION_LIMIT: usize = 64 * 1024;
const GREETING_LIMIT: Duration = Duration::from_secs(2);
const ANSWER_LIMIT: usize = 8 * 1024 * 1024;
const LOGS_AT_ONCE: usize = 4;
const WANTED_CHECK: Duration = Duration::from_millis(100);

#[cfg(windows)]
pub type Connection = fs::File;
#[cfg(unix)]
pub type Connection = std::os::unix::net::UnixStream;

static SAME_VERSION: Mutex<String> = Mutex::new(String::new());

fn other_version(app: &Value, version: &str) -> Trouble {
    let app = app.as_str().unwrap_or("of another version");
    Trouble::new(
        "OTHER_VERSION",
        format!(
            "Modranth {app} still runs in the Modrinth App, but this MCP server is {version}, so nothing was done. Ask the user to close the Modrinth App completely and start it again."
        ),
    )
}

pub fn ask(
    mut door: Connection,
    version: &str,
    what: &str,
    with: Value,
    is_wanted: &dyn Fn() -> bool,
) -> Result<Option<Value>, Trouble> {
    let question =
        json!({"do": what, "with": with, "modranth": version, "who": presence::who()}).to_string();
    if question.len() >= QUESTION_LIMIT {
        return Err(Trouble::new(
            "BAD_REQUEST",
            "This is too much for one request. Split it into smaller ones.",
        ));
    }
    let limit = if what == "evidence" {
        LOGS_AT_ONCE * ANSWER_LIMIT
    } else {
        ANSWER_LIMIT
    };
    door.write_all(format!("{question}\n").as_bytes())
        .map_err(|_| closed())?;
    let mut answer = Vec::new();
    loop {
        if read_some(&mut door, &mut answer, WANTED_CHECK).is_err() {
            return Err(Trouble::new(
                "LOST",
                "The Modrinth App closed before it answered. A change may have happened: look before you repeat it.",
            ));
        }
        if answer.ends_with(b"\n") {
            break;
        }
        if answer.len() > limit {
            return Err(Trouble::new(
                "APP_ERROR",
                format!(
                    "The answer of the Modrinth App is larger than {} MB, so it was not read. Ask for less in one call. If this was a change, look first whether it is there.",
                    limit / 1024 / 1024
                ),
            ));
        }
        if !is_wanted() {
            return Ok(None);
        }
    }
    let mut answer: Value = serde_json::from_slice(&answer).map_err(|_| unreadable())?;
    if let Some(error) = answer.get("error") {
        let text = |key| error.get(key).and_then(Value::as_str);
        return Err(Trouble::new(
            text("code").unwrap_or("APP_ERROR"),
            text("message").unwrap_or("The Modrinth App reported an error without a text."),
        ));
    }
    let answer = answer.get_mut("ok").map(Value::take);
    answer
        .filter(Value::is_object)
        .ok_or_else(unreadable)
        .map(Some)
}

pub fn enter(
    home: &Path,
    version: &str,
    is_wanted: &dyn Fn() -> bool,
) -> Result<Connection, Trouble> {
    let same = || SAME_VERSION.lock().unwrap_or_else(PoisonError::into_inner);
    let door = fs::read_to_string(door_file(home)).unwrap_or_default();
    if *same() != door {
        let first = knock(home, is_wanted)?;
        let hello = ask(first, version, "hello", json!({}), is_wanted)?.ok_or_else(closed)?;
        if hello["modranth"] != version {
            return Err(other_version(&hello["modranth"], version));
        }
        *same() = door;
    }
    knock(home, is_wanted)
}

fn knock(home: &Path, is_wanted: &dyn Fn() -> bool) -> Result<Connection, Trouble> {
    if !ai_is_on(home) {
        return Err(if home.join(BUNDLE_FILE).exists() {
            Trouble::new(
                "SWITCHED_OFF",
                "The MCP server is switched off in the Modrinth App. Only the user can switch it on there: open the Modranth page and switch on \"Turn on the MCP server\".",
            )
        } else {
            Trouble::new(
                "NOT_INSTALLED",
                "Modranth is not installed on this computer. The user gets it from https://github.com/Fundryi/modranth/releases.",
            )
        });
    }
    let door = fs::read_to_string(door_file(home)).map_err(|_| closed())?;
    if let Some(why) = why_door_failed(&door) {
        return Err(Trouble::new(
            "DOOR_FAILED",
            format!(
                "The MCP server is switched on, but it could not start in the Modrinth App: {why}. Call status, it says what to do."
            ),
        ));
    }
    let mut lines = door.split_inclusive('\n');
    let (Some(address), Some(secret), Some(greeting)) = (lines.next(), lines.next(), lines.next())
    else {
        return Err(closed());
    };
    let mut door = open(address.trim_end(), is_wanted).map_err(|_| closed())?;
    let until = Instant::now() + GREETING_LIMIT;
    let mut greeted = Vec::new();
    while greeted != greeting.as_bytes() {
        read_some(&mut door, &mut greeted, WANTED_CHECK).map_err(|_| closed())?;
        let is_late = Instant::now() >= until || !is_wanted();
        if is_late && greeted != greeting.as_bytes() || !greeting.as_bytes().starts_with(&greeted) {
            return Err(closed());
        }
    }
    door.write_all(secret.as_bytes()).map_err(|_| closed())?;
    Ok(door)
}

fn read_some(door: &mut Connection, read: &mut Vec<u8>, limit: Duration) -> io::Result<()> {
    let mut part = [0; 16 * 1024];
    match read_within(door, &mut part, limit)? {
        Some(0) => Err(io::ErrorKind::UnexpectedEof.into()),
        Some(length) => {
            read.extend_from_slice(&part[..length]);
            Ok(())
        }
        None => Ok(()),
    }
}

#[cfg(windows)]
fn open(address: &str, is_wanted: &dyn Fn() -> bool) -> io::Result<Connection> {
    use std::os::windows::fs::OpenOptionsExt;
    use std::thread::sleep;

    const PIPE_BUSY: i32 = 231;
    const ANONYMOUS: u32 = 0;
    const TRIES: usize = 40;
    const PAUSE: Duration = Duration::from_millis(50);

    let mut options = fs::OpenOptions::new();
    options.read(true).write(true).security_qos_flags(ANONYMOUS);
    for _ in 0..TRIES {
        match options.open(address) {
            Err(error) if error.raw_os_error() == Some(PIPE_BUSY) && is_wanted() => {
                sleep(PAUSE);
            }
            opened => return opened,
        }
    }
    options.open(address)
}

#[cfg(windows)]
fn read_within(
    door: &mut Connection,
    part: &mut [u8],
    limit: Duration,
) -> io::Result<Option<usize>> {
    use std::os::windows::io::AsRawHandle;
    use std::ptr::null_mut;
    use std::thread::sleep;

    use windows_sys::Win32::System::Pipes::PeekNamedPipe;

    const PAUSE: Duration = Duration::from_millis(5);

    let until = Instant::now() + limit;
    loop {
        let mut arrived = 0;
        let pipe = door.as_raw_handle();
        let is_there =
            unsafe { PeekNamedPipe(pipe, null_mut(), 0, null_mut(), &mut arrived, null_mut()) };
        if is_there == 0 {
            return Err(io::Error::last_os_error());
        }
        if arrived > 0 {
            return door.read(part).map(Some);
        }
        if Instant::now() >= until {
            return Ok(None);
        }
        sleep(PAUSE);
    }
}

#[cfg(unix)]
fn read_within(
    door: &mut Connection,
    part: &mut [u8],
    limit: Duration,
) -> io::Result<Option<usize>> {
    use io::ErrorKind::{Interrupted, TimedOut, WouldBlock};

    door.set_read_timeout(Some(limit.max(Duration::from_millis(1))))?;
    match door.read(part) {
        Ok(length) => Ok(Some(length)),
        Err(error) if matches!(error.kind(), Interrupted | TimedOut | WouldBlock) => Ok(None),
        Err(error) => Err(error),
    }
}

#[cfg(unix)]
fn open(address: &str, _: &dyn Fn() -> bool) -> io::Result<Connection> {
    Connection::connect(address)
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
