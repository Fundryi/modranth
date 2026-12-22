use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::failure::{Failure, IoContext};
use crate::platform;

pub const TEMP_SUFFIX: &str = ".modranth-new";

pub fn temp_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(TEMP_SUFFIX);
    name.into()
}

pub fn write_temp(path: &Path, data: &[u8]) -> Result<PathBuf, Failure> {
    let temp = temp_path(path);
    fs::write(&temp, data)
        .inspect_err(|_| {
            let _ = fs::remove_file(&temp);
        })
        .at("write", &temp)?;
    Ok(temp)
}

pub fn commit_temp(temp: &Path, path: &Path) -> Result<(), Failure> {
    fs::rename(temp, path)
        .inspect_err(|_| {
            let _ = fs::remove_file(temp);
        })
        .at("write", path)
}

pub fn write_atomic(path: &Path, data: &[u8]) -> Result<(), Failure> {
    commit_temp(&write_temp(path, data)?, path)
}

pub fn replace_program(path: &Path, data: &[u8]) -> Result<(), Failure> {
    let temp = write_temp(path, data)?;
    platform::allow_running(&temp).at("write", &temp)?;
    if fs::rename(&temp, path).is_ok() {
        return Ok(());
    }
    platform::discard(path)
        .inspect_err(|_| {
            let _ = fs::remove_file(&temp);
        })
        .at("replace", path)?;
    commit_temp(&temp, path)
}

pub fn read_if_present(path: &Path) -> Result<Option<Vec<u8>>, Failure> {
    match fs::read(path) {
        Ok(data) => Ok(Some(data)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(Failure::io("read", path, e)),
    }
}

pub fn remove_if_present(path: &Path) -> Result<bool, Failure> {
    match fs::remove_file(path) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(Failure::io("delete", path, e)),
    }
}
