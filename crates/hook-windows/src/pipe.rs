use std::io::{self, Read, Write};
use std::mem::{size_of, zeroed};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::{null, null_mut};
use std::sync::Arc;
use std::time::{Duration, Instant};

use hook_core::Guest;
use windows_sys::Win32::Foundation::{
    ERROR_IO_PENDING, ERROR_NO_DATA, ERROR_PIPE_CONNECTED, INVALID_HANDLE_VALUE, LocalFree,
    WAIT_OBJECT_0,
};
use windows_sys::Win32::Security::Authorization::{
    ConvertSidToStringSidW, ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1,
};
use windows_sys::Win32::Security::{
    GetTokenInformation, SECURITY_ATTRIBUTES, TOKEN_QUERY, TOKEN_USER, TokenUser,
};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_FLAG_FIRST_PIPE_INSTANCE, FILE_FLAG_OVERLAPPED, PIPE_ACCESS_DUPLEX, ReadFile, WriteFile,
};
use windows_sys::Win32::System::IO::{CancelIoEx, GetOverlappedResult, OVERLAPPED};
use windows_sys::Win32::System::Pipes::{
    ConnectNamedPipe, CreateNamedPipeW, PIPE_REJECT_REMOTE_CLIENTS, PIPE_UNLIMITED_INSTANCES,
    PeekNamedPipe,
};
use windows_sys::Win32::System::Threading::{
    CreateEventW, GetCurrentProcess, INFINITE, OpenProcessToken, SetEvent, WaitForMultipleObjects,
    WaitForSingleObject,
};
use windows_sys::core::BOOL;

use crate::hook::wide_to_string;
use crate::messages::wide;

const BUFFER: u32 = 64 * 1024;

pub struct Signal(OwnedHandle);

impl Signal {
    pub fn new() -> io::Result<Self> {
        let event = unsafe { CreateEventW(null(), 1, 0, null()) };
        if event.is_null() {
            return Err(io::Error::last_os_error());
        }
        Ok(Self(unsafe { OwnedHandle::from_raw_handle(event) }))
    }

    pub fn give(&self) {
        unsafe { SetEvent(self.0.as_raw_handle()) };
    }

    pub fn comes_within(&self, limit: Duration) -> bool {
        unsafe { WaitForSingleObject(self.0.as_raw_handle(), millis(limit)) == WAIT_OBJECT_0 }
    }
}

pub struct Pipe {
    handle: OwnedHandle,
    done: Signal,
    closed: Arc<Signal>,
    until: Option<Instant>,
}

impl Guest for Pipe {
    fn give_up_after(&mut self, limit: Duration) {
        self.until = Some(Instant::now() + limit);
    }

    fn is_gone(&self) -> bool {
        let pipe = self.handle.as_raw_handle();
        unsafe { PeekNamedPipe(pipe, null_mut(), 0, null_mut(), null_mut(), null_mut()) == 0 }
    }
}

impl Pipe {
    pub fn create(name: &str, is_first: bool, closed: &Arc<Signal>) -> io::Result<Self> {
        let done = Signal::new()?;
        let rights = wide(format!("D:P(A;;GA;;;{})", own_sid()?));
        let first = if is_first {
            FILE_FLAG_FIRST_PIPE_INSTANCE
        } else {
            0
        };
        unsafe {
            let mut attributes = SECURITY_ATTRIBUTES {
                nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
                lpSecurityDescriptor: null_mut(),
                bInheritHandle: 0,
            };
            if ConvertStringSecurityDescriptorToSecurityDescriptorW(
                rights.as_ptr(),
                SDDL_REVISION_1,
                &mut attributes.lpSecurityDescriptor,
                null_mut(),
            ) == 0
            {
                return Err(io::Error::last_os_error());
            }
            let handle = CreateNamedPipeW(
                wide(name).as_ptr(),
                PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | first,
                PIPE_REJECT_REMOTE_CLIENTS,
                PIPE_UNLIMITED_INSTANCES,
                BUFFER,
                BUFFER,
                0,
                &attributes,
            );
            let error = io::Error::last_os_error();
            LocalFree(attributes.lpSecurityDescriptor);
            if handle == INVALID_HANDLE_VALUE {
                return Err(error);
            }
            Ok(Self {
                handle: OwnedHandle::from_raw_handle(handle),
                done,
                closed: Arc::clone(closed),
                until: None,
            })
        }
    }

    pub fn wait_for_guest(&self) -> io::Result<bool> {
        let pipe = self.handle.as_raw_handle();
        match self.finish(|work| unsafe { ConnectNamedPipe(pipe, work) }) {
            Ok(_) => Ok(true),
            Err(error) => match error.raw_os_error().map(|code| code as u32) {
                Some(ERROR_PIPE_CONNECTED) => Ok(true),
                Some(ERROR_NO_DATA) => Ok(false),
                _ => Err(error),
            },
        }
    }

    fn finish(&self, begin: impl FnOnce(*mut OVERLAPPED) -> BOOL) -> io::Result<usize> {
        let pipe = self.handle.as_raw_handle();
        let events = [self.closed.0.as_raw_handle(), self.done.0.as_raw_handle()];
        unsafe {
            let mut work: OVERLAPPED = zeroed();
            work.hEvent = self.done.0.as_raw_handle();
            if begin(&mut work) == 0 {
                let error = io::Error::last_os_error();
                if error.raw_os_error() != Some(ERROR_IO_PENDING as i32) {
                    return Err(error);
                }
            }
            let limit = self.until.map_or(INFINITE, |until| {
                millis(until.saturating_duration_since(Instant::now()))
            });
            let is_done = WaitForMultipleObjects(2, events.as_ptr(), 0, limit) == WAIT_OBJECT_0 + 1;
            if !is_done {
                CancelIoEx(pipe, &work);
            }
            let mut moved = 0;
            if GetOverlappedResult(pipe, &work, &mut moved, 1) == 0 {
                return Err(io::Error::last_os_error());
            }
            if is_done {
                Ok(moved as usize)
            } else {
                Err(io::ErrorKind::ConnectionAborted.into())
            }
        }
    }
}

impl Read for Pipe {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let pipe = self.handle.as_raw_handle();
        let size = u32::try_from(buffer.len()).unwrap_or(u32::MAX);
        self.finish(|work| unsafe { ReadFile(pipe, buffer.as_mut_ptr(), size, null_mut(), work) })
    }
}

impl Write for Pipe {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        let pipe = self.handle.as_raw_handle();
        let size = u32::try_from(bytes.len()).unwrap_or(u32::MAX);
        self.finish(|work| unsafe { WriteFile(pipe, bytes.as_ptr(), size, null_mut(), work) })
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn millis(time: Duration) -> u32 {
    u32::try_from(time.as_millis()).unwrap_or(INFINITE)
}

fn own_sid() -> io::Result<String> {
    unsafe {
        let mut token = null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return Err(io::Error::last_os_error());
        }
        let token = OwnedHandle::from_raw_handle(token);
        let mut user = [0u64; 32];
        let mut text = null_mut();
        if GetTokenInformation(
            token.as_raw_handle(),
            TokenUser,
            user.as_mut_ptr().cast(),
            size_of_val(&user) as u32,
            &mut 0,
        ) == 0
            || ConvertSidToStringSidW((*user.as_ptr().cast::<TOKEN_USER>()).User.Sid, &mut text)
                == 0
        {
            return Err(io::Error::last_os_error());
        }
        let sid = wide_to_string(text);
        LocalFree(text.cast());
        Ok(sid)
    }
}
