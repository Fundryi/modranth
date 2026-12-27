use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

pub use hook_core::PROGRAM_FILE;

use crate::failure::{Code, Failure};

#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
pub use linux::*;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::*;
#[cfg(unix)]
mod unix;
#[cfg(unix)]
pub use unix::*;
#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
compile_error!("Modranth supports Windows, macOS and Linux; add this platform's module here");

pub const PRODUCT_NAME: &str = "Modrinth App";
const STOCK: &str = "The Modrinth App is as it was before.";
const SETTINGS_STAY: &str = "Your Modranth settings stay in the app and do nothing.";

pub fn home() -> Result<PathBuf, Failure> {
    default_home()
        .ok_or_else(|| Failure::new(Code::Io, "Cannot find the user's local data folder."))
}

pub fn hidden_command(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    command.stdin(Stdio::null());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(
        &mut command,
        windows_sys::Win32::System::Threading::CREATE_NO_WINDOW,
    );
    command
}

#[cfg(target_os = "linux")]
pub fn runs_to_tell_version(app: &Path) -> bool {
    is_image(app)
}

#[cfg(not(target_os = "linux"))]
pub fn runs_to_tell_version(_app: &Path) -> bool {
    false
}

#[cfg(not(target_os = "linux"))]
pub fn is_unchanged_image(_app: &Path, _links: &serde_json::Value) -> bool {
    false
}

#[cfg(not(target_os = "macos"))]
pub fn window_command(program: &Path) -> Command {
    hidden_command(program)
}

#[cfg(not(target_os = "macos"))]
pub fn silent_command(program: &Path) -> Command {
    hidden_command(program)
}

#[cfg(not(target_os = "macos"))]
pub fn continue_as_installed(_home: &Path, _ask_uninstall: bool) {}

#[cfg(not(target_os = "macos"))]
pub fn leave_terminal(_app: Option<&Path>, _ask_uninstall: bool) -> bool {
    false
}

#[cfg(not(target_os = "macos"))]
pub fn protects_apps() -> bool {
    false
}

#[cfg(not(target_os = "macos"))]
pub fn open_settings() {}

#[cfg(not(target_os = "macos"))]
pub fn settings_changed() -> bool {
    false
}

#[cfg(not(any(target_os = "macos", test)))]
pub fn remember_own_program() {}

#[cfg(windows)]
pub fn program_is_whole(_program: &Path) -> bool {
    true
}

#[cfg(not(target_os = "macos"))]
pub fn place_program(program: &Path, data: &[u8]) -> Result<(), Failure> {
    crate::files::replace_program(program, data)
}

#[cfg(not(target_os = "linux"))]
pub fn clean_up(_record: Option<&serde_json::Value>, _dry_run: bool) -> Vec<String> {
    Vec::new()
}

pub struct AppIdentity {
    pub product: Option<String>,
    pub version: Option<String>,
}

#[derive(Default)]
pub struct Unlinked {
    pub lines: Vec<String>,
    pub foreign: Vec<PathBuf>,
    pub kept: Option<String>,
    pub app: Option<PathBuf>,
    pub keeps_original: bool,
}

#[cfg(not(target_os = "macos"))]
pub fn take_out(_app: Option<&Path>, _home: &Path, _dry_run: bool) -> Result<Unlinked, Failure> {
    Ok(Unlinked::default())
}
