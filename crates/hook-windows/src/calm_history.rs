use std::collections::BTreeMap;
use std::ffi::{OsString, c_void};
use std::fs::{self, File, OpenOptions};
use std::mem::{offset_of, size_of, transmute, zeroed};
use std::os::windows::ffi::OsStringExt;
use std::os::windows::fs::{OpenOptionsExt, symlink_file};
use std::os::windows::io::AsRawHandle;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{GetLastError, HANDLE, SetLastError};
use windows_sys::Win32::Storage::FileSystem::{
    BY_HANDLE_FILE_INFORMATION, FILE_ACTION_ADDED, FILE_ACTION_REMOVED, FILE_FLAG_BACKUP_SEMANTICS,
    FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO, FILE_NOTIFY_INFORMATION, FileIdInfo,
    GetFileInformationByHandle, GetFileInformationByHandleEx,
};
use windows_sys::Win32::System::IO::OVERLAPPED;

use crate::messages::run_script;
use crate::{iat, log};

const ON: &str = r#"["modranth:calm-history:on"]"#;
const OFF: [&str; 2] = [
    r#"["modranth:calm-history:off"]"#,
    r#"["modranth:new-page"]"#,
];
const HISTORY_FILE: &str = "command_history.txt";
const LINKING_TAKES_AT_MOST: Duration = Duration::from_secs(2);

type FileId = (u64, [u8; 16]);
type DeleteFn = unsafe extern "system" fn(*const u16) -> i32;
type LinkFn = unsafe extern "system" fn(*const u16, *const u16, *const c_void) -> i32;
type CompletionFn = unsafe extern "system" fn(u32, u32, *mut OVERLAPPED);
type ReadChangesFn = unsafe extern "system" fn(
    HANDLE,
    *mut c_void,
    u32,
    i32,
    u32,
    *mut u32,
    *mut OVERLAPPED,
    Option<CompletionFn>,
) -> i32;

struct Read {
    folder: Option<FileId>,
    buffer: usize,
    length: u32,
    finished: CompletionFn,
}

struct Link {
    path: PathBuf,
    since: Instant,
    is_made: bool,
}

static DELETE_FILE: AtomicUsize = AtomicUsize::new(0);
static CREATE_LINK: AtomicUsize = AtomicUsize::new(0);
static READ_CHANGES: AtomicUsize = AtomicUsize::new(0);
static FINISHED: AtomicUsize = AtomicUsize::new(0);
static IS_ON: AtomicBool = AtomicBool::new(false);
static READS: Mutex<BTreeMap<usize, Read>> = Mutex::new(BTreeMap::new());
static LINKS: Mutex<BTreeMap<FileId, Link>> = Mutex::new(BTreeMap::new());

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub unsafe fn heard(webview: *mut c_void, json: &str) -> bool {
    if OFF.contains(&json) {
        IS_ON.store(false, Ordering::Release);
        return true;
    }
    if json != ON {
        return false;
    }
    let answer = if app_can_link() {
        "links"
    } else if is_redirected() {
        "on"
    } else {
        "missing"
    };
    IS_ON.store(answer == "on", Ordering::Release);
    let event = format!(
        "window.dispatchEvent(new CustomEvent('modranth:calm-history',{{detail:'{answer}'}}))"
    );
    unsafe { run_script(webview, &event) };
    true
}

fn is_redirected() -> bool {
    let imports: [(&[u8], usize, &AtomicUsize); 3] = [
        (
            b"DeleteFileW",
            delete_file as *const () as usize,
            &DELETE_FILE,
        ),
        (
            b"CreateHardLinkW",
            create_link as *const () as usize,
            &CREATE_LINK,
        ),
        (
            b"ReadDirectoryChangesW",
            read_changes as *const () as usize,
            &READ_CHANGES,
        ),
    ];
    imports.into_iter().all(|(name, own, original)| {
        if original.load(Ordering::Acquire) != 0 {
            return true;
        }
        let patch = unsafe { iat::hook_exe_import(name, own, original) };
        let result = patch.as_ref().map_or_else(|reason| *reason, |_| "ok");
        log::step(&format!("calm_history {} {result}", name.escape_ascii()));
        patch.is_ok()
    })
}

fn app_can_link() -> bool {
    let Some(link) = log::folder().map(|folder| folder.join(hook_core::LINK_TEST_FILE)) else {
        return false;
    };
    let _ = fs::remove_file(&link);
    let is_made = symlink_file(HISTORY_FILE, &link).is_ok();
    let _ = fs::remove_file(&link);
    is_made
}

unsafe extern "system" fn delete_file(path: *const u16) -> i32 {
    unsafe {
        let history = history_at(path);
        if let Some((folder, path)) = &history {
            remember(*folder, path.clone(), false);
        }
        let is_deleted = transmute::<usize, DeleteFn>(DELETE_FILE.load(Ordering::Acquire))(path);
        if is_deleted == 0
            && let Some((folder, _)) = history
        {
            forget(&folder);
        }
        is_deleted
    }
}

