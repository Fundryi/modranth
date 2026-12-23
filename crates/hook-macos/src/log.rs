use std::ffi::{CStr, OsStr};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use hook_core::{LOG_LIMIT, append_bounded, utc_timestamp};

pub const BUNDLE_FILE: &str = "modranth.js";
const LOG_FILE: &str = "hook.log";

static FOLDER: OnceLock<Option<PathBuf>> = OnceLock::new();

pub fn folder() -> Option<&'static Path> {
    FOLDER
        .get_or_init(|| {
            let library = own_path()?.canonicalize().ok()?;
            library.parent().map(Path::to_path_buf)
        })
        .as_deref()
}

fn own_path() -> Option<PathBuf> {
    let mut info = unsafe { std::mem::zeroed::<libc::Dl_info>() };
    let found = unsafe { libc::dladdr((&raw const FOLDER).cast(), &raw mut info) };
    if found == 0 || info.dli_fname.is_null() {
        return None;
    }
    let path = unsafe { CStr::from_ptr(info.dli_fname) };
    Some(OsStr::from_bytes(path.to_bytes()).into())
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

pub fn line(text: &str) {
    if let Some(folder) = folder() {
        let _ = append_bounded(&folder.join(LOG_FILE), text, LOG_LIMIT);
    }
}

pub fn step(text: &str) {
    line(&format!(
        "{} pid={} proxy={} {text}",
        utc_timestamp(now_millis()),
        std::process::id(),
        crate::LIBRARY_NAME
    ));
}
