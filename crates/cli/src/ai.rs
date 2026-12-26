use std::path::Path;
use std::process::ExitCode;
use std::sync::Arc;

use modranth_ai::{Host, Look};

use crate::Options;
use crate::commands;
use crate::failure::Failure;
use crate::platform;
use crate::release::{TEST_BUILD, VERSION};

struct Computer {
    options: Options,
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
                home: platform::home()?,
                dry_run: false,
                verbose: false,
                allow_unknown_app: TEST_BUILD,
                wait_for_app: false,
                preset: None,
            },
        })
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
        let app = match state.apps.as_slice() {
            [app] => Some(commands::or_unknown(app.version.as_deref()).to_owned()),
            _ => None,
        };
        Look {
            modranth: state.installed,
            app,
            app_runs: state.app_running,
            turned_off: state.turned_off,
            detail: state.detail,
        }
    }

    fn open_app(&self) -> Result<(), String> {
        platform::check_user()
            .and_then(|()| commands::start_app(&self.options))
            .map_err(|failure| {
                format!("{} Ask the user to open the Modrinth App.", failure.message)
            })
    }
}
