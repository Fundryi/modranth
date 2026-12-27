use std::ffi::{c_char, c_int};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicI32, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::thread;
use std::time::{Duration, Instant};
use std::{fs, io};

use hook_core::PROGRAM_BUNDLE;

use crate::log;

const COMMAND: &str = "app-updated";
const WAIT_LIMIT: Duration = Duration::from_secs(60);
const WAIT_CHECK: Duration = Duration::from_millis(50);

static APP: OnceLock<PathBuf> = OnceLock::new();
static FILE_NUMBER: AtomicU64 = AtomicU64::new(0);
static WATCHER: AtomicI32 = AtomicI32::new(0);
static TURN: Mutex<()> = Mutex::new(());
static THREAD_AT_WORK: AtomicUsize = AtomicUsize::new(0);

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
        WATCHER.store(unsafe { libc::getpid() }, Ordering::Release);
        unsafe { libc::atexit(at_exit) };
    }
}

fn file_number(file: &Path) -> Option<u64> {
    fs::metadata(file).ok().map(|data| data.ino())
}

fn link_again_if_replaced() {
    if WATCHER.load(Ordering::Acquire) != unsafe { libc::getpid() } {
        return;
    }
    let thread = unsafe { libc::pthread_self() } as usize;
    if THREAD_AT_WORK.load(Ordering::Acquire) == thread {
        return;
    }
    let _turn = TURN.lock().unwrap_or_else(PoisonError::into_inner);
    THREAD_AT_WORK.store(thread, Ordering::Release);
    link_again();
    THREAD_AT_WORK.store(0, Ordering::Release);
}

fn link_again() {
    let Some(app) = APP.get() else {
        return;
    };
    let Some(number) = file_number(app) else {
        return;
    };
    if FILE_NUMBER.swap(number, Ordering::AcqRel) == number {
        return;
    }
    let Some(modranth) = log::folder().map(|folder| folder.join(PROGRAM_BUNDLE)) else {
        return;
    };
    let started = Instant::now();
    let ended = run(&modranth, started + WAIT_LIMIT);
    let now = file_number(app);
    let result = match ended {
        Ok(_) if now.is_some_and(|now| now != number) => "linked".to_owned(),
        Ok(Some(status)) => format!("not linked: {status}"),
        Ok(None) => "not linked: it takes too long".to_owned(),
        Err(error) => format!("not linked: {error}"),
    };
    if let Some(now) = now {
        FILE_NUMBER.store(now, Ordering::Release);
    }
    log::step(&format!(
        "app_replaced {result} ms={}",
        started.elapsed().as_millis()
    ));
}

fn run(modranth: &Path, end: Instant) -> io::Result<Option<ExitStatus>> {
    let mut program = Command::new("/usr/bin/open")
        .args(["-g", "-n", "-W"])
        .arg(modranth)
        .args(["--args", COMMAND])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    loop {
        let ended = program.try_wait()?;
        if ended.is_some() || Instant::now() >= end {
            return Ok(ended);
        }
        thread::sleep(WAIT_CHECK);
    }
}
