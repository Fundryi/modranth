mod http;

use std::fs;
use std::path::{Path, PathBuf};

use minisign_verify::{PublicKey, Signature};

use crate::Options;
use crate::commands;
use crate::engine::{Done, Reporter, Step};
use crate::failure::{Code, Failure, IoContext};
use crate::platform::{self, ASSET, PROGRAM_FILE};
use crate::record::Record;
use crate::release::{RELEASES, UPDATE_KEYS, VERSION, is_newer, is_version};
use crate::terminal::NO_HINTS;
use http::Trouble;

pub const FOLDER: &str = "update";
const UNCHANGED: &str = "Nothing was changed.";
const SIZE_LIMIT: u64 = 100 * 1024 * 1024;
const SIGNATURE_LIMIT: u64 = 4096;

pub fn newer_version(options: &Options) -> Result<Option<String>, Failure> {
    let record = Record::read(&options.home);
    let installed = record.map_or_else(String::new, |r| r.modranth_version);
    let newest = newest()?;
    Ok(is_newer(&newest, newer_of(&installed, VERSION)).then_some(newest))
}

pub fn update(options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
    reporter.step(Step::Checking);
    commands::find_installed_app(options, reporter)?;
    let installed =
        Record::read(&options.home).map_or_else(|| "0".to_owned(), |r| r.modranth_version);
    let current = newer_of(&installed, VERSION);
    let cancelled = || reporter.cancelled();
    let newest = http::unless_cancelled(&cancelled, newest).ok_or_else(commands::cancelled)??;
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
    let program = download(&newest, &folder, &|| reporter.cancelled());
    let result = program.and_then(|program| {
        commands::find_installed_app(options, reporter)?;
        reporter.step(Step::Placing);
        start(&program, options)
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
    http::redirect_target(&format!("{RELEASES}/latest"))
        .map_err(failure)?
        .as_deref()
        .and_then(|target| target.rsplit_once("/tag/"))
        .map(|(_, tag)| tag.trim_start_matches('v').to_owned())
        .filter(|version| is_version(version))
        .ok_or_else(|| {
            Failure::new(
                Code::Io,
                format!("There is no published version of modranth to download. {UNCHANGED}"),
            )
        })
}

pub fn check_keys() -> Result<(), Failure> {
    if !UPDATE_KEYS.is_empty() {
        return Ok(());
    }
    Err(Failure::new(
        Code::ReleaseFiles,
        format!(
            "This modranth cannot check whether a new version is genuine, so it does not install one.\n\
             Download the new version yourself: {RELEASES}/latest\n{UNCHANGED}"
        ),
    ))
}

pub fn download(
    version: &str,
    folder: &Path,
    cancelled: &dyn Fn() -> bool,
) -> Result<PathBuf, Failure> {
    check_keys()?;
    let asset = folder.join(ASSET);
    let program = folder.join(PROGRAM_FILE);
    let url = format!("{RELEASES}/download/v{version}/{ASSET}");
    http::save(&url, &asset, SIZE_LIMIT, cancelled).map_err(failure)?;
    let signature = folder.join("signature");
    http::save(
        &format!("{url}.minisig"),
        &signature,
        SIGNATURE_LIMIT,
        cancelled,
    )
    .map_err(failure)?;
    if !is_signed(&asset, &signature, version)? {
        return Err(Failure::new(
            Code::ReleaseFiles,
            format!(
                "The downloaded file is damaged or not from the makers of modranth. {UNCHANGED}"
            ),
        ));
    }
    platform::unpack(&asset, &program, SIZE_LIMIT).map_err(|e| {
        Failure::new(
            Code::Io,
            format!("The new version cannot be unpacked: {e}. {UNCHANGED}"),
        )
    })?;
    Ok(program)
}

fn is_signed(asset: &Path, signature: &Path, version: &str) -> Result<bool, Failure> {
    let data = fs::read(asset).at("read", asset)?;
    let signature = fs::read(signature).at("read", signature)?;
    Ok(
        Signature::decode(&String::from_utf8_lossy(&signature)).is_ok_and(|signature| {
            signature.trusted_comment() == format!("modranth {version} {ASSET}")
                && UPDATE_KEYS
                    .split(' ')
                    .filter_map(|key| PublicKey::from_base64(key).ok())
                    .any(|key| key.verify(&data, &signature, false).is_ok())
        }),
    )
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
        return Err(Failure::new(Code::Io, message.trim_end()));
    }
    let said = String::from_utf8_lossy(&output.stdout);
    let mut lines = said.trim_end().lines().map(str::to_owned);
    Ok(Done {
        headline: lines
            .next()
            .unwrap_or_else(|| "modranth was updated.".to_owned()),
        notes: lines.collect(),
        hints: Vec::new(),
    })
}
