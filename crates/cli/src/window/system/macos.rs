use std::ffi::{CStr, c_char, c_void};
use std::ptr::null_mut;
use std::time::Duration;

use slint::Timer;

use super::super::ui::MainWindow;

type Object = *mut c_void;
type Selector = *const c_void;

static ICON: &[u8] = include_bytes!("../../../modranth.icns");

#[link(name = "objc")]
unsafe extern "C" {
    fn objc_getClass(name: *const c_char) -> Object;
    fn sel_registerName(name: *const c_char) -> Selector;
    fn objc_msgSend();
}

pub fn apply_look(_ui: &MainWindow) {
    unsafe { show_icon() };
    Timer::single_shot(Duration::ZERO, || unsafe { close_window_on_quit() });
}

pub fn leave_dock() {
    const ACCESSORY: isize = 1;
    unsafe {
        let app = get(class(c"NSApplication"), c"sharedApplication");
        at_index(app, c"setActivationPolicy:", ACCESSORY);
    }
}

fn class(name: &CStr) -> Object {
    unsafe { objc_getClass(name.as_ptr()) }
}

fn selector(name: &CStr) -> Selector {
    unsafe { sel_registerName(name.as_ptr()) }
}

unsafe fn get(object: Object, name: &CStr) -> Object {
    type Send = unsafe extern "C" fn(Object, Selector) -> Object;
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), Send>(objc_msgSend);
        send(object, selector(name))
    }
}

unsafe fn pass(object: Object, name: &CStr, argument: Object) -> Object {
    type Send = unsafe extern "C" fn(Object, Selector, Object) -> Object;
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), Send>(objc_msgSend);
        send(object, selector(name), argument)
    }
}

unsafe fn at_index(object: Object, name: &CStr, index: isize) -> Object {
    type Send = unsafe extern "C" fn(Object, Selector, isize) -> Object;
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), Send>(objc_msgSend);
        send(object, selector(name), index)
    }
}

unsafe fn show_icon() {
    type Send = unsafe extern "C" fn(Object, Selector, *const u8, usize) -> Object;
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), Send>(objc_msgSend);
        let data = send(
            class(c"NSData"),
            selector(c"dataWithBytes:length:"),
            ICON.as_ptr(),
            ICON.len(),
        );
        let image = pass(get(class(c"NSImage"), c"alloc"), c"initWithData:", data);
        if !image.is_null() {
            let app = get(class(c"NSApplication"), c"sharedApplication");
            pass(app, c"setApplicationIconImage:", image);
        }
    }
}

unsafe fn close_window_on_quit() {
    type Find = unsafe extern "C" fn(Object, Selector, Object, Selector) -> isize;
    type SetAction = unsafe extern "C" fn(Object, Selector, Selector);
    unsafe {
        let app = get(class(c"NSApplication"), c"sharedApplication");
        let bar = get(app, c"mainMenu");
        if bar.is_null() || get(bar, c"numberOfItems").is_null() {
            return;
        }
        let menu = get(at_index(bar, c"itemAtIndex:", 0), c"submenu");
        if menu.is_null() {
            return;
        }
        let find = std::mem::transmute::<unsafe extern "C" fn(), Find>(objc_msgSend);
        let index = find(
            menu,
            selector(c"indexOfItemWithTarget:andAction:"),
            null_mut(),
            selector(c"terminate:"),
        );
        if index < 0 {
            return;
        }
        let quit = at_index(menu, c"itemAtIndex:", index);
        let set = std::mem::transmute::<unsafe extern "C" fn(), SetAction>(objc_msgSend);
        set(quit, selector(c"setAction:"), selector(c"performClose:"));
    }
}
