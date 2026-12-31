use std::collections::HashMap;
use std::fs;
use std::hash::{BuildHasher, RandomState};
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use crate::json_string;

pub const AI_FOLDER: &str = "ai";
pub const AI_ON_FILE: &str = "on";
pub const AI_KEPT_FOLDER: &str = "kept";
pub const AI_DOOR_FILE: &str = "door";
const MESSAGE_START: &str = r#"["modranth:ai","#;
const QUESTION_LIMIT: u64 = 64 * 1024;
const GUEST_LIMIT: usize = 16;
const ANSWER_LIMIT: Duration = Duration::from_secs(120);
const GUEST_CHECK: Duration = Duration::from_millis(250);
const FIRST_LINE_LIMIT: Duration = Duration::from_secs(10);
const IDLE_LIMIT: Duration = Duration::from_secs(300);
const TAKE_LIMIT: Duration = Duration::from_secs(30);
const WHAT_IT_HOLDS: &str = "holds:true";
const DOOR_FAILED: &str = "failed: ";
const NO_ANSWER: &str = r#"{"error":{"code":"LOST","message":"The Modrinth App did not answer."}}"#;

#[derive(Debug, PartialEq, Eq)]
pub enum FromPage<'a> {
    Open,
    Turn(bool),
    Holds(Vec<u64>),
    Answer(u64, &'a str),
}

pub trait Guest: Read + Write {
    fn give_up_after(&mut self, limit: Duration);
    fn is_gone(&self) -> bool;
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

struct Waiting {
    sender: Sender<String>,
    openings: u64,
    is_asked: bool,
    is_in_doubt: bool,
}

#[derive(Default)]
struct Questions {
    last: u64,
    openings: u64,
    waiting: HashMap<u64, Waiting>,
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
            if ticket == r#""holds""# {
                let held = answer.strip_prefix('[')?.strip_suffix(']')?;
                let held = held.split(',').filter(|ticket| !ticket.is_empty());
                return held
                    .map(|ticket| ticket.parse().ok())
                    .collect::<Option<_>>()
                    .map(FromPage::Holds);
            }
            Some(FromPage::Answer(ticket.parse().ok()?, answer))
        }
    }
}

