use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use hook_core::{SAFE_START_ENV, SAFE_START_FILE, utc_timestamp};

use crate::Options;
use crate::console;
use crate::failure::{Code, Failure, IoContext};
use crate::files::{
    commit_temp, read_if_present, remove_if_present, replace_program, temp_path, write_atomic,
    write_temp,
};
use crate::last_run;
use crate::platform::{self, APP_LABEL, HOOK_FILE, Links, PRODUCT_NAME, PROGRAM_FILE, START_HINT};
use crate::record::{self, Placed, Record};
use crate::release::{BUNDLE, HOOK, VERSION, is_newer};
use crate::update;

const BUNDLE_FILE: &str = "modranth.js";
const LOG_FILE: &str = "hook.log";
const HOOK_VERSION_TAG: &str = "modranth-hook-version=";
const BUNDLE_VERSION_TAG: &str = "BUNDLE_VERSION = \"";

pub struct App {
    path: PathBuf,
    version: Option<String>,
}

enum HookState {
    Absent,
    Ours(Option<String>),
    Foreign,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Action {
    Keep,
    Place,
    Replace,
}

pub struct Part {
    pub name: &'static str,
    pub action: Action,
    pub place: String,
}

impl Part {
    pub fn new(name: &'static str, action: Action, place: impl Into<String>) -> Self {
        Self {
            name,
            action,
            place: place.into(),
        }
    }

    pub fn file(name: &'static str, path: &Path, wanted: &[u8]) -> Result<Self, Failure> {
        let action = match read_if_present(path)? {
            None => Action::Place,
            Some(data) if data == wanted => Action::Keep,
            Some(_) => Action::Replace,
        };
        Ok(Self::new(name, action, path.display().to_string()))
    }

    fn line(&self) -> String {
        let word = match self.action {
            Action::Keep => "keep",
            Action::Place => "place",
            Action::Replace => "replace",
        };
        format!("  {word:<9}{}: {}", self.name, self.place)
    }

    fn fault(&self) -> Option<String> {
        match self.action {
            Action::Keep => None,
            Action::Place => Some(format!("{} is missing", self.name)),
            Action::Replace => Some(format!("{} is damaged", self.name)),
        }
    }
}

struct Plan {
    app: App,
    old: Option<Record>,
    installed: Option<String>,
    hook: Part,
    bundle: Part,
    program: Part,
    record: Part,
    links: Links,
}

impl Plan {
    fn new(options: &Options, app: App) -> Result<Self, Failure> {
        let home = &options.home;
        let old = Record::read(home);
        let hook_arch = platform::architecture(HOOK).ok_or_else(|| {
            Failure::new(
                Code::ReleaseFiles,
                "This program is incomplete: the parts to install are not in it. Download it again.",
            )
        })?;
        let app_arch = platform::app_architecture(&app.path)?;
        if app_arch != Some(hook_arch) {
            return Err(Failure::new(
                Code::Architecture,
                format!(
                    "This program is for {hook_arch}, the installed app is {}. Nothing was changed.",
                    or_unknown(app_arch)
                ),
            ));
        }
        if let Some(old) = &old
            && !platform::same_path(&old.app, &app.path)
            && old.app.exists()
            && platform::hook_path(&old.app, home).exists()
        {
            return Err(other_install(&old.app));
        }

        let hook_path = platform::hook_path(&app.path, home);
        let hook_version = match hook_state(&hook_path, old.as_ref())? {
            HookState::Foreign => return Err(foreign_hook(&hook_path)),
            HookState::Absent => None,
            HookState::Ours(version) => version,
        };
        let recorded = old.as_ref().map(|r| r.modranth_version.clone());
        let installed = match (recorded, hook_version) {
            (Some(a), Some(b)) if is_newer(&b, &a) => Some(b),
            (a, b) => a.or(b),
        };
        let links = Links::plan(
            &app.path,
            home,
            &hook_path,
            old.as_ref().map(|record| &record.links),
        )?;
        let record_action = if old.is_some() {
            Action::Keep
        } else {
            Action::Place
        };
        Ok(Self {
            hook: Part::file("the file that loads modranth", &hook_path, HOOK)?,
            bundle: Part::file("the file with the modules", &home.join(BUNDLE_FILE), BUNDLE)?,
            program: Part::file(
                "the modranth program",
                &home.join(PROGRAM_FILE),
                own_program()?,
            )?,
            record: Part::new(
                "the installation record",
                record_action,
                home.join(record::FILE).display().to_string(),
            ),
            links,
            app,
            old,
            installed,
        })
    }

