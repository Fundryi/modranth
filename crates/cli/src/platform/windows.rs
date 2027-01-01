mod rights;
mod setup;
mod shortcut;

use std::ffi::{OsStr, OsString, c_void};
use std::fs::{self, File};
use std::io::{self, Read};
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::os::windows::io::AsRawHandle;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::ptr::{null, null_mut};

use windows_sys::Win32::Foundation::{
    CloseHandle, ERROR_CANCELLED, ERROR_ELEVATION_REQUIRED, ERROR_FILE_NOT_FOUND,
    ERROR_NO_MORE_FILES, ERROR_SUCCESS, GetLastError, HANDLE_FLAG_INHERIT, INVALID_HANDLE_VALUE,
    SetHandleInformation,
};
use windows_sys::Win32::Security::Cryptography::{BCRYPT_SHA256_ALG_HANDLE, BCryptHash};
use windows_sys::Win32::Storage::FileSystem::{
    BY_HANDLE_FILE_INFORMATION, GetFileInformationByHandle, GetFileVersionInfoSizeW,
    GetFileVersionInfoW, VerQueryValueW,
};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::LibraryLoader::{
    LOAD_LIBRARY_SEARCH_SYSTEM32, SetDefaultDllDirectories,
};
use windows_sys::Win32::System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_DWORD, RegGetValueW};
use windows_sys::Win32::System::RemoteDesktop::ProcessIdToSessionId;
use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
};

use super::{AppIdentity, PRODUCT_NAME, SETTINGS_STAY, STOCK};
use crate::engine::Done;
use crate::failure::{Code, Failure, IoContext};
use crate::files::free_aside;
use crate::release::TEST_BUILD;

pub use rights::{check_user, leave_own_console, offer_normal_start, restart_with_normal_rights};
pub use setup::{Links, unlink};

pub const HOOK_FILE: &str = "pdh.dll";
pub const ASSET: &str = "modranth-windows.exe";
const APP_EXE: &str = "Modrinth App.exe";
pub const APP_LABEL: &str = "App folder:";
pub const APP_KEY: &str = "folder";
pub const APP_HELP: &str =
    "  --app <dir>    Install folder of the Modrinth App (default: found automatically)";
pub const START_HINT: &str = "Start the Modrinth App as usual.";
pub const LATER_NOTE: &str = "You can delete the downloaded file. To repair or remove Modranth later, open Modranth from the Start menu.";
pub const LATER_ROW: (&str, &str) = (
    "Repair or remove it later from the Start menu",
    "You can delete the download",
);
pub const LATER_HINTS: &[&str] = &["You can also type modranth in a new terminal."];
pub const HOME_FILES: &[&str] = &[hook_core::LINK_TEST_FILE];

const RIGHTS_REFUSED: &str = "You answered No, so the Modrinth App did not start. Windows asks because \"Run this program as administrator\" is switched on for the app. Every mod gets these rights too. To switch it off: right-click Modrinth App.exe, Properties, Compatibility.";
const UNINSTALL_KEY: &str = if TEST_BUILD {
    r"Software\modranth-cli-test\Uninstall\Modrinth App"
} else {
    r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Modrinth App"
};
const DISCARDED: &str = "modranth-old-";
const CODE_INTEGRITY_KEY: &str = r"SYSTEM\CurrentControlSet\Control\CI\Policy";
const SMART_APP_CONTROL_VALUE: &str = "VerifiedAndReputablePolicyState";

pub fn check_place(_app: &Path) -> Result<(), Failure> {
    Ok(())
}

pub fn use_system_libraries_only() {
    unsafe { SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32) };
}

pub fn keep_own_streams() {
    for stream in [
        io::stdin().as_raw_handle(),
        io::stdout().as_raw_handle(),
        io::stderr().as_raw_handle(),
    ] {
        unsafe { SetHandleInformation(stream, HANDLE_FLAG_INHERIT, 0) };
    }
}

pub fn default_home() -> Option<PathBuf> {
    Some(local_app_data()?.join("modranth"))
}

pub fn discover_app(recorded: Option<&Path>) -> Result<PathBuf, Failure> {
    usual_folders()
        .into_iter()
        .chain(recorded.map(Path::to_path_buf))
        .find(|dir| dir.join(APP_EXE).is_file())
        .ok_or_else(|| {
            Failure::new(Code::AppNotFound, "The Modrinth App was not found.")
                .with_hint("If it is installed, name its folder with --app <dir>.")
        })
}

