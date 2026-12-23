mod defaults;
mod entry;
mod links;

use std::ffi::{OsStr, OsString};
use std::fs::{self, DirBuilder, File};
use std::io::{self, Read};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use sha2::{Digest, Sha256};

use super::{AppIdentity, SETTINGS_STAY, STOCK};
use crate::engine::Done;
use crate::failure::{Code, Failure, IoContext};

pub use links::{Links, clean_up, status_lines, unlink};

pub const HOOK_FILE: &str = "libmodranth.so";
pub const PROGRAM_FILE: &str = "modranth";
#[cfg(target_arch = "x86_64")]
pub const ASSET: &str = "modranth-linux-x64.tar.gz";
#[cfg(target_arch = "aarch64")]
pub const ASSET: &str = "modranth-linux-arm64.tar.gz";
pub const PRODUCT_NAME: &str = "Modrinth App";
pub const APP_LABEL: &str = "App file:";
pub const APP_KEY: &str = "file";
pub const APP_HELP: &str = "  --app <file>   Program file of the Modrinth App: the AppImage, or
                 /usr/bin/ModrinthApp (default: found automatically)";
pub const START_HINT: &str = "Start the Modrinth App from the menu.";
pub const LATER_NOTE: &str = "You can delete the downloaded file. To update, repair or remove modranth later, open modranth from the app menu.";
pub const LATER_HINTS: &[&str] = &["You can also type modranth in a terminal."];
pub const HOME_FILES: &[&str] = &[HOOK_FILE, links::ICON_FILE];

const APP_BINARY: &str = "ModrinthApp";
const PACKAGED_APP: &str = "/usr/bin/ModrinthApp";
const BINARY_IN_IMAGE: &str = "usr/bin/ModrinthApp";
const PRODUCT_MARKER: &[u8] = b"modrinth/theseus/";
const VERSION_MARKER: &[u8] = b"Environment\nApp version: ";
const IMAGE_MAGIC: &[u8] = b"AI\x02";
const EXTRACT_OPTION: &str = "--appimage-extract";
const RUNTIME_LIMIT: u64 = 4 * 1024 * 1024;
const IMAGE_FOLDERS: [&str; 7] = [
    "Applications",
    "AppImages",
    "Downloads",
    "Desktop",
    ".local/bin",
    "bin",
    "",
];

pub fn check_user() -> Result<(), Failure> {
    if own_uid().at("read", Path::new("/proc/self"))? == 0 {
        return Err(Failure::new(
            Code::Usage,
            "modranth belongs to one user and needs no root rights. Run it without sudo.",
        ));
    }
    Ok(())
}

pub fn default_home() -> Option<PathBuf> {
    Some(hook_core::our_folder(&data_home()?, "modranth"))
}

fn data_home() -> Option<PathBuf> {
    xdg_folder("XDG_DATA_HOME", ".local/share")
}

fn config_home() -> Option<PathBuf> {
    xdg_folder("XDG_CONFIG_HOME", ".config")
}

fn xdg_folder(variable: &str, default: &str) -> Option<PathBuf> {
    absolute_variable(variable).or_else(|| Some(absolute_variable("HOME")?.join(default)))
}

fn absolute_variable(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .map(PathBuf::from)
        .filter(|path| path.is_absolute())
}

pub fn discover_app(recorded: Option<&Path>) -> Result<PathBuf, Failure> {
    if let Some(app) = recorded.filter(|app| app.is_file()) {
        return Ok(app.to_path_buf());
    }
    match found_apps().as_slice() {
        [app] => Ok(app.clone()),
        [] => Err(Failure::new(
            Code::AppNotFound,
            "The Modrinth App was not found: there is no ModrinthApp program and no Modrinth AppImage in\n\
             ~/Applications, ~/AppImages, ~/Downloads, ~/Desktop, ~/.local/bin, ~/bin or your home folder.",
        )
        .with_hint("Name the file yourself: --app <file>")),
        several => {
            let list: Vec<String> = several
                .iter()
                .map(|app| format!("  {}", app.display()))
                .collect();
            Err(Failure::new(
                Code::AppNotFound,
                format!("There is more than one Modrinth App:\n{}", list.join("\n")),
            )
            .with_hint("Choose one with --app <file>"))
        }
    }
}

