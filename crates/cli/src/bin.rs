use std::ffi::OsStr;
use std::fs::{self, DirEntry, File, OpenOptions, TryLockError};
use std::io::{self, ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use hook_core::is_job_token;
use serde_json::{Value, json};

use crate::job::Progress;
use crate::kept::{read, write};
use crate::world_tools::is_open;
use crate::worlds::{entries, is_plain, remove_folder};

const PROFILES: &str = "profiles";
const BIN: &str = ".modranth-bin";
const ABOUT: &str = "instance.json";
const IN_USE: &str = "in-use";
const ICON: &str = "icon";
const FILES: &str = "files";
const COPIES: &str = "copies";
const ASIDE: &str = "aside";
const GONE: &str = "gone";
const SAVES: &str = "saves";
const LEVEL: &str = "level.dat";
const SHARED: [&str; 4] = [
    "options.txt",
    "servers.dat",
    "hotbar.nbt",
    "command_history.txt",
];
const SHARED_LIMIT: u64 = 64 * 1024 * 1024;
const KEPT_FOR: Duration = Duration::from_secs(30 * 24 * 60 * 60);
const STILL_KEPT: Duration = Duration::from_secs(24 * 60 * 60);
const TRIES: u32 = 10;
const TRY_AGAIN: Duration = Duration::from_millis(100);
const PIECE: usize = 64 * 1024;

enum Trouble {
    Missing,
    Link,
    Busy,
    Taken(String),
    Held(String, io::Error),
    System(io::Error),
}

impl From<io::Error> for Trouble {
    fn from(error: io::Error) -> Self {
        Self::System(error)
    }
}

impl Trouble {
    fn told(self) -> Value {
        match self {
            Self::Missing => json!({"cause": "missing"}),
            Self::Link => json!({"cause": "link"}),
            Self::Busy => json!({"cause": "busy"}),
            Self::Taken(name) => json!({"cause": "taken", "about": name}),
            Self::Held(name, why) => {
                json!({"cause": "held", "about": name, "why": why.to_string()})
            }
            Self::System(why) => json!({"cause": "system", "about": why.to_string()}),
        }
    }
}

struct Lock(File);

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

struct Entry {
    folder: PathBuf,
    in_use: Lock,
}

impl Entry {
    fn create(bin: &Path, token: &str) -> io::Result<Self> {
        let folder = bin.join(token);
        fs::create_dir_all(bin)?;
        fs::create_dir(&folder)?;
        let in_use = File::create_new(folder.join(IN_USE))?;
        in_use.lock()?;
        Ok(Self {
            folder,
            in_use: Lock(in_use),
        })
    }

    fn open(folder: PathBuf) -> Result<Self, Trouble> {
        if !is_folder(&folder) {
            return Err(Trouble::Missing);
        }
        let in_use = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .open(folder.join(IN_USE))?;
        match in_use.try_lock() {
            Ok(()) => Ok(Self {
                folder,
                in_use: Lock(in_use),
            }),
            Err(TryLockError::WouldBlock) => Err(Trouble::Busy),
            Err(TryLockError::Error(error)) => Err(error.into()),
        }
    }

    fn files(&self) -> PathBuf {
        self.folder.join(FILES)
    }

    fn empty(self) -> Result<(), Trouble> {
        if is_folder(&self.files()) {
            move_to(&self.files(), &self.folder.join(GONE))?;
        }
        self.clear();
        Ok(())
    }

    fn clear(self) {
        if is_folder(&self.files()) {
            return;
        }
        drop(self.in_use);
        remove_folder(&self.folder);
        if let Some(bin) = self.folder.parent() {
            let _ = fs::remove_dir(bin);
        }
    }
}

pub fn keep(root: &Path, question: &Value) -> Value {
    told(keep_now(root, question))
}

pub fn work(root: &Path, question: &Value, progress: &Progress) -> Value {
    progress.wait_longer(true);
    told(match question["do"].as_str() {
        Some("bin-back") => back(root, question),
        Some("bin-empty") => empty(root, question),
        _ if question["look"].is_array() => look(root, question, progress),
        _ => list(root, question),
    })
}

fn told(answer: Result<Value, Trouble>) -> Value {
    answer.unwrap_or_else(Trouble::told)
}

fn profiles_in(root: &Path) -> Result<PathBuf, Trouble> {
    let profiles = root.join(PROFILES);
    if !root.is_absolute() || !profiles.is_dir() {
        return Err(Trouble::Missing);
    }
    Ok(profiles)
}

fn is_folder(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|about| about.is_dir())
}