pub fn found_apps() -> Vec<PathBuf> {
    Vec::new()
}

pub fn start_app(folder: &Path, _home: &Path) -> Result<(), Failure> {
    let exe = folder.join(APP_EXE);
    let started = Command::new(&exe)
        .current_dir(folder)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(drop);
    match started {
        Err(error) if is_code(&error, ERROR_ELEVATION_REQUIRED) => start_as_administrator(&exe),
        started => started.at("start", &exe),
    }
}

fn start_as_administrator(exe: &Path) -> Result<(), Failure> {
    match shortcut::double_click(exe) {
        Err(error) if is_code(&error, ERROR_CANCELLED) => {
            Err(Failure::new(Code::Cancelled, RIGHTS_REFUSED))
        }
        started => started.at("start", exe),
    }
}

fn is_code(error: &io::Error, code: u32) -> bool {
    error.raw_os_error() == Some(code as i32)
}

pub fn usual_folders() -> Vec<PathBuf> {
    [
        registered_location(),
        local_app_data().map(|d| d.join("Modrinth App")),
    ]
    .into_iter()
    .flatten()
    .collect()
}

pub fn add_closing(done: &mut Done, app: Option<&Path>, hook_found: bool) {
    if app.is_some_and(|folder| folder.join(APP_EXE).is_file()) {
        done.hints.push(STOCK.to_owned());
        done.notes.push(SETTINGS_STAY.to_owned());
        return;
    }
    let place = app.map_or_else(String::new, |folder| format!(" in {}", folder.display()));
    done.notes.push(if hook_found || registered_location().is_none() {
        format!("The Modrinth App is no longer installed{place}. There is nothing more to remove.")
    } else {
        format!(
            "The Modrinth App was not found{place}.\n\
             If you moved or renamed its folder, one file of Modranth, {HOOK_FILE}, may still be in it.\n\
             It does nothing there, and you can delete it."
        )
    });
}

pub fn named_app(folder: &Path) -> Result<PathBuf, Failure> {
    if !folder.join(APP_EXE).is_file() {
        return Err(Failure::new(
            Code::AppNotFound,
            format!("There is no {APP_EXE} in {}.", folder.display()),
        ));
    }
    Ok(folder.to_path_buf())
}

pub fn hook_path(app: &Path, _home: &Path) -> PathBuf {
    app.join(HOOK_FILE)
}

pub fn unpack(asset: &Path, program: &Path, _size_limit: u64) -> io::Result<()> {
    fs::rename(asset, program)
}

pub fn allow_running(_program: &Path) -> io::Result<()> {
    Ok(())
}

fn discard_folder() -> Option<PathBuf> {
    Some(local_app_data()?.join("Temp"))
}

pub fn discard(program: &Path) -> io::Result<()> {
    let Err(error) = fs::remove_file(program) else {
        return Ok(());
    };
    set_aside(program).map(|_| ()).map_err(|_| error)
}

fn set_aside(file: &Path) -> io::Result<PathBuf> {
    let name = file.file_name().unwrap_or_default().to_string_lossy();
    let name = format!("{DISCARDED}{}-{name}", std::process::id());
    if let Some(folder) = discard_folder() {
        let _ = fs::create_dir_all(&folder);
        let place = folder.join(name);
        if fs::rename(file, &place).is_ok() {
            return Ok(place);
        }
    }
    let place = free_aside(file);
    fs::rename(file, &place).map(|()| place)
}

pub fn lower_priority() {}

pub fn sweep() {
    let files = discard_folder().and_then(|folder| fs::read_dir(folder).ok());
    for file in files.into_iter().flatten().flatten() {
        if file.file_name().to_string_lossy().starts_with(DISCARDED) {
            let _ = fs::remove_file(file.path());
        }
    }
}

fn local_app_data() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

fn registered_location() -> Option<PathBuf> {
    let text = setup::read_text(UNINSTALL_KEY, "InstallLocation")?;
    let path = text.trim().trim_matches('"');
    (!path.is_empty()).then(|| PathBuf::from(path))
}

