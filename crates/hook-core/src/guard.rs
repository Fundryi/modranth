use std::fs::{File, OpenOptions};
use std::io::{self, Read};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock, PoisonError};
use std::time::{Duration, Instant};

use crate::SkipReason;
use Stage::{Begun, Good, Loading, Paused, Ready};

pub const GUARD_FILE: &str = "guard";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const LINE_LENGTH: usize = 48;
const PAGE_IS_SILENT_FOR: Duration = Duration::from_secs(10);
const STAGES: [Stage; 5] = [Begun, Loading, Ready, Good, Paused];

static START: OnceLock<Start> = OnceLock::new();

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Stage {
    Begun,
    Loading,
    Ready,
    Good,
    Paused,
}

struct Start {
    process: u32,
    file: File,
    began: Instant,
    reached: Mutex<(Stage, u32)>,
    may_end_until: AtomicU64,
    has_ended: AtomicBool,
    good_line: String,
}

fn line(stage: Stage, bad_starts: u32) -> String {
    let text = format!("{stage:?} {bad_starts} {VERSION}");
    format!("{text:<width$}\n", width = LINE_LENGTH - 1)
}

fn read(file: impl Read) -> Option<(Stage, u32)> {
    let mut text = String::new();
    file.take(LINE_LENGTH as u64)
        .read_to_string(&mut text)
        .ok()?;
    let words: Vec<&str> = text.split_whitespace().collect();
    let [name, bad_starts, VERSION] = words[..] else {
        return None;
    };
    let stage = STAGES.iter().find(|stage| format!("{stage:?}") == name)?;
    Some((*stage, bad_starts.parse().ok()?))
}

fn open(folder: &Path) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.read(true).write(true).create(true).truncate(false);
    #[cfg(windows)]
    {
        const READ_OR_DELETE: u32 = 1 | 4;
        std::os::windows::fs::OpenOptionsExt::share_mode(&mut options, READ_OR_DELETE);
    }
    let file = options.open(folder.join(GUARD_FILE))?;
    #[cfg(unix)]
    file.try_lock()?;
    Ok(file)
}

fn write(file: &File, line: &str) -> io::Result<()> {
    #[cfg(windows)]
    return std::os::windows::fs::FileExt::seek_write(file, line.as_bytes(), 0).map(|_| ());
    #[cfg(unix)]
    std::os::unix::fs::FileExt::write_all_at(file, line.as_bytes(), 0)
}

pub fn begin(folder: Option<&Path>) -> Option<SkipReason> {
    if START.get().is_some() {
        return None;
    }
    let file = open(folder?).ok()?;
    let (last, before) = read(&file).unwrap_or((Good, 0));
    let bad_starts = if last == Good { 0 } else { before + 1 };
    if last == Paused || bad_starts > 2 || (bad_starts == 2 && last == Begun) {
        let _ = write(&file, &line(Paused, 0));
        return Some(SkipReason::Paused);
    }
    write(&file, &line(Begun, bad_starts)).ok()?;
    let _ = START.set(Start {
        process: std::process::id(),
        file,
        began: Instant::now(),
        reached: Mutex::new((Begun, bad_starts)),
        may_end_until: AtomicU64::new(u64::MAX),
        has_ended: AtomicBool::new(false),
        good_line: line(Good, 0),
    });
    None
}

fn reach(stage: Stage, may_follow: fn(Stage) -> bool) {
    let Some(start) = START.get() else {
        return;
    };
    let mut reached = start.reached.lock().unwrap_or_else(PoisonError::into_inner);
    if start.has_ended.load(Ordering::Acquire) || !may_follow(reached.0) {
        return;
    }
    let bad_starts = if stage == Loading { reached.1 } else { 0 };
    if *reached != (stage, bad_starts) && write(&start.file, &line(stage, bad_starts)).is_ok() {
        *reached = (stage, bad_starts);
    }
    let until = match stage {
        Loading => (start.began.elapsed() + PAGE_IS_SILENT_FOR).as_millis() as u64,
        _ => u64::MAX,
    };
    start.may_end_until.store(until, Ordering::Release);
}

pub fn heard(json: &str) {
    match json {
        r#"["modranth:new-page"]"# => reach(Loading, |last| last != Good),
        r#"["modranth:ready"]"# => reach(Ready, |_| true),
        r#"["modranth:good-start"]"# => reach(Good, |_| true),
        _ => {}
    }
}

pub fn page_can_come(can_come: bool) {
    if !can_come {
        reach(Good, |last| last == Begun);
    }
}

pub fn bad_starts() -> u32 {
    let reached = START.get().map(|start| start.reached.lock());
    reached.map_or(0, |reached| {
        reached.unwrap_or_else(PoisonError::into_inner).1
    })
}

pub extern "C" fn at_end() {
    if let Some(start) = START
        .get()
        .filter(|start| start.process == std::process::id())
    {
        start.has_ended.store(true, Ordering::Release);
        let until = start.may_end_until.load(Ordering::Acquire);
        if start.began.elapsed().as_millis() < until.into() {
            let _ = write(&start.file, &start.good_line);
        }
    }
}

pub fn is_paused(folder: &Path) -> bool {
    let last = File::open(folder.join(GUARD_FILE)).ok().and_then(read);
    last.is_some_and(|(stage, _)| stage == Paused)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_whole_line_of_this_version_counts() {
        for stage in STAGES {
            let line = line(stage, 2);
            assert_eq!(line.len(), LINE_LENGTH);
            assert_eq!(read(line.repeat(2).as_bytes()), Some((stage, 2)));
        }
        for text in [
            "",
            "Begun 1",
            "Begun 1 0",
            "Begun x V",
            "Begun -1 V",
            "Gone 1 V",
        ] {
            let text = text.replace('V', VERSION);
            assert_eq!(read(text.as_bytes()), None, "{text}");
        }
    }
}
