use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use minisign_verify::{PublicKey, Signature};

use crate::Options;
use crate::commands;
use crate::engine::{Done, Reporter, Step};
use crate::failure::{Code, Failure, IoContext};
use crate::platform::{self, ASSET, NO_OUTPUT, PROGRAM_FILE};
use crate::record::Record;
use crate::release::{RELEASES, TEST_BUILD, UPDATE_KEYS, VERSION, is_newer, is_version};

pub const FOLDER: &str = "update";
const UNCHANGED: &str = "Nothing was changed.";

pub fn newer_version(options: &Options) -> Result<Option<String>, Failure> {
    let record = Record::read(&options.home);
    let installed = record.map_or_else(String::new, |r| r.modranth_version);
    let newest = newest()?;
    Ok(is_newer(&newest, newer_of(&installed, VERSION)).then_some(newest))
}

pub fn update(options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
    reporter.step(Step::Checking);
    let app = commands::find_installed_app(options, reporter)?;
    let installed =
        Record::read(&options.home).map_or_else(|| "0".to_owned(), |r| r.modranth_version);
    let current = newer_of(&installed, VERSION);
    let newest = newest()?;
    if !is_newer(&newest, current) {
        if is_newer(VERSION, &installed) {
            return commands::install(options, reporter);
        }
        return Ok(Done::new(format!("modranth is up to date ({current}).")));
    }
    if options.dry_run {
        return Ok(Done::new(format!(
            "modranth {newest} is available. Dry run, nothing is changed."
        )));
    }
    reporter.step(Step::Downloading);
    let folder = options.home.join(FOLDER);
    let _ = fs::remove_dir_all(&folder);
    fs::create_dir_all(&folder).at("create", &folder)?;
    let result = download(&newest, &folder)
        .and_then(|()| commands::wait_until_closed(options, Some(&app.path), reporter))
        .and_then(|_| {
            reporter.step(Step::Placing);
            start(&folder, options)
        });
    let _ = fs::remove_dir_all(&folder);
    result
}

fn newer_of<'a>(installed: &'a str, own: &'a str) -> &'a str {
    if is_newer(installed, own) {
        installed
    } else {
        own
    }
}

pub fn newest() -> Result<String, Failure> {
    let answer = curl(&[
        "--max-time",
        "20",
        "--output",
        NO_OUTPUT,
        "--write-out",
        "%{redirect_url}",
        &format!("{RELEASES}/latest"),
    ])?;
    answer
        .trim()
        .rsplit_once("/tag/")
        .map(|(_, tag)| tag.trim_start_matches('v').to_owned())
        .filter(|version| is_version(version))
        .ok_or_else(|| {
            Failure::new(
                Code::Io,
                format!("There is no published version of modranth to download. {UNCHANGED}"),
            )
        })
}

pub fn download(version: &str, folder: &Path) -> Result<(), Failure> {
    let program = load(version, ASSET, folder.join(PROGRAM_FILE))?;
    if !UPDATE_KEYS.is_empty() {
        let signature = load(
            version,
            &format!("{ASSET}.minisig"),
            folder.join("signature"),
        )?;
        let program = fs::read(&program).at("read", &program)?;
        let signature = fs::read_to_string(&signature).at("read", &signature)?;
        if !is_signed(&program, &signature, version) {
            return Err(Failure::new(
                Code::ReleaseFiles,
                format!(
                    "The downloaded file is damaged or not from the makers of modranth. {UNCHANGED}"
                ),
            ));
        }
    }
    platform::allow_running(&program).at("write", &program)
}

fn is_signed(program: &[u8], signature: &str, version: &str) -> bool {
    Signature::decode(signature).is_ok_and(|signature| {
        signature.trusted_comment() == format!("modranth {version} {ASSET}")
            && UPDATE_KEYS
                .split(' ')
                .filter_map(|key| PublicKey::from_base64(key).ok())
                .any(|key| key.verify(program, &signature, false).is_ok())
    })
}

fn load(version: &str, asset: &str, file: PathBuf) -> Result<PathBuf, Failure> {
    curl(&[
        "--fail",
        "--location",
        "--speed-limit",
        "1000",
        "--speed-time",
        "30",
        "--max-time",
        "900",
        "--output",
        &file.to_string_lossy(),
        &format!("{RELEASES}/download/v{version}/{asset}"),
    ])?;
    Ok(file)
}

fn start(folder: &Path, options: &Options) -> Result<Done, Failure> {
    let program = folder.join(PROGRAM_FILE);
    let mut command = platform::hidden_command(&program);
    command.arg("install");
    if let Some(app) = &options.app {
        command.arg("--app").arg(app);
    }
    if options.verbose {
        command.arg("--verbose");
    }
    if options.allow_unknown_app {
        command.arg("--allow-unknown-app");
    }
    let output = command.output().at("start", &program)?;
    if !output.status.success() {
        let reason = String::from_utf8_lossy(&output.stderr);
        let message = format!("The update was not installed.\n{}", reason.trim());
        return Err(Failure::new(Code::Io, message.trim_end()));
    }
    let said = String::from_utf8_lossy(&output.stdout);
    let mut lines = said.trim_end().lines().map(str::to_owned);
    Ok(Done {
        headline: lines
            .next()
            .unwrap_or_else(|| "modranth was updated.".to_owned()),
        notes: lines.collect(),
    })
}

fn curl(arguments: &[&str]) -> Result<String, Failure> {
    let mut command = platform::hidden_command(platform::curl());
    command.args(["--silent", "--connect-timeout", "10"]);
    if !TEST_BUILD {
        command.args(["--proto", "=https", "--proto-redir", "=https"]);
    }
    let output = command.args(arguments).output().map_err(|e| {
        let text = if e.kind() == ErrorKind::NotFound {
            "The program curl is missing. Install it and try again.".to_owned()
        } else {
            format!("Cannot start curl: {e}.")
        };
        Failure::new(Code::Io, format!("{text} {UNCHANGED}"))
    })?;
    match output.status.code() {
        Some(0) => Ok(String::from_utf8_lossy(&output.stdout).into_owned()),
        Some(22) => Err(Failure::new(
            Code::Io,
            format!("The new version cannot be downloaded right now. {UNCHANGED}"),
        )),
        _ => Err(Failure::new(
            Code::Io,
            format!("GitHub cannot be reached. Check your internet connection. {UNCHANGED}"),
        )),
    }
}
