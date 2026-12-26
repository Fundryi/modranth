use std::ffi::{CStr, c_char, c_int, c_void};
use std::ptr::NonNull;

pub type Object = NonNull<c_void>;
pub type Selector = *const c_void;
pub type LoadRequestFn = unsafe extern "C" fn(*mut c_void, Selector, *mut c_void) -> *mut c_void;

pub type MessageFn = unsafe extern "C" fn(*mut c_void, Selector, *mut c_void, *mut c_void);

type SendFn = unsafe extern "C" fn(*mut c_void, Selector) -> *mut c_void;
type SendObjectFn = unsafe extern "C" fn(*mut c_void, Selector, *mut c_void) -> *mut c_void;
type SendBytesFn =
    unsafe extern "C" fn(*mut c_void, Selector, *const u8, usize, usize) -> *mut c_void;
type SendTextFn = unsafe extern "C" fn(*mut c_void, Selector) -> *const c_char;
type SendTestFn = unsafe extern "C" fn(*mut c_void, Selector, *mut c_void) -> i8;
type SendWorldScriptFn =
    unsafe extern "C" fn(*mut c_void, Selector, *mut c_void, isize, i8, *mut c_void) -> *mut c_void;
type SendReceiverFn =
    unsafe extern "C" fn(*mut c_void, Selector, *mut c_void, *mut c_void, *mut c_void);
type SendPairFn = unsafe extern "C" fn(*mut c_void, Selector, *mut c_void, *mut c_void);
type SendScriptFn =
    unsafe extern "C" fn(*mut c_void, Selector, *mut c_void, isize, i8) -> *mut c_void;

const UTF8: usize = 4;
const AT_DOCUMENT_START: isize = 0;
const TOP_FRAME_ONLY: i8 = 1;
const ASSOCIATION_ASSIGN: usize = 0;

#[link(name = "objc")]
unsafe extern "C" {
    fn objc_getClass(name: *const c_char) -> *mut c_void;
    fn sel_registerName(name: *const c_char) -> Selector;
    fn class_getInstanceMethod(class: *mut c_void, name: Selector) -> *mut c_void;
    fn method_setImplementation(method: *mut c_void, code: *const c_void) -> *const c_void;
    fn objc_msgSend();
    fn objc_allocateClassPair(
        parent: *mut c_void,
        name: *const c_char,
        extra_bytes: usize,
    ) -> *mut c_void;
    fn objc_registerClassPair(class: *mut c_void);
    fn class_addMethod(
        class: *mut c_void,
        name: Selector,
        code: *const c_void,
        types: *const c_char,
    ) -> i8;
    fn objc_getAssociatedObject(object: *mut c_void, key: *const c_void) -> *mut c_void;
    fn objc_setAssociatedObject(
        object: *mut c_void,
        key: *const c_void,
        value: *mut c_void,
        policy: usize,
    );
    pub fn objc_initWeak(place: *mut *mut c_void, object: *mut c_void) -> *mut c_void;
    pub fn objc_loadWeakRetained(place: *mut *mut c_void) -> *mut c_void;
    pub fn objc_destroyWeak(place: *mut *mut c_void);
}

unsafe extern "C" {
    static _dispatch_main_q: c_void;
    pub fn pthread_main_np() -> c_int;
    fn dispatch_async_f(
        queue: *const c_void,
        context: *mut c_void,
        work: unsafe extern "C" fn(*mut c_void),
    );
}

pub fn run_on_main_thread(work: unsafe extern "C" fn(*mut c_void), context: *mut c_void) {
    unsafe { dispatch_async_f(&raw const _dispatch_main_q, context, work) };
}

pub fn class(name: &CStr) -> Option<Object> {
    NonNull::new(unsafe { objc_getClass(name.as_ptr()) })
}

fn selector(name: &CStr) -> Selector {
    unsafe { sel_registerName(name.as_ptr()) }
}

pub unsafe fn replace_method(
    class: Object,
    name: &CStr,
    code: *const c_void,
) -> Option<NonNull<c_void>> {
    unsafe {
        let method = NonNull::new(class_getInstanceMethod(class.as_ptr(), selector(name)))?;
        NonNull::new(method_setImplementation(method.as_ptr(), code).cast_mut())
    }
}

pub unsafe fn get(object: Object, name: &CStr) -> Option<Object> {
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendFn>(objc_msgSend);
        NonNull::new(send(object.as_ptr(), selector(name)))
    }
}

pub unsafe fn call(object: Object, name: &CStr, argument: Object) -> Option<Object> {
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendObjectFn>(objc_msgSend);
        NonNull::new(send(object.as_ptr(), selector(name), argument.as_ptr()))
    }
}

pub unsafe fn run(object: Object, name: &CStr, argument: Object) {
    unsafe {
        let send = std::mem::transmute::<
            unsafe extern "C" fn(),
            unsafe extern "C" fn(*mut c_void, Selector, *mut c_void),
        >(objc_msgSend);
        send(object.as_ptr(), selector(name), argument.as_ptr());
    }
}

