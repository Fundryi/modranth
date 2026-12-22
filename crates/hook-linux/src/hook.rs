use std::ffi::{CStr, CString, c_char, c_void};
use std::num::NonZeroUsize;
use std::sync::OnceLock;

use crate::ffi::{Api, INJECT_AT_DOCUMENT_START, INJECT_TOP_FRAME};
use crate::{attach, log, version};

const APP_URIS: [&CStr; 2] = [c"tauri://localhost", c"tauri://localhost/"];
const MARKER_KEY: &CStr = c"modranth-linux-script";

static MARKER: u8 = 1;
static SCRIPT: OnceLock<Option<CString>> = OnceLock::new();

pub unsafe fn before_load(
    entry: &str,
    original: Option<NonZeroUsize>,
    view: *mut c_void,
    uri: impl FnOnce() -> *const c_char,
) {
    if !attach::is_active() {
        return;
    }
    let errno = unsafe { *libc::__errno_location() };
    let result = match original {
        None => Err("original function missing"),
        Some(original) => unsafe { register(original, view, uri()) },
    };
    log::step(&match result {
        Ok(detail) => format!("{entry} target=app {detail}"),
        Err(reason) => format!("{entry} skipped: {reason}"),
    });
    unsafe { *libc::__errno_location() = errno };
}

unsafe fn register(
    original: NonZeroUsize,
    view: *mut c_void,
    uri: *const c_char,
) -> Result<String, &'static str> {
    unsafe {
        if view.is_null() || uri.is_null() || !APP_URIS.contains(&CStr::from_ptr(uri)) {
            return Err("not the app page");
        }
        if libc::syscall(libc::SYS_gettid) != i64::from(libc::getpid()) {
            return Err("not the main thread");
        }
        let (api, webkit) = Api::resolve(original)?;
        let manager = (api.get_manager)(view);
        if manager.is_null() {
            return Err("no content manager");
        }
        if !(api.get_data)(manager, MARKER_KEY.as_ptr()).is_null() {
            return Err("already registered");
        }
        let source = SCRIPT
            .get_or_init(load_script)
            .as_ref()
            .ok_or("bundle missing")?;
        let script = (api.script_new)(
            source.as_ptr(),
            INJECT_TOP_FRAME,
            INJECT_AT_DOCUMENT_START,
            std::ptr::null(),
            std::ptr::null(),
        );
        if script.is_null() {
            return Err("no user script");
        }
        (api.set_data)(
            manager,
            MARKER_KEY.as_ptr(),
            (&raw const MARKER).cast_mut().cast(),
        );
        (api.add_script)(manager, script);
        (api.script_unref)(script);
        Ok(format!("script_registered webkit=\"{}\"", webkit.display()))
    }
}

fn load_script() -> Option<CString> {
    let source = std::fs::read(log::folder()?.join(log::BUNDLE_FILE)).ok()?;
    let bytes = source.len();
    let started = std::time::Instant::now();
    let app_version = version::app_version();
    let facts = hook_core::facts_json(
        env!("CARGO_PKG_VERSION"),
        app_version.as_ref().map(|v| v.text.as_str()),
        "linux",
    );
    let wrapped = hook_core::wrap_script(&String::from_utf8(source).ok()?, &facts)?;
    log::step(&format!(
        "script_loaded bytes={bytes} app_version={} source={} version_us={}",
        app_version.as_ref().map_or("null", |v| v.text.as_str()),
        app_version.as_ref().map_or("none", |v| v.source),
        started.elapsed().as_micros()
    ));
    CString::new(wrapped).ok()
}
