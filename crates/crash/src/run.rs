use std::borrow::Cow;

use super::patterns::proof_line;
use super::{Evidence, Kind, LogFile, Proof};

pub const STOPPED: &str = "stopped from outside, by the stop button or the system";
pub const EXIT: &str = "# Process exited with status: ";
const MOST_LINES: usize = 400;
const LAST_ENTRIES: usize = 20;
pub const CHAT: &str = "[CHAT]";
const NEW_EXIT: [(&str, &str); 3] = [
    ("exitcode=0x0x", "exit code: 0x"),
    ("exitcode=", "exit code: "),
    ("signal=", "signal: "),
];
const SAVED: [&str; 3] = [
    "Crash report saved to",
    "crash report has been saved to",
    "is saved as:",
];
const ENDS_THE_GAME: [&str; 7] = [
    "Uncaught exception in thread \"Render thread\"",
    "Uncaught exception in thread \"main\"",
    "Unreported exception thrown",
    "Reported exception thrown",
    "Unhandled game exception",
    "Minecraft has crashed!",
    "Game crashed!",
];
const REPORTS: [&str; 2] = [
    "---- Minecraft Crash Report ----",
    "# A fatal error has been detected by the Java Runtime Environment",
];

pub struct Text<'a> {
    pub kind: Kind,
    pub name: &'a str,
    pub body: String,
}

pub struct Run<'a> {
    pub texts: Vec<Text<'a>>,
    pub exit: Option<String>,
    pub end: End,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum End {
    Crashed,
    Fine,
    Open,
}

impl<'a> Text<'a> {
    fn new(file: &'a LogFile) -> Self {
        Self {
            kind: file.kind,
            name: &file.name,
            body: first_report(with_known_exit(without_chat(plain(&file.text))), file.kind),
        }
    }

    pub fn is_warning(&self, at: usize) -> bool {
        self.own_entry(at)
            .or_else(|| self.entry_before(at))
            .is_some_and(is_mild)
    }

    pub fn is_advice(&self, at: usize) -> bool {
        let line = self.body[self.line_start(at)..].trim_start();
        let is_warned = |entry: &str| entry.contains("/WARN]");
        line.starts_with("- ") && self.entry_before(at).is_some_and(is_warned)
    }

    pub fn is_remark(&self, at: usize) -> bool {
        let is_remark = |entry: &str| is_mild(entry) && !entry.contains("[STDERR");
        self.own_entry(at).is_some_and(is_remark)
    }

    pub fn went_on_after(&self, at: usize) -> bool {
        let later = self.body[at..].lines().skip(1);
        later
            .filter(|line| is_entry(line))
            .nth(LAST_ENTRIES)
            .is_some()
    }

    fn entry_before(&self, at: usize) -> Option<&str> {
        let mut before = self.body[..self.line_start(at)]
            .rsplit('\n')
            .take(MOST_LINES);
        before.find(|line| is_entry(line))
    }

    fn own_entry(&self, at: usize) -> Option<&str> {
        let line = self.body[self.line_start(at)..].lines().next();
        line.filter(|line| is_entry(line))
    }

    pub fn line_start(&self, at: usize) -> usize {
        self.body[..at].rfind('\n').map_or(0, |end| end + 1)
    }

    pub fn proof(&self, at: usize) -> Proof {
        let start = self.line_start(at);
        let line = self.body[start..].lines().next().unwrap_or_default();
        Proof {
            file: self.name.to_owned(),
            line: self.body[..start].matches('\n').count() + 1,
            text: proof_line(line),
        }
    }
}

