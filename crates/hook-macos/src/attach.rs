use std::ffi::{CStr, c_char, c_int};
use std::sync::atomic::{AtomicU32, Ordering};

use hook_core::{
    CommandLog, HELPER_ARG, LogLine, Outcome, SAFE_START_ENV, SAFE_START_FILE, SkipReason,
    safe_start_requested,
};

use crate::{auto_update, hook, log, replaced};

const APP_BINARY: &str = "Contents/MacOS/Modrinth App";

static ACTIVE_PID: AtomicU32 = AtomicU32::new(0);

pub fn is_active() -> bool {
    ACTIVE_PID.load(Ordering::Acquire) == std::process::id()
}

pub unsafe fn on_load(argc: c_int, argv: *const *const c_char) {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    if !exe.ends_with(APP_BINARY) {
        return;
    }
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
    replaced::watch(exe);
    if safe_start {
        return;
    }
    if let Err(reason) = hook::install() {
        log::step(&format!("hook failed: {reason}"));
    }
    auto_update::begin();
}
