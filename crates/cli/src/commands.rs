use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::thread;
use std::time::{Duration, Instant};

use hook_core::{
    AI_DOOR_FILE, AI_FOLDER, AI_KEPT_FOLDER, AI_ON_FILE, BUNDLE_FILE, BUNDLE_VERSION_TAG,
    JOBS_FOLDER, LAST_CHECK_FILE, LOG_FILE, NO_AUTO_UPDATE_FILE, PRESET_FILE, PROGRAM_FILE, Preset,
    SAFE_START_FILE, auto_update_is_on, guard, read_preset,
};

use crate::Options;
use crate::auto_update;
use crate::engine::{AppInfo, Done, Health, Reporter, State, Step};
use crate::failure::{Code, Failure, IoContext};
use crate::files::{
    self, read_if_present, remove_if_present, replace_in_use, temp_path, write_atomic, write_temp,
};
use crate::kept::KEPT_FOLDER;
use crate::last_run;
use crate::platform::{self, HOOK_FILE, Links, PRODUCT_NAME, START_HINT};
use crate::record::{self, Placed, Record};
use crate::release::{BUNDLE, HOOKS, VERSION, is_newer};
use crate::report;
use crate::turn::{self, Turn};
use crate::unfinished;
use crate::update;

const HOOK_VERSION_TAG: &str = "modranth-hook-version=";
const RUNNING_CHECK: Duration = Duration::from_millis(500);
const APP_MOVED: &str = "Modranth is installed, but the Modrinth App is in a new place now.";
const RECORD_MISSING: &str =
    "Modranth is installed, but the installation record is missing or damaged.";
pub const LEFT_OUT: &str =
    "Modranth is installed, but the Modrinth App was updated and Modranth could not get back in.";
const PAUSED: &str =
    "Modranth is installed, but it paused itself, because the app did not start properly.";
const AI_FILES: [&str; 3] = [AI_ON_FILE, AI_DOOR_FILE, "socket"];
const APP_UPDATE_LIMIT: Duration = Duration::from_secs(60);

pub enum HookState {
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
    app: AppInfo,
    old: Option<Record>,
    installed: Option<String>,
    library: &'static [u8],
    first_preset: Option<Preset>,
    hook: Part,
    bundle: Part,
    program: Part,
    record: Part,
    links: Links,
}

