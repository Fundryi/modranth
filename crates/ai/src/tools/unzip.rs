use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use zip::ZipArchive;
use zip::result::ZipError;

use super::run::shown_names;
use super::{ANSWER_LIMIT, Answer, Call, ENTRIES, count, local, not_done_yet, quoted, text};
use crate::Trouble;

const MOST_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MOST_FILES: usize = 20_000;
const PIECE: usize = 64 * 1024;
const PROGRAMS: [&str; 24] = [
    "jar", "class", "exe", "dll", "msi", "com", "scr", "pif", "bat", "cmd", "ps1", "vbs", "js",
    "jse", "wsf", "hta", "reg", "lnk", "sh", "so", "dylib", "py", "command", "desktop",
];

#[derive(PartialEq)]
struct Content {
    names: Vec<String>,
    bytes: u64,
}

pub fn unzip(call: &Call, wanted: &str, to: &str) -> Result<Answer, Trouble> {
    let instance = call.instance()?;
    let id = &instance["id"];
    let full = |file: &str| -> Result<PathBuf, Trouble> {
        let found = call.ask("fullPath", json!({"id": id, "file": file}))?;
        Ok(PathBuf::from(text(&found, "path")))
    };
    let to = to.trim_matches('/');
    let to = if to == "." { "" } else { to };
    let folder = full(to)?;
    let zip = if Path::new(wanted).is_absolute() || wanted.starts_with(['/', '\\']) {
        local::zip_file(wanted)?
    } else {
        full(wanted)?
    };
    let content = look_into(call, &zip, wanted)?;
    let there: Vec<&String> = content
        .names
        .iter()
        .filter(|name| fs::symlink_metadata(folder.join(name)).is_ok())
        .collect();
    let programs: Vec<&String> = content
        .names
        .iter()
        .filter(|name| local::has_ending(Path::new(name), &PROGRAMS))
        .collect();
    let top: BTreeSet<&str> = content
        .names
        .iter()
        .filter_map(|name| name.split('/').next())
        .take(MOST_FILES)
        .collect();
    let megabytes = content.bytes.div_ceil(1024 * 1024);
    let mut with = json!({
        "id": id,
        "zip": zip.file_name().map(|name| name.to_string_lossy()),
        "to": to,
        "files": content.names.len(),
        "megabytes": megabytes,
        "top": top.iter().take(ENTRIES).collect::<Vec<_>>(),
        "overwrites": there.iter().take(ENTRIES).collect::<Vec<_>>(),
        "overwritten": there.len(),
        "programs": programs.iter().take(ENTRIES).collect::<Vec<_>>(),
        "apply": call.flag("apply"),
    });
    let mut answer = call.ask_in_time("unzip", with.clone())?;
    if let Some(place) = answer
        .as_ref()
        .and_then(|answer| answer["toPlace"].as_str())
    {
        if !there.is_empty()
            && answer
                .as_ref()
                .is_some_and(|answer| answer["keeps"] != true)
        {
            return Err(Trouble::new(
                "REFUSED",
                "Files would be overwritten and nobody keeps the old ones, so nothing was unpacked.",
            ));
        }
        let place = PathBuf::from(place);
        put(&zip, &place)?;
        with["placed"] = json!(place);
        let done = look_into(call, &place, wanted).and_then(|placed| {
            if placed == content {
                call.ask_in_time("unzip", with)
            } else {
                Err(Trouble::new(
                    "NOT_READY",
                    "The zip was changed while it was looked at, so nothing was unpacked. Call again.",
                ))
            }
        });
        if done.as_ref().is_err_and(|trouble| trouble.code != "LOST") {
            let _ = fs::remove_file(&place);
        }
        answer = done?;
    }
    let Some(answer) = answer else {
        return Ok(not_done_yet("config_files"));
    };
    let applied = answer["applied"] == true;
    let hidden = |names: Vec<String>| {
        shown_names(call, &instance, &names).map_or(Value::Null, |names| json!(names))
    };
    let some = |names: &[&String]| -> Vec<String> {
        names
            .iter()
            .take(ENTRIES)
            .map(|name| name.to_string())
            .collect()
    };
    let files = count(content.names.len(), "file");
    let target = if to.is_empty() {
        "the folder of the instance".to_owned()
    } else {
        quoted(to)
    };
    Ok(Answer {
        say: if applied {
            format!(
                "{files} from {} are unpacked into {target}.",
                quoted(wanted)
            )
        } else {
            format!(
                "{files} from {} would be unpacked into {target}.",
                quoted(wanted)
            )
        },
        data: json!({
            "applied": applied,
            "megabytes": megabytes,
            "overwritten": answer["overwritten"].as_u64().unwrap_or(there.len() as u64),
            "overwrites": if applied { Value::Null } else { hidden(some(&there)) },
            "programs_inside": hidden(some(&programs)),
            "first_level": hidden(top.iter().take(ENTRIES).map(|name| (*name).to_owned()).collect()),
            "next": match (applied, programs.is_empty()) {
                (true, _) => super::change::UNDO,
                (false, true) => super::NOTHING_YET,
                (false, false) => "Nothing is changed yet. Tell the user which programs are inside and ask whether he trusts where the zip is from. The same call with apply=true does it.",
            },
        }),
    })
}

