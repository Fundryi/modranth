use std::path::Path;

use serde_json::{Value, json};

use crate::job::Progress;

pub fn keep(_home: &Path, _instance: &Path, _question: &Value, _progress: &Progress) -> Value {
    json!({"trouble": "not-built"})
}

pub fn work(_home: &Path, _question: &Value, _progress: &Progress) -> Value {
    json!({"trouble": "not-built"})
}
