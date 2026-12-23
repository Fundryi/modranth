use std::ffi::{CStr, CString, c_int, c_void};
use std::path::Path;
use std::sync::OnceLock;

use crate::ffi::{Api, INJECT_AT_DOCUMENT_START, INJECT_TOP_FRAME, SwitchApi};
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
const OWN_WORLD: &CStr = c"modranth";
const CHANNEL: &CStr = c"modranthAutoUpdate";
const CHANNEL_SIGNAL: &CStr = c"script-message-with-reply-received::modranthAutoUpdate";
const FORWARD_BOTH_WORDS: &CStr = c"for (const word of ['on', 'off']) window.addEventListener('modranth:auto-update:' + word, () => window.webkit.messageHandlers.modranthAutoUpdate.postMessage(word))";

static SWITCH: OnceLock<SwitchApi> = OnceLock::new();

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
    let found = SwitchApi::resolve(webkit)?;
    let switch = SWITCH.get_or_init(|| found);
    unsafe {
        let script = (switch.script_new)(
            FORWARD_BOTH_WORDS.as_ptr(),
            INJECT_TOP_FRAME,
            INJECT_AT_DOCUMENT_START,
            OWN_WORLD.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
        );
        if script.is_null() {
            return None;
        }
        (switch.connect)(
            manager,
            CHANNEL_SIGNAL.as_ptr(),
            message_received,
            view,
            std::ptr::null_mut(),
            0,
        );
        let registered =
            (switch.register_channel)(manager, CHANNEL.as_ptr(), OWN_WORLD.as_ptr()) != 0;
        if registered {
            (api.add_script)(manager, script);
        }
        (api.script_unref)(script);
        registered.then(|| hook_core::auto_update_is_on(folder))
    }
}

unsafe extern "C" fn message_received(
    _manager: *mut c_void,
    message: *mut c_void,
    reply: *mut c_void,
    view: *mut c_void,
) -> c_int {
    if let (Some(switch), Some(folder)) = (SWITCH.get(), log::folder()) {
        unsafe {
            (switch.reply)(reply, message);
            change(switch, folder, message, view);
        }
    }
    1
}

unsafe fn change(switch: &SwitchApi, folder: &Path, message: *mut c_void, view: *mut c_void) {
    unsafe {
        let uri = (switch.get_uri)(view);
        if uri.is_null() || !hook_core::is_app_page(CStr::from_ptr(uri).to_bytes()) {
            return;
        }
        let word = (switch.value_to_string)(message);
        if word.is_null() {
            return;
        }
        let on = match CStr::from_ptr(word).to_bytes() {
            b"on" => Some(true),
            b"off" => Some(false),
            _ => None,
        };
        (switch.free)(word.cast());
        let Some(on) = on else { return };
        let answer = hook_core::auto_update_answer(hook_core::set_auto_update(folder, on));
        if let Ok(answer) = CString::new(answer) {
            (switch.run_script)(
                view,
                answer.as_ptr(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );
        }
    }
}
