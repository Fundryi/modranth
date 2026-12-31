use std::ffi::c_void;
use std::path::PathBuf;
use std::ptr::NonNull;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicPtr, Ordering};

use hook_core::guard;

use crate::objc::{self, LoadRequestFn, Object, Selector};
use crate::{ai, auto_update, log};

const APP_ADDRESSES: [&str; 2] = ["tauri://localhost", "tauri://localhost/"];

static MARKER: u8 = 1;
static SOURCE: OnceLock<Option<String>> = OnceLock::new();
static ORIGINAL: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());

pub fn install() -> Result<(), &'static str> {
    let view = objc::class(c"WKWebView").ok_or("no WKWebView")?;
    let code = load_request as *const c_void;
    let original =
        unsafe { objc::replace_method(view, c"loadRequest:", code) }.ok_or("no loadRequest")?;
    ORIGINAL.store(original.as_ptr(), Ordering::Release);
    Ok(())
}

unsafe extern "C" fn load_request(
    view: *mut c_void,
    name: Selector,
    request: *mut c_void,
) -> *mut c_void {
    if hook_core::is_active() {
        log::step(&match unsafe { register(view, request) } {
            Ok(()) => "load_request target=app script_registered webkit=\"system\"".to_owned(),
            Err(reason) => {
                guard::no_page();
                format!("load_request skipped: {reason}")
            }
        });
    }
    let Some(original) = NonNull::new(ORIGINAL.load(Ordering::Acquire)) else {
        return std::ptr::null_mut();
    };
    unsafe {
        std::mem::transmute::<*mut c_void, LoadRequestFn>(original.as_ptr())(view, name, request)
    }
}

unsafe fn register(view: *mut c_void, request: *mut c_void) -> Result<(), &'static str> {
    unsafe {
        let address = NonNull::new(request)
            .and_then(|request| objc::get(request, c"URL"))
            .and_then(|url| objc::get(url, c"absoluteString"))
            .and_then(|address| objc::text(address));
        if !address.is_some_and(|address| APP_ADDRESSES.contains(&address.as_str())) {
            return Err("not the app page");
        }
        if objc::pthread_main_np() == 0 {
            return Err("not the main thread");
        }
        let manager = NonNull::new(view)
            .and_then(|view| objc::get(view, c"configuration"))
            .and_then(|configuration| objc::get(configuration, c"userContentController"))
            .ok_or("no content manager")?;
        let source = source().ok_or("bundle missing")?;
        if !objc::mark_once(manager, &MARKER) {
            return Err("already registered");
        }
        let (auto_update, ai) = (auto_update::listen(manager), ai::listen(manager));
        if ai.is_none() {
            guard::no_page();
        }
        let source = with_facts(source, auto_update, ai).ok_or("bundle unusable")?;
        let script = objc::user_script(source).ok_or("no user script")?;
        objc::run(manager, c"addUserScript:", script);
        objc::release(script);
        objc::release(source);
        Ok(())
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
) -> Option<Object> {
    let app_version = app_version();
    let facts = hook_core::facts_json(
        env!("CARGO_PKG_VERSION"),
        app_version.as_deref(),
        "macos",
        auto_update,
        log::folder().and_then(hook_core::read_preset),
        ai.as_ref().map(|(on, program)| (*on, program.as_path())),
    );
    let wrapped = hook_core::wrap_script(source, &facts)?;
    log::step(&format!(
        "script_loaded bytes={} app_version={} source=bundle",
        source.len(),
        app_version.as_deref().unwrap_or("null"),
    ));
    objc::string(&wrapped)
}

fn app_version() -> Option<String> {
    unsafe {
        let bundle = objc::get(objc::class(c"NSBundle")?, c"mainBundle")?;
        let key = objc::string("CFBundleShortVersionString")?;
        let version = objc::call(bundle, c"objectForInfoDictionaryKey:", key);
        objc::release(key);
        objc::text(version?)
    }
}
