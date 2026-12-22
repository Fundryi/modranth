use std::fs;
use std::io::ErrorKind;
use std::path::Path;
use std::process::{Command, Stdio};

use crate::Options;
use crate::commands;
use crate::failure::{Code, Failure, IoContext};
use crate::platform::{self, ASSET, NO_OUTPUT, PROGRAM_FILE};
use crate::release::{RELEASES, TEST_BUILD, VERSION, is_newer, is_version};

pub const FOLDER: &str = "update";
const SUMS: &str = "SHA256SUMS";
const UNCHANGED: &str = "Nothing was changed.";

pub fn update(options: &Options) -> Result<bool, Failure> {
    let installed = commands::ready_to_update(options)?;
    let current = if is_newer(&installed, VERSION) {
        &installed
    } else {
        VERSION
    };
    let newest = newest()?;
    if !is_newer(&newest, current) {
        if is_newer(VERSION, &installed) {
            commands::install(options)?;
        } else {
            println!("modranth is up to date ({current}).");
        }
        return Ok(false);
    }
    if options.dry_run {
        println!("modranth {newest} is available. Dry run, nothing is changed.");
        return Ok(false);
    }
    println!("Downloading modranth {newest} ...");
    let folder = options.home.join(FOLDER);
    let _ = fs::remove_dir_all(&folder);
    fs::create_dir_all(&folder).at("create", &folder)?;
    let result = download(&newest, &folder).and_then(|()| start(&folder, options));
    let _ = fs::remove_dir_all(&folder);
    result.map(|()| true)
}

fn newest() -> Result<String, Failure> {
    let answer = curl(&[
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

fn download(version: &str, folder: &Path) -> Result<(), Failure> {
    let program = folder.join(PROGRAM_FILE);
    let get = |name: &str, to: &str| {
        curl(&[
            "--fail",
            "--location",
            "--output",
            to,
            &format!("{RELEASES}/download/v{version}/{name}"),
        ])
    };
    let sums = get(SUMS, "-")?;
    get(ASSET, &program.to_string_lossy())?;
    let data = fs::read(&program).at("read", &program)?;
    let actual = platform::sha256(&data).at("hash", &program)?;
    let expected = sums.lines().find_map(|line| {
        let (sum, name) = line.split_once(char::is_whitespace)?;
        (name.trim_start_matches([' ', '*']).trim_end() == ASSET).then(|| sum.to_lowercase())
    });
    if expected.as_deref() != Some(&actual) {
        return Err(Failure::new(
            Code::ReleaseFiles,
            format!("The download is damaged: its checksum is wrong. {UNCHANGED} Try again later."),
        ));
    }
    platform::allow_running(&program).at("write", &program)
}

fn start(folder: &Path, options: &Options) -> Result<(), Failure> {
    let program = folder.join(PROGRAM_FILE);
    let mut command = Command::new(&program);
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
    let done = command.status().at("start", &program)?;
    if done.success() {
        return Ok(());
    }
    Err(Failure::new(Code::Io, "The update was not installed."))
}

fn curl(arguments: &[&str]) -> Result<String, Failure> {
    let mut command = Command::new(platform::curl());
    command.args(["--silent", "--connect-timeout", "20"]);
    if !TEST_BUILD {
        command.args(["--proto", "=https", "--proto-redir", "=https"]);
    }
    let output = command
        .args(arguments)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| {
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
