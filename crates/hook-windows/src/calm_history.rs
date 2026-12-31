use std::collections::{BTreeMap, BTreeSet};
use std::ffi::c_void;
use std::fs::{self, File, OpenOptions};
use std::io::Read as _;
use std::mem::{offset_of, size_of, transmute, zeroed};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt, symlink_file};
use std::os::windows::io::AsRawHandle;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use windows_sys::Win32::Foundation::{ERROR_OPERATION_ABORTED, HANDLE};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ACTION_MODIFIED, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_OPEN_REPARSE_POINT, FILE_ID_INFO,
    FILE_NOTIFY_INFORMATION, FileIdInfo, GetFileInformationByHandleEx, GetFinalPathNameByHandleW,
};
use windows_sys::Win32::System::IO::{CancelIoEx, OVERLAPPED};

use crate::messages::run_script;
use crate::{iat, log};

const WORDS: [(&str, bool); 2] = [
    (r#"["modranth:calm-history:on"]"#, true),
    (r#"["modranth:calm-history:off"]"#, false),
];
const NEW_PAGE: &str = r#"["modranth:new-page"]"#;
const HISTORY_FILE: &str = "command_history.txt";
const SHARED_FOLDER: &str = "synced-options";
const LONGEST_HISTORY: u64 = 256 * 1024;
const LINK_RETURNS_WITHIN: Duration = Duration::from_millis(100);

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
    folder: usize,
    place: Option<PathBuf>,
    buffer: usize,
    length: u32,
    filter: u32,
    finished: CompletionFn,
    is_overdue: bool,
}

#[derive(Clone, PartialEq, Eq)]
struct History {
    file: FileId,
    words: Vec<u8>,
}

enum News {
    None,
    Unsure,
    Some,
}

type FileId = (u64, [u8; 16]);

static READ_CHANGES: AtomicUsize = AtomicUsize::new(0);
static FINISHED: AtomicUsize = AtomicUsize::new(0);
static IS_ON: AtomicBool = AtomicBool::new(false);
static READS: Mutex<BTreeMap<usize, Read>> = Mutex::new(BTreeMap::new());
static UNSURE: Mutex<BTreeSet<PathBuf>> = Mutex::new(BTreeSet::new());
static IS_LOOKING: AtomicBool = AtomicBool::new(false);
static TOLD: Mutex<BTreeMap<PathBuf, History>> = Mutex::new(BTreeMap::new());

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub unsafe fn heard(webview: *mut c_void, json: &str) -> bool {
    if json == NEW_PAGE {
        IS_ON.store(false, Ordering::Release);
        return true;
    }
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
        IS_ON.store(false, Ordering::Release);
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
    let link = folder.join(hook_core::LINK_TEST_FILE);
    let _ = fs::remove_file(&link);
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
            place: folder_path(folder),
            buffer: buffer as usize,
            length,
            filter,
            finished: own,
            is_overdue: false,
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
        let Some(mut read) = read else {
            let finished: CompletionFn = transmute(FINISHED.load(Ordering::Acquire));
            return finished(error, bytes, overlapped);
        };
        if read.is_overdue && error == ERROR_OPERATION_ABORTED {
            let packet = changed_packet();
            (read.buffer as *mut u8).copy_from_nonoverlapping(packet.as_ptr(), packet.len());
            return (read.finished)(0, packet.len() as u32, overlapped);
        }
        if let Some(place) = &read.place {
            if error != 0 {
                lock(&TOLD).remove(place);
            } else if read.is_overdue {
                look_again_later(place);
            }
        }
        if error == 0
            && bytes != 0
            && bytes <= read.length
            && IS_ON.load(Ordering::Acquire)
            && is_known_to_app(&read, bytes)
        {
            match keep_reading(read, bytes, overlapped) {
                None => return,
                Some(refused) => read = refused,
            }
        }
        (read.finished)(error, bytes, overlapped);
    }
}

unsafe fn is_known_to_app(read: &Read, bytes: u32) -> bool {
    let packet = unsafe { std::slice::from_raw_parts(read.buffer as *const u8, bytes as usize) };
    let Some(place) = read.place.as_deref().filter(|_| names_only_history(packet)) else {
        return false;
    };
    match news(place) {
        News::None => true,
        News::Unsure => look_again_later(place),
        News::Some => false,
    }
}

