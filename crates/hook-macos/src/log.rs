use std::ffi::{CStr, OsStr};
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static FOLDER: OnceLock<Option<PathBuf>> = OnceLock::new();

pub fn folder() -> Option<&'static Path> {
    FOLDER
        .get_or_init(|| {
            let library = own_path()?.canonicalize().ok()?;
            library.parent().map(Path::to_path_buf)
        })
        .as_deref()
}

fn own_path() -> Option<PathBuf> {
    let mut info = unsafe { std::mem::zeroed::<libc::Dl_info>() };
    let found = unsafe { libc::dladdr((&raw const FOLDER).cast(), &raw mut info) };
    if found == 0 || info.dli_fname.is_null() {
        return None;
    }
    let path = unsafe { CStr::from_ptr(info.dli_fname) };
    Some(OsStr::from_bytes(path.to_bytes()).into())
}

pub fn step(text: &str) {
    hook_core::log_step(folder(), crate::LIBRARY_NAME, text);
}
