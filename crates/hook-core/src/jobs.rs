use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Mutex, PoisonError};
use std::thread;
use std::time::Duration;

use crate::{json_string, private_folder};

pub const JOB_COMMAND: &str = "job";
pub const JOBS_FOLDER: &str = "jobs";
pub const QUESTION_ENDING: &str = "question";
pub const ANSWER_ENDING: &str = "answer";
const MESSAGE_START: &str = r#"["modranth:job",""#;
const TOKEN_LIMIT: usize = 32;
const ANSWER_LIMIT: u64 = 8 * 1024 * 1024;
const FAILED_STARTS: usize = 5;
const PAUSE_BEFORE_NEXT_START: Duration = Duration::from_millis(100);

#[derive(Debug, PartialEq, Eq)]
pub enum JobStep<'a> {
    Start(&'a str),
    Look,
    End,
}

pub fn is_job_token(token: &str) -> bool {
    (1..=TOKEN_LIMIT).contains(&token.len()) && token.bytes().all(|b| b.is_ascii_alphanumeric())
}

pub fn job_from_page(json: &str) -> Option<(&str, JobStep<'_>)> {
    let rest = json.strip_prefix(MESSAGE_START)?.strip_suffix(']')?;
    let (token, step) = rest.split_once("\",")?;
    let step = match step {
        r#""look""# => JobStep::Look,
        r#""end""# => JobStep::End,
        question if question.starts_with('{') => JobStep::Start(question),
        _ => return None,
    };
    is_job_token(token).then_some((token, step))
}

fn in_turn(task: impl FnOnce() + Send + 'static) {
    type Task = Box<dyn FnOnce() + Send>;
    static WORKER: Mutex<Option<Sender<Task>>> = Mutex::new(None);
    let mut worker = WORKER.lock().unwrap_or_else(PoisonError::into_inner);
    if worker.is_none() {
        let (sender, tasks) = channel::<Task>();
        let run = move || tasks.into_iter().for_each(|task| task());
        *worker = thread::Builder::new().spawn(run).ok().map(|_| sender);
    }
    if let Some(worker) = worker.as_ref() {
        let _ = worker.send(Box::new(task));
    }
}

pub fn heard_job(
    folder: &Path,
    (token, step): (&str, JobStep<'_>),
    start: impl FnOnce(&Path) -> io::Result<()> + Send + 'static,
    run_in_page: impl FnOnce(&str) + Send + 'static,
) {
    let place = folder.join(JOBS_FOLDER);
    let file = |ending: &str| -> PathBuf { place.join(format!("{token}.{ending}")) };
    let (question, answer) = (file(QUESTION_ENDING), file(ANSWER_ENDING));
    match step {
        JobStep::Start(text) => {
            let text = text.to_owned();
            in_turn(move || {
                let started = private_folder(&place).and_then(|()| {
                    fs::write(&question, text)?;
                    let (question, answer) = (question.clone(), answer.clone());
                    thread::Builder::new().spawn(move || {
                        if let Err(error) = start(&question) {
                            in_turn(move || not_started(&question, &answer, &error));
                        }
                    })
                });
                if let Err(error) = started {
                    not_started(&question, &answer, &error);
                }
            });
        }
        JobStep::Look => {
            let token = token.to_owned();
            in_turn(move || {
                let told = read_answer(&answer);
                let told = told.map_or_else(|| "null".to_owned(), |told| json_string(&told));
                run_in_page(&format!(
                    "window.dispatchEvent(new CustomEvent('modranth:job',{{detail:{{token:'{token}',told:{told}}}}}))"
                ));
            });
        }
        JobStep::End => in_turn(move || {
            let _ = fs::remove_file(&question);
            let _ = fs::remove_file(&answer);
        }),
    }
}

fn not_started(question: &Path, answer: &Path, error: &io::Error) {
    if fs::remove_file(question).is_ok() {
        let why = json_string(&error.to_string());
        let told = format!(r#"{{"over":true,"trouble":"not-started","about":{why}}}"#);
        let _ = fs::write(answer, told);
    }
}

pub fn start_in_spite_of_an_update<T>(start: impl Fn() -> io::Result<T>) -> io::Result<T> {
    for _ in 0..FAILED_STARTS {
        if let Ok(started) = start() {
            return Ok(started);
        }
        thread::sleep(PAUSE_BEFORE_NEXT_START);
    }
    start()
}

fn read_answer(answer: &Path) -> Option<String> {
    let file = File::open(answer).ok()?;
    if file.metadata().ok()?.len() > ANSWER_LIMIT {
        return Some(r#"{"over":true,"trouble":"too-long"}"#.to_owned());
    }
    let mut told = String::new();
    file.take(ANSWER_LIMIT).read_to_string(&mut told).ok()?;
    Some(told)
}
