use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use hook_core::{LOG_LIMIT, append_bounded, utc_timestamp};

#[cfg(not(feature = "proto"))]
mod names {
    pub const FOLDER: &str = "modranth";
    pub const LOG: &str = "hook.log";
    pub const BUNDLE: &str = "modranth.js";
}

#[cfg(feature = "proto")]
mod names {
    pub const FOLDER: &str = "modranth-proto";
    pub const LOG: &str = "log.txt";
    pub const BUNDLE: &str = "probe.js";
}

pub use names::BUNDLE as BUNDLE_FILE;

pub fn folder() -> Option<PathBuf> {
    Some(hook_core::our_folder(
        &PathBuf::from(std::env::var_os("LOCALAPPDATA")?),
        names::FOLDER,
    ))
}

pub fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as u64)
}

pub fn line(text: &str) {
    if let Some(folder) = folder() {
        let _ = append_bounded(&folder.join(names::LOG), text, LOG_LIMIT);
    }
}

pub fn step(text: &str) {
    line(&format!(
        "{} pid={} proxy={} {text}",
        utc_timestamp(now_millis()),
        std::process::id(),
        crate::PROXY_NAME
    ));
}
