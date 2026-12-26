use std::ffi::{CStr, CString, c_int, c_void};
use std::path::Path;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicPtr, Ordering};

use crate::ffi::{Api, INJECT_AT_DOCUMENT_START, INJECT_TOP_FRAME, MessageFn, PageApi};

const OWN_WORLD: &CStr = c"modranth";
const PRIORITY_DEFAULT: c_int = 0;

static API: OnceLock<PageApi> = OnceLock::new();
static VIEW: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());

pub struct Channel {
    pub name: &'static CStr,
    pub signal: &'static CStr,
    pub forward: &'static CStr,
    pub received: MessageFn,
}

pub unsafe fn listen(
    api: &Api,
    webkit: &Path,
    view: *mut c_void,
    manager: *mut c_void,
    channel: &Channel,
) -> Option<()> {
    let found = PageApi::resolve(webkit)?;
    let page = API.get_or_init(|| found);
    unsafe {
        let script = (page.script_new)(
            channel.forward.as_ptr(),
            INJECT_TOP_FRAME,
            INJECT_AT_DOCUMENT_START,
            OWN_WORLD.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
        );
        if script.is_null() {
            return None;
        }
        (page.connect)(
            manager,
            channel.signal.as_ptr(),
            channel.received,
            view,
            std::ptr::null_mut(),
            0,
        );
        let registered =
            (page.register_channel)(manager, channel.name.as_ptr(), OWN_WORLD.as_ptr()) != 0;
        if registered {
            (api.add_script)(manager, script);
        }
        (api.script_unref)(script);
        registered.then_some(())
    }
}

pub unsafe fn read(message: *mut c_void, reply: *mut c_void, view: *mut c_void) -> Option<String> {
    let page = API.get()?;
    unsafe {
        (page.reply)(reply, message);
        if !shows_app(page, view) {
            return None;
        }
        let word = (page.value_to_string)(message);
        if word.is_null() {
            return None;
        }
        let text = CStr::from_ptr(word).to_string_lossy().into_owned();
        (page.free)(word.cast());
        Some(text)
    }
}

unsafe fn shows_app(page: &PageApi, view: *mut c_void) -> bool {
    unsafe {
        let uri = (page.get_uri)(view);
        !uri.is_null() && hook_core::is_app_page(CStr::from_ptr(uri).to_bytes())
    }
}

pub unsafe fn run(view: *mut c_void, script: &CStr) {
    if let Some(page) = API.get() {
        unsafe {
            (page.run_script)(
                view,
                script.as_ptr(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );
        }
    }
}

pub unsafe fn remember(view: *mut c_void) {
    let old = VIEW.load(Ordering::Acquire);
    if let Some(page) = API.get().filter(|_| old != view) {
        unsafe {
            if !old.is_null() {
                (page.remove_weak_pointer)(old, VIEW.as_ptr());
            }
            VIEW.store(view, Ordering::Release);
            (page.add_weak_pointer)(view, VIEW.as_ptr());
        }
    }
}

pub fn run_in_remembered(script: &str) {
    if let (Some(page), Ok(script)) = (API.get(), CString::new(script)) {
        unsafe {
            (page.idle_add)(
                PRIORITY_DEFAULT,
                on_main_thread,
                script.into_raw().cast(),
                std::ptr::null_mut(),
            );
        }
    }
}

unsafe extern "C" fn on_main_thread(script: *mut c_void) -> c_int {
    unsafe {
        let script = CString::from_raw(script.cast());
        let view = VIEW.load(Ordering::Acquire);
        if !view.is_null() && API.get().is_some_and(|page| shows_app(page, view)) {
            run(view, &script);
        } else {
            hook_core::page_restarted();
        }
    }
    0
}