impl<'a> Run<'a> {
    pub fn read(evidence: &'a Evidence) -> Self {
        let first = |kind| {
            evidence
                .files
                .iter()
                .find(|file| file.kind == kind)
                .map(Text::new)
        };
        let launcher = first(Kind::Launcher);
        let game = first(Kind::Game).filter(|game| {
            launcher
                .as_ref()
                .is_none_or(|launcher| same_run(&launcher.body, &game.body))
        });
        let status = launcher
            .as_ref()
            .and_then(|launcher| {
                launcher
                    .body
                    .rfind(EXIT)
                    .map(|at| &launcher.body[at + EXIT.len()..])
            })
            .and_then(|rest| rest.lines().next())
            .map(|status| status.trim().to_owned());

        let mut texts: Vec<Text> = launcher.into_iter().chain(game).collect();
        let saved: Vec<Text> = [Kind::Crash, Kind::Java]
            .into_iter()
            .filter_map(first)
            .filter(|report| {
                texts.is_empty()
                    || texts
                        .iter()
                        .any(|log| was_saved_now(&log.body, file_name(report.name)))
            })
            .collect();
        let report = !saved.is_empty()
            || texts
                .iter()
                .any(|log| REPORTS.iter().any(|report| log.body.contains(report)));
        let stopped = !report
            && status
                .as_deref()
                .is_some_and(|status| from_outside(status, &texts));
        let end = match status.as_deref() {
            _ if report => End::Crashed,
            Some(status) if status.ends_with(": 0") => End::Fine,
            Some(_) if stopped => End::Open,
            Some(_) => End::Crashed,
            None if texts.first().is_some_and(breaks_off) => End::Crashed,
            None => End::Open,
        };
        texts.extend(saved);
        let exit = status.map(|status| match meaning(&status, stopped) {
            Some(meaning) => format!("{status} ({meaning})"),
            None => status,
        });
        Self { texts, exit, end }
    }

    pub fn files(&self, evidence: &Evidence) -> Vec<usize> {
        let is_part = |file: &LogFile| {
            let mut texts = self.texts.iter();
            texts.any(|text| text.kind == file.kind && text.name == file.name)
        };
        let all = evidence.files.iter().enumerate();
        all.filter(|(_, file)| is_part(file))
            .map(|(at, _)| at)
            .collect()
    }
}

fn with_known_exit(mut text: String) -> String {
    if let Some(at) = text.rfind(EXIT).map(|at| at + EXIT.len()) {
        let known = NEW_EXIT.iter().find(|(new, _)| text[at..].starts_with(new));
        if let Some((new, old)) = known {
            text.replace_range(at..at + new.len(), old);
        }
    }
    text
}

fn was_saved_now(log: &str, report: &str) -> bool {
    let mut before = "";
    log.lines().any(|line| {
        let saved = |line: &str| SAVED.iter().any(|sign| line.contains(sign));
        let is_named = line
            .split(['/', '\\', ' ', '"', '\''])
            .any(|part| part == report);
        let is_saved = is_named && (saved(line) || saved(before));
        before = line;
        is_saved
    })
}

fn breaks_off(log: &Text) -> bool {
    let signs = || ENDS_THE_GAME.iter().chain(&SAVED);
    let mut last = log.body.lines().rev().take(MOST_LINES);
    last.any(|line| signs().any(|sign| line.contains(sign)))
}

fn first_report(mut text: String, kind: Kind) -> String {
    let start = match kind {
        Kind::Java => None,
        Kind::Crash => Some(0),
        _ => text.find(REPORTS[0]),
    };
    let Some(second) = start.and_then(|start| Some(start + second_report(&text[start..])?)) else {
        return text;
    };
    let rest = text.split_off(second);
    if kind != Kind::Crash {
        let end = rest.rfind(EXIT).unwrap_or(rest.len());
        text.extend(rest[..end].matches('\n'));
        text.push_str(&rest[end..]);
    }
    text
}

fn second_report(text: &str) -> Option<usize> {
    let head = text.match_indices(REPORTS[0]).nth(1).map(|(at, _)| at);
    let first_frame = text.find("\n\tat ").unwrap_or(text.len());
    let mut times = text.match_indices("\nTime: ").map(|(at, _)| at + 1);
    let time = times.next().filter(|at| *at > first_frame);
    head.into_iter().chain(time.or_else(|| times.next())).min()
}

fn is_entry(line: &str) -> bool {
    line.starts_with('[') && line.contains("]: ")
}

