use std::fmt;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

pub const HELPER_ARG: &str = "--modrinth-sandbox-helper";
pub const SAFE_START_ENV: &str = "MODRANTH_SAFE_START";
pub const SAFE_START_FILE: &str = "safe-start";
pub const NO_AUTO_UPDATE_FILE: &str = "no-auto-update";
pub const LAST_CHECK_FILE: &str = "last-update-check";
pub const SELF_UPDATE_COMMAND: &str = "self-update";
pub const SELF_UPDATE_DELAY: Duration = Duration::from_secs(10);
const BUNDLE_VERSION_TAG: &str = "BUNDLE_VERSION = \"";
pub const PRESET_FILE: &str = "preset";
pub const LOG_LIMIT: u64 = 64 * 1024;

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
    Forwarder,
    SafeStart,
}

impl fmt::Display for SkipReason {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            SkipReason::Helper => "helper",
            SkipReason::Forwarder => "forwarder",
            SkipReason::SafeStart => "safe start",
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Loaded,
    Skipped(SkipReason),
}

impl fmt::Display for Outcome {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Outcome::Loaded => f.write_str("loaded"),
            Outcome::Skipped(reason) => write!(f, "skipped: {reason}"),
        }
    }
}

pub fn our_folder(base: &Path, folder_name: &str) -> PathBuf {
    base.join(folder_name)
}

pub fn is_helper(command_line: &str) -> bool {
    command_line
        .split_whitespace()
        .any(|token| token.trim_matches('"') == HELPER_ARG)
}

pub fn is_forwarder(_command_line: &str) -> bool {
    false
}

pub fn safe_start_requested(env_value: Option<&str>, marker_exists: bool) -> bool {
    env_value.is_some_and(|v| v.trim() == "1") || marker_exists
}

pub fn decide(command_line: &str, safe_start: bool) -> Outcome {
    if is_helper(command_line) {
        Outcome::Skipped(SkipReason::Helper)
    } else if is_forwarder(command_line) {
        Outcome::Skipped(SkipReason::Forwarder)
    } else if safe_start {
        Outcome::Skipped(SkipReason::SafeStart)
    } else {
        Outcome::Loaded
    }
}

pub enum CommandLog<'a> {
    Full(&'a str),
    Summary(&'a str),
    Arguments { present: bool, helper: bool },
}

impl fmt::Display for CommandLog<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CommandLog::Full(line) => write!(f, "cmd={}", single_line(line)),
            CommandLog::Summary(line) => CommandLog::Arguments {
                present: has_arguments(line),
                helper: is_helper(line),
            }
            .fmt(f),
            CommandLog::Arguments { present, helper } => write!(
                f,
                "args={} helper={}",
                if *present { "present" } else { "none" },
                if *helper { "yes" } else { "no" }
            ),
        }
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

pub struct LogLine<'a> {
    pub unix_millis: u64,
    pub pid: u32,
    pub parent_pid: Option<u32>,
    pub image: &'a str,
    pub command: CommandLog<'a>,
    pub proxy: &'a str,
    pub outcome: Outcome,
}

impl fmt::Display for LogLine<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let parent = self
            .parent_pid
            .map_or_else(|| "?".to_owned(), |p| p.to_string());
        write!(
            f,
            "{} pid={} ppid={} proxy={} {} image={} {}",
            utc_timestamp(self.unix_millis),
            self.pid,
            parent,
            self.proxy,
            self.outcome,
            single_line(self.image),
            self.command,
        )
    }
}

fn single_line(s: &str) -> String {
    s.replace(['\r', '\n'], " ")
}

pub fn utc_timestamp(unix_millis: u64) -> String {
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

pub fn append_bounded(path: &Path, line: &str, limit: u64) -> io::Result<()> {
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
    if len <= limit {
        return Ok(());
    }
    let mut tail = Vec::new();
    file.seek(SeekFrom::Start(len - limit / 2))?;
    file.read_to_end(&mut tail)?;
    let start = tail.iter().position(|&b| b == b'\n').map_or(0, |i| i + 1);
    drop(file);
    fs::write(path, tail.get(start..).unwrap_or_default())
}
