use std::ffi::{OsStr, c_void};
use std::io;
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr::{null, null_mut};
use std::thread;

use hook_core::{SELF_UPDATE_COMMAND, SELF_UPDATE_DELAY};
use windows_sys::Win32::Foundation::{CloseHandle, S_OK};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Threading::{
    BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW, CreateProcessW, PROCESS_INFORMATION,
    STARTUPINFOW,
};
use windows_sys::core::HRESULT;

use crate::com::{self, Handler, HandlerVtbl};
use crate::{hook, log};

const PROGRAM_FILE: &str = "modranth.exe";
const APP_PAGE: &str = "http://tauri.localhost/";
const WORDS: [(&str, bool); 2] = [
    (r#"["modranth:auto-update:on"]"#, true),
    (r#"["modranth:auto-update:off"]"#, false),
];

type MessageFn = unsafe extern "system" fn(*mut c_void, *mut c_void, *mut c_void) -> HRESULT;
type AddMessageReceivedFn =
    unsafe extern "system" fn(*mut c_void, *mut c_void, *mut i64) -> HRESULT;
type GetTextFn = unsafe extern "system" fn(*mut c_void, *mut *mut u16) -> HRESULT;
type ExecuteScriptFn = unsafe extern "system" fn(*mut c_void, *const u16, *mut c_void) -> HRESULT;
type FreeFn = unsafe extern "system" fn(*mut c_void);

static MESSAGE_HANDLER_VTBL: HandlerVtbl<MessageFn> = HandlerVtbl::new(message_received);

pub fn begin() {
    let Some(folder) = log::folder().filter(|folder| hook_core::self_update_is_due(folder)) else {
        return;
    };
    let _ = thread::Builder::new().spawn(move || {
        thread::sleep(SELF_UPDATE_DELAY);
        hook::source();
        if !hook_core::self_update_is_due(&folder) {
            return;
        }
        log::step(&match start(&folder.join(PROGRAM_FILE)) {
            Ok(()) => "self_update started".to_owned(),
            Err(error) => format!("self_update failed: {error}"),
        });
    });
}

fn wide(text: impl AsRef<OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain(Some(0)).collect()
}

fn start(program: &Path) -> io::Result<()> {
    let mut command = wide(format!("\"{}\" {SELF_UPDATE_COMMAND}", program.display()));
    let folder = std::env::var_os("SystemRoot").map(wide);
    unsafe {
        let mut startup: STARTUPINFOW = zeroed();
        startup.cb = size_of::<STARTUPINFOW>() as u32;
        let mut process: PROCESS_INFORMATION = zeroed();
        let started = CreateProcessW(
            wide(program).as_ptr(),
            command.as_mut_ptr(),
            null(),
            null(),
            0,
            CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS,
            null(),
            folder.as_ref().map_or(null(), |folder| folder.as_ptr()),
            &startup,
            &mut process,
        );
        if started == 0 {
            return Err(io::Error::last_os_error());
        }
        CloseHandle(process.hThread);
        CloseHandle(process.hProcess);
    }
    Ok(())
}

pub unsafe fn listen(webview: *mut c_void) {
    unsafe {
        let add = com::slot(webview, com::SLOT_WEBVIEW_ADD_MESSAGE_RECEIVED);
        if add == 0 {
            return;
        }
        let add: AddMessageReceivedFn = std::mem::transmute(add);
        let handler = Handler::create(
            &MESSAGE_HANDLER_VTBL,
            &com::IID_MESSAGE_RECEIVED,
            null_mut(),
        );
        add(webview, handler, &mut 0);
        com::release(handler);
    }
}

unsafe extern "system" fn message_received(
    _this: *mut c_void,
    webview: *mut c_void,
    message: *mut c_void,
) -> HRESULT {
    unsafe {
        if webview.is_null() || message.is_null() {
            return S_OK;
        }
        let json = text(message, com::SLOT_MESSAGE_JSON);
        let Some((_, on)) = WORDS.iter().find(|(word, _)| *word == json) else {
            return S_OK;
        };
        if !text(message, com::SLOT_MESSAGE_SOURCE).starts_with(APP_PAGE) {
            return S_OK;
        }
        if let Some(folder) = log::folder() {
            answer(webview, hook_core::set_auto_update(&folder, *on));
        }
    }
    S_OK
}

unsafe fn text(message: *mut c_void, slot: usize) -> String {
    unsafe {
        let get: GetTextFn = std::mem::transmute(com::slot(message, slot));
        let mut value = null_mut();
        if get(message, &mut value) < 0 || value.is_null() {
            return String::new();
        }
        let text = hook::wide_to_string(value);
        let ole32 = GetModuleHandleW(wide("ole32.dll").as_ptr());
        let free = hook::original_get_proc_address(ole32, c"CoTaskMemFree".as_ptr().cast());
        if free != 0 {
            std::mem::transmute::<usize, FreeFn>(free)(value.cast());
        }
        text
    }
}

unsafe fn answer(webview: *mut c_void, on: bool) {
    let script = wide(hook_core::auto_update_answer(on));
    unsafe {
        let execute = com::slot(webview, com::SLOT_WEBVIEW_EXECUTE_SCRIPT);
        if execute != 0 {
            std::mem::transmute::<usize, ExecuteScriptFn>(execute)(
                webview,
                script.as_ptr(),
                null_mut(),
            );
        }
    }
}
