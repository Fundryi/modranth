use std::path::PathBuf;

use hook_core::{
    BUNDLE_FILE, BUNDLE_VERSION_TAG, LOG_FILE, SAFE_START_ENV, ai_is_on, auto_update_is_on,
};

use crate::Options;
use crate::commands::{
    HookState, hook_state, is_turned_off, look_at_app, or_unknown, state_of, tagged,
};
use crate::engine::AppInfo;
use crate::failure::Failure;
use crate::files::read_if_present;
use crate::last_run;
use crate::platform::{self, APP_LABEL};
use crate::record::Record;
use crate::release::VERSION;

const HOME_VARIABLE: &str = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
const HOME_SIGN: &str = if cfg!(windows) { "%USERPROFILE%" } else { "~" };

pub fn report(options: &Options) -> (String, Result<AppInfo, Failure>) {
    let home = &options.home;
    let record = Record::read(home);
    let mut lines = vec![("Modranth", VERSION.to_owned())];
    let app = look_at_app(options, record.as_ref());
    match &app {
        Ok(app) => {
            lines.extend(app_lines(app));
            let running = match platform::running(Some(&app.path)) {
                Ok(found) if found.is_empty() => "no".to_owned(),
                Ok(_) => "yes".to_owned(),
                Err(error) => format!("unknown, {error}"),
            };
            lines.push(("App running:", running));
            let state = state_of(options, record.as_ref(), Ok(app.clone()));
            lines.push(("State:", state.detail));
            lines.push(("Loader:", loader(options, app, record.as_ref())));
        }
        Err(failure) => lines.push(("App:", failure.message.clone())),
    }
    let bundle = match read_if_present(&home.join(BUNDLE_FILE)) {
        Err(failure) => failure.message,
        Ok(None) => "not installed".to_owned(),
        Ok(Some(data)) => format!(
            "installed, version {}",
            or_unknown(tagged(&data, BUNDLE_VERSION_TAG, b'"').as_deref())
        ),
    };
    lines.push(("Modules:", bundle));
    let safe_start = if is_turned_off(home) {
        "on, the app starts without Modranth"
    } else if std::env::var(SAFE_START_ENV).is_ok_and(|v| v.trim() == "1") {
        "on through the environment variable MODRANTH_SAFE_START"
    } else {
        "off (switched on, the app starts without Modranth)"
    };
    lines.push(("Safe start:", safe_start.to_owned()));
    let auto_update = if auto_update_is_on(home) { "on" } else { "off" };
    lines.push(("Updates itself:", auto_update.to_owned()));
    let helper = if ai_is_on(home) { "on" } else { "off" };
    lines.push(("MCP server:", helper.to_owned()));
    lines.extend(platform::status_lines(
        home,
        app.as_ref().ok().map(|a| a.path.as_path()),
    ));
    lines.push(("Modranth folder:", home.display().to_string()));
    if let Some(record) = record {
        lines.push(("Installed at:", record.installed_at));
    }
    match read_if_present(&home.join(LOG_FILE)) {
        Err(failure) => lines.push(("Log:", failure.message)),
        Ok(None) => lines.push((
            "Log:",
            "empty, the app has not started with Modranth yet".to_owned(),
        )),
        Ok(Some(data)) => {
            let last_run = last_run::describe(&String::from_utf8_lossy(&data))
                .unwrap_or_else(|| "The log names no start of the app.".to_owned());
            lines.push(("Last run:", last_run));
            lines.push(("Log:", home.join(LOG_FILE).display().to_string()));
        }
    }
    (table(&lines), app)
}

pub fn app_only(app: &AppInfo) -> String {
    table(&app_lines(app))
}

fn app_lines(app: &AppInfo) -> [(&'static str, String); 2] {
    let version = or_unknown(app.version.as_deref());
    let architecture = platform::app_architecture(&app.path).ok().flatten();
    [
        (APP_LABEL, app.path.display().to_string()),
        (
            "App version:",
            format!("{version} ({})", or_unknown(architecture)),
        ),
    ]
}

fn loader(options: &Options, app: &AppInfo, record: Option<&Record>) -> String {
    let path = platform::hook_path(&app.path, &options.home);
    match (hook_state(&path, record), record) {
        (Err(failure), _) => failure.message,
        (Ok(HookState::Absent), _) => "not installed".to_owned(),
        (Ok(HookState::Foreign), _) => {
            format!("not installed; {} is not from Modranth", path.display())
        }
        (Ok(HookState::Ours(Some(version))), _) => format!("installed, version {version}"),
        (Ok(HookState::Ours(None)), Some(record)) => {
            format!("installed, placed by Modranth {}", record.modranth_version)
        }
        (Ok(HookState::Ours(None)), None) => "installed, version unknown".to_owned(),
    }
}

fn table(lines: &[(&str, String)]) -> String {
    let lines: Vec<String> = lines
        .iter()
        .map(|(label, value)| format!("{label:<19}{value}"))
        .collect();
    without_home(lines.join("\n"))
}

pub fn without_home(text: String) -> String {
    let Some(home) = std::env::var_os(HOME_VARIABLE).map(PathBuf::from) else {
        return text;
    };
    let mut names: Vec<String> = [home.canonicalize().ok(), Some(home)]
        .into_iter()
        .flatten()
        .map(|path| {
            path.to_string_lossy()
                .trim_start_matches(r"\\?\")
                .trim_end_matches(['/', '\\'])
                .to_owned()
        })
        .filter(|name| !name.is_empty())
        .collect();
    names.sort_by_key(|name| std::cmp::Reverse(name.len()));
    names
        .iter()
        .fold(text, |text, name| replace_folder(&text, name))
}

fn replace_folder(text: &str, folder: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(next) = rest.chars().next() {
        let after = rest.get(folder.len()..).filter(|after| {
            let start = &rest[..folder.len()];
            let same = start == folder || (cfg!(windows) && start.eq_ignore_ascii_case(folder));
            same && !after.starts_with(|c: char| c.is_alphanumeric() || "-_".contains(c))
        });
        if let Some(after) = after {
            out.push_str(HOME_SIGN);
            rest = after;
        } else {
            out.push(next);
            rest = &rest[next.len_utf8()..];
        }
    }
    out
}