pub fn check_policy() -> Result<(), Failure> {
    match smart_app_control() {
        Policy::Allowed(_) => Ok(()),
        Policy::Blocked(state) => Err(Failure::new(
            Code::SmartAppControl,
            format!(
                "Smart App Control of Windows is {state}. It blocks programs without a signature, and\n\
                 Modranth has none: the Modrinth App would no longer start. Nothing was changed."
            ),
        )),
    }
}

pub fn status_lines(_home: &Path, _app: Option<&Path>) -> Vec<(&'static str, String)> {
    let (Policy::Allowed(state) | Policy::Blocked(state)) = smart_app_control();
    vec![("Smart App Control:", state.to_owned())]
}

enum Policy {
    Allowed(&'static str),
    Blocked(&'static str),
}

fn smart_app_control() -> Policy {
    let (key, value) = (wide(CODE_INTEGRITY_KEY), wide(SMART_APP_CONTROL_VALUE));
    let mut state = 0u32;
    let mut size = size_of::<u32>() as u32;
    let result = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            key.as_ptr(),
            value.as_ptr(),
            RRF_RT_REG_DWORD,
            null_mut(),
            (&raw mut state).cast(),
            &mut size,
        )
    };
    match (result, state) {
        (ERROR_SUCCESS, 0) => Policy::Allowed("off"),
        (ERROR_SUCCESS, 1) => Policy::Blocked("on"),
        (ERROR_SUCCESS, 2) => Policy::Blocked("in evaluation mode"),
        (ERROR_FILE_NOT_FOUND, _) => Policy::Allowed("not present on this Windows version"),
        _ => Policy::Blocked("in a state that could not be read"),
    }
}

pub fn app_identity(app: &Path) -> Result<AppIdentity, Failure> {
    Ok(match version_info(&app.join(APP_EXE)) {
        Some(info) => AppIdentity {
            product: product_name(&info),
            version: hook_core::fixed_product_version(&info),
        },
        None => AppIdentity {
            product: None,
            version: None,
        },
    })
}

fn version_info(path: &Path) -> Option<Vec<u8>> {
    let path = wide(path);
    unsafe {
        let size = GetFileVersionInfoSizeW(path.as_ptr(), null_mut());
        if size == 0 {
            return None;
        }
        let mut info = vec![0u8; size as usize];
        (GetFileVersionInfoW(path.as_ptr(), 0, size, info.as_mut_ptr().cast()) != 0).then_some(info)
    }
}

fn product_name(info: &[u8]) -> Option<String> {
    let (translation, bytes) = query_version(info, r"\VarFileInfo\Translation")?;
    if bytes < 4 {
        return None;
    }
    let translation = translation.cast::<u16>();
    let (language, code_page) = unsafe {
        (
            translation.read_unaligned(),
            translation.add(1).read_unaligned(),
        )
    };
    let block = format!(r"\StringFileInfo\{language:04x}{code_page:04x}\ProductName");
    let (text, chars) = query_version(info, &block)?;
    let text: Vec<u16> = (0..chars as usize)
        .map(|i| unsafe { text.cast::<u16>().add(i).read_unaligned() })
        .collect();
    Some(until_nul(&text).to_string_lossy().into_owned())
}

fn query_version(info: &[u8], block: &str) -> Option<(*const c_void, u32)> {
    let block = wide(block);
    let mut value: *mut c_void = null_mut();
    let mut len = 0u32;
    let found =
        unsafe { VerQueryValueW(info.as_ptr().cast(), block.as_ptr(), &mut value, &mut len) };
    (found != 0 && !value.is_null() && len > 0).then_some((value.cast_const(), len))
}

pub fn app_architecture(app: &Path) -> Result<Option<&'static str>, Failure> {
    let exe = app.join(APP_EXE);
    let mut header = Vec::new();
    File::open(&exe)
        .and_then(|file| file.take(4096).read_to_end(&mut header))
        .at("read", &exe)?;
    Ok(architecture(&header))
}

pub fn architecture(image: &[u8]) -> Option<&'static str> {
    let header = u32::from_le_bytes(image.get(0x3c..0x40)?.try_into().ok()?) as usize;
    if image.get(..2)? != b"MZ" || image.get(header..header.checked_add(4)?)? != b"PE\0\0" {
        return None;
    }
    match image.get(header + 4..header + 6)? {
        [0x64, 0x86] => Some("x64"),
        [0x64, 0xaa] => Some("arm64"),
        [0x4c, 0x01] => Some("x86"),
        _ => None,
    }
}

