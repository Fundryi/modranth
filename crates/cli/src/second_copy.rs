use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::SystemTime;

use serde_json::{Value, json};

use crate::job::Progress;
use crate::worlds::{PER_FILE, RESERVE, Trouble, ensure_space, free_space};

const MARK: &str = ".modranth-copying";
const PART: &str = ".modranth-part";
const SHARED_BY_THE_APP: &str = "synced-options";
const REST: &str = "rest";
const CRASH_REPORTS: &str = "crash-reports";
const PARTS: [(&str, &str); 4] = [
    ("saves", "worlds"),
    ("screenshots", "screenshots"),
    ("backups", "backups"),
    ("logs", "logs"),
];

#[derive(Default)]
struct Found {
    files: BTreeMap<PathBuf, Option<(u64, SystemTime)>>,
    links: Vec<String>,
}

pub fn copy(instance: &Path, question: &Value, progress: &Progress) -> Value {
    let done = if question["stop"] == true {
        stop(instance, progress).map_err(Into::into)
    } else if let Some(from) = question["from"].as_str() {
        fill(Path::new(from), instance, &question["with"], progress)
    } else {
        look(instance, progress)
    };
    done.unwrap_or_else(Trouble::told)
}

fn look(instance: &Path, progress: &Progress) -> Result<Value, Trouble> {
    let found = find(instance, |_| true, progress)?;
    let mut parts = BTreeMap::from([(REST, 0)]);
    for (path, about) in &found.files {
        *parts.entry(part_of(path)).or_default() += needed(about);
    }
    let free = free_space(instance)?;
    let room = free.saturating_sub(RESERVE);
    Ok(json!({"parts": parts, "links": found.links, "free": free, "room": room}))
}

fn fill(from: &Path, to: &Path, with: &Value, progress: &Progress) -> Result<Value, Trouble> {
    progress.wait_longer(true);
    let (from, to) = (from.canonicalize()?, to.canonicalize()?);
    let is_new = ["mods", "saves"].iter().all(|folder| {
        fs::read_dir(to.join(folder)).map_or(true, |mut entries| entries.next().is_none())
    });
    if from.starts_with(&to) || to.starts_with(&from) || !is_new {
        return Err(Trouble::Word("not-new"));
    }
    let mark = to.join(MARK);
    let going = File::create_new(&mark)?;
    going.lock()?;

    let is_wanted = |path: &Path| {
        let part = part_of(path);
        part == REST
            || with
                .as_array()
                .is_some_and(|with| with.contains(&json!(part)))
    };
    let found = find(&from, is_wanted, progress)?;
    let needs = found.files.values().map(needed).sum();
    progress.all.store(needs, Ordering::Relaxed);
    ensure_space(needs, free_space(&to)?)?;
    for (path, about) in &found.files {
        if !mark.exists() {
            return Err(Trouble::Word("stopped"));
        }
        copy_one(&from.join(path), &to.join(path), about.as_ref())?;
        progress.done.fetch_add(needed(about), Ordering::Relaxed);
        progress.moved();
    }
    let in_folders = |found: Found| {
        let files = found.files.into_iter();
        files
            .filter(|(path, _)| path.components().count() > 1)
            .collect::<Vec<_>>()
    };
    let now = find(&from, is_wanted, progress)?;
    let links = found.links.clone();
    if in_folders(found) != in_folders(now) {
        return Err(Trouble::Word("changed"));
    }
    drop(going);
    match fs::remove_file(mark) {
        Err(error) if error.kind() == ErrorKind::NotFound => Err(Trouble::Word("stopped")),
        removed => Ok(removed.map(|()| json!({"links": links}))?),
    }
}

fn stop(instance: &Path, progress: &Progress) -> io::Result<Value> {
    progress.wait_longer(true);
    let mark = instance.join(MARK);
    match File::open(&mark) {
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        going => {
            let going = going?;
            fs::remove_file(mark)?;
            going.lock()?;
        }
    }
    Ok(json!({}))
}

fn part_of(path: &Path) -> &'static str {
    let first = path.iter().next().unwrap_or_default();
    PARTS
        .iter()
        .find(|(folder, _)| first.eq_ignore_ascii_case(folder))
        .map_or(REST, |(_, part)| part)
}

fn needed(about: &Option<(u64, SystemTime)>) -> u64 {
    PER_FILE + about.map_or(0, |(bytes, _)| bytes)
}

fn find(root: &Path, is_wanted: impl Fn(&Path) -> bool, progress: &Progress) -> io::Result<Found> {
    let mut found = Found::default();
    let mut folders = vec![PathBuf::new()];
    while let Some(folder) = folders.pop() {
        for entry in fs::read_dir(root.join(&folder))? {
            progress.moved();
            let name = entry?.file_name();
            let shown = name.to_string_lossy();
            let path = folder.join(&name);
            let is_ours = shown.starts_with(".modranth-") || shown.ends_with(".modranth-old");
            if is_ours || path == Path::new(CRASH_REPORTS) || !is_wanted(&path) {
                continue;
            }
            let about = fs::symlink_metadata(root.join(&path))?;
            if about.is_symlink() {
                let target = fs::read_link(root.join(&path)).unwrap_or_default();
                if !target.iter().any(|part| part == SHARED_BY_THE_APP) {
                    found.links.push(path.to_string_lossy().into_owned());
                }
            } else if about.is_dir() {
                found.files.insert(path.clone(), None);
                folders.push(path);
            } else if about.is_file() {
                let changed = about.modified()?;
                found.files.insert(path, Some((about.len(), changed)));
            }
        }
    }
    Ok(found)
}

