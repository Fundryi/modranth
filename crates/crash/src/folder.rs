use std::cmp::Reverse;
use std::fs::{self, File};
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::run::EXIT;
use crate::{Diagnosis, Evidence, Instance, Kind, LogFile, Mod, Proof, explain, mod_files};

const START: usize = 1024 * 1024;
const END: usize = 3 * START;
const PIECE: usize = 64 * 1024;
const MOST: u64 = 1024 * 1024 * 1024;
const LAUNCHER: &str = "launcher_log.txt";
const LATEST: &str = "latest.log";
const BEGAN: &str = "# Minecraft launcher log started at ";

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
struct Question {
    #[serde(rename = "instance")]
    folder: PathBuf,
    about: Instance,
    mods: Vec<Mod>,
    since: u64,
    log: Option<String>,
}

#[derive(Debug, Serialize)]
struct Answer {
    at: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    began: Option<String>,
    ended: bool,
    report: bool,
    #[serde(flatten)]
    found: Diagnosis,
}

struct Whole {
    file: LogFile,
    omitted: Option<(usize, usize)>,
}

pub fn why_it_crashed(question: Value) -> Option<Value> {
    let question = serde_json::from_value(question).ok()?;
    serde_json::to_value(look(question)?).ok()
}

fn look(question: Question) -> Option<Answer> {
    let folder = question.folder;
    let (at, files) = match &question.log {
        Some(name) => {
            let (kind, path) = chosen(&folder, name)?;
            (changed(&path)?, vec![read(kind, &path)?])
        }
        None => {
            let launcher = folder.join("logs").join(LAUNCHER);
            let at = changed(&launcher).unwrap_or_default();
            if at <= question.since {
                return Some(Answer {
                    at,
                    began: None,
                    ended: true,
                    report: false,
                    found: Diagnosis::default(),
                });
            }
            (at, last_run(&folder, &launcher))
        }
    };
    let ended = files
        .iter()
        .all(|one| one.file.kind != Kind::Launcher || one.file.text.contains(EXIT));
    let began = files.iter().find_map(|one| {
        let first = one.file.text.lines().next()?;
        Some(first.strip_prefix(BEGAN)?.trim().to_owned())
    });
    let (files, omitted): (Vec<LogFile>, Vec<_>) =
        files.into_iter().map(|one| (one.file, one.omitted)).unzip();
    let is_old = question
        .log
        .as_ref()
        .is_some_and(|name| name.ends_with(".gz"));
    let mut evidence = Evidence {
        files,
        mods: question.mods,
        ..Evidence::default()
    };
    if is_old {
        evidence.mods.iter_mut().for_each(|one| one.enabled = true);
    } else {
        evidence.instance = question.about;
        evidence.mod_files = mod_files::read(&folder);
    }
    let mut found = explain(&evidence);
    let of_this_run = found.files_of_run(&evidence);
    for proof in found.causes.iter_mut().flat_map(|cause| &mut cause.proof) {
        in_the_game_log(proof, &of_this_run);
        let at = evidence
            .files
            .iter()
            .position(|file| file.name == proof.file);
        if let Some((start, lines)) = at.and_then(|at| omitted[at])
            && proof.line > start
        {
            proof.line += lines;
        }
    }
    let is_report = |file: &&LogFile| matches!(file.kind, Kind::Crash | Kind::Java);
    let report = (question.log.is_some() && found.crashed) || of_this_run.iter().any(is_report);
    Some(Answer {
        at,
        began,
        ended,
        report,
        found,
    })
}

fn last_run(folder: &Path, launcher: &Path) -> Vec<Whole> {
    let is_report = |name: &str| name.ends_with(".txt");
    let of_java = |name: &str| name.starts_with("hs_err_pid") && name.ends_with(".log");
    [
        (Kind::Launcher, Some(launcher.to_owned())),
        (Kind::Game, Some(folder.join("logs").join(LATEST))),
        (
            Kind::Crash,
            newest(&folder.join("crash-reports"), is_report),
        ),
        (Kind::Java, newest(folder, of_java)),
    ]
    .into_iter()
    .filter_map(|(kind, path)| read(kind, &path?))
    .collect()
}

fn chosen(folder: &Path, name: &str) -> Option<(Kind, PathBuf)> {
    if name.starts_with('.') || name.contains(['/', '\\', ':']) {
        return None;
    }
    if name.ends_with(".txt") {
        return Some((Kind::Crash, folder.join("crash-reports").join(name)));
    }
    let is_log = name.ends_with(".log") || name.ends_with(".log.gz");
    is_log.then(|| (Kind::Game, folder.join("logs").join(name)))
}

fn newest(folder: &Path, fits: impl Fn(&str) -> bool) -> Option<PathBuf> {
    fs::read_dir(folder)
        .ok()?
        .flatten()
        .filter(|file| file.file_name().to_str().is_some_and(&fits))
        .map(|file| file.path())
        .max_by_key(|path| (changed(path), Reverse(path.clone())))
}

fn changed(path: &Path) -> Option<u64> {
    let about = fs::metadata(path).ok().filter(fs::Metadata::is_file)?;
    let since = about.modified().unwrap_or(SystemTime::UNIX_EPOCH);
    let since = since.duration_since(UNIX_EPOCH).unwrap_or_default();
    u64::try_from(since.as_millis()).ok()
}

fn read(kind: Kind, path: &Path) -> Option<Whole> {
    let name = path.file_name()?.to_str()?.to_owned();
    let file = File::open(path).ok()?;
    let (text, omitted) = if name.ends_with(".gz") {
        ends_of(GzDecoder::new(file).take(MOST))
    } else {
        ends_of(file)
    }?;
    Some(Whole {
        file: LogFile { kind, name, text },
        omitted,
    })
}

fn ends_of(mut from: impl Read) -> Option<(String, Option<(usize, usize)>)> {
    let lines = |bytes: &[u8]| bytes.iter().filter(|byte| **byte == b'\n').count();
    let mut text = Vec::new();
    let mut omitted = 0;
    let mut piece = vec![0; PIECE];
    loop {
        let read = match from.read(&mut piece) {
            Ok(0) => break,
            Ok(read) => read,
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            Err(_) if text.is_empty() => return None,
            Err(_) => break,
        };
        text.extend_from_slice(&piece[..read]);
        if text.len() > START + 2 * END {
            let rest = START..text.len() - END;
            omitted += lines(&text[rest.clone()]);
            text.drain(rest);
        }
    }
    let start = (omitted > 0).then(|| lines(&text[..START]) + 1);
    let text = String::from_utf8(text)
        .unwrap_or_else(|error| String::from_utf8_lossy(error.as_bytes()).into_owned());
    Some((text, start.map(|start| (start, omitted))))
}

fn message(line: &str) -> &str {
    let line = line.trim();
    let said = line
        .starts_with('[')
        .then(|| line.split_once("]: "))
        .flatten();
    said.map_or(line, |(_, said)| said)
}

fn in_the_game_log(proof: &mut Proof, files: &[&LogFile]) {
    if proof.file != LAUNCHER {
        return;
    }
    let wanted = message(proof.text.trim_end_matches("..."));
    let games = files.iter().filter(|file| file.kind == Kind::Game);
    let found = games.filter(|_| !wanted.is_empty()).find_map(|game| {
        let mut lines = game.text.lines().zip(1..);
        let (line, number) = lines.find(|(line, _)| message(line).starts_with(wanted))?;
        Some((&game.name, number, line))
    });
    if let Some((name, number, line)) = found {
        *proof = Proof {
            file: name.clone(),
            line: number,
            text: crate::patterns::proof_line(line),
        };
    }
}
