use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::thread;

use serde_json::{Value, json};

use crate::worlds::is_plain;

const FOLDERS: [&str; 5] = [
    "mods",
    "resourcepacks",
    "shaderpacks",
    "datapacks",
    "config",
];
const READERS: usize = 8;

#[derive(Default)]
struct Names {
    files: Vec<String>,
    folders: Vec<String>,
    links: Vec<String>,
    failed: bool,
}

pub fn names(one_instance: &Path, question: &Value) -> Option<Value> {
    let root = one_instance.parent()?;
    let instances = words(&question["instances"])?;
    let folders = words(&question["folders"])?;
    if !folders.iter().all(|folder| FOLDERS.contains(folder)) {
        return None;
    }
    let part = instances.len().div_ceil(READERS).max(1);
    let read = |name: &&str| {
        let names = if is_plain(name) {
            in_instance(root, &root.join(name), &folders)
        } else {
            Names {
                failed: true,
                ..Names::default()
            }
        };
        json!({
            "files": names.files,
            "folders": names.folders,
            "links": names.links,
            "failed": names.failed,
        })
    };
    let found: Vec<Value> = thread::scope(|scope| {
        let readers: Vec<_> = instances
            .chunks(part)
            .map(|part| scope.spawn(move || part.iter().map(read).collect::<Vec<_>>()))
            .collect();
        readers
            .into_iter()
            .map(|reader| reader.join().ok())
            .collect::<Option<Vec<_>>>()
    })?
    .concat();
    Some(json!({"instances": found}))
}

fn words(list: &Value) -> Option<Vec<&str>> {
    list.as_array()?.iter().map(Value::as_str).collect()
}

fn in_instance(root: &Path, instance: &Path, folders: &[&str]) -> Names {
    let mut names = Names::default();
    let instance = match inside(root, instance) {
        Ok(Some(instance)) => instance,
        _ => {
            names.failed = true;
            return names;
        }
    };
    for folder in folders {
        let read = inside(root, &instance.join(folder))
            .and_then(|folder| folder.map_or(Ok(()), |folder| list(&folder, &mut names)));
        names.failed |= read.is_err();
    }
    names
}

fn inside(root: &Path, folder: &Path) -> io::Result<Option<PathBuf>> {
    let found = match fs::symlink_metadata(folder) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
        found => found?,
    };
    if !found.is_symlink() {
        return Ok(found.is_dir().then(|| folder.to_owned()));
    }
    let Some(real) = fs::canonicalize(folder).ok().filter(|real| real.is_dir()) else {
        return Ok(None);
    };
    if real.starts_with(fs::canonicalize(root)?) {
        Ok(Some(real))
    } else {
        Err(ErrorKind::PermissionDenied.into())
    }
}

fn list(folder: &Path, names: &mut Names) -> io::Result<()> {
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let Ok(name) = entry.file_name().into_string() else {
            continue;
        };
        let kind = entry.file_type()?;
        if kind.is_symlink() {
            names.links.push(name);
        } else if !kind.is_dir() {
            names.files.push(name);
        } else if fs::read_dir(entry.path()).is_ok_and(|mut files| files.next().is_some()) {
            names.folders.push(name);
        }
    }
    Ok(())
}
