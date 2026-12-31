use std::fs::{self, OpenOptions};
use std::os::windows::fs::OpenOptionsExt;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::ptr::null_mut;

use hook_core::PROGRAM_FILE;
use serde_json::{Value, json};
use windows_sys::Win32::System::Registry::{
    HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_ALL_ACCESS, RegOpenKeyExW,
    RegOverridePredefKey,
};

use super::cases::{self, cases};
use super::place::{Place, Snapshot, close};
use super::site::{Site, publish};
use super::{Stop, library, stop_after, was_stopped};
use crate::auto_update;
use crate::commands;
use crate::engine::Done;
use crate::failure::Code;
use crate::files::aside_path;
use crate::graphics::windows as graphics;
use crate::platform::{hidden_command, wide};
use crate::release::VERSION;
use crate::update;

pub const USER: &str = "Jörg Müller";
pub const SHELL: &str = r"C:\Windows\System32\cmd.exe";
pub const INTERRUPT_EVERY: usize = 3;
pub const CACHE: &str = "Microsoft";
const APP_EXE: &str = "Modrinth App.exe";
const TEST_KEY: &str = r"Software\modranth-cli-test";
const USER_PATH: &str = r"%USERPROFILE%\Eigene Werkzeuge;C:\Übung";

fn key(root: &Path) -> String {
    let outer = root.parent().unwrap().file_name().unwrap();
    format!(r"HKCU\{TEST_KEY}\{}", outer.display())
}

fn reg(arguments: &[&str]) -> String {
    let output = hidden_command("reg").args(arguments).output().unwrap();
    String::from_utf8_lossy(&output.stdout).into_owned()
}

fn set(root: &Path, sub: &str, name: &str, kind: &str, text: &str) {
    let key = format!(r"{}\{sub}", key(root));
    reg(&["add", &key, "/v", name, "/t", kind, "/d", text, "/f"]);
}

