use std::ffi::{CStr, OsStr, c_char, c_int};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};

use hook_core::{
    CommandLog, HELPER_ARG, LogLine, Outcome, SAFE_START_ENV, SAFE_START_FILE, SkipReason,
    safe_start_requested,
};

use crate::log;

const SYSTEM_APP: &str = "/usr/bin/ModrinthApp";
const APP_IN_APPDIR: &str = "usr/bin/ModrinthApp";
const PRELOAD_ENV: &str = "LD_PRELOAD";
const TEST_PRELOAD_ENV: &str = "MODRANTH_TEST_PRELOAD";

static ACTIVE_PID: AtomicU32 = AtomicU32::new(0);

#[derive(Clone, Copy, PartialEq, Eq)]
enum Package {
    System,
    AppImage,
}

pub fn is_active() -> bool {
    ACTIVE_PID.load(Ordering::Acquire) == std::process::id()
}

pub unsafe fn on_load(argc: c_int, argv: *const *const c_char) {
    let mut buffer = [0u8; libc::PATH_MAX as usize];
    let Some(exe) = executable(&mut buffer) else {
        return;
    };
    let Some(package) = package(exe) else {
        return;
    };
    let arguments = 1..usize::try_from(argc).unwrap_or(0);
    let is_helper = arguments.clone().any(|i| unsafe {
        let argument = *argv.add(i);
        !argument.is_null() && CStr::from_ptr(argument).to_bytes() == HELPER_ARG.as_bytes()
    });
    if is_helper {
        return;
    }

    let safe_start = safe_start_requested(
        std::env::var(SAFE_START_ENV).ok().as_deref(),
        log::folder().is_some_and(|f| f.join(SAFE_START_FILE).exists()),
    );
    let outcome = if safe_start {
        Outcome::Skipped(SkipReason::SafeStart)
    } else {
        ACTIVE_PID.store(std::process::id(), Ordering::Release);
        Outcome::Loaded
    };
    log::line(
        &LogLine {
            unix_millis: log::now_millis(),
            pid: std::process::id(),
            parent_pid: Some(std::os::unix::process::parent_id()),
            image: &exe.to_string_lossy(),
            command: CommandLog::Arguments {
                present: !arguments.is_empty(),
                helper: false,
            },
            proxy: crate::LIBRARY_NAME,
            outcome,
        }
        .to_string(),
    );

    let clear = match package {
        Package::System => true,
        Package::AppImage => std::env::var(TEST_PRELOAD_ENV).is_ok_and(|v| v == "clear"),
    };
    log::step(&format!(
        "package={} preload={}",
        match package {
            Package::System => "system",
            Package::AppImage => "appimage",
        },
        if clear { clear_own_preload() } else { "kept" }
    ));
}

fn executable(buffer: &mut [u8]) -> Option<&OsStr> {
    let length = unsafe {
        libc::readlink(
            c"/proc/self/exe".as_ptr(),
            buffer.as_mut_ptr().cast(),
            buffer.len(),
        )
    };
    let path = buffer.get(..usize::try_from(length).ok()?)?;
    path.ends_with(SYSTEM_APP.as_bytes())
        .then(|| OsStr::from_bytes(path))
}

fn package(exe: &OsStr) -> Option<Package> {
    if exe == SYSTEM_APP {
        return Some(Package::System);
    }
    let mount = PathBuf::from(std::env::var_os("APPDIR")?)
        .canonicalize()
        .ok()?;
    (mount.join(APP_IN_APPDIR) == Path::new(exe)).then_some(Package::AppImage)
}

fn clear_own_preload() -> &'static str {
    let Some(value) = std::env::var_os(PRELOAD_ENV) else {
        return "absent";
    };
    let Some(own) = crate::ffi::own_path().and_then(|p| p.canonicalize().ok()) else {
        return "kept(own path unknown)";
    };
    let entries: Vec<&[u8]> = value
        .as_bytes()
        .split(|b| matches!(b, b' ' | b':'))
        .filter(|entry| !entry.is_empty())
        .collect();
    let foreign: Vec<&[u8]> = entries
        .iter()
        .copied()
        .filter(|entry| {
            Path::new(OsStr::from_bytes(entry)).canonicalize().ok() != Some(own.clone())
        })
        .collect();
    if foreign.len() + 1 != entries.len() {
        return "kept(own entry not found once)";
    }
    if !is_single_threaded() {
        return "kept(threads running)";
    }
    unsafe {
        if foreign.is_empty() {
            std::env::remove_var(PRELOAD_ENV);
        } else {
            std::env::set_var(PRELOAD_ENV, OsStr::from_bytes(&foreign.join(&b':')));
        }
    }
    "cleared"
}

fn is_single_threaded() -> bool {
    std::fs::read_dir("/proc/self/task").is_ok_and(|tasks| tasks.count() == 1)
}
