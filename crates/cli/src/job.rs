use std::ffi::OsStr;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::thread;
use std::time::{Duration, SystemTime};

use hook_core::{
    ANSWER_ENDING, JOB_COMMAND, JOBS_FOLDER, PROGRAM_FILE, QUESTION_ENDING, is_job_token,
};
use modranth_crash::{mod_names, why_it_crashed};
use serde_json::{Value, json};

use crate::names::names;
use crate::{bin, graphics, offline, page_update, second_copy, world_tools, worlds};

const BEAT: Duration = Duration::from_millis(250);
const LAST_WRITES: usize = 20;
const RESTORE: &str = "restore";
const MAKES_A_WORLD: [&str; 3] = [RESTORE, "world-copy", "world-import"];
const DAY: Duration = Duration::from_secs(24 * 60 * 60);
const RESTORE_KEPT_FOR: u32 = 30;
const MOST_IDLE_BEATS: u32 = 480;
const MOST_PATIENT_BEATS: u32 = 7200;

#[derive(Default)]
pub struct Progress {
    pub done: AtomicU64,
    pub all: AtomicU64,
    moves: AtomicU64,
    is_patient: AtomicBool,
}

impl Progress {
    pub fn add(&self, bytes: usize) {
        self.done.fetch_add(bytes as u64, Ordering::Relaxed);
    }

    pub fn moved(&self) {
        self.moves.fetch_add(1, Ordering::Relaxed);
    }

    pub fn wait_longer(&self, is_patient: bool) {
        self.is_patient.store(is_patient, Ordering::Relaxed);
    }

    fn steps(&self) -> u64 {
        let done = self.done.load(Ordering::Relaxed);
        done.wrapping_add(self.moves.load(Ordering::Relaxed))
    }
}

pub fn run_command() -> Option<ExitCode> {
    let mut words = std::env::args_os().skip(1);
    if words.next()? != JOB_COMMAND {
        return None;
    }
    let question = words.next().map(PathBuf::from);
    Some(if question.is_some_and(|file| run(&file).is_some()) {
        ExitCode::SUCCESS
    } else {
        ExitCode::FAILURE
    })
}

fn run(file: &Path) -> Option<()> {
    let token = file
        .file_stem()?
        .to_str()
        .filter(|word| is_job_token(word))?;
    let place = file.parent().filter(|place| is_ours(place))?;
    if file.extension()? != QUESTION_ENDING {
        return None;
    }
    let question = fs::read(file).ok()?;
    let question: Value = serde_json::from_slice(&question).unwrap_or_default();
    let instance = PathBuf::from(question["instance"].as_str().unwrap_or_default());
    let job = question["do"].as_str().unwrap_or_default().to_owned();
    let stopped = question["stopped"].as_str().map(str::to_owned);
    let is_there = instance.is_absolute() && instance.is_dir();
    let mut unfinished = (MAKES_A_WORLD.contains(&job.as_str()) && is_there)
        .then(|| worlds::Unfinished::begin(&instance, token));
    let is_taken_back =
        fs::remove_file(file).is_err_and(|error| error.kind() == io::ErrorKind::NotFound);
    if is_taken_back {
        unfinished?.ok()?.tidy_up();
        return None;
    }
    forget_old(place);
    let answer_file = file.with_extension(ANSWER_ENDING);
    let progress = Progress::default();
    let is_over = AtomicBool::new(false);
    let answer = thread::scope(|scope| {
        let beating = scope.spawn(|| beat(&answer_file, &progress, &is_over));
        let home = place.parent().unwrap_or(place);
        let answer = match job.as_str() {
            "graphics" => Some(graphics::answer(&question)),
            "update-look" => Some(page_update::look(home, &question)),
            "update-install" => Some(page_update::install(home, &progress)),
            "offline-add" => Some(offline::add(&question)),
            "bin-list" | "bin-back" | "bin-empty" => {
                Some(bin::work(&instance, &question, &progress))
            }
            _ => is_there
                .then(|| work(question, &instance, place, unfinished.as_mut(), &progress))
                .flatten(),
        };
        is_over.store(true, Ordering::Release);
        beating.thread().unpark();
        answer.unwrap_or_else(|| json!({"trouble": "not-understood"}))
    });
    let mut last = json!({"over": true, "do": job});
    if let (Some(last), Value::Object(answer)) = (last.as_object_mut(), answer) {
        last.extend(answer);
    }
    let is_told = (0..LAST_WRITES).any(|_| {
        fs::write(&answer_file, last.to_string()).is_ok() || {
            thread::sleep(BEAT);
            false
        }
    });
    if is_told || !place.exists() {
        if let Some(Ok(unfinished)) = unfinished {
            unfinished.tidy_up();
        }
        if stopped.is_some() && is_there {
            worlds::sweep(&instance, stopped.as_deref());
        }
    }
    is_told.then_some(())
}

