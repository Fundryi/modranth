use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use hook_core::Preset;
use serde_json::{Value, json};

use crate::files::write_atomic;

pub const FILE: &str = "unfinished.json";
const VALID: Duration = Duration::from_secs(10 * 60);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Task {
    Install,
    Update,
    Repair,
    Uninstall,
}

impl Task {
    const ALL: [Self; 4] = [Self::Install, Self::Update, Self::Repair, Self::Uninstall];

    fn name(self) -> &'static str {
        match self {
            Self::Install => "install",
            Self::Update => "update",
            Self::Repair => "repair",
            Self::Uninstall => "uninstall",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Unfinished {
    pub task: Task,
    pub preset: Option<Preset>,
    pub app: Option<PathBuf>,
}

pub fn remember(home: &Path, work: &Unfinished) {
    let text = json!({
        "task": work.task.name(),
        "preset": work.preset.map(Preset::name),
        "app": work.app,
    });
    if fs::create_dir_all(home).is_ok() {
        let _ = write_atomic(&home.join(FILE), text.to_string().as_bytes());
    }
}

pub fn recall(home: &Path) -> Option<Unfinished> {
    let file = home.join(FILE);
    let written = fs::metadata(&file).and_then(|data| data.modified()).ok()?;
    let text = fs::read(&file);
    forget(home);
    if written.elapsed().unwrap_or_default() > VALID {
        return None;
    }
    let value: Value = serde_json::from_slice(&text.ok()?).ok()?;
    let task = value["task"].as_str()?;
    Some(Unfinished {
        task: Task::ALL.into_iter().find(|known| known.name() == task)?,
        preset: value["preset"].as_str().and_then(Preset::from_name),
        app: value["app"].as_str().map(PathBuf::from),
    })
}

pub fn forget(home: &Path) {
    if fs::remove_file(home.join(FILE)).is_ok() {
        let _ = fs::remove_dir(home);
    }
}
