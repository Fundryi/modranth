use std::ffi::{CString, c_int, c_void};
use std::fs;
use std::path::Path;

use hook_core::{Cards, Choice};

use crate::ffi::Api;
use crate::page::{self, Channel};

const CARDS: &str = "/sys/class/drm";
const NVIDIA: &str = "0x10de";
const AMD: &str = "0x1002";
const INTEL: &str = "0x8086";

const CHANNEL: Channel = Channel {
    name: c"modranthGraphics",
    signal: c"script-message-with-reply-received::modranthGraphics",
    forward: c"window.addEventListener('modranth:graphics:to-hook', (event) => window.webkit.messageHandlers.modranthGraphics.postMessage(String(event.detail)))",
    received,
};

struct Card {
    vendor: String,
    driver: String,
    memory: u64,
    shows_screen: bool,
}

pub unsafe fn listen(api: &Api, webkit: &Path, view: *mut c_void, manager: *mut c_void) {
    unsafe { page::listen(api, webkit, view, manager, &CHANNEL) };
}

unsafe extern "C" fn received(
    _manager: *mut c_void,
    message: *mut c_void,
    reply: *mut c_void,
    view: *mut c_void,
) -> c_int {
    let message = unsafe { page::read(message, reply, view) };
    if let Some(question) = message.as_deref().and_then(hook_core::graphics_question)
        && let Ok(answer) = CString::new(question.answer(pair(all()).as_ref(), Choice::None))
    {
        unsafe { page::run(view, &answer) };
    }
    1
}

fn all() -> Vec<Card> {
    let Ok(entries) = fs::read_dir(CARDS) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter(|entry| {
            entry
                .file_name()
                .to_string_lossy()
                .strip_prefix("card")
                .is_some_and(|number| number.bytes().all(|byte| byte.is_ascii_digit()))
        })
        .filter_map(|entry| {
            let device = entry.path().join("device");
            let read = |name: &str| {
                fs::read_to_string(device.join(name)).map(|text| text.trim().to_owned())
            };
            Some(Card {
                vendor: read("vendor").ok()?,
                driver: fs::read_link(device.join("driver"))
                    .ok()?
                    .file_name()?
                    .to_string_lossy()
                    .into_owned(),
                memory: read("mem_info_vram_total")
                    .ok()
                    .and_then(|size| size.parse().ok())
                    .unwrap_or(0),
                shows_screen: read("boot_vga").is_ok_and(|value| value == "1"),
            })
        })
        .collect()
}

fn pair(cards: Vec<Card>) -> Option<Cards> {
    let [one, other] = <[Card; 2]>::try_from(cards).ok()?;
    let (weak, strong) = match (one.shows_screen, other.shows_screen) {
        (true, false) => (one, other),
        (false, true) => (other, one),
        _ => return None,
    };
    let is_stronger = match (strong.vendor.as_str(), weak.vendor.as_str()) {
        (NVIDIA, AMD | INTEL) | (AMD, INTEL) => true,
        (AMD, AMD) => strong.memory > weak.memory,
        _ => false,
    };
    is_stronger.then(|| Cards {
        strong: name_of(&strong).to_owned(),
        weak: name_of(&weak).to_owned(),
        way: if strong.driver == "nvidia" {
            "nvidia"
        } else {
            "prime"
        },
    })
}

fn name_of(card: &Card) -> &'static str {
    match card.vendor.as_str() {
        NVIDIA => "NVIDIA",
        AMD => "AMD",
        _ => "Intel",
    }
}