unsafe extern "system" fn create_link(
    path: *const u16,
    existing: *const u16,
    security: *const c_void,
) -> i32 {
    unsafe {
        let original: LinkFn = transmute(CREATE_LINK.load(Ordering::Acquire));
        let history = history_at(path);
        let is_made = original(path, existing, security);
        if let Some((folder, path)) = history {
            if is_made == 0 {
                forget(&folder);
            } else {
                remember(folder, path, true);
            }
        }
        is_made
    }
}

fn remember(folder: FileId, path: PathBuf, is_made: bool) {
    let mut links = lock(&LINKS);
    links.retain(|_, link| link.since.elapsed() < LINKING_TAKES_AT_MOST);
    let since = Instant::now();
    links.insert(
        folder,
        Link {
            path,
            since,
            is_made,
        },
    );
}

unsafe fn forget(folder: &FileId) {
    unsafe {
        let error = GetLastError();
        lock(&LINKS).remove(folder);
        SetLastError(error);
    }
}

unsafe fn history_at(path: *const u16) -> Option<(FileId, PathBuf)> {
    if path.is_null() || !IS_ON.load(Ordering::Acquire) {
        return None;
    }
    let units = unsafe {
        let length = (0..).take_while(|&i| *path.add(i) != 0).count();
        std::slice::from_raw_parts(path, length)
    };
    let (folder, name) = units.split_at_checked(units.len().checked_sub(HISTORY_FILE.len())?)?;
    let is_whole = folder.ends_with(&[u16::from(b'\\')]) || folder.ends_with(&[u16::from(b'/')]);
    if !is_whole || !name.iter().copied().eq(HISTORY_FILE.encode_utf16()) {
        return None;
    }
    let path = PathBuf::from(OsString::from_wide(units));
    let folder = open(path.parent()?, FILE_FLAG_BACKUP_SEMANTICS)?;
    Some((file_id(folder.as_raw_handle())?, path))
}

#[allow(clippy::too_many_arguments)]
unsafe extern "system" fn read_changes(
    folder: HANDLE,
    buffer: *mut c_void,
    length: u32,
    with_subfolders: i32,
    filter: u32,
    returned: *mut u32,
    overlapped: *mut OVERLAPPED,
    mut finished: Option<CompletionFn>,
) -> i32 {
    unsafe {
        let original: ReadChangesFn = transmute(READ_CHANGES.load(Ordering::Acquire));
        if let Some(own) = finished.filter(|_| {
            IS_ON.load(Ordering::Acquire)
                && with_subfolders == 0
                && !buffer.is_null()
                && !overlapped.is_null()
        }) {
            FINISHED.store(own as usize, Ordering::Release);
            let read = Read {
                folder: file_id(folder),
                buffer: buffer as usize,
                length,
                finished: own,
            };
            lock(&READS).insert(overlapped as usize, read);
            finished = Some(changes_arrived);
        }
        let is_started = original(
            folder,
            buffer,
            length,
            with_subfolders,
            filter,
            returned,
            overlapped,
            finished,
        );
        if is_started == 0 {
            lock(&READS).remove(&(overlapped as usize));
        }
        is_started
    }
}

unsafe extern "system" fn changes_arrived(error: u32, bytes: u32, overlapped: *mut OVERLAPPED) {
    let read = lock(&READS).remove(&(overlapped as usize));
    unsafe {
        let Some(read) = read else {
            let finished: CompletionFn = transmute(FINISHED.load(Ordering::Acquire));
            return finished(error, bytes, overlapped);
        };
        if error == 0 && bytes <= read.length && IS_ON.load(Ordering::Acquire) {
            let packet = std::slice::from_raw_parts_mut(read.buffer as *mut u8, bytes as usize);
            hide_links_of_app(packet, || {
                read.folder.is_some_and(|folder| is_by_app(&folder))
            });
        }
        (read.finished)(error, bytes, overlapped);
    }
}

fn hide_links_of_app(packet: &mut [u8], is_by_app: impl FnOnce() -> bool) {
    const NAME: usize = offset_of!(FILE_NOTIFY_INFORMATION, FileName);
    let history: Vec<u8> = HISTORY_FILE
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    let mut names = Vec::new();
    let mut entry = 0usize;
    while let Some((head, rest)) = packet
        .get(entry..)
        .and_then(|rest| rest.split_at_checked(NAME))
    {
        let [next, action, length] = [0, 4, 8]
            .map(|at| u32::from_le_bytes([head[at], head[at + 1], head[at + 2], head[at + 3]]));
        if [FILE_ACTION_ADDED, FILE_ACTION_REMOVED].contains(&action)
            && rest.get(..length as usize) == Some(&history[..])
        {
            names.push(entry + NAME);
        }
        if next == 0 {
            break;
        }
        entry = entry.saturating_add(next as usize);
    }
    if !names.is_empty() && is_by_app() {
        for name in names {
            packet[name] = b'_';
        }
    }
}

