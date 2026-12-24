use std::fmt::Display;
use std::io;
use std::path::Path;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Code {
    Io = 1,
    Usage = 2,
    AppNotFound = 3,
    NotModrinthApp = 4,
    AppRunning = 5,
    #[cfg(windows)]
    SmartAppControl = 6,
    ForeignFile = 7,
    Architecture = 8,
    ReleaseFiles = 9,
    NotInstalled = 10,
    OtherInstall = 11,
    #[cfg(target_os = "linux")]
    UnusablePath = 12,
    Cancelled = 13,
    NeedsPermission = 14,
}

#[derive(Debug)]
pub struct Failure {
    pub code: Code,
    pub message: String,
    pub hint: Option<String>,
}

impl Failure {
    pub fn new(code: Code, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
            hint: None,
        }
    }

    pub fn with_hint(mut self, hint: impl Into<String>) -> Self {
        self.hint = Some(hint.into());
        self
    }

    pub fn io(action: &str, path: &Path, error: impl Display) -> Self {
        Self::new(
            Code::Io,
            format!("Cannot {action} {}: {error}", path.display()),
        )
    }
}

pub trait IoContext<T> {
    fn at(self, action: &str, path: &Path) -> Result<T, Failure>;
}

impl<T> IoContext<T> for io::Result<T> {
    fn at(self, action: &str, path: &Path) -> Result<T, Failure> {
        self.map_err(|e| Failure::io(action, path, e))
    }
}
