use std::ffi::c_void;
use std::sync::OnceLock;

use crate::objc::{Object, Selector};
use crate::page::{self, Channel};
use crate::{hook, log};

const KEPT_VARIABLES: [&str; 10] = [
    "HOME",
    "PATH",
    "LANG",
    "TMPDIR",
    "https_proxy",
    "HTTPS_PROXY",
    "all_proxy",
    "ALL_PROXY",
    "no_proxy",
    "NO_PROXY",
];

static CHANNEL: Channel = Channel {
    class: c"ModranthAutoUpdate",
    name: "modranthAutoUpdate",
    forward: "for (const word of ['on', 'off']) window.addEventListener('modranth:auto-update:' + word, () => window.webkit.messageHandlers.modranthAutoUpdate.postMessage(word))",
    received,
    receiver: OnceLock::new(),
};

pub fn begin() {
    hook_core::begin_self_update(log::folder(), crate::LIBRARY_NAME, &KEPT_VARIABLES, || {
        hook::source();
    });
}

pub unsafe fn listen(manager: Object) -> Option<bool> {
    let folder = log::folder()?;
    unsafe { page::listen(manager, &CHANNEL) }?;
    Some(hook_core::auto_update_is_on(folder))
}

unsafe extern "C" fn received(
    _this: *mut c_void,
    _name: Selector,
    _manager: *mut c_void,
    message: *mut c_void,
) {
    if let (Some((view, word)), Some(folder)) = (unsafe { page::read(message) }, log::folder()) {
        let on = match word.as_str() {
            "on" => true,
            "off" => false,
            _ => return,
        };
        let answer = hook_core::auto_update_answer(hook_core::set_auto_update(folder, on));
        unsafe { page::run(view, &answer) };
    }
}