    fn installed_is_newer(&self) -> bool {
        self.installed
            .as_deref()
            .is_some_and(|version| is_newer(version, VERSION))
    }

    fn installed_is_older(&self) -> bool {
        self.installed
            .as_deref()
            .is_some_and(|version| is_newer(VERSION, version))
    }

    fn parts(&self) -> Vec<&Part> {
        [&self.hook, &self.bundle, &self.program, &self.record]
            .into_iter()
            .chain(self.links.parts())
            .collect()
    }

    fn faults(&self) -> Vec<String> {
        self.parts().into_iter().filter_map(Part::fault).collect()
    }

    fn print(&self) {
        for part in self.parts() {
            println!("{}", part.line());
        }
        for (note, detail) in self.links.notes() {
            println!("{note}");
            if !detail.is_empty() {
                println!("  {detail}");
            }
        }
    }

    fn apply(&self, home: &Path) -> Result<(), Failure> {
        let hook_path = platform::hook_path(&self.app.path, home);
        let bundle_path = home.join(BUNDLE_FILE);
        let program_path = home.join(PROGRAM_FILE);
        let placed = |path: &Path, data: &[u8], version| -> Result<Placed, Failure> {
            Ok(Placed {
                path: path.to_path_buf(),
                sha256: platform::sha256(data).at("hash", path)?,
                version,
            })
        };
        let record = Record {
            modranth_version: VERSION.to_owned(),
            installed_at: now(),
            app: self.app.path.clone(),
            app_version: self.app.version.clone(),
            hook: placed(&hook_path, HOOK, tagged(HOOK, HOOK_VERSION_TAG, b';'))?,
            bundle: placed(
                &bundle_path,
                BUNDLE,
                tagged(BUNDLE, BUNDLE_VERSION_TAG, b'"'),
            )?,
            links: self.links.record(),
        };
        let done = self.place(home, &record, &hook_path);
        let Err(mut failure) = done else {
            return Ok(());
        };
        let first_install = [&self.hook, &self.bundle, &self.record]
            .iter()
            .all(|part| part.action == Action::Place);
        if first_install
            && self.links.roll_back(
                home,
                &[
                    &hook_path,
                    &temp_path(&hook_path),
                    &bundle_path,
                    &program_path,
                    &home.join(record::FILE),
                ],
            )
        {
            failure
                .message
                .push_str("\nThe files placed by this install were removed again.");
        }
        Err(failure)
    }

