use std::ffi::{CStr, OsStr, OsString, c_char, c_int};
use std::fs::{self, OpenOptions, Permissions};
use std::io::{self, Read, Write};
use std::net::Shutdown;
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::os::unix::process::{CommandExt, parent_id};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use crate::{
    AI_FOLDER, BUNDLE_FILE, FromPage, Guest, HELPER_ARG, Keys, Outcome, PROGRAM_FILE, Place,
    SELF_UPDATE_COMMAND, SELF_UPDATE_DELAY, SkipReason, ai_answer, ai_is_on, answered, door_file,
    from_page, is_for_hook, log_start, log_step, page_restarted, safe_start_requested,
    self_update_is_due, serve, turn_ai,
};

const SOCKET_FILE: &str = "socket";
const PAUSE_AFTER_FAILED_ACCEPT: Duration = Duration::from_secs(1);

static ACTIVE_PID: AtomicU32 = AtomicU32::new(0);
static DOOR: Mutex<Option<Door>> = Mutex::new(None);

struct Door {
    keys: Arc<Keys>,
    guests: Vec<Arc<UnixStream>>,
}

struct Visit {
    stream: Arc<UnixStream>,
    until: Instant,
}

impl Visit {
    fn time_left(&self) -> io::Result<Option<Duration>> {
        let left = self.until.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(io::ErrorKind::TimedOut.into());
        }
        Ok(Some(left))
    }
}

impl Guest for Visit {
    fn give_up_after(&mut self, limit: Duration) {
        self.until = Instant::now() + limit;
    }
}

impl Read for Visit {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        self.stream.set_read_timeout(self.time_left()?)?;
        (&*self.stream).read(buffer)
    }
}

