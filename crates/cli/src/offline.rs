use std::ffi::{CStr, CString, c_char, c_int, c_void};
use std::mem::transmute_copy;
use std::path::{Path, PathBuf};
use std::ptr::null_mut;

use serde_json::{Value, json};

const APP_FOLDER: &str = "ModrinthApp";
const DATABASE: &str = "app.db";
const COLUMNS: [&str; 6] = [
    "uuid",
    "active",
    "username",
    "access_token",
    "refresh_token",
    "expires",
];
const WAIT: &CStr = c"PRAGMA busy_timeout = 8000";
const LEAVE_THE_LOG: &CStr = c"PRAGMA wal_autocheckpoint = 0";
const COLUMNS_OF_ACCOUNTS: &CStr = c"SELECT name FROM pragma_table_info('minecraft_users')";
const IS_THERE: &CStr = c"SELECT 'yes' FROM minecraft_users WHERE uuid = ?1";
const ADD: &CStr = c"INSERT INTO minecraft_users (uuid, active, username, access_token, refresh_token, expires) \
    SELECT ?1, 0, ?2, 'modranth-offline-account', 'modranth-offline-account', 253402300799 WHERE EXISTS (SELECT 1 FROM minecraft_users WHERE uuid = ?3) \
    ON CONFLICT (uuid) DO NOTHING";

const OK: c_int = 0;
const BUSY: c_int = 5;
const LOCKED: c_int = 6;
const ROW: c_int = 100;
const DONE: c_int = 101;
const READ_AND_WRITE: c_int = 2;
const WHOLE_TEXT: c_int = -1;

type Handle = *mut c_void;
type OpenFn = unsafe extern "C" fn(*const c_char, *mut Handle, c_int, *const c_char) -> c_int;
type PrepareFn =
    unsafe extern "C" fn(Handle, *const c_char, c_int, *mut Handle, *mut *const c_char) -> c_int;
type BindFn = unsafe extern "C" fn(Handle, c_int, *const c_char, c_int, Handle) -> c_int;
type TextFn = unsafe extern "C" fn(Handle, c_int) -> *const c_char;
type EndFn = unsafe extern "C" fn(Handle) -> c_int;

struct Sqlite {
    open: OpenFn,
    prepare: PrepareFn,
    bind: BindFn,
    step: EndFn,
    text: TextFn,
    finish: EndFn,
    close: EndFn,
}

struct Database {
    sqlite: Sqlite,
    handle: Handle,
}

#[derive(Debug, PartialEq)]
enum Trouble {
    NotUnderstood,
    NoLibrary,
    NoDatabase,
    OtherTable,
    NoAccount,
    Busy,
    NotStored(c_int),
}

impl From<c_int> for Trouble {
    fn from(code: c_int) -> Self {
        match code & 0xff {
            BUSY | LOCKED => Self::Busy,
            _ => Self::NotStored(code),
        }
    }
}

impl Trouble {
    fn told(&self) -> String {
        match self {
            Self::NotUnderstood => "not-understood".into(),
            Self::NoLibrary => "no-library".into(),
            Self::NoDatabase => "no-database".into(),
            Self::OtherTable => "other-table".into(),
            Self::NoAccount => "no-account".into(),
            Self::Busy => "busy".into(),
            Self::NotStored(code) => format!("not-stored {code}"),
        }
    }
}

pub fn add(question: &Value) -> Value {
    let word = |name: &str| question[name].as_str().unwrap_or_default();
    let added = database()
        .ok_or(Trouble::NoDatabase)
        .and_then(|file| add_to(&file, word("name"), word("owner")));
    added.map_or_else(
        |trouble| json!({"trouble": trouble.told()}),
        |id| json!({"id": id}),
    )
}

fn database() -> Option<PathBuf> {
    let folder = |name: &str| {
        let folder = std::env::var_os(name).map(PathBuf::from);
        folder.filter(|folder| folder.is_absolute())
    };
    let data = || {
        if cfg!(windows) {
            folder("APPDATA")
        } else if cfg!(target_os = "macos") {
            Some(folder("HOME")?.join("Library/Application Support"))
        } else {
            folder("XDG_DATA_HOME").or_else(|| Some(folder("HOME")?.join(".local/share")))
        }
    };
    let own = folder("THESEUS_CONFIG_DIR").or_else(|| Some(data()?.join(APP_FOLDER)));
    Some(own?.join(DATABASE))
}

