use hook_core::{NO_AUTO_UPDATE_FILE, SAFE_START_ENV, SAFE_START_FILE};

use crate::Options;
use crate::commands::{
    BUNDLE_FILE, BUNDLE_VERSION_TAG, HookState, LOG_FILE, find_app, hook_state, or_unknown, state,
    tagged,
};
use crate::engine::{Reporter, Step};
use crate::failure::{Failure, IoContext};
use crate::files::read_if_present;
use crate::last_run;
use crate::platform::{self, APP_LABEL};
use crate::record::Record;
use crate::release::VERSION;

pub struct Terminal;

impl Reporter for Terminal {
    fn step(&mut self, step: Step) {
        match step {
            Step::WaitingForApp => println!("Close the Modrinth App to go on."),
            Step::Downloading => println!("Downloading the new version ..."),
            Step::Checking | Step::Placing | Step::Removing => {}
        }
    }
}

pub fn status(options: &Options) -> Result<(), Failure> {
    if options.dry_run {
        let app = find_app(options, None)?;
        println!("{APP_LABEL:<19}{}", app.path.display());
        println!("App version:       {}", or_unknown(app.version.as_deref()));
        println!("Dry run: only looked up the app.");
        return Ok(());
    }

    let home = &options.home;
    let record = Record::read(home);
    println!("modranth           {VERSION}");
    let app = find_app(options, record.as_ref());
    match &app {
        Ok(app) => {
            println!("{APP_LABEL:<19}{}", app.path.display());
            println!("App version:       {}", or_unknown(app.version.as_deref()));
            let running = platform::running(Some(&app.path)).at("check", &app.path)?;
            println!(
                "App running:       {}",
                if running.is_empty() { "no" } else { "yes" }
            );
            println!("State:             {}", state(options).detail);
            let hook_path = platform::hook_path(&app.path, home);
            let hook = match hook_state(&hook_path, record.as_ref())? {
                HookState::Absent => "not installed".to_owned(),
                HookState::Foreign => {
                    format!(
                        "not installed; {} is not from modranth",
                        hook_path.display()
                    )
                }
                HookState::Ours(version) => match (version, &record) {
                    (Some(version), _) => format!("installed, version {version}"),
                    (None, Some(r)) => {
                        format!("installed, placed by modranth {}", r.modranth_version)
                    }
                    (None, None) => "installed, version unknown".to_owned(),
                },
            };
            println!("Loader:            {hook}");
        }
        Err(failure) => println!("App:               {}", failure.message),
    }
    let bundle = match read_if_present(&home.join(BUNDLE_FILE))? {
        None => "not installed".to_owned(),
        Some(data) => format!(
            "installed, version {}",
            or_unknown(tagged(&data, BUNDLE_VERSION_TAG, b'"').as_deref())
        ),
    };
    println!("Modules:           {bundle}");
    let safe_start = if home.join(SAFE_START_FILE).exists() {
        "on, the app starts without modranth"
    } else if std::env::var(SAFE_START_ENV).is_ok_and(|v| v.trim() == "1") {
        "on through the environment variable MODRANTH_SAFE_START"
    } else {
        "off (switched on, the app starts without modranth)"
    };
    println!("Safe start:        {safe_start}");
    let auto_update = if home.join(NO_AUTO_UPDATE_FILE).exists() {
        "off"
    } else {
        "on"
    };
    println!("Updates itself:    {auto_update}");
    for (label, value) in platform::status_lines(home, app.as_ref().ok().map(|a| a.path.as_path()))
    {
        println!("{label:<19}{value}");
    }
    println!("modranth folder:   {}", home.display());
    if let Some(record) = &record {
        println!("Installed at:      {}", record.installed_at);
    }
    match read_if_present(&home.join(LOG_FILE))? {
        None => println!("Log:               empty, the app has not started with modranth yet"),
        Some(data) => {
            let last_run = last_run::describe(&String::from_utf8_lossy(&data));
            println!(
                "Last run:          {}",
                last_run
                    .as_deref()
                    .unwrap_or("The log names no start of the app.")
            );
            println!("Log:               {}", home.join(LOG_FILE).display());
        }
    }
    app.map(|_| ())
        .map_err(|f| Failure::new(f.code, "The app check failed, see above."))
}
