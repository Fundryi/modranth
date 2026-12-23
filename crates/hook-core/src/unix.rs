use std::ffi::{CStr, OsStr, OsString, c_char, c_int};
use std::io;
use std::os::unix::process::{CommandExt, parent_id};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread;

use crate::{
    BUNDLE_FILE, HELPER_ARG, Outcome, PROGRAM_FILE, SELF_UPDATE_COMMAND, SELF_UPDATE_DELAY,
    SkipReason, is_for_hook, log_start, log_step, safe_start_requested, self_update_is_due,
};

static ACTIVE_PID: AtomicU32 = AtomicU32::new(0);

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
        let text = "script skipped: it belongs to another version of modranth";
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
