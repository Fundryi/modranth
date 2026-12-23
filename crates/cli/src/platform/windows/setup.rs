use std::fs;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;

use serde_json::Value;
use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
use windows_sys::Win32::System::Registry::{
    HKEY_CURRENT_USER, REG_DWORD, REG_EXPAND_SZ, REG_SZ, RRF_NOEXPAND, RRF_RT_REG_EXPAND_SZ,
    RRF_RT_REG_SZ, RegDeleteKeyValueW, RegDeleteTreeW, RegGetValueW, RegSetKeyValueW,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    HWND_BROADCAST, SMTO_ABORTIFHUNG, SendMessageTimeoutW, WM_SETTINGCHANGE,
};

use super::shortcut::{self, Found};
use super::{PROGRAM_FILE, wide};
use crate::commands::{Action, Part};
use crate::failure::{Code, Failure, IoContext};
use crate::platform::Unlinked;
use crate::release::{BUNDLE, HOOK, TEST_BUILD, VERSION};

const OWN_KEY: &str = if TEST_BUILD {
    r"Software\modranth-cli-test\Uninstall\modranth"
} else {
    r"Software\Microsoft\Windows\CurrentVersion\Uninstall\modranth"
};
const ENVIRONMENT_KEY: &str = if TEST_BUILD {
    r"Software\modranth-cli-test\Environment"
} else {
    "Environment"
};
const PATH: &str = "Path";

pub struct Links {
    home: PathBuf,
    path: Part,
    entry: Part,
    shortcut: Option<Part>,
    shortcut_path: PathBuf,
    notes: Vec<(String, String)>,
}

impl Links {
    pub fn plan(
        _app: &Path,
        home: &Path,
        _hook: &Path,
        _old: Option<&Value>,
    ) -> Result<Self, Failure> {
        let on_path = read_path()?.is_some_and(|(text, _)| holds(&text, home));
        let texts = entry_texts(home);
        let entry = if texts
            .iter()
            .all(|(name, text)| read_text(OWN_KEY, name).as_ref() == Some(text))
        {
            Action::Keep
        } else if read_text(OWN_KEY, "DisplayName").is_some() {
            Action::Replace
        } else {
            Action::Place
        };
        let shortcut_path = shortcut::place()?;
        let place = shortcut_path.display().to_string();
        let mut notes = Vec::new();
        let shortcut = match shortcut::find(&shortcut_path, home)?.action() {
            Some(action) => Some(Part::new("the entry in the Start menu", action, place)),
            None => {
                notes.push((
                    "The Start menu has a modranth entry that is not from this program, so it was left alone."
                        .to_owned(),
                    place,
                ));
                None
            }
        };
        Ok(Self {
            shortcut,
            shortcut_path,
            notes,
            path: Part::new(
                "the command modranth",
                if on_path { Action::Keep } else { Action::Place },
                format!("{} on your PATH", home.display()),
            ),
            entry: Part::new(
                "the entry in Installed apps",
                entry,
                format!(r"HKCU\{OWN_KEY}"),
            ),
            home: home.to_path_buf(),
        })
    }

    pub fn parts(&self) -> Vec<&Part> {
        [&self.path, &self.entry]
            .into_iter()
            .chain(&self.shortcut)
            .collect()
    }

    pub fn notes(&self) -> &[(String, String)] {
        &self.notes
    }

    pub fn hints(&self) -> &[(String, String)] {
        &[]
    }

    pub fn record(&self) -> Value {
        Value::Null
    }

    pub fn apply(&self) -> Result<(), Failure> {
        if self.path.action != Action::Keep {
            let folder = self.home.to_string_lossy();
            let (text, kind) = read_path()?.unwrap_or((String::new(), REG_EXPAND_SZ));
            let text = if text.is_empty() || text.ends_with(';') {
                format!("{text}{folder};")
            } else {
                format!("{text};{folder}")
            };
            write_path(&text, kind)?;
        }
        for (name, text) in entry_texts(&self.home) {
            write_text(OWN_KEY, name, &text, REG_SZ)?;
        }
        if self
            .shortcut
            .as_ref()
            .is_some_and(|part| part.action != Action::Keep)
        {
            shortcut::write(&self.shortcut_path, &self.home)?;
        }
        let program = fs::metadata(self.home.join(PROGRAM_FILE)).map_or(0, |file| file.len());
        let size = program + (HOOK.len() + BUNDLE.len()) as u64;
        write(
            OWN_KEY,
            "EstimatedSize",
            REG_DWORD,
            &((size / 1024) as u32).to_le_bytes(),
        )
    }

    pub fn roll_back(&self, home: &Path, files: &[&Path]) -> bool {
        let removed = files
            .iter()
            .filter(|path| fs::remove_file(path).is_ok())
            .count();
        let _ = fs::remove_dir(home);
        let unlinked = unlink(home, None, false).is_ok();
        removed > 0 && unlinked && files.iter().all(|path| !path.exists())
    }
}

