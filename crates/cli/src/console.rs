use std::io::{self, IsTerminal, Write};

use crate::platform;
use crate::release::TEST_BUILD;

fn on_terminal() -> bool {
    io::stdin().is_terminal() && io::stdout().is_terminal()
}

pub fn is_interactive() -> bool {
    on_terminal() || (TEST_BUILD && std::env::var_os("MODRANTH_TEST_TERMINAL").is_some())
}

pub fn ask(prompt: &str) -> Option<String> {
    print!("{prompt}");
    let _ = io::stdout().flush();
    let mut line = String::new();
    match io::stdin().read_line(&mut line) {
        Ok(length) if length > 0 => Some(line.trim().to_lowercase()),
        _ => None,
    }
}

pub fn hold_own_window() {
    if on_terminal() && platform::has_own_window() {
        print!("\nPress any key to close this window.");
        let _ = io::stdout().flush();
        platform::wait_for_key();
    }
}
