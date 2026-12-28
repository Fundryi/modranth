mod close;
mod command;
pub mod crash;
mod door;
mod mcp;
mod mod_files;
mod tools;

use std::path::Path;

use serde_json::{Value, json};

pub use command::run;
pub use mcp::serve;

const SKILL: &str = include_str!("../skill/SKILL.md");

pub trait Host: Send + Sync {
    fn home(&self) -> &Path;
    fn version(&self) -> &'static str;
    fn look(&self) -> Look;
    fn open_app(&self) -> Result<(), String>;
    fn needs_repair(&self) -> bool {
        false
    }
}

pub struct Look {
    pub modranth: Option<String>,
    pub app: Option<String>,
    pub app_runs: bool,
    pub turned_off: bool,
    pub detail: String,
}

#[derive(Debug)]
pub struct Trouble {
    code: String,
    message: String,
}

impl Trouble {
    fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_owned(),
            message: message.into(),
        }
    }

    fn json(&self) -> Value {
        json!({"error": {"code": self.code, "message": self.message}})
    }
}
