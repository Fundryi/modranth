use std::ffi::{CStr, OsStr, c_int, c_void};
use std::mem::MaybeUninit;
use std::os::unix::ffi::OsStrExt;
use std::path::PathBuf;
use std::ptr::null_mut;

use super::Game;

const STARTED_MEANWHILE: usize = 64;

pub struct Processes(Vec<c_int>);

impl Processes {
    pub fn read() -> Option<Self> {
        let count = usize::try_from(unsafe { libc::proc_listallpids(null_mut(), 0) }).ok()?;
        let mut pids: Vec<c_int> = vec![0; count + STARTED_MEANWHILE];
        let size = c_int::try_from(size_of_val(pids.as_slice())).ok()?;
        let count = unsafe { libc::proc_listallpids(pids.as_mut_ptr().cast::<c_void>(), size) };
        pids.truncate(usize::try_from(count).ok()?);
        Some(Self(pids))
    }

    pub fn java(&self) -> Vec<(Game, PathBuf)> {
        self.0
            .iter()
            .filter_map(|pid| {
                let about = about(*pid)?;
                if !text(&about.pbi_comm)
                    .to_ascii_lowercase()
                    .starts_with(b"java")
                {
                    return None;
                }
                let places: libc::proc_vnodepathinfo = ask(*pid, libc::PROC_PIDVNODEPATHINFO)?;
                let folder = text(places.pvi_cdir.vip_path.as_flattened());
                let game = Game {
                    pid: u32::try_from(*pid).ok()?,
                    started: about.pbi_start_tvsec,
                };
                Some((game, PathBuf::from(OsStr::from_bytes(folder))))
            })
            .collect()
    }

    pub fn runs(&mut self, game: Game) -> bool {
        c_int::try_from(game.pid)
            .ok()
            .and_then(about)
            .is_some_and(|about| about.pbi_start_tvsec == game.started)
    }

    pub fn ask_to_close(&self, games: &[Game]) -> bool {
        let sent = games
            .iter()
            .filter_map(|game| c_int::try_from(game.pid).ok())
            .filter(|pid| unsafe { libc::kill(*pid, libc::SIGTERM) } == 0)
            .count();
        sent > 0
    }
}

fn about(pid: c_int) -> Option<libc::proc_bsdinfo> {
    ask(pid, libc::PROC_PIDTBSDINFO)
}

fn ask<T>(pid: c_int, what: c_int) -> Option<T> {
    let mut answer = MaybeUninit::<T>::zeroed();
    let size = c_int::try_from(size_of::<T>()).ok()?;
    let read = unsafe { libc::proc_pidinfo(pid, what, 0, answer.as_mut_ptr().cast(), size) };
    (read == size).then(|| unsafe { answer.assume_init() })
}

fn text(letters: &[libc::c_char]) -> &[u8] {
    let letters = unsafe { &*(std::ptr::from_ref(letters) as *const [u8]) };
    CStr::from_bytes_until_nul(letters).map_or(letters, CStr::to_bytes)
}
