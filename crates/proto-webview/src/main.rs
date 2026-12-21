#[cfg(windows)]
mod harness;
#[cfg(windows)]
mod legacy;

#[cfg(windows)]
fn main() {
    harness::run();
}

#[cfg(not(windows))]
fn main() {}
