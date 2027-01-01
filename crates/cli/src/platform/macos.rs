mod bundle;
mod links;
mod macho;
mod permission;

use std::ffi::c_void;
use std::fs::{self, File};
use std::io::{self, IsTerminal, Read};
use std::path::{Path, PathBuf};
use std::process::Command;

use serde_json::Value;

use super::unix::{absolute_variable, may_run, same_path};
use super::{
    AppIdentity, PRODUCT_NAME, PROGRAM_FILE, SETTINGS_STAY, STOCK, Unlinked, hidden_command,
};
use crate::engine::Done;
use crate::failure::{Code, Failure, IoContext};
use hook_core::PROGRAM_BUNDLE;

pub use bundle::unpack;
pub use links::{Links, app_updated, finish_move, status_lines, take_out};
pub use permission::{open_settings, protects_apps, settings_changed};

pub const HOOK_FILE: &str = "libmodranth.dylib";
pub const ASSET: &str = "modranth-macos.zip";
pub const APP_LABEL: &str = "App:";
pub const APP_KEY: &str = "folder";
pub const APP_HELP: &str = "  --app <app>    The Modrinth App, if it is not in Applications";
pub const START_HINT: &str = "Start the Modrinth App as always.";
pub const LATER_NOTE: &str = "Keep Modranth in Applications to update, repair or remove it later.";
pub const LATER_ROW: (&str, &str) = ("Keep Modranth in Applications to repair or remove it", "");
pub const LATER_HINTS: &[&str] = &[];
pub const HOME_FILES: &[&str] = &[HOOK_FILE];

const APP_FOLDER: &str = "Modrinth App.app";
const APP_IDENTIFIER: &str = "ModrinthApp";
const BINARY: &str = "Contents/MacOS/Modrinth App";

pub fn check_user() -> Result<(), Failure> {
    unsafe extern "C" {
        fn geteuid() -> u32;
    }
    if unsafe { geteuid() } == 0 {
        return Err(Failure::new(
            Code::Usage,
            "Modranth belongs to one user and needs no root rights. Run it without sudo.",
        ));
    }
    Ok(())
}

pub fn default_home() -> Option<PathBuf> {
    Some(absolute_variable("HOME")?.join("Library/Application Support/modranth"))
}

pub fn discover_app(recorded: Option<&Path>) -> Result<PathBuf, Failure> {
    if let Some(app) = recorded.filter(|app| app.is_dir()) {
        return Ok(app.to_path_buf());
    }
    match found_apps().as_slice() {
        [app] => Ok(app.clone()),
        [] => Err(Failure::new(
            Code::AppNotFound,
            "The Modrinth App was not found in Applications. Install it from modrinth.com/app first.",
        )
        .with_hint("If it is somewhere else, name it: --app <app>")),
        several => {
            let list: Vec<String> = several
                .iter()
                .map(|app| format!("  {}", app.display()))
                .collect();
            Err(Failure::new(
                Code::AppNotFound,
                format!("There is more than one Modrinth App:\n{}", list.join("\n")),
            )
            .with_hint("Choose one with --app <app>"))
        }
    }
}

pub fn found_apps() -> Vec<PathBuf> {
    applications()
        .map(|folder| folder.join(APP_FOLDER))
        .filter(|app| app.join(BINARY).is_file())
        .collect()
}

fn applications() -> impl Iterator<Item = PathBuf> {
    [Some(PathBuf::from("/")), absolute_variable("HOME")]
        .into_iter()
        .flatten()
        .map(|folder| folder.join("Applications"))
}

pub fn start_app(app: &Path, _home: &Path) -> Result<(), Failure> {
    let output = hidden_command("/usr/bin/open")
        .arg(app)
        .output()
        .at("start", app)?;
    if output.status.success() {
        return Ok(());
    }
    let text = String::from_utf8_lossy(&output.stderr);
    Err(Failure::io("start", app, text.trim()))
}

pub fn add_closing(done: &mut Done, app: Option<&Path>, _hook_found: bool) {
    let app = app.filter(|app| app.join(BINARY).is_file());
    if let Some(app) = app {
        done.hints.push(if links::is_changed(app) {
            "The Modrinth App starts without Modranth.".to_owned()
        } else {
            STOCK.to_owned()
        });
    }
    done.notes.push(if app.is_some() {
        SETTINGS_STAY.to_owned()
    } else {
        "Your Modranth settings stay in the data of the Modrinth App and do nothing.".to_owned()
    });
    if has_copy_to_open() {
        done.notes
            .push("You can move Modranth to the Trash now.".to_owned());
    }
}

fn has_copy_to_open() -> bool {
    bundle::own()
        .into_iter()
        .chain(applications().map(|folder| folder.join(PROGRAM_BUNDLE)))
        .any(|copy| copy.exists())
}

pub fn window_command(program: &Path) -> Command {
    match bundle::of_program(program) {
        Some(bundle) => bundle::open(bundle, &["-n"]),
        None => hidden_command(program),
    }
}

pub fn silent_command(program: &Path) -> Command {
    match bundle::of_program(program) {
        Some(bundle) => bundle::open(bundle, &["-g", "-n", "-W"]),
        None => hidden_command(program),
    }
}

