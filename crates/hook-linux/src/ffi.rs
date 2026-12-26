use std::ffi::{CStr, OsStr, c_char, c_int, c_uint, c_void};
use std::num::NonZeroUsize;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};

const PROVIDER_PREFIX: &[u8] = b"libwebkit2gtk-4.1.so";
const PROVIDERS: [&CStr; 3] = [
    c"libwebkit2gtk-4.1.so.0",
    c"libwebkit2gtk-4.0.so.37",
    c"libwebkitgtk-6.0.so.4",
];

pub const INJECT_TOP_FRAME: c_int = 1;
pub const INJECT_AT_DOCUMENT_START: c_int = 0;

pub type LoadUriFn = unsafe extern "C" fn(*mut c_void, *const c_char);
pub type LoadRequestFn = unsafe extern "C" fn(*mut c_void, *mut c_void);
type RequestGetUriFn = unsafe extern "C" fn(*mut c_void) -> *const c_char;
type GetManagerFn = unsafe extern "C" fn(*mut c_void) -> *mut c_void;
type ScriptNewFn = unsafe extern "C" fn(
    *const c_char,
    c_int,
    c_int,
    *const *const c_char,
    *const *const c_char,
) -> *mut c_void;
type AddScriptFn = unsafe extern "C" fn(*mut c_void, *mut c_void);
type ScriptUnrefFn = unsafe extern "C" fn(*mut c_void);
type GetDataFn = unsafe extern "C" fn(*mut c_void, *const c_char) -> *mut c_void;
type SetDataFn = unsafe extern "C" fn(*mut c_void, *const c_char, *mut c_void);
type RegisterChannelFn = unsafe extern "C" fn(*mut c_void, *const c_char, *const c_char) -> c_int;
type WorldScriptNewFn = unsafe extern "C" fn(
    *const c_char,
    c_int,
    c_int,
    *const c_char,
    *const *const c_char,
    *const *const c_char,
) -> *mut c_void;
type GetUriFn = unsafe extern "C" fn(*mut c_void) -> *const c_char;
type RunScriptFn =
    unsafe extern "C" fn(*mut c_void, *const c_char, *mut c_void, *mut c_void, *mut c_void);
type ReplyFn = unsafe extern "C" fn(*mut c_void, *mut c_void);
type ValueToStringFn = unsafe extern "C" fn(*mut c_void) -> *mut c_char;
type FreeFn = unsafe extern "C" fn(*mut c_void);
type WeakPointerFn = unsafe extern "C" fn(*mut c_void, *mut *mut c_void);
type IdleAddFn = unsafe extern "C" fn(
    c_int,
    unsafe extern "C" fn(*mut c_void) -> c_int,
    *mut c_void,
    *mut c_void,
) -> c_uint;
pub type MessageFn =
    unsafe extern "C" fn(*mut c_void, *mut c_void, *mut c_void, *mut c_void) -> c_int;
type ConnectFn = unsafe extern "C" fn(
    *mut c_void,
    *const c_char,
    MessageFn,
    *mut c_void,
    *mut c_void,
    c_int,
) -> libc::c_ulong;

pub struct Api {
    pub get_manager: GetManagerFn,
    pub script_new: ScriptNewFn,
    pub add_script: AddScriptFn,
    pub script_unref: ScriptUnrefFn,
    pub get_data: GetDataFn,
    pub set_data: SetDataFn,
}

#[derive(Clone, Copy)]
pub struct PageApi {
    pub register_channel: RegisterChannelFn,
    pub script_new: WorldScriptNewFn,
    pub get_uri: GetUriFn,
    pub run_script: RunScriptFn,
    pub reply: ReplyFn,
    pub value_to_string: ValueToStringFn,
    pub free: FreeFn,
    pub connect: ConnectFn,
    pub add_weak_pointer: WeakPointerFn,
    pub remove_weak_pointer: WeakPointerFn,
    pub idle_add: IdleAddFn,
}

struct Provider {
    base: usize,
    path: PathBuf,
}

fn next(name: &CStr) -> Option<NonZeroUsize> {
    NonZeroUsize::new(unsafe { libc::dlsym(libc::RTLD_NEXT, name.as_ptr()) } as usize)
}

pub fn original(name: &CStr, own: usize) -> Option<NonZeroUsize> {
    let foreign = |address: &NonZeroUsize| address.get() != own;
    next(name).filter(foreign).or_else(|| {
        PROVIDERS.iter().find_map(|library| unsafe {
            let handle = libc::dlopen(library.as_ptr(), libc::RTLD_NOLOAD | libc::RTLD_LAZY);
            if handle.is_null() {
                return None;
            }
            let address = NonZeroUsize::new(libc::dlsym(handle, name.as_ptr()) as usize);
            libc::dlclose(handle);
            address.filter(foreign)
        })
    })
}

