use std::borrow::Cow;

use super::patterns::proof_line;
use super::{Evidence, Kind, LogFile, Proof};

pub const STOPPED: &str = "stopped from outside, by the stop button or the system";
const EXIT: &str = "# Process exited with status: ";
const MOST_LINES: usize = 400;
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
            body: match file.kind {
                Kind::Crash => first_report(plain(&file.text)),
                _ => plain(&file.text),
            },
        }
    }

    pub fn is_warning(&self, at: usize) -> bool {
        let head = self.body[..self.line_start(at)]
            .rsplit('\n')
            .take(MOST_LINES)
            .find(|line| line.starts_with('[') && line.contains("]: "));
        let line = self.body[self.line_start(at)..].lines().next();
        let own = line.filter(|line| line.starts_with('[') && line.contains("]: "));
        own.or(head)
            .is_some_and(|line| line.contains("/WARN]") || line.contains("/INFO]"))
    }

    pub fn after(&self, line: usize) -> impl Iterator<Item = &str> {
        self.body.lines().skip(line)
    }

    pub fn line_start(&self, at: usize) -> usize {
        self.body[..at].rfind('\n').map_or(0, |end| end + 1)
    }

    pub fn proof(&self, at: usize) -> Proof {
        let start = self.line_start(at);
        let line = self.body[start..].lines().next().unwrap_or_default();
        Proof {
            file: self.name.to_owned(),
            line: self.body[..start]
                .bytes()
                .filter(|byte| *byte == b'\n')
                .count()
                + 1,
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
                        .any(|log| log.body.contains(file_name(report.name)))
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
            None => End::Open,
        };
        texts.extend(saved);
        let exit = status.map(|status| match meaning(&status, stopped) {
            Some(meaning) => format!("{status} ({meaning})"),
            None => status,
        });
        Self { texts, exit, end }
    }
}

pub fn files_of_run(evidence: &Evidence) -> Vec<&LogFile> {
    let run = Run::read(evidence);
    let is_part = |file: &&LogFile| {
        run.texts
            .iter()
            .any(|text| text.kind == file.kind && text.name == file.name)
    };
    evidence.files.iter().filter(is_part).collect()
}

fn first_report(mut text: String) -> String {
    let second = |sign: &str| text.match_indices(sign).nth(1).map(|(at, _)| at);
    let end = [second(REPORTS[0]), second("\nTime: ")]
        .into_iter()
        .flatten()
        .min();
    if let Some(end) = end {
        text.truncate(text[..end].rfind('\n').map_or(end, |line| line + 1));
    }
    text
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
    const KILLED: [&str; 6] = [
        "exit code: 1",
        "exit code: 0xc000013a",
        "exit status: 130",
        "exit status: 137",
        "exit status: 143",
        "exit code: 0x40010004",
    ];
    let killed = KILLED.contains(&status)
        || ["signal: 9 ", "signal: 15 ", "signal: 2 "]
            .iter()
            .any(|signal| status.starts_with(signal));
    killed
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
            "signal: 9 ",
            "killed by the system, often because memory ran out",
        ),
        (
            "signal: 11 ",
            "a native library touched memory that is not its own",
        ),
        ("signal: 6 ", "Java or a native library gave up"),
    ]
    .iter()
    .find(|(code, _)| status.starts_with(code))
    .map(|(_, meaning)| *meaning)
}
