mod links;
mod macho;

use std::ffi::c_void;
use std::fs::{self, File};
use std::io::{self, Read};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use super::{AppIdentity, SETTINGS_STAY, STOCK, hidden_command};
use crate::engine::Done;
use crate::failure::{Code, Failure, IoContext};

pub use links::{Links, app_updated, clean_up, status_lines, take_out};

pub const HOOK_FILE: &str = "libmodranth.dylib";
pub const PROGRAM_FILE: &str = "modranth";
pub const ASSET: &str = "modranth-macos-universal.zip";
pub const PRODUCT_NAME: &str = "Modrinth App";
pub const APP_LABEL: &str = "App:";
pub const APP_KEY: &str = "folder";
pub const APP_HELP: &str = "  --app <app>    The Modrinth App, if it is not in Applications";
pub const START_HINT: &str = "Start the Modrinth App as always.";
pub const LATER_NOTE: &str = "Keep modranth in Applications to update, repair or remove it later.";
pub const LATER_HINTS: &[&str] = &[];
pub const HOME_FILES: &[&str] = &[HOOK_FILE];

const APP_FOLDER: &str = "Modrinth App.app";
const APP_IDENTIFIER: &str = "ModrinthApp";
const BINARY: &str = "Contents/MacOS/Modrinth App";
const PROGRAM_IN_BUNDLE: &str = "Contents/MacOS/modranth";
const OPENED_BUNDLE: &str = "MODRANTH_OPENED_APP";
const PROGRAM_IN_ASSET: &str = "modranth.app/Contents/MacOS/modranth";

pub fn check_user() -> Result<(), Failure> {
    unsafe extern "C" {
        fn geteuid() -> u32;
    }
    if unsafe { geteuid() } == 0 {
        return Err(Failure::new(
            Code::Usage,
            "modranth belongs to one user and needs no root rights. Run it without sudo.",
        ));
    }
    Ok(())
}

fn user_folder() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
}

pub fn default_home() -> Option<PathBuf> {
    let base = user_folder()?.join("Library/Application Support");
    Some(hook_core::our_folder(&base, "modranth"))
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
    [Some(PathBuf::from("/")), user_folder()]
        .into_iter()
        .flatten()
        .map(|folder| folder.join("Applications").join(APP_FOLDER))
        .filter(|app| app.join(BINARY).is_file())
        .collect()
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

pub fn usual_folders() -> Vec<PathBuf> {
    Vec::new()
}

pub fn add_closing(done: &mut Done, app: Option<&Path>, _hook_found: bool) {
    let app = app.filter(|app| app.join(BINARY).is_file());
    if let Some(app) = app {
        done.hints.push(if links::is_changed(app) {
            "The Modrinth App starts without modranth.".to_owned()
        } else {
            STOCK.to_owned()
        });
    }
    done.notes.push(if app.is_some() {
        SETTINGS_STAY.to_owned()
    } else {
        "Your modranth settings stay in the data of the Modrinth App and do nothing.".to_owned()
    });
    if own_bundle().is_some() {
        done.notes
            .push("You can move modranth to the Trash now.".to_owned());
    }
}

fn own_bundle() -> Option<PathBuf> {
    let program = std::env::current_exe().ok()?;
    let bundle = program.ancestors().nth(3)?;
    if bundle.join(PROGRAM_IN_BUNDLE) == program {
        return Some(bundle.to_path_buf());
    }
    let opened = PathBuf::from(std::env::var_os(OPENED_BUNDLE)?);
    opened.join(PROGRAM_IN_BUNDLE).is_file().then_some(opened)
}

pub fn window_command(program: &Path) -> Command {
    match own_bundle() {
        Some(bundle) => {
            let mut command = hidden_command("/usr/bin/open");
            command.arg("-n").arg(bundle).arg("--args");
            command
        }
        None => hidden_command(program),
    }
}

pub fn continue_as_installed(home: &Path, ask_uninstall: bool) {
    let installed = home.join(PROGRAM_FILE);
    if std::env::current_exe().is_ok_and(|program| same_path(&program, &installed)) {
        return;
    }
    let mut command = Command::new(installed);
    if let Some(bundle) = own_bundle() {
        command.env(OPENED_BUNDLE, bundle);
    }
    if ask_uninstall {
        command.args(["uninstall", "--window"]);
    }
    let _ = command.exec();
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

pub fn app_identity(app: &Path) -> AppIdentity {
    let identifier = info(app, "CFBundleIdentifier");
    AppIdentity {
        product: identifier
            .filter(|name| name == APP_IDENTIFIER)
            .map(|_| PRODUCT_NAME.to_owned()),
        version: info(app, "CFBundleShortVersionString"),
    }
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

pub fn hook_path(_app: &Path, home: &Path) -> PathBuf {
    home.join(HOOK_FILE)
}

pub fn unpack(archive: &Path, program: &Path, size_limit: u64) -> io::Result<()> {
    let list = unzip(archive, &["-Z1"], &[], size_limit)?;
    let programs = list
        .split(|&b| b == b'\n')
        .filter(|name| *name == PROGRAM_IN_ASSET.as_bytes());
    if programs.count() != 1 {
        return Err(io::Error::other("it does not hold exactly one program"));
    }
    let data = unzip(archive, &["-p"], &[PROGRAM_IN_ASSET], size_limit)?;
    if !macho::is_program(&data) {
        return Err(io::Error::other("it does not hold a program"));
    }
    fs::write(program, data)?;
    fs::remove_file(archive)?;
    allow_running(program)
}

fn unzip(archive: &Path, options: &[&str], names: &[&str], size_limit: u64) -> io::Result<Vec<u8>> {
    let mut unzip = hidden_command("/usr/bin/unzip")
        .args(options)
        .arg(archive)
        .args(names)
        .env_remove("UNZIP")
        .env_remove("UNZIPOPT")
        .env_remove("ZIPINFO")
        .env_remove("ZIPINFOOPT")
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut data = Vec::new();
    let output = unzip.stdout.take().expect("the output is piped");
    let read = output.take(size_limit + 1).read_to_end(&mut data);
    let status = unzip.wait()?;
    read?;
    if data.len() as u64 > size_limit {
        return Err(io::Error::other("it is too large"));
    }
    if !status.success() {
        return Err(io::Error::other("it is damaged"));
    }
    Ok(data)
}

pub fn allow_running(program: &Path) -> io::Result<()> {
    fs::set_permissions(program, fs::Permissions::from_mode(0o755))
}

pub fn discard(program: &Path) -> io::Result<()> {
    fs::remove_file(program)
}

pub fn set_aside(_file: &Path) -> io::Result<PathBuf> {
    Err(io::ErrorKind::Unsupported.into())
}

pub fn lower_priority() {
    unsafe extern "C" {
        fn nice(increment: std::ffi::c_int) -> std::ffi::c_int;
    }
    unsafe { nice(10) };
}

pub fn sweep() {}

pub fn check_policy() -> Result<(), Failure> {
    Ok(())
}

pub fn same_path(a: &Path, b: &Path) -> bool {
    let canonical = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    canonical(a) == canonical(b)
}

pub fn running(app: Option<&Path>) -> io::Result<Vec<u32>> {
    let output = hidden_command("/bin/ps")
        .args(["-axo", "pid=,comm="])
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
