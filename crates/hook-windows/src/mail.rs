use std::ffi::c_void;
use std::ptr::{null, null_mut};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::{io, mem};

use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, HWND_MESSAGE, PostMessageW, RegisterClassW, WM_APP, WNDCLASSW,
};

use crate::com;
use crate::messages::{run_script, wide};

const WINDOW_CLASS: &str = "modranth";

static MAIL: Mutex<Option<Mail>> = Mutex::new(None);

struct Mail {
    page: Page,
    window: HWND,
    scripts: Vec<String>,
}

unsafe impl Send for Mail {}

struct Page(*mut c_void);

impl Page {
    unsafe fn new(webview: *mut c_void) -> Self {
        unsafe { com::add_ref(webview) };
        Self(webview)
    }
}

impl Drop for Page {
    fn drop(&mut self) {
        unsafe { com::release(self.0) };
    }
}

fn mail() -> MutexGuard<'static, Option<Mail>> {
    MAIL.lock().unwrap_or_else(PoisonError::into_inner)
}

pub unsafe fn remember(webview: *mut c_void) -> io::Result<()> {
    let page = unsafe { Page::new(webview) };
    let mut mail = mail();
    let old = if let Some(mail) = mail.as_mut() {
        Some(mem::replace(&mut mail.page, page))
    } else {
        let window = create_window()?;
        *mail = Some(Mail {
            page,
            window,
            scripts: Vec::new(),
        });
        None
    };
    drop(mail);
    drop(old);
    Ok(())
}

pub fn send(script: &str) -> bool {
    mail().as_mut().is_some_and(|mail| {
        mail.scripts.push(script.to_owned());
        unsafe { PostMessageW(mail.window, WM_APP, 0, 0) != 0 }
    })
}

pub fn forget_waiting() {
    if let Some(mail) = mail().as_mut() {
        mail.scripts.clear();
    }
}

fn create_window() -> io::Result<HWND> {
    let name = wide(WINDOW_CLASS);
    unsafe {
        let program = GetModuleHandleW(null());
        let mut class: WNDCLASSW = mem::zeroed();
        class.lpfnWndProc = Some(window_message);
        class.hInstance = program;
        class.lpszClassName = name.as_ptr();
        RegisterClassW(&class);
        let window = CreateWindowExW(
            0,
            name.as_ptr(),
            null(),
            0,
            0,
            0,
            0,
            0,
            HWND_MESSAGE,
            null_mut(),
            program,
            null(),
        );
        if window.is_null() {
            return Err(io::Error::last_os_error());
        }
        Ok(window)
    }
}

unsafe extern "system" fn window_message(
    window: HWND,
    message: u32,
    wide: WPARAM,
    long: LPARAM,
) -> LRESULT {
    if message != WM_APP {
        return unsafe { DefWindowProcW(window, message, wide, long) };
    }
    let waiting = mail().as_mut().map(|mail| {
        (
            unsafe { Page::new(mail.page.0) },
            mem::take(&mut mail.scripts),
        )
    });
    if let Some((page, scripts)) = waiting {
        let is_app = |script: &String| unsafe { run_script(page.0, script) };
        if !scripts.iter().all(is_app) {
            hook_core::page_restarted();
        }
    }
    0
}