fn is_mild(entry: &str) -> bool {
    entry.contains("/WARN]") || entry.contains("/INFO]")
}

fn without_chat(text: String) -> String {
    let said = |line: &str| {
        let own = line.find("]: ").map(|at| at + 3)?;
        let is_info = line.starts_with('[') && line[..own].contains("INFO");
        let by_player = line[own..]
            .trim_start_matches("[Not Secure] ")
            .starts_with('<');
        let shown = line[own..].find(CHAT).map(|at| own + at + CHAT.len());
        shown.or(by_player.then_some(own)).filter(|_| is_info)
    };
    if !text.contains("]: <") && !text.contains("[Not Secure] <") && !text.contains(CHAT) {
        return text;
    }
    let mut out = String::with_capacity(text.len());
    for line in text.split_inclusive('\n') {
        match said(line) {
            Some(at) => out.extend([&line[..at], "\n"]),
            None => out.push_str(line),
        }
    }
    out
}

fn plain(text: &str) -> String {
    let text = if text.contains('\r') {
        Cow::Owned(text.replace('\r', ""))
    } else {
        Cow::Borrowed(text)
    };
    if !text.contains('\u{a7}') {
        return text.into_owned();
    }
    let mut out = String::with_capacity(text.len());
    for (index, part) in text.split('\u{a7}').enumerate() {
        let skip = if index == 0 {
            0
        } else {
            part.chars()
                .next()
                .filter(|code| *code != '\n')
                .map_or(0, char::len_utf8)
        };
        out.push_str(&part[skip..]);
    }
    out
}

fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

fn same_run(launcher: &str, game: &str) -> bool {
    let seen: Vec<(&str, &str)> = launcher.lines().take(400).filter_map(stamp).collect();
    game.lines()
        .take(60)
        .filter_map(stamp)
        .any(|line| seen.contains(&line))
}

fn stamp(line: &str) -> Option<(&str, &str)> {
    let (head, message) = line.split_once("]: ")?;
    let colon = head.find(':')?;
    let time = head.get(colon.checked_sub(2)?..colon + 6)?;
    Some((time, message.trim())).filter(|(_, message)| !message.is_empty())
}

fn from_outside(status: &str, logs: &[Text]) -> bool {
    const KILLED: [&str; 12] = [
        "exit code: 1",
        "exit code: 0xc000013a",
        "exit status: 130",
        "exit status: 137",
        "exit status: 143",
        "exit code: 1073807364",
        "exit code: 130",
        "exit code: 137",
        "exit code: 143",
        "signal: 2",
        "signal: 9",
        "signal: 15",
    ];
    KILLED.contains(&code_of(status))
        && logs.first().is_some_and(|log| {
            let tail: Vec<&str> = log
                .body
                .lines()
                .rev()
                .filter(|line| !line.is_empty())
                .take(30)
                .collect();
            tail.iter().any(|line| line.contains("/INFO]"))
                && !tail.iter().any(|line| {
                    line.trim_start().starts_with("at ")
                        || line.contains("/FATAL]")
                        || line.contains("Exception")
                        || line.contains("Error:")
                })
        })
}

fn code_of(status: &str) -> &str {
    status.split(" (").next().unwrap_or(status)
}

fn meaning(status: &str, stopped: bool) -> Option<&'static str> {
    if stopped {
        return Some(STOPPED);
    }
    [
        (
            "exit code: 0xc0000005",
            "a native library touched memory that is not its own",
        ),
        (
            "exit code: 0xc0000409",
            "a native library, often the graphics driver, gave up",
        ),
        (
            "exit code: 0xc0000374",
            "a native library damaged the memory",
        ),
        (
            "exit code: 0xcfffffff",
            "did not respond, closed by Windows",
        ),
        (
            "signal: 9",
            "killed by the system, often because memory ran out",
        ),
        (
            "signal: 11",
            "a native library touched memory that is not its own",
        ),
        ("signal: 6", "Java or a native library gave up"),
    ]
    .iter()
    .find(|(code, _)| code_of(status) == *code)
    .map(|(_, meaning)| *meaning)
}
