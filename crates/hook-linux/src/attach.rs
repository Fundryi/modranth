use std::ffi::{OsStr, OsString, c_char, c_int};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use crate::{auto_update, log};

const SYSTEM_APP: &str = "/usr/bin/ModrinthApp";
const APP_IN_APPDIR: &str = "usr/bin/ModrinthApp";
const PRELOAD_ENV: &str = "LD_PRELOAD";

static CLEARED: OnceLock<OsString> = OnceLock::new();

#[derive(Clone, Copy, PartialEq, Eq)]
enum Package {
    System,
    AppImage,
}

pub unsafe fn on_load(argc: c_int, argv: *const *const c_char) {
    let mut buffer = [0u8; libc::PATH_MAX as usize];
    let Some(exe) = executable(&mut buffer) else {
        return;
    };
    let Some(package) = package(exe) else {
        return;
    };
    let start =
        unsafe { hook_core::start_in_app(log::folder, crate::LIBRARY_NAME, exe, argc, argv) };
    let Some(outcome) = start else {
        return;
    };

    let (name, preload) = match package {
        Package::System => ("system", clear_own_preload()),
        Package::AppImage => ("appimage", "kept for relaunch"),
    };
    log::step(&format!("package={name} preload={preload}"));
    if outcome.looks_for_updates() {
        auto_update::begin();
    }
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
    let _ = CLEARED.set(value);
    "cleared"
}

pub fn before_restart() {
    if let Some(value) = CLEARED.get() {
        unsafe { std::env::set_var(PRELOAD_ENV, value) };
        log::step("preload=back for the restart");
    }
}

fn is_single_threaded() -> bool {
    std::fs::read_dir("/proc/self/task").is_ok_and(|tasks| tasks.count() == 1)
}
