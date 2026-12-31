use std::fs::{self, File};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use hook_core::{PROGRAM_BUNDLE, guard};
use serde_json::{Value, json};

use super::{BINARY, HOOK_FILE, bundle, found_apps, info, macho, running, window_command};
use crate::Options;
use crate::commands::{Action, Part, is_turned_off};
use crate::failure::{Code, Failure, IoContext};
use crate::platform::{PROGRAM_FILE, Unlinked, hidden_command};
use crate::record::Record;
use crate::turn::{self, Turn};

const CONTENTS: &str = "Contents";
const STAGE: &str = "stage";
const ASIDE: &str = "aside";
const NOT_FOUND: &str = "The app was not found. If you moved or renamed it, replace it with the one kept here.\n\
     If you deleted it, delete the one kept here too.";
const OTHER_VERSION: &str = "Your app has another version than the one kept here. Install the app again from\n\
     modrinth.com/app, then delete the one kept here.";
const STOCK: &str = "stock";
const ORIGINAL: &str = "Modrinth App.app";
const VERSION: &str = "CFBundleShortVersionString";
const SIGNED_BY_MODRINTH: &str =
    "-R=anchor apple generic and certificate leaf[subject.OU] = \"Z5TMMV8YYS\"";
const STABLE_IDENTITY: &str = "=designated => identifier \"ModrinthApp\"";
const OTHER_DISK_HELP: &str = "The Modrinth App is on another disk. Move it to Applications and try again.\nNothing was changed.";
const TURN_LIMIT: Duration = Duration::from_secs(30);
const QUARANTINE: &str = "com.apple.quarantine";
const APPROVED_BY_USER: u32 = 0x40;
const KEEP_IN_SIGNATURE: &str = "--preserve-metadata=identifier,entitlements,flags,runtime";

#[derive(Clone, Copy, PartialEq)]
enum Linked {
    No,
    Yes,
    Damaged,
    ByAnotherUser,
}

pub struct Links {
    app: PathBuf,
    home: PathBuf,
    library: PathBuf,
    part: Part,
    unfinished: Option<Part>,
}

impl Links {
    pub fn plan(
        app: &Path,
        home: &Path,
        hook: &Path,
        _old: Option<&Value>,
    ) -> Result<Self, Failure> {
        let action = match linked(app, hook)? {
            Linked::Yes => Action::Keep,
            Linked::No if !was_opened(app) => {
                return Err(Failure::new(
                    Code::NotModrinthApp,
                    "macOS has not checked the Modrinth App yet. Start it once, close it, and try again.",
                ));
            }
            Linked::No if is_genuine(app)? => Action::Place,
            Linked::Damaged if has_stock_of(app, home)? => Action::Replace,
            Linked::ByAnotherUser => {
                return Err(Failure::new(
                    Code::OtherInstall,
                    "Another user of this Mac has installed Modranth in this Modrinth App. Nothing was changed.",
                ));
            }
            Linked::No | Linked::Damaged => {
                return Err(Failure::new(
                    Code::NotModrinthApp,
                    "This Modrinth App was changed by another program. Nothing was changed.\n\
                     Install it again from modrinth.com/app, start it once, and try again.",
                ));
            }
        };
        let unfinished = home.join(STAGE).exists().then(|| {
            Part::new(
                "the original of the Modrinth App",
                Action::Place,
                home.join(STOCK).display().to_string(),
            )
        });
        Ok(Self {
            unfinished,
            app: app.to_path_buf(),
            home: home.to_path_buf(),
            library: hook.to_path_buf(),
            part: Part::new(
                "the link in the Modrinth App",
                action,
                app.join(BINARY).display().to_string(),
            ),
        })
    }

    pub fn parts(&self) -> Vec<&Part> {
        [&self.part].into_iter().chain(&self.unfinished).collect()
    }

    pub fn notes(&self) -> &[(String, String)] {
        &[]
    }

    pub fn hints(&self) -> &[(String, String)] {
        &[]
    }

    pub fn is_app_linked(&self) -> bool {
        self.part.action == Action::Keep
    }

    pub fn is_left_out(&self) -> bool {
        self.part.action == Action::Place && self.unfinished.is_none()
    }

    pub fn record(&self) -> Value {
        json!({ "app": self.app.to_string_lossy() })
    }

    pub fn apply(&self) -> Result<(), Failure> {
        match self.part.action {
            Action::Keep => rescue_stock(&self.home),
            Action::Place => link(&self.app, &self.app, &self.home, &self.library),
            Action::Replace => link(&self.home.join(STOCK), &self.app, &self.home, &self.library),
        }
    }