pub fn is_in_place(file: &File, _path: &Path) -> bool {
    let mut info: BY_HANDLE_FILE_INFORMATION = unsafe { zeroed() };
    let known = unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) };
    known != 0 && info.nNumberOfLinks > 0
}

pub fn is_open_here(app: &Path) -> bool {
    running(Some(app)).is_ok_and(|found| found.into_iter().any(is_in_own_session))
}

fn is_in_own_session(pid: u32) -> bool {
    let session = |pid| {
        let mut session = 0;
        (unsafe { ProcessIdToSessionId(pid, &mut session) } != 0).then_some(session)
    };
    session(pid) == session(std::process::id())
}

pub fn running(app: Option<&Path>) -> io::Result<Vec<u32>> {
    let Some(folder) = app.filter(|folder| folder.is_dir()) else {
        return Ok(Vec::new());
    };
    let folder = folder.canonicalize()?;
    let own_pid = std::process::id();
    let mut found = Vec::new();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return Err(io::Error::last_os_error());
        }
        let mut entry: PROCESSENTRY32W = zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut more = Process32FirstW(snapshot, &mut entry);
        while more != 0 {
            let pid = entry.th32ProcessID;
            let name = until_nul(&entry.szExeFile).to_string_lossy().to_lowercase();
            let is_updater = name != APP_EXE.to_lowercase()
                && name.starts_with(&PRODUCT_NAME.to_lowercase())
                && is_in_own_session(pid);
            let is_ours =
                is_updater || image_path(pid).is_some_and(|image| is_inside(&image, &folder));
            if is_ours && pid != own_pid {
                found.push(pid);
            }
            more = Process32NextW(snapshot, &mut entry);
        }
        let end = GetLastError();
        CloseHandle(snapshot);
        if end != ERROR_NO_MORE_FILES {
            return Err(io::Error::from_raw_os_error(end as i32));
        }
    }
    Ok(found)
}

fn image_path(pid: u32) -> Option<PathBuf> {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if process.is_null() {
            return None;
        }
        let mut buffer = vec![0u16; 32 * 1024];
        let mut len = buffer.len() as u32;
        let ok = QueryFullProcessImageNameW(process, 0, buffer.as_mut_ptr(), &mut len);
        CloseHandle(process);
        (ok != 0).then(|| PathBuf::from(OsString::from_wide(&buffer[..len as usize])))
    }
}

fn is_inside(image: &Path, folder: &Path) -> bool {
    let image = image.canonicalize().unwrap_or_else(|_| image.to_path_buf());
    let mut parts = image.components();
    folder.components().all(|wanted| {
        parts.next().is_some_and(|part| {
            part.as_os_str().to_string_lossy().to_lowercase()
                == wanted.as_os_str().to_string_lossy().to_lowercase()
        })
    })
}

pub fn same_path(a: &Path, b: &Path) -> bool {
    let canonical = |p: &Path| {
        p.canonicalize()
            .or_else(|_| std::path::absolute(p))
            .unwrap_or_else(|_| p.to_path_buf())
            .to_string_lossy()
            .trim_start_matches(r"\\?\")
            .trim_end_matches('\\')
            .to_lowercase()
    };
    canonical(a) == canonical(b)
}

pub fn sha256(data: &[u8]) -> io::Result<String> {
    let mut digest = [0u8; 32];
    let len = u32::try_from(data.len()).map_err(io::Error::other)?;
    let status = unsafe {
        BCryptHash(
            BCRYPT_SHA256_ALG_HANDLE,
            null(),
            0,
            data.as_ptr(),
            len,
            digest.as_mut_ptr(),
            digest.len() as u32,
        )
    };
    if status != 0 {
        return Err(io::Error::other(format!(
            "SHA-256 failed with status {status:#x}"
        )));
    }
    Ok(digest.iter().map(|b| format!("{b:02x}")).collect())
}

pub fn wide(text: impl AsRef<OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain(Some(0)).collect()
}

fn until_nul(text: &[u16]) -> OsString {
    OsString::from_wide(text.split(|&c| c == 0).next().unwrap_or_default())
}
