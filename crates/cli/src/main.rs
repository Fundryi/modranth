mod ai;
mod auto_update;
mod commands;
mod engine;
mod failure;
mod files;
mod graphics;
mod job;
mod kept;
mod last_run;
mod names;
mod page_update;
mod platform;
mod record;
mod release;
mod report;
mod terminal;
#[cfg(test)]
mod tests;
mod turn;
mod unfinished;
mod update;
mod window;
mod worlds;

use std::ffi::OsString;
use std::io::{self, IsTerminal, Write};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;

use hook_core::Preset;

use engine::{Done, Engine, Installer};
use failure::{Code, Failure};
use release::{LICENSES, TEST_BUILD, VERSION};
use terminal::Terminal;

const HELP: &str = "\
Modranth: adds optional modules to the installed Modrinth App.
Not affiliated with or endorsed by Modrinth.

Usage: modranth [command] [options]
Without a command, Modranth opens its window.

Commands:
  install              Install Modranth, or bring it to the version of this program
  update               Look for a newer version and install it
  repair               Put missing or damaged parts back in place
  uninstall            Remove Modranth; the Modrinth App is stock again
  status               Show every part and its state
  safe-start on|off    Start the app without Modranth, or with it again
  auto-update on|off   Install new versions by itself, or not (off at first)
  licenses             Show the licence and the third-party licences
  mcp                  Run the MCP server; your AI program starts this itself
  ai [tool]            The same tools for an AI program in a terminal

Options:
{app}
  --preset <name>  How the first install starts: no-ads (default), keep-ads,
                 or nothing (the app looks as before)
  --dry-run      Print what would be done and change nothing;
                 with status: only show which app would be used
  --verbose      Name every file
  --help         Show this text
  --version      Show the version

Exit codes:
  0 done                      6 Smart App Control would block Modranth
  1 file or system error      7 a file with the name of ours is not from Modranth
  2 wrong usage               8 wrong processor architecture
  3 app not found, or several 9 this program is damaged
  4 not the Modrinth App     10 Modranth is not installed
  5 the app is running       11 Modranth is installed for another app
                             12 a path cannot be used in a menu entry (Linux)
                             14 macOS does not allow Modranth to change the app
";

#[derive(Clone)]
pub struct Options {
    pub app: Option<PathBuf>,
    pub home: PathBuf,
    pub dry_run: bool,
    pub verbose: bool,
    pub allow_unknown_app: bool,
    pub wait_for_app: bool,
    pub preset: Option<Preset>,
}

enum Command {
    Window {
        ask_uninstall: bool,
    },
    #[cfg(test_build)]
    Scene(String),
    Help,
    Version,
    Install,
    Update,
    Repair,
    Uninstall,
    Status,
    SafeStart(bool),
    AutoUpdate(bool),
    Licenses,
    #[cfg(target_os = "macos")]
    AppUpdated,
}

fn main() -> ExitCode {
    #[cfg(windows)]
    platform::use_system_libraries_only();
    if let Some(code) = auto_update::run_hidden_command() {
        return code;
    }
    if let Some(code) = job::run_command() {
        return code;
    }
    if let Some(code) = ai::run_command() {
        return code;
    }
    match parse(std::env::args_os().skip(1)).and_then(run) {
        Ok(()) => ExitCode::SUCCESS,
        Err(failure) => {
            terminal::complain(&failure);
            ExitCode::from(failure.code as u8)
        }
    }
}

fn run((command, mut options): (Command, Options)) -> Result<(), Failure> {
    let only_prints = matches!(
        command,
        Command::Help | Command::Version | Command::Licenses
    );
    if !only_prints && let Err(failure) = platform::check_user() {
        #[cfg(windows)]
        if matches!(command, Command::Window { .. }) {
            return platform::offer_normal_start();
        }
        return Err(failure);
    }
    #[cfg(target_os = "macos")]
    if !options.dry_run
        && matches!(
            command,
            Command::Window { .. }
                | Command::Install
                | Command::Update
                | Command::Repair
                | Command::Uninstall
                | Command::AppUpdated
        )
    {
        platform::finish_move(&options.home);
    }
    match command {
        Command::Window { ask_uninstall } => {
            options.wait_for_app = true;
            window::run(Arc::new(Installer::new()), options, ask_uninstall)
        }
        #[cfg(test_build)]
        Command::Scene(scene) => {
            options.wait_for_app = true;
            window::run(Arc::new(window::Fake::new(&scene)?), options, false)
        }
        Command::Help => {
            print!("{}", HELP.replace("{app}", platform::APP_HELP));
            Ok(())
        }
        Command::Version => {
            println!("modranth {VERSION}");
            Ok(())
        }
        Command::Install => say(Installer::new().install(&options, &mut Terminal)),
        Command::Update => say(Installer::new().update(&options, &mut Terminal)),
        Command::Repair => say(Installer::new().repair(&options, &mut Terminal)),
        Command::Uninstall => say(Installer.uninstall(&options, &mut Terminal)),
        Command::Status => terminal::status(&options),
        Command::SafeStart(on) => say(Installer.turn(&options, !on)),
        Command::AutoUpdate(on) => say(Installer.turn_auto_update(&options, on)),
        Command::Licenses => {
            let _ = io::stdout().write_all(LICENSES.as_bytes());
            Ok(())
        }
        #[cfg(target_os = "macos")]
        Command::AppUpdated => {
            window::leave_dock();
            platform::app_updated(&options)
        }
    }
}

