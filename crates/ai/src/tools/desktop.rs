use std::fs;
use std::path::PathBuf;

use super::quoted;
use crate::Trouble;

const ENDING: &str = if cfg!(windows) {
    "lnk"
} else if cfg!(target_os = "macos") {
    "app"
} else {
    "desktop"
};
const NAME_LIMIT: usize = 100;

pub fn free_place(name: &str) -> Result<PathBuf, Trouble> {
    let folder = desktop().filter(|folder| folder.is_dir()).ok_or_else(|| {
        Trouble::new(
            "NOT_FOUND",
            "The folder of the desktop was not found on this computer, so nothing was made.",
        )
    })?;
    let plain: String = super::local::file_name(name)
        .chars()
        .take(NAME_LIMIT)
        .collect();
    let plain = plain.trim_matches(|one: char| one == '.' || one.is_whitespace());
    let plain = if plain.is_empty() { "Minecraft" } else { plain };
    (1..=99)
        .map(|number| {
            folder.join(if number == 1 {
                format!("{plain}.{ENDING}")
            } else {
                format!("{plain} ({number}).{ENDING}")
            })
        })
        .find(|path| fs::symlink_metadata(path).is_err())
        .ok_or_else(|| {
            Trouble::new(
                "EXISTS",
                format!("The desktop is full of shortcuts named {}.", quoted(plain)),
            )
        })
}

#[cfg(windows)]
fn desktop() -> Option<PathBuf> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use std::ptr::null_mut;

    use windows_sys::Win32::System::Com::CoTaskMemFree;
    use windows_sys::Win32::UI::Shell::{FOLDERID_Desktop, SHGetKnownFolderPath};

    let mut text = null_mut();
    unsafe {
        let result = SHGetKnownFolderPath(&FOLDERID_Desktop, 0, null_mut(), &mut text);
        let folder = (result >= 0 && !text.is_null()).then(|| {
            let len = (0..).take_while(|&i| *text.add(i) != 0).count();
            OsString::from_wide(std::slice::from_raw_parts(text, len)).into()
        });
        CoTaskMemFree(text.cast());
        folder
    }
}

#[cfg(unix)]
fn home() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .filter(|home| home.is_absolute())
}

#[cfg(target_os = "macos")]
fn desktop() -> Option<PathBuf> {
    Some(home()?.join("Desktop"))
}

#[cfg(all(unix, not(target_os = "macos")))]
fn desktop() -> Option<PathBuf> {
    let home = home()?;
    let config = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|config| config.is_absolute())
        .unwrap_or_else(|| home.join(".config"));
    fs::read_to_string(config.join("user-dirs.dirs"))
        .ok()
        .and_then(|dirs| desktop_in(&dirs, &home))
        .or_else(|| Some(home.join("Desktop")))
}

#[cfg(any(test, all(unix, not(target_os = "macos"))))]
fn desktop_in(dirs: &str, home: &std::path::Path) -> Option<PathBuf> {
    let value = dirs
        .lines()
        .filter_map(|line| line.trim().strip_prefix("XDG_DESKTOP_DIR="))
        .next_back()?
        .trim()
        .strip_prefix('"')?
        .strip_suffix('"')?;
    let mut plain = String::new();
    let mut letters = value.chars();
    while let Some(letter) = letters.next() {
        plain.push(if letter == '\\' {
            letters.next()?
        } else {
            letter
        });
    }
    match plain.strip_prefix("$HOME") {
        Some(rest) => Some(home.join(rest.trim_start_matches('/'))),
        None => plain.starts_with('/').then(|| PathBuf::from(plain)),
    }
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use super::desktop_in;

    #[test]
    fn the_desktop_of_linux_is_read_from_its_file() {
        let read = |dirs: &str| desktop_in(dirs, Path::new("/base"));
        let named = "# made by xdg-user-dirs-update\nXDG_DESKTOP_DIR=\"$HOME/Schreib tisch\"\nXDG_MUSIC_DIR=\"$HOME/Musik\"\n";
        assert_eq!(read(named), Some(PathBuf::from("/base/Schreib tisch")));
        assert_eq!(
            read("XDG_DESKTOP_DIR=\"/mnt/a\\\"b\"\n"),
            Some(PathBuf::from("/mnt/a\"b"))
        );
        assert_eq!(read("#XDG_DESKTOP_DIR=\"$HOME/no\"\n"), None);
        assert_eq!(read("XDG_DESKTOP_DIR=relative\n"), None);
    }
}