fn redirect(from: HKEY, root: &Path) {
    let key = key(root);
    let mut opened = null_mut();
    unsafe {
        let name = wide(key.trim_start_matches(r"HKCU\"));
        let found = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            name.as_ptr(),
            0,
            KEY_ALL_ACCESS,
            &mut opened,
        );
        assert_eq!(found, 0);
        assert_eq!(RegOverridePredefKey(from, opened), 0);
    }
}

pub fn confine(command: &mut Command, root: &Path) {
    command.env("LOCALAPPDATA", root);
}

pub fn prepare(root: &Path) -> PathBuf {
    let app = root.join("Modrinth App");
    for folder in [
        app.clone(),
        root.join("Temp"),
        root.join(r"modranth-cli-test\Programs"),
    ] {
        fs::create_dir_all(folder).unwrap();
    }
    place_app(&app);
    let environment = format!(r"{TEST_KEY}\Environment");
    set(root, &environment, "Path", "REG_EXPAND_SZ", USER_PATH);
    redirect(HKEY_CURRENT_USER, root);
    app
}

pub fn place_app(app: &Path) {
    fs::create_dir_all(app).unwrap();
    fs::write(app.join(APP_EXE), library("")).unwrap();
}

pub fn app_program(app: &Path) -> PathBuf {
    app.join(APP_EXE)
}

pub fn running_program(app: &Path) -> PathBuf {
    app.join("running.exe")
}

pub fn clean_up(root: &Path) {
    reg(&["delete", &key(root), "/f"]);
}

pub fn registry(root: &Path) -> Snapshot {
    let text = reg(&["query", &format!(r"{}\{TEST_KEY}", key(root)), "/s"]);
    let mut key = "";
    let mut values = Snapshot::new();
    for line in text.lines().filter(|line| !line.is_empty()) {
        if line.starts_with("HKEY") {
            key = line;
        } else {
            values.insert(format!("{key}{line}"), String::new());
        }
    }
    values
}

pub fn pack(program: &[u8]) -> Vec<u8> {
    program.to_vec()
}

pub fn check_started(done: &Done) {
    assert_ne!(done.headline, "Modranth was updated.");
}

pub fn shortcut(place: &Place) -> PathBuf {
    place.root.join(r"modranth-cli-test\Programs\Modranth.lnk")
}

pub fn damages(place: &Place) -> Vec<(&'static str, cases::Damage)> {
    let link = shortcut(place);
    let environment = format!(r"{}\{TEST_KEY}\Environment", key(&place.root));
    let entry = format!(r"{}\{TEST_KEY}\Uninstall\modranth", key(&place.root));
    let root = place.root.clone();
    vec![
        (
            "Start menu entry missing",
            Box::new(move || fs::remove_file(&link).unwrap()),
        ),
        (
            "not on the PATH",
            Box::new(move || {
                let text = ["/v", "Path", "/t", "REG_EXPAND_SZ", "/d", USER_PATH, "/f"];
                reg(&[&["add", environment.as_str()][..], &text].concat());
            }),
        ),
        (
            "entry in Installed apps missing",
            Box::new(move || {
                reg(&["delete", &entry, "/f"]);
            }),
        ),
        (
            "entry in Installed apps damaged",
            Box::new(move || {
                let sub = format!(r"{TEST_KEY}\Uninstall\modranth");
                set(&root, &sub, "UninstallString", "REG_SZ", "gone");
            }),
        ),
    ]
}

pub fn wrong_apps(place: &Place) -> Vec<(PathBuf, Code)> {
    let other = place.root.join("other program");
    fs::create_dir_all(&other).unwrap();
    fs::copy(SHELL, other.join(APP_EXE)).unwrap();
    let unnamed = place.root.join("program without a name");
    place_app(&unnamed);
    vec![
        (unnamed, Code::NotModrinthApp),
        (place.root.join("no such folder"), Code::AppNotFound),
        (place.root.join("Temp"), Code::AppNotFound),
        (other, Code::NotModrinthApp),
    ]
}

cases! {
    a_library_of_another_program_is_never_touched(place) {
        let stock = place.snapshot();
        fs::write(place.hook(), "a library of somebody else").unwrap();
        for job in [commands::install, commands::uninstall] {
            place.refuses(&place.options(), job, Code::ForeignFile);
        }
        fs::remove_file(place.hook()).unwrap();
        place.install();
        fs::write(place.hook(), &library("")[..90]).unwrap();
        assert_eq!(place.run(commands::uninstall).unwrap_err().code, Code::ForeignFile);
        assert!(place.hook().exists());
        fs::remove_file(place.hook()).unwrap();
        place.expect(&stock, "");
    }

    an_uninstall_that_fails_can_be_started_again(place) {
        const SHARE_READ: u32 = 1;
        let stock = place.snapshot();
        place.install();
        let before = place.snapshot();
        let in_use = OpenOptions::new().read(true).share_mode(SHARE_READ).open(place.hook()).unwrap();
        assert_eq!(place.run(commands::uninstall).unwrap_err().code, Code::Io);
        drop(in_use);
        place.expect(&before, "");
        place.uninstall();
        place.expect(&stock, "");
    }

    a_start_menu_entry_of_another_program_stays(place) {
        fs::write(shortcut(place), "not ours").unwrap();
        let stock = place.snapshot();
        assert_eq!(place.run(commands::install).unwrap().notes.len(), 2);
        assert_eq!(fs::read(shortcut(place)).unwrap(), b"not ours");
        place.uninstall();
        place.expect(&stock, "");
        assert_eq!(fs::read(shortcut(place)).unwrap(), b"not ours");
    }

    a_program_in_use_can_be_replaced_and_removed(place) {
        let stock = place.snapshot();
        place.install();
        let program = place.home.join(PROGRAM_FILE);
        let use_it = || {
            fs::copy(SHELL, &program).unwrap();
            place.start(&program)
        };
        let replacements: [fn(&Place); 2] = [
            |place| assert_eq!(place.repair(), "Modranth is repaired."),
            |place| commands::place_while_running(&place.options()).unwrap(),
        ];
        for replace in replacements {
            let running = use_it();
            replace(place);
            assert_eq!(fs::read(&program).unwrap(), commands::own_program().unwrap());
            close(running);
        }
        let running = use_it();
        place.uninstall();
        assert!(!place.home.exists());
        close(running);
        place.install();
        place.uninstall();
        place.expect(&stock, "");
    }

    a_stop_while_a_file_in_use_is_replaced_strands_nothing(place) {
        place.install();
        let current = place.snapshot();
        let program = place.home.join(PROGRAM_FILE);
        let old = [&fs::read(SHELL).unwrap()[..], b"modranth-hook-version=0.0.9;"].concat();
        for (path, how, writes) in [
            (&program, Stop::Killed, 1),
            (&program, Stop::Killed, 2),
            (&program, Stop::DiskError, 2),
            (&place.hook(), Stop::Killed, 3),
            (&place.hook(), Stop::Killed, 4),
            (&place.hook(), Stop::DiskError, 4),
        ] {
            for _ in 0..4 {
                let label = format!("{} {how:?} {writes}", path.display());
                fs::write(path, &old).unwrap();
                let running = place.start(path);
                stop_after(writes, how);
                let _ = catch_unwind(AssertUnwindSafe(|| {
                    commands::place_while_running(&place.options())
                }));
                assert!(was_stopped(), "{label}");
                assert!(program.exists() && place.hook().exists(), "{label}");
                commands::place_while_running(&place.options()).unwrap();
                close(running);
                place.install();
                place.expect(&current, &label);
            }
        }
    }

    a_file_that_was_only_moved_aside_comes_back(place) {
        place.install();
        let current = place.snapshot();
        publish(Site::release(VERSION, b""));
        for job in [commands::install, commands::repair, update::update] {
            for path in [place.home.join(PROGRAM_FILE), place.hook()] {
                fs::rename(&path, aside_path(&path)).unwrap();
                commands::settle(&place.home, &place.app);
                assert!(path.exists());
                fs::rename(&path, aside_path(&path)).unwrap();
                auto_update::begin_change(&place.home).unwrap();
                place.run(job).unwrap();
                place.expect(&current, "");
            }
        }
    }

    files_in_use_leave_nothing_behind_on_another_drive(place) {
        let temp = place.root.join("Temp");
        fs::remove_dir(&temp).unwrap();
        fs::write(&temp, "no folder").unwrap();
        let stock = place.snapshot();
        place.install();
        let old = [&fs::read(SHELL).unwrap()[..], b"modranth-hook-version=0.0.9;"].concat();
        let running: Vec<_> = (0..3)
            .flat_map(|_| {
                let files = [place.home.join(PROGRAM_FILE), place.hook()];
                let running = files.map(|file| {
                    fs::write(&file, &old).unwrap();
                    place.start(&file)
                });
                commands::place_while_running(&place.options()).unwrap();
                running
            })
            .collect();
        running.into_iter().for_each(close);
        place.uninstall();
        place.expect(&stock, "");
    }

    the_app_is_found_where_its_installer_registered_it(place) {
        let moved = place.root.join("Spiele für alle");
        fs::rename(&place.app, &moved).unwrap();
        let sub = format!(r"{TEST_KEY}\Uninstall\Modrinth App");
        let quoted = format!("\"{}\"", moved.display());
        set(&place.root, &sub, "InstallLocation", "REG_SZ", &quoted);
        place.install();
        assert!(moved.join("pdh.dll").exists());
    }

    smart_app_control_stops_the_install(place) {
        let policy = r"SYSTEM\CurrentControlSet\Control\CI\Policy";
        set(&place.root, policy, "VerifiedAndReputablePolicyState", "REG_DWORD", "1");
        redirect_machine(place);
        place.refuses(&place.options(), commands::install, Code::SmartAppControl);
    }

    the_graphics_choice_keeps_the_value_and_gives_it_back(place) {
        let folder = place.root.join("Jäva 21").join("bin");
        fs::create_dir_all(folder.join("server")).unwrap();
        for file in [folder.join("javaw.exe"), folder.join("other.exe"), folder.join(r"server\jvm.dll")] {
            fs::write(file, "").unwrap();
        }
        let java = folder.join("javaw.exe").display().to_string();
        let program = graphics::real_java(&java).unwrap();
        assert_eq!(graphics::real_java(&java.to_uppercase().replace("JÄVA", "Jäva")), Some(program.clone()));
        assert_eq!(
            graphics::real_java(&folder.display().to_string()),
            Some(program.clone())
        );
        let kit = place.root.join("jdk1.8.0_442");
        fs::create_dir_all(kit.join("bin")).unwrap();
        fs::create_dir_all(kit.join(r"jre\bin\server")).unwrap();
        fs::write(kit.join(r"jre\bin\server\jvm.dll"), "").unwrap();
        fs::write(kit.join(r"bin\javaw.exe"), "").unwrap();
        assert!(graphics::real_java(&kit.join(r"bin\javaw.exe").display().to_string()).is_some());
        fs::write(place.root.join("javaw.exe"), "").unwrap();
        let bare = place.root.join("javaw.exe").display().to_string();
        let around = folder.join(r"..\bin\javaw.exe").display().to_string();
        let other = folder.join("other.exe").display().to_string();
        for wrong in [&bare, &around, &other, "javaw.exe", r"\\localhost\C$\javaw.exe", r"C:javaw.exe"] {
            assert_eq!(graphics::real_java(wrong), None, "{wrong}");
        }
        let ask = |mut question: Value| {
            question["program"] = java.as_str().into();
            graphics::answer(&question, Value::Null)
        };
        let set_value = |value: &str| {
            set(&place.root, r"Software\Microsoft\DirectX\UserGpuPreferences", &program, "REG_SZ", value);
        };
        let strong = || ask(json!({"choose": "strong"}));
        let back = |on: &Value| ask(json!({"choose": "back", "before": on["before"], "after": on["value"]}));
        for (before, after) in [
            (None, "GpuPreference=2;"),
            (Some("GpuPreference=1;"), "GpuPreference=2;"),
            (Some("AutoHDREnable=0"), "AutoHDREnable=0;GpuPreference=2;"),
            (Some("SwapEffectUpgradeEnable=1;GpuPreference=0;AutoHDREnable=0;"), "SwapEffectUpgradeEnable=1;GpuPreference=2;AutoHDREnable=0;"),
        ] {
            if let Some(before) = before {
                set_value(before);
            }
            let on = strong();
            assert_eq!((&on["choice"], &on["value"], &on["before"]), (&json!("2"), &json!(after), &json!(before)));
            assert_eq!(back(&on)["value"], json!(before));
            set_value("GpuPreference=1;");
            assert_eq!(back(&on)["value"], "GpuPreference=1;");
            back(&strong());
        }
        let on = strong();
        set_value("GpuPreference=2;AutoHDREnable=1;");
        assert_eq!(back(&on)["value"], "GpuPreference=1;AutoHDREnable=1;");
        for own in ["SpecificAdapter=4318&9861&1&2;GpuPreference=1073741824;", "GpuPreference=1073741824;", "SpecificAdapter=4318;GpuPreference=2;"] {
            set_value(own);
            for told in [strong(), back(&on)] {
                assert_eq!((&told["choice"], &told["value"]), (&json!("own"), &json!(own)));
            }
        }
    }
}

fn redirect_machine(place: &Place) {
    unsafe { assert_eq!(RegOverridePredefKey(HKEY_CURRENT_USER, null_mut()), 0) };
    redirect(HKEY_LOCAL_MACHINE, &place.root);
    redirect(HKEY_CURRENT_USER, &place.root);
}
