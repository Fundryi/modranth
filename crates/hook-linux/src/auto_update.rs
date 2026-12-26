use std::ffi::{CString, c_int, c_void};
use std::path::Path;

use crate::ffi::Api;
use crate::page::{self, Channel};
use crate::{hook, log};

const KEPT_VARIABLES: [&str; 17] = [
    "HOME",
    "PATH",
    "LANG",
    "TMPDIR",
    "XDG_DATA_HOME",
    "XDG_CONFIG_HOME",
    "XDG_DATA_DIRS",
    "XDG_CONFIG_DIRS",
    "XDG_CURRENT_DESKTOP",
    "https_proxy",
    "HTTPS_PROXY",
    "all_proxy",
    "ALL_PROXY",
    "no_proxy",
    "NO_PROXY",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
];
const CHANNEL: Channel = Channel {
    name: c"modranthAutoUpdate",
    signal: c"script-message-with-reply-received::modranthAutoUpdate",
    forward: c"for (const word of ['on', 'off']) window.addEventListener('modranth:auto-update:' + word, () => window.webkit.messageHandlers.modranthAutoUpdate.postMessage(word))",
    received,
};

pub fn begin() {
    hook_core::begin_self_update(log::folder(), crate::LIBRARY_NAME, &KEPT_VARIABLES, || {
        hook::source();
    });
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
    {
        let on = match word.as_str() {
            "on" => true,
            "off" => false,
            _ => return 1,
        };
        let answer = hook_core::auto_update_answer(hook_core::set_auto_update(folder, on));
        if let Ok(answer) = CString::new(answer) {
            unsafe { page::run(view, &answer) };
        }
    }
    1
}
