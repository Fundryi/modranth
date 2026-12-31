#![cfg(target_os = "linux")]

mod ai;
mod attach;
mod auto_update;
mod ffi;
mod graphics;
mod hook;
mod log;
mod page;
mod version;

use std::ffi::{c_char, c_int, c_void};

use ffi::{LoadRequestFn, LoadUriFn};

pub const LIBRARY_NAME: &str = "libmodranth.so";

const VERSION_TAG: &str = concat!("modranth-hook-version=", env!("CARGO_PKG_VERSION"), ";");

static VERSION_MARKER: [u8; VERSION_TAG.len()] = *VERSION_TAG.as_bytes().first_chunk().unwrap();

unsafe extern "C" fn on_load(argc: c_int, argv: *const *const c_char, _envp: *const *const c_char) {
    std::hint::black_box(&VERSION_MARKER);
    unsafe { attach::on_load(argc, argv) };
}

#[used]
#[unsafe(link_section = ".init_array")]
static ON_LOAD: unsafe extern "C" fn(c_int, *const *const c_char, *const *const c_char) = on_load;

#[unsafe(no_mangle)]
unsafe extern "C" fn webkit_web_view_load_uri(view: *mut c_void, uri: *const c_char) {
    unsafe {
        let original = ffi::original(
            c"webkit_web_view_load_uri",
            webkit_web_view_load_uri as *const () as usize,
        );
        hook::before_load("load_uri", original, view, || uri);
        if let Some(original) = original {
            std::mem::transmute::<usize, LoadUriFn>(original.get())(view, uri);
        }
    }
}

#[unsafe(no_mangle)]
unsafe extern "C" fn webkit_web_view_load_request(view: *mut c_void, request: *mut c_void) {
    unsafe {
        let original = ffi::original(
            c"webkit_web_view_load_request",
            webkit_web_view_load_request as *const () as usize,
        );
        hook::before_load("load_request", original, view, || ffi::request_uri(request));
        if let Some(original) = original {
            std::mem::transmute::<usize, LoadRequestFn>(original.get())(view, request);
        }
    }
}
