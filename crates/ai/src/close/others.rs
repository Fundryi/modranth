use std::path::PathBuf;

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

use super::Game;

pub struct Processes(System);

impl Processes {
    pub fn read() -> Option<Self> {
        let mut system = System::new().ok()?;
        let with_folder = ProcessRefreshKind::nothing().with_cwd(UpdateKind::Always);
        system.refresh_processes_specifics(ProcessesToUpdate::All, true, with_folder);
        Some(Self(system))
    }

    pub fn java(&self) -> Vec<(Game, PathBuf)> {
        self.0
            .processes()
            .iter()
            .filter(|(_, process)| {
                let name = process.name().to_string_lossy().to_lowercase();
                process.thread_kind().is_none() && name.starts_with("java")
            })
            .filter_map(|(pid, process)| {
                let game = Game {
                    pid: pid.as_u32(),
                    started: process.start_time(),
                };
                Some((game, process.cwd()?.to_owned()))
            })
            .collect()
    }

    pub fn runs(&mut self, game: Game) -> bool {
        let only = [Pid::from_u32(game.pid)];
        let wanted = ProcessesToUpdate::Some(&only);
        self.0
            .refresh_processes_specifics(wanted, true, ProcessRefreshKind::nothing());
        self.0
            .process(only[0])
            .is_some_and(|process| process.start_time() == game.started)
    }

    pub fn ask_to_close(&self, games: &[Game]) -> bool {
        ask(&self.0, games)
    }
}

#[cfg(unix)]
fn ask(system: &System, games: &[Game]) -> bool {
    let sent = games
        .iter()
        .filter_map(|game| {
            let process = system.process(Pid::from_u32(game.pid))?;
            process.kill_with(sysinfo::Signal::Term)
        })
        .filter(|is_sent| *is_sent)
        .count();
    sent > 0
}

#[cfg(windows)]
fn ask(_: &System, games: &[Game]) -> bool {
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
        pids: games.iter().map(|game| game.pid).collect(),
        sent: 0,
    };
    unsafe { EnumWindows(Some(close), &raw mut search as LPARAM) };
    search.sent > 0
}
