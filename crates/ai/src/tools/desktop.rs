use std::fs;
use std::path::{Path, PathBuf};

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

#[cfg(not(all(unix, not(target_os = "macos"))))]
pub fn why_without_modranth(_: &Path) -> Option<&'static str> {
    None
}

#[cfg(all(unix, not(target_os = "macos")))]
pub fn why_without_modranth(shortcut: &Path) -> Option<&'static str> {
    use std::process::{Command, Stdio};

    const APP_ENTRY: &str = "Modrinth App.desktop";
    let path = std::env::var_os("PATH").unwrap_or_default();
    if !std::env::split_paths(&path).any(|folder| folder.join(OPENER).is_file()) {
        return Some("this system has no xdg-open");
    }
    let handler = Command::new("xdg-mime")
        .args(["query", "default", "x-scheme-handler/modrinth"])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output();
    let opens_the_app =
        handler.is_ok_and(|said| String::from_utf8_lossy(&said.stdout).trim() == APP_ENTRY);
    if !opens_the_app {
        return Some("modrinth:// links do not open with the menu entry of the Modrinth App here");
    }
    let is_file = fs::symlink_metadata(shortcut).is_ok_and(|found| found.is_file());
    let changed = fs::read_to_string(shortcut)
        .ok()
        .filter(|_| is_file)
        .and_then(|entry| through_the_menu_entry(&entry))
        .is_some_and(|entry| fs::write(shortcut, entry).is_ok());
    (!changed).then_some("the file the app made could not be changed")
}

#[cfg(any(test, all(unix, not(target_os = "macos"))))]
const OPENER: &str = "xdg-open";

#[cfg(any(test, all(unix, not(target_os = "macos"))))]
fn through_the_menu_entry(entry: &str) -> Option<String> {
    let is_plain = |one: char| one.is_ascii_alphanumeric() || "-._~:/?=&%+*".contains(one);
    let line = entry.lines().find(|line| line.starts_with("Exec="))?;
    let (_, address) = line.strip_suffix('"')?.rsplit_once(" \"")?;
    if !address.starts_with("modrinth://") || !address.chars().all(is_plain) {
        return None;
    }
    let address = address.replace('%', "%%");
    Some(entry.replacen(line, &format!("Exec={OPENER} \"{address}\""), 1))
}

#[cfg(any(test, all(unix, not(target_os = "macos"))))]
fn desktop_in(dirs: &str, home: &Path) -> Option<PathBuf> {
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

    use super::{desktop_in, through_the_menu_entry};

    #[test]
    fn a_shortcut_of_the_app_opens_through_the_menu_entry() {
        let made =
            |exec: &str| format!("[Desktop Entry]\nName=Launch A\n{exec}\nIcon=ModrinthApp\n");
        let of_app = made(
            "Exec=\"/opt/My \\\"App\" \"modrinth://launch/instance/local:1-a?singleplayer_world=H%C3%BCtte+1\"",
        );
        let ours = made(
            "Exec=xdg-open \"modrinth://launch/instance/local:1-a?singleplayer_world=H%%C3%%BCtte+1\"",
        );
        assert_eq!(through_the_menu_entry(&of_app), Some(ours));
        for other in [
            "Exec=\"/a\" \"modrinth://x\\\\$(id)\"",
            "Exec=\"/a\" \"https://x\"",
            "Exec=/a",
            "",
        ] {
            assert_eq!(through_the_menu_entry(&made(other)), None);
        }
    }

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