pub fn found_apps() -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = std::env::var_os("PATH")
        .iter()
        .flat_map(std::env::split_paths)
        .filter(|folder| folder.is_absolute())
        .map(|folder| folder.join(APP_BINARY))
        .filter(|file| file.is_file())
        .chain(images_in_usual_folders())
        .filter_map(|file| file.canonicalize().ok())
        .collect();
    found.sort();
    found.dedup();
    found
}

pub fn start_app(app: &Path, home: &Path) -> Result<(), Failure> {
    let entry = data_home().map(|folder| folder.join("applications").join(entry::ID));
    if let Some(entry) = entry.filter(|entry| entry.is_file())
        && succeeds(Command::new("gio").arg("launch").arg(entry)).is_ok_and(|done| done)
    {
        return Ok(());
    }
    let mut command = Command::new("setsid");
    command.arg("--fork");
    let hook = home.join(HOOK_FILE);
    if hook.is_file() {
        let mut preload = OsString::from("LD_PRELOAD=");
        preload.push(hook);
        command.arg("env").arg(preload);
    }
    match succeeds(command.arg(app)).at("start", app)? {
        true => Ok(()),
        false => Err(Failure::io("start", app, "the system refused it")),
    }
}

fn succeeds(command: &mut Command) -> io::Result<bool> {
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
}

pub fn usual_folders() -> Vec<PathBuf> {
    Vec::new()
}

pub fn add_closing(done: &mut Done, app: Option<&Path>, _hook_found: bool) {
    match app.filter(|file| !file.exists()) {
        None => {
            done.hints.push(STOCK.to_owned());
            done.notes.push(format!(
                "{SETTINGS_STAY}\nIf the system search does not find the app right away, log out and in again."
            ));
        }
        Some(file) => done.notes.push(format!(
            "The Modrinth App was not found at {}.\n\
             modranth never changes the app's own files, so nothing of modranth is left in it.",
            file.display()
        )),
    }
}

fn images_in_usual_folders() -> Vec<PathBuf> {
    let Some(home) = absolute_variable("HOME") else {
        return Vec::new();
    };
    IMAGE_FOLDERS
        .iter()
        .filter_map(|folder| fs::read_dir(home.join(folder)).ok())
        .flatten()
        .flatten()
        .filter(|item| {
            let name = item.file_name().to_string_lossy().to_lowercase();
            name.contains("modrinth") && name.ends_with(".appimage")
        })
        .map(|item| item.path())
        .filter(|file| is_image(file))
        .collect()
}

pub fn is_image(file: &Path) -> bool {
    let mut magic = [0u8; 11];
    File::open(file)
        .and_then(|mut f| f.read_exact(&mut magic))
        .is_ok()
        && magic.starts_with(b"\x7fELF")
        && magic.ends_with(IMAGE_MAGIC)
}

pub fn named_app(path: &Path) -> Result<PathBuf, Failure> {
    let not_found = |text: String| Failure::new(Code::AppNotFound, text);
    let Ok(app) = path.canonicalize() else {
        return Err(not_found(format!("There is no file {}.", path.display())));
    };
    let mode = fs::metadata(&app).at("read", &app)?;
    if !mode.is_file() {
        return Err(not_found(format!(
            "{} is a folder. Choose the program file: the AppImage, or /usr/bin/ModrinthApp.",
            app.display()
        )));
    }
    if mode.permissions().mode() & 0o111 == 0 {
        return Err(not_found(format!(
            "{} is not allowed to run as a program. Allow it in the properties of the file, then try again.",
            app.display()
        ))
        .with_hint(format!(
            "Or run:\n  chmod +x '{}'",
            app.to_string_lossy().replace('\'', r"'\''")
        )));
    }
    Ok(app)
}

pub fn app_identity(app: &Path) -> AppIdentity {
    let binary = if is_image(app) {
        extract(app, BINARY_IN_IMAGE)
    } else {
        fs::read(app).ok()
    }
    .unwrap_or_default();
    AppIdentity {
        product: position(&binary, PRODUCT_MARKER).map(|_| PRODUCT_NAME.to_owned()),
        version: app_version(&binary),
    }
}

pub fn check_place(app: &Path) -> Result<(), Failure> {
    if is_image(app) || app == Path::new(PACKAGED_APP) {
        return Ok(());
    }
    Err(Failure::new(
        Code::NotModrinthApp,
        format!(
            "{} is the Modrinth App, but modranth works only with its AppImage or with {PACKAGED_APP}.\n\
             Install the official AppImage or package and try again.",
            app.display()
        ),
    ))
}