impl Plan {
    fn new(options: &Options, app: AppInfo) -> Result<Self, Failure> {
        let home = &options.home;
        let old = Record::read(home);
        let libraries: Vec<(&str, &'static [u8])> = HOOKS
            .iter()
            .filter_map(|library| Some((platform::architecture(library)?, *library)))
            .collect();
        if libraries.is_empty() {
            return Err(Failure::new(
                Code::ReleaseFiles,
                "This program is incomplete: the parts to install are not in it. Download it again.",
            ));
        }
        let app_arch = platform::app_architecture(&app.path)?;
        let Some(&(_, library)) = libraries.iter().find(|(arch, _)| Some(*arch) == app_arch) else {
            let known: Vec<&str> = libraries.iter().map(|(arch, _)| *arch).collect();
            return Err(Failure::new(
                Code::Architecture,
                format!(
                    "This program is for {}, the installed app is {}. Nothing was changed.",
                    known.join(" and "),
                    or_unknown(app_arch)
                ),
            ));
        };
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
        let program_path = home.join(PROGRAM_FILE);
        let mut program = Part::file("the Modranth program", &program_path, own_program()?)?;
        if program.action == Action::Keep && !platform::program_is_whole(&program_path) {
            program.action = Action::Replace;
        }
        Ok(Self {
            hook: Part::file("the file that loads Modranth", &hook_path, library)?,
            library,
            bundle: Part::file("the file with the modules", &home.join(BUNDLE_FILE), BUNDLE)?,
            program,
            record: Part::new(
                "the installation record",
                record_action,
                home.join(record::FILE).display().to_string(),
            ),
            links,
            first_preset: (!is_installed(home, &app.path))
                .then(|| options.preset.unwrap_or_default()),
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

    fn loads_in_app(&self) -> bool {
        #[cfg(target_os = "macos")]
        if !self.links.is_app_linked() {
            return false;
        }
        self.hook.action == Action::Keep && self.bundle.action == Action::Keep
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

    fn lines(&self) -> Vec<String> {
        let mut lines: Vec<String> = self.parts().into_iter().map(Part::line).collect();
        for (note, detail) in self.links.notes().iter().chain(self.links.hints()) {
            lines.push(note.clone());
            if !detail.is_empty() {
                lines.push(format!("  {detail}"));
            }
        }
        if let Some(preset) = self.first_preset {
            lines.push(format!("  The starting point is \"{}\".", preset.name()));
        }
        lines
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
            installed_at: hook_core::now(),
            app: self.app.path.clone(),
            app_version: self.app.version.clone(),
            hook: placed(
                &hook_path,
                self.library,
                tagged(self.library, HOOK_VERSION_TAG, b';'),
            )?,
            bundle: placed(
                &bundle_path,
                BUNDLE,
                tagged(BUNDLE, BUNDLE_VERSION_TAG, b'"'),
            )?,
            links: self.links.record(),
        };
        fs::create_dir_all(home).at("create", home)?;
        let last_check = auto_update::begin_change(home)?;
        let Err(mut failure) = self.place(home, &record, &hook_path) else {
            return auto_update::end_change(home, last_check);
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
                    &home.join(PRESET_FILE),
                    &home.join(NO_AUTO_UPDATE_FILE),
                    &home.join(LAST_CHECK_FILE),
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
        if let Some(preset) = self.first_preset {
            write_atomic(&home.join(PRESET_FILE), preset.name().as_bytes())?;
            if self.old.is_none() {
                write_atomic(&home.join(NO_AUTO_UPDATE_FILE), b"")?;
            }
        }
        if self.program.action != Action::Keep {
            platform::place_program(&home.join(PROGRAM_FILE), own_program()?)?;
        }
        let bundle_path = home.join(BUNDLE_FILE);
        let old_bundle = read_if_present(&bundle_path)?;
        let hook_temp = (self.hook.action != Action::Keep)
            .then(|| write_temp(hook_path, self.library))
            .transpose()?;
        let bundle = if self.bundle.action == Action::Keep {
            Ok(())
        } else {
            write_atomic(&bundle_path, BUNDLE)
        };
        let written = bundle
            .and_then(|()| record.write(home))
            .and_then(|()| match &hook_temp {
                Some(temp) => replace_in_use(temp, hook_path),
                None => Ok(()),
            });
        if written.is_err() {
            if let Some(temp) = &hook_temp {
                let _ = fs::remove_file(temp);
            }
            if let Some(old) = &self.old {
                let _ = old.write(home);
                if let Some(data) = old_bundle {
                    let _ = write_atomic(&bundle_path, &data);
                }
            }
        }
        written?;
        self.links.apply()
    }
}

pub fn install(options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
    if let Some(done) = dry_run_unread(options)? {
        return Ok(done);
    }
    let (plan, _turn) = prepare(options, reporter)?;
    if let Some(done) = unchanged(options, &plan) {
        return Ok(done);
    }
    apply(options, &plan, reporter)?;
    let complete = plan.faults().is_empty();
    let mut done = Done::new(match &plan.installed {
        None => format!("Modranth {VERSION} is installed."),
        Some(old) if is_newer(VERSION, old) => {
            format!("Modranth was updated from {old} to {VERSION}.")
        }
        Some(_) if complete => format!("Modranth {VERSION} is already installed and complete."),
        Some(_) => format!("Modranth {VERSION} is installed again."),
    });
    if !complete {
        done.hints.push(START_HINT.to_owned());
    }
    if plan.installed.is_none() {
        done.notes.push(platform::LATER_NOTE.to_owned());
        done.hints
            .push("In the app, the Modranth button is above the settings gear.".to_owned());
        done.hints.push(
            "The app tells you about a new version. To install it by itself: modranth auto-update on"
                .to_owned(),
        );
        done.hints
            .extend(platform::LATER_HINTS.iter().map(|&hint| hint.to_owned()));
    }
    if options.preset.is_some() && plan.first_preset.is_none() {
        done.notes.push(
            "The starting point is chosen only at the first install, so it was not changed."
                .to_owned(),
        );
    }
    add_closing_notes(&mut done, options, &plan);
    Ok(done)
}

pub fn repair(options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
    let app = app_path(options, Record::read(&options.home).as_ref())?;
    if !is_installed(&options.home, &app) {
        return Err(not_installed());
    }
    if let Some(done) = dry_run_unread(options)? {
        return Ok(done);
    }
    let (plan, turn) = prepare(options, reporter)?;
    if !is_installed(&options.home, &plan.app.path) {
        return Err(not_installed());
    }
    if plan.installed_is_older() {
        drop(turn);
        return install(options, reporter);
    }
    if let Some(done) = unchanged(options, &plan) {
        return Ok(done);
    }
    let was_paused = guard::is_paused(&options.home);
    apply(options, &plan, reporter)?;
    let mut repaired: Vec<&str> = plan
        .parts()
        .into_iter()
        .filter(|part| part.action != Action::Keep)
        .map(|part| part.name)
        .collect();
    if remove_if_present(&options.home.join(SAFE_START_FILE))? {
        repaired.push("the start with Modranth (it was turned off)");
    }
    if was_paused {
        repaired.push("the start with Modranth (it had paused itself)");
    }
    let mut done;
    if repaired.is_empty() {
        done = Done::new("Everything is in place, nothing had to be repaired.");
        done.unchanged = true;
    } else {
        done = Done::new("Modranth is repaired.");
        done.notes
            .push(format!("Repaired: {}.", repaired.join(", ")));
        done.hints.push(START_HINT.to_owned());
    }
    add_closing_notes(&mut done, options, &plan);
    Ok(done)
}

pub fn place_while_running(options: &Options) -> Result<(), Failure> {
    let app = find_app(options, None)?;
    platform::check_policy()?;
    settle(&options.home, &app.path);
    let plan = Plan::new(options, app)?;
    if plan.installed_is_newer() {
        return Ok(());
    }
    platform::sweep();
    plan.apply(&options.home)
}

fn prepare(
    options: &Options,
    reporter: &mut dyn Reporter,
) -> Result<(Plan, Option<Turn>), Failure> {
    reporter.step(Step::Checking);
    let (app, turn) = loop {
        let app = find_closed_app(options, Record::read(&options.home).as_ref(), reporter)?;
        if let Some(turn) = take_turn(options, Some(&app.path), reporter)? {
            break (app, turn);
        }
    };
    platform::check_policy()?;
    if !options.dry_run {
        settle(&options.home, &app.path);
    }
    Ok((Plan::new(options, app)?, turn))
}

pub fn settle(home: &Path, app: &Path) {
    files::settle(&platform::hook_path(app, home));
    files::settle(&home.join(PROGRAM_FILE));
}

fn take_turn(
    options: &Options,
    app: Option<&Path>,
    reporter: &dyn Reporter,
) -> Result<Option<Option<Turn>>, Failure> {
    let turn = if options.dry_run {
        None
    } else {
        turn::take(&options.home, &|| reporter.cancelled())?
    };
    if reporter.cancelled() {
        return Err(cancelled());
    }
    Ok(running(app)?.is_empty().then_some(turn))
}

fn running(app: Option<&Path>) -> Result<Vec<u32>, Failure> {
    platform::running(app).at(
        "check for running programs of",
        app.unwrap_or(Path::new(PRODUCT_NAME)),
    )
}

fn apply(options: &Options, plan: &Plan, reporter: &mut dyn Reporter) -> Result<(), Failure> {
    reporter.step(Step::Placing);
    platform::sweep();
    plan.apply(&options.home)?;
    remove_if_present(&options.home.join(guard::GUARD_FILE)).map(|_| ())
}

fn dry_run_unread(options: &Options) -> Result<Option<Done>, Failure> {
    if !options.dry_run {
        return Ok(None);
    }
    let record = Record::read(&options.home);
    let path = app_path(options, record.as_ref())?;
    if !is_unread(options, record.as_ref(), &path) {
        return Ok(None);
    }
    let mut done = Done::new("Dry run, nothing is changed. It would use this AppImage:");
    done.notes.push(report::app_only(&identify(path)));
    done.hints.push(
        "Only the running file tells its version. For the full list, name it with --app <file>."
            .to_owned(),
    );
    Ok(Some(done))
}

fn unchanged(options: &Options, plan: &Plan) -> Option<Done> {
    if plan.installed_is_newer() {
        let mut done = Done::new(format!(
            "Modranth {} is installed, this program is the older {VERSION}. Nothing was changed.",
            or_unknown(plan.installed.as_deref())
        ));
        done.hints.push(
            "To repair or update it, use the installed one: type modranth in a new terminal."
                .to_owned(),
        );
        return Some(done);
    }
    options.dry_run.then(|| Done {
        headline: "Dry run, nothing is changed. It would:".to_owned(),
        notes: plan.lines(),
        ..Done::default()
    })
}

fn add_closing_notes(done: &mut Done, options: &Options, plan: &Plan) {
    if is_turned_off(&options.home) {
        done.hints.push(
            "Modranth is turned off, so the app starts without it. To turn it on again: modranth safe-start off"
                .to_owned(),
        );
    }
    if options.verbose {
        done.notes.extend(plan.lines());
        return;
    }
    let texts = |notes: &[(String, String)]| -> Vec<String> {
        notes.iter().map(|(note, _)| note.clone()).collect()
    };
    done.notes.extend(texts(plan.links.notes()));
    done.hints.extend(texts(plan.links.hints()));
}

pub fn state(options: &Options) -> State {
    let record = Record::read(&options.home);
    let app = look_at_app(options, record.as_ref());
    state_of(options, record.as_ref(), app)
}

pub fn state_of(
    options: &Options,
    record: Option<&Record>,
    app: Result<AppInfo, Failure>,
) -> State {
    let home = &options.home;
    let turned_off = is_turned_off(home);
    let auto_update = auto_update_is_on(home);
    let preset = read_preset(home).unwrap_or_default();
    let installed = installed_version(home, record);
    let app = match app {
        Ok(app) => app,
        Err(failure) => {
            let mut apps = Vec::new();
            if options.app.is_none() && failure.code == Code::AppNotFound {
                apps = platform::found_apps().into_iter().map(identify).collect();
            } else if failure.code == Code::Io
                && let Ok(path) = app_path(options, record)
            {
                apps.push(AppInfo {
                    path,
                    version: None,
                });
            }
            let app_running = matches!(&apps[..], [app] if platform::is_open_here(&app.path));
            let (health, detail) = if apps.len() > 1 {
                (
                    Health::SeveralApps,
                    "There is more than one Modrinth App on this computer. Choose the one to use with Modranth."
                        .to_owned(),
                )
            } else if failure.code != Code::AppNotFound || options.app.is_some() {
                (Health::NoApp, first_line(&failure))
            } else if installed.is_some() {
                (
                    Health::NoApp,
                    "Modranth is installed, but the Modrinth App was not found.".to_owned(),
                )
            } else {
                (
                    Health::NoApp,
                    "The Modrinth App was not found. Install it first, then start this again."
                        .to_owned(),
                )
            };
            return State {
                health,
                apps,
                app_running,
                installed,
                turned_off,
                auto_update,
                preset,
                detail,
                cannot_load: false,
            };
        }
    };
    let app_running = platform::is_open_here(&app.path);
    let apps = vec![app.clone()];
    let is_unread = is_unread(options, record, &app.path);
    let mut cannot_load = false;
    let (health, installed, detail) = if !is_installed(home, &app.path) {
        let detail = "Modranth is not installed.".to_owned();
        (Health::Absent, None, detail)
    } else if is_unread {
        let detail = record.map_or(RECORD_MISSING, |_| APP_MOVED).to_owned();
        (Health::Broken, installed, detail)
    } else {
        match Plan::new(options, app) {
            Err(failure) => {
                cannot_load = failure.code != Code::Io;
                (Health::Broken, installed, first_line(&failure))
            }
            Ok(plan) => {
                let (health, detail) = judge(home, &plan, turned_off, app_running);
                cannot_load =
                    health == Health::Broken && (guard::is_paused(home) || !plan.loads_in_app());
                (health, plan.installed.or(installed), detail)
            }
        }
    };
    State {
        health,
        apps,
        app_running,
        installed,
        turned_off,
        auto_update: auto_update && health != Health::Absent,
        preset,
        detail,
        cannot_load,
    }
}

fn judge(home: &Path, plan: &Plan, turned_off: bool, app_running: bool) -> (Health, String) {
    let installed = or_unknown(plan.installed.as_deref());
    if plan.installed_is_newer() {
        return (
            Health::Newer,
            format!("Modranth {installed} is installed, newer than this program ({VERSION})."),
        );
    }
    if plan.installed_is_older() {
        return (
            Health::Older,
            format!("Modranth {installed} is installed and can be updated to {VERSION}."),
        );
    }
    let moved = plan
        .old
        .as_ref()
        .is_some_and(|old| !platform::same_path(&old.app, &plan.app.path));
    if moved {
        return (Health::Broken, APP_MOVED.to_owned());
    }
    #[cfg(target_os = "macos")]
    if plan.links.is_left_out() {
        return (Health::Broken, LEFT_OUT.to_owned());
    }
    let faults = plan.faults();
    if let Some(first) = faults.first() {
        let more = match faults.len() {
            1 => String::new(),
            count => format!(" (and {} more)", count - 1),
        };
        return (
            Health::Broken,
            format!("Modranth is installed, but {first}{more}."),
        );
    }
    if turned_off {
        return (
            Health::Good,
            "Modranth is installed, but turned off: the app starts without it.".to_owned(),
        );
    }
    if guard::is_paused(home) {
        return (Health::Broken, PAUSED.to_owned());
    }
    let since = plan.old.as_ref().map_or("", |old| &old.installed_at);
    let log = fs::read(home.join(LOG_FILE)).unwrap_or_default();
    match last_run::loaded_since(&String::from_utf8_lossy(&log), since) {
        Some(true) => (
            Health::Good,
            "Modranth is installed and working.".to_owned(),
        ),
        Some(false) if !app_running => (
            Health::NotLoaded,
            "Modranth is installed, but the last start of the app did not load it.".to_owned(),
        ),
        Some(false) | None => (
            Health::Good,
            "Modranth is installed. Start the Modrinth App once to check it.".to_owned(),
        ),
    }
}

pub fn uninstall(options: &Options, reporter: &mut dyn Reporter) -> Result<Done, Failure> {
    let home = &options.home;
    reporter.step(Step::Checking);
    let app = installed_app(options, Record::read(home).as_ref())?;
    let _turn = loop {
        wait_until_closed(options, app.as_deref(), reporter)?;
        if let Some(turn) = take_turn(options, app.as_deref(), reporter)? {
            break turn;
        }
    };
    let record = Record::read(home);
    reporter.step(Step::Removing);
    if !options.dry_run {
        platform::sweep();
    }
    let mut files = Vec::new();
    let mut foreign = Vec::new();
    let mut hook_found = false;
    if !platform::HOME_FILES.contains(&HOOK_FILE)
        && let Some(app) = &app
    {
        let hook_path = platform::hook_path(app, home);
        if is_folder(&hook_path) {
            files.push(hook_path.clone());
        } else {
            match hook_state(&hook_path, record.as_ref())? {
                HookState::Absent => {}
                HookState::Ours(_) => {
                    hook_found = true;
                    files.push(hook_path.clone());
                }
                HookState::Foreign => foreign.push(hook_path.clone()),
            }
        }
        files.push(temp_path(&hook_path));
        files.extend(files::asides(&hook_path));
    }
    let program_path = home.join(PROGRAM_FILE);
    let record_path = home.join(record::FILE);
    for name in platform::HOME_FILES.iter().chain(&[
        BUNDLE_FILE,
        LOG_FILE,
        SAFE_START_FILE,
        NO_AUTO_UPDATE_FILE,
        PRESET_FILE,
        LAST_CHECK_FILE,
        guard::GUARD_FILE,
        unfinished::FILE,
    ]) {
        let path = home.join(name);
        files.extend([temp_path(&path), path]);
    }
    let ai_folder = home.join(AI_FOLDER);
    files.extend(AI_FILES.map(|name| ai_folder.join(name)));
    let jobs_folder = home.join(JOBS_FOLDER);
    files.extend(files::all_in(&jobs_folder));
    let ai_copies = ai_folder.join(AI_KEPT_FOLDER);
    files.extend([temp_path(&program_path), temp_path(&record_path)]);
    let mut last_files = vec![record_path.clone()];
    last_files.extend(files::asides(&program_path));
    last_files.push(program_path.clone());
    let mut folders = Vec::new();
    for list in [&mut files, &mut last_files] {
        list.retain(|path| path.symlink_metadata().is_ok());
        folders.extend(list.extract_if(.., |path| is_folder(path)));
    }

    let links = record.as_ref().map(|r| &r.links);
    let mut unlinked = platform::unlink(home, links, true)?;
    let taken_out = platform::take_out(app.as_deref(), home, options.dry_run)?;
    let kept_folder = home.join(KEPT_FOLDER);
    let is_absent = files.is_empty()
        && !kept_folder.exists()
        && last_files.is_empty()
        && folders.is_empty()
        && [&unlinked, &taken_out]
            .iter()
            .all(|part| part.lines.is_empty() && part.kept.is_none());
    if is_absent {
        if let Some(path) = foreign.first() {
            return Err(foreign_hook(path));
        }
        if !options.dry_run && turn::remove_home(home) {
            platform::clean_up(links, false);
        }
        return Ok(Done::new("Modranth is not installed. Nothing was changed."));
    }
    let app = taken_out.app.or(app);
    let mut done = Done::new(if options.dry_run {
        "Dry run, nothing is changed. It would delete:"
    } else {
        "Modranth is removed."
    });
    let mut say = |line: String| {
        if options.dry_run || options.verbose {
            done.notes.push(format!("  {line}"));
        }
    };
    taken_out.lines.into_iter().for_each(&mut say);
    #[cfg(unix)]
    if !options.dry_run {
        hook_core::remove_door(home);
    }
    for path in &files {
        if !options.dry_run && !path.starts_with(&jobs_folder) {
            remove_if_present(path)?;
        }
        say(path.display().to_string());
    }
    if kept_folder.exists() {
        say(kept_folder.display().to_string());
    }
    if !options.dry_run {
        let _ = fs::remove_dir_all(&kept_folder);
        let _ = fs::remove_dir(&ai_copies);
        let _ = fs::remove_dir(&ai_folder);
        files::remove_busy(&jobs_folder);
        unlinked = platform::unlink(home, links, false)?;
    }
    unlinked.lines.into_iter().for_each(&mut say);
    for path in &last_files {
        if !options.dry_run {
            if *path == record_path {
                platform::clean_up(links, false)
                    .into_iter()
                    .for_each(&mut say);
                remove_if_present(path)?;
            } else {
                platform::discard(path).at("delete", path)?;
            }
        }
        say(path.display().to_string());
    }
    foreign.extend(unlinked.foreign);
    let mut kept: Vec<String> = taken_out.kept.into_iter().chain(unlinked.kept).collect();
    kept.extend(folders.iter().map(|path| {
        format!(
            "Kept {}: it is a folder where Modranth would have a file.",
            path.display()
        )
    }));
    if options.dry_run {
        say(format!("{} (when empty)", home.display()));
    } else {
        update::remove_downloads(home);
        if turn::remove_home(home) {
            say(home.display().to_string());
        } else if ai_copies.is_dir() {
            kept.push(format!(
                "Kept {}: copies of mods an AI removed that are not from Modrinth. Delete the folder if you don't need them.",
                ai_copies.display()
            ));
        } else if !taken_out.keeps_original
            && fs::read_dir(home).is_ok_and(|mut items| {
                items.any(|item| item.is_ok_and(|item| item.file_name() != turn::FILE))
            })
        {
            kept.push(format!(
                "Kept {}: it holds files Modranth did not create.",
                home.display()
            ));
        }
    }
    platform::clean_up(links, options.dry_run)
        .into_iter()
        .for_each(&mut say);
    done.notes.extend(kept);
    if !foreign.is_empty() {
        let kept = foreign.iter().map(|path| {
            format!(
                "Kept {}: Modranth cannot confirm that it placed this file. If you did not put it\n\
                 there yourself, delete it by hand.",
                path.display()
            )
        });
        done.notes.extend(kept);
        return Err(Failure::new(Code::ForeignFile, done.to_string()));
    }
    if !options.dry_run {
        platform::add_closing(&mut done, app.as_deref(), hook_found);
    }
    Ok(done)
}

fn is_folder(path: &Path) -> bool {
    path.symlink_metadata().is_ok_and(|found| found.is_dir())
}

pub fn turn(options: &Options, on: bool) -> Result<Done, Failure> {
    let said = if on {
        "Modranth is turned on. From its next start the app runs with it again."
    } else {
        "Modranth is turned off. From its next start the app runs without it."
    };
    set_marker(options, SAFE_START_FILE, !on, said)
}

pub fn turn_auto_update(options: &Options, on: bool) -> Result<Done, Failure> {
    let said = if on {
        "Modranth installs new versions by itself from now on."
    } else {
        "Modranth no longer installs new versions by itself."
    };
    let mut done = set_marker(options, NO_AUTO_UPDATE_FILE, !on, said)?;
    if !on {
        done.hints.push(
            "The app still tells you about a new version. To install it: modranth update"
                .to_owned(),
        );
    }
    Ok(done)
}

fn set_marker(options: &Options, file: &str, wanted: bool, said: &str) -> Result<Done, Failure> {
    let marker = options.home.join(file);
    if options.dry_run {
        return Ok(Done::new(format!(
            "Dry run, nothing is changed. It would {} {}",
            if wanted { "create" } else { "delete" },
            marker.display()
        )));
    }
    if wanted {
        fs::create_dir_all(&options.home).at("create", &options.home)?;
        fs::write(&marker, b"").at("create", &marker)?;
    } else {
        remove_if_present(&marker)?;
    }
    Ok(Done::new(said))
}

pub fn start_app(options: &Options) -> Result<(), Failure> {
    let app = app_path(options, Record::read(&options.home).as_ref())?;
    platform::start_app(&app, &options.home)
}

pub fn is_replaced(options: &Options) -> bool {
    Record::read(&options.home).is_some_and(|record| is_newer(&record.modranth_version, VERSION))
}

pub fn open_installed(options: &Options) -> Result<(), Failure> {
    let program = options.home.join(PROGRAM_FILE);
    let mut command = platform::window_command(&program);
    if options.allow_unknown_app {
        command.arg("--allow-unknown-app");
    }
    command
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(drop)
        .at("start", &program)
}

pub fn find_installed_app(options: &Options, reporter: &mut dyn Reporter) -> Result<(), Failure> {
    let record = Record::read(&options.home);
    let app = look_at_app(options, record.as_ref())?;
    if !is_installed(&options.home, &app.path) {
        return Err(not_installed());
    }
    if is_unread(options, record.as_ref(), &app.path) {
        if !options.dry_run {
            find_closed_app(options, record.as_ref(), reporter)?;
        }
    } else if wait_until_closed(options, Some(&app.path), reporter)? {
        find_updated_app(options, record.as_ref(), reporter)?;
    }
    Ok(())
}

pub fn is_turned_off(home: &Path) -> bool {
    home.join(SAFE_START_FILE).exists()
}

fn installed_version(home: &Path, record: Option<&Record>) -> Option<String> {
    record.map(|r| r.modranth_version.clone()).or_else(|| {
        let bundle = fs::read(home.join(BUNDLE_FILE)).ok()?;
        tagged(&bundle, BUNDLE_VERSION_TAG, b'"')
    })
}

fn first_line(failure: &Failure) -> String {
    failure
        .message
        .lines()
        .next()
        .unwrap_or_default()
        .to_owned()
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

#[cfg(test)]
pub use crate::tests::own_program;

#[cfg(not(test))]
pub fn own_program() -> Result<&'static [u8], Failure> {
    static PROGRAM: std::sync::OnceLock<Vec<u8>> = std::sync::OnceLock::new();
    if let Some(data) = PROGRAM.get() {
        return Ok(data);
    }
    let path = std::env::current_exe().at("find", Path::new("this program"))?;
    let data = fs::read(&path).at("read", &path)?;
    platform::remember_own_program();
    Ok(PROGRAM.get_or_init(|| data))
}

fn app_path(options: &Options, record: Option<&Record>) -> Result<PathBuf, Failure> {
    let path = match &options.app {
        Some(path) => path.clone(),
        None => platform::discover_app(record.map(|r| r.app.as_path()))?,
    };
    platform::named_app(&path)
}

fn identify(path: PathBuf) -> AppInfo {
    let version = if platform::runs_to_tell_version(&path) {
        None
    } else {
        platform::app_identity(&path)
            .ok()
            .and_then(|app| app.version)
    };
    AppInfo { path, version }
}

fn is_unread(options: &Options, record: Option<&Record>, app: &Path) -> bool {
    let is_known =
        options.app.is_some() || record.is_some_and(|r| platform::same_path(&r.app, app));
    !is_known && platform::runs_to_tell_version(app)
}

pub fn look_at_app(options: &Options, record: Option<&Record>) -> Result<AppInfo, Failure> {
    let path = app_path(options, record)?;
    if is_unread(options, record, &path) {
        return Ok(identify(path));
    }
    checked_app(options, path)
}

fn find_app(options: &Options, record: Option<&Record>) -> Result<AppInfo, Failure> {
    checked_app(options, app_path(options, record)?)
}

fn checked_app(options: &Options, path: PathBuf) -> Result<AppInfo, Failure> {
    if let Some(record) = Record::read(&options.home)
        && record.app_version.is_some()
        && platform::same_path(&record.app, &path)
        && platform::is_unchanged_image(&path, &record.links)
    {
        return Ok(AppInfo {
            path,
            version: record.app_version,
        });
    }
    let identity = platform::app_identity(&path)?;
    if !options.allow_unknown_app && identity.product.as_deref() != Some(PRODUCT_NAME) {
        let product = identity
            .product
            .map_or_else(String::new, |name| format!(" (product name: {name})"));
        return Err(Failure::new(
            Code::NotModrinthApp,
            format!("{} is not the Modrinth App{product}.", path.display()),
        ));
    }
    if !options.allow_unknown_app {
        platform::check_place(&path)?;
    }
    Ok(AppInfo {
        path,
        version: identity.version,
    })
}

fn find_closed_app(
    options: &Options,
    record: Option<&Record>,
    reporter: &mut dyn Reporter,
) -> Result<AppInfo, Failure> {
    let app = find_app(options, record)?;
    if wait_until_closed(options, Some(&app.path), reporter)? {
        return find_updated_app(options, record, reporter);
    }
    Ok(app)
}

fn find_updated_app(
    options: &Options,
    record: Option<&Record>,
    reporter: &mut dyn Reporter,
) -> Result<AppInfo, Failure> {
    let end = Instant::now() + APP_UPDATE_LIMIT;
    loop {
        match find_app(options, record) {
            Err(failure)
                if matches!(failure.code, Code::AppNotFound | Code::NotModrinthApp)
                    && Instant::now() < end =>
            {
                if reporter.cancelled() {
                    return Err(cancelled());
                }
                thread::sleep(RUNNING_CHECK);
            }
            Ok(app) => {
                wait_until_closed(options, Some(&app.path), reporter)?;
                return Ok(app);
            }
            Err(failure) => return Err(failure),
        }
    }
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

fn wait_until_closed(
    options: &Options,
    app: Option<&Path>,
    reporter: &mut dyn Reporter,
) -> Result<bool, Failure> {
    let mut waited = false;
    loop {
        if reporter.cancelled() {
            return Err(cancelled());
        }
        if running(app)?.is_empty() {
            if waited {
                reporter.step(Step::Checking);
            }
            return Ok(waited);
        }
        if !options.wait_for_app {
            return Err(Failure::new(
                Code::AppRunning,
                "The Modrinth App is running. Close it and try again. Nothing was changed.",
            ));
        }
        if !waited {
            reporter.step(Step::WaitingForApp);
            waited = true;
        }
        thread::sleep(RUNNING_CHECK);
    }
}

pub fn hook_state(path: &Path, record: Option<&Record>) -> Result<HookState, Failure> {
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
            "{} exists already and is not from Modranth. It is left alone, nothing was changed.",
            path.display()
        ),
    )
}

fn other_install(folder: &Path) -> Failure {
    Failure::new(
        Code::OtherInstall,
        format!(
            "Modranth is installed for the Modrinth App in {}. Uninstall it first, then install it again.",
            folder.display()
        ),
    )
    .with_hint("To uninstall it, run: modranth uninstall")
}

pub fn cancelled() -> Failure {
    Failure::new(Code::Cancelled, "Cancelled. Nothing was changed.")
}

fn not_installed() -> Failure {
    Failure::new(Code::NotInstalled, "Modranth is not installed.")
        .with_hint("To install it, run: modranth install")
}

pub fn tagged(data: &[u8], tag: &str, end: u8) -> Option<String> {
    let start = data.windows(tag.len()).position(|w| w == tag.as_bytes())? + tag.len();
    let value = data[start..].split(|&b| b == end).next()?;
    (value.len() <= 64)
        .then(|| String::from_utf8(value.to_vec()).ok())
        .flatten()
}

pub fn or_unknown(value: Option<&str>) -> &str {
    value.unwrap_or("unknown")
}
