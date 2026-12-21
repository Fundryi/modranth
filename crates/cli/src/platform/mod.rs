#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

#[cfg(not(windows))]
compile_error!("modranth supports Windows only so far; add this platform's module here");

pub struct AppIdentity {
    pub product: Option<String>,
    pub version: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HookPolicy {
    Allowed(&'static str),
    Blocked(&'static str),
}

impl HookPolicy {
    pub fn state(self) -> &'static str {
        match self {
            HookPolicy::Allowed(state) | HookPolicy::Blocked(state) => state,
        }
    }
}
