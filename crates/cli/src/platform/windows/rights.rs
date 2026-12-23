use std::io;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;

use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use windows_sys::Win32::Security::{
    GetTokenInformation, TOKEN_QUERY, TokenElevationType, TokenElevationTypeFull,
};
use windows_sys::Win32::System::Console::{FreeConsole, GetConsoleProcessList, GetConsoleWindow};
use windows_sys::Win32::System::RemoteDesktop::{
    WTS_CURRENT_SERVER_HANDLE, WTS_CURRENT_SESSION, WTSFreeMemory, WTSQuerySessionInformationW,
    WTSUserName,
};
use windows_sys::Win32::System::SystemInformation::GetSystemWindowsDirectoryW;
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
use windows_sys::Win32::System::WindowsProgramming::GetUserNameW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    ASFW_ANY, AllowSetForegroundWindow, SW_HIDE, ShowWindow,
};

use super::until_nul;
use crate::failure::{Code, Failure, IoContext};

const TITLE: &str = "modranth";
const NOT_NEEDED: &str = "modranth was started as administrator. It does not need these rights, and with them the Modrinth App and every mod would get them too.";

pub fn check_user() -> Result<(), Failure> {
    if is_administrator().at("read the rights of", Path::new("this program"))? {
        return Err(Failure::new(
            Code::Usage,
            "modranth belongs to one user and needs no administrator rights. Run it in a normal terminal.",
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
            "{NOT_NEEDED}\n\nStart it normally now? \"No\" closes modranth, and nothing is changed."
        ))
        .set_buttons(MessageButtons::YesNo)
        .show();
    if answer != MessageDialogResult::Yes {
        return Ok(());
    }
    start_through_explorer().inspect_err(|failure| {
        message
            .set_description(format!(
                "{}\n\nStart modranth again with a double-click.",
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

fn is_administrator() -> io::Result<bool> {
    let mut token = null_mut();
    let mut kind = 0i32;
    let mut size = 0;
    unsafe {
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return Err(io::Error::last_os_error());
        }
        let token = OwnedHandle::from_raw_handle(token);
        let read = GetTokenInformation(
            token.as_raw_handle(),
            TokenElevationType,
            (&raw mut kind).cast(),
            size_of::<i32>() as u32,
            &mut size,
        );
        if read == 0 {
            return Err(io::Error::last_os_error());
        }
    }
    Ok(kind == TokenElevationTypeFull)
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
