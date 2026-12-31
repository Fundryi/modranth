use std::ffi::{OsStr, c_void};
use std::os::windows::ffi::OsStrExt;
use std::ptr::null_mut;

use windows_sys::Win32::Foundation::S_OK;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::core::HRESULT;

use crate::com::{self, Handler, HandlerVtbl};
use crate::{auto_update, calm_history, door, hook};

const APP_PAGE: &str = "http://tauri.localhost/";
const OUR_WORDS: &str = r#"["modranth:"#;

type MessageFn = unsafe extern "system" fn(*mut c_void, *mut c_void, *mut c_void) -> HRESULT;
type AddMessageReceivedFn =
    unsafe extern "system" fn(*mut c_void, *mut c_void, *mut i64) -> HRESULT;
type GetTextFn = unsafe extern "system" fn(*mut c_void, *mut *mut u16) -> HRESULT;
type ExecuteScriptFn = unsafe extern "system" fn(*mut c_void, *const u16, *mut c_void) -> HRESULT;
type FreeFn = unsafe extern "system" fn(*mut c_void);

static MESSAGE_HANDLER_VTBL: HandlerVtbl<MessageFn> = HandlerVtbl::new(message_received);

pub fn wide(text: impl AsRef<OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain(Some(0)).collect()
}

pub unsafe fn listen(webview: *mut c_void) -> bool {
    unsafe {
        let add = com::slot(webview, com::SLOT_WEBVIEW_ADD_MESSAGE_RECEIVED);
        if add == 0 {
            return false;
        }
        let add: AddMessageReceivedFn = std::mem::transmute(add);
        let handler = Handler::create(
            &MESSAGE_HANDLER_VTBL,
            &com::IID_MESSAGE_RECEIVED,
            null_mut(),
        );
        let hr = add(webview, handler, &mut 0);
        com::release(handler);
        hr >= 0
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
        if !json.starts_with(OUR_WORDS)
            || !text(message, com::SLOT_MESSAGE_SOURCE).starts_with(APP_PAGE)
        {
            return S_OK;
        }
        hook_core::guard::heard(&json);
        if let Some(from_page) = hook_core::from_page(&json) {
            door::heard(webview, from_page);
        } else if let Some(job) = hook_core::job_from_page(&json) {
            auto_update::heard_job(webview, job);
        } else if !calm_history::heard(webview, &json) {
            auto_update::heard(webview, &json);
        }
    }
    S_OK
}

unsafe fn text(object: *mut c_void, slot: usize) -> String {
    unsafe {
        let get = com::slot(object, slot);
        if get == 0 {
            return String::new();
        }
        let get: GetTextFn = std::mem::transmute(get);
        let mut value = null_mut();
        if get(object, &mut value) < 0 || value.is_null() {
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

pub unsafe fn run_script(webview: *mut c_void, script: &str) -> bool {
    unsafe {
        if !text(webview, com::SLOT_WEBVIEW_SOURCE).starts_with(APP_PAGE) {
            return false;
        }
        let script = wide(script);
        let execute = com::slot(webview, com::SLOT_WEBVIEW_EXECUTE_SCRIPT);
        if execute != 0 {
            std::mem::transmute::<usize, ExecuteScriptFn>(execute)(
                webview,
                script.as_ptr(),
                null_mut(),
            );
        }
    }
    true
}
