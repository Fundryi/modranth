use std::path::PathBuf;

use crate::Options;
use crate::failure::Failure;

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
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct State {
    pub health: Health,
    pub apps: Vec<AppInfo>,
    pub app_running: bool,
    pub installed: Option<String>,
    pub turned_off: bool,
    pub auto_update: bool,
    pub detail: String,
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
}
