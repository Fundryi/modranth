use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::thread;
use std::time::Duration;

use hook_core::JOB_COMMAND;
use serde_json::{Value, json};

use crate::worlds;

const REPORT_FILE: &str = ".modranth-job.json";
const BEAT: Duration = Duration::from_millis(250);
const LAST_WRITES: usize = 20;

#[derive(Default)]
pub struct Progress {
    pub done: AtomicU64,
    pub all: AtomicU64,
}

impl Progress {
    pub fn add(&self, bytes: usize) {
        self.done.fetch_add(bytes as u64, Ordering::Relaxed);
    }
}

pub fn run_command() -> Option<ExitCode> {
    let mut words = std::env::args_os().skip(1);
    if words.next()? != JOB_COMMAND {
        return None;
    }
    let job = words.next().and_then(|job| read(job.to_str()?));
    Some(if job.is_some_and(|job| run(&job).is_some()) {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    })
}

fn read(hex: &str) -> Option<Value> {
    let bytes: Option<Vec<u8>> = (0..hex.len())
        .step_by(2)
        .map(|at| u8::from_str_radix(hex.get(at..at + 2)?, 16).ok())
        .collect();
    serde_json::from_slice(&bytes?).ok()
}

fn run(job: &Value) -> Option<()> {
    let word = |name: &str| job[name].as_str();
    let instance = PathBuf::from(word("instance")?);
    let token = word("token").filter(|token| {
        (1..=32).contains(&token.len()) && token.bytes().all(|b| b.is_ascii_alphanumeric())
    })?;
    if !instance.is_absolute() || !instance.is_dir() {
        return None;
    }
    let backups = instance.join(worlds::BACKUPS);
    fs::create_dir_all(&backups).ok()?;
    let file = backups.join(REPORT_FILE);
    let progress = Progress::default();
    let is_over = AtomicBool::new(false);
    let answer = thread::scope(|scope| {
        let beating = scope.spawn(|| beat(&file, token, &progress, &is_over));
        let answer = match (word("do"), word("world"), word("file")) {
            (Some("space"), Some(world), _) => Some(worlds::space(&instance, world)),
            (Some("restore"), _, Some(file)) => {
                Some(worlds::restore(&instance, file, token, &progress))
            }
            (Some("sweep"), ..) => {
                worlds::sweep(&instance);
                Some(Ok(json!({})))
            }
            _ => None,
        };
        is_over.store(true, Ordering::Release);
        beating.thread().unpark();
        answer
    })?
    .unwrap_or_else(|trouble| trouble.told());
    let mut last = json!({"token": token, "over": true});
    if let (Some(last), Value::Object(answer)) = (last.as_object_mut(), answer) {
        last.extend(answer);
    }
    let is_told = (0..LAST_WRITES).any(|_| {
        fs::write(&file, last.to_string()).is_ok() || {
            thread::sleep(BEAT);
            false
        }
    });
    worlds::sweep(&instance);
    is_told.then_some(())
}

fn beat(file: &Path, token: &str, progress: &Progress, is_over: &AtomicBool) {
    let mut beats = 0u64;
    while !is_over.load(Ordering::Acquire) {
        beats += 1;
        let state = json!({
            "token": token,
            "beat": beats,
            "done": progress.done.load(Ordering::Relaxed),
            "all": progress.all.load(Ordering::Relaxed),
        });
        let _ = fs::write(file, state.to_string());
        thread::park_timeout(BEAT);
    }
}
