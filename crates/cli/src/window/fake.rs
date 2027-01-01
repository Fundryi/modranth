use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
#[cfg(not(test))]
use std::thread::sleep;
use std::time::{Duration, Instant};

use hook_core::Preset;

use crate::Options;
use crate::commands::LEFT_OUT;
use crate::engine::{AppInfo, Done, Engine, Health, Reporter, State, Step};
use crate::failure::{Code, Failure};
use crate::platform::LATER_NOTE;
use crate::release::VERSION;
use crate::unfinished::Unfinished;

const OLD: &str = "0.0.9";
const STEP_LENGTH: Duration = Duration::from_millis(if cfg!(test) { 0 } else { 1200 });
const HELD: Duration = Duration::from_secs(if cfg!(test) { 0 } else { 3600 });

#[cfg(test)]
fn sleep(_: Duration) {}

enum Online {
    Same,
    Newer,
    Withdrawn,
    Unreachable,
}

pub struct Fake {
    state: Mutex<State>,
    online: Online,
    held: Option<Step>,
    failure: Option<(Code, &'static str)>,
    note: Option<&'static str>,
    slow_start: bool,
    needs_permission: AtomicBool,
    changed: AtomicBool,
    unfinished: Mutex<Option<Unfinished>>,
}

impl Fake {
    pub fn new(scene: &str) -> Result<Self, Failure> {
        let mut fake = Self {
            state: Mutex::new(state(Health::Good, Some(VERSION.into()))),
            online: Online::Same,
            held: None,
            failure: None,
            note: None,
            slow_start: false,
            needs_permission: AtomicBool::new(false),
            changed: AtomicBool::new(false),
            unfinished: Mutex::new(None),
        };
        let absent = state(Health::Absent, None);
        let state = fake.state.get_mut().expect("nobody else has the state yet");
        match scene {
            "loading" => fake.slow_start = true,
            "no-app" | "lost-app" => {
                state.health = Health::NoApp;
                state.apps.clear();
                if scene == "no-app" {
                    state.installed = None;
                }
            }
            "several" | "many" => {
                *state = absent;
                state.health = Health::SeveralApps;
                state
                    .apps
                    .push(app(r"C:\Program Files\Modrinth App", Some("0.24.2")));
                if scene == "many" {
                    let long = r"C:\Tools\Kept from the old computer\Launchers and tools for games\Modrinth App for testing";
                    state.apps.push(app(long, Some("0.23.1")));
                    state.apps.push(app(r"C:\Apps\Modrinth App", None));
                }
            }
            "absent" => *state = absent,
            "waiting" => {
                *state = absent;
                state.app_running = true;
                fake.held = Some(Step::WaitingForApp);
            }
            "working-install" => {
                *state = absent;
                fake.held = Some(Step::Placing);
            }
            "working-update" => {
                fake.online = Online::Newer;
                fake.held = Some(Step::Downloading);
            }
            "sac" => {
                *state = absent;
                fake.failure = Some(smart_app_control());
            }
            "failed" => {
                fake.online = Online::Newer;
                fake.failure = Some((
                    Code::Io,
                    "GitHub cannot be reached. Check your internet connection. Nothing was changed.",
                ));
            }
            "failed-long" => {
                *state = absent;
                fake.failure = Some((
                    Code::Io,
                    "Cannot write C:\\Users\\you\\AppData\\Local\\Modrinth App\\pdh.dll: Access is denied. (os error 5)\nThe files placed by this install were removed again. Another program may hold the file open, for example a virus scanner. Close it and try again. If that does not help, start the computer again and run this program once more.",
                ));
            }
            "permission" | "left-out" => {
                fake.needs_permission = AtomicBool::new(true);
                if scene == "permission" {
                    *state = absent;
                } else {
                    state.health = Health::Broken;
                    state.detail = LEFT_OUT.into();
                }
            }
            "note" => {
                *state = absent;
                fake.note = Some(
                    "The Start menu has a Modranth entry that is not from this program, so it was left alone.",
                );
            }
            "good" => {}
            "good-ads" => state.preset = Preset::KeepAds,
            "good-off" => state.preset = Preset::Nothing,
            "offline" => fake.online = Online::Unreachable,
            "older" => state.make(Health::Older, OLD.into()),
            "update" => fake.online = Online::Newer,
            "update-withdrawn" => fake.online = Online::Withdrawn,
            "update-off" => {
                fake.online = Online::Newer;
                state.turned_off = true;
            }
            "broken-missing" => {
                state.health = Health::Broken;
                state.detail =
                    "Modranth is installed, but the file with the modules is missing.".into();
            }
            "broken-idle" => state.health = Health::NotLoaded,
            "off" => state.turned_off = true,
            "newer" => state.make(Health::Newer, later(2)),
            "broken-foreign" => {
                state.health = Health::Broken;
                state.detail = r"C:\Users\you\AppData\Local\Modrinth App\pdh.dll exists already and is not from Modranth. It is left alone, nothing was changed.".into();
            }
            other => {
                return Err(Failure::new(
                    Code::Usage,
                    format!("There is no scene \"{other}\"."),
                ));
            }
        }
        Ok(fake)
    }

