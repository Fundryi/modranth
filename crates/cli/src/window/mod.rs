#[cfg(test)]
mod clicks;
#[cfg(any(test, test_build))]
mod fake;
mod page;
mod single;
mod system;
mod texts;
mod world;

mod ui {
    #![allow(clippy::all)]
    slint::include_modules!();
}

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

use hook_core::Preset;
use slint::winit_030::{WinitWindowAccessor, winit};
use slint::{CloseRequestResponse, ComponentHandle, Timer, Weak};

use crate::Options;
use crate::commands::LEFT_OUT;
use crate::engine::{Done, Engine, Health, Reporter, State, Step};
use crate::failure::{Code, Failure};
use crate::platform::{self, PROGRAM_FILE};
use crate::report::without_home;
use crate::unfinished::{Task, Unfinished};

#[cfg(test_build)]
pub use fake::Fake;
use single::{Claim, Listener, Request};
pub use system::has_display;
#[cfg(target_os = "macos")]
pub use system::leave_dock;
use ui::{Action, MainWindow};

const APP_ID: &str = "modranth";
const APP_PAGE: &str = "https://modrinth.com/app";
const PROJECT_PAGE: &str = "https://github.com/Fundryi/modranth";
const HAND_OVER_TIME: Duration = Duration::from_secs(1);
const SETTLE_TIME: Duration = Duration::from_millis(if cfg!(test) { 50 } else { 1000 });
const CHANGE_CHECK: Duration = Duration::from_millis(if cfg!(test) { 10 } else { 300 });
const MOST_TRIES: u8 = 3;

type SharedEngine = Arc<dyn Engine + Send + Sync>;

pub fn run(engine: SharedEngine, options: Options, ask_uninstall: bool) -> Result<(), Failure> {
    system::leave_own_console();
    if engine.is_replaced(&options) {
        platform::continue_as_installed(&options.home, ask_uninstall);
    }
    if platform::leave_terminal(options.app.as_deref(), ask_uninstall) {
        return Ok(());
    }
    let request = if ask_uninstall {
        Request::AskUninstall
    } else {
        Request::Show
    };
    let Claim::First(channel) = single::claim(request) else {
        return Ok(());
    };
    system::check_libraries()
        .and_then(|()| open(engine, options, ask_uninstall, channel))
        .inspect_err(|failure| system::tell(&failure.message))
}

fn open(
    engine: SharedEngine,
    mut options: Options,
    ask_uninstall: bool,
    channel: Option<single::Channel>,
) -> Result<(), Failure> {
    let ui = MainWindow::new().map_err(cannot_open)?;
    system::apply_look(&ui);
    system::fit_screen(&ui);
    system::use_sharp_icon(&ui);
    ui.set_credit_start(texts::CREDIT_START.into());
    ui.set_credit_end(texts::CREDIT_END.into());
    ui.set_credit_label(texts::CREDIT_LABEL.into());
    ui.set_report_label(texts::COPY_REPORT.into());
    ui.set_copied_label(texts::COPIED.into());
    slint::set_xdg_app_id(APP_ID).map_err(cannot_open)?;
    ui.set_switch_label(texts::AUTO_UPDATE.into());

    let unfinished = engine.recall(&options).filter(|_| !ask_uninstall);
    if let Some(work) = &unfinished {
        options.preset = options.preset.or(work.preset);
        options.app = options.app.or_else(|| work.app.clone());
    }
    let installed = options.home.join(PROGRAM_FILE);
    let window = Window {
        ui: ui.as_weak(),
        engine,
        session: Arc::new(Mutex::new(Session {
            downloaded: cfg!(not(target_os = "macos"))
                && std::env::current_exe()
                    .is_ok_and(|program| !platform::same_path(&program, &installed)),
            options,
            state: None,
            newer: Newer::Unknown,
            view: View::Loading,
            ask_uninstall,
            unfinished: unfinished.map(|work| work.task),
            settings_follow: false,
            goes_on: false,
            tries: 0,
            choosing: false,
            working: false,
            closing: false,
            cancelled: Arc::default(),
            listener: None,
        })),
    };
    let listener = channel.map(|channel| {
        let window = window.clone();
        Listener::start(channel, move |request| {
            window.in_window(move |window| window.answer(request));
        })
    });
    window.session().listener = listener;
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
    let _playing = world::play(&ui);
    ui.run().map_err(cannot_open)?;
    window.leave();
    Ok(())
}

fn cannot_open(error: slint::PlatformError) -> Failure {
    Failure::new(Code::Io, texts::cannot_open(&error))
}

