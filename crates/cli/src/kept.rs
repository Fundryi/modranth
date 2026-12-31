use std::collections::BTreeMap;
use std::fs::{self, File, TryLockError};
use std::io::{self, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime};

use flate2::Crc;
use hook_core::PROGRAM_FILE;
use serde_json::{Map, Value, json};
use zip::ZipArchive;

use crate::job::Progress;

pub const KEPT_FOLDER: &str = "kept";
const STATE: &str = "state.json";
const FIRST: &str = "first.json";
const COMPLETE: &str = "rollback.json";
const LOCK_OF_THE_APP: &str = "store.lock";
const PAUSE: Duration = Duration::from_millis(5);
const PAUSES_PER_LOOK_AT_THE_APP: u32 = 400;
const PAUSES_FOR_A_START: u32 = 200;
const MOST_TOLD: usize = 7 * 1024 * 1024;
const ENDINGS: &str =
    "json json5 jsonc toml cfg properties txt ini conf config yaml yml hjson snbt xml options";
const NO_SETTINGS: &str = "mods resourcepacks datapacks saves scripts logs crash-reports backups";

struct Settings {
    files: BTreeMap<String, String>,
    is_whole: bool,
}

pub fn kept(root: &Path, question: &Value, progress: &Progress) -> Option<Value> {
    let word = |name: &str| question[name].as_str().and_then(plain);
    let program = std::env::current_exe().ok()?;
    let home = program
        .ancestors()
        .nth(Path::new(PROGRAM_FILE).components().count())?;
    let place = home.join(KEPT_FOLDER).join(word("id")?);
    let done = if let (Some(name), Some(job)) = (word("wait"), word("job")) {
        let backup = root.join("meta/install_job_backups").join(job);
        let going = place.join(name);
        let done = fs::create_dir_all(&place)
            .and_then(|()| fs::write(&going, ""))
            .and_then(|()| wait(root, &backup, &going, progress));
        let _ = fs::remove_file(going);
        done.map(|()| json!({}))
    } else {
        change(&place, question).and_then(|()| look(root, &place, question))
    };
    Some(done.unwrap_or_else(|error| json!({"trouble": "not-stored", "about": error.to_string()})))
}

fn plain(word: &str) -> Option<&str> {
    let is_plain = word.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-');
    (is_plain && !word.is_empty()).then_some(word)
}

fn is_app_open(root: &Path) -> Option<bool> {
    match File::open(root.join(LOCK_OF_THE_APP)).ok()?.try_lock() {
        Ok(()) => Some(false),
        Err(TryLockError::WouldBlock) => Some(true),
        Err(TryLockError::Error(_)) => None,
    }
}

fn wait(root: &Path, backup: &Path, going: &Path, progress: &Progress) -> io::Result<()> {
    progress.wait_longer(true);
    let mut pauses = 0;
    let made = loop {
        if !going.exists() {
            return Ok(());
        }
        if let Ok(complete) = fs::metadata(backup.join(COMPLETE)) {
            break complete.modified()?;
        }
        pauses += 1;
        if pauses % PAUSES_PER_LOOK_AT_THE_APP == 0 {
            match is_app_open(root) {
                Some(false) => return Ok(()),
                Some(true) => progress.moved(),
                None => {}
            }
        }
        thread::sleep(PAUSE);
    };
    let Settings { files, is_whole } = settings_in(&backup.join("instance"), Some(made));
    let copy = going.with_extension("json");
    write(&copy, &json!({"files": files, "isWhole": is_whole}))?;
    if going.exists() {
        Ok(())
    } else {
        fs::remove_file(copy)
    }
}

