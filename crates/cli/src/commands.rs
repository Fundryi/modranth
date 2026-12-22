use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use hook_core::{SAFE_START_ENV, SAFE_START_FILE, utc_timestamp};

use crate::Options;
use crate::failure::{Code, Failure, IoContext};
use crate::files::{
    commit_temp, read_if_present, remove_if_present, temp_path, write_atomic, write_temp,
};
use crate::last_run;
use crate::platform::{self, APP_LABEL, HOOK_FILE, Links, PRODUCT_NAME, START_HINT, START_ONCE};
use crate::record::{self, Placed, Record};

const BUNDLE_FILE: &str = "modranth.js";
const LOG_FILE: &str = "hook.log";
const FORGET_SCRIPT: &str = include_str!("forget-settings.js");
const HOOK_VERSION_TAG: &str = "modranth-hook-version=";
const BUNDLE_VERSION_TAG: &str = "BUNDLE_VERSION = \"";
const VERSION: &str = env!("CARGO_PKG_VERSION");

struct App {
    path: PathBuf,
    version: Option<String>,
}

struct OurHook {
    sha256: String,
    version: Option<String>,
}

enum HookState {
    Absent,
    Ours(OurHook),
    Foreign,
}

pub fn install(options: &Options) -> Result<(), Failure> {
    let home = &options.home;
    let old_record = Record::read(home);
    let app = find_app(options, old_record.as_ref())?;
    println!(
        "Modrinth App {} in {}",
        or_unknown(app.version.as_deref()),
        app.path.display()
    );
    refuse_if_running(Some(&app.path))?;
    platform::check_policy()?;
    let source = match &options.from {
        Some(folder) => folder.clone(),
        None => std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(Path::to_path_buf))
            .ok_or_else(|| {
                Failure::new(
                    Code::ReleaseFiles,
                    "Cannot find the folder of this program.",
                )
            })?,
    };
    if platform::is_app_folder(&source, &app.path) {
        return Err(Failure::new(
            Code::ReleaseFiles,
            "The modranth files are inside the app's own folder. Move them to another folder and run this again.",
        ));
    }
    let new_hook = release_file(&source, HOOK_FILE)?;
    let new_bundle = release_file(&source, BUNDLE_FILE)?;
    if !new_bundle.trim_ascii_start().starts_with(b"function") {
        return Err(damaged(&source.join(BUNDLE_FILE)));
    }
    let hook_arch =
        platform::architecture(&new_hook).ok_or_else(|| damaged(&source.join(HOOK_FILE)))?;
    let app_arch = platform::app_architecture(&app.path)?;
    if app_arch != Some(hook_arch) {
        return Err(Failure::new(
            Code::Architecture,
            format!(
                "These files are for {hook_arch}, the installed app is {}. Nothing was changed.",
                or_unknown(app_arch)
            ),
        ));
    }

    if let Some(old) = &old_record
        && !platform::same_path(&old.app, &app.path)
        && old.app.exists()
        && platform::hook_path(&old.app, home).exists()
    {
        return Err(other_install(&old.app));
    }

    let hook_path = platform::hook_path(&app.path, home);
    let bundle_path = home.join(BUNDLE_FILE);
    let new_hook_sha = platform::sha256(&new_hook).at("hash", &source.join(HOOK_FILE))?;
    let new_hook_version = tagged(&new_hook, HOOK_VERSION_TAG, b';');
    let new_bundle_version = tagged(&new_bundle, BUNDLE_VERSION_TAG, b'"');
    let placed = |sha256, version| Placed {
        path: hook_path.clone(),
        sha256,
        version,
    };
    let (place_hook, hook, hook_text) = match hook_state(&hook_path, old_record.as_ref())? {
        HookState::Foreign => return Err(foreign_hook(&hook_path)),
        HookState::Absent => (true, placed(new_hook_sha, new_hook_version), "place"),
        HookState::Ours(old) if old.sha256 == new_hook_sha => {
            (false, placed(old.sha256, old.version), "keep (up to date)")
        }
        HookState::Ours(old) if is_newer(&old.version, &new_hook_version) => (
            false,
            placed(old.sha256, old.version),
            "keep (newer than this package)",
        ),
        HookState::Ours(_) => (true, placed(new_hook_sha, new_hook_version), "replace"),
    };
    let place_bundle = !fs::read(&bundle_path).is_ok_and(|data| data == new_bundle);
    let bundle_text = if !place_bundle {
        "keep (up to date)"
    } else if bundle_path.exists() {
        "replace"
    } else {
        "place"
    };
    let bundle_version = or_unknown(new_bundle_version.as_deref()).to_owned();
    let hook_line = format!("{hook_text}: {}", hook_path.display());
    let bundle_line = format!(
        "{bundle_text}: {} (version {bundle_version})",
        bundle_path.display()
    );
    let links = Links::plan(
        &app.path,
        home,
        &hook_path,
        old_record.as_ref().map(|r| &r.links),
    )?;
    let record_line = home.join(record::FILE).display().to_string();
    let print_steps = || {
        println!("  hook     {hook_line}");
        println!("  patches  {bundle_line}");
        for line in links.lines() {
            println!("  {line}");
        }
        println!("  record   write: {record_line}");
    };

    if options.dry_run {
        println!("Dry run, nothing is changed. It would:");
        print_steps();
        return Ok(());
    }

    let record = Record {
        modranth_version: VERSION.to_owned(),
        installed_at: now(),
        app: app.path,
        app_version: app.version,
        hook,
        bundle: Placed {
            path: bundle_path.clone(),
            sha256: platform::sha256(&new_bundle).at("hash", &source.join(BUNDLE_FILE))?,
            version: new_bundle_version,
        },
        links: links.record(),
    };
    let place = || {
        fs::create_dir_all(home).at("create", home)?;
        let hook_temp = place_hook
            .then(|| write_temp(&hook_path, &new_hook))
            .transpose()?;
        let bundle = if place_bundle {
            write_atomic(&bundle_path, &new_bundle)
        } else {
            Ok(())
        };
        let written = bundle
            .and_then(|()| record.write(home))
            .and_then(|()| match &hook_temp {
                Some(temp) => commit_temp(temp, &hook_path),
                None => Ok(()),
            });
        if written.is_err() {
            if let Some(temp) = &hook_temp {
                let _ = fs::remove_file(temp);
            }
            if let Some(old) = &old_record {
                let _ = old.write(home);
            }
        }
        written?;
        links.apply()
    };
    if let Err(mut failure) = place() {
        let first_install = old_record.is_none() && hook_text == "place" && bundle_text == "place";
        if first_install
            && links.roll_back(
                home,
                &[
                    &hook_path,
                    &temp_path(&hook_path),
                    &bundle_path,
                    &home.join(record::FILE),
                ],
            )
        {
            failure
                .message
                .push_str("\nThe files placed by this install were removed again.");
        }
        return Err(failure);
    }

    println!("Done:");
    print_steps();
    if home.join(SAFE_START_FILE).exists() {
        println!(
            "Safe start is on, so the patches stay off. Turn it off with: modranth safe-start off"
        );
    }
    println!("{START_HINT} No file of the app itself was changed.");
    Ok(())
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
            let hook_path = platform::hook_path(&app.path, home);
            let hook = match hook_state(&hook_path, record.as_ref())? {
                HookState::Absent => "not installed".to_owned(),
                HookState::Foreign => {
                    format!(
                        "not installed; {} is not from modranth",
                        hook_path.display()
                    )
                }
                HookState::Ours(hook) => match (hook.version, &record) {
                    (Some(version), _) => format!("installed, version {version}"),
                    (None, Some(r)) => {
                        format!("installed, placed by modranth {}", r.modranth_version)
                    }
                    (None, None) => "installed, version unknown".to_owned(),
                },
            };
            println!("Hook:              {hook}");
        }
        Err(failure) => println!("App:               {}", failure.message),
    }
    let bundle = match read_if_present(&home.join(BUNDLE_FILE))? {
        None => "not installed".to_owned(),
        Some(data) if data == FORGET_SCRIPT.as_bytes() => {
            "replaced by the one-time script that removes the settings".to_owned()
        }
        Some(data) => format!(
            "installed, version {}",
            or_unknown(tagged(&data, BUNDLE_VERSION_TAG, b'"').as_deref())
        ),
    };
    println!("Patches:           {bundle}");
    let safe_start = if home.join(SAFE_START_FILE).exists() {
        "on, the app starts without patches"
    } else if std::env::var(SAFE_START_ENV).is_ok_and(|v| v.trim() == "1") {
        "on through the environment variable MODRANTH_SAFE_START"
    } else {
        "off"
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
        None => println!("Hook log:          empty, the app has not started with the hook yet"),
        Some(data) => {
            let last_run = last_run::describe(&String::from_utf8_lossy(&data));
            println!(
                "Last run:          {}",
                last_run
                    .as_deref()
                    .unwrap_or("The hook log names no start of the app.")
            );
            println!("Hook log:          {}", home.join(LOG_FILE).display());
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
    let settings_kept = forget_script_never_ran(home);
    for name in platform::HOME_FILES {
        let path = home.join(name);
        remove.extend([temp_path(&path), path]);
    }
    let record_path = home.join(record::FILE);
    remove.extend([
        home.join(BUNDLE_FILE),
        temp_path(&home.join(BUNDLE_FILE)),
        home.join(LOG_FILE),
        home.join(SAFE_START_FILE),
        temp_path(&record_path),
        record_path.clone(),
    ]);
    remove.retain(|path| path.exists());

    let links = record.as_ref().map(|r| &r.links);
    let unlinked = platform::unlink(links, options.dry_run)?;
    let nothing = remove.is_empty() && unlinked.lines.is_empty() && unlinked.kept.is_none();
    if !nothing {
        foreign.extend(unlinked.foreign);
    }
    if options.dry_run {
        println!("Dry run, nothing is changed. It would delete:");
    } else {
        println!("Deleted:");
    }
    if nothing {
        println!("  nothing, modranth is not installed");
    }
    for line in &unlinked.lines {
        println!("  {line}");
    }
    for path in &remove {
        if !options.dry_run {
            if *path == record_path {
                for line in platform::clean_up(links, false) {
                    println!("  {line}");
                }
            }
            remove_if_present(path)?;
        }
        println!("  {}", path.display());
    }
    if home.is_dir() {
        if options.dry_run {
            println!("  {} (when empty)", home.display());
        } else if fs::remove_dir(home).is_ok() {
            println!("  {}", home.display());
        } else {
            println!(
                "Kept {}: it holds files modranth did not create.",
                home.display()
            );
        }
    }
    for line in platform::clean_up(links, options.dry_run) {
        println!("  {line}");
    }
    if let Some(kept) = unlinked.kept {
        println!("{kept}");
    }
    if settings_kept {
        println!(
            "The app was not started after \"uninstall --forget-settings\", so the modranth settings are\n\
             still in the app's storage. They do nothing without modranth."
        );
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

pub fn forget_settings(options: &Options) -> Result<(), Failure> {
    let home = &options.home;
    let record = Record::read(home);
    let not_installed = || {
        Failure::new(
            Code::NotInstalled,
            "The modranth hook is not installed, so the settings cannot be removed from inside the app.\n\
             Run \"modranth install\" first, then this command again.",
        )
    };
    let app = installed_app(options, record.as_ref())?.ok_or_else(not_installed)?;
    refuse_if_running(Some(&app))?;
    let hook_path = platform::hook_path(&app, home);
    match hook_state(&hook_path, record.as_ref())? {
        HookState::Ours(_) => {}
        HookState::Absent => return Err(not_installed()),
        HookState::Foreign => return Err(foreign_hook(&hook_path)),
    }
    let bundle_path = home.join(BUNDLE_FILE);
    let marker = home.join(SAFE_START_FILE);
    if options.dry_run {
        println!("Dry run, nothing is changed. It would:");
        println!(
            "  replace {} with a one-time script that removes the settings",
            bundle_path.display()
        );
        if marker.exists() {
            println!("  delete {}", marker.display());
        }
        return Ok(());
    }
    fs::create_dir_all(home).at("create", home)?;
    write_atomic(&bundle_path, FORGET_SCRIPT.as_bytes())?;
    if let Some(mut record) = record {
        record.bundle.sha256 =
            platform::sha256(FORGET_SCRIPT.as_bytes()).at("hash", &bundle_path)?;
        record.bundle.version = None;
        record.write(home)?;
    }
    remove_if_present(&marker)?;
    println!(
        "Step 1 of 3 is done: the patches are replaced by a script that removes the modranth settings."
    );
    println!("Step 2: {START_ONCE}, wait until it shows its start page, and close it.");
    println!("Step 3: run \"modranth uninstall\".");
    println!("Changed your mind? \"modranth install\" puts the patches back.");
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
        println!("Safe start is on. From its next start the app runs without patches.");
    } else {
        remove_if_present(&marker)?;
        println!("Safe start is off. From its next start the app runs with the patches again.");
    }
    Ok(())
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
    let running = platform::running(app).at(
        "check for running programs of",
        app.unwrap_or(Path::new(PRODUCT_NAME)),
    )?;
    if running.is_empty() {
        return Ok(());
    }
    let pids: Vec<String> = running.iter().map(u32::to_string).collect();
    Err(Failure::new(
        Code::AppRunning,
        format!(
            "The Modrinth App is running (process {}). Close the Modrinth App and run this again.\n\
             Nothing was changed.",
            pids.join(", ")
        ),
    ))
}

fn hook_state(path: &Path, record: Option<&Record>) -> Result<HookState, Failure> {
    let Some(data) = read_if_present(path)? else {
        return Ok(HookState::Absent);
    };
    let sha256 = platform::sha256(&data).at("hash", path)?;
    let version = tagged(&data, HOOK_VERSION_TAG, b';');
    let recorded = record.is_some_and(|r| r.hook.sha256 == sha256);
    Ok(if version.is_some() || recorded {
        HookState::Ours(OurHook { sha256, version })
    } else {
        HookState::Foreign
    })
}

fn release_file(folder: &Path, name: &str) -> Result<Vec<u8>, Failure> {
    let path = folder.join(name);
    read_if_present(&path)?.ok_or_else(|| {
        Failure::new(
            Code::ReleaseFiles,
            format!(
                "{} is missing. Unpack the whole modranth archive and run modranth from there.",
                path.display()
            ),
        )
    })
}

fn damaged(path: &Path) -> Failure {
    Failure::new(
        Code::ReleaseFiles,
        format!(
            "{} is not a valid modranth file. Unpack the archive again.",
            path.display()
        ),
    )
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

fn forget_script_never_ran(home: &Path) -> bool {
    let bundle = home.join(BUNDLE_FILE);
    let modified = |path: &Path| fs::metadata(path).and_then(|m| m.modified()).ok();
    fs::read(&bundle).is_ok_and(|data| data == FORGET_SCRIPT.as_bytes())
        && modified(&home.join(LOG_FILE)) <= modified(&bundle)
}

fn tagged(data: &[u8], tag: &str, end: u8) -> Option<String> {
    let start = data.windows(tag.len()).position(|w| w == tag.as_bytes())? + tag.len();
    let value = data[start..].split(|&b| b == end).next()?;
    (value.len() <= 64)
        .then(|| String::from_utf8(value.to_vec()).ok())
        .flatten()
}

fn is_newer(old: &Option<String>, new: &Option<String>) -> bool {
    let numbers = |v: &Option<String>| {
        v.as_ref()?
            .split('.')
            .map(|n| n.parse::<u64>().ok())
            .collect::<Option<Vec<_>>>()
    };
    matches!((numbers(old), numbers(new)), (Some(old), Some(new)) if old > new)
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