fn instance_in(profiles: &Path, name: &Value) -> Result<PathBuf, Trouble> {
    let name = name
        .as_str()
        .filter(|name| is_plain(name) && *name != BIN)
        .ok_or(Trouble::Missing)?;
    let instance = profiles.join(name);
    match fs::symlink_metadata(&instance) {
        Ok(about) if about.is_dir() => Ok(instance),
        Ok(_) => Err(Trouble::Link),
        Err(error) if error.kind() == ErrorKind::NotFound => Err(Trouble::Missing),
        Err(error) => Err(error.into()),
    }
}

fn entry_in(root: &Path, token: &Value) -> Result<Entry, Trouble> {
    let token = token.as_str().filter(|token| is_job_token(token));
    Entry::open(
        profiles_in(root)?
            .join(BIN)
            .join(token.ok_or(Trouble::Missing)?),
    )
}

fn patiently(act: impl Fn() -> io::Result<()>) -> io::Result<()> {
    let mut tries = 0;
    loop {
        match act() {
            Err(error) if tries < TRIES && error.kind() != ErrorKind::NotFound => {
                tries += 1;
                thread::sleep(TRY_AGAIN);
            }
            done => return done,
        }
    }
}

fn move_to(from: &Path, to: &Path) -> Result<(), Trouble> {
    let is_free = || match fs::symlink_metadata(to) {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
        Ok(_) => Err(ErrorKind::AlreadyExists.into()),
    };
    is_free()
        .and_then(|()| patiently(|| fs::rename(from, to)))
        .map_err(|error| Trouble::Held(name_of(from), error))
}

fn name_of(path: &Path) -> String {
    let name = path.file_name().unwrap_or_default();
    name.to_string_lossy().into_owned()
}

fn now() -> u64 {
    let now = SystemTime::now().duration_since(UNIX_EPOCH);
    now.unwrap_or_default().as_millis() as u64
}

fn keep_now(root: &Path, question: &Value) -> Result<Value, Trouble> {
    let profiles = profiles_in(root)?;
    let from = instance_in(&profiles, &question["path"])?;
    let token = question["token"]
        .as_str()
        .filter(|token| is_job_token(token))
        .ok_or(Trouble::Missing)?;
    let entry = Entry::create(&profiles.join(BIN), token)?;
    let kept = fill(&entry, &from, question);
    if kept.is_err() {
        let _ = fs::remove_dir(entry.files());
        entry.clear();
    }
    kept.map(|()| json!({}))
}

fn fill(entry: &Entry, from: &Path, question: &Value) -> Result<(), Trouble> {
    let worlds = entries(&from.join(SAVES))?;
    if worlds.iter().any(|world| is_open(&world.path())) {
        return Err(Trouble::Busy);
    }
    let copies = entry.folder.join(COPIES);
    fs::create_dir(&copies)?;
    for name in SHARED {
        let file = from.join(name);
        let Ok(about) = fs::metadata(&file) else {
            continue;
        };
        if about.is_file() && about.len() <= SHARED_LIMIT {
            fs::copy(&file, copies.join(name))
                .map_err(|error| Trouble::Held(name.to_owned(), error))?;
        }
    }
    let icon = Path::new(question["info"]["icon_path"].as_str().unwrap_or_default());
    let copied = Path::new(ICON).with_extension(icon.extension().unwrap_or_default());
    if icon.is_absolute() {
        let _ = fs::copy(icon, entry.folder.join(copied));
    }
    let about = json!({
        "at": now(),
        "session": question["session"],
        "worlds": question["worlds"],
        "bytes": question["bytes"],
        "info": question["info"],
    });
    write(&entry.folder.join(ABOUT), &about)?;
    let files = entry.files();
    fs::create_dir(&files)?;
    let all = entries(from)?;
    let is_copied_link = |child: &DirEntry| {
        child.file_type().is_ok_and(|kind| kind.is_symlink())
            && copies.join(child.file_name()).is_file()
    };
    move_all(
        all.iter()
            .filter(|child| !is_copied_link(child))
            .map(|child| (child.path(), files.join(child.file_name()))),
    )
}

