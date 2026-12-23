use std::io;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::{self, JoinHandle};

const NAME: &str = if crate::release::TEST_BUILD {
    "modranth-window-test"
} else {
    "modranth-window"
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Request {
    Show,
    AskUninstall,
}

pub use system::{Channel, let_others_in_front};

pub enum Claim {
    First(Option<Channel>),
    Taken,
}

pub fn claim(request: Request) -> Claim {
    match Channel::open() {
        Ok(channel) => Claim::First(Some(channel)),
        Err(error) if error.kind() == io::ErrorKind::AddrInUse => {
            system::send(request);
            Claim::Taken
        }
        Err(_) => Claim::First(None),
    }
}

pub struct Listener {
    stopped: Arc<AtomicBool>,
    thread: JoinHandle<()>,
}

impl Listener {
    pub fn start(channel: Channel, answer: impl Fn(Request) + Send + 'static) -> Self {
        let stopped = Arc::new(AtomicBool::new(false));
        let thread = thread::spawn({
            let stopped = stopped.clone();
            move || {
                while let Some(request) = channel.receive() {
                    if stopped.load(Ordering::Relaxed) {
                        return;
                    }
                    answer(request);
                }
            }
        });
        Self { stopped, thread }
    }

    pub fn stop(self) {
        self.stopped.store(true, Ordering::Relaxed);
        system::send(Request::Show);
        let _ = self.thread.join();
    }
}

#[cfg(target_os = "linux")]
mod system {
    use std::io;
    use std::os::linux::net::SocketAddrExt;
    use std::os::unix::fs::MetadataExt;
    use std::os::unix::net::{SocketAddr, UnixDatagram};

    use super::{NAME, Request};

    pub struct Channel(UnixDatagram);

    impl Channel {
        pub fn open() -> io::Result<Self> {
            UnixDatagram::bind_addr(&address()?).map(Self)
        }

        pub fn receive(&self) -> Option<Request> {
            let mut word = [0];
            self.0.recv(&mut word).ok()?;
            Some(if word == *b"u" {
                Request::AskUninstall
            } else {
                Request::Show
            })
        }
    }

    pub fn send(request: Request) {
        let word = match request {
            Request::Show => b"s",
            Request::AskUninstall => b"u",
        };
        if let (Ok(socket), Ok(address)) = (UnixDatagram::unbound(), address()) {
            let _ = socket.send_to_addr(word, &address);
        }
    }

    pub fn let_others_in_front() {}

    fn address() -> io::Result<SocketAddr> {
        let user = std::fs::metadata("/proc/self")?.uid();
        SocketAddr::from_abstract_name(format!("{NAME}-{user}"))
    }
}

#[cfg(target_os = "macos")]
mod system {
    use std::fs;
    use std::io;
    use std::os::unix::net::UnixDatagram;
    use std::path::PathBuf;

    use super::{NAME, Request};

    pub struct Channel(UnixDatagram);

    impl Channel {
        pub fn open() -> io::Result<Self> {
            let bound = UnixDatagram::bind(address());
            if bound.is_err() && connect().is_err() {
                let _ = fs::remove_file(address());
                return UnixDatagram::bind(address()).map(Self);
            }
            bound.map(Self)
        }

        pub fn receive(&self) -> Option<Request> {
            let mut word = [0];
            self.0.recv(&mut word).ok()?;
            Some(if word == *b"u" {
                Request::AskUninstall
            } else {
                Request::Show
            })
        }
    }

    impl Drop for Channel {
        fn drop(&mut self) {
            let _ = fs::remove_file(address());
        }
    }

    pub fn send(request: Request) {
        let word = match request {
            Request::Show => b"s",
            Request::AskUninstall => b"u",
        };
        if let Ok(socket) = connect() {
            let _ = socket.send(word);
        }
    }

    pub fn let_others_in_front() {}

    fn connect() -> io::Result<UnixDatagram> {
        let socket = UnixDatagram::unbound()?;
        socket.connect(address())?;
        Ok(socket)
    }

    fn address() -> PathBuf {
        std::env::temp_dir().join(NAME)
    }
}

#[cfg(windows)]
mod system {
    use std::ffi::OsStr;
    use std::io;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use std::ptr::null;

    use windows_sys::Win32::Foundation::{ERROR_ALREADY_EXISTS, GetLastError, WAIT_OBJECT_0};
    use windows_sys::Win32::System::Threading::{
        CreateEventW, INFINITE, SetEvent, WaitForMultipleObjects,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{ASFW_ANY, AllowSetForegroundWindow};

    use super::{NAME, Request};

    const REQUESTS: [Request; 2] = [Request::Show, Request::AskUninstall];

    pub struct Channel([OwnedHandle; 2]);

    impl Channel {
        pub fn open() -> io::Result<Self> {
            let (show, is_first) = event(Request::Show)?;
            let (ask, _) = event(Request::AskUninstall)?;
            if is_first {
                Ok(Self([show, ask]))
            } else {
                Err(io::ErrorKind::AddrInUse.into())
            }
        }

        pub fn receive(&self) -> Option<Request> {
            let handles = self.0.each_ref().map(AsRawHandle::as_raw_handle);
            let which = unsafe { WaitForMultipleObjects(2, handles.as_ptr(), 0, INFINITE) };
            REQUESTS
                .get(which.checked_sub(WAIT_OBJECT_0)? as usize)
                .copied()
        }
    }

    pub fn send(request: Request) {
        if let Ok((event, _)) = event(request) {
            let_others_in_front();
            unsafe { SetEvent(event.as_raw_handle()) };
        }
    }

    pub fn let_others_in_front() {
        unsafe { AllowSetForegroundWindow(ASFW_ANY) };
    }

    fn event(request: Request) -> io::Result<(OwnedHandle, bool)> {
        let name: Vec<u16> = OsStr::new(&format!(r"Local\{NAME}-{request:?}"))
            .encode_wide()
            .chain(Some(0))
            .collect();
        unsafe {
            let handle = CreateEventW(null(), 0, 0, name.as_ptr());
            let is_first = GetLastError() != ERROR_ALREADY_EXISTS;
            if handle.is_null() {
                return Err(io::Error::last_os_error());
            }
            Ok((OwnedHandle::from_raw_handle(handle), is_first))
        }
    }
}