fn app_version(binary: &[u8]) -> Option<String> {
    let start = position(binary, VERSION_MARKER)? + VERSION_MARKER.len();
    let version = binary[start..].split(|&b| b == b'\n').next()?;
    let valid = (1..=64).contains(&version.len())
        && version
            .iter()
            .all(|b| b.is_ascii_alphanumeric() || b"+-.".contains(b));
    valid.then(|| String::from_utf8_lossy(version).into_owned())
}

fn position(data: &[u8], wanted: &[u8]) -> Option<usize> {
    data.windows(wanted.len()).position(|w| w == wanted)
}

fn extract(image: &Path, inner: &str) -> Option<Vec<u8>> {
    let mut runtime = Vec::new();
    File::open(image)
        .and_then(|file| file.take(RUNTIME_LIMIT).read_to_end(&mut runtime))
        .ok()?;
    position(&runtime, EXTRACT_OPTION.as_bytes())?;
    let folder = std::env::temp_dir().join(format!("modranth-{}", std::process::id()));
    DirBuilder::new().mode(0o700).create(&folder).ok()?;
    let _ = Command::new(image)
        .args([EXTRACT_OPTION, inner])
        .current_dir(&folder)
        .env_remove("LD_PRELOAD")
        .env_remove("TARGET_APPIMAGE")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    let data = fs::read(folder.join("squashfs-root").join(inner)).ok();
    let _ = fs::remove_dir_all(&folder);
    data
}

pub fn app_architecture(app: &Path) -> Result<Option<&'static str>, Failure> {
    let mut header = Vec::new();
    File::open(app)
        .and_then(|file| file.take(64).read_to_end(&mut header))
        .at("read", app)?;
    Ok(architecture(&header))
}

pub fn architecture(image: &[u8]) -> Option<&'static str> {
    if !image.starts_with(b"\x7fELF") {
        return None;
    }
    match image.get(18..20)? {
        [0x3e, 0] => Some("x64"),
        [0xb7, 0] => Some("arm64"),
        [0x03, 0] => Some("x86"),
        _ => None,
    }
}

pub fn hook_path(_app: &Path, home: &Path) -> PathBuf {
    home.join(HOOK_FILE)
}

pub fn unpack(archive: &Path, program: &Path, size_limit: u64) -> io::Result<()> {
    let name = ASSET.trim_end_matches(".tar.gz");
    let list = tar(archive, &["-tz"], size_limit)?;
    if list != format!("{name}\n").into_bytes() {
        return Err(io::Error::other("it does not hold exactly one program"));
    }
    let data = tar(archive, &["-xzO", name], size_limit)?;
    if !data.starts_with(b"\x7fELF") {
        return Err(io::Error::other("it does not hold a program"));
    }
    fs::write(program, data)?;
    fs::remove_file(archive)?;
    allow_running(program)
}

fn tar(archive: &Path, arguments: &[&str], size_limit: u64) -> io::Result<Vec<u8>> {
    let mut tar = super::hidden_command("tar")
        .args(arguments)
        .env_remove("TAR_OPTIONS")
        .stdin(File::open(archive)?)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    let mut data = Vec::new();
    let output = tar.stdout.take().expect("the output is piped");
    let read = output.take(size_limit + 1).read_to_end(&mut data);
    let status = tar.wait()?;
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
    let own_uid = own_uid()?;
    let mut found = Vec::new();
    for item in fs::read_dir("/proc")?.flatten() {
        let Some(pid) = item.file_name().to_str().and_then(|n| n.parse().ok()) else {
            continue;
        };
        let process = item.path();
        if !fs::metadata(&process).is_ok_and(|m| m.uid() == own_uid) {
            continue;
        }
        let is_app = match fs::read_link(process.join("exe")) {
            Ok(exe) => {
                let exe = exe.to_string_lossy();
                let exe = Path::new(exe.strip_suffix(" (deleted)").unwrap_or(&exe));
                exe.file_name() == Some(OsStr::new(APP_BINARY)) || Some(exe) == app
            }
            Err(_) => fs::read_to_string(process.join("comm"))
                .is_ok_and(|name| name.trim_end() == APP_BINARY),
        };
        if is_app {
            found.push(pid);
        }
    }
    Ok(found)
}

fn own_uid() -> io::Result<u32> {
    fs::metadata("/proc/self").map(|m| m.uid())
}

pub fn sha256(data: &[u8]) -> io::Result<String> {
    Ok(Sha256::digest(data)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect())
}
