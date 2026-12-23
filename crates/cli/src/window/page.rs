use std::sync::atomic::Ordering;

use hook_core::Preset;
use slint::{ModelRc, SharedString, VecModel};

use super::ui::{Action, Choice, Fact, Page, Press, Symbol};
use super::{Newer, Session, View, texts};
use crate::engine::{AppInfo, Done, Health, State, Step};
use crate::failure::Failure;
use crate::release::{VERSION, is_newer};

pub fn of(session: &Session) -> Page {
    match (&session.view, &session.state) {
        (View::Working(action, step), _) => working(session, *action, *step),
        (View::Done(action, done), _) => finished(*action, done),
        (View::Failed(retry, failure), _) => failed(*retry, failure),
        (View::AskUninstall, _) => ask_uninstall(),
        (View::Overview, Some(state)) => overview(session, state),
        (View::Overview, None) | (View::Loading, _) => Page {
            symbol: Symbol::Search,
            headline: texts::LOADING.into(),
            working: true,
            ..Page::default()
        },
    }
}

fn overview(session: &Session, state: &State) -> Page {
    let page = match state.health {
        Health::NoApp => {
            let (headline, text) = if session.options.app.is_some() {
                (texts::NOT_THE_APP, unwrapped(&state.detail))
            } else if state.installed.is_some() {
                (texts::NO_APP, texts::NO_APP_BUT_INSTALLED.to_owned())
            } else {
                (texts::NO_APP, texts::NO_APP_HELP.to_owned())
            };
            let uninstall = state.installed.as_ref().map(|_| UNINSTALL);
            return Page {
                symbol: Symbol::Missing,
                headline: headline.into(),
                text: text.into(),
                main: press(texts::CHECK_AGAIN, Action::CheckAgain),
                quiet: list(Some(CHOOSE_APP).into_iter().chain(uninstall).map(quiet)),
                ..Page::default()
            };
        }
        Health::SeveralApps => {
            return Page {
                symbol: Symbol::Choose,
                headline: texts::SEVERAL_APPS.into(),
                text: texts::SEVERAL_APPS_HELP.into(),
                choices: list(state.apps.iter().map(choice)),
                main: press(texts::CONTINUE, Action::Choose),
                ..Page::default()
            };
        }
        Health::Absent => {
            return Page {
                symbol: Symbol::Install,
                headline: texts::ABSENT.into(),
                text: texts::ABSENT_HELP.into(),
                choices: list(Preset::ALL.map(starting_point)),
                notes: texts::app_open_note(state.app_running).into(),
                main: press(texts::INSTALL, Action::Install),
                ..Page::default()
            };
        }
        Health::Broken => Page {
            symbol: Symbol::Broken,
            headline: texts::BROKEN.into(),
            text: texts::repair_help(&unwrapped(&state.detail)).into(),
            main: press(texts::REPAIR, Action::Repair),
            quiet: list([COPY_REPORT, UNINSTALL].map(quiet)),
            report_below: true,
            ..Page::default()
        },
        Health::Newer => {
            let version = state.installed.as_deref().unwrap_or_default();
            return Page {
                symbol: Symbol::Good,
                headline: texts::newer_installed(version).into(),
                text: texts::newer_help(session.downloaded).into(),
                facts: facts(state),
                main: press(texts::OPEN_INSTALLED, Action::OpenInstalled),
                quiet: list([OPEN].map(quiet)),
                ..Page::default()
            };
        }
        Health::Older | Health::Good => installed(session, state),
    };
    Page {
        facts: facts(state),
        has_switch: true,
        switch_on: state.auto_update,
        ..page
    }
}

