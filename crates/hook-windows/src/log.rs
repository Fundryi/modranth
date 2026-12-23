use std::path::PathBuf;

pub fn folder() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("modranth"))
}

pub fn step(text: &str) {
    hook_core::log_step(folder().as_deref(), crate::PROXY_NAME, text);
}