fn move_all(moves: impl Iterator<Item = (PathBuf, PathBuf)>) -> Result<(), Trouble> {
    let mut done: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (from, to) in moves {
        if let Err(trouble) = move_to(&from, &to) {
            for (from, to) in done.iter().rev() {
                let _ = move_to(to, from);
            }
            return Err(trouble);
        }
        done.push((from, to));
    }
    Ok(())
}

#[derive(Default)]
struct Plan {
    moves: Vec<(PathBuf, PathBuf)>,
    merged: Vec<PathBuf>,
    same: Vec<PathBuf>,
}

impl Plan {
    fn add(&mut self, entry: &Entry, from: &Path, to: &Path, is_new: bool) -> Result<(), Trouble> {
        let is_top = from == entry.files();
        for child in entries(from)? {
            let (ours, name) = (child.path(), child.file_name());
            let theirs = to.join(&name);
            let about = match fs::symlink_metadata(&theirs) {
                Err(error) if error.kind() == ErrorKind::NotFound => {
                    self.moves.push((ours, theirs));
                    continue;
                }
                about => about?,
            };
            if about.is_dir() && child.file_type()?.is_dir() {
                self.add(entry, &ours, &theirs, is_new)?;
            } else if (is_top && SHARED.iter().any(|shared| name == *shared))
                || (about.is_dir() && entries(&theirs)?.is_empty())
            {
                let aside = entry.folder.join(ASIDE);
                fs::create_dir_all(&aside)?;
                let aside = aside.join(format!("{}-{}", now(), name_of(&theirs)));
                self.moves.push((theirs.clone(), aside));
                self.moves.push((ours, theirs));
            } else if is_same(&child, &theirs)? {
                self.same.push(ours);
            } else if is_new {
                self.moves.push((ours, free_name(to, &name)));
            } else {
                return Err(Trouble::Taken(name_of(&theirs)));
            }
        }
        self.merged.push(from.to_owned());
        Ok(())
    }
}

fn free_name(folder: &Path, name: &OsStr) -> PathBuf {
    let name = Path::new(name);
    let stem = name.file_stem().unwrap_or_default().to_string_lossy();
    let ending = name
        .extension()
        .map(|ending| format!(".{}", ending.to_string_lossy()))
        .unwrap_or_default();
    (2u32..)
        .map(|count| folder.join(format!("{stem} ({count}){ending}")))
        .find(|path| fs::symlink_metadata(path).is_err())
        .unwrap_or_else(|| folder.join(name))
}

fn is_same(ours: &DirEntry, theirs: &Path) -> io::Result<bool> {
    let about = fs::symlink_metadata(theirs)?;
    let own = ours.metadata()?;
    if !about.is_file() || !own.is_file() || about.len() != own.len() {
        return Ok(false);
    }
    let (mut ours, mut theirs) = (File::open(ours.path())?, File::open(theirs)?);
    let (mut one, mut other) = (vec![0; PIECE], vec![0; PIECE]);
    let mut left = own.len();
    while left > 0 {
        let length = left.min(PIECE as u64) as usize;
        ours.read_exact(&mut one[..length])?;
        theirs.read_exact(&mut other[..length])?;
        if one[..length] != other[..length] {
            return Ok(false);
        }
        left -= length as u64;
    }
    Ok(true)
}

