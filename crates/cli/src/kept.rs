use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

use flate2::Crc;
use hook_core::PROGRAM_FILE;
use serde_json::{Map, Value, json};
use zip::ZipArchive;

use crate::job::Progress;
use crate::platform;

pub const KEPT_FOLDER: &str = "kept";
const STATE: &str = "state.json";
const FIRST: &str = "first.json";
const COMPLETE: &str = "rollback.json";
const PAUSE: Duration = Duration::from_millis(5);
const PAUSES_PER_LOOK_AT_THE_APP: u32 = 400;
const PAUSES_FOR_A_START: u32 = 200;
const MOST_TOLD: usize = 5 * 1024 * 1024;
const ENDINGS: &str =
    "json json5 jsonc toml cfg properties txt ini conf config yaml yml hjson snbt xml options";
const NO_SETTINGS: &str = "mods resourcepacks datapacks saves scripts logs crash-reports backups";

type Files = BTreeMap<String, String>;

pub fn kept(root: &Path, question: &Value, progress: &Progress) -> Option<Value> {
    let word = |name: &str| {
        let is_plain = |word: &&str| word.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
        question[name].as_str().filter(is_plain)
    };
    let program = std::env::current_exe().ok()?;
    let home = program
        .ancestors()
        .nth(Path::new(PROGRAM_FILE).components().count())?;
    let place = home.join(KEPT_FOLDER).join(word("id")?);
    let done = if let (Some(name), Some(job)) = (word("wait"), word("job")) {
        let backup = root.join("meta/install_job_backups").join(job);
        wait(&backup, &place, name, progress).map(|()| json!({}))
    } else {
        change(&place, question).and_then(|()| look(root, &place, question))
    };
    Some(done.unwrap_or_else(|error| json!({"trouble": "not-stored", "about": error.to_string()})))
}

fn wait(backup: &Path, place: &Path, name: &str, progress: &Progress) -> io::Result<()> {
    let going = place.join(name);
    fs::create_dir_all(place)?;
    fs::write(&going, "")?;
    progress.wait_longer(true);
    for pause in 1u32.. {
        if !going.exists() {
            return Ok(());
        }
        if backup.join(COMPLETE).exists() {
            break;
        }
        if pause.is_multiple_of(PAUSES_PER_LOOK_AT_THE_APP) {
            match platform::running(None) {
                Ok(app) if app.is_empty() => return Ok(()),
                Ok(_) => progress.moved(),
                Err(_) => {}
            }
        }
        thread::sleep(PAUSE);
    }
    let files = settings_in(&backup.join("instance"))?;
    if files != settings_in(&backup.join("instance"))? || !backup.join(COMPLETE).exists() {
        return Err(ErrorKind::Interrupted.into());
    }
    write(&copy_of(place, name), &json!(files))?;
    if going.exists() {
        fs::remove_file(going)
    } else {
        fs::remove_file(copy_of(place, name))
    }
}

fn change(place: &Path, question: &Value) -> io::Result<()> {
    let state = place.join(STATE);
    match question["state"].as_array().map(Vec::is_empty) {
        Some(true) if state.exists() => fs::remove_file(state)?,
        Some(false) => write(&state, &question["state"])?,
        _ => {}
    }
    for name in question["over"].as_array().into_iter().flatten() {
        let name = name.as_str().unwrap_or_default();
        let files = [copy_of(place, name), place.join(name)];
        for _ in 0..PAUSES_FOR_A_START {
            if files
                .iter()
                .filter(|file| fs::remove_file(file).is_ok())
                .count()
                > 0
            {
                break;
            }
            thread::sleep(PAUSE);
        }
    }
    if question["first"] == true {
        let files = settings_in(Path::new(question["folder"].as_str().unwrap_or_default()))?;
        let sums: BTreeMap<_, _> = files.iter().map(|(path, text)| (path, sum(text))).collect();
        write(&place.join(FIRST), &json!(sums))?;
    }
    let _ = if question["gone"] == true {
        fs::remove_dir_all(place)
    } else {
        fs::remove_dir(place)
    };
    Ok(())
}