fn change(place: &Path, question: &Value) -> io::Result<()> {
    let state = place.join(STATE);
    match question["state"].as_array().map(Vec::is_empty) {
        Some(true) if state.exists() => fs::remove_file(state)?,
        Some(false) if size(&question["state"]) > MOST_TOLD => {
            return Err(ErrorKind::FileTooLarge.into());
        }
        Some(false) => write(&state, &question["state"])?,
        _ => {}
    }
    for name in question["over"].as_array().into_iter().flatten() {
        let Some(going) = name.as_str().and_then(plain).map(|name| place.join(name)) else {
            continue;
        };
        let files = [going.with_extension("json"), going];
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
        let folder = Path::new(question["folder"].as_str().unwrap_or_default());
        let sums: BTreeMap<_, _> = settings_in(folder, None)
            .files
            .into_iter()
            .map(|(path, text)| (path, sum(&text)))
            .collect();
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
    let told = if question["state"].is_array() {
        &Value::Null
    } else {
        &state
    };
    let mut room = MOST_TOLD.saturating_sub(size(told));
    let mut now = Map::new();
    for version in state.as_array().into_iter().flatten() {
        let path = version["path"].as_str().unwrap_or_default();
        if now.contains_key(path) {
            continue;
        }
        if let Some(there) = there(&folder.join(path))
            && let Some(left) = room.checked_sub(size(&json!({path: there})))
        {
            room = left;
            now.insert(path.to_owned(), there);
        }
    }
    let mut room = room.saturating_sub(size(&state));
    let mut copies = Map::new();
    for (name, pack) in question["copies"].as_object().into_iter().flatten() {
        let copy = plain(name).and_then(|name| read(&place.join(name).with_extension("json")));
        let Some(Value::Object(mut copy)) = copy else {
            continue;
        };
        let mut pack = pack.as_str().and_then(plain).and_then(|hash| {
            let stored = format!("store/content/objects/{}/{hash}", hash.get(..2)?);
            ZipArchive::new(File::open(root.join(stored)).ok()?).ok()
        });
        let mut files = Vec::new();
        let mut is_whole = copy["isWhole"] == true;
        let found = copy.remove("files").unwrap_or_default();
        for (path, mine) in found.as_object().into_iter().flatten() {
            let old = pack.as_mut().and_then(|pack| original(pack, path));
            let mine_text = mine.as_str().unwrap_or_default();
            if old.as_deref() == Some(mine_text) || first[path] == sum(mine_text) {
                continue;
            }
            let there = there(&folder.join(path));
            if there.as_ref() == Some(mine) {
                continue;
            }
            let file = json!({"path": path, "mine": mine, "old": old});
            let when_taken_back = size(mine);
            let needs = size(&file) + size(&json!({path: there})) + when_taken_back;
            if let Some(left) = room.checked_sub(needs) {
                room = left;
                files.push(file);
                now.extend(there.map(|there| (path.clone(), there)));
            } else {
                is_whole = false;
            }
        }
        copies.insert(name.clone(), json!({"files": files, "isWhole": is_whole}));
    }
    Ok(json!({"state": told, "copies": copies, "now": now}))
}

fn size(told: &Value) -> usize {
    told.to_string().len()
}

fn there(file: &Path) -> Option<Value> {
    match fs::read(file) {
        Err(error) if error.kind() != ErrorKind::NotFound => None,
        bytes => Some(json!(bytes.ok().map(|bytes| text(&bytes)))),
    }
}

fn original(pack: &mut ZipArchive<File>, path: &str) -> Option<String> {
    ["client-overrides", "overrides"].iter().find_map(|part| {
        let mut bytes = Vec::new();
        let mut file = pack.by_name(&format!("{part}/{path}")).ok()?;
        file.read_to_end(&mut bytes).ok()?;
        Some(text(&bytes))
    })
}

fn settings_in(root: &Path, made: Option<SystemTime>) -> Settings {
    let mut files = BTreeMap::new();
    let mut is_whole = true;
    let mut folders = vec![(root.to_owned(), String::new())];
    while let Some((folder, inside)) = folders.pop() {
        let Ok(entries) = fs::read_dir(&folder) else {
            is_whole = false;
            continue;
        };
        for entry in entries {
            let Ok((entry, kind)) = entry.and_then(|entry| Ok((entry.path(), entry.file_type()?)))
            else {
                is_whole = false;
                continue;
            };
            let Some(name) = entry.file_name().and_then(|name| name.to_str()) else {
                continue;
            };
            let path = format!("{inside}{name}");
            let is_folder = may_hold_settings(&path.to_lowercase());
            let is_file = is_settings(&path.to_lowercase());
            if kind.is_dir() && is_folder {
                folders.push((entry, format!("{path}/")));
            } else if kind.is_file() && is_file {
                match fs::read(entry) {
                    Ok(bytes) if bytes.contains(&0) => {}
                    Ok(bytes) => _ = files.insert(path, text(&bytes)),
                    Err(_) => is_whole = false,
                }
            } else if kind.is_symlink() && (is_file || is_folder && entry.is_dir()) {
                is_whole = false;
            }
        }
        let changed = fs::metadata(&folder).and_then(|folder| folder.modified());
        is_whole &= changed.is_ok_and(|changed| made.is_none_or(|made| changed <= made));
    }
    Settings { files, is_whole }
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

fn sum(text: &str) -> u32 {
    let mut sum = Crc::new();
    sum.update(text.as_bytes());
    sum.sum()
}

fn read(file: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(file).ok()?).ok()
}

fn write(file: &Path, content: &Value) -> io::Result<()> {
    let unfinished: PathBuf = file.with_extension("unfinished");
    fs::create_dir_all(file.parent().unwrap_or(file))?;
    let mut target = File::create(&unfinished)?;
    target.write_all(content.to_string().as_bytes())?;
    target.sync_all()?;
    fs::rename(unfinished, file)
}