fn entry_texts(home: &Path) -> [(&'static str, String); 8] {
    let program = home.join(PROGRAM_FILE).display().to_string();
    [
        ("DisplayName", "modranth".to_owned()),
        ("DisplayVersion", VERSION.to_owned()),
        ("Publisher", "Fundryi".to_owned()),
        ("DisplayIcon", program.clone()),
        ("InstallLocation", home.display().to_string()),
        ("ModifyPath", format!("\"{program}\"")),
        (
            "UninstallString",
            format!("\"{program}\" uninstall --window"),
        ),
        (
            "URLInfoAbout",
            "https://github.com/Fundryi/modranth".to_owned(),
        ),
    ]
}

pub fn unlink(home: &Path, _record: Option<&Value>, dry_run: bool) -> Result<Unlinked, Failure> {
    let mut done = Unlinked::default();
    let shortcut = shortcut::place()?;
    if matches!(shortcut::find(&shortcut, home)?, Found::Ours { .. }) {
        if !dry_run {
            fs::remove_file(&shortcut).at("delete", &shortcut)?;
        }
        done.lines.push(shortcut.display().to_string());
    }
    if let Some((text, kind)) = read_path()?.filter(|(text, _)| holds(text, home)) {
        if !dry_run {
            let rest: Vec<&str> = text
                .split(';')
                .filter(|item| !is_home(item, home))
                .collect();
            write_path(&rest.join(";"), kind)?;
        }
        done.lines.push(format!("{} on your PATH", home.display()));
    }
    if read_text(OWN_KEY, "DisplayName").is_some() {
        if !dry_run {
            let result = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, wide(OWN_KEY).as_ptr()) };
            check(result, "delete", OWN_KEY)?;
        }
        done.lines.push(format!(r"HKCU\{OWN_KEY}"));
    }
    Ok(done)
}

pub fn clean_up(_record: Option<&Value>, _dry_run: bool) -> Vec<String> {
    Vec::new()
}

fn is_home(item: &str, home: &Path) -> bool {
    let plain = |text: &str| {
        text.trim()
            .trim_matches('"')
            .trim_end_matches('\\')
            .to_lowercase()
    };
    plain(item) == plain(&home.to_string_lossy())
}

fn holds(path: &str, home: &Path) -> bool {
    path.split(';').any(|item| is_home(item, home))
}

fn check(result: u32, action: &str, key: &str) -> Result<(), Failure> {
    if result == ERROR_SUCCESS {
        return Ok(());
    }
    let error = std::io::Error::from_raw_os_error(result as i32);
    Err(Failure::new(
        Code::Io,
        format!(r"Cannot {action} the registry key HKCU\{key}: {error}"),
    ))
}

fn read_value(key: &str, name: &str) -> Result<Option<(String, u32)>, Failure> {
    let (wide_key, wide_name) = (wide(key), wide(name));
    let mut buffer = vec![0u16; 64 * 1024];
    let mut size = (buffer.len() * 2) as u32;
    let mut kind = 0;
    let result = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            wide_key.as_ptr(),
            wide_name.as_ptr(),
            RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ | RRF_NOEXPAND,
            &mut kind,
            buffer.as_mut_ptr().cast(),
            &mut size,
        )
    };
    if result == ERROR_FILE_NOT_FOUND {
        return Ok(None);
    }
    check(result, "read", key)?;
    String::from_utf16(&buffer[..buffer.iter().position(|&c| c == 0).unwrap_or(0)])
        .map(|text| Some((text, kind)))
        .map_err(|_| {
            Failure::new(
                Code::Io,
                format!(r"HKCU\{key} holds text that is not valid."),
            )
        })
}

pub fn read_text(key: &str, name: &str) -> Option<String> {
    read_value(key, name).ok()?.map(|(text, _)| text)
}

fn write(key: &str, name: &str, kind: u32, data: &[u8]) -> Result<(), Failure> {
    let result = unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            wide(key).as_ptr(),
            wide(name).as_ptr(),
            kind,
            data.as_ptr().cast(),
            data.len() as u32,
        )
    };
    check(result, "write", key)
}

fn write_text(key: &str, name: &str, text: &str, kind: u32) -> Result<(), Failure> {
    let data: Vec<u8> = wide(text).into_iter().flat_map(u16::to_le_bytes).collect();
    write(key, name, kind, &data)
}

fn read_path() -> Result<Option<(String, u32)>, Failure> {
    read_value(ENVIRONMENT_KEY, PATH)
}

fn write_path(text: &str, kind: u32) -> Result<(), Failure> {
    if text.trim_matches(';').is_empty() {
        let result = unsafe {
            RegDeleteKeyValueW(
                HKEY_CURRENT_USER,
                wide(ENVIRONMENT_KEY).as_ptr(),
                wide(PATH).as_ptr(),
            )
        };
        check(result, "write", ENVIRONMENT_KEY)?;
    } else {
        write_text(ENVIRONMENT_KEY, PATH, text, kind)?;
    }
    if !TEST_BUILD {
        let area = wide("Environment");
        unsafe {
            SendMessageTimeoutW(
                HWND_BROADCAST,
                WM_SETTINGCHANGE,
                0,
                area.as_ptr() as isize,
                SMTO_ABORTIFHUNG,
                500,
                null_mut(),
            )
        };
    }
    Ok(())
}
