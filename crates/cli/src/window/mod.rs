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

type SharedEngine = Arc<dyn Engine + Send + Sync>;

pub fn run(engine: SharedEngine, options: Options) -> Result<(), Failure> {
    system::leave_own_console();
    let ui = MainWindow::new().map_err(cannot_open)?;
    system::apply_look(&ui);
    system::fit_screen(&ui);
    ui.set_product(texts::product().into());
    ui.set_report_label(texts::COPY_REPORT.into());
    ui.set_copied_label(texts::COPIED.into());
    slint::set_xdg_app_id(APP_ID).map_err(cannot_open)?;
    ui.set_switch_label(texts::AUTO_UPDATE.into());

    let installer = Installer {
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
        let installer = installer.clone();
        move |action| installer.act(action)
    });
    ui.on_switch_auto_update({
        let installer = installer.clone();
        move || installer.switch_auto_update()
    });
    ui.window().on_close_requested({
        let installer = installer.clone();
        move || installer.close_requested()
    });
    installer.load();
    ui.run().map_err(cannot_open)
}

fn cannot_open(error: slint::PlatformError) -> Failure {
    Failure::new(Code::Io, texts::cannot_open(&error))
}

enum View {
    Loading,
    Overview,
    AskUninstall,
    Working(Action, Step),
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
            self.options.preset as i32
        } else {
            0
        }
    }
}

#[derive(Clone)]
struct Installer {
    ui: Weak<MainWindow>,
    engine: SharedEngine,
    session: Arc<Mutex<Session>>,
}

impl Installer {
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
            Action::CheckAgain | Action::Overview => self.load(),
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
            |installer, state| {
                let installed = state.installed.is_some();
                installer.session().state = Some(state);
                if installed {
                    installer.look_for_newer();
                }
                installer.show(View::Overview);
            },
        );
    }

    fn look_for_newer(&self) {
        self.session().newer = Newer::Checking;
        let options = self.session().options.clone();
        self.in_background(
            move |engine| engine.newer_version(&options),
            |installer, answer| {
                installer.session().newer = match answer {
                    Ok(version) => Newer::Known(version),
                    Err(_) => Newer::Unreachable,
                };
                installer.draw();
            },
        );
    }

    fn copy_report(&self) {
        let options = self.session().options.clone();
        self.in_background(
            move |engine| engine.report(&options),
            |installer, report| {
                if let Some(ui) = installer.ui.upgrade() {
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

    fn take_preset(&self) {
        let Some(ui) = self.ui.upgrade() else { return };
        let mut session = self.session();
        if session.asks_for_preset()
            && let Some(preset) = usize::try_from(ui.get_selected())
                .ok()
                .and_then(|index| Preset::ALL.get(index))
        {
            session.options.preset = *preset;
        }
    }

    fn open_app(&self) {
        let options = self.start_working();
        self.in_background(
            move |engine| engine.start_app(&options),
            |installer, result| {
                installer.session().working = false;
                match result {
                    Ok(()) => installer.hide(),
                    Err(failure) => installer.fail(Action::OpenApp, failure),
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
            move |installer, result| {
                installer.session().working = false;
                match result {
                    Ok(_) => {
                        if let Some(state) = &mut installer.session().state {
                            state.auto_update = on;
                        }
                        installer.draw();
                    }
                    Err(failure) => installer.fail(Action::Overview, failure),
                }
                installer.close_if_asked();
            },
        );
    }

    fn work(&self, action: Action) {
        let options = self.start_working();
        let mut progress = Progress {
            installer: self.clone(),
            action,
            cancelled: self.session().cancelled.clone(),
        };
        self.show(View::Working(action, Step::Checking));
        self.in_background(
            move |engine| match action {
                Action::Update => engine.update(&options, &mut progress),
                Action::Repair => engine.repair(&options, &mut progress),
                Action::Uninstall => engine.uninstall(&options, &mut progress),
                Action::TurnOn => engine.turn(&options, true),
                Action::TurnOff => engine.turn(&options, false),
                _ => engine.install(&options, &mut progress),
            },
            move |installer, result| {
                installer.session().working = false;
                let cancelled = installer.session().cancelled.load(Ordering::Relaxed);
                match result {
                    Ok(done) => installer.show(View::Done(action, done)),
                    Err(_) if cancelled => installer.load(),
                    Err(failure) => installer.fail(action, failure),
                }
                installer.close_if_asked();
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
            ui.set_page(page::of(&self.session()));
        }
    }

    fn in_background<T: Send + 'static>(
        &self,
        job: impl FnOnce(&dyn Engine) -> T + Send + 'static,
        then: impl FnOnce(&Installer, T) + Send + 'static,
    ) {
        let installer = self.clone();
        thread::spawn(move || {
            let result = job(&*installer.engine);
            let ui = installer.ui.clone();
            let _ = ui.upgrade_in_event_loop(move |_| then(&installer, result));
        });
    }
}

struct Progress {
    installer: Installer,
    action: Action,
    cancelled: Arc<AtomicBool>,
}

impl Reporter for Progress {
    fn step(&mut self, step: Step) {
        let installer = self.installer.clone();
        let action = self.action;
        let _ = self.installer.ui.upgrade_in_event_loop(move |_| {
            installer.session().view = View::Working(action, step);
            installer.draw();
        });
    }

    fn cancelled(&self) -> bool {
        self.cancelled.load(Ordering::Relaxed)
    }
}
