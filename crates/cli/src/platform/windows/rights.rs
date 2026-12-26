use std::io;
use std::mem::zeroed;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::{null, null_mut};

use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::Security::{
    DuplicateTokenEx, GetTokenInformation, SecurityImpersonation, TOKEN_ACCESS_MASK,
    TOKEN_ADJUST_DEFAULT, TOKEN_ADJUST_SESSIONID, TOKEN_ASSIGN_PRIMARY, TOKEN_DUPLICATE,
    TOKEN_QUERY, TokenElevationType, TokenElevationTypeFull, TokenPrimary,
};
use windows_sys::Win32::System::Console::{FreeConsole, GetConsoleProcessList, GetConsoleWindow};
use windows_sys::Win32::System::RemoteDesktop::{
    WTS_CURRENT_SERVER_HANDLE, WTS_CURRENT_SESSION, WTSFreeMemory, WTSQuerySessionInformationW,
    WTSUserName,
};
use windows_sys::Win32::System::SystemInformation::GetSystemWindowsDirectoryW;
use windows_sys::Win32::System::Threading::{
    BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW, CreateProcessWithTokenW, GetCurrentProcess,
    OpenProcess, OpenProcessToken, PROCESS_INFORMATION, PROCESS_QUERY_LIMITED_INFORMATION,
    STARTF_USESHOWWINDOW, STARTUPINFOW,
};
use windows_sys::Win32::System::WindowsProgramming::GetUserNameW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    ASFW_ANY, AllowSetForegroundWindow, GetShellWindow, GetWindowThreadProcessId, SW_HIDE,
    ShowWindow,
};
use windows_sys::core::BOOL;

use super::{until_nul, wide};
use crate::failure::{Code, Failure, IoContext};

const TITLE: &str = "Modranth";
const NOT_NEEDED: &str = "Modranth was started as administrator. It does not need these rights, and with them the Modrinth App and every mod would get them too.";

pub fn check_user() -> Result<(), Failure> {
    if is_administrator().at("read the rights of", Path::new("this program"))? {
        return Err(Failure::new(
            Code::Usage,
            "Modranth belongs to one user and needs no administrator rights. Run it in a normal terminal.",
        ));
    }
    Ok(())
}

pub fn offer_normal_start() -> Result<(), Failure> {
    leave_own_console();
    let message = MessageDialog::new()
        .set_title(TITLE)
        .set_level(MessageLevel::Warning);
    if !is_user_of_the_desktop() {
        message
            .set_description(format!(
                "{NOT_NEEDED}\n\nIt was also started with another account than the one you are logged in with. Nothing was changed. Start it again with a double-click."
            ))
            .show();
        return Ok(());
    }
    let answer = message
        .clone()
        .set_description(format!(
            "{NOT_NEEDED}\n\nStart it normally now? \"No\" closes Modranth, and nothing is changed."
        ))
        .set_buttons(MessageButtons::YesNo)
        .show();
    if answer != MessageDialogResult::Yes {
        return Ok(());
    }
    start_through_explorer().inspect_err(|failure| {
        message
            .set_description(format!(
                "{}\n\nStart Modranth again with a double-click.",
                failure.message
            ))
            .show();
    })
}

pub fn leave_own_console() {
    let mut processes = [0u32; 2];
    unsafe {
        if GetConsoleProcessList(processes.as_mut_ptr(), 2) == 1 {
            ShowWindow(GetConsoleWindow(), SW_HIDE);
            FreeConsole();
        }
    }
}

pub fn restart_with_normal_rights(command: &str) -> bool {
    is_administrator().unwrap_or(false)
        && is_user_of_the_desktop()
        && start_like_the_desktop(command).is_ok()
}