fn look_again_later(place: &Path) -> bool {
    let mut unsure = lock(&UNSURE);
    if !IS_LOOKING.load(Ordering::Acquire) {
        if thread::Builder::new()
            .spawn(tell_unless_linked_again)
            .is_err()
        {
            return false;
        }
        IS_LOOKING.store(true, Ordering::Release);
    }
    unsure.insert(place.to_owned());
    true
}

fn tell_unless_linked_again() {
    loop {
        thread::sleep(LINK_RETURNS_WITHIN);
        let mut places = std::mem::take(&mut *lock(&UNSURE));
        places.retain(|place| {
            let now = history_in(place);
            let is_linked_again = now.is_some() && now.as_ref() == lock(&TOLD).get(place);
            !is_linked_again && !wake(place)
        });
        let mut unsure = lock(&UNSURE);
        unsure.append(&mut places);
        if unsure.is_empty() {
            IS_LOOKING.store(false, Ordering::Release);
            return;
        }
    }
}

fn wake(place: &Path) -> bool {
    let mut reads = lock(&READS);
    let Some((overlapped, read)) = reads
        .iter_mut()
        .find(|(_, read)| read.place.as_deref() == Some(place))
    else {
        return !IS_ON.load(Ordering::Acquire) || !place.exists();
    };
    read.is_overdue = true;
    unsafe { CancelIoEx(read.folder as HANDLE, *overlapped as *const OVERLAPPED) != 0 }
}

fn changed_packet() -> Vec<u8> {
    let name: Vec<u8> = HISTORY_FILE
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    [0, FILE_ACTION_MODIFIED, name.len() as u32]
        .into_iter()
        .flat_map(u32::to_le_bytes)
        .chain(name)
        .collect()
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
        let Some(after) = entry.checked_add(next) else {
            return false;
        };
        entry = after;
    }
}

fn news(place: &Path) -> News {
    let now = history_in(place);
    let mut told = lock(&TOLD);
    match now {
        Some(now) if told.get(place) == Some(&now) => News::None,
        Some(now) => {
            told.insert(place.to_owned(), now);
            News::Some
        }
        None if told.contains_key(place) => News::Unsure,
        None => News::Some,
    }
}

fn history_in(place: &Path) -> Option<History> {
    let shared = place.parent()?.parent()?.join(SHARED_FOLDER);
    let history = open_history(&place.join(HISTORY_FILE))?;
    let file = file_id(&history)?;
    if file_id(&open_history(&shared.join(HISTORY_FILE))?)? != file {
        return None;
    }
    let mut words = Vec::new();
    history
        .take(LONGEST_HISTORY + 1)
        .read_to_end(&mut words)
        .ok()?;
    (words.len() as u64 <= LONGEST_HISTORY).then_some(History { file, words })
}

unsafe fn keep_reading(read: Read, bytes: u32, overlapped: *mut OVERLAPPED) -> Option<Read> {
    unsafe {
        let original: ReadChangesFn = transmute(READ_CHANGES.load(Ordering::Acquire));
        let (folder, length, filter) = (read.folder as HANDLE, read.length, read.filter);
        let buffer = read.buffer as *mut u8;
        let mut kept = vec![0u8; bytes as usize];
        buffer.copy_to_nonoverlapping(kept.as_mut_ptr(), kept.len());
        buffer.write_bytes(0, kept.len());
        lock(&READS).insert(overlapped as usize, read);
        let is_started = original(
            folder,
            buffer.cast(),
            length,
            0,
            filter,
            &mut 0,
            overlapped,
            Some(changes_arrived),
        );
        if is_started != 0 {
            return None;
        }
        buffer.copy_from_nonoverlapping(kept.as_ptr(), kept.len());
        lock(&READS).remove(&(overlapped as usize))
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

fn open_history(path: &Path) -> Option<File> {
    let file = OpenOptions::new()
        .read(true)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
        .ok()?;
    let is_link = file.metadata().ok()?.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0;
    (!is_link).then_some(file)
}

fn file_id(file: &File) -> Option<FileId> {
    unsafe {
        let mut id: FILE_ID_INFO = zeroed();
        let is_read = GetFileInformationByHandleEx(
            file.as_raw_handle(),
            FileIdInfo,
            (&raw mut id).cast(),
            size_of::<FILE_ID_INFO>() as u32,
        ) != 0;
        is_read.then_some((id.VolumeSerialNumber, id.FileId.Identifier))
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