fn work(
    mut question: Value,
    instance: &Path,
    place: &Path,
    unfinished: Option<&mut io::Result<worlds::Unfinished>>,
    progress: &Progress,
) -> Option<Value> {
    let word = |name: &str| question[name].as_str();
    let told = |answer: Result<Value, worlds::Trouble>| {
        Some(answer.unwrap_or_else(|trouble| trouble.told()))
    };
    match (word("do")?, word("world"), word("file")) {
        ("space", Some(world), _) => told(worlds::space(instance, world, progress)),
        (RESTORE, _, Some(file)) => told(worlds::restore(instance, file, unfinished?, progress)),
        ("sweep", ..) => {
            let stopped = word("stopped").filter(|word| is_job_token(word))?;
            progress.wait_longer(true);
            let question = place.join(stopped).with_extension(QUESTION_ENDING);
            Some(worlds::ended(instance, &question, stopped))
        }
        ("backups", ..) => {
            let known = question["known"].as_array()?;
            let known = known.iter().filter_map(Value::as_str).collect();
            told(worlds::list(instance, &known, progress).map_err(Into::into))
        }
        ("crash", ..) => why_it_crashed(question),
        ("mods", ..) => {
            let known = serde_json::from_value(question["known"].take()).unwrap_or_default();
            Some(json!({"files": mod_names(instance, known)}))
        }
        ("names", ..) => names(&question),
        ("bin-keep", ..) => Some(bin::keep(instance, &question)),
        ("copy-files", ..) => Some(second_copy::copy(instance, &question, progress)),
        ("world-info" | "world-copy" | "world-import", ..) => {
            Some(world_tools::work(instance, &question, unfinished, progress))
        }
        ("kept", ..) => crate::kept::kept(place.parent()?, instance, &question, progress),
        _ => None,
    }
}

fn is_ours(place: &Path) -> bool {
    let depth = Path::new(PROGRAM_FILE).components().count();
    let this = std::env::current_exe().unwrap_or_default();
    let homes = place.parent().zip(this.ancestors().nth(depth));
    place.ends_with(JOBS_FOLDER)
        && homes.is_some_and(|(asked, own)| {
            let own = own.canonicalize();
            own.is_ok() && own.ok() == asked.canonicalize().ok()
        })
}

fn beat(file: &Path, progress: &Progress, is_over: &AtomicBool) {
    let mut beats = 0u64;
    let mut idle = 0;
    let mut before = 0;
    while !is_over.load(Ordering::Acquire) {
        beats += 1;
        let steps = progress.steps();
        idle = if steps == before { idle + 1 } else { 0 };
        before = steps;
        let most = if progress.is_patient.load(Ordering::Relaxed) {
            MOST_PATIENT_BEATS
        } else {
            MOST_IDLE_BEATS
        };
        if idle > most {
            std::process::exit(1);
        }
        let state = json!({
            "beat": beats,
            "done": progress.done.load(Ordering::Relaxed),
            "all": progress.all.load(Ordering::Relaxed),
        });
        let _ = fs::write(file, state.to_string());
        thread::park_timeout(BEAT);
    }
}

fn is_of_a_restore(answer: &Path) -> bool {
    let told = fs::read(answer).unwrap_or_default();
    serde_json::from_slice::<Value>(&told).is_ok_and(|told| told["do"] == RESTORE)
}

fn forget_old(place: &Path) {
    for entry in fs::read_dir(place).into_iter().flatten().flatten() {
        let file = entry.path();
        let word = |part: Option<&OsStr>| part.and_then(OsStr::to_str).map(str::to_owned);
        let is_named = word(file.file_stem()).is_some_and(|token| is_job_token(&token))
            && word(file.extension())
                .is_some_and(|ending| [QUESTION_ENDING, ANSWER_ENDING].contains(&ending.as_str()));
        let changed = entry.metadata().and_then(|about| about.modified());
        let age = changed
            .ok()
            .and_then(|at| SystemTime::now().duration_since(at).ok())
            .filter(|age| is_named && *age > DAY);
        if age.is_some_and(|age| age > DAY * RESTORE_KEPT_FOR || !is_of_a_restore(&file)) {
            let _ = fs::remove_file(file);
        }
    }
}
