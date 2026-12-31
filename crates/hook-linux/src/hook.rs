use std::ffi::{CStr, CString, c_char, c_void};
use std::num::NonZeroUsize;
use std::path::PathBuf;
use std::sync::OnceLock;

use hook_core::guard;

use crate::ffi::{Api, INJECT_AT_DOCUMENT_START, INJECT_TOP_FRAME};
use crate::{ai, auto_update, log, version};

const APP_URIS: [&CStr; 2] = [c"tauri://localhost", c"tauri://localhost/"];
const MARKER_KEY: &CStr = c"modranth-linux-script";

static MARKER: u8 = 1;
static SOURCE: OnceLock<Option<String>> = OnceLock::new();

pub unsafe fn before_load(
    entry: &str,
    original: Option<NonZeroUsize>,
    view: *mut c_void,
    uri: impl FnOnce() -> *const c_char,
) {
    if !hook_core::is_active() {
        return;
    }
    let errno = unsafe { *libc::__errno_location() };
    let result = match original {
        None => Err("original function missing"),
        Some(original) => unsafe { register(original, view, uri()) },
    };
    log::step(&match result {
        Ok(detail) => format!("{entry} target=app {detail}"),
        Err(reason) => {
            guard::no_page();
            format!("{entry} skipped: {reason}")
        }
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
        let source = source().ok_or("bundle missing")?;
        let auto_update = auto_update::listen(&api, &webkit, view, manager);
        let ai = ai::listen(&api, &webkit, view, manager);
        if ai.is_none() {
            guard::no_page();
        }
        let source = with_facts(source, auto_update, ai).ok_or("bundle unusable")?;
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

pub fn source() -> Option<&'static str> {
    SOURCE
        .get_or_init(|| {
            hook_core::read_script(
                log::folder(),
                crate::LIBRARY_NAME,
                env!("CARGO_PKG_VERSION"),
            )
        })
        .as_deref()
}

fn with_facts(
    source: &str,
    auto_update: Option<bool>,
    ai: Option<(bool, PathBuf)>,
) -> Option<CString> {
    let started = std::time::Instant::now();
    let app_version = version::app_version();
    let facts = hook_core::facts_json(
        env!("CARGO_PKG_VERSION"),
        app_version.as_ref().map(|v| v.text.as_str()),
        "linux",
        auto_update,
        log::folder().and_then(hook_core::read_preset),
        ai.as_ref().map(|(on, program)| (*on, program.as_path())),
    );
    let wrapped = hook_core::wrap_script(source, &facts)?;
    log::step(&format!(
        "script_loaded bytes={} app_version={} source={} version_us={}",
        source.len(),
        app_version.as_ref().map_or("null", |v| v.text.as_str()),
        app_version.as_ref().map_or("none", |v| v.source),
        started.elapsed().as_micros()
    ));
    CString::new(wrapped).ok()
}
