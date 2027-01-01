use std::sync::atomic::Ordering;

use hook_core::Preset;
use slint::{ModelRc, SharedString, VecModel};

use super::ui::{Action, AppButton, Choice, Drawing, Frame, Offer, Page, Press, StepLine, Zone};
use super::{Newer, Session, View, texts};
use crate::engine::{AppInfo, Done, Health, State, Step};
use crate::failure::{Code, Failure};
use crate::platform::{LATER_NOTE, LATER_ROW};
use crate::release::{VERSION, is_newer};

const LONGEST_ROW: usize = 70;

type Label = (&'static str, Action);
const UNINSTALL: Label = (texts::UNINSTALL, Action::AskUninstall);
const TURN_ON: Label = (texts::TURN_ON, Action::TurnOn);
const TURN_OFF: Label = (texts::TURN_OFF, Action::TurnOff);
const REPAIR: Label = (texts::REPAIR, Action::Repair);
const OPEN: Label = (texts::OPEN_APP, Action::OpenApp);
const OPEN_SHORT: Label = (texts::OPEN_SHORT, Action::OpenApp);
const CLOSE: Label = (texts::CLOSE, Action::Close);
const BACK: Label = (texts::BACK, Action::Overview);

pub fn of(session: &Session) -> Page {
    match (&session.view, &session.state) {
        (View::Working(action, steps), _) => working(session, *action, steps),
        (View::Done(action, done), _) => finished(session, *action, done),
        (View::Failed(retry, failure), _) => failed(session, *retry, failure),
        (View::AsksFirst(action), _) => asks_first(session, *action),
        (View::Settings(action, _), _) => switch_on(session, *action),
        (View::AskUninstall, Some(state)) => ask_uninstall(state),
        (View::Overview, Some(state)) => overview(session, state),
        (View::Overview | View::AskUninstall, None) | (View::Loading, _) => Page {
            drawing: outline(Frame::Empty),
            headline: texts::LOADING.into(),
            ..Page::default()
        },
    }
}

pub fn version(session: &Session) -> &str {
    let installed = session.state.as_ref().and_then(|s| s.installed.as_deref());
    match (&session.view, &session.newer) {
        (View::Done(Action::Update, done), _) => {
            done.version.as_deref().or(installed).unwrap_or(VERSION)
        }
        (View::Done(Action::TurnOn | Action::TurnOff, _), _) => installed.unwrap_or(VERSION),
        (View::Done(..), _) => VERSION,
        _ => installed.unwrap_or(VERSION),
    }
}

fn overview(session: &Session, state: &State) -> Page {
    let page = match state.health {
        Health::NoApp => return no_app(session, state),
        Health::SeveralApps => {
            return Page {
                drawing: outline(Frame::Two),
                headline: texts::SEVERAL_APPS.into(),
                text: texts::several_apps_help(state.apps.len()).into(),
                zone: Zone::Apps,
                choices: list(state.apps.iter().map(app_choice)),
                main: press((texts::CONTINUE, Action::Choose)),
                ..Page::default()
            };
        }
        Health::Absent => {
            return Page {
                drawing: before(preset_of(session), AppButton::Absent),
                headline: texts::ABSENT.into(),
                text: texts::ABSENT_HELP.into(),
                zone: Zone::Cards,
                choices: list(Preset::ALL.map(starting_point)),
                parts_fall: true,
                main: press((texts::INSTALL, Action::Install)),
                ..Page::default()
            };
        }
        Health::Broken => needs_repair(texts::BROKEN, texts::BROKEN_HELP),
        Health::NotLoaded => needs_repair(texts::NOT_LOADED, texts::NOT_LOADED_HELP),
        Health::Newer => Page {
            headline: texts::updated(state.installed.as_deref().unwrap_or_default()).into(),
            text: texts::newer_help(session.downloaded).into(),
            main: press((texts::OPEN_INSTALLED, Action::OpenInstalled)),
            quiet: presses([OPEN_SHORT]),
            ..Page::default()
        },
        Health::Older | Health::Good => installed(session, state),
    };
    let page = Page {
        drawing: current(session),
        zone: Zone::Rows,
        row: texts::installed_in(
            state.installed.as_deref().unwrap_or(VERSION),
            state.apps.first().and_then(|app| app.version.as_deref()),
        )
        .into(),
        row_detail: state.apps.first().map(place).unwrap_or_default().into(),
        has_switch: state.health != Health::Newer,
        switch_on: state.auto_update,
        ..page
    };
    if state.health != Health::Broken {
        return page;
    }
    let fault = texts::fault(&state.detail);
    if fault.chars().count() > LONGEST_ROW {
        return Page {
            text: texts::BROKEN_BY_OTHERS_HELP.into(),
            zone: Zone::Note,
            note: format!("{fault}.").into(),
            ..page
        };
    }
    Page {
        row: fault.into(),
        row_detail: SharedString::default(),
        ..page
    }
}

fn needs_repair(headline: &str, text: &str) -> Page {
    Page {
        headline: headline.into(),
        text: text.into(),
        main: press(REPAIR),
        quiet: presses([UNINSTALL]),
        ..Page::default()
    }
}

fn no_app(session: &Session, state: &State) -> Page {
    let choose = (texts::CHOOSE_APP, Action::ChooseApp);
    let lost = state.installed.is_some();
    let (headline, text, main, first, second) = if session.options.app.is_some() {
        (
            texts::NOT_THE_APP,
            state.detail.as_str(),
            (texts::CHOOSE_AGAIN, Action::ChooseApp),
            (texts::BACK, Action::CheckAgain),
            None,
        )
    } else if lost {
        (
            texts::NO_APP,
            texts::LOST_APP_HELP,
            (texts::CHECK_AGAIN, Action::CheckAgain),
            choose,
            Some(UNINSTALL),
        )
    } else {
        (
            texts::NO_APP,
            texts::NO_APP_HELP,
            (texts::CHECK_AGAIN, Action::CheckAgain),
            choose,
            Some((texts::GET_APP, Action::GetApp)),
        )
    };
    Page {
        drawing: outline(Frame::None),
        headline: headline.into(),
        text: one_line(text).into(),
        main: press(main),
        quiet: presses(Some(first).into_iter().chain(second)),
        ..Page::default()
    }
}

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
    let switch = if state.turned_off { TURN_ON } else { TURN_OFF };
    if let Some((target, action)) = update {
        return Page {
            headline: texts::update_ready(target).into(),
            text: texts::update_help(state.turned_off).into(),
            main: Press {
                label: texts::update_to(target).into(),
                action,
            },
            quiet: presses([OPEN_SHORT, switch, UNINSTALL]),
            ..Page::default()
        };
    }
    if state.turned_off {
        return Page {
            headline: texts::OFF.into(),
            text: texts::OFF_HELP.into(),
            main: press(TURN_ON),
            quiet: presses([OPEN_SHORT, UNINSTALL]),
            ..Page::default()
        };
    }
    let text = match newer {
        Newer::Unknown | Newer::Checking => texts::GOOD_CHECKING.to_owned(),
        Newer::Known(_) => with_download(texts::GOOD_LATEST, session.downloaded),
        Newer::Unreachable => with_download(texts::GOOD_UNREACHABLE, session.downloaded),
    };
    Page {
        headline: texts::GOOD.into(),
        text: text.into(),
        main: press(OPEN),
        quiet: presses([REPAIR, TURN_OFF, UNINSTALL]),
        ..Page::default()
    }
}

