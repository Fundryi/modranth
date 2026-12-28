use std::fmt::{self, Display};
use std::path::PathBuf;

use hook_core::Preset;

use crate::Options;
use crate::commands;
use crate::failure::Failure;
use crate::platform;
use crate::report;
use crate::unfinished::{self, Unfinished};
use crate::update;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    Checking,
    WaitingForApp,
    Downloading,
    Placing,
    Removing,
}

pub trait Reporter {
    fn step(&mut self, step: Step);
    fn cancelled(&self) -> bool {
        false
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Done {
    pub headline: String,
    pub notes: Vec<String>,
    pub hints: Vec<String>,
    pub unchanged: bool,
    pub version: Option<String>,
}

impl Done {
    pub fn new(headline: impl Into<String>) -> Self {
        Self {
            headline: headline.into(),
            ..Self::default()
        }
    }
}

impl Display for Done {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(&self.headline)?;
        self.notes.iter().try_for_each(|note| write!(f, "\n{note}"))
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AppInfo {
    pub path: PathBuf,
    pub version: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Health {
    NoApp,
    SeveralApps,
    Absent,
    Older,
    Newer,
    Good,
    Broken,
    NotLoaded,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    pub health: Health,
    pub apps: Vec<AppInfo>,
    pub app_running: bool,
    pub installed: Option<String>,
    pub turned_off: bool,
    pub auto_update: bool,
    pub preset: Preset,
    pub detail: String,
    pub cannot_load: bool,
}

pub trait Engine {
    fn state(&self, options: &Options) -> State;
    fn newer_version(&self, options: &Options) -> Result<Option<String>, Failure>;
    fn install(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure>;
    fn update(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure>;
    fn repair(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure>;
    fn uninstall(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure>;
    fn turn(&self, options: &Options, on: bool) -> Result<Done, Failure>;
    fn turn_auto_update(&self, options: &Options, on: bool) -> Result<Done, Failure>;
    fn report(&self, options: &Options) -> String;
    fn start_app(&self, options: &Options) -> Result<(), Failure>;
    fn is_replaced(&self, options: &Options) -> bool;
    fn open_installed(&self, options: &Options) -> Result<(), Failure>;
    fn asks_first(&self) -> bool;
    fn open_settings(&self);
    fn settings_changed(&self) -> bool;
    fn remember(&self, options: &Options, work: &Unfinished);
    fn recall(&self, options: &Options) -> Option<Unfinished>;
    fn forget(&self, options: &Options);
}

pub struct Installer;

impl Installer {
    pub fn new() -> Self {
        let _ = commands::own_program();
        Self
    }
}

impl Engine for Installer {
    fn state(&self, options: &Options) -> State {
        commands::state(options)
    }

    fn newer_version(&self, options: &Options) -> Result<Option<String>, Failure> {
        update::newer_version(options)
    }

    fn install(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        commands::install(options, reporter)
    }

    fn update(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        update::update(options, reporter)
    }

    fn repair(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        commands::repair(options, reporter)
    }

    fn uninstall(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        commands::uninstall(options, reporter)
    }

    fn turn(&self, options: &Options, on: bool) -> Result<Done, Failure> {
        commands::turn(options, on)
    }

    fn turn_auto_update(&self, options: &Options, on: bool) -> Result<Done, Failure> {
        commands::turn_auto_update(options, on)
    }

    fn report(&self, options: &Options) -> String {
        report::report(options).0
    }

    fn start_app(&self, options: &Options) -> Result<(), Failure> {
        commands::start_app(options)
    }

    fn is_replaced(&self, options: &Options) -> bool {
        commands::is_replaced(options)
    }

    fn open_installed(&self, options: &Options) -> Result<(), Failure> {
        commands::open_installed(options)
    }

    fn asks_first(&self) -> bool {
        platform::protects_apps()
    }

    fn open_settings(&self) {
        platform::open_settings();
    }

    fn settings_changed(&self) -> bool {
        platform::settings_changed()
    }

    fn remember(&self, options: &Options, work: &Unfinished) {
        unfinished::remember(&options.home, work);
    }

    fn recall(&self, options: &Options) -> Option<Unfinished> {
        unfinished::recall(&options.home)
    }

    fn forget(&self, options: &Options) {
        unfinished::forget(&options.home);
    }
}