    pub fn roll_back(&self, home: &Path, files: &[&Path]) -> bool {
        if self.part.action != Action::Place {
            return false;
        }
        for path in files {
            let _ = fs::remove_file(path);
        }
        let _ = fs::remove_dir_all(home.join(PROGRAM_BUNDLE));
        let stage = home.join(STAGE);
        if is_genuine(&stage).is_ok_and(|genuine| !genuine) {
            let _ = fs::remove_dir_all(&stage);
        }
        let _ = fs::remove_dir(home);
        !stage.exists() && files.iter().all(|path| !path.exists())
    }
}

pub fn app_updated(options: &Options) -> Result<(), Failure> {
    link_updated(options).inspect_err(|failure| {
        let home = &options.home;
        let text = failure.message.replace('\n', " ");
        hook_core::log_step(Some(home), "modranth", &format!("app_updated {text}"));
        let _ = window_command(&home.join(PROGRAM_FILE)).status();
    })
}

fn link_updated(options: &Options) -> Result<(), Failure> {
    let home = &options.home;
    let Some(_turn) = turn_in_time(home)? else {
        return Err(Failure::new(
            Code::Io,
            "Another Modranth is still at work. Nothing was changed.",
        ));
    };
    let Some(record) = Record::read(home) else {
        return Ok(());
    };
    let library = home.join(HOOK_FILE);
    if library.is_file() && linked(&record.app, &library)? == Linked::No {
        if !is_genuine(&record.app)? {
            return Err(Failure::new(
                Code::NotModrinthApp,
                "The new version is not signed by Modrinth.",
            ));
        }
        link(&record.app, &record.app, home, &library)?;
    }
    Ok(())
}

fn turn_in_time(home: &Path) -> Result<Option<Turn>, Failure> {
    let end = Instant::now() + TURN_LIMIT;
    turn::take(home, &|| Instant::now() >= end)
}

pub fn finish_move(home: &Path) {
    let aside = home.join(ASIDE);
    if !aside.exists() {
        return;
    }
    let Ok(Some(_turn)) = turn_in_time(home) else {
        return;
    };
    if !aside.exists() {
        return;
    }
    let stage = home.join(STAGE);
    match Record::read(home) {
        Some(record) if !record.app.exists() => {
            let _ = fs::rename(&aside, &record.app);
        }
        _ if !stage.exists() => {
            let _ = fs::rename(&aside, &stage);
        }
        _ => {}
    }
}

pub fn take_out(app: Option<&Path>, home: &Path, dry_run: bool) -> Result<Unlinked, Failure> {
    let mut done = Unlinked::default();
    if !dry_run {
        rescue_stock(home)?;
    }
    let library = home.join(HOOK_FILE);
    let mut linked_app = None;
    let mut is_stock_again = false;
    for place in places(app) {
        match linked(&place, &library) {
            Ok(Linked::Yes | Linked::Damaged) => {
                linked_app = Some(place);
                break;
            }
            Ok(state) if app == Some(&*place) => {
                is_stock_again = state == Linked::No && is_genuine(&place)?;
                done.app = Some(place);
            }
            Ok(_) | Err(_) => {}
        }
    }
    let stock = home.join(STOCK);
    let original = home.join(ORIGINAL);
    let why = match &linked_app {
        Some(app) => {
            if !running(Some(app))
                .at("check for running programs of", app)?
                .is_empty()
            {
                return Err(Failure::new(
                    Code::AppRunning,
                    "The Modrinth App is running. Close it and try again. Nothing was changed.",
                ));
            }
            let fits = has_stock_of(app, home)?;
            if fits {
                if !dry_run {
                    exchange(&stock, app, home)?;
                }
                done.lines.push(format!("the link in {}", app.display()));
            }
            (!fits).then_some(OTHER_VERSION)
        }
        None if is_stock_again => None,
        None if done.app.is_some() => Some(OTHER_VERSION),
        None => Some(NOT_FOUND),
    };
    let is_linked = linked_app.is_some();
    if is_linked {
        done.app = linked_app;
    }
    if let Some(why) = why {
        let has_stock = stock.exists() && is_genuine(&stock)?;
        if has_stock && !dry_run {
            bundle::remove(&original)?;
            fs::rename(&stock, &original).at("write", &original)?;
        }
        if has_stock || original.exists() {
            done.keeps_original = true;
            done.kept = Some(format!(
                "Modranth could not put the original Modrinth App back. It is kept here:\n  {}\n\
                 To get there: in the Finder open the menu Go, then Go to Folder, and paste this line.\n{why}",
                original.display()
            ));
        } else if let Some(app) = done.app.as_ref().filter(|_| is_linked) {
            done.kept = Some(format!(
                "The original of {} is not there any more, so the app keeps an empty link that does nothing.\n\
                 To get the original back, install the app again from modrinth.com/app.",
                app.display()
            ));
        }
    }
    let mut unneeded = vec![home.join(STAGE)];
    unneeded.extend(bundle::leftovers(home));
    if !done.keeps_original {
        unneeded.push(stock);
        if why.is_none() {
            unneeded.push(original);
        }
    }
    for folder in unneeded {
        if folder.exists() {
            if !dry_run {
                fs::remove_dir_all(&folder).at("delete", &folder)?;
            }
            done.lines.push(folder.display().to_string());
        }
    }
    Ok(done)
}

