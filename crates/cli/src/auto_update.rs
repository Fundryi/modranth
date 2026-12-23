use std::fs::{self, File, OpenOptions, TryLockError};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use hook_core::{LAST_CHECK_FILE, SELF_UPDATE_COMMAND, auto_update_is_on, self_update_is_due};

use crate::Options;
use crate::commands;
use crate::failure::{Code, Failure, IoContext};
use crate::files::aside_path;
use crate::platform::{self, PROGRAM_FILE};
use crate::record::Record;
use crate::release::{TEST_BUILD, UPDATE_KEYS, VERSION, is_newer};
use crate::update;

pub const FOLDER: &str = "self-update";
const PLACE_COMMAND: &str = "self-update-place";
const LOOK_LIMIT: Duration = Duration::from_secs(20 * 60);
const PLACE_LIMIT: Duration = Duration::from_secs(2 * 60);
const TURN_CHECK: Duration = Duration::from_millis(100);
const UNFINISHED: SystemTime = UNIX_EPOCH;

pub fn run_hidden_command() -> Option<ExitCode> {
    let command = std::env::args_os().nth(1)?;
    let (work, limit): (fn() -> Result<(), Failure>, _) = match command.to_str()? {
        SELF_UPDATE_COMMAND => (look, LOOK_LIMIT),
        PLACE_COMMAND => (place, PLACE_LIMIT),
        _ => return None,
    };
    thread::spawn(move || {
        thread::sleep(limit);
        std::process::exit(Code::Io as i32);
    });
    Some(match platform::check_user().and_then(|()| work()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            eprintln!("{}", failure.message);
            ExitCode::from(failure.code as u8)
        }
    })
}

pub fn wait_for_turn(home: &Path, cancelled: &dyn Fn() -> bool) -> Option<File> {
    let file = OpenOptions::new()
        .write(true)
        .open(home.join(LAST_CHECK_FILE))
        .ok()?;
    loop {
        match file.try_lock() {
            Ok(()) => return Some(file),
            Err(TryLockError::WouldBlock) if !cancelled() => thread::sleep(TURN_CHECK),
            Err(_) => return None,
        }
    }
}

fn home() -> Result<PathBuf, Failure> {
    platform::default_home()
        .ok_or_else(|| Failure::new(Code::Io, "Cannot find the user's local data folder."))
}

fn look() -> Result<(), Failure> {
    let home = home()?;
    let own = std::env::current_exe().at("find", Path::new("this program"))?;
    let stamp = home.join(LAST_CHECK_FILE);
    if !platform::same_path(&own, &home.join(PROGRAM_FILE)) || !self_update_is_due(&home) {
        return Ok(());
    }
    let unfinished = modified(&stamp) == Some(UNFINISHED);
    claim(&stamp)?;
    platform::lower_priority();
    let result = search(&home, unfinished);
    let said = match &result {
        Ok(said) => said,
        Err(failure) => &failure.message,
    };
    let time = modified(&stamp);
    let _ = fs::write(&stamp, format!("{} {said}\n", commands::now()));
    if let (Some(time), Ok(file)) = (time, OpenOptions::new().write(true).open(&stamp)) {
        let _ = file.set_modified(time);
    }
    result.map(|_| ())
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|file| file.modified()).ok()
}

fn claim(stamp: &Path) -> Result<(), Failure> {
    let file = OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .open(stamp)
        .at("write", stamp)?;
    file.try_lock()
        .map_err(|error| Failure::io("lock", stamp, error))?;
    file.set_modified(SystemTime::now()).at("write", stamp)
}

fn search(home: &Path, unfinished: bool) -> Result<String, Failure> {
    let record = Record::read(home).ok_or_else(stopped)?;
    platform::sweep();
    let _ = fs::remove_file(aside_path(&platform::hook_path(&record.app, home)));
    if unfinished || is_newer(VERSION, &record.modranth_version) {
        let _ = place();
    }
    if UPDATE_KEYS.is_empty() {
        return Err(Failure::new(
            Code::ReleaseFiles,
            "This program holds no key to check a new version with, so it does not look for one.",
        ));
    }
    let newest = update::newest()?;
    if !is_newer(&newest, VERSION) {
        return Ok(format!("modranth is up to date ({VERSION})."));
    }
    let folder = home.join(FOLDER);
    let _ = fs::remove_dir_all(&folder);
    fs::create_dir_all(&folder).at("create", &folder)?;
    let result = fetch(home, &folder, &newest);
    let _ = fs::remove_dir_all(&folder);
    if !home.join(PROGRAM_FILE).exists() {
        let _ = fs::remove_dir(home);
    }
    result.map(|()| format!("modranth was updated to {newest}."))
}

fn fetch(home: &Path, folder: &Path, version: &str) -> Result<(), Failure> {
    let program = update::download(version, folder, &|| false)?;
    let data = fs::read(&program).at("read", &program)?;
    if platform::architecture(&data) != platform::architecture(commands::own_program()?) {
        return Err(Failure::new(
            Code::Architecture,
            format!("modranth {version} is not made for this computer. Nothing was changed."),
        ));
    }
    if !auto_update_is_on(home) {
        return Err(stopped());
    }
    let status = platform::hidden_command(&program)
        .arg(PLACE_COMMAND)
        .status()
        .at("start", &program)?;
    let placed = Record::read(home).is_some_and(|record| record.modranth_version == version);
    if status.success() && placed {
        return Ok(());
    }
    Err(Failure::new(
        Code::Io,
        format!("modranth {version} was not installed ({status})."),
    ))
}

fn place() -> Result<(), Failure> {
    let home = home()?;
    let turn = wait_for_turn(&home, &|| false).ok_or_else(stopped)?;
    let record = Record::read(&home)
        .filter(|_| auto_update_is_on(&home))
        .ok_or_else(stopped)?;
    let stamp = home.join(LAST_CHECK_FILE);
    turn.set_modified(UNFINISHED).at("write", &stamp)?;
    let result = commands::place_while_running(&Options {
        app: Some(record.app),
        home,
        dry_run: false,
        verbose: false,
        allow_unknown_app: TEST_BUILD,
        wait_for_app: false,
        preset: None,
    });
    turn.set_modified(SystemTime::now()).at("write", &stamp)?;
    result
}

fn stopped() -> Failure {
    Failure::new(
        Code::NotInstalled,
        "modranth was removed or no longer updates itself. Nothing was changed.",
    )
}