fn add_to(file: &Path, name: &str, owner: &str) -> Result<String, Trouble> {
    if !is_name(name) || !is_owner(owner) {
        return Err(Trouble::NotUnderstood);
    }
    let database = Database::open(file, READ_AND_WRITE)?;
    database.ask(WAIT, &[])?;
    database.ask(LEAVE_THE_LOG, &[])?;
    if database.ask(COLUMNS_OF_ACCOUNTS, &[])? != COLUMNS {
        return Err(Trouble::OtherTable);
    }
    let id = offline_id(name);
    database.ask(ADD, &[&id, name, owner])?;
    if database.ask(IS_THERE, &[&id])?.is_empty() {
        return Err(Trouble::NoAccount);
    }
    Ok(id)
}

fn is_name(name: &str) -> bool {
    let is_plain = |letter: u8| letter.is_ascii_alphanumeric() || letter == b'_';
    (3..=16).contains(&name.len()) && name.bytes().all(is_plain)
}

fn is_owner(id: &str) -> bool {
    let is_part = |(at, letter): (usize, u8)| match at {
        8 | 13 | 18 | 23 => letter == b'-',
        14 => letter.is_ascii_hexdigit() && letter != b'3',
        _ => letter.is_ascii_hexdigit(),
    };
    id.len() == 36 && id.bytes().enumerate().all(is_part)
}

fn offline_id(name: &str) -> String {
    let mut id = md5_of_a_short(format!("OfflinePlayer:{name}").as_bytes());
    id[6] = id[6] & 0x0f | 0x30;
    id[8] = id[8] & 0x3f | 0x80;
    let digits: String = id.iter().map(|byte| format!("{byte:02x}")).collect();
    let parts = [0..8, 8..12, 12..16, 16..20, 20..32].map(|part| &digits[part]);
    parts.join("-")
}

fn md5_of_a_short(text: &[u8]) -> [u8; 16] {
    const TURNS: [[u32; 4]; 4] = [
        [7, 12, 17, 22],
        [5, 9, 14, 20],
        [4, 11, 16, 23],
        [6, 10, 15, 21],
    ];
    const START: [u32; 4] = [0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476];
    const LENGTH_AT: usize = 56;
    assert!(text.len() < LENGTH_AT, "only for texts of one block");
    let mut block = [0; 64];
    block[..text.len()].copy_from_slice(text);
    block[text.len()] = 0x80;
    block[LENGTH_AT..].copy_from_slice(&(text.len() as u64 * 8).to_le_bytes());
    let word = |at: usize| {
        let at = at % 16 * 4;
        u32::from_le_bytes([block[at], block[at + 1], block[at + 2], block[at + 3]])
    };
    let [mut a, mut b, mut c, mut d] = START;
    for i in 0..64 {
        let (mixed, at) = match i / 16 {
            0 => (b & c | !b & d, i),
            1 => (d & b | !d & c, 5 * i + 1),
            2 => (b ^ c ^ d, 3 * i + 5),
            _ => (c ^ (b | !d), 7 * i),
        };
        let constant = (((i + 1) as f64).sin().abs() * 2f64.powi(32)) as u32;
        let sum = [mixed, constant, word(at)]
            .into_iter()
            .fold(a, u32::wrapping_add);
        let next = b.wrapping_add(sum.rotate_left(TURNS[i / 16][i % 4]));
        (a, b, c, d) = (d, next, b, c);
    }
    let mut hash = [0; 16];
    for (i, (start, end)) in START.into_iter().zip([a, b, c, d]).enumerate() {
        hash[i * 4..][..4].copy_from_slice(&start.wrapping_add(end).to_le_bytes());
    }
    hash
}

impl Sqlite {
    fn load() -> Option<Self> {
        let library = library()?;
        unsafe {
            Some(Self {
                open: function(library, c"sqlite3_open_v2")?,
                prepare: function(library, c"sqlite3_prepare_v2")?,
                bind: function(library, c"sqlite3_bind_text")?,
                step: function(library, c"sqlite3_step")?,
                text: function(library, c"sqlite3_column_text")?,
                finish: function(library, c"sqlite3_finalize")?,
                close: function(library, c"sqlite3_close")?,
            })
        }
    }
}

