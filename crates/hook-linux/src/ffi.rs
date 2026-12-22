use std::ffi::{CStr, OsStr, c_char, c_int, c_void};
use std::num::NonZeroUsize;
use std::os::unix::ffi::OsStrExt;
use std::path::PathBuf;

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

pub struct Api {
    pub get_manager: GetManagerFn,
    pub script_new: ScriptNewFn,
    pub add_script: AddScriptFn,
    pub script_unref: ScriptUnrefFn,
    pub get_data: GetDataFn,
    pub set_data: SetDataFn,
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