type Label = (&'static str, Action);
const CHOOSE_APP: Label = (texts::CHOOSE_APP, Action::ChooseApp);
const UNINSTALL: Label = (texts::UNINSTALL, Action::AskUninstall);
const COPY_REPORT: Label = (texts::COPY_REPORT, Action::CopyReport);
const TURN_ON: Label = (texts::TURN_ON, Action::TurnOn);
const TURN_OFF: Label = (texts::TURN_OFF, Action::TurnOff);
const REPAIR: Label = (texts::REPAIR, Action::Repair);
const OPEN: Label = (texts::OPEN_SHORT, Action::OpenApp);

fn installed(session: &Session, state: &State) -> Page {
    let newer = &session.newer;
    let version = state.installed.as_deref().unwrap_or(VERSION);
    let online = match newer {
        Newer::Known(Some(online)) if is_newer(online, version) => Some(online.as_str()),
        _ => None,
    };
    let own = (state.health == Health::Older).then_some(VERSION);
    let update = match (online, own) {
        (Some(online), Some(own)) if !is_newer(online, own) => Some((own, Action::Install)),
        (Some(online), _) => Some((online, Action::Update)),
        (None, Some(own)) => Some((own, Action::Install)),
        (None, None) => None,
    };
    if let Some((target, action)) = update {
        let switch = if state.turned_off { TURN_ON } else { TURN_OFF };
        return Page {
            symbol: Symbol::Update,
            headline: texts::update_ready(target).into(),
            text: texts::update_help(version, state.turned_off).into(),
            notes: texts::app_open_note(state.app_running).into(),
            main: press(&texts::update_to(target), action),
            quiet: list([OPEN, switch, UNINSTALL].map(quiet)),
            ..Page::default()
        };
    }
    if state.turned_off {
        return Page {
            symbol: Symbol::Off,
            headline: texts::OFF.into(),
            text: texts::OFF_HELP.into(),
            main: press(texts::TURN_ON_MAIN, Action::TurnOn),
            quiet: list([OPEN, UNINSTALL].map(quiet)),
            ..Page::default()
        };
    }
    let text = match newer {
        Newer::Unknown | Newer::Checking => texts::GOOD_CHECKING,
        Newer::Known(_) => texts::GOOD_LATEST,
        Newer::Unreachable => texts::GOOD_UNREACHABLE,
    };
    Page {
        symbol: Symbol::Good,
        headline: texts::GOOD.into(),
        text: text.into(),
        notes: if session.downloaded {
            texts::DOWNLOADED.into()
        } else {
            SharedString::default()
        },
        main: press(texts::OPEN_APP, Action::OpenApp),
        quiet: list([REPAIR, TURN_OFF, UNINSTALL].map(quiet)),
        ..Page::default()
    }
}

fn ask_uninstall() -> Page {
    Page {
        symbol: Symbol::Question,
        headline: texts::ASK_UNINSTALL.into(),
        text: texts::ASK_UNINSTALL_HELP.into(),
        main: press(texts::UNINSTALL, Action::Uninstall),
        quiet: list([press(texts::KEEP, Action::Overview)]),
        escape: Action::Overview,
        ..Page::default()
    }
}

fn working(session: &Session, action: Action, step: Step) -> Page {
    let stopping = session.cancelled.load(Ordering::Relaxed);
    let can_stop = !stopping && !matches!(step, Step::Placing | Step::Removing);
    let waiting = step == Step::WaitingForApp && !stopping;
    Page {
        symbol: if waiting {
            Symbol::Waiting
        } else {
            Symbol::Working
        },
        headline: if waiting {
            texts::WAITING.into()
        } else {
            texts::working(action).into()
        },
        text: match (session.closing, stopping) {
            (true, _) => texts::CLOSING.into(),
            (_, true) => texts::STOPPING.into(),
            _ => texts::step(step).into(),
        },
        working: true,
        quiet: list(can_stop.then(|| press(texts::CANCEL, Action::Cancel))),
        escape: if can_stop {
            Action::Cancel
        } else {
            Action::None
        },
        ..Page::default()
    }
}

fn finished(action: Action, done: &Done) -> Page {
    let (main, other) = if action == Action::Uninstall {
        ((texts::CLOSE, Action::Close), OPEN)
    } else {
        (
            (texts::OPEN_APP, Action::OpenApp),
            (texts::BACK, Action::Overview),
        )
    };
    Page {
        symbol: Symbol::Good,
        headline: done.headline.trim_end_matches('.').into(),
        notes: paragraphs(&done.notes).into(),
        main: quiet(main),
        quiet: list([quiet(other)]),
        ..Page::default()
    }
}

fn failed(retry: Action, failure: &Failure) -> Page {
    Page {
        symbol: Symbol::Failed,
        headline: texts::FAILED.into(),
        notes: unwrapped(&failure.message).into(),
        main: press(texts::TRY_AGAIN, retry),
        quiet: list([COPY_REPORT, (texts::BACK, Action::Overview)].map(quiet)),
        report_below: true,
        escape: Action::Overview,
        ..Page::default()
    }
}

fn facts(state: &State) -> ModelRc<Fact> {
    let mut facts = Vec::new();
    if let [app] = state.apps.as_slice() {
        facts.push((texts::APP, app_version(app)));
        facts.push((texts::PLACE, app.path.display().to_string()));
    }
    if let Some(version) = &state.installed {
        facts.push((texts::PRODUCT, version.clone()));
    }
    list(facts.into_iter().map(|(label, value)| Fact {
        label: label.into(),
        value: value.into(),
    }))
}

fn choice(app: &AppInfo) -> Choice {
    Choice {
        title: format!("{}, {}", texts::APP, app_version(app)).into(),
        detail: app.path.display().to_string().into(),
    }
}

fn starting_point(preset: Preset) -> Choice {
    let (title, detail) = texts::starting_point(preset);
    Choice {
        title: title.into(),
        detail: detail.into(),
    }
}

fn app_version(app: &AppInfo) -> String {
    app.version
        .clone()
        .unwrap_or_else(|| texts::UNKNOWN_VERSION.to_owned())
}

fn press(label: &str, action: Action) -> Press {
    Press {
        label: SharedString::from(label),
        action,
    }
}

fn quiet((label, action): Label) -> Press {
    press(label, action)
}

fn list<T: Clone + 'static>(items: impl IntoIterator<Item = T>) -> ModelRc<T> {
    ModelRc::new(VecModel::from_iter(items))
}

fn paragraphs(notes: &[String]) -> String {
    let notes: Vec<String> = notes.iter().map(|note| unwrapped(note)).collect();
    notes.join("\n\n")
}

fn unwrapped(text: &str) -> String {
    text.lines().fold(String::new(), |mut joined, line| {
        if !joined.is_empty() {
            joined.push(if line.starts_with(' ') { '\n' } else { ' ' });
        }
        joined + line.trim()
    })
}
