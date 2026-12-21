use std::ffi::OsString;
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::OsStringExt;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use hook_core::{
    LOG_LIMIT, LogLine, Outcome, SAFE_START_ENV, SAFE_START_FILE, append_bounded, decide,
    our_folder, safe_start_requested,
};
use windows_sys::Wdk::System::Threading::{NtQueryInformationProcess, ProcessBasicInformation};
use windows_sys::Win32::System::Environment::GetCommandLineW;
use windows_sys::Win32::System::Threading::{GetCurrentProcess, PROCESS_BASIC_INFORMATION};

const FOLDER_NAME: &str = "modranth-proto";
const LOG_FILE: &str = "log.txt";

pub fn on_process_attach() -> Option<Outcome> {
    let folder = our_folder(
        &PathBuf::from(std::env::var_os("LOCALAPPDATA")?),
        FOLDER_NAME,
    );
    let command_line = command_line();
    let safe_start = safe_start_requested(
        std::env::var(SAFE_START_ENV).ok().as_deref(),
        folder.join(SAFE_START_FILE).exists(),
    );
    let outcome = decide(&command_line, safe_start);
    let image = std::env::current_exe()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    let line = LogLine {
        unix_millis: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as u64),
        pid: std::process::id(),
        parent_pid: parent_pid(),
        image: &image,
        command_line: &command_line,
        proxy: crate::PROXY_NAME,
        outcome,
    };
    let _ = append_bounded(&folder.join(LOG_FILE), &line.to_string(), LOG_LIMIT);
    Some(outcome)
}

fn command_line() -> String {
    unsafe {
        let p = GetCommandLineW();
        if p.is_null() {
            return String::new();
        }
        let len = (0..).take_while(|&i| *p.add(i) != 0).count();
        OsString::from_wide(std::slice::from_raw_parts(p, len))
            .to_string_lossy()
            .into_owned()
    }
}

fn parent_pid() -> Option<u32> {
    unsafe {
        let mut info: PROCESS_BASIC_INFORMATION = zeroed();
        let status = NtQueryInformationProcess(
            GetCurrentProcess(),
            ProcessBasicInformation,
            (&raw mut info).cast(),
            size_of::<PROCESS_BASIC_INFORMATION>() as u32,
            std::ptr::null_mut(),
        );
        (status >= 0).then_some(info.InheritedFromUniqueProcessId as u32)
    }
}
