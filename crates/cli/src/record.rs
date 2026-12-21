use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::failure::Failure;
use crate::files::write_atomic;

pub const FILE: &str = "install.json";

pub struct Placed {
    pub path: PathBuf,
    pub sha256: String,
    pub version: Option<String>,
}

pub struct Record {
    pub modranth_version: String,
    pub installed_at: String,
    pub app_folder: PathBuf,
    pub app_version: Option<String>,
    pub hook: Placed,
    pub bundle: Placed,
}

impl Record {
    pub fn read(home: &Path) -> Option<Self> {
        let value: Value = serde_json::from_slice(&fs::read(home.join(FILE)).ok()?).ok()?;
        let text = |v: &Value| v.as_str().map(str::to_owned);
        let placed = |v: &Value| {
            Some(Placed {
                path: text(&v["path"])?.into(),
                sha256: text(&v["sha256"])?,
                version: text(&v["version"]),
            })
        };
        Some(Self {
            modranth_version: text(&value["modranthVersion"])?,
            installed_at: text(&value["installedAt"])?,
            app_folder: text(&value["app"]["folder"])?.into(),
            app_version: text(&value["app"]["version"]),
            hook: placed(&value["hook"])?,
            bundle: placed(&value["bundle"])?,
        })
    }

    pub fn write(&self, home: &Path) -> Result<(), Failure> {
        let placed = |p: &Placed| json!({ "path": p.path.to_string_lossy(), "sha256": p.sha256, "version": p.version });
        let value = json!({
            "modranthVersion": self.modranth_version,
            "installedAt": self.installed_at,
            "app": { "folder": self.app_folder.to_string_lossy(), "version": self.app_version },
            "hook": placed(&self.hook),
            "bundle": placed(&self.bundle),
        });
        write_atomic(&home.join(FILE), format!("{value:#}\n").as_bytes())
    }
}
