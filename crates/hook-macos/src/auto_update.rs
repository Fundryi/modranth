use std::ffi::{OsString, c_void};
use std::io;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::ptr::NonNull;
use std::sync::OnceLock;
use std::thread;

use hook_core::{SELF_UPDATE_COMMAND, SELF_UPDATE_DELAY};

use crate::objc::{self, Object, Selector};
use crate::{hook, log};

const PROGRAM_FILE: &str = "modranth";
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
const OWN_WORLD: &str = "modranth";
const CHANNEL: &str = "modranthAutoUpdate";
const FORWARD_BOTH_WORDS: &str = "for (const word of ['on', 'off']) window.addEventListener('modranth:auto-update:' + word, () => window.webkit.messageHandlers.modranthAutoUpdate.postMessage(word))";

static RECEIVER: OnceLock<Option<usize>> = OnceLock::new();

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

pub unsafe fn listen(manager: Object) -> Option<bool> {
    let folder = log::folder()?;
    let receiver = NonNull::new((*RECEIVER.get_or_init(new_receiver))? as *mut c_void)?;
    unsafe {
        let name = objc::string(OWN_WORLD)?;
        let world = objc::call(objc::class(c"WKContentWorld")?, c"worldWithName:", name);
        objc::release(name);
        let world = world?;
        let source = objc::string(FORWARD_BOTH_WORDS)?;
        let script = objc::user_script_in(source, world);
        objc::release(source);
        let script = script?;
        let channel = objc::string(CHANNEL)?;
        let added = objc::add_receiver(manager, receiver, world, channel);
        objc::release(channel);
        if added {
            objc::run(manager, c"addUserScript:", script);
        }
        objc::release(script);
        added.then(|| hook_core::auto_update_is_on(folder))
    }
}

fn new_receiver() -> Option<usize> {
    objc::new_receiver(c"ModranthAutoUpdate", message_received)
        .map(|receiver| receiver.as_ptr() as usize)
}

fn is_app_page(address: &str) -> bool {
    address
        .strip_prefix("tauri://localhost")
        .is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#']))
}

unsafe extern "C" fn message_received(
    _this: *mut c_void,
    _name: Selector,
    _manager: *mut c_void,
    message: *mut c_void,
) {
    if let (Some(message), Some(folder)) = (NonNull::new(message), log::folder()) {
        unsafe { change(folder, message) };
    }
}

unsafe fn change(folder: &Path, message: Object) -> Option<()> {
    unsafe {
        let frame = objc::get(message, c"frameInfo")?;
        let view = objc::get(message, c"webView")?;
        let address = objc::get(view, c"URL").and_then(|url| objc::get(url, c"absoluteString"))?;
        if !objc::is(frame, c"isMainFrame") || !is_app_page(&objc::text(address)?) {
            return None;
        }
        let word = objc::get(message, c"body")?;
        if !objc::is_kind_of(word, objc::class(c"NSString")?) {
            return None;
        }
        let on = match objc::text(word)?.as_str() {
            "on" => true,
            "off" => false,
            _ => return None,
        };
        let answer = hook_core::auto_update_answer(hook_core::set_auto_update(folder, on));
        let answer = objc::string(&answer)?;
        objc::run_script(view, answer);
        objc::release(answer);
        Some(())
    }
}
