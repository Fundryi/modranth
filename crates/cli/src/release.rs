#[cfg(test)]
pub use crate::tests::{BUNDLE, HOOK, releases};

#[cfg(not(test))]
pub static HOOK: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/hook"));
static HOOK_ARM64: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/hook-arm64"));
pub static HOOKS: [&[u8]; 2] = [HOOK, HOOK_ARM64];
#[cfg(not(test))]
pub static BUNDLE: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/modranth.js"));
pub static LICENSES: &str = include_str!(concat!(env!("OUT_DIR"), "/LICENSES.txt"));

const TEST_RELEASES: Option<&str> = option_env!("MODRANTH_TEST_RELEASES");
pub const TEST_BUILD: bool = cfg!(test) || TEST_RELEASES.is_some();
pub const VERSION: &str = match option_env!("MODRANTH_TEST_VERSION") {
    Some(version) => version,
    None => env!("CARGO_PKG_VERSION"),
};

#[cfg(not(test))]
pub fn releases() -> &'static str {
    TEST_RELEASES.unwrap_or("https://github.com/Fundryi/modranth/releases")
}

pub fn changelog(version: &str) -> String {
    if TEST_BUILD {
        return format!("{}/CHANGELOG.md", releases());
    }
    format!("https://raw.githubusercontent.com/Fundryi/modranth/v{version}/CHANGELOG.md")
}

fn numbers(version: &str) -> Option<Vec<u64>> {
    version.split('.').map(|n| n.parse().ok()).collect()
}

pub fn is_version(text: &str) -> bool {
    numbers(text).is_some()
}

pub fn is_newer(version: &str, than: &str) -> bool {
    matches!((numbers(version), numbers(than)), (Some(a), Some(b)) if a > b)
}