fn start_like_the_desktop(command: &str) -> io::Result<()> {
    let program = std::env::current_exe()?;
    let mut line = wide(format!("\"{}\" {command}", program.display()));
    let startup = STARTUPINFOW {
        cb: size_of::<STARTUPINFOW>() as u32,
        dwFlags: STARTF_USESHOWWINDOW,
        wShowWindow: SW_HIDE as u16,
        ..unsafe { zeroed() }
    };
    let mut started: PROCESS_INFORMATION = unsafe { zeroed() };
    let mut token = null_mut();
    unsafe {
        let mut pid = 0;
        GetWindowThreadProcessId(GetShellWindow(), &mut pid);
        let desktop = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        succeeded(i32::from(!desktop.is_null()))?;
        let desktop = OwnedHandle::from_raw_handle(desktop);
        let desktop = token_of(desktop.as_raw_handle(), TOKEN_QUERY | TOKEN_DUPLICATE)?;
        if has_full_rights(&desktop)? {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        succeeded(DuplicateTokenEx(
            desktop.as_raw_handle(),
            TOKEN_QUERY
                | TOKEN_DUPLICATE
                | TOKEN_ASSIGN_PRIMARY
                | TOKEN_ADJUST_DEFAULT
                | TOKEN_ADJUST_SESSIONID,
            null(),
            SecurityImpersonation,
            TokenPrimary,
            &mut token,
        ))?;
        let token = OwnedHandle::from_raw_handle(token);
        succeeded(CreateProcessWithTokenW(
            token.as_raw_handle(),
            0,
            wide(&program).as_ptr(),
            line.as_mut_ptr(),
            CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS,
            null(),
            null(),
            &startup,
            &mut started,
        ))?;
        drop(OwnedHandle::from_raw_handle(started.hThread));
        drop(OwnedHandle::from_raw_handle(started.hProcess));
    }
    Ok(())
}

fn is_administrator() -> io::Result<bool> {
    has_full_rights(&token_of(unsafe { GetCurrentProcess() }, TOKEN_QUERY)?)
}

fn token_of(process: HANDLE, access: TOKEN_ACCESS_MASK) -> io::Result<OwnedHandle> {
    let mut token = null_mut();
    unsafe {
        succeeded(OpenProcessToken(process, access, &mut token))?;
        Ok(OwnedHandle::from_raw_handle(token))
    }
}

fn has_full_rights(token: &OwnedHandle) -> io::Result<bool> {
    let mut kind = 0i32;
    let mut size = 0;
    succeeded(unsafe {
        GetTokenInformation(
            token.as_raw_handle(),
            TokenElevationType,
            (&raw mut kind).cast(),
            size_of::<i32>() as u32,
            &mut size,
        )
    })?;
    Ok(kind == TokenElevationTypeFull)
}

fn succeeded(result: BOOL) -> io::Result<()> {
    if result == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

fn is_user_of_the_desktop() -> bool {
    let mut own = [0u16; 257];
    let mut len = own.len() as u32;
    let mut text = null_mut();
    let mut bytes = 0;
    unsafe {
        if GetUserNameW(own.as_mut_ptr(), &mut len) == 0
            || WTSQuerySessionInformationW(
                WTS_CURRENT_SERVER_HANDLE,
                WTS_CURRENT_SESSION,
                WTSUserName,
                &mut text,
                &mut bytes,
            ) == 0
        {
            return false;
        }
        let user = until_nul(std::slice::from_raw_parts(text, bytes as usize / 2));
        WTSFreeMemory(text.cast());
        user.eq_ignore_ascii_case(until_nul(&own))
    }
}

fn start_through_explorer() -> Result<(), Failure> {
    let program = std::env::current_exe().at("find", Path::new("this program"))?;
    let mut folder = [0u16; 260];
    unsafe {
        GetSystemWindowsDirectoryW(folder.as_mut_ptr(), folder.len() as u32);
        AllowSetForegroundWindow(ASFW_ANY);
    }
    let explorer = PathBuf::from(until_nul(&folder)).join("explorer.exe");
    Command::new(&explorer)
        .raw_arg(format!("\"{}\"", program.display()))
        .spawn()
        .map(drop)
        .at("start", &explorer)
}
