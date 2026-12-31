use std::ffi::c_void;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;
use std::{fs, io, mem, thread};

use hook_core::{FromPage, Keys, Place};

use crate::messages::run_script;
use crate::pipe::{Pipe, Signal};
use crate::{log, mail};

const PAUSE_AFTER_FAILURE: Duration = Duration::from_secs(1);

static DOOR: Mutex<Option<Arc<Signal>>> = Mutex::new(None);

fn door() -> MutexGuard<'static, Option<Arc<Signal>>> {
    DOOR.lock().unwrap_or_else(PoisonError::into_inner)
}

pub unsafe fn heard(webview: *mut c_void, word: FromPage<'_>) {
    let Some(folder) = log::folder() else {
        return;
    };
    hook_core::heard(
        &folder,
        word,
        || unsafe { open(&folder, webview) },
        || close(&folder),
        |script| {
            unsafe { run_script(webview, script) };
        },
    );
}

unsafe fn open(folder: &Path, webview: *mut c_void) -> Result<(), String> {
    let opened = unsafe { mail::remember(webview) }.and_then(|()| {
        let mut door = door();
        if door.is_none() {
            *door = Some(listen(folder)?);
            return Ok(());
        }
        drop(door);
        hook_core::page_opened(|script| {
            mail::send(script);
        });
        Ok(())
    });
    opened.map_err(|error| {
        log::step(&format!("ai_door failed: {error}"));
        close(folder);
        error.to_string()
    })
}

fn listen(folder: &Path) -> io::Result<Arc<Signal>> {
    let closed = Arc::new(Signal::new()?);
    let name = format!(r"\\.\pipe\modranth-{}", hook_core::new_secret());
    let keys = Arc::new(Keys::new());
    let first = Pipe::create(&name, true, &closed)?;
    fs::write(hook_core::door_file(folder), keys.door_text(&name))?;
    let door = Arc::clone(&closed);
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
    mail::forget_waiting();
    if let Some(closed) = opened {
        closed.give();
    }
    hook_core::page_restarted();
}

fn run_in_page(closed: &Arc<Signal>, script: &str) -> bool {
    door()
        .as_ref()
        .is_some_and(|door| Arc::ptr_eq(door, closed) && mail::send(script))
}
