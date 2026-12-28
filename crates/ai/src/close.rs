#[cfg_attr(target_os = "macos", path = "close/macos.rs")]
#[cfg_attr(not(target_os = "macos"), path = "close/others.rs")]
mod processes;

use std::fs;
use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

use processes::Processes;

const PAUSE: Duration = Duration::from_millis(250);
const STARTS_BEFORE_THE_APP_SAYS_SO: u64 = 2;
const STARTS_LATER_WITH_A_WRAPPER: u64 = 30;

#[derive(Debug, PartialEq)]
pub enum Closed {
    Yes,
    StillOpen,
    NotFound,
}

#[derive(Clone, Copy)]
struct Game {
    pid: u32,
    started: u64,
}

pub fn gently(
    folder: &Path,
    started: u64,
    limit: Duration,
    is_cancelled: &dyn Fn() -> bool,
) -> Closed {
    let begin = Instant::now();
    let Some(mut processes) = Processes::read() else {
        return Closed::NotFound;
    };
    let games = games(&processes, folder, started);
    if games.is_empty() || !processes.ask_to_close(&games) {
        return Closed::NotFound;
    }
    while begin.elapsed() < limit && !is_cancelled() {
        sleep(PAUSE);
        if !games.iter().any(|game| processes.runs(*game)) {
            return Closed::Yes;
        }
    }
    Closed::StillOpen
}

fn games(processes: &Processes, folder: &Path, started: u64) -> Vec<Game> {
    let Ok(folder) = fs::canonicalize(folder) else {
        return Vec::new();
    };
    let times = started.saturating_sub(STARTS_BEFORE_THE_APP_SAYS_SO)
        ..=started.saturating_add(STARTS_LATER_WITH_A_WRAPPER);
    processes
        .java()
        .into_iter()
        .filter(|(game, works_in)| {
            times.contains(&game.started)
                && fs::canonicalize(works_in).is_ok_and(|works_in| works_in == folder)
        })
        .map(|(game, _)| game)
        .collect()
}
