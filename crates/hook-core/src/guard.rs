use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::{Duration, Instant};

use crate::SkipReason;

pub const GUARD_FILE: &str = "guard";
const VERSION: &str = env!("CARGO_PKG_VERSION");
const LINE_LENGTH: usize = 48;
const PAGE_IS_SILENT_FOR: Duration = Duration::from_secs(10);

static START: OnceLock<Start> = OnceLock::new();

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Stage {
    Begun,
    Loading,
    Ready,
    Good,
    Paused,
    Searching,
}

const STAGES: [(Stage, &str); 6] = [
    (Stage::Begun, "begun"),
    (Stage::Loading, "loading"),
    (Stage::Ready, "ready"),
    (Stage::Good, "good"),
    (Stage::Paused, "paused"),
    (Stage::Searching, "searching"),
];

struct Start {
    file: File,
    began: Instant,
    reached: Mutex<(Stage, u32)>,
    may_end_until: AtomicU64,
    good_line: String,
}

impl Start {
    fn reached(&self) -> MutexGuard<'_, (Stage, u32)> {
        self.reached.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn reach(&self, stage: Stage) {
        let mut reached = self.reached();
        let bad_starts = if stage == Stage::Loading {
            reached.1
        } else {
            0
        };
        let _ = write(&self.file, &line(stage, bad_starts));
        *reached = (stage, bad_starts);
        let until = match stage {
            Stage::Loading => (self.began.elapsed() + PAGE_IS_SILENT_FOR).as_millis() as u64,
            Stage::Good => 0,
            _ => u64::MAX,
        };
        self.may_end_until.store(until, Ordering::Release);
    }
}

fn line(stage: Stage, bad_starts: u32) -> String {
    let name = STAGES.iter().find(|(one, _)| *one == stage).unwrap().1;
    let text = format!("{name} {bad_starts} {VERSION}");
    format!("{text:<width$}\n", width = LINE_LENGTH - 1)
}

fn read(text: &str) -> Option<(Stage, u32)> {
    let words: Vec<&str> = text.split_whitespace().collect();
    let [name, bad_starts, VERSION] = words[..] else {
        return None;
    };
    let (stage, _) = STAGES.iter().find(|(_, one)| *one == name)?;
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

fn write(mut file: &File, line: &str) -> io::Result<()> {
    file.seek(SeekFrom::Start(0))?;
    file.write_all(line.as_bytes())
}

pub fn begin(folder: Option<&Path>) -> Option<SkipReason> {
    if START.get().is_some() {
        return None;
    }
    let file = open(folder?).ok()?;
    let mut text = String::new();
    let _ = (&file).take(LINE_LENGTH as u64).read_to_string(&mut text);
    let (last, before) = read(&text).unwrap_or((Stage::Good, 0));
    let bad_starts = match last {
        Stage::Good => 0,
        _ => before.saturating_add(1),
    };
    if matches!(last, Stage::Paused | Stage::Searching)
        || bad_starts > 2
        || (bad_starts == 2 && last == Stage::Begun)
    {
        let _ = write(&file, &line(Stage::Paused, 0));
        return Some(match last {
            Stage::Searching => SkipReason::PausedAndStill,
            _ => SkipReason::Paused,
        });
    }
    write(&file, &line(Stage::Begun, bad_starts)).ok()?;
    let _ = START.set(Start {
        file,
        began: Instant::now(),
        reached: Mutex::new((Stage::Begun, bad_starts)),
        may_end_until: AtomicU64::new(u64::MAX),
        good_line: line(Stage::Good, 0),
    });
    None
}

pub fn bad_starts() -> u32 {
    START.get().map_or(0, |start| start.reached().1)
}

pub fn heard(json: &str) {
    let stage = match json {
        r#"["modranth:new-page"]"# => Stage::Loading,
        r#"["modranth:ready"]"# => Stage::Ready,
        r#"["modranth:good-start"]"# => Stage::Good,
        _ => return,
    };
    if let Some(start) = START.get() {
        start.reach(stage);
    }
}

pub fn no_page() {
    if let Some(start) = START.get()
        && start.reached().0 == Stage::Begun
    {
        start.reach(Stage::Good);
    }
}

pub fn at_end() {
    if let Some(start) = START.get()
        && start.began.elapsed().as_millis() < start.may_end_until.load(Ordering::Acquire).into()
    {
        let _ = write(&start.file, &start.good_line);
    }
}

pub fn is_paused(folder: &Path) -> bool {
    let text = fs::read_to_string(folder.join(GUARD_FILE)).unwrap_or_default();
    matches!(read(&text), Some((Stage::Paused | Stage::Searching, _)))
}

pub fn search<T>(folder: &Path, start: impl FnOnce() -> T) -> T {
    let mark = |stage| open(folder).and_then(|file| write(&file, &line(stage, 0)));
    let _ = mark(Stage::Searching);
    let started = start();
    let _ = mark(Stage::Paused);
    started
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_whole_line_of_this_version_counts() {
        for (stage, name) in STAGES {
            let line = line(stage, 2);
            assert_eq!(line.len(), LINE_LENGTH, "{name}");
            assert_eq!(read(&line), Some((stage, 2)), "{name}");
        }
        for text in [
            String::new(),
            "\0".repeat(LINE_LENGTH),
            "begun 1".to_owned(),
            "begun 1 0.0.1".to_owned(),
            format!("begun x {VERSION}"),
            format!("begun -1 {VERSION}"),
            format!("gone 1 {VERSION}"),
            format!("begun 1 {VERSION} more"),
        ] {
            assert_eq!(read(&text), None, "{text:?}");
        }
    }
}
