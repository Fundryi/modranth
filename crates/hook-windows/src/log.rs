use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use hook_core::{LOG_LIMIT, append_bounded, utc_timestamp};

pub const FOLDER_NAME: &str = "modranth-proto";
const LOG_FILE: &str = "log.txt";

pub fn folder() -> Option<PathBuf> {
    Some(hook_core::our_folder(
        &PathBuf::from(std::env::var_os("LOCALAPPDATA")?),
        FOLDER_NAME,
    ))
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
        crate::PROXY_NAME
    ));
}
