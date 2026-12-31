use std::collections::BTreeMap;
use std::ffi::c_void;
use std::fs;
use std::mem::{offset_of, size_of, transmute, zeroed};
use std::os::windows::fs::symlink_file;
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{
    BY_HANDLE_FILE_INFORMATION, CreateFileW, FILE_ATTRIBUTE_DIRECTORY,
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO,
    FILE_NOTIFY_INFORMATION, FILE_READ_ATTRIBUTES, FILE_SHARE_DELETE, FILE_SHARE_READ,
    FILE_SHARE_WRITE, FileIdInfo, GetFileInformationByHandle, GetFileInformationByHandleEx,
    GetFinalPathNameByHandleW, OPEN_EXISTING,
};
use windows_sys::Win32::System::IO::OVERLAPPED;

use crate::messages::{run_script, wide};
use crate::{iat, log};

const WORDS: [(&str, bool); 2] = [
    (r#"["modranth:calm-history:on"]"#, true),
    (r#"["modranth:calm-history:off"]"#, false),
];
const HISTORY_FILE: &str = "command_history.txt";
const SHARED_FOLDER: &str = "synced-options";
const LINK_ATTEMPTS: usize = 3;
const LINK_PAUSE: Duration = Duration::from_millis(10);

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

#[derive(Clone, Copy)]
struct Read {
    folder: usize,
    buffer: usize,
    length: u32,
    filter: u32,
    finished: CompletionFn,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Content {
    volume: u64,
    file: [u8; 16],
    size: (u32, u32),
    written: (u32, u32),
}

impl Content {
    fn is_same_file(&self, other: &Self) -> bool {
        (self.volume, self.file) == (other.volume, other.file)
    }
}

static READ_CHANGES: AtomicUsize = AtomicUsize::new(0);
static FINISHED: AtomicUsize = AtomicUsize::new(0);
static IS_ON: AtomicBool = AtomicBool::new(false);
static READS: Mutex<BTreeMap<usize, Read>> = Mutex::new(BTreeMap::new());
static TOLD: Mutex<BTreeMap<PathBuf, Content>> = Mutex::new(BTreeMap::new());

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub unsafe fn heard(webview: *mut c_void, json: &str) -> bool {
    let Some((_, on)) = WORDS.iter().find(|(word, _)| *word == json) else {
        return false;
    };
    let answer = turn(*on);
    unsafe {
        run_script(
            webview,
            &format!(
                "window.dispatchEvent(new CustomEvent('modranth:calm-history',{{detail:'{answer}'}}))"
            ),
        );
    }
    true
}

fn turn(on: bool) -> &'static str {
    if !on {
        IS_ON.store(false, Ordering::Release);
        return "off";
    }
    if app_can_link() {
        return "links";
    }
    if READ_CHANGES.load(Ordering::Acquire) == 0 {
        let patch = unsafe {
            iat::hook_exe_import(
                b"ReadDirectoryChangesW",
                read_changes as *const () as usize,
                &READ_CHANGES,
            )
        };
        log::step(&match &patch {
            Ok(patch) => format!("calm_history ready slots={}", patch.slots),
            Err(reason) => format!("calm_history failed reason={reason}"),
        });
        if patch.is_err() {
            return "missing";
        }
    }
    lock(&TOLD).clear();
    IS_ON.store(true, Ordering::Release);
    "on"
}

fn app_can_link() -> bool {
    let Some(folder) = log::folder() else {
        return false;
    };
    let link = folder.join(format!("link-test-{}", std::process::id()));
    let is_made = symlink_file(HISTORY_FILE, &link).is_ok();
    if is_made {
        let _ = fs::remove_file(&link);
    }
    is_made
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
    finished: Option<CompletionFn>,
) -> i32 {
    unsafe {
        let original: ReadChangesFn = transmute(READ_CHANGES.load(Ordering::Acquire));
        let pass_on = |finished| {
            original(
                folder,
                buffer,
                length,
                with_subfolders,
                filter,
                returned,
                overlapped,
                finished,
            )
        };
        let Some(own) = finished.filter(|_| {
            IS_ON.load(Ordering::Acquire)
                && with_subfolders == 0
                && !buffer.is_null()
                && !overlapped.is_null()
        }) else {
            return pass_on(finished);
        };
        let read = Read {
            folder: folder as usize,
            buffer: buffer as usize,
            length,
            filter,
            finished: own,
        };
        FINISHED.store(own as usize, Ordering::Release);
        lock(&READS).insert(overlapped as usize, read);
        let is_started = pass_on(Some(changes_arrived));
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
        if error == 0
            && bytes != 0
            && bytes <= read.length
            && IS_ON.load(Ordering::Acquire)
            && is_known_to_app(&read, bytes)
            && keep_reading(read, bytes, overlapped)
        {
            return;
        }
        (read.finished)(error, bytes, overlapped);
    }
}

unsafe fn is_known_to_app(read: &Read, bytes: u32) -> bool {
    let packet = unsafe { std::slice::from_raw_parts(read.buffer as *const u8, bytes as usize) };
    names_only_history(packet)
        && folder_path(read.folder as HANDLE).is_some_and(|folder| is_relinked_only(&folder))
}

fn names_only_history(packet: &[u8]) -> bool {
    const NAME: usize = offset_of!(FILE_NOTIFY_INFORMATION, FileName);
    let number = |at: usize| {
        let bytes = packet.get(at..at.checked_add(4)?)?;
        Some(u32::from_le_bytes(bytes.try_into().ok()?) as usize)
    };
    let mut entry = 0usize;
    loop {
        let Some((next, length)) =
            number(entry + offset_of!(FILE_NOTIFY_INFORMATION, NextEntryOffset)).zip(number(
                entry + offset_of!(FILE_NOTIFY_INFORMATION, FileNameLength),
            ))
        else {
            return false;
        };
        let start = entry + NAME;
        let Some(name) = packet.get(start..start.saturating_add(length)) else {
            return false;
        };
        let is_history = name.len() == HISTORY_FILE.len() * 2
            && name
                .as_chunks::<2>()
                .0
                .iter()
                .zip(HISTORY_FILE.bytes())
                .all(|(unit, expected)| unit[1] == 0 && unit[0].eq_ignore_ascii_case(&expected));
        if !is_history {
            return false;
        }
        if next == 0 {
            return true;
        }
        entry += next;
    }
}

fn is_relinked_only(folder: &Path) -> bool {
    let Some(shared) = folder
        .parent()
        .and_then(Path::parent)
        .map(|app| app.join(SHARED_FOLDER).join(HISTORY_FILE))
    else {
        return false;
    };
    let linked = || {
        let here = content(&folder.join(HISTORY_FILE))?;
        content(&shared)
            .is_some_and(|shared| here.is_same_file(&shared))
            .then_some(here)
    };
    let told = lock(&TOLD).get(folder).copied();
    let mut now = linked();
    if told.is_some() {
        for _ in 0..LINK_ATTEMPTS {
            if now.is_some() {
                break;
            }
            thread::sleep(LINK_PAUSE);
            now = linked();
        }
    }
    if now.is_some() && now == told {
        return true;
    }
    let mut known = lock(&TOLD);
    match now {
        Some(now) => known.insert(folder.to_owned(), now),
        None => known.remove(folder),
    };
    false
}

unsafe fn keep_reading(read: Read, bytes: u32, overlapped: *mut OVERLAPPED) -> bool {
    unsafe {
        let original: ReadChangesFn = transmute(READ_CHANGES.load(Ordering::Acquire));
        let packet = std::slice::from_raw_parts_mut(read.buffer as *mut u8, bytes as usize);
        let kept = packet.to_vec();
        packet.fill(0);
        lock(&READS).insert(overlapped as usize, read);
        let is_started = original(
            read.folder as HANDLE,
            read.buffer as *mut c_void,
            read.length,
            0,
            read.filter,
            &mut 0,
            overlapped,
            Some(changes_arrived),
        );
        if is_started == 0 {
            lock(&READS).remove(&(overlapped as usize));
            packet.copy_from_slice(&kept);
        }
        is_started != 0
    }
}

fn folder_path(folder: HANDLE) -> Option<PathBuf> {
    let mut path = [0u16; 1024];
    let length =
        unsafe { GetFinalPathNameByHandleW(folder, path.as_mut_ptr(), path.len() as u32, 0) }
            as usize;
    let path = path.get(..length).filter(|path| !path.is_empty())?;
    Some(PathBuf::from(String::from_utf16(path).ok()?))
}

fn content(path: &Path) -> Option<Content> {
    unsafe {
        let file = CreateFileW(
            wide(path).as_ptr(),
            FILE_READ_ATTRIBUTES,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            null(),
            OPEN_EXISTING,
            FILE_FLAG_OPEN_REPARSE_POINT,
            null_mut(),
        );
        if file == INVALID_HANDLE_VALUE {
            return None;
        }
        let mut facts: BY_HANDLE_FILE_INFORMATION = zeroed();
        let mut id: FILE_ID_INFO = zeroed();
        let is_read = GetFileInformationByHandle(file, &mut facts) != 0
            && GetFileInformationByHandleEx(
                file,
                FileIdInfo,
                (&raw mut id).cast(),
                size_of::<FILE_ID_INFO>() as u32,
            ) != 0;
        CloseHandle(file);
        let is_plain =
            facts.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT) == 0;
        (is_read && is_plain).then_some(Content {
            volume: id.VolumeSerialNumber,
            file: id.FileId.Identifier,
            size: (facts.nFileSizeHigh, facts.nFileSizeLow),
            written: (
                facts.ftLastWriteTime.dwHighDateTime,
                facts.ftLastWriteTime.dwLowDateTime,
            ),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn packet(names: &[&str]) -> Vec<u8> {
        let mut out = Vec::new();
        for (i, name) in names.iter().enumerate() {
            let name: Vec<u8> = name.encode_utf16().flat_map(u16::to_le_bytes).collect();
            let size = (12 + name.len()).next_multiple_of(4);
            let next = if i + 1 == names.len() { 0 } else { size };
            let start = out.len();
            out.extend((next as u32).to_le_bytes());
            out.extend(1u32.to_le_bytes());
            out.extend((name.len() as u32).to_le_bytes());
            out.extend(name);
            out.resize(start + size, 0);
        }
        out
    }

    #[test]
    fn only_news_about_nothing_but_the_history_counts() {
        assert!(names_only_history(&packet(&[HISTORY_FILE])));
        assert!(names_only_history(&packet(&[
            HISTORY_FILE,
            "Command_History.TXT"
        ])));
        assert!(!names_only_history(&packet(&[HISTORY_FILE, "options.txt"])));
        assert!(!names_only_history(&packet(&["servers.dat", HISTORY_FILE])));
        assert!(!names_only_history(&packet(&["command_history.txt.bak"])));
        assert!(!names_only_history(&packet(&["mods\\command_history.txt"])));
        assert!(!names_only_history(&packet(&[""])));
    }

    #[test]
    fn a_damaged_packet_is_passed_on() {
        let whole = packet(&[HISTORY_FILE, HISTORY_FILE]);
        assert!((0..whole.len() - 2).all(|end| !names_only_history(&whole[..end])));
        let mut far = packet(&[HISTORY_FILE]);
        far[0..4].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(!names_only_history(&far));
        let mut long = packet(&[HISTORY_FILE]);
        long[8..12].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(!names_only_history(&long));
    }

    struct Dice(u64);

    impl Dice {
        fn roll(&mut self, sides: usize) -> usize {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 7;
            self.0 ^= self.0 << 17;
            (self.0 % sides as u64) as usize
        }

        fn name(&mut self) -> String {
            const NAMES: [&str; 14] = [
                HISTORY_FILE,
                "COMMAND_HISTORY.TXT",
                "command_history.tx",
                "command_history.txt2",
                "command_historY.txt.tmp",
                "command_h\u{131}story.txt",
                "options.txt",
                "servers.dat",
                "mods",
                "saves",
                "New mod 1.2.jar",
                "screenshots",
                "",
                "Welt \u{1f30d}",
            ];
            match self.roll(4) {
                0 => (0..self.roll(24))
                    .map(|_| char::from(b' ' + self.roll(95) as u8))
                    .collect(),
                1 => NAMES[self.roll(NAMES.len())].to_owned(),
                _ => HISTORY_FILE.to_owned(),
            }
        }
    }

    fn names_the_app_would_read(packet: &[u8]) -> Vec<String> {
        let number =
            |at: usize| u32::from_le_bytes(packet[at..at + 4].try_into().unwrap()) as usize;
        let (mut names, mut at) = (Vec::new(), 0);
        loop {
            let units: Vec<u16> = packet[at + 12..at + 12 + number(at + 8)]
                .chunks(2)
                .map(|unit| u16::from_le_bytes([unit[0], unit[1]]))
                .collect();
            names.push(String::from_utf16_lossy(&units));
            match number(at) {
                0 => return names,
                next => at += next,
            }
        }
    }

    #[test]
    fn no_packet_with_another_name_is_ever_kept() {
        let mut dice = Dice(0x9e37_79b9_7f4a_7c15);
        let mut kept = 0;
        for _ in 0..200_000 {
            let names: Vec<String> = (0..=dice.roll(6)).map(|_| dice.name()).collect();
            let names: Vec<&str> = names.iter().map(String::as_str).collect();
            let is_only_history = names
                .iter()
                .all(|name| name.eq_ignore_ascii_case(HISTORY_FILE));
            assert_eq!(
                names_only_history(&packet(&names)),
                is_only_history,
                "{names:?}"
            );
            kept += usize::from(is_only_history);
        }
        assert!(kept > 1000);
    }

    #[test]
    fn a_packet_with_random_damage_is_kept_only_if_the_app_would_read_the_history_alone() {
        let mut dice = Dice(0xd1b5_4a32_d192_ed03);
        for _ in 0..200_000 {
            let names: Vec<String> = (0..=dice.roll(3)).map(|_| dice.name()).collect();
            let names: Vec<&str> = names.iter().map(String::as_str).collect();
            let mut bytes = packet(&names);
            for _ in 0..dice.roll(4) {
                let at = dice.roll(bytes.len());
                bytes[at] = dice.roll(256) as u8;
            }
            bytes.truncate(bytes.len() - dice.roll(bytes.len()));
            if names_only_history(&bytes) {
                for name in names_the_app_would_read(&bytes) {
                    assert!(name.eq_ignore_ascii_case(HISTORY_FILE), "{name:?}");
                }
            }
        }
    }
}