fn bring(entry: Entry, to: &Path, is_new: bool) -> Result<(), Trouble> {
    let files = entry.files();
    if !is_folder(&files) {
        return Err(Trouble::Missing);
    }
    let mut plan = Plan::default();
    plan.add(&entry, &files, to, is_new)?;
    move_all(plan.moves.into_iter())?;
    if is_new {
        for copy in entries(&entry.folder.join(COPIES))? {
            let target = to.join(copy.file_name());
            patiently(|| fs::rename(copy.path(), &target))
                .map_err(|error| Trouble::Held(name_of(&target), error))?;
        }
    }
    for file in plan.same {
        let _ = patiently(|| fs::remove_file(&file));
    }
    for folder in plan.merged {
        let _ = patiently(|| fs::remove_dir(&folder));
    }
    entry.clear();
    Ok(())
}

fn back(root: &Path, question: &Value) -> Result<Value, Trouble> {
    let to = instance_in(&profiles_in(root)?, &question["path"])?;
    bring(
        entry_in(root, &question["token"])?,
        &to,
        question["isNew"] == true,
    )?;
    Ok(json!({}))
}

fn empty(root: &Path, question: &Value) -> Result<Value, Trouble> {
    for token in question["tokens"].as_array().into_iter().flatten() {
        match entry_in(root, token) {
            Ok(entry) => entry.empty()?,
            Err(Trouble::Missing) => {}
            Err(trouble) => return Err(trouble),
        }
    }
    Ok(json!({}))
}

fn list(root: &Path, question: &Value) -> Result<Value, Trouble> {
    let profiles = profiles_in(root)?;
    let is_first = question["isFirst"] == true;
    let mut all = Vec::new();
    for found in entries(&profiles.join(BIN))? {
        let token = name_of(&found.path());
        if !is_job_token(&token) || !is_folder(&found.path()) {
            continue;
        }
        let entry = match Entry::open(found.path()) {
            Ok(entry) => Some(entry),
            Err(Trouble::Busy) => None,
            Err(_) => continue,
        };
        if !is_folder(&found.path().join(FILES)) {
            if let Some(entry) = entry {
                entry.clear();
            }
            continue;
        }
        let Some(mut about) = read(&found.path().join(ABOUT)) else {
            continue;
        };
        let is_busy = entry.is_none();
        if let Some(entry) = entry.filter(|_| is_first) {
            let id = about["info"]["id"].as_str().unwrap_or_default();
            let own = &question["there"][id];
            if own.is_string() {
                let is_over = about["session"] != question["session"];
                if is_over
                    && let Ok(to) = instance_in(&profiles, own)
                    && bring(entry, &to, false).is_ok()
                {
                    continue;
                }
            } else if is_old(&about) && question["going"] != json!(token) {
                match about["old"].as_u64() {
                    None => {
                        about["old"] = json!(now());
                        let _ = write(&found.path().join(ABOUT), &about);
                    }
                    Some(since) if now().abs_diff(since) > STILL_KEPT.as_millis() as u64 => {
                        if entry.empty().is_ok() {
                            continue;
                        }
                    }
                    Some(_) => {}
                }
            }
        }
        about["token"] = json!(token);
        about["busy"] = json!(is_busy);
        let icon = entries(&found.path())?
            .iter()
            .map(DirEntry::path)
            .find(|file| file.file_stem() == Some(OsStr::new(ICON)));
        about["icon"] = json!(icon);
        all.push(about);
    }
    Ok(json!({"entries": all}))
}

fn is_old(about: &Value) -> bool {
    let at = about["at"].as_u64().unwrap_or(u64::MAX);
    now().saturating_sub(at) > KEPT_FOR.as_millis() as u64
}

fn look(root: &Path, question: &Value, progress: &Progress) -> Result<Value, Trouble> {
    let profiles = profiles_in(root)?;
    let mut all = Vec::new();
    for name in question["look"].as_array().into_iter().flatten() {
        all.push(match instance_in(&profiles, name) {
            Ok(instance) => measure(&instance, progress).map_err(Trouble::from),
            Err(trouble) => Err(trouble),
        });
    }
    Ok(json!({"found": all.into_iter().map(told).collect::<Vec<_>>()}))
}

