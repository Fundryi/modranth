use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use hook_core::{LAST_CHECK_FILE, SELF_UPDATE_COMMAND, auto_update_is_on, self_update_is_due};

use crate::Options;
use crate::commands;
use crate::failure::{Code, Failure, IoContext};
use crate::files::remove_if_present;
use crate::platform::{self, ASSET, PROGRAM_FILE};
use crate::record::Record;
use crate::release::{TEST_BUILD, VERSION, is_newer};
use crate::turn;
use crate::update::{self, Downloads};

const PLACE_COMMAND: &str = "self-update-place";
const LOOK_LIMIT: Duration = Duration::from_secs(20 * 60);
const PLACE_LIMIT: Duration = Duration::from_secs(2 * 60);
const UNFINISHED: SystemTime = UNIX_EPOCH;

pub fn run_hidden_command() -> Option<ExitCode> {
    let command = std::env::args_os().nth(1)?;
    let (work, limit): (fn() -> Result<(), Failure>, _) = match command.to_str()? {
        SELF_UPDATE_COMMAND => (look, LOOK_LIMIT),
        PLACE_COMMAND => {
            #[cfg(target_os = "macos")]
            crate::window::leave_dock();
            (place, PLACE_LIMIT)
        }
        _ => return None,
    };
    thread::spawn(move || {
        thread::sleep(limit);
        std::process::exit(Code::Io as i32);
    });
    #[cfg(windows)]
    if command == SELF_UPDATE_COMMAND && platform::restart_with_normal_rights(SELF_UPDATE_COMMAND) {
        return Some(ExitCode::SUCCESS);
    }
    Some(match platform::check_user().and_then(|()| work()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            eprintln!("{}", failure.message);
            ExitCode::from(failure.code as u8)
        }
    })
}

fn look() -> Result<(), Failure> {
    let home = platform::home()?;
    let own = std::env::current_exe().at("find", Path::new("this program"))?;
    if !platform::same_path(&own, &home.join(PROGRAM_FILE)) || !self_update_is_due(&home) {
        return Ok(());
    }
    platform::lower_priority();
    check(&home)
}

pub fn check(home: &Path) -> Result<(), Failure> {
    let Some(turn) = turn::take(home, &|| false)? else {
        return Err(stopped());
    };
    if !self_update_is_due(home) {
        return Ok(());
    }
    let record = Record::read(home).ok_or_else(stopped)?;
    commands::settle(home, &record.app);
    platform::sweep();
    let completed = if is_cut_off_ahead(home, &record.modranth_version) {
        Ok(())
    } else if is_unfinished(home) || is_newer(VERSION, &record.modranth_version) {
        place_as_recorded(home, record.app)
    } else {
        set_last_check(home, SystemTime::now())
    };
    drop(turn);
    let result = search(home, completed);
    let said = match &result {
        Ok(said) => said,
        Err(failure) => &failure.message,
    };
    note(home, said);
    result.map(|_| ())
}

pub fn prepare(home: &Path) -> Result<String, Failure> {
    let _turn = turn::take(home, &|| false)?.ok_or_else(stopped)?;
    let record = Record::read(home).ok_or_else(stopped)?;
    let installed = record.modranth_version;
    if platform::check_user().is_err() || is_cut_off_ahead(home, &installed) {
        return Ok(installed);
    }
    if is_unfinished(home) || is_newer(VERSION, &installed) {
        commands::settle(home, &record.app);
        platform::sweep();
        place_as_recorded(home, record.app)?;
        return Ok(VERSION.to_owned());
    }
    if auto_update_is_on(home) {
        set_last_check(home, SystemTime::now())?;
    }
    Ok(installed)
}

pub fn bring(home: &Path, loaded: &dyn Fn(u64)) -> Result<String, Failure> {
    platform::check_user()?;
    let newest = update::newest()?;
    let record = Record::read(home).ok_or_else(stopped)?;
    if !is_newer(&newest, &record.modranth_version) && !is_unfinished(home) {
        return Ok(record.modranth_version);
    }
    let folder = Downloads::new(home)?;
    fetch(home, folder.path(), &newest, &|| true, loaded)?;
    note(home, &format!("Modranth was updated to {newest}."));
    Ok(newest)
}

