mod door;
pub mod guard;
mod jobs;
#[cfg(unix)]
mod unix;
pub use door::*;
pub use jobs::*;
#[cfg(unix)]
pub use unix::*;

use std::fmt;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const HELPER_ARG: &str = "--modrinth-sandbox-helper";
pub const SAFE_START_ENV: &str = "MODRANTH_SAFE_START";
pub const SAFE_START_FILE: &str = "safe-start";
pub const NO_AUTO_UPDATE_FILE: &str = "no-auto-update";
pub const LAST_CHECK_FILE: &str = "last-update-check";
pub const SELF_UPDATE_COMMAND: &str = "self-update";
pub const SELF_UPDATE_DELAY: Duration = Duration::from_secs(10);
pub const BUNDLE_VERSION_TAG: &str = "BUNDLE_VERSION = \"";
pub const PRESET_FILE: &str = "preset";
pub const LINK_TEST_FILE: &str = "link-test";
pub const BUNDLE_FILE: &str = "modranth.js";
pub const LOG_FILE: &str = "hook.log";
pub const PROGRAM_BUNDLE: &str = "Modranth.app";
pub const PROGRAM_FILE: &str = if cfg!(windows) {
    "modranth.exe"
} else if cfg!(target_os = "macos") {
    "Modranth.app/Contents/MacOS/modranth"
} else {
    "modranth"
};
const LOG_LIMIT: u64 = 64 * 1024;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Preset {
    #[default]
    NoAds,
    KeepAds,
    Nothing,
}

impl Preset {
    pub const ALL: [Self; 3] = [Self::NoAds, Self::KeepAds, Self::Nothing];

    pub fn name(self) -> &'static str {
        match self {
            Self::NoAds => "no-ads",
            Self::KeepAds => "keep-ads",
            Self::Nothing => "nothing",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|preset| preset.name() == name.trim())
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SkipReason {
    Helper,
    SafeStart,
    Paused,
    PausedAndStill,
}

impl fmt::Display for SkipReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            SkipReason::Helper => "helper",
            SkipReason::SafeStart => "safe start",
            SkipReason::Paused => "paused",
            SkipReason::PausedAndStill => "paused, without a look for an update",
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Loaded,
    Skipped(SkipReason),
}

impl Outcome {
    pub fn looks_for_updates(self) -> bool {
        matches!(self, Self::Loaded | Self::Skipped(SkipReason::Paused))
    }
}

impl fmt::Display for Outcome {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Outcome::Loaded => f.write_str("loaded"),
            Outcome::Skipped(reason) => write!(f, "skipped: {reason}"),
        }
    }
}

pub fn is_helper(command_line: &str) -> bool {
    command_line
        .split_whitespace()
        .any(|token| token.trim_matches('"') == HELPER_ARG)
}

fn safe_start_requested(folder: Option<&Path>) -> bool {
    std::env::var(SAFE_START_ENV).is_ok_and(|v| v.trim() == "1")
        || folder.is_some_and(|f| f.join(SAFE_START_FILE).exists())
}

pub fn decide(is_helper: bool, folder: Option<&Path>) -> Outcome {
    if is_helper {
        Outcome::Skipped(SkipReason::Helper)
    } else if safe_start_requested(folder) {
        Outcome::Skipped(SkipReason::SafeStart)
    } else {
        guard::begin(folder).map_or(Outcome::Loaded, Outcome::Skipped)
    }
}

pub fn has_arguments(command_line: &str) -> bool {
    let line = command_line.trim_start();
    let rest = match line.strip_prefix('"') {
        Some(quoted) => quoted.split_once('"').map_or("", |(_, rest)| rest),
        None => line
            .split_once(char::is_whitespace)
            .map_or("", |(_, rest)| rest),
    };
    !rest.trim().is_empty()
}

pub fn log_start(
    folder: Option<&Path>,
    library: &str,
    parent_pid: Option<u32>,
    image: &str,
    has_arguments: bool,
    outcome: Outcome,
) {
    let parent = parent_pid.map_or_else(|| "?".to_owned(), |p| p.to_string());
    let is_helper = outcome == Outcome::Skipped(SkipReason::Helper);
    log_line(
        folder,
        &format!(
            "{} pid={} ppid={parent} proxy={library} {outcome} image={} args={} helper={}",
            now(),
            std::process::id(),
            single_line(image),
            if has_arguments { "present" } else { "none" },
            if is_helper { "yes" } else { "no" }
        ),
    );
}

pub fn self_update_later<W: FnOnce()>(
    folder: Option<impl AsRef<Path> + Send + 'static>,
    library: &'static str,
    load_script: impl FnOnce() + Send + 'static,
    start: impl FnOnce(&Path) -> io::Result<W> + Send + 'static,
) {
    let Some(folder) = folder.filter(|folder| self_update_is_due(folder.as_ref())) else {
        return;
    };
    let _ = thread::Builder::new().spawn(move || {
        let folder = folder.as_ref();
        thread::sleep(SELF_UPDATE_DELAY);
        let is_paused = guard::is_paused(folder);
        if !is_paused {
            load_script();
        }
        if !self_update_is_due(folder) {
            return;
        }
        let begin = || start(&folder.join(PROGRAM_FILE));
        let started = if is_paused {
            guard::search(folder, begin)
        } else {
            begin()
        };
        match started {
            Ok(wait) => {
                log_step(Some(folder), library, "self_update started");
                wait();
            }
            Err(error) => log_step(
                Some(folder),
                library,
                &format!("self_update failed: {error}"),
            ),
        }
    });
}

