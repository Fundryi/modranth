use std::fs::{self, File, OpenOptions, TryLockError};
use std::io;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

use crate::failure::{Failure, IoContext};
use crate::platform;

pub const FILE: &str = "lock";
const CHECK: Duration = Duration::from_millis(100);

pub struct Turn {
    file: Option<File>,
    home: PathBuf,
    new_folders: Vec<PathBuf>,
}

pub fn take(home: &Path, cancelled: &dyn Fn() -> bool) -> Result<Option<Turn>, Failure> {
    let path = home.join(FILE);
    let new_folders: Vec<PathBuf> = home
        .ancestors()
        .skip(1)
        .take_while(|folder| !folder.exists())
        .map(Path::to_path_buf)
        .collect();
    loop {
        fs::create_dir_all(home).at("create", home)?;
        let opened = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .open(&path);
        let is_removed_by_another =
            matches!(&opened, Err(error) if error.kind() == io::ErrorKind::NotFound);
        if !is_removed_by_another {
            let file = opened.at("write", &path)?;
            match file.try_lock() {
                Ok(()) if platform::is_in_place(&file, &path) => {
                    return Ok(Some(Turn {
                        file: Some(file),
                        home: home.to_path_buf(),
                        new_folders,
                    }));
                }
                Ok(()) | Err(TryLockError::WouldBlock) => {}
                Err(TryLockError::Error(error)) => return Err(Failure::io("lock", &path, error)),
            }
        }
        if cancelled() {
            return Ok(None);
        }
        thread::sleep(CHECK);
    }
}

pub fn remove_home(home: &Path) -> bool {
    let _ = fs::remove_file(home.join(FILE));
    fs::remove_dir(home).is_ok()
}

impl Drop for Turn {
    fn drop(&mut self) {
        let path = self.home.join(FILE);
        if let Some(file) = self.file.take()
            && platform::is_in_place(&file, &path)
        {
            let _ = fs::remove_file(&path);
        }
        let _ = fs::remove_dir(&self.home);
        for folder in &self.new_folders {
            let _ = fs::remove_dir(folder);
        }
    }
}
