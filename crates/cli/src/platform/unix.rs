use std::fs;
use std::io::{self, Read};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use super::HOOK_FILE;
use crate::failure::Failure;

pub const PROGRAM_FILE: &str = "modranth";

pub(super) fn absolute_variable(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
}

pub(super) fn output(mut command: Command, size_limit: u64) -> io::Result<Vec<u8>> {
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut data = Vec::new();
    let output = child.stdout.take().expect("the output is piped");
    let read = output.take(size_limit + 1).read_to_end(&mut data);
    let status = child.wait()?;
    read?;
    if data.len() as u64 > size_limit {
        return Err(io::Error::other("it is too large"));
    }
    if !status.success() {
        return Err(io::Error::other("it is damaged"));
    }
    Ok(data)
}

pub fn usual_folders() -> Vec<PathBuf> {
    Vec::new()
}

pub fn hook_path(_app: &Path, home: &Path) -> PathBuf {
    home.join(HOOK_FILE)
}

pub fn allow_running(program: &Path) -> io::Result<()> {
    fs::set_permissions(program, fs::Permissions::from_mode(0o755))
}

pub fn discard(program: &Path) -> io::Result<()> {
    fs::remove_file(program)
}

pub fn set_aside(_file: &Path) -> io::Result<PathBuf> {
    Err(io::ErrorKind::Unsupported.into())
}

pub fn lower_priority() {
    unsafe extern "C" {
        fn nice(increment: std::ffi::c_int) -> std::ffi::c_int;
    }
    unsafe { nice(10) };
}

pub fn sweep() {}

pub fn check_policy() -> Result<(), Failure> {
    Ok(())
}

pub fn same_path(a: &Path, b: &Path) -> bool {
    let canonical = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    canonical(a) == canonical(b)
}
