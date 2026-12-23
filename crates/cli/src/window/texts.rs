use std::fmt::Display;

use hook_core::Preset;

use super::ui::Action;
use crate::engine::Step;
use crate::release::VERSION;

pub const PRODUCT: &str = "modranth";
pub const AUTO_UPDATE: &str = "Update modranth automatically";

pub const APP: &str = "Modrinth App";
pub const PLACE: &str = "Location";
pub const UNKNOWN_VERSION: &str = "unknown version";

pub const LOADING: &str = "Looking for the Modrinth App";
pub const NO_APP: &str = "Modrinth App not found";
pub const NO_APP_HELP: &str = if cfg!(windows) {
    "modranth is an add-on for the Modrinth App. Install the app first, then check again."
} else {
    "modranth is an add-on for the Modrinth App. Install the app first, then check again. An AppImage is found in your Downloads or Applications folder."
};
pub const SEVERAL_APPS: &str = "Which Modrinth App?";
pub const SEVERAL_APPS_HELP: &str =
    "There is more than one on this computer. Pick the one modranth is for.";
pub const ABSENT: &str = "How do you want to start?";
pub const ABSENT_HELP: &str = "You can change every single thing later in the app.";
pub const BROKEN: &str = "modranth needs a repair";
pub const BROKEN_HELP: &str = "Some of its files are missing or changed. Your settings stay.";
pub const GOOD: &str = "modranth is installed";
pub const GOOD_CHECKING: &str = "Looking for a newer version.";
pub const GOOD_LATEST: &str = "This is the newest version.";
pub const GOOD_UNREACHABLE: &str = "Could not look for a newer version. Are you offline?";
pub const OFF: &str = "modranth is turned off";
pub const OFF_HELP: &str =
    "It is still installed, but the Modrinth App starts without its features.";
pub const ASK_UNINSTALL: &str = "Uninstall modranth?";
pub const ASK_UNINSTALL_HELP: &str =
    "The Modrinth App stays, with everything in it. Only modranth is removed.";
pub const WAITING: &str = "Close the Modrinth App";
pub const STOPPING: &str = "Stopping.";
pub const CLOSING: &str = "This window closes as soon as it is safe.";
pub const FAILED: &str = "That did not work";

pub const CHECK_AGAIN: &str = "Check again";
pub const CONTINUE: &str = "Continue";
pub const INSTALL: &str = "Install modranth";
pub const REPAIR: &str = "Repair";
pub const TURN_ON: &str = "Turn on";
pub const TURN_ON_MAIN: &str = "Turn modranth on";
pub const TURN_OFF: &str = "Turn off";
pub const UNINSTALL: &str = "Uninstall";
pub const KEEP: &str = "Keep it";
pub const OPEN_APP: &str = "Open the Modrinth App";
pub const OPEN_SHORT: &str = "Open the app";
pub const CANCEL: &str = "Cancel";
pub const BACK: &str = "Back";
pub const CLOSE: &str = "Close";
pub const COPY_REPORT: &str = "Copy report";
pub const COPIED: &str = "Copied";
pub const TRY_AGAIN: &str = "Try again";

pub fn product() -> String {
    format!("{PRODUCT} {VERSION}, not affiliated with Modrinth")
}

pub fn cannot_open(error: &dyn Display) -> String {
    format!(
        "Cannot open a window: {error}\nRun \"modranth --help\" for the commands that work without one."
    )
}

pub fn starting_point(preset: Preset) -> (&'static str, &'static str) {
    match preset {
        Preset::NoAds => (
            "Default",
            "No ads, offers or news, plus extras for project pages and notifications.",
        ),
        Preset::KeepAds => (
            "Default, with ads",
            "The same, but the ads stay. They pay mod authors too.",
        ),
        Preset::Nothing => (
            "Everything off",
            "The app looks as before. You switch on what you want.",
        ),
    }
}

pub fn app_open_note(running: bool) -> &'static str {
    if running {
        "The Modrinth App is open. You will be asked to close it."
    } else {
        ""
    }
}

pub fn update_ready(version: &str) -> String {
    format!("Version {version} is ready")
}

pub fn update_to(version: &str) -> String {
    format!("Update to {version}")
}

pub fn update_help(turned_off: bool) -> &'static str {
    if turned_off {
        "Your settings stay as they are. modranth is turned off at the moment."
    } else {
        "Your settings stay as they are."
    }
}

pub fn newer_help(installed: &str) -> String {
    format!(
        "Version {installed} is installed. This program is older ({VERSION}), so it leaves the files as they are."
    )
}

pub fn working(action: Action) -> &'static str {
    match action {
        Action::Update => "Updating modranth",
        Action::Repair => "Repairing modranth",
        Action::Uninstall => "Removing modranth",
        Action::TurnOn => "Turning modranth on",
        Action::TurnOff => "Turning modranth off",
        _ => "Installing modranth",
    }
}

pub fn step(step: Step) -> &'static str {
    match step {
        Step::Checking => "Checking the files.",
        Step::WaitingForApp => "It goes on by itself as soon as the app is closed.",
        Step::Downloading => "Downloading the new version.",
        Step::Placing => "Putting the files in place.",
        Step::Removing => "Taking the files out.",
    }
}
