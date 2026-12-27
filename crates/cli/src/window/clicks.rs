use std::cell::Cell;
use std::collections::HashSet;
use std::mem;
use std::panic::{AssertUnwindSafe, catch_unwind, resume_unwind};
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::Duration;

use hook_core::Preset;
use i_slint_backend_testing::{AccessibleRole, ElementHandle, ElementRoot};
use slint::platform::PointerEventButton;
use slint::{ComponentHandle, Model, SharedString};

use super::fake::Fake;
use super::ui::{Action, MainWindow, Page, Zone};
use super::{Newer, SETTLE_TIME, Session, View, Window, page, texts};
use crate::Options;
use crate::engine::{Engine, Reporter, State, Step};
use crate::failure::Code;
use crate::unfinished::Task;

const THREADS: usize = 8;
const SCENES: [&str; 28] = [
    "loading",
    "no-app",
    "lost-app",
    "several",
    "many",
    "absent",
    "waiting",
    "working-install",
    "working-update",
    "sac",
    "failed",
    "failed-long",
    "note",
    "permission",
    "left-out",
    "good",
    "good-ads",
    "good-off",
    "offline",
    "older",
    "update",
    "update-off",
    "update-withdrawn",
    "broken-missing",
    "broken-idle",
    "off",
    "newer",
    "broken-foreign",
];

struct Steps(Vec<Step>);

impl Reporter for Steps {
    fn step(&mut self, step: Step) {
        self.0.push(step);
    }
}

fn options(app: Option<PathBuf>) -> Options {
    Options {
        app,
        home: PathBuf::new(),
        dry_run: false,
        verbose: false,
        allow_unknown_app: false,
        wait_for_app: false,
        preset: None,
    }
}

fn session(state: Option<State>, newer: Newer, view: View) -> Session {
    Session {
        options: options(None),
        downloaded: false,
        state,
        newer,
        view,
        ask_uninstall: false,
        unfinished: None,
        settings_follow: false,
        goes_on: false,
        tries: 0,
        choosing: false,
        working: false,
        closing: false,
        cancelled: Arc::default(),
        listener: None,
    }
}

fn sessions(scene: &str) -> Vec<Session> {
    let fake = || Fake::new(scene).expect("the scene is known");
    if scene == "loading" {
        return vec![session(None, Newer::Unknown, View::Loading)];
    }
    let state = fake().state(&options(None));
    let installed = state.installed.is_some();
    let at = |view| {
        let newer = match fake().newer_version(&options(None)) {
            _ if !installed => Newer::Unknown,
            Ok(version) => Newer::Known(version),
            Err(_) => Newer::Unreachable,
        };
        session(Some(state.clone()), newer, view)
    };
    let mut found = vec![at(View::Overview)];
    if installed {
        found.push(session(
            Some(state.clone()),
            Newer::Checking,
            View::Overview,
        ));
    }
    let mut offered: Vec<Action> = found
        .iter()
        .flat_map(|session| presses(&page::of(session)))
        .map(|(_, action)| action)
        .collect();
    if offered.contains(&Action::ChooseApp) {
        found.push(Session {
            options: options(Some(PathBuf::from("chosen"))),
            ..at(View::Overview)
        });
    }
    if offered.contains(&Action::AskUninstall) {
        found.push(at(View::AskUninstall));
        offered.push(Action::Uninstall);
    }
    for (index, action) in offered.iter().copied().enumerate() {
        if offered[..index].contains(&action) {
            continue;
        }
        let (fake, options, mut steps) = (fake(), options(None), Steps(Vec::new()));
        let result = match action {
            Action::Install => fake.install(&options, &mut steps),
            Action::Update => fake.update(&options, &mut steps),
            Action::Repair => fake.repair(&options, &mut steps),
            Action::Uninstall => fake.uninstall(&options, &mut steps),
            Action::TurnOn => fake.turn(&options, true),
            Action::TurnOff => fake.turn(&options, false),
            _ => continue,
        };
        for end in steps.0.len().min(1)..=steps.0.len() {
            let working = || at(View::Working(action, steps.0[..end].to_vec()));
            found.push(working());
            found.push(Session {
                cancelled: Arc::new(AtomicBool::new(true)),
                ..working()
            });
        }
        let view = match result {
            Ok(done) => View::Done(action, done),
            Err(failure) if failure.code == Code::NeedsPermission => {
                found.push(at(View::AsksFirst(action)));
                View::Settings(action, Arc::default())
            }
            Err(failure) => View::Failed(action, failure),
        };
        found.push(at(view));
    }
    found
}

fn presses(page: &Page) -> Vec<(SharedString, Action)> {
    page.quiet
        .iter()
        .chain([page.main.clone()])
        .filter(|press| !press.label.is_empty())
        .map(|press| (press.label, press.action))
        .collect()
}

fn targets(ui: &MainWindow) -> Vec<ElementHandle> {
    ui.root_element()
        .query_descendants()
        .match_predicate(|element| {
            matches!(
                element.accessible_role(),
                Some(AccessibleRole::Button | AccessibleRole::Switch)
            ) && element
                .accessible_label()
                .is_some_and(|label| !label.is_empty())
        })
        .find_all()
}

#[test]
fn every_target_reacts_to_the_first_click() {
    let silent: Vec<String> = thread::scope(|scope| {
        let threads: Vec<_> = (0..THREADS)
            .map(|turn| scope.spawn(move || silent_targets(turn)))
            .collect();
        let found = threads.into_iter().map(|thread| thread.join().unwrap());
        found.flatten().collect()
    });
    assert!(silent.is_empty(), "no reaction to:\n{}", silent.join("\n"));
}