pub fn log_step(folder: Option<&Path>, library: &str, text: &str) {
    let pid = std::process::id();
    log_line(
        folder,
        &format!("{} pid={pid} proxy={library} {text}", now()),
    );
}

fn log_line(folder: Option<&Path>, text: &str) {
    if let Some(folder) = folder {
        let _ = append_bounded(&folder.join(LOG_FILE), text);
    }
}

pub fn now() -> String {
    let since = SystemTime::now().duration_since(UNIX_EPOCH);
    utc_timestamp(since.map_or(0, |d| d.as_millis() as u64))
}

fn single_line(s: &str) -> String {
    s.replace(['\r', '\n'], " ")
}

fn utc_timestamp(unix_millis: u64) -> String {
    let secs = unix_millis / 1000;
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let (y, m, d) = civil_from_days(days);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60,
        unix_millis % 1000
    )
}

fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m, d)
}

pub fn facts_json(
    hook_version: &str,
    app_version: Option<&str>,
    os: &str,
    auto_update: Option<bool>,
    preset: Option<Preset>,
    ai: Option<(bool, &Path)>,
) -> String {
    let app = app_version.map_or_else(|| "null".to_owned(), json_string);
    let mut facts = format!(
        "{{\"hookVersion\":{},\"appVersion\":{app},\"os\":{}",
        json_string(hook_version),
        json_string(os)
    );
    if let Some(on) = auto_update {
        facts.push_str(&format!(",\"autoUpdate\":\"{}\"", on_or_off(on)));
    }
    if let Some(preset) = preset {
        facts.push_str(&format!(",\"preset\":\"{}\"", preset.name()));
    }
    if let Some((on, program)) = ai {
        facts.push_str(&format!(
            ",\"ai\":\"{}\",\"program\":{}",
            on_or_off(on),
            json_string(&program.to_string_lossy())
        ));
    }
    let bad_starts = guard::bad_starts();
    if bad_starts > 0 {
        facts.push_str(&format!(",\"badStarts\":{bad_starts}"));
    }
    facts.push('}');
    facts
}

pub fn read_preset(folder: &Path) -> Option<Preset> {
    let mut name = String::new();
    File::open(folder.join(PRESET_FILE))
        .and_then(|file| file.take(16).read_to_string(&mut name))
        .ok()?;
    Preset::from_name(&name)
}

fn on_or_off(on: bool) -> &'static str {
    if on { "on" } else { "off" }
}

pub fn auto_update_answer(on: bool) -> String {
    format!(
        "window.dispatchEvent(new CustomEvent('modranth:auto-update',{{detail:'{}'}}))",
        on_or_off(on)
    )
}

pub fn auto_update_is_on(folder: &Path) -> bool {
    !folder.join(NO_AUTO_UPDATE_FILE).exists()
}

pub fn set_auto_update(folder: &Path, on: bool) -> bool {
    let marker = folder.join(NO_AUTO_UPDATE_FILE);
    let _ = if on {
        fs::remove_file(&marker)
    } else {
        fs::write(&marker, b"")
    };
    auto_update_is_on(folder)
}

pub fn self_update_is_due(folder: &Path) -> bool {
    let day = |time: SystemTime| {
        time.duration_since(UNIX_EPOCH)
            .map_or(0, |since| since.as_secs() / 86_400)
    };
    auto_update_is_on(folder)
        && fs::metadata(folder.join(LAST_CHECK_FILE))
            .and_then(|file| file.modified())
            .map_or(true, |last| day(last) != day(SystemTime::now()))
}

fn json_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

pub fn is_for_hook(source: &str, hook_version: &str) -> bool {
    source
        .split_once(BUNDLE_VERSION_TAG)
        .and_then(|(_, rest)| rest.split_once('"'))
        .is_some_and(|(version, _)| version.split('-').next() == Some(hook_version))
}

pub fn wrap_script(source: &str, facts: &str) -> Option<String> {
    let body = source.trim_start_matches('\u{feff}').trim();
    (!body.is_empty()).then(|| format!("({body})({facts})"))
}

const FIXED_FILE_INFO_SIGNATURE: u32 = 0xfeef_04bd;

pub fn fixed_product_version(version_info: &[u8]) -> Option<String> {
    let word = |o: usize| -> Option<u32> {
        version_info
            .get(o..o + 4)
            .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
    };
    let start = (0..version_info.len().min(128))
        .step_by(4)
        .find(|&o| word(o) == Some(FIXED_FILE_INFO_SIGNATURE))?;
    let ms = word(start + 16)?;
    let ls = word(start + 20)?;
    let (a, b, c, d) = (ms >> 16, ms & 0xffff, ls >> 16, ls & 0xffff);
    Some(if d == 0 {
        format!("{a}.{b}.{c}")
    } else {
        format!("{a}.{b}.{c}.{d}")
    })
}

fn append_bounded(path: &Path, line: &str) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut file = OpenOptions::new()
        .read(true)
        .append(true)
        .create(true)
        .open(path)?;
    file.write_all(format!("{line}\n").as_bytes())?;
    let len = file.metadata()?.len();
    if len <= LOG_LIMIT {
        return Ok(());
    }
    let mut tail = Vec::new();
    file.seek(SeekFrom::Start(len - LOG_LIMIT / 2))?;
    file.read_to_end(&mut tail)?;
    let start = tail.iter().position(|&b| b == b'\n').map_or(0, |i| i + 1);
    drop(file);
    fs::write(path, tail.get(start..).unwrap_or_default())
}
