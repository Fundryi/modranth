#[cfg(windows)]
mod harness;

#[cfg(windows)]
fn main() {
    harness::run();
}

#[cfg(not(windows))]
fn main() {}
