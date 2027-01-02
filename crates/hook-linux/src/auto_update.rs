use std::ffi::{CString, c_int, c_void};
use std::path::Path;

use crate::ffi::Api;
use crate::log;
use crate::page::{self, Channel};

const CHANNEL: Channel = Channel {
    name: c"modranthAutoUpdate",
    signal: c"script-message-with-reply-received::modranthAutoUpdate",
    forward: c"for (const word of ['on', 'off']) window.addEventListener('modranth:auto-update:' + word, () => window.webkit.messageHandlers.modranthAutoUpdate.postMessage(word))",
    received,
};

pub fn begin() {
    hook_core::begin_self_update(
        log::folder(),
        crate::LIBRARY_NAME,
        &hook_core::JOB_VARIABLES,
    );
}

pub unsafe fn listen(
    api: &Api,
    webkit: &Path,
    view: *mut c_void,
    manager: *mut c_void,
) -> Option<bool> {
    let folder = log::folder()?;
    unsafe { page::listen(api, webkit, view, manager, &CHANNEL) }?;
    Some(hook_core::auto_update_is_on(folder))
}

unsafe extern "C" fn received(
    _manager: *mut c_void,
    message: *mut c_void,
    reply: *mut c_void,
    view: *mut c_void,
) -> c_int {
    if let (Some(word), Some(folder)) = (unsafe { page::read(message, reply, view) }, log::folder())
        && let Some(answer) = hook_core::auto_update_message(folder, &word)
        && let Ok(answer) = CString::new(answer)
    {
        unsafe { page::run(view, &answer) };
    }
    1
}
