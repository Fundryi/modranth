mod http;

use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::Duration;

use crate::Options;
use crate::auto_update;
use crate::commands;
use crate::engine::{Done, Reporter, Step};
use crate::failure::{Code, Failure, IoContext};
use crate::files::temp_path;
use crate::platform::{self, ASSET, PROGRAM_FILE};
use crate::record::Record;
use crate::release::{self, VERSION, is_newer, is_version, releases};
use crate::terminal::NO_HINTS;
use http::Trouble;

const FOLDER: &str = "update";
const FOLDERS: [&str; 2] = [FOLDER, "self-update"];
const ABANDONED: Duration = Duration::from_secs(24 * 60 * 60);
const UNCHANGED: &str = "Nothing was changed.";
const SIZE_LIMIT: u64 = 100 * 1024 * 1024;
const SUMS: &str = "SHA256SUMS";
const SUMS_LIMIT: u64 = 64 * 1024;
const CHANGELOG_LIMIT: u64 = 1024 * 1024;

pub struct Downloads(PathBuf);

impl Downloads {
    pub fn new(home: &Path) -> Result<Self, Failure> {
        let folder = home.join(FOLDER);
        clear_downloads(&folder, |run| {
            let written = fs::metadata(run).and_then(|data| data.modified());
            written.is_ok_and(|time| time.elapsed().is_ok_and(|age| age > ABANDONED))
        });
        let run = folder.join(std::process::id().to_string());
        let _ = fs::remove_dir_all(&run);
        fs::create_dir_all(&run).at("create", &run)?;
        Ok(Self(run))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for Downloads {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
        for folder in self.0.ancestors().skip(1).take(2) {
            let _ = fs::remove_dir(folder);
        }
    }
}

pub fn remove_downloads(home: &Path) {
    for name in FOLDERS {
        let folder = home.join(name);
        clear_downloads(&folder, |_| true);
        let _ = fs::remove_dir(folder);
    }
}

fn clear_downloads(folder: &Path, is_wanted: impl Fn(&Path) -> bool) {
    if folder.is_symlink() {
        return;
    }
    let program = match Path::new(PROGRAM_FILE).components().next() {
        Some(Component::Normal(name)) => Path::new(name),
        _ => return,
    };
    let ours = [
        SUMS.into(),
        ASSET.into(),
        program.into(),
        temp_path(program),
    ];
    for item in fs::read_dir(folder).into_iter().flatten().flatten() {
        let name = PathBuf::from(item.file_name());
        let is_run = name.to_string_lossy().parse::<u32>().is_ok();
        let path = item.path();
        if !(is_run || ours.contains(&name)) || !is_wanted(&path) {
            continue;
        }
        let may_be_folder = is_run || cfg!(target_os = "macos");
        let _ = if may_be_folder && item.file_type().is_ok_and(|kind| kind.is_dir()) {
            fs::remove_dir_all(path)
        } else {
            fs::remove_file(path)
        };
    }
}

pub fn newer_version(options: &Options) -> Result<Option<String>, Failure> {
    let record = Record::read(&options.home);
    let installed = record.map_or_else(String::new, |r| r.modranth_version);
    let newest = published()?;
    Ok(newest.filter(|newest| is_newer(newest, newer_of(&installed, VERSION))))
}

pub fn update(options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
    let mut done = bring_newest(options, reporter)?;
    done.version = Record::read(&options.home).map(|record| record.modranth_version);
    Ok(done)
}

fn bring_newest(options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
    reporter.step(Step::Checking);
    commands::find_installed_app(options, reporter)?;
    let installed =
        Record::read(&options.home).map_or_else(|| "0".to_owned(), |r| r.modranth_version);
    let current = newer_of(&installed, VERSION);
    let cancelled = || reporter.cancelled();
    let newest = http::unless_cancelled(&cancelled, newest).ok_or_else(commands::cancelled)??;
    if !is_newer(&newest, current) {
        if is_newer(VERSION, &installed) || auto_update::is_unfinished(&options.home) {
            return commands::install(options, reporter);
        }
        let mut done = Done::new(format!("Modranth is up to date ({current})."));
        done.unchanged = true;
        return Ok(done);
    }
    if options.dry_run {
        return Ok(Done::new(format!(
            "Modranth {newest} is available. Dry run, nothing is changed."
        )));
    }
    reporter.step(Step::Downloading);
    let folder = Downloads::new(&options.home)?;
    let program = download(&newest, folder.path(), &|| reporter.cancelled())?;
    commands::find_installed_app(options, reporter)?;
    reporter.step(Step::Placing);
    start(&program, options)
}

fn newer_of<'a>(installed: &'a str, own: &'a str) -> &'a str {
    if is_newer(installed, own) {
        installed
    } else {
        own
    }
}

pub fn newest() -> Result<String, Failure> {
    published()?.ok_or_else(|| {
        Failure::new(
            Code::Io,
            format!("There is no published version of Modranth to download. {UNCHANGED}"),
        )
    })
}

fn published() -> Result<Option<String>, Failure> {
    let target = http::redirect_target(&format!("{}/latest", releases()))
        .map_err(failure)?
        .ok_or_else(|| failure(Trouble::Refused))?;
    Ok(target
        .rsplit_once("/tag/")
        .map(|(_, tag)| tag.trim_start_matches('v').to_owned())
        .filter(|version| is_version(version)))
}

pub fn changelog(version: &str) -> Result<String, Failure> {
    http::text(&release::changelog(version), CHANGELOG_LIMIT).map_err(failure)
}

pub fn download(
    version: &str,
    folder: &Path,
    cancelled: &dyn Fn() -> bool,
) -> Result<PathBuf, Failure> {
    let release = format!("{}/download/v{version}", releases());
    let sums = folder.join(SUMS);
    http::save(&format!("{release}/{SUMS}"), &sums, SUMS_LIMIT, cancelled).map_err(failure)?;
    let asset = folder.join(ASSET);
    http::save(&format!("{release}/{ASSET}"), &asset, SIZE_LIMIT, cancelled).map_err(failure)?;
    if !is_listed(&asset, &sums)? {
        return Err(Failure::new(
            Code::ReleaseFiles,
            format!(
                "The downloaded file does not match the checksum of the release. It may be damaged or incomplete. {UNCHANGED}"
            ),
        ));
    }
    let program = folder.join(PROGRAM_FILE);
    platform::unpack(&asset, &program, SIZE_LIMIT).map_err(|e| {
        Failure::new(
            Code::Io,
            format!("The new version cannot be unpacked: {e}. {UNCHANGED}"),
        )
    })?;
    Ok(program)
}

fn is_listed(asset: &Path, sums: &Path) -> Result<bool, Failure> {
    let data = fs::read(asset).at("read", asset)?;
    let sum = platform::sha256(&data).at("hash", asset)?;
    let sums = fs::read(sums).at("read", sums)?;
    let wanted = format!("{sum}  {ASSET}");
    Ok(String::from_utf8_lossy(&sums)
        .lines()
        .any(|line| line == wanted))
}

fn failure(trouble: Trouble) -> Failure {
    let text = match trouble {
        Trouble::Disk(failure) => return failure,
        Trouble::Cancelled => return commands::cancelled(),
        Trouble::Refused => "The new version cannot be downloaded right now.",
        Trouble::Unreachable => "GitHub cannot be reached. Check your internet connection.",
    };
    Failure::new(Code::Io, format!("{text} {UNCHANGED}"))
}

fn start(program: &Path, options: &Options) -> Result<Done, Failure> {
    let mut command = platform::hidden_command(program);
    command.arg("install").env(NO_HINTS, "1");
    if let Some(app) = &options.app {
        command.arg("--app").arg(app);
    }
    if options.verbose {
        command.arg("--verbose");
    }
    if options.allow_unknown_app {
        command.arg("--allow-unknown-app");
    }
    let output = command.output().at("start", program)?;
    if !output.status.success() {
        let reason = String::from_utf8_lossy(&output.stderr);
        let message = format!("The update was not installed.\n{}", reason.trim());
        let code = match output.status.code() {
            Some(code) if code == Code::NeedsPermission as i32 => Code::NeedsPermission,
            _ => Code::Io,
        };
        return Err(Failure::new(code, message.trim_end()));
    }
    let said = String::from_utf8_lossy(&output.stdout);
    let mut lines = said.trim_end().lines().map(str::to_owned);
    Ok(Done {
        headline: lines
            .next()
            .unwrap_or_else(|| "Modranth was updated.".to_owned()),
        notes: lines.collect(),
        ..Done::default()
    })
}