fn note(home: &Path, said: &str) {
    let stamp = home.join(LAST_CHECK_FILE);
    let Ok(Some(_turn)) = turn::take(home, &|| false) else {
        return;
    };
    if let Some(time) = modified(&stamp)
        && fs::write(&stamp, format!("{} {said}\n", hook_core::now())).is_ok()
    {
        let _ = set_last_check(home, time);
    }
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|file| file.modified()).ok()
}

fn set_last_check(home: &Path, time: SystemTime) -> Result<(), Failure> {
    let stamp = home.join(LAST_CHECK_FILE);
    OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .open(&stamp)
        .and_then(|file| {
            file.set_modified(time)?;
            file.sync_all()
        })
        .at("write", &stamp)
}

fn is_cut_off_ahead(home: &Path, installed: &str) -> bool {
    is_unfinished(home) && is_newer(installed, VERSION)
}

pub fn is_unfinished(home: &Path) -> bool {
    modified(&home.join(LAST_CHECK_FILE)) == Some(UNFINISHED)
}

pub fn begin_change(home: &Path) -> Result<Option<SystemTime>, Failure> {
    let last_check = modified(&home.join(LAST_CHECK_FILE)).filter(|time| *time != UNFINISHED);
    set_last_check(home, UNFINISHED)?;
    Ok(last_check)
}

pub fn end_change(home: &Path, last_check: Option<SystemTime>) -> Result<(), Failure> {
    match last_check {
        Some(time) => set_last_check(home, time),
        None => remove_if_present(&home.join(LAST_CHECK_FILE)).map(|_| ()),
    }
}

fn search(home: &Path, completed: Result<(), Failure>) -> Result<String, Failure> {
    let newest = update::newest()?;
    if !is_newer(&newest, VERSION) {
        return completed.map(|()| format!("Modranth is up to date ({VERSION})."));
    }
    let folder = Downloads::new(home)?;
    let is_wanted = || auto_update_is_on(home);
    fetch(home, folder.path(), &newest, &is_wanted, &|_| ())?;
    Ok(format!("Modranth was updated to {newest}."))
}

fn fetch(
    home: &Path,
    folder: &Path,
    version: &str,
    is_wanted: &dyn Fn() -> bool,
    loaded: &dyn Fn(u64),
) -> Result<(), Failure> {
    let asset = folder.join(ASSET);
    let program = update::download(version, folder, &|| {
        loaded(fs::metadata(&asset).map_or(0, |file| file.len()));
        false
    })?;
    let data = fs::read(&program).at("read", &program)?;
    if platform::architecture(&data) != platform::architecture(commands::own_program()?) {
        return Err(Failure::new(
            Code::Architecture,
            format!("Modranth {version} is not made for this computer. Nothing was changed."),
        ));
    }
    if !is_wanted() {
        return Err(stopped());
    }
    let status = platform::silent_command(&program)
        .arg(PLACE_COMMAND)
        .status()
        .at("start", &program)?;
    let placed = Record::read(home).is_some_and(|record| record.modranth_version == version);
    if status.success() && placed && !is_unfinished(home) {
        return Ok(());
    }
    Err(Failure::new(
        Code::Io,
        format!("Modranth {version} was not installed ({status})."),
    ))
}

fn place() -> Result<(), Failure> {
    let home = platform::home()?;
    let _turn = turn::take(&home, &|| false)?;
    let record = Record::read(&home).ok_or_else(stopped)?;
    place_as_recorded(&home, record.app)
}

fn place_as_recorded(home: &Path, app: PathBuf) -> Result<(), Failure> {
    commands::place_while_running(&Options {
        app: Some(app),
        home: home.to_path_buf(),
        dry_run: false,
        verbose: false,
        allow_unknown_app: TEST_BUILD,
        wait_for_app: false,
        preset: None,
    })?;
    set_last_check(home, SystemTime::now())
}

fn stopped() -> Failure {
    Failure::new(
        Code::NotInstalled,
        "Modranth was removed or no longer updates itself. Nothing was changed.",
    )
}