fn put(zip: &Path, place: &Path) -> Result<(), Trouble> {
    let copy = || -> io::Result<()> {
        let mut placed = File::create_new(place)?;
        let copied = io::copy(&mut File::open(zip)?, &mut placed);
        if copied.is_err() {
            let _ = fs::remove_file(place);
        }
        copied.map(drop)
    };
    copy().map_err(|error| {
        Trouble::new(
            "APP_ERROR",
            format!(
                "The zip could not be copied into the instance, so nothing was unpacked: {}.",
                error.kind()
            ),
        )
    })
}

fn look_into(call: &Call, path: &Path, shown: &str) -> Result<Content, Trouble> {
    let refuse = |why: &str| {
        Trouble::new(
            "REFUSED",
            format!("{} is not unpacked: {why}", quoted(shown)),
        )
    };
    let broken = |_| refuse("it is damaged or no zip.");
    let is_file = fs::symlink_metadata(path).is_ok_and(|found| found.is_file());
    if !is_file {
        return Err(refuse("there is no such file, or it is a link."));
    }
    let file = File::open(path).map_err(|_| refuse("it cannot be read."))?;
    let mut zip = ZipArchive::new(io::BufReader::new(file)).map_err(broken)?;
    if zip.len() > MOST_FILES {
        return Err(refuse("it has more than 20,000 files."));
    }
    let mut content = Content {
        names: Vec::new(),
        bytes: 0,
    };
    let mut piece = vec![0; PIECE];
    for at in 0..zip.len() {
        let (name, is_link, is_locked) = {
            let entry = zip.by_index_raw(at).map_err(broken)?;
            let name = entry.name().map_err(broken)?.into_owned();
            (name, entry.is_symlink(), entry.encrypted())
        };
        if is_locked {
            return Err(refuse("it has a password. The user can unpack it himself."));
        }
        if is_link {
            return Err(refuse("there are links in it, which could lead anywhere."));
        }
        if !stays_inside(&name) {
            return Err(refuse("a name in it leads out of the folder."));
        }
        if name.ends_with('/') {
            continue;
        }
        let mut entry = zip.by_index(at).map_err(|error| match error {
            ZipError::UnsupportedArchive(_) => {
                refuse("it is packed in a way that cannot be checked here.")
            }
            error => broken(error),
        })?;
        loop {
            if call.begin.elapsed() >= ANSWER_LIMIT || (call.is_cancelled)() {
                return Err(refuse("looking through it took too long."));
            }
            let read = entry.read(&mut piece).map_err(|_| {
                refuse("it is damaged, or packed in a way that cannot be checked here.")
            })?;
            if read == 0 {
                break;
            }
            content.bytes += read as u64;
            if content.bytes > MOST_BYTES {
                return Err(refuse("unpacked it is larger than 2 GB."));
            }
        }
        content.names.push(name);
    }
    if content.names.is_empty() {
        return Err(refuse("it is empty."));
    }
    Ok(content)
}

fn stays_inside(name: &str) -> bool {
    let name = name.strip_suffix('/').unwrap_or(name);
    !name.contains(['\\', ':', '\0'])
        && name.split('/').all(|part| !["", ".", ".."].contains(&part))
}