fn look(root: &Path, place: &Path, question: &Value) -> io::Result<Value> {
    let folder = Path::new(question["folder"].as_str().unwrap_or_default());
    let state = match fs::read(place.join(STATE)) {
        Err(error) if error.kind() == ErrorKind::NotFound => json!([]),
        state => serde_json::from_slice(&state?)?,
    };
    let first = read(&place.join(FIRST)).unwrap_or_default();
    let mut now = Map::new();
    let mut see = |path: &str| {
        let text = match text_of(&folder.join(path)) {
            Err(error) if error.kind() != ErrorKind::NotFound => return None,
            text => text.ok(),
        };
        now.insert(path.to_owned(), json!(text));
        text
    };
    for path in state.as_array().into_iter().flatten() {
        see(path["path"].as_str().unwrap_or_default());
    }
    let mut left = MOST_TOLD.saturating_sub(state.to_string().len());
    let mut copies = Map::new();
    for (name, pack) in question["copies"].as_object().into_iter().flatten() {
        let copy = read(&copy_of(place, name)).and_then(|copy| serde_json::from_value(copy).ok());
        let Some(copy): Option<Files> = copy else {
            continue;
        };
        let mut pack = pack.as_str().and_then(|hash| {
            let stored = format!("store/content/objects/{}/{hash}", hash.get(..2)?);
            ZipArchive::new(File::open(root.join(stored)).ok()?).ok()
        });
        let mut files = Vec::new();
        let mut is_whole = true;
        for (path, mine) in copy {
            let old = pack.as_mut().and_then(|pack| original(pack, &path));
            if old.as_ref() == Some(&mine) || first[path.as_str()] == sum(&mine) {
                continue;
            }
            let there = see(&path);
            if there.as_ref() == Some(&mine) {
                continue;
            }
            let size = |text: &Option<String>| text.as_ref().map_or(0, String::len);
            if let Some(rest) = left.checked_sub(mine.len() + size(&old) + size(&there)) {
                left = rest;
                files.push(json!({"path": path, "mine": mine, "old": old}));
            } else {
                is_whole = false;
            }
        }
        copies.insert(name.clone(), json!({"files": files, "isWhole": is_whole}));
    }
    Ok(json!({"state": state, "copies": copies, "now": now}))
}

fn original(pack: &mut ZipArchive<File>, path: &str) -> Option<String> {
    ["client-overrides", "overrides"].iter().find_map(|part| {
        let mut bytes = Vec::new();
        let mut file = pack.by_name(&format!("{part}/{path}")).ok()?;
        file.read_to_end(&mut bytes).ok()?;
        Some(text(&bytes))
    })
}

fn settings_in(root: &Path) -> io::Result<Files> {
    let mut files = Files::new();
    let mut folders = vec![(root.to_owned(), String::new())];
    while let Some((folder, inside)) = folders.pop() {
        for entry in fs::read_dir(folder)? {
            let entry = entry?;
            let Ok(name) = entry.file_name().into_string() else {
                continue;
            };
            let path = format!("{inside}{name}");
            let kind = entry.file_type()?;
            if kind.is_dir() && may_hold_settings(&path.to_lowercase()) {
                folders.push((entry.path(), format!("{path}/")));
            } else if kind.is_file() && is_settings(&path.to_lowercase()) {
                let bytes = fs::read(entry.path())?;
                if !bytes.contains(&0) {
                    files.insert(path, text(&bytes));
                }
            }
        }
    }
    Ok(files)
}

fn names(list: &str, word: &str) -> bool {
    list.split(' ').any(|one| one == word)
}

fn may_hold_settings(folder: &str) -> bool {
    let mut parts = folder.split('/');
    let first = parts.next().unwrap_or_default();
    let is_left_out =
        first.starts_with('.') || first.contains("cache") || names(NO_SETTINGS, first);
    !is_left_out && (first != "kubejs" || parts.next().is_none_or(|second| second == "config"))
}

fn is_settings(path: &str) -> bool {
    let is_text = path
        .rsplit_once('.')
        .is_some_and(|(_, ending)| names(ENDINGS, ending));
    let is_loose = !path.starts_with("kubejs/") || path.starts_with("kubejs/config/");
    is_text && is_loose && !path.starts_with('.') && path != "command_history.txt"
}

fn text(bytes: &[u8]) -> String {
    bytes.iter().map(|&byte| char::from(byte)).collect()
}

fn text_of(file: &Path) -> io::Result<String> {
    fs::read(file).map(|bytes| text(&bytes))
}

fn sum(text: &str) -> u32 {
    let mut sum = Crc::new();
    sum.update(text.as_bytes());
    sum.sum()
}

fn copy_of(place: &Path, name: &str) -> PathBuf {
    place.join(format!("{name}.json"))
}

fn read(file: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(file).ok()?).ok()
}

fn write(file: &Path, content: &Value) -> io::Result<()> {
    let unfinished = file.with_extension("unfinished");
    fs::create_dir_all(file.parent().unwrap_or(file))?;
    let mut target = File::create(&unfinished)?;
    target.write_all(content.to_string().as_bytes())?;
    target.sync_all()?;
    fs::rename(unfinished, file)
}
