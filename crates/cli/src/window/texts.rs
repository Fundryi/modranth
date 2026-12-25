use std::fmt::Display;

use hook_core::Preset;

use super::ui::{Action, Frame};
use crate::engine::Step;
use crate::release::VERSION;

pub const PRODUCT: &str = "Modranth";
pub const AUTO_UPDATE: &str = "Update Modranth automatically";

pub const LOADING: &str = "Looking for the Modrinth App";
pub const NO_APP: &str = "Modrinth App not found";
pub const NO_APP_HELP: &str = "Modranth is an add-on for the Modrinth App. Install the app first, then check again. If it is installed in an unusual place, choose it yourself.";
pub const LOST_APP_HELP: &str = "Modranth is still installed. If you moved the app, choose its new place. If you removed it, uninstall Modranth too.";
pub const NOT_THE_APP: &str = "That is not the Modrinth App";
pub const CHOOSE_APP_TITLE: &str = if cfg!(windows) {
    "Choose the folder with Modrinth App.exe in it"
} else if cfg!(target_os = "macos") {
    "Choose the Modrinth App"
} else {
    "Choose the AppImage of the Modrinth App"
};
pub const SEVERAL_APPS: &str = "Which Modrinth App?";
pub const ABSENT: &str = "The Modrinth App without the ads";
pub const ABSENT_HELP: &str =
    "Pick how to start. You can change every single thing later in the app.";
pub const BROKEN: &str = "Modranth needs a repair";
pub const BROKEN_HELP: &str = "A repair puts everything back in place. Your settings stay.";
pub const BROKEN_BY_OTHERS_HELP: &str = "This has to be solved first, then a repair helps.";
pub const NOT_LOADED: &str = "Modranth did not start";
pub const NOT_LOADED_HELP: &str =
    "The last start of the Modrinth App did not load it. A repair checks every file.";
pub const GOOD: &str = "Modranth is installed";
pub const GOOD_CHECKING: &str = "Looking for a newer version.";
pub const GOOD_LATEST: &str = "This is the newest version.";
pub const GOOD_UNREACHABLE: &str = "Could not look for a newer version.";
pub const DOWNLOADED: &str = "You can delete the file you just opened.";
pub const OFF: &str = "Modranth is turned off";
pub const OFF_HELP: &str =
    "It is still installed, but the Modrinth App starts without its features.";
pub const ASK_UNINSTALL: &str = "Uninstall Modranth?";
pub const WAITING: &str = "Close the Modrinth App";
pub const WAITING_HELP: &str = "It goes on by itself as soon as the app is closed.";
pub const STOPPING: &str = "Stopping.";
pub const CLOSING: &str = "This window closes as soon as it is safe.";
pub const FAILED: &str = "That did not work";
pub const ASKS: &str = "macOS needs your OK";
pub const ASKS_FIRST_HELP: &str =
    "Modranth has to change the Modrinth App, and macOS protects your apps.";
pub const ASKS_FIRST_NOTE: &str = "Click Continue. macOS may say that it stopped Modranth. That is normal the first time. Then the settings open, and you switch on Modranth there.";
pub const SWITCH_ON_HELP: &str = "Switch on Modranth under Privacy & Security, App Management.";
pub const SWITCH_ON_NOTE: &str = "Only then may Modranth change the Modrinth App. After the click this window goes on by itself. If macOS wants to quit and reopen Modranth, agree: it goes on after that too.";
pub const BLOCKED: &str = "Smart App Control blocks Modranth";

pub const FIRST_INSTALL_HELP: &str =
    "The new button above the settings gear opens Modranth and its switches.";
pub const UPDATED_HELP: &str =
    "Your settings are as they were. The next start of the app uses the new version.";
pub const UPDATED_BUT_OFF_HELP: &str =
    "Your settings are as they were. Modranth is still turned off.";
pub const REPAIRED: &str = "Modranth is repaired";
pub const REPAIRED_HELP: &str = "The files are back in place. Your settings are as they were.";
pub const NOTHING_TO_REPAIR: &str = "Nothing had to be repaired";
pub const NOTHING_TO_REPAIR_HELP: &str =
    "Every file of Modranth is in place, so there was nothing to change.";
pub const UNINSTALLED: &str = "Modranth is removed";
pub const UNINSTALLED_HELP: &str = if cfg!(target_os = "macos") {
    "The Modrinth App starts without it. Your instances and worlds are untouched."
} else {
    "The Modrinth App is as Modrinth ships it. Your instances and worlds are untouched."
};
pub const ASK_UNINSTALL_NO_APP_HELP: &str = "Only Modranth is removed, nothing else is touched.";
pub const TURNED_ON: &str = "Modranth is turned on";
pub const TURNED_ON_HELP: &str = "The next start of the app runs with it again.";
pub const TURNED_OFF: &str = "Modranth is turned off";
pub const TURNED_OFF_HELP: &str = "The next start of the app runs without it.";

