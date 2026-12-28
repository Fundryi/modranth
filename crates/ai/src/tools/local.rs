use std::ffi::OsStr;
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde_json::{Value, json};

use super::{Call, bad, list, quoted, text};
use crate::Trouble;

const MAY_STILL_BE_WANTED: Duration = Duration::from_secs(60 * 60);
const PACK_FILE: &str = "mrpack";
const NOT_IN_A_NAME: [char; 9] = ['/', '\\', ':', '*', '?', '"', '<', '>', '|'];

fn whole(path: &str) -> Result<PathBuf, Trouble> {
    // Opening a network path sends the user's Windows login to that computer.
    if path.starts_with("\\\\") || path.starts_with("//") {
        return Err(bad(format!(
            "{} is in the network or no normal path. Ask the user to copy it to this computer first.",
            quoted(path)
        )));
    }
    let whole = PathBuf::from(path);
    if whole.is_absolute() {
        Ok(whole)
    } else {
        Err(bad(format!(
            "{} is not a whole path. Name it from the drive or the root on.",
            quoted(path)
        )))
    }
}

pub fn has_ending(path: &Path, endings: &[&str]) -> bool {
    path.extension()
        .and_then(OsStr::to_str)
        .is_some_and(|ending| endings.iter().any(|one| ending.eq_ignore_ascii_case(one)))
}

pub fn content_file(path: &str) -> Result<PathBuf, Trouble> {
    readable(path, &["jar", "zip"])
}

pub fn zip_file(path: &str) -> Result<PathBuf, Trouble> {
    readable(path, &["zip"])
}

pub fn picture(path: &str) -> Result<PathBuf, Trouble> {
    readable(path, &["png"])
}

pub fn file_name(name: &str) -> String {
    name.replace(
        |one: char| NOT_IN_A_NAME.contains(&one) || one.is_control(),
        "_",
    )
}

fn readable(path: &str, endings: &[&str]) -> Result<PathBuf, Trouble> {
    let file = whole(path)?;
    let shown = quoted(path);
    if !has_ending(&file, endings) {
        return Err(bad(format!(
            "{shown} is no .{}, so the app cannot take it.",
            endings.join(" or .")
        )));
    }
    let found = fs::symlink_metadata(&file).map_err(|_| {
        bad(format!(
            "There is no file {shown}. Ask the user where it is."
        ))
    })?;
    if !found.is_file() {
        return Err(bad(format!(
            "{shown} is a link or a folder. Name the file itself."
        )));
    }
    File::open(&file).map_err(|error| bad(format!("{shown} cannot be read: {error}")))?;
    Ok(file)
}

pub fn java(call: &Call, wanted: &str) -> Result<Value, Trouble> {
    if wanted.contains(['/', '\\']) {
        return Ok(json!(program(wanted)?));
    }
    let mut found = call.ask("javas", json!({}))?;
    let all = list(&mut found, "javas");
    let is_wanted = |java: &&Value| {
        java["path"].is_string()
            && (text(java, "name").eq_ignore_ascii_case(wanted)
                || java["major"].as_u64() == wanted.parse().ok())
    };
    if let Some(java) = all.iter().find(is_wanted) {
        return Ok(java["path"].clone());
    }
    let names: Vec<String> = all.iter().map(|java| quoted(text(java, "name"))).collect();
    Err(Trouble::new(
        "NOT_FOUND",
        format!(
            "There is no Java {} here. There are: {}. manage_instance do=install_java java_version=<number> gets another one.",
            quoted(wanted),
            names.join(", ")
        ),
    ))
}

fn program(path: &str) -> Result<PathBuf, Trouble> {
    let file = whole(path)?;
    if file.is_file() {
        Ok(file)
    } else {
        Err(bad(format!(
            "There is no file {}. Name the program java itself, in the folder bin.",
            quoted(path)
        )))
    }
}

pub fn folder(path: &str) -> Result<PathBuf, Trouble> {
    let folder = whole(path)?;
    if folder.is_dir() {
        Ok(folder)
    } else {
        Err(bad(format!("There is no folder {}.", quoted(path))))
    }
}

pub fn pack_file(path: &str, name: &str, version: &str) -> Result<PathBuf, Trouble> {
    let mut file = whole(path)?;
    if file.is_dir() {
        file.push(file_name(&format!("{name} {version}.{PACK_FILE}")));
    } else if !has_ending(&file, &[PACK_FILE]) {
        file.as_mut_os_string().push(format!(".{PACK_FILE}"));
    }
    if file.parent().is_some_and(Path::is_dir) {
        Ok(file)
    } else {
        Err(bad(format!(
            "The folder of {} does not exist. Name one that is there.",
            quoted(path)
        )))
    }
}