    fn change(&self, change: impl FnOnce(&mut State)) {
        change(&mut self.state.lock().expect("the state lock is poisoned"));
    }

    fn walk(&self, steps: &[Step], reporter: &mut dyn Reporter) -> Result<(), Failure> {
        for step in steps {
            let running = self.snapshot().app_running;
            if *step == Step::WaitingForApp && !running {
                continue;
            }
            reporter.step(*step);
            let length = if self.held == Some(*step) {
                HELD
            } else {
                STEP_LENGTH
            };
            let end = Instant::now() + length;
            while Instant::now() < end {
                let safe_to_stop = !matches!(step, Step::Placing | Step::Removing);
                if safe_to_stop && reporter.cancelled() {
                    return Err(Failure::new(Code::Cancelled, "Stopped."));
                }
                sleep(Duration::from_millis(50));
            }
            if *step == Step::WaitingForApp {
                self.change(|state| state.app_running = false);
            }
        }
        if self.asks_first() {
            return Err(Failure::new(Code::NeedsPermission, "macOS said no."));
        }
        match self.failure {
            Some((code, message)) => Err(Failure::new(code, message)),
            None => Ok(()),
        }
    }

    #[cfg(test)]
    pub fn allow(&self) {
        self.needs_permission.store(false, Ordering::Relaxed);
        self.changed.store(true, Ordering::Relaxed);
    }

    #[cfg(test)]
    pub fn has_unfinished(&self) -> bool {
        self.unfinished.lock().unwrap().is_some()
    }

    fn snapshot(&self) -> State {
        self.state
            .lock()
            .expect("the state lock is poisoned")
            .clone()
    }

    fn done(&self, headline: String) -> Done {
        Done {
            headline,
            notes: self.note.into_iter().map(str::to_owned).collect(),
            ..Done::default()
        }
    }
}

#[cfg(windows)]
fn smart_app_control() -> (Code, &'static str) {
    (
        Code::SmartAppControl,
        "Smart App Control of Windows is on. It blocks programs without a signature, and\nModranth has none: the Modrinth App would no longer start. Nothing was changed.",
    )
}

#[cfg(not(windows))]
fn smart_app_control() -> (Code, &'static str) {
    (Code::Io, "Smart App Control is a part of Windows.")
}

fn later(steps: u32) -> String {
    let mut parts = VERSION
        .split('.')
        .map(|part| part.parse::<u32>().unwrap_or_default());
    let major = parts.next().unwrap_or_default();
    let minor = parts.next().unwrap_or_default();
    format!("{major}.{}.0", minor + steps)
}

fn app(path: &str, version: Option<&str>) -> AppInfo {
    AppInfo {
        path: path.into(),
        version: version.map(str::to_owned),
    }
}

fn state(health: Health, installed: Option<String>) -> State {
    State {
        health,
        apps: vec![app(
            r"C:\Users\you\AppData\Local\Modrinth App",
            Some("0.25.0"),
        )],
        app_running: false,
        installed,
        turned_off: false,
        auto_update: health != Health::Absent,
        preset: Preset::NoAds,
        detail: String::new(),
        cannot_load: false,
    }
}

impl State {
    fn make(&mut self, health: Health, installed: String) {
        self.health = health;
        self.installed = Some(installed);
        self.detail.clear();
    }
}

impl Engine for Fake {
    fn state(&self, options: &Options) -> State {
        sleep(Duration::from_millis(400));
        if self.slow_start {
            sleep(HELD);
        }
        if let Some(app) = &options.app {
            self.change(|state| {
                state.apps.retain(|known| known.path == *app);
                if state.health == Health::SeveralApps {
                    state.health = Health::Absent;
                }
            });
        }
        self.snapshot()
    }

