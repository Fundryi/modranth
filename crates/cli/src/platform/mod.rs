use std::path::PathBuf;

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
pub use linux::*;
#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[cfg(not(any(windows, target_os = "linux")))]
compile_error!("modranth supports Windows and Linux only so far; add this platform's module here");

const STOCK: &str =
    "The Modrinth App is stock again. Your modranth settings stay in the app and do nothing.";

pub struct AppIdentity {
    pub product: Option<String>,
    pub version: Option<String>,
}

#[derive(Default)]
pub struct Unlinked {
    pub lines: Vec<String>,
    pub foreign: Vec<PathBuf>,
    pub kept: Option<String>,
}
