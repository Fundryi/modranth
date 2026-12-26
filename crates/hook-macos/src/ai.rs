use std::ffi::c_void;
use std::path::PathBuf;
use std::sync::OnceLock;

use crate::log;
use crate::objc::{Object, Selector};
use crate::page::{self, Channel};

static CHANNEL: Channel = Channel {
    class: c"ModranthAi",
    name: "modranthAi",
    forward: "window.addEventListener('modranth:ai:to-hook', (event) => window.webkit.messageHandlers.modranthAi.postMessage(String(event.detail)))",
    received,
    receiver: OnceLock::new(),
};

pub unsafe fn listen(manager: Object) -> Option<(bool, PathBuf)> {
    let folder = log::folder()?;
    unsafe { page::listen(manager, &CHANNEL) }?;
    Some((
        hook_core::ai_is_on(folder),
        folder.join(hook_core::PROGRAM_FILE),
    ))
}

unsafe extern "C" fn received(
    _this: *mut c_void,
    _name: Selector,
    _manager: *mut c_void,
    message: *mut c_void,
) {
    if let (Some((view, message)), Some(folder)) = (unsafe { page::read(message) }, log::folder()) {
        unsafe { page::remember(view) };
        hook_core::ai_message(
            folder,
            crate::LIBRARY_NAME,
            &message,
            page::run_in_remembered,
        );
    }
}