#[cfg(windows)]
fn library() -> Option<Handle> {
    use windows_sys::Win32::System::LibraryLoader::{LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW};
    let name = crate::platform::wide("winsqlite3.dll");
    let library =
        unsafe { LoadLibraryExW(name.as_ptr(), null_mut(), LOAD_LIBRARY_SEARCH_SYSTEM32) };
    (!library.is_null()).then_some(library)
}

#[cfg(unix)]
fn library() -> Option<Handle> {
    let name = if cfg!(target_os = "macos") {
        c"/usr/lib/libsqlite3.dylib"
    } else {
        c"libsqlite3.so.0"
    };
    let library = unsafe { libc::dlopen(name.as_ptr(), libc::RTLD_NOW) };
    (!library.is_null()).then_some(library)
}

unsafe fn function<F>(library: Handle, name: &CStr) -> Option<F> {
    const { assert!(size_of::<F>() == size_of::<Handle>()) };
    #[cfg(windows)]
    let found = unsafe {
        use windows_sys::Win32::System::LibraryLoader::GetProcAddress;
        GetProcAddress(library, name.as_ptr().cast())? as Handle
    };
    #[cfg(unix)]
    let found = unsafe { libc::dlsym(library, name.as_ptr()) };
    (!found.is_null()).then(|| unsafe { transmute_copy(&found) })
}

impl Database {
    fn open(file: &Path, how: c_int) -> Result<Self, Trouble> {
        let sqlite = Sqlite::load().ok_or(Trouble::NoLibrary)?;
        let file = file.to_str().and_then(|file| CString::new(file).ok());
        let file = file.ok_or(Trouble::NoDatabase)?;
        let mut handle = null_mut();
        let opened = unsafe { (sqlite.open)(file.as_ptr(), &mut handle, how, null_mut()) };
        let database = Self { sqlite, handle };
        (opened == OK)
            .then_some(database)
            .ok_or(Trouble::NoDatabase)
    }

    fn ask(&self, question: &CStr, words: &[&str]) -> Result<Vec<String>, c_int> {
        let mut statement = null_mut();
        let sqlite = &self.sqlite;
        unsafe {
            let question = question.as_ptr();
            let prepared = (sqlite.prepare)(
                self.handle,
                question,
                WHOLE_TEXT,
                &mut statement,
                null_mut(),
            );
            let answer = if prepared == OK {
                self.answer(statement, words)
            } else {
                Err(prepared)
            };
            (sqlite.finish)(statement);
            answer
        }
    }

    unsafe fn answer(&self, statement: Handle, words: &[&str]) -> Result<Vec<String>, c_int> {
        let mut rows = Vec::new();
        unsafe {
            for (at, word) in (1..).zip(words) {
                let length = word.len() as c_int;
                let bound =
                    (self.sqlite.bind)(statement, at, word.as_ptr().cast(), length, null_mut());
                if bound != OK {
                    return Err(bound);
                }
            }
            loop {
                match (self.sqlite.step)(statement) {
                    ROW => {
                        let text = (self.sqlite.text)(statement, 0);
                        let text = (!text.is_null()).then(|| CStr::from_ptr(text));
                        rows.push(text.unwrap_or_default().to_string_lossy().into_owned());
                    }
                    DONE => return Ok(rows),
                    code => return Err(code),
                }
            }
        }
    }
}

