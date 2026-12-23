use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static FOLDER: OnceLock<Option<PathBuf>> = OnceLock::new();

pub fn folder() -> Option<&'static Path> {
    FOLDER
        .get_or_init(|| {
            let library = crate::ffi::own_path()?.canonicalize().ok()?;
            library.parent().map(Path::to_path_buf)
        })
        .as_deref()
}

pub fn step(text: &str) {
    hook_core::log_step(folder(), crate::LIBRARY_NAME, text);
}
