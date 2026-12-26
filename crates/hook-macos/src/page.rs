use std::ffi::{CStr, c_void};
use std::ptr::NonNull;
use std::sync::OnceLock;
use std::sync::atomic::AtomicPtr;

use crate::objc::{self, MessageFn, Object};

const OWN_WORLD: &str = "modranth";

static VIEW: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());

pub struct Channel {
    pub class: &'static CStr,
    pub name: &'static str,
    pub forward: &'static str,
    pub received: MessageFn,
    pub receiver: OnceLock<Option<usize>>,
}

pub unsafe fn listen(manager: Object, channel: &'static Channel) -> Option<()> {
    let receiver = channel.receiver.get_or_init(|| {
        objc::new_receiver(channel.class, channel.received)
            .map(|receiver| receiver.as_ptr() as usize)
    });
    let receiver = NonNull::new((*receiver)? as *mut c_void)?;
    unsafe {
        let worlds = objc::class(c"WKContentWorld")?;
        let name = objc::string(OWN_WORLD)?;
        let world = objc::call(worlds, c"worldWithName:", name);
        objc::release(name);
        let world = world?;
        let source = objc::string(channel.forward)?;
        let script = objc::user_script_in(source, world);
        objc::release(source);
        let script = script?;
        let name = objc::string(channel.name)?;
        let added = objc::add_receiver(manager, receiver, world, name);
        objc::release(name);
        if added {
            objc::run(manager, c"addUserScript:", script);
        }
        objc::release(script);
        added.then_some(())
    }
}

pub unsafe fn read(message: *mut c_void) -> Option<(Object, String)> {
    let message = NonNull::new(message)?;
    unsafe {
        let frame = objc::get(message, c"frameInfo")?;
        let view = objc::get(message, c"webView")?;
        if !objc::is(frame, c"isMainFrame") || !shows_app(view) {
            return None;
        }
        let word = objc::get(message, c"body")?;
        if !objc::is_kind_of(word, objc::class(c"NSString")?) {
            return None;
        }
        Some((view, objc::text(word)?))
    }
}

unsafe fn shows_app(view: Object) -> bool {
    unsafe {
        objc::get(view, c"URL")
            .and_then(|url| objc::get(url, c"absoluteString"))
            .and_then(|address| objc::text(address))
            .is_some_and(|address| hook_core::is_app_page(address.as_bytes()))
    }
}

pub unsafe fn run(view: Object, script: &str) {
    if let Some(script) = objc::string(script) {
        unsafe {
            objc::run_script(view, script);
            objc::release(script);
        }
    }
}

pub unsafe fn remember(view: Object) {
    unsafe {
        objc::objc_destroyWeak(VIEW.as_ptr());
        objc::objc_initWeak(VIEW.as_ptr(), view.as_ptr());
    }
}

pub fn run_in_remembered(script: &str) {
    let script = Box::into_raw(Box::new(script.to_owned()));
    objc::run_on_main_thread(on_main_thread, script.cast());
}

unsafe extern "C" fn on_main_thread(script: *mut c_void) {
    unsafe {
        let script = Box::from_raw(script.cast::<String>());
        let Some(view) = NonNull::new(objc::objc_loadWeakRetained(VIEW.as_ptr())) else {
            hook_core::page_restarted();
            return;
        };
        if shows_app(view) {
            run(view, &script);
        } else {
            hook_core::page_restarted();
        }
        objc::release(view);
    }
}
