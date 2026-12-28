use std::fs;
use std::path::Path;
use std::thread::sleep;
use std::time::{Duration, Instant};

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

const PAUSE: Duration = Duration::from_millis(250);
const STARTS_BEFORE_THE_APP_SAYS_SO: u64 = 2;
const STARTS_LATER_WITH_A_WRAPPER: u64 = 30;

#[derive(Debug, PartialEq)]
pub enum Closed {
    Yes,
    StillOpen,
    NotFound,
}

pub fn gently(
    folder: &Path,
    started: u64,
    limit: Duration,
    is_cancelled: &dyn Fn() -> bool,
) -> Closed {
    let begin = Instant::now();
    let Ok(mut system) = System::new() else {
        return Closed::NotFound;
    };
    let games = games(&mut system, folder, started);
    if games.is_empty() || !ask_to_close(&system, &games) {
        return Closed::NotFound;
    }
    while begin.elapsed() < limit && !is_cancelled() {
        sleep(PAUSE);
        if !games.iter().any(|game| runs(&mut system, *game)) {
            return Closed::Yes;
        }
    }
    Closed::StillOpen
}

type Game = (Pid, u64);

fn games(system: &mut System, folder: &Path, started: u64) -> Vec<Game> {
    let Ok(folder) = fs::canonicalize(folder) else {
        return Vec::new();
    };
    let with_folder = ProcessRefreshKind::nothing().with_cwd(UpdateKind::Always);
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, with_folder);
    let times = started.saturating_sub(STARTS_BEFORE_THE_APP_SAYS_SO)
        ..=started.saturating_add(STARTS_LATER_WITH_A_WRAPPER);
    system
        .processes()
        .iter()
        .filter(|(_, process)| {
            let name = process.name().to_string_lossy().to_lowercase();
            process.thread_kind().is_none()
                && name.starts_with("java")
                && times.contains(&process.start_time())
                && process
                    .cwd()
                    .and_then(|cwd| fs::canonicalize(cwd).ok())
                    .is_some_and(|cwd| cwd == folder)
        })
        .map(|(pid, process)| (*pid, process.start_time()))
        .collect()
}

fn runs(system: &mut System, (pid, started): Game) -> bool {
    let only = [pid];
    let only = ProcessesToUpdate::Some(&only);
    system.refresh_processes_specifics(only, true, ProcessRefreshKind::nothing());
    system
        .process(pid)
        .is_some_and(|process| process.start_time() == started)
}

#[cfg(unix)]
fn ask_to_close(system: &System, games: &[Game]) -> bool {
    let sent = games
        .iter()
        .filter_map(|(pid, _)| system.process(*pid)?.kill_with(sysinfo::Signal::Term))
        .filter(|is_sent| *is_sent)
        .count();
    sent > 0
}

#[cfg(windows)]
fn ask_to_close(_: &System, games: &[Game]) -> bool {
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GW_OWNER, GetWindow, GetWindowThreadProcessId, IsWindowVisible, PostMessageW,
        WM_CLOSE,
    };
    use windows_sys::core::BOOL;

    struct Search {
        pids: Vec<u32>,
        sent: usize,
    }

    unsafe extern "system" fn close(window: HWND, search: LPARAM) -> BOOL {
        let search = unsafe { &mut *(search as *mut Search) };
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(window, &mut pid) };
        let is_main =
            unsafe { IsWindowVisible(window) != 0 && GetWindow(window, GW_OWNER).is_null() };
        if is_main
            && search.pids.contains(&pid)
            && unsafe { PostMessageW(window, WM_CLOSE, 0, 0) } != 0
        {
            search.sent += 1;
        }
        1
    }

    let mut search = Search {
        pids: games.iter().map(|(pid, _)| pid.as_u32()).collect(),
        sent: 0,
    };
    unsafe { EnumWindows(Some(close), &raw mut search as LPARAM) };
    search.sent > 0
}