    fn place(&self, home: &Path, record: &Record, hook_path: &Path) -> Result<(), Failure> {
        fs::create_dir_all(home).at("create", home)?;
        if self.program.action != Action::Keep {
            replace_program(&home.join(PROGRAM_FILE), own_program()?)?;
        }
        let hook_temp = (self.hook.action != Action::Keep)
            .then(|| write_temp(hook_path, HOOK))
            .transpose()?;
        let bundle = if self.bundle.action == Action::Keep {
            Ok(())
        } else {
            write_atomic(&home.join(BUNDLE_FILE), BUNDLE)
        };
        let written = bundle
            .and_then(|()| record.write(home))
            .and_then(|()| match &hook_temp {
                Some(temp) => commit_temp(temp, hook_path),
                None => Ok(()),
            });
        if written.is_err() {
            if let Some(temp) = &hook_temp {
                let _ = fs::remove_file(temp);
            }
            if let Some(old) = &self.old {
                let _ = old.write(home);
            }
        }
        written?;
        self.links.apply()
    }
}

pub fn install(options: &Options) -> Result<(), Failure> {
    let app = find_app(options, Record::read(&options.home).as_ref())?;
    refuse_if_running(Some(&app.path))?;
    platform::check_policy()?;
    let plan = Plan::new(options, app)?;
    if refuse_older(&plan) || dry_run(options, &plan) {
        return Ok(());
    }
    platform::sweep();
    plan.apply(&options.home)?;
    let complete = plan.faults().is_empty();
    match &plan.installed {
        None => println!("modranth {VERSION} is installed. {START_HINT}"),
        Some(old) if is_newer(VERSION, old) => {
            println!("modranth was updated from {old} to {VERSION}. {START_HINT}");
        }
        Some(_) if complete => println!("modranth {VERSION} is already installed and complete."),
        Some(_) => println!("modranth {VERSION} is installed again. {START_HINT}"),
    }
    if plan.installed.is_none() {
        println!(
            "In the app, the modranth button is above the settings gear.\n{}",
            platform::LATER_HINT
        );
    }
    finish(options, &plan);
    Ok(())
}

pub fn repair(options: &Options) -> Result<(), Failure> {
    let record = Record::read(&options.home);
    let app = find_app(options, record.as_ref())?;
    refuse_if_running(Some(&app.path))?;
    platform::check_policy()?;
    let plan = Plan::new(options, app)?;
    if !is_installed(&options.home, &plan.app.path) {
        return Err(not_installed());
    }
    if plan.installed_is_older() {
        return install(options);
    }
    if refuse_older(&plan) || dry_run(options, &plan) {
        return Ok(());
    }
    platform::sweep();
    plan.apply(&options.home)?;
    let mut repaired: Vec<&str> = plan
        .parts()
        .into_iter()
        .filter(|part| part.action != Action::Keep)
        .map(|part| part.name)
        .collect();
    if remove_if_present(&options.home.join(SAFE_START_FILE))? {
        repaired.push("the start with modranth (it was turned off)");
    }
    match repaired.as_slice() {
        [] => println!("Everything is in place, nothing had to be repaired."),
        list => println!("Repaired: {}.\n{START_HINT}", list.join(", ")),
    }
    finish(options, &plan);
    Ok(())
}

fn refuse_older(plan: &Plan) -> bool {
    let newer = plan.installed_is_newer();
    if newer {
        println!(
            "modranth {} is installed, this program is the older {VERSION}. Nothing was changed.\n\
             To repair or update it, use the installed one: type modranth in a new terminal.",
            or_unknown(plan.installed.as_deref())
        );
    }
    newer
}

fn dry_run(options: &Options, plan: &Plan) -> bool {
    if options.dry_run {
        println!("Dry run, nothing is changed. It would:");
        plan.print();
    }
    options.dry_run
}

fn finish(options: &Options, plan: &Plan) {
    if options.home.join(SAFE_START_FILE).exists() {
        println!(
            "modranth is turned off, so the app starts without it. To turn it on again: modranth safe-start off"
        );
    }
    if options.verbose {
        plan.print();
        return;
    }
    for (note, _) in plan.links.notes() {
        println!("{note}");
    }
}

pub enum Health {
    NoApp,
    Absent,
    Older,
    Newer,
    Good,
    Broken,
}

pub struct State {
    pub app: String,
    pub modranth: String,
    pub health: Health,
    pub installed: bool,
    pub safe_start: bool,
}

pub fn state(options: &Options) -> State {
    let home = &options.home;
    let record = Record::read(home);
    let safe_start = home.join(SAFE_START_FILE).exists();
    let found = find_app(options, record.as_ref());
    let app = match &found {
        Ok(app) => app_line(app),
        Err(failure) if failure.code == Code::AppNotFound => "not found".to_owned(),
        Err(failure) => failure.message.lines().next().unwrap_or("").to_owned(),
    };
    let (version, modranth, health) = match found {
        Err(_) => {
            let text = if home.exists() {
                "installed, but the Modrinth App was not found"
            } else {
                "needs the Modrinth App; install that first, then start this again"
            };
            (
                record.as_ref().map(|r| r.modranth_version.clone()),
                text.to_owned(),
                Health::NoApp,
            )
        }
        Ok(app) if !is_installed(home, &app.path) => {
            return State {
                app: app_line(&app),
                modranth: "not installed".to_owned(),
                health: Health::Absent,
                installed: false,
                safe_start,
            };
        }
        Ok(app) => match Plan::new(options, app) {
            Err(failure) => (
                record.as_ref().map(|r| r.modranth_version.clone()),
                failure.message.lines().next().unwrap_or("").to_owned(),
                Health::Broken,
            ),
            Ok(plan) => {
                let (text, health) = judge(home, &plan, safe_start);
                (plan.installed.clone(), text, health)
            }
        },
    };
    let installed = !matches!(health, Health::NoApp) || home.exists();
    State {
        app,
        modranth: format!("{:<9}{modranth}", version.as_deref().unwrap_or(""))
            .trim_start()
            .to_owned(),
        health,
        installed,
        safe_start,
    }
}

fn app_line(app: &App) -> String {
    format!("{:<9}found", app.version.as_deref().unwrap_or(""))
        .trim_start()
        .to_owned()
}

fn judge(home: &Path, plan: &Plan, safe_start: bool) -> (String, Health) {
    if plan.installed_is_newer() {
        let text = format!("installed, newer than this program ({VERSION})");
        return (text, Health::Newer);
    }
    if plan.installed_is_older() {
        return (
            format!("installed, can be updated to {VERSION}"),
            Health::Older,
        );
    }
    let moved = plan
        .old
        .as_ref()
        .is_some_and(|old| !platform::same_path(&old.app, &plan.app.path));
    let faults = plan.faults();
    if moved {
        let text = "installed, but the Modrinth App is in a new place now";
        return (text.to_owned(), Health::Broken);
    }
    if let Some(first) = faults.first() {
        let more = match faults.len() {
            1 => String::new(),
            count => format!(" (and {} more)", count - 1),
        };
        return (format!("installed, but {first}{more}"), Health::Broken);
    }
    if safe_start {
        let text = "installed, but turned off: the app starts without modranth";
        return (text.to_owned(), Health::Broken);
    }
    let since = plan.old.as_ref().map_or("", |old| &old.installed_at);
    let log = fs::read(home.join(LOG_FILE)).unwrap_or_default();
    match last_run::loaded_since(&String::from_utf8_lossy(&log), since) {
        Some(true) => ("installed, working".to_owned(), Health::Good),
        Some(false) => (
            "installed, but the last start did not load modranth".to_owned(),
            Health::Broken,
        ),
        None => (
            "installed, start the app once to check it".to_owned(),
            Health::Good,
        ),
    }
}

pub fn status(options: &Options) -> Result<(), Failure> {
    if options.dry_run {
        let app = find_app(options, None)?;
        println!("{APP_LABEL:<19}{}", app.path.display());
        println!("App version:       {}", or_unknown(app.version.as_deref()));
        println!("Dry run: only looked up the app.");
        return Ok(());
    }

    let home = &options.home;
    let record = Record::read(home);
    println!("modranth           {VERSION}");
    let app = find_app(options, record.as_ref());
    match &app {
        Ok(app) => {
            println!("{APP_LABEL:<19}{}", app.path.display());
            println!("App version:       {}", or_unknown(app.version.as_deref()));
            let running = platform::running(Some(&app.path)).at("check", &app.path)?;
            println!(
                "App running:       {}",
                if running.is_empty() { "no" } else { "yes" }
            );
            println!("State:             {}", state(options).modranth);
            let hook_path = platform::hook_path(&app.path, home);
            let hook = match hook_state(&hook_path, record.as_ref())? {
                HookState::Absent => "not installed".to_owned(),
                HookState::Foreign => {
                    format!(
                        "not installed; {} is not from modranth",
                        hook_path.display()
                    )
                }
                HookState::Ours(version) => match (version, &record) {
                    (Some(version), _) => format!("installed, version {version}"),
                    (None, Some(r)) => {
                        format!("installed, placed by modranth {}", r.modranth_version)
                    }
                    (None, None) => "installed, version unknown".to_owned(),
                },
            };
            println!("Loader:            {hook}");
        }
        Err(failure) => println!("App:               {}", failure.message),
    }
    let bundle = match read_if_present(&home.join(BUNDLE_FILE))? {
        None => "not installed".to_owned(),
        Some(data) => format!(
            "installed, version {}",
            or_unknown(tagged(&data, BUNDLE_VERSION_TAG, b'"').as_deref())
        ),
    };
    println!("Modules:           {bundle}");
    let safe_start = if home.join(SAFE_START_FILE).exists() {
        "on, the app starts without modranth"
    } else if std::env::var(SAFE_START_ENV).is_ok_and(|v| v.trim() == "1") {
        "on through the environment variable MODRANTH_SAFE_START"
    } else {
        "off (switched on, the app starts without modranth)"
    };
    println!("Safe start:        {safe_start}");
    for (label, value) in platform::status_lines(home, app.as_ref().ok().map(|a| a.path.as_path()))
    {
        println!("{label:<19}{value}");
    }
    println!("modranth folder:   {}", home.display());
    if let Some(record) = &record {
        println!("Installed at:      {}", record.installed_at);
    }
    match read_if_present(&home.join(LOG_FILE))? {
        None => println!("Log:               empty, the app has not started with modranth yet"),
        Some(data) => {
            let last_run = last_run::describe(&String::from_utf8_lossy(&data));
            println!(
                "Last run:          {}",
                last_run
                    .as_deref()
                    .unwrap_or("The log names no start of the app.")
            );
            println!("Log:               {}", home.join(LOG_FILE).display());
        }
    }
    app.map(|_| ())
        .map_err(|f| Failure::new(f.code, "The app check failed, see above."))
}

pub fn uninstall(options: &Options) -> Result<(), Failure> {
    let home = &options.home;
    let record = Record::read(home);
    let app = installed_app(options, record.as_ref())?;
    refuse_if_running(app.as_deref())?;
    platform::sweep();
    let mut remove = Vec::new();
    let mut foreign = Vec::new();
    let mut hook_found = false;
    if !platform::HOME_FILES.contains(&HOOK_FILE)
        && let Some(app) = &app
    {
        let hook_path = platform::hook_path(app, home);
        remove.push(temp_path(&hook_path));
        match hook_state(&hook_path, record.as_ref())? {
            HookState::Absent => {}
            HookState::Ours(_) => {
                hook_found = true;
                remove.push(hook_path);
            }
            HookState::Foreign => foreign.push(hook_path),
        }
    }
    let program_path = home.join(PROGRAM_FILE);
    let record_path = home.join(record::FILE);
    for name in platform::HOME_FILES
        .iter()
        .chain(&[BUNDLE_FILE, LOG_FILE, SAFE_START_FILE])
    {
        let path = home.join(name);
        remove.extend([temp_path(&path), path]);
    }
    remove.extend([
        temp_path(&program_path),
        temp_path(&record_path),
        record_path.clone(),
        program_path.clone(),
    ]);
    remove.retain(|path| path.exists());

    let links = record.as_ref().map(|r| &r.links);
    let unlinked = platform::unlink(home, links, options.dry_run)?;
    if remove.is_empty() && unlinked.lines.is_empty() && unlinked.kept.is_none() {
        if let Some(path) = foreign.first() {
            return Err(foreign_hook(path));
        }
        if !options.dry_run {
            let _ = fs::remove_dir(home);
        }
        println!("modranth is not installed. Nothing was changed.");
        return Ok(());
    }
    foreign.extend(unlinked.foreign);
    let say = |line: String| {
        if options.dry_run || options.verbose {
            println!("  {line}");
        }
    };
    if options.dry_run {
        println!("Dry run, nothing is changed. It would delete:");
    }
    unlinked.lines.into_iter().for_each(&say);
    for path in &remove {
        if !options.dry_run {
            if *path == record_path {
                platform::clean_up(links, false).into_iter().for_each(&say);
            }
            if *path == program_path {
                platform::discard(path).at("delete", path)?;
            } else {
                remove_if_present(path)?;
            }
        }
        say(path.display().to_string());
    }
    let mut kept: Vec<String> = unlinked.kept.into_iter().collect();
    if options.dry_run {
        say(format!("{} (when empty)", home.display()));
    } else {
        let _ = fs::remove_dir_all(home.join(update::FOLDER));
        if fs::remove_dir(home).is_ok() {
            say(home.display().to_string());
        } else if home.is_dir() {
            kept.push(format!(
                "Kept {}: it holds files modranth did not create.",
                home.display()
            ));
        }
    }
    platform::clean_up(links, options.dry_run)
        .into_iter()
        .for_each(&say);
    if !options.dry_run {
        println!("modranth is removed.");
    }
    for line in kept {
        println!("{line}");
    }
    if !foreign.is_empty() {
        let kept: Vec<String> = foreign
            .iter()
            .map(|path| {
                format!(
                    "Kept {}: modranth cannot confirm that it placed this file. If you did not put it\n\
                     there yourself, delete it by hand.",
                    path.display()
                )
            })
            .collect();
        return Err(Failure::new(Code::ForeignFile, kept.join("\n")));
    }
    if !options.dry_run {
        println!("{}", platform::closing(app.as_deref(), hook_found));
    }
    Ok(())
}

pub fn safe_start(options: &Options, on: bool) -> Result<(), Failure> {
    let marker = options.home.join(SAFE_START_FILE);
    if options.dry_run {
        println!(
            "Dry run, nothing is changed. It would {} {}",
            if on { "create" } else { "delete" },
            marker.display()
        );
        return Ok(());
    }
    if on {
        fs::create_dir_all(&options.home).at("create", &options.home)?;
        fs::write(&marker, b"").at("create", &marker)?;
        println!("modranth is turned off. From its next start the app runs without it.");
    } else {
        remove_if_present(&marker)?;
        println!("modranth is turned on. From its next start the app runs with it again.");
    }
    Ok(())
}

pub fn ready_to_update(options: &Options) -> Result<String, Failure> {
    let home = &options.home;
    let record = Record::read(home);
    let app = find_app(options, record.as_ref())?;
    if !is_installed(home, &app.path) {
        return Err(not_installed());
    }
    refuse_if_running(Some(&app.path))?;
    Ok(record.map_or_else(|| "0".to_owned(), |r| r.modranth_version))
}

fn is_installed(home: &Path, app: &Path) -> bool {
    let record = Record::read(home);
    record.is_some()
        || [BUNDLE_FILE, PROGRAM_FILE]
            .iter()
            .any(|name| home.join(name).exists())
        || matches!(
            hook_state(&platform::hook_path(app, home), None),
            Ok(HookState::Ours(_))
        )
}

fn own_program() -> Result<&'static [u8], Failure> {
    static PROGRAM: OnceLock<Vec<u8>> = OnceLock::new();
    if let Some(data) = PROGRAM.get() {
        return Ok(data);
    }
    let path = std::env::current_exe().at("find", Path::new("this program"))?;
    let data = fs::read(&path).at("read", &path)?;
    Ok(PROGRAM.get_or_init(|| data))
}

