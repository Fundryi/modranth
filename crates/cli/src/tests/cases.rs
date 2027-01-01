use std::fs;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::thread;
use std::time::Duration;

use hook_core::{
    BUNDLE_FILE, LAST_CHECK_FILE, NO_AUTO_UPDATE_FILE, PRESET_FILE, PROGRAM_FILE, Preset,
};

use serde_json::json;

use super::place::{Job, OLD, Place, Watcher};
use super::site::{Site, publish};
use super::system;
use super::{Stop, library, stop_after, was_stopped};
use crate::auto_update;
use crate::commands;
use crate::engine::{Health, Step};
use crate::failure::Code;
use crate::job::Progress;
use crate::page_update;
use crate::platform;
use crate::record::{self, Record};
use crate::release::VERSION;
use crate::turn;
use crate::update;

pub type Damage = Box<dyn Fn()>;

macro_rules! cases {
    ($($name:ident($place:ident) $body:block)*) => {
        $(
            #[test]
            fn $name() {
                fn case($place: &Place) $body
                crate::tests::place::alone(concat!(module_path!(), "::", stringify!($name)), case);
            }
        )*
    };
}
pub(super) use cases;

const JOBS: [Job; 4] = [
    commands::install,
    commands::repair,
    commands::uninstall,
    update::update,
];