pub unsafe fn release(object: Object) {
    unsafe {
        let send = std::mem::transmute::<
            unsafe extern "C" fn(),
            unsafe extern "C" fn(*mut c_void, Selector),
        >(objc_msgSend);
        send(object.as_ptr(), selector(c"release"));
    }
}

pub fn string(text: &str) -> Option<Object> {
    unsafe {
        let empty = get(class(c"NSString")?, c"alloc")?;
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendBytesFn>(objc_msgSend);
        NonNull::new(send(
            empty.as_ptr(),
            selector(c"initWithBytes:length:encoding:"),
            text.as_ptr(),
            text.len(),
            UTF8,
        ))
    }
}

pub unsafe fn text(string: Object) -> Option<String> {
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendTextFn>(objc_msgSend);
        let text = send(string.as_ptr(), selector(c"UTF8String"));
        (!text.is_null()).then(|| CStr::from_ptr(text).to_string_lossy().into_owned())
    }
}

pub fn user_script(source: Object) -> Option<Object> {
    unsafe {
        let empty = get(class(c"WKUserScript")?, c"alloc")?;
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendScriptFn>(objc_msgSend);
        NonNull::new(send(
            empty.as_ptr(),
            selector(c"initWithSource:injectionTime:forMainFrameOnly:"),
            source.as_ptr(),
            AT_DOCUMENT_START,
            TOP_FRAME_ONLY,
        ))
    }
}

pub unsafe fn mark_once(object: Object, key: &'static u8) -> bool {
    let key = std::ptr::from_ref(key).cast::<c_void>();
    unsafe {
        if !objc_getAssociatedObject(object.as_ptr(), key).is_null() {
            return false;
        }
        let Some(value) = class(c"NSObject") else {
            return false;
        };
        objc_setAssociatedObject(object.as_ptr(), key, value.as_ptr(), ASSOCIATION_ASSIGN);
    }
    true
}

unsafe fn knows(class: Object, name: &CStr) -> bool {
    unsafe { !class_getInstanceMethod(class.as_ptr(), selector(name)).is_null() }
}

pub unsafe fn is(object: Object, name: &CStr) -> bool {
    unsafe {
        let send = std::mem::transmute::<
            unsafe extern "C" fn(),
            unsafe extern "C" fn(*mut c_void, Selector) -> i8,
        >(objc_msgSend);
        send(object.as_ptr(), selector(name)) != 0
    }
}

pub unsafe fn is_kind_of(object: Object, class: Object) -> bool {
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendTestFn>(objc_msgSend);
        send(object.as_ptr(), selector(c"isKindOfClass:"), class.as_ptr()) != 0
    }
}

pub unsafe fn user_script_in(source: Object, world: Object) -> Option<Object> {
    const INIT: &CStr = c"initWithSource:injectionTime:forMainFrameOnly:inContentWorld:";
    unsafe {
        let class = class(c"WKUserScript")?;
        if !knows(class, INIT) {
            return None;
        }
        let empty = get(class, c"alloc")?;
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendWorldScriptFn>(objc_msgSend);
        NonNull::new(send(
            empty.as_ptr(),
            selector(INIT),
            source.as_ptr(),
            AT_DOCUMENT_START,
            TOP_FRAME_ONLY,
            world.as_ptr(),
        ))
    }
}

pub unsafe fn add_receiver(
    manager: Object,
    receiver: Object,
    world: Object,
    channel: Object,
) -> bool {
    const ADD: &CStr = c"addScriptMessageHandler:contentWorld:name:";
    unsafe {
        if !class(c"WKUserContentController").is_some_and(|class| knows(class, ADD)) {
            return false;
        }
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendReceiverFn>(objc_msgSend);
        send(
            manager.as_ptr(),
            selector(ADD),
            receiver.as_ptr(),
            world.as_ptr(),
            channel.as_ptr(),
        );
    }
    true
}

pub fn new_receiver(name: &CStr, code: MessageFn) -> Option<Object> {
    unsafe {
        let parent = class(c"NSObject")?;
        let class = NonNull::new(objc_allocateClassPair(parent.as_ptr(), name.as_ptr(), 0))?;
        class_addMethod(
            class.as_ptr(),
            selector(c"userContentController:didReceiveScriptMessage:"),
            code as *const c_void,
            c"v@:@@".as_ptr(),
        );
        objc_registerClassPair(class.as_ptr());
        get(class, c"new")
    }
}

pub unsafe fn run_script(view: Object, script: Object) {
    unsafe {
        let send = std::mem::transmute::<unsafe extern "C" fn(), SendPairFn>(objc_msgSend);
        send(
            view.as_ptr(),
            selector(c"evaluateJavaScript:completionHandler:"),
            script.as_ptr(),
            std::ptr::null_mut(),
        );
    }
}