impl Drop for Database {
    fn drop(&mut self) {
        unsafe { (self.sqlite.close)(self.handle) };
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::thread;

    use super::*;

    const CREATE: c_int = 4;
    const OWNER: &str = "1c0f2a6e-5b7d-4c11-9a3e-0d2f4b6a8c10";
    const TABLE: &CStr = c"CREATE TABLE minecraft_users (uuid TEXT NOT NULL, active INTEGER NOT NULL DEFAULT FALSE, \
        username TEXT NOT NULL, access_token TEXT NOT NULL, refresh_token TEXT NOT NULL, \
        expires INTEGER NOT NULL, PRIMARY KEY (uuid))";
    const ROWS: &CStr = c"INSERT INTO minecraft_users VALUES \
        ('1c0f2a6e-5b7d-4c11-9a3e-0d2f4b6a8c10', 1, 'MossyOwl', 'invented key', 'invented other key', 1767312000), \
        ('7d1e3b5f-6c8a-4e22-8b4f-1e3a5c7b9d20', 0, 'LanternFox', 'second key', 'second other key', 5)";
    const OTHERS: &CStr = c"SELECT quote(uuid) || quote(active) || quote(username) || quote(access_token) \
        || quote(refresh_token) || quote(expires) FROM minecraft_users WHERE username <> 'CopperFox' ORDER BY uuid";
    const ADDED: &CStr =
        c"SELECT uuid || ' ' || active || ' ' || access_token || refresh_token || ' ' || expires \
        FROM minecraft_users WHERE username = 'CopperFox'";

    fn database_with_accounts(name: &str) -> (PathBuf, Database) {
        let folder = std::env::temp_dir().join(format!("modranth-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        let file = folder.join(DATABASE);
        let app = Database::open(&file, READ_AND_WRITE | CREATE).unwrap();
        for step in [c"PRAGMA journal_mode = WAL", WAIT, TABLE, ROWS] {
            app.ask(step, &[]).unwrap();
        }
        (file, app)
    }

    #[test]
    fn the_id_is_the_one_servers_give_the_name() {
        assert_eq!(offline_id("Notch"), "b50ad385-829d-3141-a216-7e7d7539ba7f");
    }

    #[test]
    fn a_name_is_added_while_the_app_writes_and_nothing_else_changes() {
        let (file, app) = database_with_accounts("offline-add");
        app.ask(c"CREATE TABLE played (at INTEGER)", &[]).unwrap();
        let before = app.ask(OTHERS, &[]).unwrap();
        let id = thread::scope(|scope| {
            scope.spawn(|| {
                let app = Database::open(&file, READ_AND_WRITE).unwrap();
                app.ask(WAIT, &[]).unwrap();
                for _ in 0..200 {
                    app.ask(c"INSERT INTO played VALUES (1)", &[]).unwrap();
                    assert_eq!(app.ask(OTHERS, &[]).unwrap(), before);
                }
            });
            let id = add_to(&file, "CopperFox", OWNER).unwrap();
            assert_eq!(add_to(&file, "CopperFox", OWNER).unwrap(), id);
            id
        });
        let added = app.ask(ADDED, &[]).unwrap();
        let keys = "modranth-offline-account".repeat(2);
        assert_eq!(added, [format!("{id} 0 {keys} 253402300799")]);
        assert_eq!(app.ask(OTHERS, &[]).unwrap(), before);
        assert_eq!(app.ask(c"PRAGMA integrity_check", &[]).unwrap(), ["ok"]);
        assert_eq!(
            app.ask(c"SELECT count(*) FROM played", &[]).unwrap(),
            ["200"]
        );
        drop(app);
        fs::remove_dir_all(file.parent().unwrap()).unwrap();
    }

    #[test]
    fn nothing_is_written_where_something_is_not_as_known() {
        let (file, app) = database_with_accounts("offline-refuse");
        let count = || {
            app.ask(c"SELECT count(*) FROM minecraft_users", &[])
                .unwrap()
        };
        let stranger = "00000000-0000-4000-8000-000000000000";
        let offline = offline_id("MossyOwl");
        for (name, owner, trouble) in [
            ("CopperFox", stranger, Trouble::NoAccount),
            ("CopperFox", offline.as_str(), Trouble::NotUnderstood),
            ("Fox');--", OWNER, Trouble::NotUnderstood),
            ("Fo", OWNER, Trouble::NotUnderstood),
        ] {
            assert_eq!(add_to(&file, name, owner), Err(trouble));
        }
        app.ask(c"ALTER TABLE minecraft_users ADD COLUMN kind TEXT", &[])
            .unwrap();
        assert_eq!(add_to(&file, "CopperFox", OWNER), Err(Trouble::OtherTable));
        assert_eq!(count(), ["2"]);
        drop(app);
        let missing = file.with_file_name("none.db");
        assert_eq!(
            add_to(&missing, "CopperFox", OWNER),
            Err(Trouble::NoDatabase)
        );
        assert!(!missing.exists());
        fs::remove_dir_all(file.parent().unwrap()).unwrap();
    }
}
