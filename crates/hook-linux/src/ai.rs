use std::ffi::{c_int, c_void};
use std::path::{Path, PathBuf};

use crate::ffi::Api;
use crate::page::{self, Channel};
use crate::{attach, log};

const CHANNEL: Channel = Channel {
    name: c"modranthAi",
    signal: c"script-message-with-reply-received::modranthAi",
    forward: c"window.addEventListener('modranth:ai:to-hook', (event) => window.webkit.messageHandlers.modranthAi.postMessage(String(event.detail)))",
    received,
};

pub unsafe fn listen(
    api: &Api,
    webkit: &Path,
    view: *mut c_void,
    manager: *mut c_void,
) -> Option<(bool, PathBuf)> {
    let folder = log::folder()?;
    unsafe { page::listen(api, webkit, view, manager, &CHANNEL) }?;
    Some((
        hook_core::ai_is_on(folder),
        folder.join(hook_core::PROGRAM_FILE),
    ))
}

unsafe extern "C" fn received(
    _manager: *mut c_void,
    message: *mut c_void,
    reply: *mut c_void,
    view: *mut c_void,
) -> c_int {
    if let (Some(message), Some(folder)) =
        (unsafe { page::read(message, reply, view) }, log::folder())
    {
        unsafe { page::remember(view) };
        if message == hook_core::BEFORE_RESTART {
            attach::before_restart();
        }
        hook_core::ai_message(
            folder,
            crate::LIBRARY_NAME,
            &message,
            page::run_in_remembered,
        );
    }
    1
}
