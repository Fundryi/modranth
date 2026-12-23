use std::ffi::{CStr, CString, OsString, c_int, c_void};
use std::io;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::OnceLock;
use std::thread;

use hook_core::{SELF_UPDATE_COMMAND, SELF_UPDATE_DELAY};

use crate::ffi::{Api, INJECT_AT_DOCUMENT_START, INJECT_TOP_FRAME, SwitchApi};
use crate::{hook, log};

const PROGRAM_FILE: &str = "modranth";
const KEPT_VARIABLES: [&str; 18] = [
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
    "CURL_CA_BUNDLE",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
];
const OWN_WORLD: &CStr = c"modranth";
const CHANNEL: &CStr = c"modranthAutoUpdate";
const CHANNEL_SIGNAL: &CStr = c"script-message-with-reply-received::modranthAutoUpdate";
const FORWARD_BOTH_WORDS: &CStr = c"for (const word of ['on', 'off']) window.addEventListener('modranth:auto-update:' + word, () => window.webkit.messageHandlers.modranthAutoUpdate.postMessage(word))";

static SWITCH: OnceLock<SwitchApi> = OnceLock::new();

pub fn begin() {
    let Some(folder) = log::folder().filter(|folder| hook_core::self_update_is_due(folder)) else {
        return;
    };
    let environment: Vec<(&str, OsString)> = KEPT_VARIABLES
        .into_iter()
        .filter_map(|name| Some((name, std::env::var_os(name)?)))
        .collect();
    let _ = thread::Builder::new().spawn(move || {
        thread::sleep(SELF_UPDATE_DELAY);
        hook::source();
        if !hook_core::self_update_is_due(folder) {
            return;
        }
        match start(&folder.join(PROGRAM_FILE), environment) {
            Ok(mut program) => {
                log::step("self_update started");
                let _ = program.wait();
            }
            Err(error) => log::step(&format!("self_update failed: {error}")),
        }
    });
}

fn start(program: &Path, environment: Vec<(&str, OsString)>) -> io::Result<Child> {
    Command::new(program)
        .arg(SELF_UPDATE_COMMAND)
        .env_clear()
        .envs(environment)
        .current_dir("/")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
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

fn is_app_page(uri: &[u8]) -> bool {
    uri.strip_prefix(b"tauri://localhost")
        .is_some_and(|rest| matches!(rest, [] | [b'/' | b'?' | b'#', ..]))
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
        if uri.is_null() || !is_app_page(CStr::from_ptr(uri).to_bytes()) {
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