impl Write for Visit {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.stream.set_write_timeout(self.time_left()?)?;
        (&*self.stream).write(bytes)
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

pub fn is_active() -> bool {
    ACTIVE_PID.load(Ordering::Acquire) == std::process::id()
}

#[allow(clippy::missing_safety_doc)]
pub unsafe fn start_in_app(
    folder: fn() -> Option<&'static Path>,
    library: &str,
    image: &OsStr,
    argc: c_int,
    argv: *const *const c_char,
) -> Option<Outcome> {
    let arguments = 1..usize::try_from(argc).unwrap_or(0);
    let is_helper = arguments.clone().any(|i| unsafe {
        let argument = *argv.add(i);
        !argument.is_null() && CStr::from_ptr(argument).to_bytes() == HELPER_ARG.as_bytes()
    });
    if is_helper {
        return None;
    }
    let folder = folder();
    let outcome = if safe_start_requested(folder) {
        Outcome::Skipped(SkipReason::SafeStart)
    } else {
        ACTIVE_PID.store(std::process::id(), Ordering::Release);
        Outcome::Loaded
    };
    log_start(
        folder,
        library,
        Some(parent_id()),
        &image.to_string_lossy(),
        !arguments.is_empty(),
        outcome,
    );
    Some(outcome)
}

pub fn read_script(folder: Option<&Path>, library: &str, version: &str) -> Option<String> {
    let source = std::fs::read(folder?.join(BUNDLE_FILE)).ok()?;
    let source = String::from_utf8(source).ok()?;
    if !is_for_hook(&source, version) {
        let text = "script skipped: it belongs to another version of Modranth";
        log_step(folder, library, text);
        return None;
    }
    Some(source)
}

pub fn is_app_page(address: &[u8]) -> bool {
    address
        .strip_prefix(b"tauri://localhost")
        .is_some_and(|rest| matches!(rest, [] | [b'/' | b'?' | b'#', ..]))
}

pub fn begin_self_update(
    folder: Option<&'static Path>,
    library: &'static str,
    kept_variables: &[&'static str],
    load_script: impl FnOnce() + Send + 'static,
) {
    let Some(folder) = folder.filter(|folder| self_update_is_due(folder)) else {
        return;
    };
    let environment: Vec<(&str, OsString)> = kept_variables
        .iter()
        .filter_map(|&name| Some((name, std::env::var_os(name)?)))
        .collect();
    let _ = thread::Builder::new().spawn(move || {
        thread::sleep(SELF_UPDATE_DELAY);
        load_script();
        if !self_update_is_due(folder) {
            return;
        }
        match start(&folder.join(PROGRAM_FILE), environment) {
            Ok(mut program) => {
                log_step(Some(folder), library, "self_update started");
                let _ = program.wait();
            }
            Err(error) => {
                log_step(
                    Some(folder),
                    library,
                    &format!("self_update failed: {error}"),
                );
            }
        }
    });
}

fn start(program: &Path, environment: Vec<(&str, OsString)>) -> io::Result<Child> {
    Command::new(program)
        .arg(SELF_UPDATE_COMMAND)
        .env_clear()
        .envs(environment)
        .current_dir("/")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
}

pub fn ai_message(folder: &Path, library: &str, message: &str, run_in_page: fn(&str)) {
    let open = || {
        open_door(folder, run_in_page)
            .inspect_err(|error| {
                log_step(Some(folder), library, &format!("ai door failed: {error}"));
                close_door(folder);
            })
            .is_ok()
    };
    match from_page(message) {
        Some(FromPage::Open) if ai_is_on(folder) => {
            open();
        }
        Some(FromPage::Open) => {
            close_door(folder);
            run_in_page(&ai_answer(false));
        }
        Some(FromPage::Turn(true)) => {
            let on = turn_ai(folder, true) && open();
            if !on {
                turn_ai(folder, false);
            }
            run_in_page(&ai_answer(on));
        }
        Some(FromPage::Turn(false)) => {
            let on = turn_ai(folder, false);
            close_door(folder);
            run_in_page(&ai_answer(on));
        }
        Some(FromPage::Answer(ticket, answer)) => answered(ticket, answer),
        None => {}
    }
}

fn door() -> MutexGuard<'static, Option<Door>> {
    DOOR.lock().unwrap_or_else(PoisonError::into_inner)
}

fn socket_file(folder: &Path) -> PathBuf {
    folder.join(AI_FOLDER).join(SOCKET_FILE)
}

fn open_door(folder: &Path, run_in_page: fn(&str)) -> io::Result<()> {
    page_restarted();
    let mut door = door();
    if door.is_none() {
        *door = Some(listen(folder, run_in_page)?);
    }
    Ok(())
}

fn listen(folder: &Path, run_in_page: fn(&str)) -> io::Result<Door> {
    let socket = socket_file(folder);
    let file = door_file(folder);
    fs::set_permissions(folder.join(AI_FOLDER), Permissions::from_mode(0o700))?;
    let _ = fs::remove_file(&file);
    let _ = fs::remove_file(&socket);
    let listener = UnixListener::bind(&socket)?;
    fs::set_permissions(&socket, Permissions::from_mode(0o600))?;
    let keys = Arc::new(Keys::new());
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&file)?
        .write_all(keys.door_text(&socket.display().to_string()).as_bytes())?;
    let door = Door {
        keys: Arc::clone(&keys),
        guests: Vec::new(),
    };
    thread::Builder::new().spawn(move || welcome(&listener, &keys, run_in_page))?;
    Ok(door)
}

fn welcome(listener: &UnixListener, keys: &Arc<Keys>, run_in_page: fn(&str)) {
    for guest in listener.incoming() {
        let mut door = door();
        let Some(open) = door.as_mut().filter(|door| Arc::ptr_eq(&door.keys, keys)) else {
            return;
        };
        let Ok(guest) = guest else {
            drop(door);
            thread::sleep(PAUSE_AFTER_FAILED_ACCEPT);
            continue;
        };
        let Some(place) = Place::take() else {
            continue;
        };
        let guest = Arc::new(guest);
        open.guests.push(Arc::clone(&guest));
        let keys = Arc::clone(keys);
        let served = thread::Builder::new().spawn(move || {
            let visit = Visit {
                stream: Arc::clone(&guest),
                until: Instant::now(),
            };
            serve(visit, place, &keys, &run_in_page);
            if let Some(open) = self::door().as_mut() {
                open.guests.retain(|one| !Arc::ptr_eq(one, &guest));
            }
        });
        if served.is_err() {
            open.guests.pop();
        }
    }
}

fn close_door(folder: &Path) {
    let open = door().take();
    let _ = fs::remove_file(door_file(folder));
    let socket = socket_file(folder);
    if let Some(open) = open {
        let _ = UnixStream::connect(&socket);
        for guest in open.guests {
            let _ = guest.shutdown(Shutdown::Both);
        }
    }
    let _ = fs::remove_file(socket);
    page_restarted();
}