fn measure(instance: &Path, progress: &Progress) -> io::Result<Value> {
    let worlds = entries(&instance.join(SAVES))?
        .iter()
        .filter(|world| world.path().join(LEVEL).is_file())
        .count();
    let mut bytes = 0;
    let mut folders = vec![instance.to_owned()];
    while let Some(folder) = folders.pop() {
        for child in entries(&folder)? {
            progress.moved();
            let kind = child.file_type()?;
            if kind.is_dir() {
                folders.push(child.path());
            } else if kind.is_file() {
                bytes += child.metadata().map_or(0, |about| about.len());
            }
        }
    }
    Ok(json!({"worlds": worlds, "bytes": bytes}))
}

#[cfg(test)]
mod tests {
    use super::*;

    struct App(PathBuf);

    impl App {
        fn new() -> Self {
            let name = format!("modranth-bin-{}", hook_core::new_secret());
            let root = std::env::temp_dir().join(name);
            fs::create_dir_all(root.join(PROFILES)).unwrap();
            Self(root)
        }

        fn at(&self, path: &str) -> PathBuf {
            self.0.join(PROFILES).join(path)
        }

        fn put(&self, file: &str, text: &str) {
            fs::create_dir_all(self.at(file).parent().unwrap()).unwrap();
            fs::write(self.at(file), text).unwrap();
        }

        fn text(&self, file: &str) -> String {
            fs::read_to_string(self.at(file)).unwrap_or_default()
        }

        fn instance(&self, name: &str) {
            fs::create_dir_all(self.at(name).join("mods")).unwrap();
            self.put(&format!("{name}/saves/Home/level.dat"), "home");
            self.put(&format!("{name}/options.txt"), "fov:1");
        }

        fn keep(&self, name: &str, token: &str) -> Value {
            let info = json!({"id": name});
            let question = json!({"path": name, "token": token, "session": "one", "info": info});
            keep(&self.0, &question)
        }

        fn ask(&self, question: Value) -> Value {
            work(&self.0, &question, &Progress::default())
        }

        fn left_at_start(&self, session: &str, there: Value) -> usize {
            let question =
                json!({"isFirst": true, "session": session, "there": there, "going": "going"});
            self.ask(question)["entries"].as_array().unwrap().len()
        }

        fn age(&self, token: &str, days: u64) {
            let file = self.at(BIN).join(token).join(ABOUT);
            let mut about = read(&file).unwrap();
            about["at"] = json!(now() - days * 24 * 60 * 60 * 1000);
            write(&file, &about).unwrap();
        }
    }

    impl Drop for App {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn a_kept_instance_comes_back_whole() {
        let app = App::new();
        app.instance("Cottage");
        assert_eq!(app.keep("Cottage", "a"), json!({}));
        assert!(!app.at("Cottage/saves").exists());
        app.put("Cottage/options.txt", "made by the app");
        let back = app.ask(json!({"do": "bin-back", "token": "a", "path": "Cottage"}));
        assert_eq!(back, json!({}));
        assert_eq!(app.text("Cottage/saves/Home/level.dat"), "home");
        assert_eq!(app.text("Cottage/options.txt"), "fov:1");
        assert!(!app.at(BIN).exists());
    }

    #[test]
    fn putting_back_never_overwrites() {
        let app = App::new();
        app.instance("Cottage");
        app.put("Cottage/resourcepacks/a.zip", "ours");
        app.put("Cottage/resourcepacks/b.zip", "same");
        app.keep("Cottage", "a");
        app.put("Cottage/saves/Home/level.dat", "played on");
        let back = app.ask(json!({"do": "bin-back", "token": "a", "path": "Cottage"}));
        assert_eq!(back["cause"], "taken");
        assert_eq!(app.left_at_start("two", json!({"Cottage": "Cottage"})), 1);
        assert_eq!(app.text("Cottage/saves/Home/level.dat"), "played on");

        fs::create_dir_all(app.at("New/saves")).unwrap();
        app.put("New/resourcepacks/a.zip", "theirs");
        app.put("New/resourcepacks/b.zip", "same");
        let question = json!({"do": "bin-back", "token": "a", "path": "New", "isNew": true});
        assert_eq!(app.ask(question), json!({}));
        assert_eq!(app.text("New/saves/Home/level.dat"), "home");
        assert_eq!(app.text("New/resourcepacks/a.zip"), "theirs");
        assert_eq!(app.text("New/resourcepacks/a (2).zip"), "ours");
        assert!(!app.at(BIN).exists());
    }