fn is_by_app(folder: &FileId) -> bool {
    lock(&LINKS).get(folder).is_some_and(|link| {
        link.since.elapsed() < LINKING_TAKES_AT_MOST && (!link.is_made || names_of(&link.path) > 1)
    })
}

fn names_of(path: &Path) -> u32 {
    let Some(file) = open(path, FILE_FLAG_OPEN_REPARSE_POINT) else {
        return 0;
    };
    unsafe {
        let mut facts: BY_HANDLE_FILE_INFORMATION = zeroed();
        GetFileInformationByHandle(file.as_raw_handle(), &mut facts);
        facts.nNumberOfLinks
    }
}

fn open(path: &Path, flags: u32) -> Option<File> {
    OpenOptions::new()
        .access_mode(0)
        .custom_flags(flags)
        .open(path)
        .ok()
}

fn file_id(file: HANDLE) -> Option<FileId> {
    unsafe {
        let mut id: FILE_ID_INFO = zeroed();
        let size = size_of::<FILE_ID_INFO>() as u32;
        (GetFileInformationByHandleEx(file, FileIdInfo, (&raw mut id).cast(), size) != 0)
            .then_some((id.VolumeSerialNumber, id.FileId.Identifier))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Dice(u64);

    impl Dice {
        fn roll(&mut self, sides: usize) -> usize {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 % sides as u64) as usize
        }

        fn packet(&mut self) -> Vec<u8> {
            const NAMES: [&str; 9] = [
                "Command_history.txt",
                "command_history.txt2",
                "command_h\u{131}story.txt",
                "command_history.tx",
                "options.txt",
                "mods",
                "New mod 1.2.jar",
                "Welt \u{1f30d}",
                "",
            ];
            let count = 1 + self.roll(6);
            let mut out = Vec::new();
            for i in 1..=count {
                let other = NAMES[self.roll(NAMES.len())];
                let name = if self.roll(2) == 0 {
                    HISTORY_FILE
                } else {
                    other
                };
                let name: Vec<u8> = name.encode_utf16().flat_map(u16::to_le_bytes).collect();
                let size = (12 + name.len()).next_multiple_of(4);
                let end = out.len() + size;
                let next = if i == count { 0 } else { size };
                for number in [next, 1 + self.roll(5), name.len()] {
                    out.extend((number as u32).to_le_bytes());
                }
                out.extend(name);
                out.resize(end, 0);
            }
            out
        }
    }

    fn records(packet: &[u8]) -> Vec<(usize, u32, String)> {
        let number = |at: usize| u32::from_le_bytes(packet[at..at + 4].try_into().unwrap());
        let (mut out, mut at) = (Vec::new(), 0);
        loop {
            let name = &packet[at + 12..at + 12 + number(at + 8) as usize];
            let (units, _) = name.as_chunks::<2>();
            let units: Vec<u16> = units.iter().map(|unit| u16::from_le_bytes(*unit)).collect();
            out.push((at + 12, number(at + 4), String::from_utf16_lossy(&units)));
            match number(at) {
                0 => return out,
                next => at += next as usize,
            }
        }
    }

    #[test]
    fn only_the_first_letter_of_a_link_made_by_the_app_changes() {
        let mut dice = Dice(0x9e37_79b9_7f4a_7c15);
        for _ in 0..100_000 {
            let before = dice.packet();
            let mut expected = before.clone();
            for (at, action, name) in records(&before) {
                if name == HISTORY_FILE && [1, 2].contains(&action) {
                    expected[at] = b'_';
                }
            }
            let mut after = before.clone();
            hide_links_of_app(&mut after, || true);
            assert_eq!(after, expected);
            hide_links_of_app(&mut after, || panic!("nothing of the app is left"));
            let mut after = before.clone();
            hide_links_of_app(&mut after, || false);
            assert_eq!(after, before);
        }
    }

    #[test]
    fn a_damaged_packet_never_loses_another_name() {
        let mut dice = Dice(0xd1b5_4a32_d192_ed03);
        let history: Vec<u8> = HISTORY_FILE
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect();
        for _ in 0..100_000 {
            let mut before = dice.packet();
            for _ in 0..dice.roll(4) {
                let at = dice.roll(before.len());
                before[at] = dice.roll(256) as u8;
            }
            before.truncate(before.len() - dice.roll(before.len()));
            let mut after = before.clone();
            hide_links_of_app(&mut after, || true);
            for (at, (old, new)) in before.iter().zip(&after).enumerate() {
                assert!(old == new || before[at..].starts_with(&history));
            }
        }
    }
}
