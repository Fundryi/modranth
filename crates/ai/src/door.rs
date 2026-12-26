use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::Path;
use std::time::Duration;

use hook_core::{BUNDLE_FILE, ai_is_on, door_file};
use serde_json::{Value, json};

use crate::Trouble;

const QUESTION_LIMIT: usize = 64 * 1024;
const GREETING_LIMIT: Duration = Duration::from_secs(2);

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
                "The AI helper is switched off. Only the user can switch it on: in the Modrinth App, page \"Modranth\", then \"Modranth itself\", the switch \"Let an AI program help\".",
            )
        } else {
            Trouble::new(
                "NOT_INSTALLED",
                "Modranth is not installed on this computer. The user gets it from https://github.com/Fundryi/modranth/releases.",
            )
        });
    }
    let door = fs::read_to_string(door_file(home)).map_err(|_| closed())?;
    let mut lines = door.split_inclusive('\n');
    let (Some(address), Some(secret), Some(greeting)) = (lines.next(), lines.next(), lines.next())
    else {
        return Err(closed());
    };
    let mut door = open(address.trim_end()).map_err(|_| closed())?;
    let mut greeted = vec![0; greeting.len()];
    read_greeting(&mut door, &mut greeted).map_err(|_| closed())?;
    if greeted != greeting.as_bytes() {
        return Err(closed());
    }
    door.write_all(secret.as_bytes()).map_err(|_| closed())?;
    Ok(BufReader::new(door))
}

#[cfg(windows)]
fn open(address: &str) -> io::Result<fs::File> {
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
            Err(error) if error.raw_os_error() == Some(PIPE_BUSY) => sleep(PAUSE),
            opened => return opened,
        }
    }
    options.open(address)
}

#[cfg(windows)]
fn read_greeting(door: &mut fs::File, greeting: &mut [u8]) -> io::Result<()> {
    use std::os::windows::io::AsRawHandle;
    use std::ptr::null_mut;
    use std::thread::sleep;
    use std::time::Instant;

    use windows_sys::Win32::System::Pipes::PeekNamedPipe;

    const PAUSE: Duration = Duration::from_millis(1);

    let until = Instant::now() + GREETING_LIMIT;
    loop {
        let mut arrived = 0;
        let pipe = door.as_raw_handle();
        let is_there =
            unsafe { PeekNamedPipe(pipe, null_mut(), 0, null_mut(), &mut arrived, null_mut()) };
        if is_there == 0 {
            return Err(io::Error::last_os_error());
        }
        if arrived as usize >= greeting.len() {
            return door.read_exact(greeting);
        }
        if Instant::now() >= until {
            return Err(io::ErrorKind::TimedOut.into());
        }
        sleep(PAUSE);
    }
}

#[cfg(unix)]
fn read_greeting(door: &mut std::os::unix::net::UnixStream, greeting: &mut [u8]) -> io::Result<()> {
    door.set_read_timeout(Some(GREETING_LIMIT))?;
    door.read_exact(greeting)?;
    door.set_read_timeout(None)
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