    #[test]
    fn a_deletion_that_did_not_happen_is_taken_back_at_the_next_start() {
        let app = App::new();
        app.instance("Cottage");
        app.keep("Cottage", "a");
        app.age("a", 40);
        let there = json!({"Cottage": "Cottage"});
        assert_eq!(app.left_at_start("one", there.clone()), 1);
        assert_eq!(app.left_at_start("two", there), 0);
        assert_eq!(app.text("Cottage/saves/Home/level.dat"), "home");
    }

    #[test]
    fn only_what_is_old_and_not_in_use_goes() {
        let app = App::new();
        for (name, days) in [("young", 29), ("old", 31), ("busy", 31), ("going", 31)] {
            app.instance(name);
            app.keep(name, name);
            app.age(name, days);
        }
        assert_eq!(app.left_at_start("two", json!({})), 4);
        for name in ["old", "busy", "going"] {
            let file = app.at(BIN).join(name).join(ABOUT);
            let mut about = read(&file).unwrap();
            about["old"] = json!(now() - 25 * 60 * 60 * 1000);
            write(&file, &about).unwrap();
        }
        let busy = Entry::open(app.at(BIN).join("busy"));
        let emptied = app.ask(json!({"do": "bin-empty", "tokens": ["busy"]}));
        assert_eq!(emptied["cause"], "busy");
        assert_eq!(app.left_at_start("two", json!({})), 3);
        assert!(app.at(BIN).join("young").exists() && !app.at(BIN).join("old").exists());
        assert!(app.at(BIN).join("busy/files/saves/Home/level.dat").exists());
        drop(busy);
        app.ask(json!({"do": "bin-empty", "tokens": ["busy", "young", "going"]}));
        assert!(!app.at(BIN).exists());
    }

    #[cfg(windows)]
    #[test]
    fn a_file_in_use_keeps_everything_where_it_is() {
        let app = App::new();
        app.instance("Cottage");
        let open = File::open(app.at("Cottage/saves/Home/level.dat")).unwrap();
        let kept = app.keep("Cottage", "a");
        assert_eq!(kept["cause"], "held");
        assert_eq!(kept["about"], "saves");
        drop(open);
        assert_eq!(app.text("Cottage/saves/Home/level.dat"), "home");
        assert_eq!(app.text("Cottage/options.txt"), "fov:1");
        assert!(app.at("Cottage/mods").exists() && !app.at(BIN).exists());
    }

    #[cfg(unix)]
    #[test]
    fn links_stay_links_and_what_they_lead_to_stays() {
        use std::os::unix::fs::symlink;
        let app = App::new();
        app.instance("Cottage");
        let shared = app.0.join("shared");
        fs::create_dir_all(shared.join("World")).unwrap();
        fs::write(shared.join("World/level.dat"), "shared").unwrap();
        fs::write(shared.join("servers.dat"), "servers").unwrap();
        symlink(shared.join("World"), app.at("Cottage/saves/World")).unwrap();
        symlink(shared.join("servers.dat"), app.at("Cottage/servers.dat")).unwrap();
        app.keep("Cottage", "a");
        fs::remove_file(shared.join("servers.dat")).unwrap();
        fs::create_dir_all(app.at("New/saves")).unwrap();
        app.ask(json!({"do": "bin-back", "token": "a", "path": "New", "isNew": true}));
        assert_eq!(app.text("New/servers.dat"), "servers");
        app.keep("New", "b");
        app.ask(json!({"do": "bin-empty", "tokens": ["b"]}));
        assert!(shared.join("World/level.dat").exists());
        symlink(&shared, app.at("Linked")).unwrap();
        assert_eq!(app.keep("Linked", "c")["cause"], "link");
    }
}
