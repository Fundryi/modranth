use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

use crate::failure::{Failure, IoContext};
use crate::platform;

const TEMP_SUFFIX: &str = ".modranth-new";
const ASIDE_SUFFIX: &str = ".modranth-old";
const REMOVE_TRIES: usize = 60;
const REMOVE_AGAIN: Duration = Duration::from_millis(17);

pub fn temp_path(path: &Path) -> PathBuf {
    with_suffix(path, TEMP_SUFFIX)
}

pub fn aside_path(path: &Path) -> PathBuf {
    with_suffix(path, ASIDE_SUFFIX)
}

pub fn with_suffix(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(suffix);
    name.into()
}

pub fn write_temp(path: &Path, data: &[u8]) -> Result<PathBuf, Failure> {
    let temp = temp_path(path);
    File::create(&temp)
        .and_then(|mut file| {
            file.write_all(data)?;
            #[cfg(test)]
            crate::tests::interrupt()?;
            file.sync_all()
        })
        .inspect_err(|_| {
            let _ = fs::remove_file(&temp);
        })
        .at("write", &temp)?;
    Ok(temp)
}

pub fn commit_temp(temp: &Path, path: &Path) -> Result<(), Failure> {
    rename(temp, path)
        .inspect_err(|_| {
            let _ = fs::remove_file(temp);
        })
        .at("write", path)
}

fn rename(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(test)]
    crate::tests::interrupt()?;
    fs::rename(from, to)
}

pub fn write_atomic(path: &Path, data: &[u8]) -> Result<(), Failure> {
    commit_temp(&write_temp(path, data)?, path)
}

#[cfg(not(target_os = "macos"))]
pub fn replace_program(path: &Path, data: &[u8]) -> Result<(), Failure> {
    let temp = write_temp(path, data)?;
    platform::allow_running(&temp)
        .inspect_err(|_| {
            let _ = fs::remove_file(&temp);
        })
        .at("write", &temp)?;
    replace_in_use(&temp, path)
}

pub fn replace_in_use(temp: &Path, path: &Path) -> Result<(), Failure> {
    let Err(error) = rename(temp, path) else {
        return Ok(());
    };
    let result = if cfg!(windows) && path.exists() {
        swap_in_use(temp, path)
    } else {
        Err(Failure::io("replace", path, error))
    };
    result.inspect_err(|_| {
        let _ = fs::remove_file(temp);
    })
}

fn swap_in_use(temp: &Path, path: &Path) -> Result<(), Failure> {
    let aside = aside_path(path);
    if aside.exists() {
        let _ = platform::discard(&aside);
    }
    if fs::hard_link(path, &aside).is_ok() {
        if rename(temp, path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&aside);
    }
    rename(path, &aside).at("replace", path)?;
    let Err(error) = rename(temp, path) else {
        return Ok(());
    };
    let mut failure = Failure::io("write", path, error);
    if fs::rename(&aside, path).is_err() {
        failure.message.push_str(&format!(
            "\nThe old file could not be put back. It is here: {}",
            aside.display()
        ));
    }
    Err(failure)
}

#[cfg(windows)]
pub fn free_aside(path: &Path) -> PathBuf {
    let aside = aside_path(path);
    (1..)
        .map(|n| with_suffix(&aside, &format!("-{n}")))
        .find(|place| place.symlink_metadata().is_err())
        .unwrap_or(aside)
}

pub fn asides(path: &Path) -> Vec<PathBuf> {
    let (Some(folder), Some(name)) = (path.parent(), path.file_name()) else {
        return Vec::new();
    };
    let start = format!("{}{ASIDE_SUFFIX}", name.to_string_lossy());
    fs::read_dir(folder)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|item| item.file_name().to_string_lossy().starts_with(&start))
        .map(|item| item.path())
        .collect()
}

pub fn all_in(folder: &Path) -> Vec<PathBuf> {
    let items = fs::read_dir(folder).into_iter().flatten().flatten();
    items.map(|item| item.path()).collect()
}

pub fn remove_busy(folder: &Path) {
    for _ in 0..REMOVE_TRIES {
        for file in all_in(folder) {
            let _ = fs::remove_file(file);
        }
        if fs::remove_dir(folder).is_ok() || !folder.exists() {
            return;
        }
        thread::sleep(REMOVE_AGAIN);
    }
}

pub fn settle(path: &Path) {
    if !path.exists() {
        let _ = fs::rename(aside_path(path), path);
    }
    if path.exists() {
        for aside in asides(path) {
            let _ = fs::remove_file(aside);
        }
    }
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
