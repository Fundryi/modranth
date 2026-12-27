use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use modranth_ai::{Host, Look};

use crate::Options;
use crate::commands;
use crate::failure::Failure;
use crate::platform::{self, PROGRAM_FILE};
use crate::record::Record;
use crate::release::{TEST_BUILD, VERSION};

const NO_USABLE_APP: &str = "Modranth finds no Modrinth App that it can use. Ask the user to open the program Modranth, it says why.";
const NOT_STARTED: &str = "The Modrinth App could not be started.";
const TRIED_BEFORE: &str =
    "Modranth has already tried to start the Modrinth App, and it did not open.";

struct Computer {
    options: Options,
    tried_to_open: AtomicBool,
    needs_repair: AtomicBool,
}

pub fn run_command() -> Option<ExitCode> {
    let mut words = std::env::args_os()
        .skip(1)
        .map(|word| word.to_string_lossy().into_owned());
    let command = words.next()?;
    let words: Vec<String> = words.collect();
    let is_server = command == "mcp" && words.is_empty();
    if !is_server && command != "ai" {
        return None;
    }
    #[cfg(windows)]
    platform::keep_own_streams();
    let computer = match Computer::new() {
        Ok(computer) => computer,
        Err(failure) => {
            eprintln!("{}", failure.message);
            return Some(ExitCode::from(failure.code as u8));
        }
    };
    if !is_server {
        return Some(modranth_ai::run(&computer, &words));
    }
    Some(match modranth_ai::serve(Arc::new(computer)) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    })
}

impl Computer {
    fn new() -> Result<Self, Failure> {
        Ok(Self {
            options: Options {
                app: None,
                home: installation_of_this_program().map_or_else(platform::home, Ok)?,
                dry_run: false,
                verbose: false,
                allow_unknown_app: TEST_BUILD,
                wait_for_app: false,
                preset: None,
            },
            tried_to_open: AtomicBool::new(false),
            needs_repair: AtomicBool::new(false),
        })
    }
}

fn installation_of_this_program() -> Option<PathBuf> {
    let program = std::env::current_exe().ok()?;
    let depth = Path::new(PROGRAM_FILE).components().count();
    let home = program.ancestors().nth(depth)?;
    let is_installed = platform::same_path(&program, &home.join(PROGRAM_FILE));
    (is_installed && Record::read(home).is_some()).then(|| home.to_path_buf())
}

fn without_paths(text: String, instead: &str) -> String {
    if text.contains(['/', '\\']) {
        instead.to_owned()
    } else {
        text
    }
}

impl Host for Computer {
    fn home(&self) -> &Path {
        &self.options.home
    }

    fn version(&self) -> &'static str {
        VERSION
    }

    fn look(&self) -> Look {
        let state = commands::state(&self.options);
        if state.app_running {
            self.tried_to_open.store(false, Ordering::Relaxed);
        }
        self.needs_repair
            .store(state.cannot_load, Ordering::Relaxed);
        let app = match state.apps.as_slice() {
            [app] => Some(commands::or_unknown(app.version.as_deref()).to_owned()),
            _ => None,
        };
        Look {
            modranth: state.installed,
            app,
            app_runs: state.app_running,
            turned_off: state.turned_off,
            detail: without_paths(state.detail, NO_USABLE_APP),
        }
    }

    fn needs_repair(&self) -> bool {
        self.needs_repair.load(Ordering::Relaxed)
    }

    fn open_app(&self) -> Result<(), String> {
        let ask_user = |why: &str| format!("{why} Ask the user to open the Modrinth App.");
        if self.tried_to_open.load(Ordering::Relaxed) {
            return Err(ask_user(TRIED_BEFORE));
        }
        platform::check_user()
            .and_then(|()| commands::start_app(&self.options))
            .map_err(|failure| ask_user(&without_paths(failure.message, NOT_STARTED)))?;
        self.tried_to_open.store(true, Ordering::Relaxed);
        Ok(())
    }
}