fn find_app(options: &Options, record: Option<&Record>) -> Result<App, Failure> {
    let path = match &options.app {
        Some(path) => path.clone(),
        None => platform::discover_app(record.map(|r| r.app.as_path()))?,
    };
    let path = platform::named_app(&path)?;
    let identity = platform::app_identity(&path);
    if !options.allow_unknown_app && identity.product.as_deref() != Some(PRODUCT_NAME) {
        return Err(Failure::new(
            Code::NotModrinthApp,
            format!(
                "{} is not the Modrinth App (product name: {}).",
                path.display(),
                or_unknown(identity.product.as_deref())
            ),
        ));
    }
    if !options.allow_unknown_app {
        platform::check_place(&path)?;
    }
    Ok(App {
        path,
        version: identity.version,
    })
}

fn installed_app(options: &Options, record: Option<&Record>) -> Result<Option<PathBuf>, Failure> {
    Ok(match (&options.app, record) {
        (Some(app), Some(record)) if !platform::same_path(app, &record.app) => {
            if record.app.exists() {
                return Err(other_install(&record.app));
            }
            Some(app.clone())
        }
        (None, Some(record)) if !record.app.exists() => platform::usual_folders()
            .into_iter()
            .find(|app| {
                let hook = platform::hook_path(app, &options.home);
                matches!(hook_state(&hook, Some(record)), Ok(HookState::Ours(_)))
            })
            .or_else(|| Some(record.app.clone())),
        (_, Some(record)) => Some(record.app.clone()),
        (Some(app), None) => Some(app.clone()),
        (None, None) => platform::discover_app(None).ok(),
    })
}