pub fn continue_as_installed(home: &Path, ask_uninstall: bool) {
    let installed = home.join(PROGRAM_FILE);
    if std::env::current_exe().is_ok_and(|program| same_path(&program, &installed)) {
        return;
    }
    let mut command = window_command(&installed);
    if ask_uninstall {
        command.args(["uninstall", "--window"]);
    }
    if command.status().is_ok_and(|status| status.success()) {
        std::process::exit(0);
    }
}

pub fn leave_terminal(app: Option<&Path>, ask_uninstall: bool) -> bool {
    let Some(bundle) = bundle::own().filter(|_| io::stdout().is_terminal()) else {
        return false;
    };
    let mut command = bundle::open(&bundle, &["-n"]);
    if let Some(app) = app {
        command.arg("--app").arg(app);
    }
    if ask_uninstall {
        command.args(["uninstall", "--window"]);
    }
    command.status().is_ok_and(|status| status.success())
}

pub fn remember_own_program() {
    bundle::remember_own();
}

pub fn program_is_whole(program: &Path) -> bool {
    bundle::is_whole(program) && may_run(program)
}

pub fn unlink(_home: &Path, _record: Option<&Value>, _dry_run: bool) -> Result<Unlinked, Failure> {
    Ok(Unlinked::default())
}

pub fn place_program(program: &Path, _data: &[u8]) -> Result<(), Failure> {
    bundle::place(program)
}

pub fn discard(program: &Path) -> io::Result<()> {
    fs::remove_dir_all(bundle::of_program(program).unwrap_or(program))
}

pub fn named_app(path: &Path) -> Result<PathBuf, Failure> {
    let app = path.canonicalize().map_err(|_| {
        Failure::new(
            Code::AppNotFound,
            format!("There is no app {}.", path.display()),
        )
    })?;
    if !app.join(BINARY).is_file() {
        return Err(Failure::new(
            Code::NotModrinthApp,
            format!("{} is not the Modrinth App.", app.display()),
        ));
    }
    Ok(app)
}

pub fn app_identity(app: &Path) -> Result<AppIdentity, Failure> {
    let identifier = info(app, "CFBundleIdentifier");
    Ok(AppIdentity {
        product: identifier
            .filter(|name| name == APP_IDENTIFIER)
            .map(|_| PRODUCT_NAME.to_owned()),
        version: info(app, "CFBundleShortVersionString"),
    })
}

fn info(app: &Path, key: &str) -> Option<String> {
    let output = hidden_command("/usr/libexec/PlistBuddy")
        .args(["-c", &format!("Print :{key}")])
        .arg(app.join("Contents/Info.plist"))
        .output()
        .ok()
        .filter(|output| output.status.success())?;
    let text = String::from_utf8(output.stdout).ok()?;
    Some(text.trim().to_owned()).filter(|text| !text.is_empty())
}

pub fn check_place(app: &Path) -> Result<(), Failure> {
    if app.starts_with("/Volumes") || app.starts_with("/private/var/folders") {
        return Err(Failure::new(
            Code::NotModrinthApp,
            "The Modrinth App runs from its download. Drag it into Applications, start it once, and try again.",
        ));
    }
    Ok(())
}

pub fn app_architecture(app: &Path) -> Result<Option<&'static str>, Failure> {
    let binary = app.join(BINARY);
    let mut header = Vec::new();
    File::open(&binary)
        .and_then(|file| file.take(8).read_to_end(&mut header))
        .at("read", &binary)?;
    Ok(architecture(&header))
}

pub fn architecture(image: &[u8]) -> Option<&'static str> {
    macho::is_program(image).then_some("macOS")
}

pub fn running(app: Option<&Path>) -> io::Result<Vec<u32>> {
    processes("-axo", app)
}

pub fn is_open_here(app: &Path) -> bool {
    processes("-xo", Some(app)).is_ok_and(|found| !found.is_empty())
}

fn processes(whose: &str, app: Option<&Path>) -> io::Result<Vec<u32>> {
    let output = hidden_command("/bin/ps")
        .args([whose, "pid=,comm="])
        .output()?;
    let binary = app.map(|app| app.join(BINARY));
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| line.trim_start().split_once(' '))
        .filter(|(_, program)| {
            let program = Path::new(program.trim());
            match &binary {
                Some(binary) => program == binary,
                None => program.ends_with(Path::new(APP_FOLDER).join(BINARY)),
            }
        })
        .filter_map(|(pid, _)| pid.parse().ok())
        .collect())
}

pub fn sha256(data: &[u8]) -> io::Result<String> {
    unsafe extern "C" {
        fn CC_SHA256(data: *const c_void, length: u32, digest: *mut u8) -> *mut u8;
    }
    let length = u32::try_from(data.len()).map_err(io::Error::other)?;
    let mut digest = [0u8; 32];
    unsafe { CC_SHA256(data.as_ptr().cast(), length, digest.as_mut_ptr()) };
    Ok(digest.iter().map(|b| format!("{b:02x}")).collect())
}
