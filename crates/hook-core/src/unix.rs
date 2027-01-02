use std::ffi::{CStr, OsStr, OsString, c_char, c_int, c_void};
use std::fs::{self, DirBuilder, OpenOptions, Permissions};
use std::io::{self, Read, Write};
use std::net::Shutdown;
use std::os::fd::AsRawFd;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::os::unix::net::{SocketAddr, UnixListener, UnixStream};
use std::os::unix::process::{CommandExt, parent_id};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use crate::{
    AI_FOLDER, BUNDLE_FILE, Guest, HELPER_ARG, JOB_COMMAND, Keys, Outcome, PROGRAM_FILE, Place,
    SELF_UPDATE_COMMAND, auto_update_answer, decide, door_file, from_page, guard, heard, heard_job,
    is_for_hook, job_from_page, log_start, log_step, new_secret, page_opened, page_restarted,
    serve, set_auto_update, start_in_spite_of_an_update,
};

const SOCKET_FILE: &str = "socket";
const SHORT_FOLDER: &str = "modranth-";
pub const JOB_VARIABLES: [&str; 17] = [
    "HOME",
    "PATH",
    "LANG",
    "TMPDIR",
    "XDG_DATA_HOME",
    "XDG_CONFIG_HOME",
    "XDG_DATA_DIRS",
    "XDG_CONFIG_DIRS",
    "XDG_CURRENT_DESKTOP",
    "https_proxy",
    "HTTPS_PROXY",
    "all_proxy",
    "ALL_PROXY",
    "no_proxy",
    "NO_PROXY",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
];
const PAUSE_AFTER_FAILED_ACCEPT: Duration = Duration::from_secs(1);

static ACTIVE_PID: AtomicU32 = AtomicU32::new(0);
static DOOR: Mutex<Option<Door>> = Mutex::new(None);
static SCRIPT: OnceLock<Option<String>> = OnceLock::new();

unsafe extern "C" {
    fn recv(socket: c_int, buffer: *mut c_void, length: usize, flags: c_int) -> isize;
    fn atexit(run: extern "C" fn()) -> c_int;
}

struct Door {
    keys: Arc<Keys>,
    socket: PathBuf,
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

