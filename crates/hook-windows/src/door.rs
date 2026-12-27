use std::ffi::c_void;
use std::path::Path;
use std::ptr::{null, null_mut};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use std::{fs, io, mem, thread};

use hook_core::{FromPage, Keys, Place};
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
const PAUSE_AFTER_FAILURE: Duration = Duration::from_secs(1);

static DOOR: Mutex<Option<Door>> = Mutex::new(None);

struct Door {
    page: Arc<Page>,
    window: Window,
    scripts: Vec<String>,
    closed: Arc<Signal>,
}

impl Door {
    fn send(&mut self, script: &str) -> bool {
        self.scripts.push(script.to_owned());
        unsafe { PostMessageW(self.window.0, WM_APP, 0, 0) != 0 }
    }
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
        FromPage::Holds(tickets) => hook_core::page_holds(&tickets),
        FromPage::Open if hook_core::ai_is_on(&folder) => {
            if let Err(why) = unsafe { open(&folder, webview) } {
                hook_core::note_failed_door(&folder, &why);
                unsafe { run_script(webview, &hook_core::ai_answer(false, &why)) };
            }
        }
        FromPage::Open => {
            close(&folder);
            unsafe { run_script(webview, &hook_core::ai_answer(false, "")) };
        }
        FromPage::Turn(false) => {
            let on = hook_core::turn_ai(&folder, false);
            close(&folder);
            unsafe { run_script(webview, &hook_core::ai_answer(on, "")) };
        }
        FromPage::Turn(true) => {
            let opened = if hook_core::turn_ai(&folder, true) {
                unsafe { open(&folder, webview) }
            } else {
                Err(String::new())
            };
            if opened.is_err() {
                hook_core::turn_ai(&folder, false);
                close(&folder);
            }
            let why = opened.as_ref().err().map_or("", String::as_str);
            unsafe { run_script(webview, &hook_core::ai_answer(opened.is_ok(), why)) };
        }
    }
}

unsafe fn open(folder: &Path, webview: *mut c_void) -> Result<(), String> {
    unsafe { com::add_ref(webview) };
    let page = Arc::new(Page(webview));
    let mut door = door();
    if let Some(door) = door.as_mut() {
        door.page = page;
        hook_core::page_opened(|script| {
            door.send(script);
        });
        return Ok(());
    }
    match listen(folder, page) {
        Ok(opened) => {
            *door = Some(opened);
            Ok(())
        }
        Err(error) => {
            drop(door);
            log::step(&format!("ai_door failed: {error}"));
            close(folder);
            Err(error.to_string())
        }
    }
}

fn listen(folder: &Path, page: Arc<Page>) -> io::Result<Door> {
    let closed = Arc::new(Signal::new()?);
    let window = Window::create()?;
    let name = format!(r"\\.\pipe\modranth-{}", hook_core::new_secret());
    let keys = Arc::new(Keys::new());
    let first = Pipe::create(&name, true, &closed)?;
    fs::write(hook_core::door_file(folder), keys.door_text(&name))?;
    let door = Door {
        page,
        window,
        scripts: Vec::new(),
        closed: Arc::clone(&closed),
    };
    thread::Builder::new().spawn(move || wait_for_guests(first, &name, &keys, &closed))?;
    Ok(door)
}

fn wait_for_guests(mut waiting: Pipe, name: &str, keys: &Arc<Keys>, closed: &Arc<Signal>) {
    loop {
        let came = waiting.wait_for_guest();
        let pause = if came.is_ok() {
            Duration::ZERO
        } else {
            PAUSE_AFTER_FAILURE
        };
        if closed.comes_within(pause) {
            return;
        }
        let next = loop {
            match Pipe::create(name, false, closed) {
                Ok(next) => break next,
                Err(_) if closed.comes_within(PAUSE_AFTER_FAILURE) => return,
                Err(_) => {}
            }
        };
        let guest = mem::replace(&mut waiting, next);
        if !matches!(came, Ok(true)) {
            continue;
        }
        let Some(place) = Place::take() else {
            continue;
        };
        let (keys, closed) = (Arc::clone(keys), Arc::clone(closed));
        let _ = thread::Builder::new().spawn(move || {
            hook_core::serve(guest, place, &keys, &|script| run_in_page(&closed, script));
        });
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

fn run_in_page(closed: &Arc<Signal>, script: &str) {
    let is_sent = door()
        .as_mut()
        .is_some_and(|door| Arc::ptr_eq(&door.closed, closed) && door.send(script));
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
