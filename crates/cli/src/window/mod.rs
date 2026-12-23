mod fake;
mod page;
mod system;
mod texts;

mod ui {
    #![allow(clippy::all)]
    slint::include_modules!();
}

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;

use hook_core::Preset;
use slint::{CloseRequestResponse, ComponentHandle, Weak};

use crate::Options;
use crate::engine::{Done, Engine, Health, Reporter, State, Step};
use crate::failure::{Code, Failure};

pub use fake::Fake;
use ui::{Action, MainWindow};

const APP_ID: &str = "modranth";
const APP_PAGE: &str = "https://modrinth.com/app";

type SharedEngine = Arc<dyn Engine + Send + Sync>;

pub fn run(engine: SharedEngine, options: Options) -> Result<(), Failure> {
    system::leave_own_console();
    let ui = MainWindow::new().map_err(cannot_open)?;
    system::apply_look(&ui);
    system::fit_screen(&ui);
    system::use_sharp_icon(&ui);
    ui.set_product(texts::product().into());
    ui.set_report_label(texts::COPY_REPORT.into());
    ui.set_copied_label(texts::COPIED.into());
    slint::set_xdg_app_id(APP_ID).map_err(cannot_open)?;
    ui.set_switch_label(texts::AUTO_UPDATE.into());

    let window = Window {
        ui: ui.as_weak(),
        engine,
        session: Arc::new(Mutex::new(Session {
            options,
            state: None,
            newer: Newer::Unknown,
            view: View::Loading,
            working: false,
            closing: false,
            cancelled: Arc::default(),
        })),
    };
    ui.on_act({
        let window = window.clone();
        move |action| window.act(action)
    });
    ui.on_switch_auto_update({
        let window = window.clone();
        move || window.switch_auto_update()
    });
    ui.window().on_close_requested({
        let window = window.clone();
        move || window.close_requested()
    });
    window.load();
    ui.run().map_err(cannot_open)
}

fn cannot_open(error: slint::PlatformError) -> Failure {
    Failure::new(Code::Io, texts::cannot_open(&error))
}

enum View {
    Loading,
    Overview,
    AskUninstall,
    Working(Action, Vec<Step>),
    Done(Action, Done),
    Failed(Action, Failure),
}

enum Newer {
    Unknown,
    Checking,
    Known(Option<String>),
    Unreachable,
}

struct Session {
    options: Options,
    state: Option<State>,
    newer: Newer,
    view: View,
    working: bool,
    closing: bool,
    cancelled: Arc<AtomicBool>,
}

impl Session {
    fn asks_for_preset(&self) -> bool {
        matches!(self.view, View::Overview)
            && self
                .state
                .as_ref()
                .is_some_and(|state| state.health == Health::Absent)
    }

    fn preselected(&self) -> i32 {
        if self.asks_for_preset() {
            self.options.preset.unwrap_or_default() as i32
        } else {
            0
        }
    }
}

#[derive(Clone)]
struct Window {
    ui: Weak<MainWindow>,
    engine: SharedEngine,
    session: Arc<Mutex<Session>>,
}

