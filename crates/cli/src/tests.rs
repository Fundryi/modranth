#[cfg(not(target_os = "macos"))]
mod cases;
#[cfg(not(target_os = "macos"))]
#[allow(dead_code)]
#[path = "platform/macos/macho.rs"]
mod macho;
#[cfg(not(target_os = "macos"))]
mod place;
#[cfg(not(target_os = "macos"))]
mod site;
#[cfg(target_os = "linux")]
#[path = "tests/linux.rs"]
mod system;
#[cfg(windows)]
#[path = "tests/windows.rs"]
mod system;

use std::cell::Cell;
use std::io;
use std::panic::resume_unwind;

use crate::failure::Failure;
use crate::release::VERSION;

pub static HOOK: &[u8] = &library(VERSION);
pub static BUNDLE: &[u8] = concat!(
    "const BUNDLE_VERSION = \"",
    env!("CARGO_PKG_VERSION"),
    "\";\n"
)
.as_bytes();

#[cfg(not(target_os = "macos"))]
pub use site::releases;

#[cfg(target_os = "macos")]
pub fn releases() -> &'static str {
    "http://127.0.0.1:9"
}

pub fn own_program() -> Result<&'static [u8], Failure> {
    Ok(b"the modranth program")
}

#[derive(Clone, Copy, Debug)]
pub enum Stop {
    Killed,
    DiskError,
}

thread_local! {
    static STOP: Cell<Option<(usize, Stop)>> = const { Cell::new(None) };
}

pub fn stop_after(writes: usize, how: Stop) {
    STOP.set(Some((writes, how)));
}

pub fn was_stopped() -> bool {
    STOP.take().is_none()
}

pub fn interrupt() -> io::Result<()> {
    match STOP.take() {
        Some((0, Stop::Killed)) => resume_unwind(Box::new("killed")),
        Some((0, Stop::DiskError)) => Err(io::Error::other("the disk is full")),
        later => {
            STOP.set(later.map(|(writes, how)| (writes - 1, how)));
            Ok(())
        }
    }
}

const fn put<const N: usize>(mut image: [u8; N], at: usize, data: &[u8]) -> [u8; N] {
    let mut i = 0;
    while i < data.len() {
        image[at + i] = data[i];
        i += 1;
    }
    image
}

pub const fn library(version: &str) -> [u8; 160] {
    let tag = b"modranth-hook-version=";
    let image = put(program_header(), 100, tag);
    let image = put(image, 100 + tag.len(), version.as_bytes());
    put(image, 100 + tag.len() + version.len(), b";")
}

const fn program_header() -> [u8; 160] {
    let is_arm = cfg!(target_arch = "aarch64");
    if cfg!(windows) {
        let image = put(put([0; 160], 0, b"MZ"), 0x3c, &[0x40]);
        let machine = if is_arm { [0x64, 0xaa] } else { [0x64, 0x86] };
        put(put(image, 0x40, b"PE\0\0"), 0x44, &machine)
    } else {
        let machine = if is_arm { 0xb7 } else { 0x3e };
        put(put([0; 160], 0, b"\x7fELF"), 18, &[machine])
    }
}