fn places(app: Option<&Path>) -> Vec<PathBuf> {
    let known_to_spotlight = hidden_command("/usr/bin/mdfind")
        .arg("kMDItemCFBundleIdentifier == 'ModrinthApp'")
        .output()
        .map(|output| String::from_utf8_lossy(&output.stdout).into_owned())
        .unwrap_or_default();
    let mut places: Vec<PathBuf> = Vec::new();
    for place in app
        .map(Path::to_path_buf)
        .into_iter()
        .chain(found_apps())
        .chain(known_to_spotlight.lines().map(PathBuf::from))
    {
        if place.join(BINARY).is_file() && !places.contains(&place) {
            places.push(place);
        }
    }
    places
}

pub fn status_lines(home: &Path, app: Option<&Path>) -> Vec<(&'static str, String)> {
    let library = home.join(HOOK_FILE);
    let text = match app.map(|app| linked(app, &library)) {
        None => "unknown, the app was not found",
        Some(Err(_)) => "unknown, the app cannot be read",
        Some(Ok(Linked::Yes)) if library.is_file() => {
            if is_turned_off(home) || guard::is_paused(home) {
                "without Modranth for now, see \"State\""
            } else {
                "with Modranth"
            }
        }
        Some(Ok(Linked::No | Linked::Yes)) => "without Modranth, run \"modranth repair\"",
        Some(Ok(Linked::Damaged)) => "the app is damaged, run \"modranth repair\"",
        Some(Ok(Linked::ByAnotherUser)) => "with the Modranth of another user of this Mac",
    };
    let mut lines = vec![("App starts:", text.to_owned())];
    if home.join(ASIDE).exists() {
        lines.push((
            "Unfinished:",
            "a change to the app was cut off, run \"modranth repair\"".to_owned(),
        ));
    }
    lines
}

fn linked(app: &Path, library: &Path) -> Result<Linked, Failure> {
    let binary = app.join(BINARY);
    let image = fs::read(&binary).at("read", &binary)?;
    let Some(slices) = macho::weak_libraries(&image) else {
        return Ok(Linked::Damaged);
    };
    let library = library.to_string_lossy();
    let ours = |names: &Vec<String>| names.iter().any(|name| *name == library);
    let any = |names: &Vec<String>| names.iter().any(|name| name.ends_with(HOOK_FILE));
    Ok(if slices.iter().all(ours) {
        if codesign(&["--verify", "--strict"], app)?.is_ok() {
            Linked::Yes
        } else {
            Linked::Damaged
        }
    } else if slices.iter().any(ours) {
        Linked::Damaged
    } else if slices.iter().any(any) {
        Linked::ByAnotherUser
    } else {
        Linked::No
    })
}

pub fn is_changed(app: &Path) -> bool {
    fs::read(app.join(BINARY))
        .ok()
        .and_then(|image| macho::weak_libraries(&image))
        .is_some_and(|slices| {
            slices
                .iter()
                .flatten()
                .any(|name| name.ends_with(HOOK_FILE))
        })
}

fn was_opened(app: &Path) -> bool {
    let mark = hidden_command("/usr/bin/xattr")
        .args(["-p", QUARANTINE])
        .arg(app)
        .output()
        .ok()
        .filter(|output| output.status.success())
        .map(|output| String::from_utf8_lossy(&output.stdout).into_owned());
    mark.is_none_or(|mark| {
        mark.split(';')
            .next()
            .and_then(|flags| u32::from_str_radix(flags, 16).ok())
            .is_some_and(|flags| flags & APPROVED_BY_USER != 0)
    })
}

fn is_genuine(app: &Path) -> Result<bool, Failure> {
    Ok(codesign(&["--verify", "--strict", SIGNED_BY_MODRINTH], app)?.is_ok())
}

fn has_stock_of(app: &Path, home: &Path) -> Result<bool, Failure> {
    let version = info(app, VERSION);
    for place in [home.join(STOCK), home.join(STAGE)] {
        let found = info(&place, VERSION);
        let fits = version.is_none() || found == version;
        if found.is_some() && fits && is_genuine(&place)? {
            return Ok(true);
        }
    }
    Ok(false)
}

fn rescue_stock(home: &Path) -> Result<(), Failure> {
    let stage = home.join(STAGE);
    if !stage.exists() {
        return Ok(());
    }
    if !is_genuine(&stage)? {
        return bundle::remove(&stage);
    }
    let stock = home.join(STOCK);
    bundle::remove(&stock)?;
    fs::rename(&stage, &stock).at("write", &stock)
}

