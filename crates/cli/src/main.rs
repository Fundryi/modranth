mod commands;
mod failure;
mod files;
mod last_run;
mod platform;
mod record;

use std::ffi::OsString;
use std::path::PathBuf;
use std::process::ExitCode;

use failure::{Code, Failure};

const HELP: &str = "\
modranth: adds optional patches to the installed Modrinth App.
Not affiliated with or endorsed by Modrinth.

Usage: modranth <command> [options]

Commands:
  install                      Place the hook and the patches, or update them
  status                       Show what is installed and in which state
  uninstall                    Remove everything modranth placed
  uninstall --forget-settings  First step to also remove the stored settings
  safe-start on|off            Start the app without patches, or with them again

Options:
{app}
  --from <dir>   Folder with the files to install (default: the folder of this program)
  --dry-run      Print what would be done and change nothing;
                 with status: only show which app would be used
  --help         Show this text
  --version      Show the version

For tests only:
  --home <dir>          Use this folder as the modranth folder. On Windows the hook
                        ignores it and always uses the default folder. On Linux the
                        menu entry and the default programs still follow HOME.
  --allow-unknown-app   Skip the check that the program is the Modrinth App

Exit codes:
  0 done                      6 Smart App Control would block the hook
  1 file or system error      7 a file with the hook's name is not from modranth
  2 wrong usage               8 wrong processor architecture
  3 app not found, or several 9 files to install missing or damaged
  4 not the Modrinth App     10 modranth is not installed
  5 the app is running       11 modranth is installed for another app
                             12 a path cannot be used in a menu entry (Linux)
";

pub struct Options {
    pub app: Option<PathBuf>,
    pub home: PathBuf,
    pub from: Option<PathBuf>,
    pub dry_run: bool,
    pub allow_unknown_app: bool,
}

enum Command {
    Help,
    Version,
    Install,
    Status,
    Uninstall,
    ForgetSettings,
    SafeStart(bool),
}

fn main() -> ExitCode {
    match parse(std::env::args_os().skip(1)).and_then(run) {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            eprintln!("{}", failure.message);
            ExitCode::from(failure.code as u8)
        }
    }
}

fn run((command, options): (Command, Options)) -> Result<(), Failure> {
    if !matches!(command, Command::Help | Command::Version | Command::Status) {
        platform::check_user()?;
    }
    match command {
        Command::Help => {
            print!("{}", HELP.replace("{app}", platform::APP_HELP));
            Ok(())
        }
        Command::Version => {
            println!("modranth {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        Command::Install => commands::install(&options),
        Command::Status => commands::status(&options),
        Command::Uninstall => commands::uninstall(&options),
        Command::ForgetSettings => commands::forget_settings(&options),
        Command::SafeStart(on) => commands::safe_start(&options, on),
    }
}

fn parse(args: impl Iterator<Item = OsString>) -> Result<(Command, Options), Failure> {
    let usage = |text: String| {
        Failure::new(
            Code::Usage,
            format!("{text}\nRun \"modranth --help\" for the list of commands."),
        )
    };
    let mut words = Vec::new();
    let (mut app, mut home, mut from) = (None, None, None);
    let (mut dry_run, mut allow_unknown_app, mut forget, mut help, mut version) =
        (false, false, false, false, false);
    let mut args = args;
    while let Some(arg) = args.next() {
        let text = arg.to_string_lossy().into_owned();
        match text.as_str() {
            "--app" | "--home" | "--from" => {
                let folder = args
                    .next()
                    .filter(|v| !v.is_empty() && !v.to_string_lossy().starts_with("--"))
                    .ok_or_else(|| {
                        let kind = if text == "--app" {
                            platform::APP_ARG
                        } else {
                            "folder"
                        };
                        usage(format!("{text} needs a {kind}."))
                    })?;
                let folder =
                    std::path::absolute(&folder).map_err(|e| usage(format!("{text}: {e}")))?;
                match text.as_str() {
                    "--app" => app = Some(folder),
                    "--home" => home = Some(folder),
                    _ => from = Some(folder),
                }
            }
            "--dry-run" => dry_run = true,
            "--allow-unknown-app" => allow_unknown_app = true,
            "--forget-settings" => forget = true,
            "--help" | "-h" => help = true,
            "--version" | "-V" => version = true,
            _ if text.starts_with('-') => return Err(usage(format!("Unknown option {text}."))),
            _ => words.push(text),
        }
    }
    let words: Vec<&str> = words.iter().map(String::as_str).collect();
    let command = match words.as_slice() {
        _ if help => Command::Help,
        _ if version => Command::Version,
        [] => Command::Help,
        ["install"] => Command::Install,
        ["status"] => Command::Status,
        ["uninstall"] if forget => Command::ForgetSettings,
        ["uninstall"] => Command::Uninstall,
        ["safe-start", "on"] => Command::SafeStart(true),
        ["safe-start", "off"] => Command::SafeStart(false),
        ["safe-start", ..] => return Err(usage("safe-start needs \"on\" or \"off\".".into())),
        other => return Err(usage(format!("Unknown command \"{}\".", other.join(" ")))),
    };
    if forget && !matches!(command, Command::ForgetSettings | Command::Help) {
        return Err(usage("--forget-settings belongs to uninstall.".into()));
    }
    let home = home
        .or_else(platform::default_home)
        .ok_or_else(|| Failure::new(Code::Io, "Cannot find the user's local data folder."))?;
    Ok((
        command,
        Options {
            app,
            home,
            from,
            dry_run,
            allow_unknown_app,
        },
    ))
}