pub const CHECK_AGAIN: &str = "Check again";
pub const CHOOSE_APP: &str = "Choose the app";
pub const CHOOSE_AGAIN: &str = "Choose again";
pub const OPEN_INSTALLED: &str = "Open the installed Modranth";
pub const GET_APP: &str = "Get the Modrinth App";
pub const CONTINUE: &str = "Continue";
pub const INSTALL: &str = "Install";
pub const REPAIR: &str = "Repair";
pub const TURN_ON: &str = "Turn on";
pub const TURN_OFF: &str = "Turn off";
pub const UNINSTALL: &str = "Uninstall";
pub const KEEP: &str = "Keep it";
pub const OPEN_APP: &str = "Open the Modrinth App";
pub const OPEN_SHORT: &str = "Open the app";
pub const CANCEL: &str = "Cancel";
pub const BACK: &str = "Back";
pub const CLOSE: &str = "Close";
pub const CREDIT_START: &str = "With";
pub const CREDIT_END: &str = "by Lynter";
pub const CREDIT_LABEL: &str = "With love by Lynter. Opens the project on GitHub";
pub const COPY_REPORT: &str = "Copy report";
pub const COPIED: &str = "Copied";
pub const OPEN_SETTINGS: &str = "Open Settings";
pub const TRY_AGAIN: &str = "Try again";

pub const DRAWING_BEFORE: &str =
    "Drawing of the Modrinth App with an ad, an upgrade link and a hosting button, all in orange.";
pub const DRAWING_LEAVING: &str =
    "Drawing of the Modrinth App. Dashed lines mark what comes back without Modranth.";

pub fn product(version: &str) -> String {
    format!("{PRODUCT} {version}")
}

pub fn cannot_open(error: &dyn Display) -> String {
    format!(
        "Cannot open a window: {error}\nRun \"modranth --help\" for the commands that work without one."
    )
}

pub fn drawing_outline(frame: Frame) -> &'static str {
    match frame {
        Frame::None => "An empty dashed outline where the Modrinth App would be.",
        Frame::Two => "Drawing of two Modrinth App windows.",
        _ => "Drawing of an empty Modrinth App window.",
    }
}

pub fn drawing_after(preset: Preset) -> &'static str {
    match preset {
        Preset::NoAds => {
            "Drawing of the Modrinth App without ad, upgrade link and hosting button. The friends list uses the space, and Modranth has a button above the settings gear."
        }
        Preset::KeepAds => {
            "Drawing of the Modrinth App with its ad, without upgrade link and hosting button. Modranth has a button above the settings gear."
        }
        Preset::Nothing => {
            "Drawing of the Modrinth App with ad, upgrade link and hosting button. Modranth has a button above the settings gear."
        }
    }
}

pub fn several_apps_help(count: usize) -> String {
    let there = if count > 2 {
        format!("There are {count} on this computer.")
    } else {
        "There is more than one on this computer.".to_owned()
    };
    format!("{there} Pick the one Modranth is for.")
}

pub fn app_name(version: Option<&str>) -> String {
    match version {
        Some(version) => format!("Modrinth App {version}"),
        None => "Modrinth App".to_owned(),
    }
}

pub fn installed_in(version: &str, app_version: Option<&str>) -> String {
    format!("{} in {}", product(version), app_name(app_version))
}

pub fn fault(detail: &str) -> String {
    let reason = detail
        .strip_prefix("Modranth is installed, but ")
        .unwrap_or(detail)
        .trim_end_matches('.');
    let mut letters = reason.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(letters).collect()
    })
}

pub fn starting_point(preset: Preset) -> (&'static str, &'static str) {
    match preset {
        Preset::NoAds => (
            "Default",
            "No ads, offers, surveys or news. Most extras are on.",
        ),
        Preset::KeepAds => (
            "Default, with ads",
            if cfg!(target_os = "linux") {
                "The same for now. The app has no paid ads on Linux."
            } else {
                "The same, but the ads stay. They pay mod authors too."
            },
        ),
        Preset::Nothing => (
            "Everything off",
            "The app stays as it is. You switch on what you want.",
        ),
    }
}

pub fn first_install(preset: Preset) -> &'static str {
    if preset == Preset::NoAds {
        "Done, the ads are gone"
    } else {
        "Done, Modranth is installed"
    }
}

pub fn updated(version: &str) -> String {
    format!("{} is installed", product(version))
}

pub fn ask_uninstall_help(removed: Option<Preset>) -> &'static str {
    match removed {
        Some(Preset::NoAds) => {
            "The Modrinth App stays, with everything in it. Ads and offers come back."
        }
        Some(Preset::KeepAds) => {
            "The Modrinth App stays, with everything in it. Offers and news come back."
        }
        _ => "The Modrinth App stays, with everything in it. Only Modranth is removed.",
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
        "Your settings stay as they are. Modranth is turned off at the moment."
    } else {
        "Your settings stay as they are."
    }
}

pub fn newer_help(downloaded: bool) -> String {
    if downloaded {
        format!("The file you just opened is the older version {VERSION}. You can delete it.")
    } else {
        format!(
            "It was updated while this window was open. This window is still version {VERSION}."
        )
    }
}

#[cfg(target_os = "linux")]
pub const MISSING_LIBRARY: &str = "Modranth cannot open its window: the system library libxkbcommon-x11 is missing.\nInstall the package libxkbcommon-x11-0 (Ubuntu, Debian) or libxkbcommon-x11 (Fedora, Arch), then start Modranth again.";

pub fn working(action: Action) -> &'static str {
    match action {
        Action::Update => "Updating Modranth",
        Action::Repair => "Repairing Modranth",
        Action::Uninstall => "Removing Modranth",
        Action::TurnOn => "Turning Modranth on",
        Action::TurnOff => "Turning Modranth off",
        _ => "Installing Modranth",
    }
}

pub fn step(step: Step) -> Option<&'static str> {
    match step {
        Step::Checking => Some("Checking the files"),
        Step::WaitingForApp => None,
        Step::Downloading => Some("Downloading the new version"),
        Step::Placing => Some("Putting the files in place"),
        Step::Removing => Some("Taking the files out"),
    }
}