    fn newer_version(&self, _options: &Options) -> Result<Option<String>, Failure> {
        sleep(Duration::from_millis(900));
        match self.online {
            Online::Same => Ok(None),
            Online::Newer | Online::Withdrawn => Ok(Some(later(1))),
            Online::Unreachable => Err(Failure::new(Code::Io, "no network")),
        }
    }

    fn install(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        self.walk(
            &[Step::Checking, Step::WaitingForApp, Step::Placing],
            reporter,
        )?;
        self.change(|state| {
            if state.health == Health::Absent {
                state.preset = options.preset.unwrap_or_default();
            }
            state.make(Health::Good, VERSION.into());
        });
        let mut done = self.done(format!("Modranth {VERSION} is installed."));
        if done.notes.is_empty() {
            done.notes.push(LATER_NOTE.to_owned());
        }
        Ok(done)
    }

    fn update(&self, _options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        if matches!(self.online, Online::Withdrawn) {
            self.walk(&[Step::Checking], reporter)?;
            let mut done = self.done(format!("Modranth is up to date ({VERSION})."));
            done.unchanged = true;
            done.version = Some(VERSION.into());
            return Ok(done);
        }
        let steps = [
            Step::Checking,
            Step::Downloading,
            Step::WaitingForApp,
            Step::Placing,
        ];
        self.walk(&steps, reporter)?;
        self.change(|state| state.make(Health::Newer, later(1)));
        let mut done = self.done(format!("Modranth {} is installed.", later(1)));
        done.version = Some(later(1));
        Ok(done)
    }

    fn repair(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        let unchanged = self.snapshot().health != Health::Broken;
        let mut done = self.install(options, reporter)?;
        done.unchanged = unchanged;
        if !unchanged {
            done.notes
                .push("Repaired: the file with the modules.".into());
        }
        Ok(done)
    }

    fn uninstall(&self, _options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        self.walk(
            &[Step::Checking, Step::WaitingForApp, Step::Removing],
            reporter,
        )?;
        self.change(|known| *known = state(Health::Absent, None));
        Ok(self.done("Modranth is removed.".into()))
    }

    fn turn(&self, _options: &Options, on: bool) -> Result<Done, Failure> {
        sleep(Duration::from_millis(300));
        self.change(|state| state.turned_off = !on);
        let word = if on { "on" } else { "off" };
        Ok(self.done(format!("Modranth is turned {word}.")))
    }

    fn turn_auto_update(&self, _options: &Options, on: bool) -> Result<Done, Failure> {
        sleep(Duration::from_millis(300));
        self.change(|state| state.auto_update = on);
        Ok(Done::default())
    }

    fn report(&self, _options: &Options) -> String {
        format!("Modranth {VERSION}\n{:#?}", self.snapshot())
    }

    fn start_app(&self, _options: &Options) -> Result<(), Failure> {
        match self.failure {
            Some(_) => Err(Failure::new(Code::Io, "The program did not start.")),
            None => Ok(()),
        }
    }

    fn is_replaced(&self, _options: &Options) -> bool {
        self.snapshot().health == Health::Newer
    }

    fn open_installed(&self, _options: &Options) -> Result<(), Failure> {
        Ok(())
    }

    fn asks_first(&self) -> bool {
        self.needs_permission.load(Ordering::Relaxed)
    }

    fn open_settings(&self) {}

    fn settings_changed(&self) -> bool {
        self.changed.swap(false, Ordering::Relaxed)
    }

    fn remember(&self, _options: &Options, work: &Unfinished) {
        *self.unfinished.lock().expect("the lock is poisoned") = Some(work.clone());
    }

    fn recall(&self, _options: &Options) -> Option<Unfinished> {
        self.unfinished.lock().expect("the lock is poisoned").take()
    }

    fn forget(&self, options: &Options) {
        self.recall(options);
    }
}