fn with_download(text: &str, downloaded: bool) -> String {
    if downloaded {
        format!("{text} {}", texts::DOWNLOADED)
    } else {
        text.to_owned()
    }
}

fn ask_uninstall(state: &State) -> Page {
    let removed = runs(state).then(|| drawn_as(state.preset));
    Page {
        drawing: leaving(state),
        headline: texts::ASK_UNINSTALL.into(),
        text: if state.health == Health::NoApp {
            texts::ASK_UNINSTALL_NO_APP_HELP
        } else {
            texts::ask_uninstall_help(removed)
        }
        .into(),
        main: press((texts::UNINSTALL, Action::Uninstall)),
        quiet: presses([(texts::KEEP, Action::Overview)]),
        escape: Action::Overview,
        ..Page::default()
    }
}

fn working(session: &Session, action: Action, steps: &[Step]) -> Page {
    let stopping = session.cancelled.load(Ordering::Relaxed);
    let last = steps.last().copied();
    let can_stop = !stopping
        && matches!(
            last,
            Some(Step::Checking | Step::WaitingForApp | Step::Downloading)
        );
    let picture = match &session.state {
        Some(state) if action == Action::Uninstall => leaving(state),
        Some(state) if state.health == Health::Absent => after(preset_of(session), AppButton::On),
        _ => current(session),
    };
    let page = if last == Some(Step::WaitingForApp) && !stopping {
        Page {
            drawing: Drawing {
                close_lit: true,
                ..picture
            },
            headline: texts::WAITING.into(),
            text: texts::WAITING_HELP.into(),
            ..Page::default()
        }
    } else {
        let last_line = match (session.closing, stopping) {
            (true, _) => Some(texts::CLOSING),
            (_, true) => Some(texts::STOPPING),
            _ => last.and_then(texts::step),
        };
        let finished = steps[..steps.len().saturating_sub(1)]
            .iter()
            .filter_map(|step| Some((texts::step(*step)?, true)));
        Page {
            drawing: picture,
            headline: texts::working(action).into(),
            zone: Zone::Steps,
            steps: list(finished.chain(last_line.map(|label| (label, false))).map(
                |(label, done)| StepLine {
                    label: label.into(),
                    done,
                },
            )),
            ..Page::default()
        }
    };
    Page {
        quiet: presses(can_stop.then_some((texts::CANCEL, Action::Cancel))),
        escape: if can_stop {
            Action::Cancel
        } else {
            Action::None
        },
        ..page
    }
}