impl Window {
    fn session(&self) -> MutexGuard<'_, Session> {
        self.session.lock().expect("the session lock is poisoned")
    }

    fn act(&self, action: Action) {
        let always = matches!(action, Action::Cancel | Action::CopyReport);
        if self.session().working && !always {
            return;
        }
        match action {
            Action::None => {}
            Action::CheckAgain => self.load(),
            Action::Overview if matches!(self.session().view, View::AskUninstall) => {
                self.show(View::Overview);
            }
            Action::Overview => self.load(),
            Action::PickApp => self.pick_app(),
            Action::GetApp => {
                if let Some(ui) = self.ui.upgrade() {
                    ui.invoke_open_page(APP_PAGE.into());
                }
            }
            Action::Choose => self.choose(),
            Action::AskUninstall => self.show(View::AskUninstall),
            Action::Cancel => {
                self.session().cancelled.store(true, Ordering::Relaxed);
                self.draw();
            }
            Action::CopyReport => self.copy_report(),
            Action::OpenApp => self.open_app(),
            Action::Close => self.hide(),
            Action::Install => {
                self.take_preset();
                self.work(action);
            }
            Action::Update
            | Action::Repair
            | Action::Uninstall
            | Action::TurnOn
            | Action::TurnOff => self.work(action),
        }
    }

    fn load(&self) {
        self.session().newer = Newer::Unknown;
        self.show(View::Loading);
        let options = self.session().options.clone();
        self.in_background(
            move |engine| engine.state(&options),
            |window, state| {
                let installed = state.installed.is_some();
                window.session().state = Some(state);
                if installed {
                    window.look_for_newer();
                }
                window.show(View::Overview);
            },
        );
    }

    fn look_for_newer(&self) {
        self.session().newer = Newer::Checking;
        let options = self.session().options.clone();
        self.in_background(
            move |engine| engine.newer_version(&options),
            |window, answer| {
                window.session().newer = match answer {
                    Ok(version) => Newer::Known(version),
                    Err(_) => Newer::Unreachable,
                };
                window.draw();
            },
        );
    }

    fn copy_report(&self) {
        let options = self.session().options.clone();
        self.in_background(
            move |engine| engine.report(&options),
            |window, mut report| {
                if let View::Failed(_, failure) = &window.session().view {
                    report = format!("{report}\n\nLast error:\n{}", failure.message);
                }
                if let Some(ui) = window.ui.upgrade() {
                    ui.invoke_copy(report.into());
                }
            },
        );
    }

    fn choose(&self) {
        let Some(ui) = self.ui.upgrade() else { return };
        {
            let mut session = self.session();
            let chosen = usize::try_from(ui.get_selected())
                .ok()
                .and_then(|index| session.state.as_ref()?.apps.get(index))
                .map(|app| app.path.clone());
            if chosen.is_some() {
                session.options.app = chosen;
            }
        }
        self.load();
    }

    fn pick_app(&self) {
        self.in_background(
            |_| system::pick_app(),
            |window, chosen| match chosen {
                Ok(Some(app)) => {
                    window.session().options.app = Some(app);
                    window.load();
                }
                Ok(None) => {}
                Err(failure) => window.fail(Action::PickApp, failure),
            },
        );
    }

    fn take_preset(&self) {
        let Some(ui) = self.ui.upgrade() else { return };
        let mut session = self.session();
        if session.asks_for_preset()
            && let Some(preset) = usize::try_from(ui.get_selected())
                .ok()
                .and_then(|index| Preset::ALL.get(index))
        {
            session.options.preset = Some(*preset);
        }
    }

    fn open_app(&self) {
        let options = self.start_working();
        self.in_background(
            move |engine| engine.start_app(&options),
            |window, result| {
                window.session().working = false;
                match result {
                    Ok(()) => window.hide(),
                    Err(failure) => window.fail(Action::OpenApp, failure),
                }
            },
        );
    }

    fn switch_auto_update(&self) {
        let Some(on) = self.session().state.as_ref().map(|s| !s.auto_update) else {
            return;
        };
        if self.session().working {
            return;
        }
        let options = self.start_working();
        self.in_background(
            move |engine| engine.turn_auto_update(&options, on),
            move |window, result| {
                window.session().working = false;
                match result {
                    Ok(_) => {
                        if let Some(state) = &mut window.session().state {
                            state.auto_update = on;
                        }
                        window.draw();
                    }
                    Err(failure) => window.fail(Action::Overview, failure),
                }
                window.close_if_asked();
            },
        );
    }

    fn work(&self, action: Action) {
        let options = self.start_working();
        let mut progress = Progress {
            window: self.clone(),
            cancelled: self.session().cancelled.clone(),
        };
        let first = !matches!(action, Action::TurnOn | Action::TurnOff);
        self.show(View::Working(
            action,
            first.then_some(Step::Checking).into_iter().collect(),
        ));
        self.in_background(
            move |engine| match action {
                Action::Update => engine.update(&options, &mut progress),
                Action::Repair => engine.repair(&options, &mut progress),
                Action::Uninstall => engine.uninstall(&options, &mut progress),
                Action::TurnOn => engine.turn(&options, true),
                Action::TurnOff => engine.turn(&options, false),
                _ => engine.install(&options, &mut progress),
            },
            move |window, result| {
                window.session().working = false;
                let cancelled = window.session().cancelled.load(Ordering::Relaxed);
                match result {
                    Ok(done) => window.show(View::Done(action, done)),
                    Err(_) if cancelled => window.load(),
                    Err(failure) => window.fail(action, failure),
                }
                window.close_if_asked();
            },
        );
    }

    fn start_working(&self) -> Options {
        let mut session = self.session();
        session.working = true;
        session.cancelled = Arc::default();
        session.options.clone()
    }

    fn fail(&self, retry: Action, failure: Failure) {
        self.show(View::Failed(retry, failure));
    }

    fn close_requested(&self) -> CloseRequestResponse {
        let mut session = self.session();
        if !session.working {
            return CloseRequestResponse::HideWindow;
        }
        session.closing = true;
        session.cancelled.store(true, Ordering::Relaxed);
        drop(session);
        self.draw();
        CloseRequestResponse::KeepWindowShown
    }

    fn close_if_asked(&self) {
        if self.session().closing {
            self.hide();
        }
    }

    fn hide(&self) {
        if let Some(ui) = self.ui.upgrade() {
            let _ = ui.hide();
        }
    }

    fn show(&self, view: View) {
        self.session().view = view;
        self.draw();
        let Some(ui) = self.ui.upgrade() else { return };
        ui.set_selected(self.session().preselected());
        ui.invoke_show_top();
        let page = ui.get_page();
        if page.main.label.is_empty() || matches!(self.session().view, View::AskUninstall) {
            ui.invoke_focus_page();
        } else {
            ui.invoke_focus_main();
        }
    }

    fn draw(&self) {
        if let Some(ui) = self.ui.upgrade() {
            let session = self.session();
            let mut page = page::of(&session);
            if matches!(session.view, View::Loading) && session.state.is_some() {
                page.drawing = ui.get_page().drawing;
            }
            drop(session);
            ui.set_page(page);
        }
    }

    fn in_background<T: Send + 'static>(
        &self,
        job: impl FnOnce(&dyn Engine) -> T + Send + 'static,
        then: impl FnOnce(&Window, T) + Send + 'static,
    ) {
        let window = self.clone();
        thread::spawn(move || {
            let result = job(&*window.engine);
            let ui = window.ui.clone();
            let _ = ui.upgrade_in_event_loop(move |_| then(&window, result));
        });
    }
}

struct Progress {
    window: Window,
    cancelled: Arc<AtomicBool>,
}

impl Reporter for Progress {
    fn step(&mut self, step: Step) {
        let window = self.window.clone();
        let _ = self.window.ui.upgrade_in_event_loop(move |_| {
            if let View::Working(_, steps) = &mut window.session().view {
                steps.retain(|known| *known != step);
                steps.push(step);
            }
            window.draw();
        });
    }

    fn cancelled(&self) -> bool {
        self.cancelled.load(Ordering::Relaxed)
    }
}