cases! {
    install_and_uninstall_leave_the_stock_app(place) {
        let stock = place.snapshot();
        assert_eq!(place.state().health, Health::Absent);
        assert_eq!(place.install(), format!("Modranth {VERSION} is installed."));
        let state = place.state();
        assert_eq!(state.health, Health::Good, "{}", state.detail);
        assert_eq!(state.installed.as_deref(), Some(VERSION));
        assert!(place.hook().exists());
        assert_eq!(place.uninstall(), "Modranth is removed.");
        place.expect(&stock, "");
        assert_eq!(place.uninstall(), "Modranth is not installed. Nothing was changed.");
        place.expect(&stock, "");
    }

    install_again_changes_nothing(place) {
        place.install();
        let installed = place.snapshot();
        let said = format!("Modranth {VERSION} is already installed and complete.");
        assert_eq!(place.install(), said);
        place.expect(&installed, "");
    }

    install_repair_and_update_replace_an_older_version(place) {
        place.install();
        let current = place.snapshot();
        publish(Site::release(VERSION, b""));
        for job in [commands::install, commands::repair, update::update] {
            place.set_version(OLD);
            assert_eq!(place.state().health, Health::Older);
            let said = place.run(job).unwrap().headline;
            assert_eq!(said, format!("Modranth was updated from {OLD} to {VERSION}."));
            place.expect(&current, "");
        }
    }

    an_older_program_never_replaces_a_newer_version(place) {
        place.install();
        place.set_version("99.0.0");
        assert_eq!(place.state().health, Health::Newer);
        let newer = place.snapshot();
        for job in [commands::install, commands::repair] {
            assert!(place.run(job).unwrap().headline.contains("older"));
        }
        commands::place_while_running(&place.options()).unwrap();
        place.expect(&newer, "");
        place.uninstall();
    }

    repair_restores_every_missing_or_damaged_part(place) {
        place.install();
        let complete = place.snapshot();
        let mut damages: Vec<(String, Damage)> = Vec::new();
        let files = [BUNDLE_FILE, PROGRAM_FILE, record::FILE].map(|name| place.home.join(name));
        for file in files.into_iter().chain([place.hook()]) {
            let (name, gone) = (file.display().to_string(), file.clone());
            damages.push((format!("{name} missing"), Box::new(move || fs::remove_file(&gone).unwrap())));
            damages.push((format!("{name} damaged"), Box::new(move || fs::write(&file, "x").unwrap())));
        }
        damages.extend(system::damages(place).into_iter().map(|(name, damage)| (name.to_owned(), damage)));
        for (name, damage) in damages {
            damage();
            assert_ne!(place.snapshot(), complete, "{name}");
            let state = place.state();
            assert_eq!(state.health, Health::Broken, "{name}");
            let stops_loading = name.contains(BUNDLE_FILE) || name.contains(platform::HOOK_FILE);
            assert_eq!(state.cannot_load, stops_loading, "{name}");
            assert_eq!(place.repair(), "Modranth is repaired.", "{name}");
            place.expect(&complete, &name);
        }
        assert_eq!(place.repair(), "Everything is in place, nothing had to be repaired.");
    }

    repair_and_update_need_an_installation(place) {
        for job in [commands::repair, update::update] {
            place.refuses(&place.options(), job, Code::NotInstalled);
        }
    }

    uninstall_works_without_the_record(place) {
        let stock = place.snapshot();
        for damaged in [false, true] {
            place.install();
            assert!(hook_core::turn_ai(&place.home, true));
            let jobs = place.home.join(hook_core::JOBS_FOLDER);
            fs::create_dir(&jobs).unwrap();
            fs::write(jobs.join("left.answer"), "{}").unwrap();
            let kept = place.home.join(crate::kept::KEPT_FOLDER).join("local-one");
            fs::create_dir_all(&kept).unwrap();
            fs::write(kept.join("state.json"), "[]").unwrap();
            let file = place.home.join(record::FILE);
            if damaged {
                fs::write(file, "{").unwrap();
            } else {
                fs::remove_file(file).unwrap();
            }
            place.uninstall();
            assert!(!place.home.exists());
            assert!(!place.hook().exists());
            assert!(stock.keys().all(|name| place.root.join(name).exists() || name.starts_with("HKEY")));
        }
    }

    turning_off_and_on(place) {
        let stock = place.snapshot();
        let options = place.options();
        place.install();
        let on = place.snapshot();
        commands::turn(&options, false).unwrap();
        assert!(place.state().turned_off);
        place.install();
        assert!(place.state().turned_off);
        commands::turn(&options, true).unwrap();
        place.expect(&on, "");
        commands::turn(&options, false).unwrap();
        assert_eq!(place.repair(), "Modranth is repaired.");
        place.expect(&on, "");
        assert!(!place.state().auto_update);
        commands::turn_auto_update(&options, true).unwrap();
        place.set_version(OLD);
        place.install();
        assert!(!place.home.join(NO_AUTO_UPDATE_FILE).exists());
        assert!(place.state().auto_update);
        commands::turn_auto_update(&options, false).unwrap();
        place.expect(&on, "");
        commands::turn(&options, false).unwrap();
        place.uninstall();
        place.expect(&stock, "");
    }

    the_starting_point_is_set_once(place) {
        for preset in ["no-ads", "keep-ads", "nothing"] {
            let mut options = place.options();
            options.preset = Preset::from_name(preset);
            commands::install(&options, &mut Watcher::default()).unwrap();
            options.preset = Some(Preset::default());
            commands::install(&options, &mut Watcher::default()).unwrap();
            assert_eq!(fs::read_to_string(place.home.join(PRESET_FILE)).unwrap(), preset);
            place.uninstall();
        }
    }

    a_dry_run_changes_nothing(place) {
        let mut options = place.options();
        options.dry_run = true;
        options.app = Some(place.app.clone());
        if cfg!(windows) {
            fs::write(place.root.join(r"Temp\modranth-old-1"), "x").unwrap();
        }
        publish(Site::release("99.0.0", b""));
        for installed in [false, true] {
            if installed {
                place.install();
            }
            let before = place.snapshot();
            let works = JOBS.map(|job| job(&options, &mut Watcher::default()).is_ok());
            assert_eq!(works, [true, installed, true, installed]);
            place.expect(&before, "");
        }
    }

    files_of_the_user_survive_the_uninstall(place) {
        place.install();
        let own = place.home.join("meine Notizen.txt");
        fs::write(&own, "mine").unwrap();
        let done = place.run(commands::uninstall).unwrap();
        assert!(done.to_string().contains("did not create"), "{done}");
        assert_eq!(fs::read(&own).unwrap(), b"mine");
        assert_eq!(fs::read_dir(&place.home).unwrap().count(), 1);
        assert!(!place.hook().exists());
    }

    a_folder_in_place_of_a_file_survives_the_uninstall(place) {
        place.install();
        let own = [place.hook(), place.home.join(BUNDLE_FILE)];
        for file in &own {
            fs::remove_file(file).unwrap();
            fs::create_dir(file).unwrap();
            fs::write(file.join("mine"), "mine").unwrap();
        }
        let done = place.run(commands::uninstall).unwrap().to_string();
        for folder in &own {
            assert!(done.contains(&folder.display().to_string()), "{done}");
            assert_eq!(fs::read(folder.join("mine")).unwrap(), b"mine");
        }
        assert!(!place.home.join(PROGRAM_FILE).exists());
    }

    installs_at_the_same_time_take_turns(place) {
        place.install();
        let current = place.snapshot();
        place.uninstall();
        let turn = turn::take(&place.home, &|| false).unwrap();
        thread::scope(|scope| {
            for _ in 0..4 {
                scope.spawn(|| place.install());
            }
            thread::sleep(Duration::from_millis(300));
            assert!(!place.hook().exists());
            drop(turn);
        });
        place.expect(&current, "");
    }

    a_failed_automatic_update_is_tried_again(place) {
        place.install();
        commands::turn_auto_update(&place.options(), true).unwrap();
        let current = place.snapshot();
        place.set_version(OLD);
        publish(Site::release(VERSION, b""));
        stop_after(2, Stop::DiskError);
        let failure = auto_update::check(&place.home).unwrap_err();
        assert!(failure.message.contains("the disk is full"), "{}", failure.message);
        assert!(hook_core::self_update_is_due(&place.home));
        auto_update::check(&place.home).unwrap();
        assert!(!hook_core::self_update_is_due(&place.home));
        fs::remove_file(place.home.join(LAST_CHECK_FILE)).unwrap();
        place.expect(&current, "");
    }

    the_app_asks_for_a_new_version_and_its_changes(place) {
        place.install();
        let before = place.snapshot();
        let look = || page_update::look(&place.home, &json!({"since": "0.0.1"}));
        assert!(look()["failed"].as_str().unwrap().contains("GitHub cannot be reached"));
        publish(Site::release("99.0.0", b"not a program"));
        let told = look();
        assert_eq!((&told["newest"], &told["installed"]), (&json!("99.0.0"), &json!(VERSION)));
        assert_eq!(told["news"], json!([
            {"version": "99.0.0", "text": "- **New.** One."},
            {"version": VERSION, "text": "- Two."},
        ]));
        let told = page_update::install(&place.home, &Progress::default());
        assert!(told["failed"].is_string(), "{told}");
        place.expect(&before, "");
    }

    without_the_app_nothing_is_installed(place) {
        let program = system::app_program(&place.app);
        fs::remove_file(program).unwrap();
        assert_eq!(place.state().health, Health::NoApp);
        place.refuses(&place.options(), commands::install, Code::AppNotFound);
    }

    a_wrong_file_is_refused(place) {
        for (app, code) in system::wrong_apps(place) {
            let mut options = place.options();
            options.app = Some(app);
            options.allow_unknown_app = false;
            let said = place.refuses(&options, commands::install, code);
            assert!(!said.contains("unknown"), "{said}");
        }
    }

    an_app_for_another_processor_is_refused(place) {
        let program = system::app_program(&place.app);
        let mut image = fs::read(&program).unwrap();
        image[if cfg!(windows) { 0x44 } else { 18 }] = 0x03;
        fs::write(&program, image).unwrap();
        place.refuses(&place.options(), commands::install, Code::Architecture);
    }

    a_second_app_is_refused_and_a_moved_app_is_followed(place) {
        let stock = place.snapshot();
        place.install();
        let moved = place.root.join("Spiele für Jörg").join(place.app.file_name().unwrap());
        system::place_app(&moved);
        let mut options = place.options();
        options.app = Some(moved.clone());
        for job in [commands::install, commands::uninstall] {
            place.refuses(&options, job, Code::OtherInstall);
        }
        fs::rename(&place.app, place.root.join("aside")).unwrap();
        commands::install(&options, &mut Watcher::default()).unwrap();
        assert!(platform::same_path(&Record::read(&place.home).unwrap().app, &moved));
        assert_eq!(commands::state(&options).health, Health::Good);
        commands::uninstall(&options, &mut Watcher::default()).unwrap();
        assert!(!place.home.exists());
        assert!(!platform::hook_path(&moved, &place.home).exists());
        assert!(stock.len() < place.snapshot().len());
    }

    uninstall_works_after_the_app_is_gone(place) {
        place.install();
        fs::remove_file(system::app_program(&place.app)).unwrap();
        place.uninstall();
        assert!(!place.home.exists());
        assert!(!place.hook().exists());
    }

    a_running_app_stops_every_job(place) {
        place.install();
        let app = place.start_app();
        for job in JOBS {
            place.refuses(&place.options(), job, Code::AppRunning);
        }
        assert!(place.state().app_running);
        place.close_app(app);
    }

    install_goes_on_when_the_app_is_closed(place) {
        let mut options = place.options();
        options.wait_for_app = true;
        options.app = Some(place.app.clone());
        let mut watcher = Watcher {
            cancel_at: Some(Step::WaitingForApp),
            ..Watcher::default()
        };
        let app = place.start_app();
        let before = place.snapshot();
        let failure = commands::install(&options, &mut watcher).unwrap_err();
        assert_eq!(failure.code, Code::Cancelled);
        place.expect(&before, "cancelled");
        let mut watcher = Watcher {
            close_when_waiting: Some(app),
            ..Watcher::default()
        };
        commands::install(&options, &mut watcher).unwrap();
        assert!(watcher.steps.contains(&Step::WaitingForApp));
        assert_eq!(place.state().health, Health::Good);
    }

    the_automatic_update_places_files_while_the_app_runs(place) {
        place.install();
        let current = place.snapshot();
        place.set_version(OLD);
        let app = place.start_app();
        let mut options = place.options();
        options.app = Some(place.app.clone());
        commands::place_while_running(&options).unwrap();
        place.close_app(app);
        place.expect(&current, "");
    }

    an_update_is_downloaded_checked_and_started(place) {
        place.install();
        let before = place.snapshot();
        publish(Site::release("99.0.0", &fs::read(system::SHELL).unwrap()));
        assert_eq!(update::newer_version(&place.options()).unwrap().as_deref(), Some("99.0.0"));
        system::check_started(&place.run(update::update).unwrap());
        place.expect(&before, "");
    }

    without_a_newer_version_nothing_is_updated(place) {
        place.install();
        let before = place.snapshot();
        for version in [VERSION, OLD] {
            publish(Site::release(version, b""));
            assert_eq!(update::newer_version(&place.options()).unwrap(), None);
            let said = place.run(update::update).unwrap().headline;
            assert_eq!(said, format!("Modranth is up to date ({VERSION})."));
        }
        place.expect(&before, "");
    }

    a_failed_update_changes_nothing(place) {
        place.install();
        let release = |tag: &str, sums: Option<&str>, has_asset: bool| {
            let Site::Release { sums: right, asset, .. } = Site::release("99.0.0", &library("")) else {
                unreachable!()
            };
            Site::Release {
                tag: tag.to_owned(),
                sums: sums.map_or(right, |sums| sums.replace("ASSET", platform::ASSET)),
                asset: asset.filter(|_| has_asset),
            }
        };
        let wrong = format!("{}  ASSET\n", "0".repeat(64));
        for (name, site, code, said) in [
            ("no internet", Site::Offline, Code::Io, "GitHub cannot be reached"),
            ("wrong checksum", release("tag/v99.0.0", Some(&wrong), true), Code::ReleaseFiles, "does not match"),
            ("no checksum", release("tag/v99.0.0", Some(""), true), Code::ReleaseFiles, "does not match"),
            ("file missing", release("tag/v99.0.0", None, false), Code::Io, "cannot be downloaded"),
            ("nothing published", release("", None, true), Code::Io, "no published version"),
            ("odd version", release("tag/v99.x", None, true), Code::Io, "no published version"),
            ("program does not start", release("tag/v99.0.0", None, true), Code::Io, "Cannot start"),
        ] {
            publish(site);
            let before = place.snapshot();
            let failure = place.run(update::update).unwrap_err();
            assert_eq!(failure.code, code, "{name}: {}", failure.message);
            assert!(failure.message.contains(said), "{name}: {}", failure.message);
            place.expect(&before, name);
        }
    }

    a_killed_install_is_completed_or_removed_later(place) {
        interrupted(place, Stop::Killed, false);
    }

    a_killed_update_is_completed_or_removed_later(place) {
        interrupted(place, Stop::Killed, true);
    }

    an_install_that_fails_midway_is_undone(place) {
        interrupted(place, Stop::DiskError, false);
    }

    an_update_that_fails_midway_can_be_repeated_or_removed(place) {
        interrupted(place, Stop::DiskError, true);
    }
}

fn interrupted(place: &Place, how: Stop, from_older: bool) {
    let stock = place.snapshot();
    place.install();
    let current = place.snapshot();
    place.uninstall();
    publish(Site::release(VERSION, b""));
    let finish = if from_older {
        update::update
    } else {
        commands::install
    };
    for writes in (0..).step_by(system::INTERRUPT_EVERY) {
        if from_older {
            place.install();
            place.set_version(OLD);
        }
        let label = format!("{how:?} after {writes} writes");
        stop_after(writes, how);
        let result = catch_unwind(AssertUnwindSafe(|| place.run(commands::install)));
        if !was_stopped() {
            assert!(writes > 5, "{label}");
            return;
        }
        if let Ok(Err(failure)) = result {
            assert!(failure.message.contains("the disk is full"), "{label}");
            if from_older {
                let recorded = Record::read(&place.home).unwrap().modranth_version;
                let hook = fs::read(place.hook()).unwrap();
                assert_eq!(hook, library(&recorded), "{label}");
            } else {
                place.expect(&stock, &label);
            }
        }
        if writes % 2 == 0 {
            place.run(finish).unwrap();
            place.expect(&current, &label);
        }
        place.uninstall();
        place.expect(&stock, &label);
    }
}