fn say(result: Result<Done, Failure>) -> Result<(), Failure> {
    result.map(|done| terminal::say(&done))
}

fn parse(args: impl Iterator<Item = OsString>) -> Result<(Command, Options), Failure> {
    let usage = |text: String| {
        Failure::new(
            Code::Usage,
            format!("{text}\nRun \"modranth --help\" for the list of commands."),
        )
    };
    let mut words = Vec::new();
    let mut app = None;
    let mut preset = None;
    let (mut dry_run, mut verbose, mut allow_unknown_app, mut help, mut version, mut in_window) =
        (false, false, false, false, false, false);
    let mut args = args;
    while let Some(arg) = args.next() {
        let text = arg.to_string_lossy().into_owned();
        match text.as_str() {
            "--app" => {
                let path = args
                    .next()
                    .filter(|v| !v.is_empty() && !v.to_string_lossy().starts_with("--"))
                    .ok_or_else(|| usage(format!("--app needs a {}.", platform::APP_KEY)))?;
                app = Some(std::path::absolute(&path).map_err(|e| usage(format!("--app: {e}")))?);
            }
            "--preset" => {
                let name = args.next().unwrap_or_default();
                preset = Some(Preset::from_name(&name.to_string_lossy()).ok_or_else(|| {
                    usage("--preset needs \"no-ads\", \"keep-ads\" or \"nothing\".".into())
                })?);
            }
            "--dry-run" => dry_run = true,
            "--verbose" => verbose = true,
            "--allow-unknown-app" if TEST_BUILD => allow_unknown_app = true,
            "--window" => in_window = true,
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
        [] if window::has_display() => Command::Window {
            ask_uninstall: false,
        },
        [] => Command::Help,
        #[cfg(test_build)]
        ["window", scene] => Command::Scene((*scene).to_owned()),
        ["uninstall"] if in_window => Command::Window {
            ask_uninstall: true,
        },
        ["install"] => Command::Install,
        ["update"] => Command::Update,
        ["repair"] => Command::Repair,
        ["uninstall"] => Command::Uninstall,
        ["status"] => Command::Status,
        ["licenses"] => Command::Licenses,
        #[cfg(target_os = "macos")]
        ["app-updated"] => Command::AppUpdated,
        ["safe-start", "on"] => Command::SafeStart(true),
        ["safe-start", "off"] => Command::SafeStart(false),
        ["auto-update", "on"] => Command::AutoUpdate(true),
        ["auto-update", "off"] => Command::AutoUpdate(false),
        ["auto-update", ..] => return Err(usage("auto-update needs \"on\" or \"off\".".into())),
        ["safe-start", ..] => return Err(usage("safe-start needs \"on\" or \"off\".".into())),
        other => return Err(usage(format!("Unknown command \"{}\".", other.join(" ")))),
    };
    if in_window && !matches!(command, Command::Window { .. }) {
        return Err(usage("--window works only with uninstall.".into()));
    }
    if preset.is_some() && !matches!(command, Command::Install) {
        return Err(usage("--preset works only with install.".into()));
    }
    let is_interactive = (io::stdin().is_terminal() && io::stdout().is_terminal())
        || (TEST_BUILD && std::env::var_os("MODRANTH_TEST_TERMINAL").is_some());
    Ok((
        command,
        Options {
            app,
            home: platform::home()?,
            dry_run,
            verbose,
            allow_unknown_app,
            wait_for_app: is_interactive,
            preset,
        },
    ))
}