pub fn change(call: &Call, mut with: Value) -> Result<Option<Value>, Trouble> {
    let Some(mut answer) = call.ask_in_time("change", with.clone())? else {
        return Ok(None);
    };
    let wanted = list(&mut answer, "toCopy");
    if wanted.is_empty() {
        return Ok(Some(answer));
    }
    let mut folders = Vec::new();
    for one in &wanted {
        let known = folders.len();
        let copy = keep(call, Path::new(text(one, "path")), &mut folders).unwrap_or_else(|_| {
            forget(&folders.split_off(known));
            String::new()
        });
        let Some(wishes) = with["changes"].as_array_mut() else {
            continue;
        };
        let mut wished = wishes
            .iter_mut()
            .filter(|wish| wish["do"] == one["do"] && wish["file"] == one["file"])
            .peekable();
        if wished.peek().is_some() {
            wished.for_each(|wish| wish["copy"] = json!(copy));
        } else {
            wishes.push(json!({"do": one["do"], "file": one["file"], "copy": copy}));
        }
    }
    let answer = call.ask_in_time("change", with);
    if answer
        .as_ref()
        .is_err_and(|trouble| trouble.code == "WAITING_FOR_USER")
    {
        forget(&folders);
    }
    answer
}

fn kept(call: &Call) -> PathBuf {
    call.host
        .home()
        .join(hook_core::AI_FOLDER)
        .join(hook_core::AI_KEPT_FOLDER)
}

fn keep(call: &Call, file: &Path, folders: &mut Vec<PathBuf>) -> Result<String, String> {
    let say = |error: io::Error| error.kind().to_string();
    let size = fs::symlink_metadata(file)
        .ok()
        .filter(fs::Metadata::is_file)
        .ok_or("it is not a normal file")?
        .len();
    let name = file.file_name().ok_or("it has no name")?;
    let folder = kept(call).join(hook_core::new_secret());
    fs::create_dir_all(&folder).map_err(say)?;
    folders.push(folder.clone());
    let copy = folder.join(name);
    let mut copied = File::create_new(&copy).map_err(say)?;
    io::copy(&mut File::open(file).map_err(say)?, &mut copied).map_err(say)?;
    if copied.metadata().map_err(say)?.len() != size {
        return Err("the copy is not complete".to_owned());
    }
    copy.into_os_string()
        .into_string()
        .map_err(|_| "its path has unreadable letters".to_owned())
}

fn forget(folders: &[PathBuf]) {
    for folder in folders {
        let _ = fs::remove_dir_all(folder);
    }
}

pub fn drop_old_copies(call: &Call) {
    let Ok(all) = fs::read_dir(kept(call)) else {
        return;
    };
    let is_old = |folder: &PathBuf| {
        fs::symlink_metadata(folder).is_ok_and(|found| {
            found.is_dir()
                && found
                    .modified()
                    .ok()
                    .and_then(|at| at.elapsed().ok())
                    .is_some_and(|age| age >= MAY_STILL_BE_WANTED)
        })
    };
    let old: Vec<PathBuf> = all
        .filter_map(|entry| Some(entry.ok()?.path()))
        .filter(is_old)
        .collect();
    if old.is_empty() {
        return;
    }
    let Some(wanted) = call
        .ask("kept", json!({}))
        .ok()
        .and_then(|answer| wanted_folders(&answer))
    else {
        return;
    };
    let unwanted: Vec<PathBuf> = old
        .into_iter()
        .filter(|folder| {
            folder
                .file_name()
                .and_then(OsStr::to_str)
                .is_some_and(|name| is_ours(name) && !wanted.iter().any(|one| one == name))
        })
        .collect();
    forget(&unwanted);
}

fn wanted_folders(answer: &Value) -> Option<Vec<String>> {
    answer["copies"]
        .as_array()?
        .iter()
        .map(|copy| {
            let folder = Path::new(copy.as_str()?).parent()?.file_name()?.to_str()?;
            is_ours(folder).then(|| folder.to_owned())
        })
        .collect()
}

fn is_ours(folder: &str) -> bool {
    folder.len() == 64 && folder.bytes().all(|byte| byte.is_ascii_hexdigit())
}
