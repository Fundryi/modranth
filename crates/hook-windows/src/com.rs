use std::ffi::c_void;
use std::fmt;
use std::sync::atomic::{AtomicU32, AtomicUsize, Ordering, fence};

use windows_sys::Win32::Foundation::{E_NOINTERFACE, E_POINTER, S_OK};
use windows_sys::Win32::System::Memory::{PAGE_PROTECTION_FLAGS, PAGE_READWRITE, VirtualProtect};
use windows_sys::core::{GUID, HRESULT};

pub const IID_IUNKNOWN: GUID = GUID::from_u128(0x00000000_0000_0000_c000_000000000046);
pub const IID_ENVIRONMENT10: GUID = GUID::from_u128(0xee0eb9df_6f12_46ce_b53f_3f47b9c928e0);
pub const IID_ENV_COMPLETED: GUID = GUID::from_u128(0x4e8a3389_c9d8_4bd2_b6b5_124fee6cc14d);
pub const IID_CONTROLLER_COMPLETED: GUID = GUID::from_u128(0x6c4819f3_c9b7_4260_8127_c9f5bde7f68c);
pub const IID_ADD_SCRIPT_COMPLETED: GUID = GUID::from_u128(0xb99369f3_9b11_47b5_bc6f_8e7895fcea17);

pub const IID_MESSAGE_RECEIVED: GUID = GUID::from_u128(0x57213f19_00e6_49fa_8e07_898ea01ecbd2);

pub const SLOT_QUERY_INTERFACE: usize = 0;
pub const SLOT_ADD_REF: usize = 1;
pub const SLOT_RELEASE: usize = 2;
pub const SLOT_HANDLER_INVOKE: usize = 3;
pub const SLOT_ENV_CREATE_CONTROLLER: usize = 3;
pub const SLOT_ENV10_CREATE_CONTROLLER_WITH_OPTIONS: usize = 21;
pub const SLOT_CONTROLLER_CORE_WEBVIEW2: usize = 25;
pub const SLOT_WEBVIEW_SOURCE: usize = 4;
pub const SLOT_WEBVIEW_ADD_SCRIPT: usize = 27;
pub const SLOT_WEBVIEW_EXECUTE_SCRIPT: usize = 29;
pub const SLOT_WEBVIEW_ADD_MESSAGE_RECEIVED: usize = 34;
pub const SLOT_MESSAGE_SOURCE: usize = 3;
pub const SLOT_MESSAGE_JSON: usize = 4;

pub type InvokeFn = unsafe extern "system" fn(*mut c_void, HRESULT, *mut c_void) -> HRESULT;
type QueryInterfaceFn =
    unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> HRESULT;
type RefFn = unsafe extern "system" fn(*mut c_void) -> u32;

pub unsafe fn slot(obj: *mut c_void, index: usize) -> usize {
    unsafe {
        let vtable = *(obj as *const *const usize);
        if vtable.is_null() {
            0
        } else {
            *vtable.add(index)
        }
    }
}

pub unsafe fn add_ref(obj: *mut c_void) {
    unsafe {
        let f: RefFn = std::mem::transmute(slot(obj, SLOT_ADD_REF));
        f(obj);
    }
}

pub unsafe fn release(obj: *mut c_void) {
    unsafe {
        let f: RefFn = std::mem::transmute(slot(obj, SLOT_RELEASE));
        f(obj);
    }
}

pub unsafe fn query_interface(obj: *mut c_void, iid: &GUID) -> Option<*mut c_void> {
    unsafe {
        let f: QueryInterfaceFn = std::mem::transmute(slot(obj, SLOT_QUERY_INTERFACE));
        let mut out = std::ptr::null_mut();
        (f(obj, iid, &mut out) >= 0 && !out.is_null()).then_some(out)
    }
}

pub unsafe fn invoke(handler: *mut c_void, hr: HRESULT, arg: *mut c_void) -> HRESULT {
    unsafe {
        let f: InvokeFn = std::mem::transmute(slot(handler, SLOT_HANDLER_INVOKE));
        f(handler, hr, arg)
    }
}

pub enum SlotPatch {
    Patched(usize),
    Already,
    Mismatch(usize),
    Null,
    ProtectFailed,
}

impl fmt::Display for SlotPatch {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SlotPatch::Patched(orig) => write!(f, "ok(orig={orig:#x})"),
            SlotPatch::Already => f.write_str("already"),
            SlotPatch::Mismatch(found) => write!(f, "skipped(mismatch found={found:#x})"),
            SlotPatch::Null => f.write_str("skipped(null)"),
            SlotPatch::ProtectFailed => f.write_str("skipped(VirtualProtect failed)"),
        }
    }
}

