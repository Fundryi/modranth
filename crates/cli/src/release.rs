pub static HOOK: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/hook"));
static HOOK_ARM64: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/hook-arm64"));
pub static HOOKS: [&[u8]; 2] = [HOOK, HOOK_ARM64];
pub static BUNDLE: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/modranth.js"));
pub static LICENSES: &str = include_str!(concat!(env!("OUT_DIR"), "/LICENSES.txt"));

const TEST_RELEASES: Option<&str> = option_env!("MODRANTH_TEST_RELEASES");
pub const TEST_BUILD: bool = TEST_RELEASES.is_some();
pub const RELEASES: &str = match TEST_RELEASES {
    Some(url) => url,
    None => "https://github.com/Fundryi/modranth/releases",
};
pub const UPDATE_KEYS: &str = match option_env!("MODRANTH_TEST_KEYS") {
    Some(keys) => keys,
    None => "",
};
pub const VERSION: &str = match option_env!("MODRANTH_TEST_VERSION") {
    Some(version) => version,
    None => env!("CARGO_PKG_VERSION"),
};

fn numbers(version: &str) -> Option<Vec<u64>> {
    version.split('.').map(|n| n.parse().ok()).collect()
}

pub fn is_version(text: &str) -> bool {
    numbers(text).is_some()
}

pub fn is_newer(version: &str, than: &str) -> bool {
    matches!((numbers(version), numbers(than)), (Some(a), Some(b)) if a > b)
}