fn provider(address: usize) -> Option<Provider> {
    unsafe {
        let mut info: libc::Dl_info = std::mem::zeroed();
        if libc::dladdr(address as *const c_void, &mut info) == 0 || info.dli_fname.is_null() {
            return None;
        }
        Some(Provider {
            base: info.dli_fbase as usize,
            path: PathBuf::from(OsStr::from_bytes(CStr::from_ptr(info.dli_fname).to_bytes())),
        })
    }
}

pub fn own_path() -> Option<PathBuf> {
    provider(own_path as *const () as usize).map(|p| p.path)
}

pub unsafe fn request_uri(request: *mut c_void) -> *const c_char {
    match next(c"webkit_uri_request_get_uri") {
        Some(get_uri) if !request.is_null() => unsafe {
            std::mem::transmute::<usize, RequestGetUriFn>(get_uri.get())(request)
        },
        _ => std::ptr::null(),
    }
}

impl Api {
    pub fn resolve(load: NonZeroUsize) -> Result<(Api, PathBuf), &'static str> {
        let webkit = provider(load.get())
            .filter(|p| {
                p.path
                    .file_name()
                    .is_some_and(|name| name.as_bytes().starts_with(PROVIDER_PREFIX))
            })
            .ok_or("unexpected webkit library")?;
        let from_webkit = |name: &CStr| {
            next(name)
                .filter(|f| provider(f.get()).is_some_and(|p| p.base == webkit.base))
                .map(NonZeroUsize::get)
                .ok_or("webkit function missing")
        };
        let from_gobject = |name: &CStr| {
            next(name)
                .map(NonZeroUsize::get)
                .ok_or("gobject function missing")
        };
        let api = unsafe {
            Api {
                get_manager: std::mem::transmute::<usize, GetManagerFn>(from_webkit(
                    c"webkit_web_view_get_user_content_manager",
                )?),
                script_new: std::mem::transmute::<usize, ScriptNewFn>(from_webkit(
                    c"webkit_user_script_new",
                )?),
                add_script: std::mem::transmute::<usize, AddScriptFn>(from_webkit(
                    c"webkit_user_content_manager_add_script",
                )?),
                script_unref: std::mem::transmute::<usize, ScriptUnrefFn>(from_webkit(
                    c"webkit_user_script_unref",
                )?),
                get_data: std::mem::transmute::<usize, GetDataFn>(from_gobject(
                    c"g_object_get_data",
                )?),
                set_data: std::mem::transmute::<usize, SetDataFn>(from_gobject(
                    c"g_object_set_data",
                )?),
            }
        };
        Ok((api, webkit.path))
    }
}

impl PageApi {
    pub fn resolve(webkit: &Path) -> Option<Self> {
        let find = |name: &CStr| next(name).map(NonZeroUsize::get);
        let from_webkit =
            |name: &CStr| find(name).filter(|f| provider(*f).is_some_and(|p| p.path == webkit));
        unsafe {
            Some(Self {
                register_channel: std::mem::transmute::<usize, RegisterChannelFn>(from_webkit(
                    c"webkit_user_content_manager_register_script_message_handler_with_reply",
                )?),
                script_new: std::mem::transmute::<usize, WorldScriptNewFn>(from_webkit(
                    c"webkit_user_script_new_for_world",
                )?),
                get_uri: std::mem::transmute::<usize, GetUriFn>(from_webkit(
                    c"webkit_web_view_get_uri",
                )?),
                run_script: std::mem::transmute::<usize, RunScriptFn>(from_webkit(
                    c"webkit_web_view_run_javascript",
                )?),
                reply: std::mem::transmute::<usize, ReplyFn>(from_webkit(
                    c"webkit_script_message_reply_return_value",
                )?),
                value_to_string: std::mem::transmute::<usize, ValueToStringFn>(find(
                    c"jsc_value_to_string",
                )?),
                free: std::mem::transmute::<usize, FreeFn>(find(c"g_free")?),
                connect: std::mem::transmute::<usize, ConnectFn>(find(c"g_signal_connect_data")?),
                add_weak_pointer: std::mem::transmute::<usize, WeakPointerFn>(find(
                    c"g_object_add_weak_pointer",
                )?),
                remove_weak_pointer: std::mem::transmute::<usize, WeakPointerFn>(find(
                    c"g_object_remove_weak_pointer",
                )?),
                idle_add: std::mem::transmute::<usize, IdleAddFn>(find(c"g_idle_add_full")?),
            })
        }
    }
}
