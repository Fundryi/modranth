use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

use hook_core::{BUNDLE_FILE, PROGRAM_FILE};

use super::{library, system};
use crate::Options;
use crate::commands;
use crate::engine::{Done, Reporter, State, Step};
use crate::failure::{Code, Failure};
use crate::platform;
use crate::record::{self, Record};

const PLACE: &str = "MODRANTH_TEST_PLACE";
pub const OLD: &str = "0.0.9";

pub struct Place {
    pub root: PathBuf,
    pub app: PathBuf,
    pub home: PathBuf,
}

pub type Snapshot = BTreeMap<String, String>;

pub fn alone(name: &str, case: fn(&Place)) {
    if let Some(root) = std::env::var_os(PLACE) {
        let root = PathBuf::from(root);
        let app = system::prepare(&root);
        let home = platform::home().unwrap();
        assert!(home.starts_with(&root), "{}", home.display());
        return case(&Place { root, app, home });
    }
    let name = name.split_once("::").unwrap().1;
    let short = name.rsplit("::").next().unwrap();
    let outer = std::env::temp_dir().join(format!("modranth-test-{}-{short}", std::process::id()));
    let root = outer.join(system::USER);
    fs::create_dir_all(&root).unwrap();
    let mut command = Command::new(std::env::current_exe().unwrap());
    command
        .args([name, "--exact", "--nocapture"])
        .current_dir(&outer)
        .env(PLACE, &root);
    for proxy in ["ALL_PROXY", "HTTPS_PROXY", "HTTP_PROXY"] {
        command.env_remove(proxy).env_remove(proxy.to_lowercase());
    }
    system::confine(&mut command, &root);
    let output = command.output().unwrap();
    system::clean_up(&root);
    fs::remove_dir_all(&outer).unwrap();
    let said = String::from_utf8_lossy(&output.stdout);
    assert!(
        output.status.success() && said.contains("1 passed"),
        "{said}{}",
        String::from_utf8_lossy(&output.stderr)
    );
}

#[derive(Default)]
pub struct Watcher {
    pub steps: Vec<Step>,
    pub close_when_waiting: Option<Child>,
    pub cancel_at: Option<Step>,
}

impl Reporter for Watcher {
    fn step(&mut self, step: Step) {
        self.steps.push(step);
        if step == Step::WaitingForApp
            && let Some(app) = self.close_when_waiting.take()
        {
            close(app);
        }
    }

    fn cancelled(&self) -> bool {
        self.cancel_at
            .is_some_and(|step| self.steps.contains(&step))
    }
}

pub fn close(mut program: Child) {
    program.kill().unwrap();
    program.wait().unwrap();
}

pub type Job = fn(&Options, &mut dyn Reporter) -> Result<Done, Failure>;

impl Place {
    pub fn options(&self) -> Options {
        Options {
            app: None,
            home: self.home.clone(),
            dry_run: false,
            verbose: false,
            allow_unknown_app: true,
            wait_for_app: false,
            preset: None,
        }
    }

    pub fn run(&self, job: Job) -> Result<Done, Failure> {
        job(&self.options(), &mut Watcher::default())
    }

    pub fn install(&self) -> String {
        self.run(commands::install).unwrap().headline
    }

    pub fn repair(&self) -> String {
        self.run(commands::repair).unwrap().headline
    }

    pub fn uninstall(&self) -> String {
        self.run(commands::uninstall).unwrap().headline
    }

    pub fn state(&self) -> State {
        commands::state(&self.options())
    }

    pub fn refuses(&self, options: &Options, job: Job, code: Code) -> String {
        let before = self.snapshot();
        let failure = job(options, &mut Watcher::default()).unwrap_err();
        assert_eq!(failure.code, code, "{}", failure.message);
        self.expect(&before, &failure.message);
        failure.message
    }

    #[track_caller]
    pub fn expect(&self, wanted: &Snapshot, label: &str) {
        let found = self.snapshot();
        let names = wanted.keys().chain(found.keys());
        let different: Vec<_> = names
            .filter(|name| wanted.get(*name) != found.get(*name))
            .map(|name| (name, wanted.get(name), found.get(name)))
            .collect();
        assert!(different.is_empty(), "{label}: {different:#?}");
    }

    pub fn hook(&self) -> PathBuf {
        platform::hook_path(&self.app, &self.home)
    }

    pub fn set_version(&self, version: &str) {
        fs::write(self.hook(), library(version)).unwrap();
        fs::write(
            self.home.join(BUNDLE_FILE),
            format!("const BUNDLE_VERSION = \"{version}\";\n"),
        )
        .unwrap();
        fs::write(self.home.join(PROGRAM_FILE), format!("modranth {version}")).unwrap();
        let mut record = Record::read(&self.home).unwrap();
        record.modranth_version = version.to_owned();
        record.hook.sha256 = platform::sha256(&library(version)).unwrap();
        record.write(&self.home).unwrap();
    }

    pub fn start_app(&self) -> Child {
        let program = system::running_program(&self.app);
        fs::copy(system::SHELL, &program).unwrap();
        self.start(&program)
    }

    pub fn close_app(&self, app: Child) {
        close(app);
        fs::remove_file(system::running_program(&self.app)).unwrap();
        system::place_app(&self.app);
    }

    pub fn start(&self, program: &Path) -> Child {
        Command::new(program)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap()
    }

    pub fn snapshot(&self) -> Snapshot {
        let mut found = system::registry(&self.root);
        collect(&self.root, &self.root, &mut found);
        found
    }
}

fn without_history(record: &[u8]) -> String {
    let Ok(mut record) = serde_json::from_slice::<serde_json::Value>(record) else {
        return String::from_utf8_lossy(record).into_owned();
    };
    for path in [
        "/installedAt",
        "/links/created",
        "/links/addedSection",
        "/links/image",
    ] {
        if let Some(value) = record.pointer_mut(path) {
            value.take();
        }
    }
    record.to_string()
}

fn collect(root: &Path, folder: &Path, found: &mut Snapshot) {
    for item in fs::read_dir(folder).unwrap().map(Result::unwrap) {
        let path = item.path();
        if path == root.join(system::CACHE) {
            continue;
        }
        let kind = item.file_type().unwrap();
        let text = if kind.is_symlink() {
            format!("link to {}", fs::read_link(&path).unwrap().display())
        } else if kind.is_dir() {
            collect(root, &path, found);
            "folder".to_owned()
        } else if path.extension().is_some_and(|end| end == "lnk") {
            "shortcut".to_owned()
        } else {
            let data = fs::read(&path).unwrap();
            if item.file_name() == record::FILE {
                without_history(&data)
            } else {
                platform::sha256(&data).unwrap()
            }
        };
        let name = path.strip_prefix(root).unwrap().display().to_string();
        found.insert(name, text);
    }
}
