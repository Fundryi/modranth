use std::path::Path;
use std::sync::atomic::Ordering;

use serde_json::{Value, json};

use crate::auto_update;
use crate::failure::{Code, Failure};
use crate::job::Progress;
use crate::release::{VERSION, is_newer, is_version};
use crate::update;

const MOST_NEWS: usize = 20;

pub fn look(home: &Path, question: &Value) -> Value {
    let since = question["since"]
        .as_str()
        .filter(|version| is_version(version))
        .unwrap_or(VERSION);
    let installed = match auto_update::prepare(home) {
        Ok(installed) => installed,
        Err(failure) => return told(&failure),
    };
    let newest = match update::newest() {
        Ok(newest) => newest,
        Err(failure) => {
            let mut told = told(&failure);
            told["installed"] = json!(installed);
            return told;
        }
    };
    let news = if is_newer(&newest, since) {
        update::changelog(&newest).map_or_else(|_| Vec::new(), |text| news(&text, since))
    } else {
        Vec::new()
    };
    json!({"installed": installed, "newest": newest, "news": news})
}

pub fn install(home: &Path, progress: &Progress) -> Value {
    progress.wait_longer(true);
    let loaded = |bytes| progress.done.store(bytes, Ordering::Relaxed);
    match auto_update::bring(home, &loaded) {
        Ok(version) => json!({"installed": version}),
        Err(failure) => told(&failure),
    }
}

fn told(failure: &Failure) -> Value {
    json!({
        "failed": failure.message,
        "isAdministrator": failure.code == Code::Usage,
    })
}

fn news(changelog: &str, since: &str) -> Vec<Value> {
    changelog
        .replace('\r', "")
        .split("\n## ")
        .skip(1)
        .filter_map(|part| {
            let (version, text) = part.split_once('\n')?;
            let version = version.trim();
            (is_version(version) && is_newer(version, since))
                .then(|| json!({"version": version, "text": text.trim()}))
        })
        .take(MOST_NEWS)
        .collect()
}
