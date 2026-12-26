#![cfg(target_os = "macos")]

mod ai;
mod attach;
mod auto_update;
mod hook;
mod log;
mod objc;
mod page;
mod replaced;

use std::ffi::{c_char, c_int};

pub const LIBRARY_NAME: &str = "libmodranth.dylib";

const VERSION_TAG: &str = concat!("modranth-hook-version=", env!("CARGO_PKG_VERSION"), ";");

static VERSION_MARKER: [u8; VERSION_TAG.len()] = *VERSION_TAG.as_bytes().first_chunk().unwrap();

unsafe extern "C" fn on_load(argc: c_int, argv: *const *const c_char) {
    std::hint::black_box(&VERSION_MARKER);
    unsafe { attach::on_load(argc, argv) };
}

#[used]
#[unsafe(link_section = "__DATA,__mod_init_func,mod_init_funcs")]
static ON_LOAD: unsafe extern "C" fn(c_int, *const *const c_char) = on_load;