fn copy_one(from: &Path, to: &Path, about: Option<&(u64, SystemTime)>) -> Result<(), Trouble> {
    let Some((bytes, _)) = about else {
        return Ok(fs::create_dir_all(to)?);
    };
    let copied = match fs::symlink_metadata(to) {
        Err(error) if error.kind() == ErrorKind::NotFound => fs::copy(from, to)?,
        Ok(there) if there.is_symlink() => return Ok(()),
        there => {
            there?;
            let mut name = to.file_name().unwrap_or_default().to_owned();
            name.push(PART);
            let part = to.with_file_name(name);
            let copied = fs::copy(from, &part)?;
            if fs::read(&part)? == fs::read(to)? {
                fs::remove_file(part)?;
            } else {
                fs::rename(part, to)?;
            }
            copied
        }
    };
    let now = fs::metadata(from)?;
    if copied != *bytes || about != Some(&(now.len(), now.modified()?)) {
        return Err(Trouble::Word("changed"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(root: &Path, path: &str, text: &str) {
        let file = root.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    fn read(root: &Path, path: &str) -> Option<String> {
        fs::read_to_string(root.join(path)).ok()
    }

    fn link(target: &Path, place: &Path) {
        #[cfg(unix)]
        std::os::unix::fs::symlink(target, place).unwrap();
        #[cfg(windows)]
        assert!(
            std::process::Command::new("cmd")
                .args(["/c", "mklink", "/J"])
                .args([place, target].map(|path| path.components().collect::<PathBuf>()))
                .output()
                .unwrap()
                .status
                .success()
        );
    }

    #[test]
    fn a_copy_never_reaches_into_the_original() {
        let root = std::env::temp_dir().join(format!("modranth-copy-{}", std::process::id()));
        let (from, to, other) = (root.join("from"), root.join("to"), root.join("other"));
        let shared = root.join("synced-options");
        let all = [
            ("mods/a.jar", "a"),
            ("mods/b.jar.disabled", "b"),
            ("config/deep/a.toml", "x = 1"),
            ("options.txt", "fov:1"),
            ("command_history.txt", "mine"),
            ("saves/World/level.dat", "level"),
            ("saves/.modranth-back-1/level.dat", "ours"),
            ("backups/World.zip", "zip"),
            ("logs/latest.log", "log"),
        ];
        for (path, text) in all {
            write(&from, path, text);
        }
        write(&from, "crash-reports/old.txt", "crash");
        write(&shared, "command_history.txt", "shared");
        fs::create_dir_all(to.join("mods")).unwrap();
        fs::create_dir_all(&other).unwrap();
        fs::hard_link(
            shared.join("command_history.txt"),
            to.join("command_history.txt"),
        )
        .unwrap();

        link(&other, &from.join("resourcepacks"));
        link(&shared, &from.join("config/shared"));

        let progress = Progress::default();
        let question = |with: &[&str]| json!({"from": from.to_str(), "with": with});
        let told = copy(&from, &json!({}), &progress);
        assert_eq!(told["parts"]["logs"], 2 * PER_FILE + 3);
        assert_eq!(
            copy(&to, &question(&["backups"]), &progress)["links"],
            json!(["resourcepacks"])
        );
        for (path, text) in all {
            let is_left = ["saves", "logs"].iter().any(|part| path.starts_with(part));
            assert_eq!(
                read(&to, path).as_deref(),
                (!is_left).then_some(text),
                "{path}"
            );
            assert_eq!(read(&from, path).as_deref(), Some(text), "{path}");
        }
        assert_eq!(read(&shared, "command_history.txt").unwrap(), "shared");
        assert!(!to.join(MARK).exists() && !to.join(CRASH_REPORTS).exists());

        assert_eq!(copy(&to, &question(&[]), &progress)["trouble"], "not-new");
        assert_eq!(copy(&from, &question(&[]), &progress)["trouble"], "not-new");
        write(&other, MARK, "");
        assert_eq!(copy(&other, &question(&[]), &progress)["trouble"], "system");
        assert_eq!(copy(&other, &json!({"stop": true}), &progress), json!({}));
        assert!(!other.join(MARK).exists());

        let about = fs::metadata(from.join("mods/a.jar")).unwrap();
        write(&from, "mods/a.jar", "newer");
        let seen = (about.len(), about.modified().unwrap());
        let changed = copy_one(&from.join("mods/a.jar"), &other.join("a.jar"), Some(&seen));
        assert!(matches!(changed, Err(Trouble::Word("changed"))));
        fs::remove_dir_all(root).unwrap();
    }
}
