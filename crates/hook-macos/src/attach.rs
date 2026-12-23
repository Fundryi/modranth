use std::ffi::{c_char, c_int};

use hook_core::Outcome;

use crate::{auto_update, hook, log, replaced};

const APP_BINARY: &str = "Contents/MacOS/Modrinth App";

pub unsafe fn on_load(argc: c_int, argv: *const *const c_char) {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    if !exe.ends_with(APP_BINARY) {
        return;
    }
    let start = unsafe {
        hook_core::start_in_app(
            log::folder(),
            crate::LIBRARY_NAME,
            exe.as_os_str(),
            argc,
            argv,
        )
    };
    let Some(outcome) = start else {
        return;
    };

    replaced::watch(exe);
    if outcome != Outcome::Loaded {
        return;
    }
    if let Err(reason) = hook::install() {
        log::step(&format!("hook failed: {reason}"));
    }
    auto_update::begin();
}
