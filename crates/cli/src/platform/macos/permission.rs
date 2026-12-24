use std::ffi::{CStr, c_char, c_int};
use std::sync::OnceLock;

use super::super::hidden_command;

const FIRST_VERSION: u32 = 13;
const APP_MANAGEMENT: [&str; 2] = [
    "x-apple.systempreferences:com.apple.preference.security?Privacy_AppBundles",
    "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_AppBundles",
];
const SETTINGS: &str = "com.apple.systempreferences";
const CHANGED: &CStr = c"com.apple.tcc.access.changed";

static LISTENER: OnceLock<Option<c_int>> = OnceLock::new();

unsafe extern "C" {
    fn notify_register_check(name: *const c_char, token: *mut c_int) -> u32;
    fn notify_check(token: c_int, changed: *mut c_int) -> u32;
}

pub fn protects_apps() -> bool {
    let version = hidden_command("/usr/bin/sw_vers")
        .arg("-productVersion")
        .output();
    let Ok(version) = version else { return true };
    String::from_utf8_lossy(&version.stdout)
        .split('.')
        .next()
        .and_then(|major| major.trim().parse().ok())
        .is_none_or(|major: u32| major >= FIRST_VERSION)
}

pub fn open_settings() {
    let open = |arguments: &[&str]| {
        hidden_command("/usr/bin/open")
            .args(arguments)
            .status()
            .is_ok_and(|status| status.success())
    };
    if !APP_MANAGEMENT.iter().any(|page| open(&[page])) {
        open(&["-b", SETTINGS]);
    }
}

pub fn settings_changed() -> bool {
    let listener = LISTENER.get_or_init(|| {
        let mut token = 0;
        let result = unsafe { notify_register_check(CHANGED.as_ptr(), &raw mut token) };
        (result == 0).then_some(token)
    });
    let mut changed = 0;
    listener.is_some_and(|token| unsafe { notify_check(token, &raw mut changed) } == 0)
        && changed != 0
}
