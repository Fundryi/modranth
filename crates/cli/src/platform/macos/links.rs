use std::ffi::{CString, c_char, c_int};
use std::fs;
use std::io;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::{BINARY, HOOK_FILE, discover_app, info, macho};
use crate::Options;
use crate::auto_update;
use crate::commands::{Action, Part};
use crate::failure::{Code, Failure, IoContext};
use crate::platform::{Unlinked, hidden_command};
use crate::record::Record;

const CONTENTS: &str = "Contents";
const STAGE: &str = "stage";
const STOCK: &str = "stock";
const VERSION: &str = "CFBundleShortVersionString";
const SIGNED_BY_MODRINTH: &str =
    "-R=anchor apple generic and certificate leaf[subject.OU] = \"Z5TMMV8YYS\"";
const STABLE_IDENTITY: &str = "=designated => identifier \"ModrinthApp\"";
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
            Linked::No if is_genuine(app)? => Action::Place,
            Linked::Damaged if has_stock_of(app, home)? => Action::Replace,
            Linked::ByAnotherUser => {
                return Err(Failure::new(
                    Code::OtherInstall,
                    "Another user of this Mac has installed modranth in this Modrinth App. Nothing was changed.",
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
        Ok(Self {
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
        vec![&self.part]
    }

    pub fn notes(&self) -> &[(String, String)] {
        &[]
    }

    pub fn hints(&self) -> &[(String, String)] {
        &[]
    }

    pub fn record(&self) -> Value {
        json!({ "app": self.app.to_string_lossy() })
    }

    pub fn apply(&self) -> Result<(), Failure> {
        match self.part.action {
            Action::Keep => Ok(()),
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
        let _ = fs::remove_dir_all(home.join(STAGE));
        let _ = fs::remove_dir(home);
        files.iter().all(|path| !path.exists())
    }
}

pub fn app_updated(options: &Options) -> Result<(), Failure> {
    let home = &options.home;
    let _turn = auto_update::wait_for_turn(home, &|| false);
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

pub fn unlink(home: &Path, record: Option<&Value>, dry_run: bool) -> Result<Unlinked, Failure> {
    let mut done = Unlinked::default();
    let recorded = record.and_then(|v| v["app"].as_str()).map(Path::new);
    let stock = home.join(STOCK);
    if let Ok(app) = discover_app(recorded)
        && matches!(
            linked(&app, &home.join(HOOK_FILE))?,
            Linked::Yes | Linked::Damaged
        )
    {
        if has_stock_of(&app, home)? {
            if !dry_run {
                exchange(&stock.join(CONTENTS), &app.join(CONTENTS))?;
            }
            done.lines.push(format!("the link in {}", app.display()));
        } else {
            done.kept = Some(format!(
                "The original file of {} is not there any more, so the app keeps an empty link that does nothing.\n\
                 To get the original back, install the app again from modrinth.com/app.",
                app.display()
            ));
        }
    }
    for folder in [home.join(STAGE), stock] {
        if folder.exists() {
            if !dry_run {
                fs::remove_dir_all(&folder).at("delete", &folder)?;
            }
            done.lines.push(folder.display().to_string());
        }
    }
    Ok(done)
}

pub fn clean_up(_record: Option<&Value>, _dry_run: bool) -> Vec<String> {
    Vec::new()
}

pub fn status_lines(home: &Path, app: Option<&Path>) -> Vec<(&'static str, String)> {
    let library = home.join(HOOK_FILE);
    let text = match app.map(|app| linked(app, &library)) {
        None => "unknown, the app was not found",
        Some(Err(_)) => "unknown, the app cannot be read",
        Some(Ok(Linked::Yes)) if library.is_file() => "with modranth",
        Some(Ok(Linked::No | Linked::Yes)) => "without modranth, run \"modranth repair\"",
        Some(Ok(Linked::Damaged)) => "the app is damaged, run \"modranth repair\"",
        Some(Ok(Linked::ByAnotherUser)) => "with the modranth of another user of this Mac",
    };
    vec![("App starts:", text.to_owned())]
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

pub fn was_opened(app: &Path) -> bool {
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
    let stock = home.join(STOCK);
    let version = info(&stock, VERSION);
    Ok(version.is_some() && version == info(app, VERSION) && is_genuine(&stock)?)
}

fn link(source: &Path, app: &Path, home: &Path, library: &Path) -> Result<(), Failure> {
    let stage = home.join(STAGE);
    remove_folder(&stage)?;
    let result = prepare(source, &stage, library)
        .and_then(|()| exchange(&stage.join(CONTENTS), &app.join(CONTENTS)));
    if result.is_ok() && source == app {
        let stock = home.join(STOCK);
        remove_folder(&stock)?;
        return fs::rename(&stage, &stock).at("write", &stock);
    }
    let _ = fs::remove_dir_all(&stage);
    result
}

fn prepare(source: &Path, stage: &Path, library: &Path) -> Result<(), Failure> {
    fs::create_dir_all(stage).at("create", stage)?;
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
    Ok(())
}

fn codesign(arguments: &[&str], bundle: &Path) -> Result<Result<(), String>, Failure> {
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

fn remove_folder(folder: &Path) -> Result<(), Failure> {
    match fs::remove_dir_all(folder) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(Failure::io("delete", folder, e)),
        _ => Ok(()),
    }
}

fn exchange(ours: &Path, theirs: &Path) -> Result<(), Failure> {
    unsafe extern "C" {
        fn renamex_np(from: *const c_char, to: *const c_char, flags: u32) -> c_int;
    }
    const RENAME_SWAP: u32 = 2;
    const NOT_PERMITTED: i32 = 1;
    const OTHER_OWNER: i32 = 13;
    const OTHER_DISK: i32 = 18;
    let path = |path: &Path| CString::new(path.as_os_str().as_bytes()).map_err(io::Error::other);
    let from = path(ours).at("read", ours)?;
    let to = path(theirs).at("read", theirs)?;
    if unsafe { renamex_np(from.as_ptr(), to.as_ptr(), RENAME_SWAP) } == 0 {
        return Ok(());
    }
    let error = io::Error::last_os_error();
    let text = match error.raw_os_error() {
        Some(NOT_PERMITTED) => {
            "macOS did not let modranth change the Modrinth App. Allow it in System Settings,\n\
             Privacy & Security, App Management, and try again."
        }
        Some(OTHER_OWNER) => {
            "The Modrinth App belongs to another user of this Mac. Run this as that user,\n\
             or put your own copy of the app into the Applications folder of your home folder."
        }
        Some(OTHER_DISK) => {
            "The Modrinth App is on another disk. Move it to Applications and try again."
        }
        _ => return Err(Failure::io("change", theirs, error)),
    };
    Err(Failure::new(
        Code::Io,
        format!("{text}\nNothing was changed."),
    ))
}
