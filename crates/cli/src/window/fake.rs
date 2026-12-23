use std::sync::Mutex;
use std::thread::sleep;
use std::time::{Duration, Instant};

use crate::Options;
use crate::engine::{AppInfo, Done, Engine, Health, Reporter, State, Step};
use crate::failure::{Code, Failure};
use crate::release::VERSION;

const ONLINE: &str = "9.9.9";
const OLD: &str = "0.0.9";

pub struct Fake {
    state: Mutex<State>,
    online: Result<Option<&'static str>, &'static str>,
    held: Option<Step>,
    fails: bool,
    slow_start: bool,
}

impl Fake {
    pub fn new(scene: &str) -> Result<Self, Failure> {
        let mut fake = Self {
            state: Mutex::new(state(Health::Good, Some(VERSION))),
            online: Ok(None),
            held: None,
            fails: false,
            slow_start: false,
        };
        let state = fake.state.get_mut().expect("nobody else has the state yet");
        match scene {
            "loading" => fake.slow_start = true,
            "no-app" => {
                *state = self::state(Health::NoApp, None);
                state.apps.clear();
            }
            "several" => {
                *state = self::state(Health::SeveralApps, None);
                state.apps.push(AppInfo {
                    path: r"C:\Program Files\Modrinth App\Modrinth App.exe".into(),
                    version: None,
                });
            }
            "absent" => *state = self::state(Health::Absent, None),
            "app-open" => {
                *state = self::state(Health::Absent, None);
                state.app_running = true;
            }
            "wait" => {
                *state = self::state(Health::Absent, None);
                state.app_running = true;
                fake.held = Some(Step::WaitingForApp);
            }
            "download" => {
                fake.online = Ok(Some(ONLINE));
                fake.held = Some(Step::Downloading);
            }
            "place" => {
                *state = self::state(Health::Absent, None);
                fake.held = Some(Step::Placing);
            }
            "fail" => {
                *state = self::state(Health::Absent, None);
                fake.fails = true;
            }
            "good" => {}
            "offline" => fake.online = Err("no network"),
            "older" => *state = self::state(Health::Older, Some(OLD)),
            "update" => fake.online = Ok(Some(ONLINE)),
            "broken" => {
                *state = self::state(Health::Broken, Some(VERSION));
                state.detail = "modranth.js is missing.".into();
            }
            "off" => state.turned_off = true,
            "newer" => *state = self::state(Health::Newer, Some(ONLINE)),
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
            let length = if self.held == Some(*step) { 3600 } else { 2 };
            let end = Instant::now() + Duration::from_secs(length);
            while Instant::now() < end {
                let safe_to_stop = !matches!(step, Step::Placing | Step::Removing);
                if safe_to_stop && reporter.cancelled() {
                    return Err(Failure::new(Code::AppRunning, "Stopped."));
                }
                sleep(Duration::from_millis(50));
            }
            if *step == Step::WaitingForApp {
                self.change(|state| state.app_running = false);
            }
        }
        if self.fails {
            return Err(Failure::new(
                Code::Io,
                "Cannot write C:\\Users\\you\\AppData\\Local\\Modrinth App\\pdh.dll: Access is denied. (os error 5)\n\nNothing was changed.",
            ));
        }
        Ok(())
    }

    fn snapshot(&self) -> State {
        self.state
            .lock()
            .expect("the state lock is poisoned")
            .clone()
    }

    fn put(&self, version: &str) -> Result<Done, Failure> {
        self.change(|state| {
            state.health = if version == ONLINE {
                Health::Newer
            } else {
                Health::Good
            };
            state.installed = Some(version.into());
            state.detail.clear();
        });
        Ok(Done {
            headline: format!("modranth {version} is installed"),
            notes: vec!["You find it in the sidebar of the Modrinth App.".into()],
            ..Done::default()
        })
    }
}

fn state(health: Health, installed: Option<&str>) -> State {
    State {
        health,
        apps: vec![AppInfo {
            path: r"C:\Users\you\AppData\Local\Modrinth App\Modrinth App.exe".into(),
            version: Some("0.25.0".into()),
        }],
        app_running: false,
        installed: installed.map(str::to_owned),
        turned_off: false,
        auto_update: true,
        detail: String::new(),
    }
}

impl Engine for Fake {
    fn state(&self, options: &Options) -> State {
        sleep(Duration::from_millis(400));
        if self.slow_start {
            sleep(Duration::from_secs(3600));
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
            Ok(version) => Ok(version.map(str::to_owned)),
            Err(reason) => Err(Failure::new(Code::Io, reason)),
        }
    }

    fn install(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        self.walk(
            &[Step::Checking, Step::WaitingForApp, Step::Placing],
            reporter,
        )?;
        let mut done = self.put(VERSION)?;
        done.notes.push(format!(
            "Starting point: {}",
            options.preset.unwrap_or_default().name()
        ));
        Ok(done)
    }

    fn update(&self, _options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        let steps = [
            Step::Checking,
            Step::Downloading,
            Step::WaitingForApp,
            Step::Placing,
        ];
        self.walk(&steps, reporter)?;
        self.put(ONLINE)
    }

    fn repair(&self, options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        self.install(options, reporter)
    }

    fn uninstall(&self, _options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
        self.walk(&[Step::WaitingForApp, Step::Removing], reporter)?;
        self.change(|state| *state = self::state(Health::Absent, None));
        Ok(Done {
            headline: "modranth is removed".into(),
            notes: vec!["The Modrinth App is as it was before.".into()],
            ..Done::default()
        })
    }

    fn turn(&self, _options: &Options, on: bool) -> Result<Done, Failure> {
        sleep(Duration::from_millis(300));
        self.change(|state| state.turned_off = !on);
        let word = if on { "on" } else { "off" };
        Ok(Done {
            headline: format!("modranth is turned {word}"),
            ..Done::default()
        })
    }

    fn turn_auto_update(&self, _options: &Options, on: bool) -> Result<Done, Failure> {
        sleep(Duration::from_millis(300));
        self.change(|state| state.auto_update = on);
        Ok(Done::default())
    }

    fn report(&self, _options: &Options) -> String {
        format!("modranth {VERSION}\n{:#?}", self.snapshot())
    }

    fn start_app(&self, _options: &Options) -> Result<(), Failure> {
        if self.fails {
            return Err(Failure::new(Code::Io, "The program did not start."));
        }
        Ok(())
    }

    fn is_replaced(&self, _options: &Options) -> bool {
        self.snapshot().health == Health::Newer
    }

    fn open_installed(&self, _options: &Options) -> Result<(), Failure> {
        Ok(())
    }
}