fn finished(session: &Session, action: Action, done: &Done) -> Page {
    let state = session.state.as_ref();
    let health = state.map(|state| state.health);
    let off = state.is_some_and(|state| state.turned_off);
    let preset = preset_of(session);
    let running = after(preset, AppButton::On);
    let idle = before(preset, AppButton::Off);
    let (drawing, headline, text, quiet, main) = match action {
        Action::Uninstall if health == Some(Health::NoApp) => (
            outline(Frame::None),
            texts::UNINSTALLED.to_owned(),
            "",
            (texts::GET_APP, Action::GetApp),
            CLOSE,
        ),
        Action::Uninstall => (
            before(Preset::NoAds, AppButton::Absent),
            texts::UNINSTALLED.to_owned(),
            texts::UNINSTALLED_HELP,
            OPEN,
            CLOSE,
        ),
        Action::TurnOff => (
            idle,
            texts::TURNED_OFF.to_owned(),
            texts::TURNED_OFF_HELP,
            BACK,
            OPEN,
        ),
        Action::TurnOn => (
            running,
            texts::TURNED_ON.to_owned(),
            texts::TURNED_ON_HELP,
            BACK,
            OPEN,
        ),
        Action::Update if done.unchanged => (
            current(session),
            texts::GOOD.to_owned(),
            texts::GOOD_LATEST,
            BACK,
            OPEN,
        ),
        Action::Repair if done.unchanged => (
            current(session),
            texts::NOTHING_TO_REPAIR.to_owned(),
            texts::NOTHING_TO_REPAIR_HELP,
            BACK,
            OPEN,
        ),
        Action::Repair => (
            running,
            texts::REPAIRED.to_owned(),
            texts::REPAIRED_HELP,
            BACK,
            OPEN,
        ),
        Action::Install if health == Some(Health::Absent) && !off => (
            Drawing {
                button_ringed: true,
                ..running
            },
            texts::first_install(preset).to_owned(),
            texts::FIRST_INSTALL_HELP,
            CLOSE,
            OPEN,
        ),
        _ => {
            let (drawing, text) = if off {
                (idle, texts::UPDATED_BUT_OFF_HELP)
            } else {
                (running, texts::UPDATED_HELP)
            };
            (drawing, texts::updated(version(session)), text, CLOSE, OPEN)
        }
    };
    if matches!(action, Action::Install)
        && let (Some(state), [LATER_NOTE]) = (
            state,
            &done.notes.iter().map(String::as_str).collect::<Vec<_>>()[..],
        )
    {
        return Page {
            drawing,
            parts_fall: true,
            headline: headline.into(),
            text: text.into(),
            zone: Zone::Rows,
            row: LATER_ROW.0.into(),
            row_detail: LATER_ROW.1.into(),
            has_switch: true,
            switch_on: state.auto_update,
            main: press(main),
            quiet: presses([quiet]),
            ..Page::default()
        };
    }
    let note = one_line(&done.notes.join(" "));
    Page {
        drawing,
        parts_fall: !matches!(action, Action::Uninstall | Action::TurnOff),
        headline: headline.into(),
        text: text.into(),
        zone: if note.is_empty() {
            Zone::Empty
        } else {
            Zone::Note
        },
        note: note.into(),
        main: press(main),
        quiet: presses([quiet]),
        ..Page::default()
    }
}

fn failed(session: &Session, retry: Action, failure: &Failure) -> Page {
    let drawing = current(session);
    if is_smart_app_control(failure.code) {
        return Page {
            drawing,
            headline: texts::BLOCKED.into(),
            text: one_line(&failure.message).into(),
            main: press(CLOSE),
            ..Page::default()
        };
    }
    Page {
        drawing,
        headline: texts::FAILED.into(),
        zone: Zone::Note,
        note: one_line(&failure.message).into(),
        main: press((texts::TRY_AGAIN, retry)),
        quiet: presses([BACK]),
        escape: Action::Overview,
        ..Page::default()
    }
}

