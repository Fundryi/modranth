use std::ffi::c_void;
use std::io;
use std::mem::{size_of, zeroed};
use std::path::Path;
use std::ptr::null;
use std::thread;

use hook_core::{JOB_COMMAND, JobStep, PROGRAM_FILE, SELF_UPDATE_COMMAND, SELF_UPDATE_DELAY};
use windows_sys::Win32::Foundation::CloseHandle;
use windows_sys::Win32::System::Threading::{
    BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW, CreateProcessW, PROCESS_INFORMATION,
    STARTUPINFOW,
};

use crate::messages::{run_script, wide};
use crate::{hook, log};

const WORDS: [(&str, bool); 2] = [
    (r#"["modranth:auto-update:on"]"#, true),
    (r#"["modranth:auto-update:off"]"#, false),
];

pub fn begin() {
    let Some(folder) = log::folder().filter(|folder| hook_core::self_update_is_due(folder)) else {
        return;
    };
    let _ = thread::Builder::new().spawn(move || {
        thread::sleep(SELF_UPDATE_DELAY);
        hook::source();
        if !hook_core::self_update_is_due(&folder) {
            return;
        }
        log::step(
            &match start(&folder.join(PROGRAM_FILE), SELF_UPDATE_COMMAND) {
                Ok(()) => "self_update started".to_owned(),
                Err(error) => format!("self_update failed: {error}"),
            },
        );
    });
}

pub unsafe fn heard_job(webview: *mut c_void, job: (&str, JobStep<'_>)) {
    let Some(folder) = log::folder() else {
        return;
    };
    let program = folder.join(PROGRAM_FILE);
    let begin = move |question: &Path| {
        let words = format!("{JOB_COMMAND} \"{}\"", question.display());
        start(&program, &words).inspect_err(|error| log::step(&format!("job failed: {error}")))
    };
    hook_core::heard_job(&folder, job, begin, |script| unsafe {
        run_script(webview, script)
    });
}

fn start(program: &Path, words: &str) -> io::Result<()> {
    let mut command = wide(format!("\"{}\" {words}", program.display()));
    let folder = std::env::var_os("SystemRoot").map(wide);
    unsafe {
        let mut startup: STARTUPINFOW = zeroed();
        startup.cb = size_of::<STARTUPINFOW>() as u32;
        let mut process: PROCESS_INFORMATION = zeroed();
        let started = CreateProcessW(
            wide(program).as_ptr(),
            command.as_mut_ptr(),
            null(),
            null(),
            0,
            CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS,
            null(),
            folder.as_ref().map_or(null(), |folder| folder.as_ptr()),
            &startup,
            &mut process,
        );
        if started == 0 {
            return Err(io::Error::last_os_error());
        }
        CloseHandle(process.hThread);
        CloseHandle(process.hProcess);
    }
    Ok(())
}

pub unsafe fn heard(webview: *mut c_void, json: &str) {
    let Some((_, on)) = WORDS.iter().find(|(word, _)| *word == json) else {
        return;
    };
    if let Some(folder) = log::folder() {
        let on = hook_core::set_auto_update(&folder, *on);
        unsafe { run_script(webview, &hook_core::auto_update_answer(on)) };
    }
}
