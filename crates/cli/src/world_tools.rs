use std::path::Path;

use serde_json::{Value, json};

use crate::job::Progress;

pub fn work(_instance: &Path, _question: &Value, _progress: &Progress) -> Value {
    json!({"trouble": "not-built"})
}