    fn is_gone(&self) -> bool {
        const PEEK: c_int = 2;
        const DO_NOT_WAIT: c_int = if cfg!(target_os = "macos") {
            0x80
        } else {
            0x40
        };
        let mut byte = 0u8;
        let buffer = (&raw mut byte).cast();
        match unsafe { recv(self.stream.as_raw_fd(), buffer, 1, PEEK | DO_NOT_WAIT) } {
            0 => true,
            1.. => false,
            _ => !matches!(
                io::Error::last_os_error().kind(),
                io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted
            ),
        }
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
    let outcome = decide(false, folder);
    if outcome == Outcome::Loaded {
        ACTIVE_PID.store(std::process::id(), Ordering::Release);
        unsafe { atexit(guard::at_end) };
    }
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

pub fn read_script(folder: Option<&Path>, library: &str) -> Option<&'static str> {
    let read = || {
        if guard::begin(folder).is_some() {
            return None;
        }
        let source = std::fs::read(folder?.join(BUNDLE_FILE)).ok()?;
        let source = String::from_utf8(source).ok()?;
        if !is_for_hook(&source, env!("CARGO_PKG_VERSION")) {
            let text = "script skipped: it belongs to another version of Modranth";
            log_step(folder, library, text);
            return None;
        }
        Some(source)
    };
    SCRIPT.get_or_init(read).as_deref()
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
) {
    let environment = environment(kept_variables);
    let load_script = move || {
        read_script(folder, library);
    };
    crate::self_update_later(folder, library, load_script, |program| {
        let mut program = start(program, &[OsStr::new(SELF_UPDATE_COMMAND)], environment)?;
        Ok(move || drop(program.wait()))
    });
}

fn environment(kept: &[&'static str]) -> Vec<(&'static str, OsString)> {
    kept.iter()
        .filter_map(|&name| Some((name, std::env::var_os(name)?)))
        .collect()
}

pub fn auto_update_message(folder: &Path, word: &str) -> Option<String> {
    let on = match word {
        "on" => true,
        "off" => false,
        _ => return None,
    };
    Some(auto_update_answer(set_auto_update(folder, on)))
}

fn begin_job(folder: &Path, library: &str, question: &Path) -> io::Result<()> {
    let words = [OsStr::new(JOB_COMMAND), question.as_os_str()];
    let program = folder.join(PROGRAM_FILE);
    let begin = || start(&program, &words, environment(&JOB_VARIABLES));
    let mut program = start_in_spite_of_an_update(begin)
        .inspect_err(|error| log_step(Some(folder), library, &format!("job failed: {error}")))?;
    let _ = program.wait();
    Ok(())
}

fn start(
    program: &Path,
    words: &[&OsStr],
    environment: Vec<(&str, OsString)>,
) -> io::Result<Child> {
    Command::new(program)
        .args(words)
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
    guard::heard(message);
    if let Some(job) = job_from_page(message) {
        let (home, library) = (folder.to_owned(), library.to_owned());
        let start = move |question: &Path| begin_job(&home, &library, question);
        return heard_job(folder, job, start, run_in_page);
    }
    let Some(word) = from_page(message) else {
        return;
    };
    let open = || {
        open_door(folder, run_in_page).map_err(|error| {
            log_step(Some(folder), library, &format!("ai door failed: {error}"));
            close_door(folder);
            error.to_string()
        })
    };
    heard(folder, word, open, || close_door(folder), run_in_page);
}

fn door() -> MutexGuard<'static, Option<Door>> {
    DOOR.lock().unwrap_or_else(PoisonError::into_inner)
}

fn fits(socket: &Path) -> bool {
    SocketAddr::from_pathname(socket).is_ok()
}

fn socket_file(folder: &Path) -> io::Result<PathBuf> {
    let socket = folder.join(AI_FOLDER).join(SOCKET_FILE);
    if fits(&socket) {
        return Ok(socket);
    }
    let name = format!("{SHORT_FOLDER}{}", &new_secret()[..16]);
    let runtime = std::env::var_os("XDG_RUNTIME_DIR").map(PathBuf::from);
    let mut made = Err(io::ErrorKind::NotFound.into());
    for place in runtime
        .into_iter()
        .chain([std::env::temp_dir(), "/tmp".into()])
    {
        let short = place.join(&name);
        let socket = short.join(SOCKET_FILE);
        if place.is_absolute() && fits(&socket) {
            made = DirBuilder::new()
                .mode(0o700)
                .create(&short)
                .map(|()| socket);
        }
        if made.is_ok() {
            break;
        }
    }
    made
}

fn remove_socket(socket: &Path) {
    let _ = fs::remove_file(socket);
    let folder = socket.parent().filter(|folder| {
        folder
            .file_name()
            .is_some_and(|name| name.as_encoded_bytes().starts_with(SHORT_FOLDER.as_bytes()))
    });
    if let Some(folder) = folder {
        let _ = fs::remove_dir(folder);
    }
}

pub fn remove_door(folder: &Path) {
    let file = door_file(folder);
    if let Ok(text) = fs::read_to_string(&file)
        && let Some((socket, _)) = text.split_once('\n')
        && Path::new(socket).ends_with(SOCKET_FILE)
    {
        remove_socket(Path::new(socket));
    }
    let _ = fs::remove_file(folder.join(AI_FOLDER).join(SOCKET_FILE));
    let _ = fs::remove_file(file);
}

fn open_door(folder: &Path, run_in_page: fn(&str)) -> io::Result<()> {
    let mut door = door();
    if door.is_none() {
        *door = Some(listen(folder, run_in_page)?);
        return Ok(());
    }
    drop(door);
    page_opened(run_in_page);
    Ok(())
}

fn listen(folder: &Path, run_in_page: fn(&str)) -> io::Result<Door> {
    fs::set_permissions(folder.join(AI_FOLDER), Permissions::from_mode(0o700))?;
    remove_door(folder);
    let socket = socket_file(folder)?;
    listen_at(&socket, folder, run_in_page).inspect_err(|_| remove_socket(&socket))
}

fn listen_at(socket: &Path, folder: &Path, run_in_page: fn(&str)) -> io::Result<Door> {
    let listener = UnixListener::bind(socket)?;
    fs::set_permissions(socket, Permissions::from_mode(0o600))?;
    let keys = Arc::new(Keys::new());
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(door_file(folder))?
        .write_all(keys.door_text(&socket.display().to_string()).as_bytes())?;
    let door = Door {
        keys: Arc::clone(&keys),
        socket: socket.to_owned(),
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
            serve(visit, place, &keys, &|script| {
                run_in_page(script);
                true
            });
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
    if let Some(open) = open {
        let _ = UnixStream::connect(&open.socket);
        remove_socket(&open.socket);
        for guest in open.guests {
            let _ = guest.shutdown(Shutdown::Both);
        }
    }
    remove_door(folder);
    page_restarted();
}