fn asks_first(session: &Session, action: Action) -> Page {
    Page {
        drawing: current(session),
        headline: texts::ASKS.into(),
        text: texts::ASKS_FIRST_HELP.into(),
        zone: Zone::Note,
        note: texts::ASKS_FIRST_NOTE.into(),
        main: press((texts::CONTINUE, action)),
        quiet: presses([BACK]),
        escape: Action::Overview,
        ..Page::default()
    }
}

fn switch_on(session: &Session, action: Action) -> Page {
    Page {
        drawing: current(session),
        headline: texts::ASKS.into(),
        text: texts::SWITCH_ON_HELP.into(),
        zone: Zone::Note,
        note: texts::SWITCH_ON_NOTE.into(),
        main: press((texts::OPEN_SETTINGS, Action::OpenSettings)),
        quiet: presses([(texts::TRY_AGAIN, action), BACK]),
        escape: Action::Overview,
        ..Page::default()
    }
}

#[cfg(windows)]
fn is_smart_app_control(code: Code) -> bool {
    code == Code::SmartAppControl
}

#[cfg(not(windows))]
fn is_smart_app_control(_code: Code) -> bool {
    false
}

fn runs(state: &State) -> bool {
    !state.turned_off && matches!(state.health, Health::Good | Health::Older | Health::Newer)
}

fn preset_of(session: &Session) -> Preset {
    match &session.state {
        Some(state) if state.health != Health::Absent => state.preset,
        _ => session.options.preset.unwrap_or_default(),
    }
}

fn current(session: &Session) -> Drawing {
    let Some(state) = &session.state else {
        return outline(Frame::Empty);
    };
    let preset = preset_of(session);
    match state.health {
        Health::NoApp => outline(Frame::None),
        Health::SeveralApps => outline(Frame::Two),
        Health::Absent => before(preset, AppButton::Absent),
        Health::Broken => before(preset, AppButton::Missing),
        _ if runs(state) => after(preset, AppButton::On),
        _ => before(preset, AppButton::Off),
    }
}

fn leaving(state: &State) -> Drawing {
    match state.health {
        Health::NoApp => outline(Frame::None),
        Health::Broken => before(state.preset, AppButton::Missing),
        _ if runs(state) => app(
            drawn_as(state.preset),
            Offer::Back,
            AppButton::On,
            texts::DRAWING_LEAVING,
        ),
        _ => before(state.preset, AppButton::Off),
    }
}

fn drawn_as(preset: Preset) -> Preset {
    if cfg!(target_os = "linux") && preset == Preset::KeepAds {
        Preset::NoAds
    } else {
        preset
    }
}

fn before(preset: Preset, button: AppButton) -> Drawing {
    let preset = drawn_as(preset);
    app(preset, Offer::There, button, texts::DRAWING_BEFORE)
}

fn after(preset: Preset, button: AppButton) -> Drawing {
    let preset = drawn_as(preset);
    app(preset, Offer::Gone, button, texts::drawing_after(preset))
}

fn app(preset: Preset, taken_out: Offer, button: AppButton, words: &str) -> Drawing {
    let (ad, others) = match preset {
        Preset::NoAds => (taken_out, taken_out),
        Preset::KeepAds => (Offer::There, taken_out),
        Preset::Nothing => (Offer::There, Offer::There),
    };
    Drawing {
        frame: Frame::App,
        ad,
        upgrade: others,
        hosting: others,
        friends: match (ad, others) {
            (Offer::Gone, _) => 6,
            (_, Offer::Gone) => 3,
            _ => 2,
        },
        button,
        words: words.into(),
        ..Drawing::default()
    }
}

fn outline(frame: Frame) -> Drawing {
    Drawing {
        frame,
        words: texts::drawing_outline(frame).into(),
        ..Drawing::default()
    }
}

fn app_choice(app: &AppInfo) -> Choice {
    Choice {
        title: texts::app_name(app.version.as_deref()).into(),
        detail: place(app).into(),
        ..Choice::default()
    }
}

fn place(app: &AppInfo) -> String {
    app.path.display().to_string()
}

fn starting_point(preset: Preset) -> Choice {
    let (title, detail) = texts::starting_point(preset);
    Choice {
        title: title.into(),
        detail: detail.into(),
        drawing: after(preset, AppButton::On),
    }
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn press((label, action): Label) -> Press {
    Press {
        label: SharedString::from(label),
        action,
    }
}

fn presses(labels: impl IntoIterator<Item = Label>) -> ModelRc<Press> {
    list(labels.into_iter().map(press))
}

fn list<T: Clone + 'static>(items: impl IntoIterator<Item = T>) -> ModelRc<T> {
    ModelRc::new(VecModel::from_iter(items))
}
