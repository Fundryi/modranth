use std::mem::{size_of, zeroed};

use hook_core::{Outcome, guard};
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
    let command_line = hook::wide_to_string(unsafe { GetCommandLineW() });
    let folder = log::folder();
    let is_helper = hook_core::is_helper(&command_line);
    let outcome = hook_core::decide(is_helper, folder.as_deref());

    let iat_result = (outcome == Outcome::Loaded).then(|| unsafe {
        iat::hook_exe_import(
            b"GetProcAddress",
            hook::hook_get_proc_address as *const () as usize,
            &hook::ORIG_GET_PROC_ADDRESS,
        )
    });

    let image = std::env::current_exe()
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    hook_core::log_start(
        folder.as_deref(),
        crate::PROXY_NAME,
        parent_pid(),
        &image,
        hook_core::has_arguments(&command_line),
        outcome,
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

    guard::page_can_come(!matches!(iat_result, Some(Err(_))));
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
    if outcome.looks_for_updates() {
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