enum View {
    Loading,
    Overview,
    AskUninstall,
    AsksFirst(Action),
    Settings(Action, Arc<()>),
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
    downloaded: bool,
    state: Option<State>,
    newer: Newer,
    view: View,
    ask_uninstall: bool,
    unfinished: Option<Task>,
    settings_follow: bool,
    goes_on: bool,
    tries: u8,
    choosing: bool,
    working: bool,
    closing: bool,
    cancelled: Arc<AtomicBool>,
    listener: Option<Listener>,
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
        let always = matches!(
            action,
            Action::Cancel | Action::CopyReport | Action::OpenProject
        );
        if self.session().working && !always {
            return;
        }
        match action {
            Action::None => {}
            Action::CheckAgain => {
                self.session().options.app = None;
                self.load();
            }
            Action::Overview
                if matches!(self.session().view, View::AskUninstall | View::AsksFirst(_)) =>
            {
                self.show(View::Overview);
            }
            Action::Overview => self.back(),
            Action::GetApp => self.open_page(APP_PAGE),
            Action::OpenProject => self.open_page(PROJECT_PAGE),
            Action::ChooseApp => self.choose_app(),
            Action::OpenInstalled => self.hand_over(),
            Action::Choose => self.choose(),
            Action::AskUninstall => self.show(View::AskUninstall),
            Action::Cancel => {
                self.session().cancelled.store(true, Ordering::Relaxed);
                self.draw();
            }
            Action::CopyReport => self.copy_report(),
            Action::OpenApp => self.open_app(),
            Action::OpenSettings => self.open_settings(),
            Action::Close => self.hide(),
            Action::Install => {
                self.take_preset();
                self.begin(action);
            }
            Action::Update
            | Action::Repair
            | Action::Uninstall
            | Action::TurnOn
            | Action::TurnOff => self.begin(action),
        }
    }

    fn begin(&self, action: Action) {
        if self.is_first_change(action) && self.engine.asks_first() {
            return self.show(View::AsksFirst(action));
        }
        {
            let mut session = self.session();
            session.settings_follow = matches!(session.view, View::AsksFirst(_));
            session.goes_on = false;
            session.tries = 0;
        }
        self.work(action);
    }

    fn is_first_change(&self, action: Action) -> bool {
        let session = self.session();
        matches!(session.view, View::Overview)
            && session.state.as_ref().is_some_and(|state| match action {
                Action::Install => state.health == Health::Absent,
                Action::Repair => state.detail == LEFT_OUT,
                _ => false,
            })
    }

    fn wait_for_permission(&self, action: Action) {
        let waiting = Arc::new(());
        self.show(View::Settings(action, waiting.clone()));
        self.remember();
        let follow = std::mem::take(&mut self.session().settings_follow);
        if follow {
            self.open_settings();
        }
        self.watch_settings(waiting);
    }

    fn remember(&self) {
        let session = self.session();
        let View::Settings(action, _) = session.view else {
            return;
        };
        let work = Unfinished {
            task: match action {
                Action::Install => Task::Install,
                Action::Update => Task::Update,
                Action::Uninstall => Task::Uninstall,
                _ => Task::Repair,
            },
            preset: session.options.preset,
            app: session.options.app.clone(),
        };
        self.engine.remember(&session.options, &work);
    }

    fn open_settings(&self) {
        self.remember();
        self.in_background(|engine| engine.open_settings(), |_, ()| {});
    }

    fn still_waits(&self, waiting: &Arc<()>) -> bool {
        matches!(&self.session().view, View::Settings(_, known) if Arc::ptr_eq(known, waiting))
    }

    fn watch_settings(&self, waiting: Arc<()>) {
        let window = self.clone();
        thread::spawn(move || {
            thread::sleep(SETTLE_TIME);
            window.engine.settings_changed();
            while window.still_waits(&waiting) {
                thread::sleep(CHANGE_CHECK);
                if window.engine.settings_changed() {
                    return window.in_window(Self::go_on);
                }
            }
        });
    }

    fn go_on(&self) {
        let action = {
            let mut session = self.session();
            let View::Settings(action, _) = session.view else {
                return;
            };
            if session.tries == MOST_TRIES {
                return;
            }
            session.tries += 1;
            session.goes_on = true;
            action
        };
        self.work(action);
    }

    fn resume(&self, task: Task) -> bool {
        let action = {
            let session = self.session();
            let Some(state) = &session.state else {
                return false;
            };
            match task {
                Task::Install if matches!(state.health, Health::Absent | Health::Older) => {
                    Action::Install
                }
                Task::Update if state.installed.is_some() => Action::Update,
                Task::Repair if state.health == Health::Broken => Action::Repair,
                Task::Uninstall if state.installed.is_some() || state.health == Health::Broken => {
                    Action::Uninstall
                }
                _ => return false,
            }
        };
        self.work(action);
        true
    }

    fn forget(&self) {
        self.engine.forget(&self.session().options);
    }

    fn leave(&self) {
        let waits = matches!(self.session().view, View::Settings(..));
        if !waits && !self.engine.is_replaced(&self.session().options) {
            self.forget();
        }
    }

    fn open_page(&self, page: &str) {
        if let Some(ui) = self.ui.upgrade() {
            ui.invoke_open_page(page.into());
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
                let ask = {
                    let mut session = window.session();
                    let ask = std::mem::take(&mut session.ask_uninstall);
                    ask && (installed || state.health == Health::Broken)
                };
                window.session().state = Some(state);
                if installed {
                    window.look_for_newer();
                }
                let unfinished = window.session().unfinished.take();
                if unfinished.is_some_and(|task| window.resume(task)) {
                    return;
                }
                window.show(if ask {
                    View::AskUninstall
                } else {
                    View::Overview
                });
            },
        );
    }

    fn answer(&self, request: Request) {
        self.come_to_front();
        if request == Request::AskUninstall && !self.session().working {
            self.session().ask_uninstall = true;
            self.load();
        } else if cfg!(target_os = "macos") && self.is_idle() {
            self.load();
        }
    }

    fn come_to_front(&self) {
        if let Some(ui) = self.ui.upgrade() {
            ui.window().with_winit_window(|window| {
                window.set_minimized(false);
                window.focus_window();
                window
                    .request_user_attention(Some(winit::window::UserAttentionType::Informational));
            });
        }
    }

    fn is_idle(&self) -> bool {
        let session = self.session();
        !session.working && matches!(session.view, View::Overview)
    }

    fn back(&self) {
        let is_replaced = self.engine.is_replaced(&self.session().options);
        if is_replaced {
            self.hand_over();
        } else {
            self.forget();
            self.load();
        }
    }

    fn hand_over(&self) {
        let listener = self.session().listener.take();
        if let Some(listener) = listener {
            listener.stop();
        }
        single::let_others_in_front();
        let result = self.engine.open_installed(&self.session().options);
        match result {
            Ok(()) => {
                self.session().working = true;
                let window = self.clone();
                Timer::single_shot(HAND_OVER_TIME, move || window.hide());
            }
            Err(failure) => self.fail(Action::OpenInstalled, failure),
        }
    }

    fn choose_app(&self) {
        if std::mem::replace(&mut self.session().choosing, true) {
            return;
        }
        let mut dialog = rfd::FileDialog::new().set_title(texts::CHOOSE_APP_TITLE);
        if cfg!(target_os = "macos") {
            dialog = dialog.set_directory("/Applications");
        }
        let dialog = self
            .ui
            .upgrade()
            .and_then(|ui| {
                ui.window()
                    .with_winit_window(|window| dialog.clone().set_parent(window))
            })
            .unwrap_or(dialog);
        self.in_background(
            move |_| {
                if cfg!(windows) {
                    dialog.pick_folder()
                } else {
                    dialog.pick_file()
                }
            },
            |window, chosen| {
                window.session().choosing = false;
                if chosen.is_some() {
                    window.session().options.app = chosen;
                    window.load();
                }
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
                    let error = without_home(failure.message.clone());
                    report = format!("{report}\n\nLast error:\n{error}");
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
            move |engine| {
                (!engine.is_replaced(&options)).then(|| engine.turn_auto_update(&options, on))
            },
            move |window, result| {
                window.session().working = false;
                let Some(result) = result else {
                    window.load();
                    return window.close_if_asked();
                };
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
            move |engine| {
                if engine.is_replaced(&options) {
                    return None;
                }
                Some(match action {
                    Action::Update => engine.update(&options, &mut progress),
                    Action::Repair => engine.repair(&options, &mut progress),
                    Action::Uninstall => engine.uninstall(&options, &mut progress),
                    Action::TurnOn => engine.turn(&options, true),
                    Action::TurnOff => engine.turn(&options, false),
                    _ => engine.install(&options, &mut progress),
                })
            },
            move |window, result| {
                window.session().working = false;
                let Some(result) = result else {
                    window.load();
                    return window.close_if_asked();
                };
                let cancelled = window.session().cancelled.load(Ordering::Relaxed);
                let needs_permission =
                    matches!(&result, Err(failure) if failure.code == Code::NeedsPermission);
                if !needs_permission || cancelled {
                    window.forget();
                }
                let goes_on = std::mem::take(&mut window.session().goes_on);
                match result {
                    Ok(done) => {
                        window.show(View::Done(action, done));
                        if goes_on {
                            window.come_to_front();
                        }
                    }
                    Err(_) if cancelled => window.load(),
                    Err(_) if needs_permission => window.wait_for_permission(action),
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
            if matches!(session.view, View::Settings(..)) {
                self.engine.forget(&session.options);
            }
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
            let product = texts::product(page::version(&session));
            if matches!(session.view, View::Loading) && session.state.is_some() {
                page.drawing = ui.get_page().drawing;
            }
            drop(session);
            ui.set_product(product.into());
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
            window.in_window(move |window| then(window, result));
        });
    }

    fn in_window(&self, job: impl FnOnce(&Window) + Send + 'static) {
        let window = self.clone();
        let _ = self.ui.upgrade_in_event_loop(move |_| job(&window));
    }
}

struct Progress {
    window: Window,
    cancelled: Arc<AtomicBool>,
}

impl Reporter for Progress {
    fn step(&mut self, step: Step) {
        self.window.in_window(move |window| {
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
