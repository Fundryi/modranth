#[cfg(windows)]
mod imports;

#[cfg(windows)]
fn main() {
    std::process::exit(imports::run());
}

#[cfg(not(windows))]
fn main() {}