pub unsafe fn patch_slot(
    obj: *mut c_void,
    index: usize,
    hook: usize,
    saved: &AtomicUsize,
) -> SlotPatch {
    unsafe {
        let vtable = *(obj as *const *mut usize);
        if vtable.is_null() {
            return SlotPatch::Null;
        }
        patch_pointer(vtable.add(index), hook, saved)
    }
}

pub unsafe fn patch_pointer(entry: *mut usize, hook: usize, saved: &AtomicUsize) -> SlotPatch {
    unsafe {
        let entry_atomic = AtomicUsize::from_ptr(entry);
        let current = entry_atomic.load(Ordering::Acquire);
        if current == 0 {
            return SlotPatch::Null;
        }
        if current == hook {
            return SlotPatch::Already;
        }
        let mut old: PAGE_PROTECTION_FLAGS = 0;
        let size = size_of::<usize>();
        if VirtualProtect(entry.cast(), size, PAGE_READWRITE, &mut old) == 0 {
            return SlotPatch::ProtectFailed;
        }
        let patch = match saved.compare_exchange(0, current, Ordering::AcqRel, Ordering::Acquire) {
            Err(prev) if prev != current => SlotPatch::Mismatch(current),
            _ => {
                entry_atomic.store(hook, Ordering::Release);
                SlotPatch::Patched(current)
            }
        };
        let mut ignored: PAGE_PROTECTION_FLAGS = 0;
        VirtualProtect(entry.cast(), size, old, &mut ignored);
        patch
    }
}

#[repr(C)]
pub struct HandlerVtbl<F = InvokeFn> {
    query_interface: QueryInterfaceFn,
    add_ref: RefFn,
    release: RefFn,
    invoke: F,
}

impl<F: Copy> HandlerVtbl<F> {
    pub const fn new(invoke: F) -> Self {
        Self {
            query_interface: handler_query_interface,
            add_ref: handler_add_ref,
            release: handler_release,
            invoke,
        }
    }
}

#[repr(C)]
pub struct Handler {
    vtbl: *const c_void,
    refs: AtomicU32,
    iid: &'static GUID,
    pub inner: *mut c_void,
}

impl Handler {
    pub unsafe fn create<F>(
        vtbl: &'static HandlerVtbl<F>,
        iid: &'static GUID,
        inner: *mut c_void,
    ) -> *mut c_void {
        if !inner.is_null() {
            unsafe { add_ref(inner) };
        }
        Box::into_raw(Box::new(Handler {
            vtbl: (vtbl as *const HandlerVtbl<F>).cast(),
            refs: AtomicU32::new(1),
            iid,
            inner,
        }))
        .cast()
    }

    pub unsafe fn inner_of(this: *mut c_void) -> *mut c_void {
        unsafe { (*(this as *const Handler)).inner }
    }
}

fn same_guid(a: &GUID, b: &GUID) -> bool {
    a.data1 == b.data1 && a.data2 == b.data2 && a.data3 == b.data3 && a.data4 == b.data4
}

unsafe extern "system" fn handler_query_interface(
    this: *mut c_void,
    iid: *const GUID,
    out: *mut *mut c_void,
) -> HRESULT {
    unsafe {
        if out.is_null() {
            return E_POINTER;
        }
        *out = std::ptr::null_mut();
        if iid.is_null() {
            return E_POINTER;
        }
        let handler = &*(this as *const Handler);
        if same_guid(&*iid, &IID_IUNKNOWN) || same_guid(&*iid, handler.iid) {
            handler_add_ref(this);
            *out = this;
            S_OK
        } else {
            E_NOINTERFACE
        }
    }
}

unsafe extern "system" fn handler_add_ref(this: *mut c_void) -> u32 {
    unsafe {
        (*(this as *const Handler))
            .refs
            .fetch_add(1, Ordering::Relaxed)
            + 1
    }
}

unsafe extern "system" fn handler_release(this: *mut c_void) -> u32 {
    unsafe {
        let prev = (*(this as *const Handler))
            .refs
            .fetch_sub(1, Ordering::Release);
        if prev != 1 {
            return prev - 1;
        }
        fence(Ordering::Acquire);
        let handler = Box::from_raw(this as *mut Handler);
        if !handler.inner.is_null() {
            release(handler.inner);
        }
        0
    }
}