fn link(source: &Path, app: &Path, home: &Path, library: &Path) -> Result<(), Failure> {
    rescue_stock(home)?;
    let stage = home.join(STAGE);
    let result = prepare(source, &stage, library).and_then(|()| exchange(&stage, app, home));
    if result.is_ok() && source == app {
        let stock = home.join(STOCK);
        let kept =
            bundle::remove(&stock).and_then(|()| fs::rename(&stage, &stock).at("write", &stock));
        if kept.is_ok() {
            return kept;
        }
        exchange(&stage, app, home)?;
        let _ = fs::remove_dir_all(&stage);
        return kept;
    }
    let _ = fs::remove_dir_all(&stage);
    result
}

fn prepare(source: &Path, stage: &Path, library: &Path) -> Result<(), Failure> {
    fs::create_dir_all(stage).at("create", stage)?;
    fs::metadata(source)
        .and_then(|folder| fs::set_permissions(stage, folder.permissions()))
        .at("write", stage)?;
    if disk(source)? != disk(stage)? {
        return Err(Failure::new(Code::Io, OTHER_DISK_HELP));
    }
    let copied = hidden_command("/bin/cp")
        .arg("-cRp")
        .args([source.join(CONTENTS), stage.join(CONTENTS)])
        .output()
        .at("copy", source)?;
    if !copied.status.success() {
        let text = String::from_utf8_lossy(&copied.stderr);
        return Err(Failure::io("copy", source, text.trim()));
    }
    let binary = stage.join(BINARY);
    let mut image = fs::read(&binary).at("read", &binary)?;
    macho::add_weak_library(&mut image, &library.to_string_lossy()).ok_or_else(|| {
        Failure::new(
            Code::Io,
            "This version of the Modrinth App has no room for the link. Nothing was changed.",
        )
    })?;
    fs::write(&binary, image).at("write", &binary)?;
    let sign = [
        "--force",
        "--sign",
        "-",
        KEEP_IN_SIGNATURE,
        "--requirements",
        STABLE_IDENTITY,
    ];
    for step in [&sign[..], &["--verify", "--strict"]] {
        codesign(step, stage)?.map_err(|text| {
            Failure::new(
                Code::Io,
                format!("The changed app cannot be signed: {text}"),
            )
        })?;
    }
    sync_files(stage)
}

fn disk(folder: &Path) -> Result<u64, Failure> {
    fs::metadata(folder)
        .map(|found| found.dev())
        .at("read", folder)
}

fn sync_files(folder: &Path) -> Result<(), Failure> {
    for item in fs::read_dir(folder).at("read", folder)? {
        let item = item.at("read", folder)?;
        let path = item.path();
        let kind = item.file_type().at("read", &path)?;
        if kind.is_dir() {
            sync_files(&path)?;
        } else if kind.is_file() {
            File::open(&path)
                .and_then(|file| file.sync_all())
                .at("write", &path)?;
        }
    }
    Ok(())
}

pub(super) fn codesign(arguments: &[&str], bundle: &Path) -> Result<Result<(), String>, Failure> {
    let program = Path::new("/usr/bin/codesign");
    let output = hidden_command(program)
        .args(arguments)
        .arg(bundle)
        .output()
        .at("start", program)?;
    Ok(if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_owned())
    })
}

fn exchange(ours: &Path, app: &Path, home: &Path) -> Result<(), Failure> {
    const NOT_PERMITTED: i32 = 1;
    const OTHER_OWNER: i32 = 13;
    const OTHER_DISK: i32 = 18;
    let contents = (&*ours.join(CONTENTS), &*app.join(CONTENTS));
    let Err(error) = bundle::trade(contents, (ours, app), &home.join(ASIDE)) else {
        return Ok(());
    };
    let text = match error.raw_os_error() {
        Some(NOT_PERMITTED) => {
            return Err(Failure::new(
                Code::NeedsPermission,
                "macOS did not let Modranth change the Modrinth App. Nothing was changed.",
            )
            .with_hint(
                "Open System Settings, Privacy & Security, App Management. Switch on the app you typed\n\
                 this in, for example Terminal, and run the command again.",
            ));
        }
        Some(OTHER_OWNER) => {
            "The Modrinth App belongs to another user of this Mac. Run this as that user,\n\
             or put your own copy of the app into the Applications folder of your home folder."
        }
        Some(OTHER_DISK) => return Err(Failure::new(Code::Io, OTHER_DISK_HELP)),
        _ => return Err(Failure::io("change", app, error)),
    };
    Err(Failure::new(
        Code::Io,
        format!("{text}\nNothing was changed."),
    ))
}
