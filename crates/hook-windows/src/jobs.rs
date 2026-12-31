use std::ffi::c_void;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::{io, mem};

use hook_core::{JOB_COMMAND, JobStep, PROGRAM_FILE};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::UI::WindowsAndMessaging::{DefWindowProcW, WM_APP};

use crate::door::{Page, Window};
use crate::messages::{run_script, shows_app};
use crate::{auto_update, log};

const WINDOW_CLASS: &str = "modranth-jobs";

static MAIL: Mutex<Option<Mail>> = Mutex::new(None);

struct Mail {
    page: Page,
    window: Window,
    scripts: Vec<String>,
}

fn mail() -> MutexGuard<'static, Option<Mail>> {
    MAIL.lock().unwrap_or_else(PoisonError::into_inner)
}

pub unsafe fn heard(webview: *mut c_void, job: (&str, JobStep<'_>)) {
    let Some(folder) = log::folder() else {
        return;
    };
    if let Err(error) = unsafe { remember(webview) } {
        return log::step(&format!("job failed: {error}"));
    }
    let program = folder.join(PROGRAM_FILE);
    let begin = move |question: &Path| {
        let words = format!("{JOB_COMMAND} \"{}\"", question.display());
        hook_core::start_in_spite_of_an_update(|| auto_update::start(&program, &words))
            .inspect_err(|error| log::step(&format!("job failed: {error}")))
    };
    hook_core::heard_job(&folder, job, begin, send);
}

unsafe fn remember(webview: *mut c_void) -> io::Result<()> {
    let page = unsafe { Page::new(webview) };
    let mut mail = mail();
    let old = if let Some(mail) = mail.as_mut() {
        Some(mem::replace(&mut mail.page, page))
    } else {
        let window = Window::create(WINDOW_CLASS, window_message)?;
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

fn send(script: &str) {
    if let Some(mail) = mail().as_mut() {
        mail.scripts.push(script.to_owned());
        mail.window.wake();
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
    if let Some((page, scripts)) = waiting
        && unsafe { shows_app(page.0) }
    {
        for script in scripts {
            unsafe { run_script(page.0, &script) };
        }
    }
    0
}
