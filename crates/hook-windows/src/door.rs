use std::ffi::c_void;
use std::path::Path;
use std::ptr::{null, null_mut};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::{fs, io, mem, thread};

use hook_core::FromPage;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, HWND_MESSAGE, PostMessageW, RegisterClassW,
    WM_APP, WNDCLASSW,
};

use crate::messages::{run_script, wide};
use crate::pipe::{Pipe, Signal};
use crate::{com, log};

const WINDOW_CLASS: &str = "modranth-ai";

static DOOR: Mutex<Option<Door>> = Mutex::new(None);

struct Door {
    page: Arc<Page>,
    window: Window,
    scripts: Vec<String>,
    closed: Arc<Signal>,
}

struct Page(*mut c_void);

unsafe impl Send for Page {}
unsafe impl Sync for Page {}

impl Drop for Page {
    fn drop(&mut self) {
        unsafe { com::release(self.0) };
    }
}

struct Window(HWND);

unsafe impl Send for Window {}

impl Window {
    fn create() -> io::Result<Self> {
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
            Ok(Self(window))
        }
    }
}

impl Drop for Window {
    fn drop(&mut self) {
        unsafe { DestroyWindow(self.0) };
    }
}

fn door() -> MutexGuard<'static, Option<Door>> {
    DOOR.lock().unwrap_or_else(PoisonError::into_inner)
}

pub unsafe fn heard(webview: *mut c_void, word: FromPage<'_>) {
    let Some(folder) = log::folder() else {
        return;
    };
    match word {
        FromPage::Answer(ticket, answer) => hook_core::answered(ticket, answer),
        FromPage::Open => {
            if hook_core::ai_is_on(&folder) && !unsafe { open(&folder, webview) } {
                close(&folder);
            }
        }
        FromPage::Turn(wanted) => {
            let on = hook_core::turn_ai(&folder, wanted) && unsafe { open(&folder, webview) };
            if !on {
                hook_core::turn_ai(&folder, false);
                close(&folder);
            }
            unsafe { run_script(webview, &hook_core::ai_answer(on)) };
        }
    }
}

unsafe fn open(folder: &Path, webview: *mut c_void) -> bool {
    hook_core::page_restarted();
    unsafe { com::add_ref(webview) };
    let page = Arc::new(Page(webview));
    let mut door = door();
    if let Some(door) = door.as_mut() {
        door.page = page;
        return true;
    }
    match listen(folder, page) {
        Ok(opened) => {
            *door = Some(opened);
            true
        }
        Err(error) => {
            log::step(&format!("ai_door failed: {error}"));
            false
        }
    }
}

fn listen(folder: &Path, page: Arc<Page>) -> io::Result<Door> {
    let closed = Arc::new(Signal::new()?);
    let window = Window::create()?;
    let name = format!(r"\\.\pipe\modranth-{}", hook_core::new_secret());
    let secret = hook_core::new_secret();
    let first = Pipe::create(&name, true, &closed)?;
    fs::write(hook_core::door_file(folder), format!("{name}\n{secret}\n"))?;
    let door = Door {
        page,
        window,
        scripts: Vec::new(),
        closed: Arc::clone(&closed),
    };
    thread::Builder::new().spawn(move || wait_for_guests(first, &name, &secret, &closed))?;
    Ok(door)
}

fn wait_for_guests(mut waiting: Pipe, name: &str, secret: &str, closed: &Arc<Signal>) {
    while let Ok(came) = waiting.wait_for_guest() {
        let Ok(next) = Pipe::create(name, false, closed) else {
            return;
        };
        let mut guest = mem::replace(&mut waiting, next);
        if came {
            let secret = secret.to_owned();
            let _ = thread::Builder::new()
                .spawn(move || hook_core::serve(&mut guest, &secret, &run_in_page));
        }
    }
}

fn close(folder: &Path) {
    let _ = fs::remove_file(hook_core::door_file(folder));
    let opened = door().take();
    if let Some(opened) = opened {
        opened.closed.give();
    }
    hook_core::page_restarted();
}

fn run_in_page(script: &str) {
    let is_sent = door().as_mut().is_some_and(|door| {
        door.scripts.push(script.to_owned());
        unsafe { PostMessageW(door.window.0, WM_APP, 0, 0) != 0 }
    });
    if !is_sent {
        hook_core::page_restarted();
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
    let waiting = door()
        .as_mut()
        .map(|door| (Arc::clone(&door.page), mem::take(&mut door.scripts)));
    if let Some((page, scripts)) = waiting {
        for script in scripts {
            unsafe { run_script(page.0, &script) };
        }
    }
    0
}