fn silent_targets(turn: usize) -> Vec<String> {
    i_slint_backend_testing::init_no_event_loop();
    let (mut seen, mut clicks, mut silent) = (HashSet::new(), 0, Vec::new());
    for scene in SCENES {
        for session in sessions(scene) {
            let page = page::of(&session);
            let mut expected = presses(&page);
            expected.push((texts::COPY_REPORT.into(), Action::CopyReport));
            expected.push((texts::CREDIT_LABEL.into(), Action::OpenProject));
            if page.zone == Zone::Rows && page.has_switch {
                expected.push((texts::AUTO_UPDATE.into(), Action::None));
            }
            let looks = (&page.headline, &page.text, &page.note, page.zone, &expected);
            if !seen.insert(format!("{looks:?}")) {
                continue;
            }
            let session = Arc::new(Mutex::new(session));
            for index in 0..expected.len() {
                clicks += 1;
                if clicks % THREADS != turn {
                    continue;
                }
                let ui = MainWindow::new().expect("the window opens");
                ui.set_credit_label(texts::CREDIT_LABEL.into());
                ui.set_report_label(texts::COPY_REPORT.into());
                ui.set_switch_label(texts::AUTO_UPDATE.into());
                let window = Window {
                    ui: ui.as_weak(),
                    engine: Arc::new(Fake::new(scene).expect("the scene is known")),
                    session: session.clone(),
                };
                let clicked = Rc::new(Cell::new(None));
                ui.on_act({
                    let clicked = clicked.clone();
                    move |action| clicked.set(Some(action))
                });
                ui.on_switch_auto_update({
                    let clicked = clicked.clone();
                    move || clicked.set(Some(Action::None))
                });
                ui.show().expect("the window shows");
                let view = mem::replace(&mut window.session().view, View::Loading);
                window.show(view);
                if let Some(product) = page.headline.strip_suffix(" is installed")
                    && product != texts::PRODUCT
                {
                    assert_eq!(ui.get_product(), product);
                }

                let targets = targets(&ui);
                assert_eq!(targets.len(), expected.len(), "{scene}: {}", page.headline);
                let label = targets[index].accessible_label().unwrap_or_default();
                targets[index].mock_single_click(PointerEventButton::Left);
                let wanted = expected.iter().find(|(known, _)| *known == label);
                if clicked.get().is_none() || clicked.get() != wanted.map(|(_, action)| *action) {
                    silent.push(format!("{scene}: {}: {label}", page.headline));
                }
            }
        }
    }
    silent
}

fn wait_for(window: &Window, wanted: &'static str) {
    for _ in 0..500 {
        let (tell, told) = mpsc::channel();
        window.in_window(move |window| {
            let page = window.ui.upgrade().unwrap().get_page();
            let _ = tell.send((page.headline, page.main.label));
        });
        let (headline, main) = told.recv().unwrap();
        if headline == wanted || main == wanted {
            return;
        }
        thread::sleep(Duration::from_millis(10));
    }
    panic!("no page with {wanted}");
}

#[test]
fn a_refused_change_goes_on_once_macos_allows_it() {
    i_slint_backend_testing::init_integration_test_with_system_time();
    let open = |engine: &Arc<Fake>, unfinished: Option<Task>| {
        let ui = MainWindow::new().expect("the window opens");
        let mut session = session(None, Newer::Unknown, View::Loading);
        session.unfinished = unfinished;
        let window = Window {
            ui: ui.as_weak(),
            engine: engine.clone(),
            session: Arc::new(Mutex::new(session)),
        };
        window.load();
        (ui, window)
    };
    let engine = Arc::new(Fake::new("permission").expect("the scene is known"));
    let (_first, window) = open(&engine, None);
    let refused = Arc::new(Fake::new("permission").expect("the scene is known"));
    let (_second, closed) = open(&refused, None);
    let reopened = Arc::new(Fake::new("permission").expect("the scene is known"));
    reopened.allow();
    let (_third, resumed) = open(&reopened, Some(Task::Install));
    let steps = thread::spawn(move || {
        let done = catch_unwind(AssertUnwindSafe(|| {
            for window in [&window, &closed] {
                wait_for(window, texts::ABSENT);
                window.in_window(|window| window.act(Action::Install));
                wait_for(window, texts::CONTINUE);
                window.in_window(|window| window.act(Action::Install));
                wait_for(window, texts::OPEN_SETTINGS);
            }
            closed.in_window(Window::leave);
            wait_for(&closed, texts::OPEN_SETTINGS);
            assert!(engine.has_unfinished() && refused.has_unfinished());
            thread::sleep(SETTLE_TIME * 3);
            engine.allow();
            wait_for(&window, texts::first_install(Preset::NoAds));
            assert!(!engine.has_unfinished());
            closed.in_window(|window| window.act(Action::Overview));
            wait_for(&closed, texts::ABSENT);
            assert!(!refused.has_unfinished());
            wait_for(&resumed, texts::first_install(Preset::NoAds));
        }));
        slint::quit_event_loop().unwrap();
        done
    });
    slint::run_event_loop_until_quit().unwrap();
    if let Err(panic) = steps.join().unwrap() {
        resume_unwind(panic);
    }
}
