use std::ffi::{c_char, c_int};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

use crate::log;

const PROGRAM_FILE: &str = "modranth";
const COMMAND: &str = "app-updated";

static APP: OnceLock<PathBuf> = OnceLock::new();
static FILE_NUMBER: AtomicU64 = AtomicU64::new(0);

type SpawnFn = unsafe extern "C" fn(
    *mut libc::pid_t,
    *const c_char,
    *const libc::posix_spawn_file_actions_t,
    *const libc::posix_spawnattr_t,
    *const *mut c_char,
    *const *mut c_char,
) -> c_int;

#[repr(C)]
struct Interposed {
    ours: SpawnFn,
    original: SpawnFn,
}

#[used]
#[unsafe(link_section = "__DATA,__interpose,interposing")]
static INTERPOSED: [Interposed; 2] = [
    Interposed {
        ours: spawn,
        original: libc::posix_spawn,
    },
    Interposed {
        ours: spawn_from_path,
        original: libc::posix_spawnp,
    },
];

unsafe extern "C" fn spawn(
    pid: *mut libc::pid_t,
    file: *const c_char,
    actions: *const libc::posix_spawn_file_actions_t,
    attributes: *const libc::posix_spawnattr_t,
    arguments: *const *mut c_char,
    environment: *const *mut c_char,
) -> c_int {
    link_again_if_replaced();
    unsafe { libc::posix_spawn(pid, file, actions, attributes, arguments, environment) }
}

unsafe extern "C" fn spawn_from_path(
    pid: *mut libc::pid_t,
    file: *const c_char,
    actions: *const libc::posix_spawn_file_actions_t,
    attributes: *const libc::posix_spawnattr_t,
    arguments: *const *mut c_char,
    environment: *const *mut c_char,
) -> c_int {
    link_again_if_replaced();
    unsafe { libc::posix_spawnp(pid, file, actions, attributes, arguments, environment) }
}

extern "C" fn at_exit() {
    link_again_if_replaced();
}

pub fn watch(app: PathBuf) {
    let Some(number) = file_number(&app) else {
        return;
    };
    FILE_NUMBER.store(number, Ordering::Release);
    if APP.set(app).is_ok() {
        unsafe { libc::atexit(at_exit) };
    }
}

fn file_number(file: &Path) -> Option<u64> {
    std::fs::metadata(file).ok().map(|data| data.ino())
}

fn link_again_if_replaced() {
    let Some(app) = APP.get() else {
        return;
    };
    let Some(number) = file_number(app) else {
        return;
    };
    if FILE_NUMBER.swap(number, Ordering::AcqRel) == number {
        return;
    }
    let Some(program) = log::folder().map(|folder| folder.join(PROGRAM_FILE)) else {
        return;
    };
    let started = Instant::now();
    let result = Command::new(program)
        .arg(COMMAND)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output();
    let result = match result {
        Ok(output) if output.status.success() => "linked".to_owned(),
        Ok(output) => format!(
            "not linked: {} {}",
            output.status,
            String::from_utf8_lossy(&output.stderr)
                .trim()
                .replace('\n', " ")
        ),
        Err(error) => format!("not linked: {error}"),
    };
    if let Some(number) = file_number(app) {
        FILE_NUMBER.store(number, Ordering::Release);
    }
    log::step(&format!(
        "app_replaced {result} ms={}",
        started.elapsed().as_millis()
    ));
}
