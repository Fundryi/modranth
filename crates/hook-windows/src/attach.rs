use std::ffi::OsString;
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::OsStringExt;

use hook_core::{
    CommandLog, LogLine, Outcome, SAFE_START_ENV, SAFE_START_FILE, decide, safe_start_requested,
};
use windows_sys::Wdk::System::Threading::{NtQueryInformationProcess, ProcessBasicInformation};
use windows_sys::Win32::Foundation::CloseHandle;
use windows_sys::Win32::System::Environment::GetCommandLineW;
use windows_sys::Win32::System::Threading::{
    GetCurrentProcess, OpenMutexW, PROCESS_BASIC_INFORMATION,
};

use crate::{auto_update, hook, iat, log};

const SINGLE_INSTANCE_MUTEX: &str = "ModrinthApp-sim";
const SYNCHRONIZE: u32 = 0x0010_0000;

pub fn on_process_attach() {
    let command_line = command_line();
    let safe_start = safe_start_requested(
        std::env::var(SAFE_START_ENV).ok().as_deref(),
        log::folder().is_some_and(|f| f.join(SAFE_START_FILE).exists()),
    );
    let outcome = decide(&command_line, safe_start);

    let iat_result = (outcome == Outcome::Loaded).then(|| unsafe {
        iat::hook_exe_get_proc_address(
            hook::hook_get_proc_address as *const () as usize,
            &hook::ORIG_GET_PROC_ADDRESS,
        )
    });

    let image = std::env::current_exe()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    log::line(
        &LogLine {
            unix_millis: log::now_millis(),
            pid: std::process::id(),
            parent_pid: parent_pid(),
            image: &image,
            #[cfg(feature = "proto")]
            command: CommandLog::Full(&command_line),
            #[cfg(not(feature = "proto"))]
            command: CommandLog::Summary(&command_line),
            proxy: crate::PROXY_NAME,
            outcome,
        }
        .to_string(),
    );
    log::step(&format!(
        "forwarders={} target=\\\\?\\GLOBALROOT\\SystemRoot\\System32\\{}.dll",
        crate::FORWARDER_COUNT,
        crate::PROXY_NAME
    ));

    log::step(&format!(
        "single_instance_mutex name={SINGLE_INSTANCE_MUTEX} {}",
        if single_instance_mutex_exists() {
            "present"
        } else {
            "absent"
        }
    ));

    match iat_result {
        None => {}
        Some(Ok(patch)) => {
            log::step(&format!(
                "iat_hook ok slots={} orig_gpa={:#x}",
                patch.slots, patch.original
            ));
        }
        Some(Err(reason)) => log::step(&format!("iat_hook failed reason={reason}")),
    }
    if outcome == Outcome::Loaded {
        auto_update::begin();
    }
}

fn single_instance_mutex_exists() -> bool {
    let name: Vec<u16> = SINGLE_INSTANCE_MUTEX
        .encode_utf16()
        .chain(Some(0))
        .collect();
    unsafe {
        let handle = OpenMutexW(SYNCHRONIZE, 0, name.as_ptr());
        if handle.is_null() {
            false
        } else {
            CloseHandle(handle);
            true
        }
    }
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