fn refuse_if_running(app: Option<&Path>) -> Result<(), Failure> {
    let mut told = false;
    loop {
        let running = platform::running(app).at(
            "check for running programs of",
            app.unwrap_or(Path::new(PRODUCT_NAME)),
        )?;
        if running.is_empty() {
            return Ok(());
        }
        if !console::is_interactive() {
            return Err(Failure::new(
                Code::AppRunning,
                "The Modrinth App is running. Close it and run this again. Nothing was changed.",
            ));
        }
        if !told {
            println!("Close the Modrinth App to go on.");
            told = true;
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
}

fn hook_state(path: &Path, record: Option<&Record>) -> Result<HookState, Failure> {
    let Some(data) = read_if_present(path)? else {
        return Ok(HookState::Absent);
    };
    let sha256 = platform::sha256(&data).at("hash", path)?;
    let version = tagged(&data, HOOK_VERSION_TAG, b';');
    let recorded = record.is_some_and(|r| {
        r.hook.sha256 == sha256
            || (platform::same_path(&r.hook.path, path) && platform::architecture(&data).is_none())
    });
    let in_home = platform::HOME_FILES.contains(&HOOK_FILE);
    Ok(if version.is_some() || recorded || in_home {
        HookState::Ours(version)
    } else {
        HookState::Foreign
    })
}

fn foreign_hook(path: &Path) -> Failure {
    Failure::new(
        Code::ForeignFile,
        format!(
            "{} exists already and is not from modranth. It is left alone, nothing was changed.",
            path.display()
        ),
    )
}

fn other_install(folder: &Path) -> Failure {
    Failure::new(
        Code::OtherInstall,
        format!(
            "modranth is installed for the app in {}. Run \"modranth uninstall\" for that one first.",
            folder.display()
        ),
    )
}

fn not_installed() -> Failure {
    Failure::new(
        Code::NotInstalled,
        "modranth is not installed. To install it, run: modranth install",
    )
}

fn tagged(data: &[u8], tag: &str, end: u8) -> Option<String> {
    let start = data.windows(tag.len()).position(|w| w == tag.as_bytes())? + tag.len();
    let value = data[start..].split(|&b| b == end).next()?;
    (value.len() <= 64)
        .then(|| String::from_utf8(value.to_vec()).ok())
        .flatten()
}

fn or_unknown(value: Option<&str>) -> &str {
    value.unwrap_or("unknown")
}

fn now() -> String {
    utc_timestamp(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_millis() as u64),
    )
}
