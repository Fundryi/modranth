use std::collections::HashMap;
use std::fs;
use std::hash::{BuildHasher, RandomState};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::sync::{LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use crate::json_string;

pub const AI_FOLDER: &str = "ai";
pub const AI_ON_FILE: &str = "on";
pub const AI_DOOR_FILE: &str = "door";
const MESSAGE_START: &str = r#"["modranth:ai","#;
const QUESTION_LIMIT: u64 = 64 * 1024;
const GUEST_LIMIT: usize = 16;
const ANSWER_LIMIT: Duration = Duration::from_secs(120);
const FIRST_LINE_LIMIT: Duration = Duration::from_secs(10);
const IDLE_LIMIT: Duration = Duration::from_secs(300);
const TAKE_LIMIT: Duration = Duration::from_secs(30);
const NO_ANSWER: &str = r#"{"error":{"code":"LOST","message":"The Modrinth App did not answer."}}"#;

#[derive(Debug, PartialEq, Eq)]
pub enum FromPage<'a> {
    Open,
    Turn(bool),
    Answer(u64, &'a str),
}

pub trait Guest: Read + Write {
    fn give_up_after(&mut self, limit: Duration);
}

pub struct Place;

impl Place {
    pub fn take() -> Option<Self> {
        let place = Self;
        (GUESTS.fetch_add(1, Ordering::AcqRel) < GUEST_LIMIT).then_some(place)
    }
}

impl Drop for Place {
    fn drop(&mut self) {
        GUESTS.fetch_sub(1, Ordering::AcqRel);
    }
}

pub struct Keys {
    secret: String,
    greeting: String,
}

impl Keys {
    #[allow(clippy::new_without_default)]
    pub fn new() -> Self {
        Self {
            secret: new_secret(),
            greeting: new_secret(),
        }
    }

    pub fn door_text(&self, address: &str) -> String {
        format!("{address}\n{}\n{}\n", self.secret, self.greeting)
    }
}

#[derive(Default)]
struct Questions {
    last: u64,
    waiting: HashMap<u64, Sender<String>>,
}

static QUESTIONS: LazyLock<Mutex<Questions>> = LazyLock::new(Mutex::default);
static GUESTS: AtomicUsize = AtomicUsize::new(0);

fn questions() -> MutexGuard<'static, Questions> {
    QUESTIONS.lock().unwrap_or_else(PoisonError::into_inner)
}

pub fn from_page(json: &str) -> Option<FromPage<'_>> {
    let rest = json.strip_prefix(MESSAGE_START)?.strip_suffix(']')?;
    match rest {
        r#""open""# => Some(FromPage::Open),
        r#""on""# => Some(FromPage::Turn(true)),
        r#""off""# => Some(FromPage::Turn(false)),
        _ => {
            let (ticket, answer) = rest.split_once(',')?;
            Some(FromPage::Answer(ticket.parse().ok()?, answer))
        }
    }
}

pub fn ai_is_on(folder: &Path) -> bool {
    folder.join(AI_FOLDER).join(AI_ON_FILE).exists()
}

pub fn turn_ai(folder: &Path, on: bool) -> bool {
    let place = folder.join(AI_FOLDER);
    let marker = place.join(AI_ON_FILE);
    let _ = if on {
        private_folder(&place).and_then(|()| fs::write(&marker, b""))
    } else {
        fs::remove_file(&marker)
    };
    ai_is_on(folder)
}

pub fn ai_answer(on: bool) -> String {
    format!("window.dispatchEvent(new CustomEvent('modranth:ai',{{detail:{{on:{on}}}}}))")
}

pub fn door_file(folder: &Path) -> PathBuf {
    folder.join(AI_FOLDER).join(AI_DOOR_FILE)
}

pub fn new_secret() -> String {
    (0..4u64)
        .map(|part| format!("{:016x}", RandomState::new().hash_one(part)))
        .collect()
}

pub fn answered(ticket: u64, answer: &str) {
    let waiting = questions().waiting.remove(&ticket);
    if let Some(waiting) = waiting {
        let _ = waiting.send(answer.to_owned());
    }
}

pub fn page_restarted() {
    questions().waiting.clear();
}

pub fn serve(guest: impl Guest, _place: Place, keys: &Keys, run_in_page: &dyn Fn(&str)) {
    let _ = talk(guest, keys, run_in_page);
}

fn talk(mut guest: impl Guest, keys: &Keys, run_in_page: &dyn Fn(&str)) -> io::Result<()> {
    guest.give_up_after(FIRST_LINE_LIMIT);
    guest.write_all(format!("{}\n", keys.greeting).as_bytes())?;
    let mut guest = BufReader::new(guest);
    if next_line(&mut guest)?.as_ref() != Some(&keys.secret) {
        return Ok(());
    }
    loop {
        guest.get_mut().give_up_after(IDLE_LIMIT);
        let Some(question) = next_line(&mut guest)? else {
            return Ok(());
        };
        let (ticket, answer) = {
            let (sender, answer) = channel();
            let mut questions = questions();
            questions.last += 1;
            let ticket = questions.last;
            questions.waiting.insert(ticket, sender);
            (ticket, answer)
        };
        run_in_page(&format!(
            "window.dispatchEvent(new CustomEvent('modranth:ai',{{detail:{{ticket:{ticket},question:{}}}}}))",
            json_string(&question)
        ));
        let answer = answer.recv_timeout(ANSWER_LIMIT);
        questions().waiting.remove(&ticket);
        let guest = guest.get_mut();
        guest.give_up_after(TAKE_LIMIT);
        guest.write_all(answer.as_deref().unwrap_or(NO_ANSWER).as_bytes())?;
        guest.write_all(b"\n")?;
        guest.flush()?;
    }
}

fn next_line(guest: &mut impl BufRead) -> io::Result<Option<String>> {
    let mut line = String::new();
    guest.take(QUESTION_LIMIT).read_line(&mut line)?;
    Ok(line.strip_suffix('\n').map(str::to_owned))
}

fn private_folder(place: &Path) -> io::Result<()> {
    let mut folder = fs::DirBuilder::new();
    folder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut folder, 0o700);
    folder.create(place)
}
