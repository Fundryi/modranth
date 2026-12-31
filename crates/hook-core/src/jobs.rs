use std::path::{Path, PathBuf};
use std::{fs, io, thread};

use crate::{json_string, private_folder};

pub const JOB_COMMAND: &str = "job";
pub const JOBS_FOLDER: &str = "jobs";
pub const QUESTION_ENDING: &str = "question";
pub const ANSWER_ENDING: &str = "answer";
const MESSAGE_START: &str = r#"["modranth:job",""#;
const TOKEN_LIMIT: usize = 32;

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

pub fn heard_job(
    folder: &Path,
    (token, step): (&str, JobStep<'_>),
    start: impl FnOnce(&Path) -> io::Result<()> + Send + 'static,
    run_in_page: impl FnOnce(&str),
) {
    let place = folder.join(JOBS_FOLDER);
    let file = |ending: &str| -> PathBuf { place.join(format!("{token}.{ending}")) };
    let (question, answer) = (file(QUESTION_ENDING), file(ANSWER_ENDING));
    match step {
        JobStep::Start(text) => {
            let not_started = move |error: &io::Error| {
                let why = json_string(&error.to_string());
                let told = format!(r#"{{"over":true,"trouble":"not-started","about":{why}}}"#);
                let _ = fs::write(&answer, told);
            };
            if let Err(error) = private_folder(&place).and_then(|()| fs::write(&question, text)) {
                return not_started(&error);
            }
            let _ = thread::Builder::new().spawn(move || {
                if let Err(error) = start(&question)
                    && fs::remove_file(&question).is_ok()
                {
                    not_started(&error);
                }
            });
        }
        JobStep::Look => {
            let told = fs::read_to_string(&answer).ok();
            let told = told.map_or_else(|| "null".to_owned(), |told| json_string(&told));
            run_in_page(&format!(
                "window.dispatchEvent(new CustomEvent('modranth:job',{{detail:{{token:'{token}',told:{told}}}}}))"
            ));
        }
        JobStep::End => {
            let _ = fs::remove_file(&question);
            let _ = fs::remove_file(&answer);
        }
    }
}