pub fn heard(
    folder: &Path,
    word: FromPage<'_>,
    open: impl FnOnce() -> Result<(), String>,
    close: impl FnOnce(),
    run_in_page: impl FnOnce(&str),
) {
    match word {
        FromPage::Open if ai_is_on(folder) => {
            if let Err(why) = open() {
                note_failed_door(folder, &why);
                run_in_page(&ai_answer(false, &why));
            }
        }
        FromPage::Open => {
            close();
            run_in_page(&ai_answer(false, ""));
        }
        FromPage::Turn(true) => {
            let opened = if turn_ai(folder, true) {
                open()
            } else {
                Err(String::new())
            };
            if opened.is_err() {
                turn_ai(folder, false);
                close();
            }
            let why = opened.as_ref().err().map_or("", String::as_str);
            run_in_page(&ai_answer(opened.is_ok(), why));
        }
        FromPage::Turn(false) => {
            let on = turn_ai(folder, false);
            close();
            run_in_page(&ai_answer(on, ""));
        }
        FromPage::Holds(tickets) => page_holds(&tickets),
        FromPage::Answer(ticket, answer) => answered(ticket, answer),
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

fn ai_answer(on: bool, why: &str) -> String {
    to_page(&format!("on:{on},why:{}", json_string(why)))
}

fn to_page(detail: &str) -> String {
    format!("window.dispatchEvent(new CustomEvent('modranth:ai',{{detail:{{{detail}}}}}))")
}

pub fn door_file(folder: &Path) -> PathBuf {
    folder.join(AI_FOLDER).join(AI_DOOR_FILE)
}

fn note_failed_door(folder: &Path, why: &str) {
    let _ = fs::write(door_file(folder), format!("{DOOR_FAILED}{why}\n"));
}

pub fn why_door_failed(door: &str) -> Option<&str> {
    door.strip_prefix(DOOR_FAILED).map(str::trim_end)
}

pub fn new_secret() -> String {
    (0..4u64)
        .map(|part| format!("{:016x}", RandomState::new().hash_one(part)))
        .collect()
}

fn answered(ticket: u64, answer: &str) {
    let waiting = questions().waiting.remove(&ticket);
    if let Some(waiting) = waiting {
        let _ = waiting.sender.send(answer.to_owned());
    }
}

pub fn page_opened(run_in_page: impl FnOnce(&str)) {
    let mut is_any = false;
    {
        let mut questions = questions();
        questions.openings += 1;
        for waiting in questions.waiting.values_mut() {
            waiting.is_in_doubt |= waiting.is_asked;
            is_any |= waiting.is_in_doubt;
        }
    }
    if is_any {
        run_in_page(&to_page(WHAT_IT_HOLDS));
    }
}

fn note_asked(ticket: u64) -> bool {
    let mut questions = questions();
    let openings = questions.openings;
    questions.waiting.get_mut(&ticket).is_some_and(|waiting| {
        waiting.is_asked = true;
        waiting.is_in_doubt |= waiting.openings != openings;
        waiting.is_in_doubt
    })
}

fn page_holds(tickets: &[u64]) {
    questions().waiting.retain(|ticket, waiting| {
        let is_held = tickets.contains(ticket);
        waiting.is_in_doubt &= !is_held;
        !waiting.is_in_doubt
    });
}

pub fn page_restarted() {
    questions().waiting.clear();
}

pub fn serve(guest: impl Guest, _place: Place, keys: &Keys, run_in_page: &dyn Fn(&str) -> bool) {
    let _ = talk(guest, keys, run_in_page);
}

fn talk(mut guest: impl Guest, keys: &Keys, run_in_page: &dyn Fn(&str) -> bool) -> io::Result<()> {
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
            let waiting = Waiting {
                sender,
                openings: questions.openings,
                is_asked: false,
                is_in_doubt: false,
            };
            questions.waiting.insert(ticket, waiting);
            (ticket, answer)
        };
        let is_sent = run_in_page(&to_page(&format!(
            "ticket:{ticket},question:{}",
            json_string(&question)
        )));
        if !is_sent {
            questions().waiting.remove(&ticket);
        } else if note_asked(ticket) {
            run_in_page(&to_page(WHAT_IT_HOLDS));
        }
        let guest = guest.get_mut();
        let answer = wait_for(&answer, guest);
        if matches!(answer, Err(RecvTimeoutError::Timeout)) {
            questions().waiting.remove(&ticket);
            run_in_page(&to_page(&format!("gone:{ticket}")));
        }
        guest.give_up_after(TAKE_LIMIT);
        guest.write_all(answer.as_deref().unwrap_or(NO_ANSWER).as_bytes())?;
        guest.write_all(b"\n")?;
        guest.flush()?;
    }
}

fn wait_for(answer: &Receiver<String>, guest: &impl Guest) -> Result<String, RecvTimeoutError> {
    let until = Instant::now() + ANSWER_LIMIT;
    loop {
        let answer = answer.recv_timeout(GUEST_CHECK);
        let is_waiting = matches!(answer, Err(RecvTimeoutError::Timeout));
        if !is_waiting || guest.is_gone() || Instant::now() >= until {
            return answer;
        }
    }
}

fn next_line(guest: &mut impl BufRead) -> io::Result<Option<String>> {
    let mut line = String::new();
    guest.take(QUESTION_LIMIT).read_line(&mut line)?;
    Ok(line.strip_suffix('\n').map(str::to_owned))
}

pub(crate) fn private_folder(place: &Path) -> io::Result<()> {
    let mut folder = fs::DirBuilder::new();
    folder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut folder, 0o700);
    folder.create(place)
}
