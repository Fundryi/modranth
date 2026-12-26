use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Evidence {
    pub instance: Instance,
    pub files: Vec<LogFile>,
    pub mods: Vec<Mod>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Instance {
    pub name: String,
    pub minecraft: Option<String>,
    pub loader: Option<String>,
    pub loader_version: Option<String>,
    pub memory: Option<u32>,
    pub java: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct LogFile {
    pub kind: Kind,
    pub name: String,
    pub at: Option<String>,
    pub text: String,
    #[serde(default)]
    pub cut: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Launcher,
    Game,
    Crash,
    Java,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default)]
pub struct Mod {
    pub name: String,
    pub file: String,
    pub project: Option<String>,
    pub version: Option<String>,
    pub enabled: bool,
}

#[derive(Debug, Default, Serialize)]
pub struct Diagnosis {
    pub crashed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit: Option<String>,
    pub causes: Vec<Cause>,
}

#[derive(Debug, Serialize)]
pub struct Cause {
    pub id: String,
    pub what: String,
    pub sure: Sure,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub mods: Vec<Named>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub needs: Vec<Need>,
    pub fix: String,
    pub proof: Vec<Proof>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Sure {
    Low,
    Medium,
    High,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Named {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Need {
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Proof {
    pub file: String,
    pub line: usize,
    pub text: String,
}

pub fn explain(_evidence: &Evidence) -> Diagnosis {
    Diagnosis::default()
}
