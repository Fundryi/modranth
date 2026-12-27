use std::fs::{self, File};
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, SystemTime};

use hook_core::PROGRAM_FILE;

use super::cases::{self, cases};
use super::library;
use super::place::{Place, Snapshot};
use crate::commands;
use crate::engine::{Done, Health};
use crate::failure::Code;
use crate::platform::{self, ASSET};
use crate::record::{self, Record};

pub const USER: &str = "Jörg";
pub const SHELL: &str = "/bin/sh";
pub const INTERRUPT_EVERY: usize = 1;
pub const CACHE: &str = ".cache";
const MENU: &str = ".local/share/applications/Modrinth App.desktop";
const DEFAULTS: &str = ".config/mimeapps.list";
const COMMAND: &str = ".local/bin/modranth";

pub fn confine(command: &mut Command, root: &Path) {
    for name in [
        "XDG_DATA_HOME",
        "XDG_CONFIG_HOME",
        "XDG_DATA_DIRS",
        "LD_PRELOAD",
    ] {
        command.env_remove(name);
    }
    command.env("HOME", root).env("PATH", root.join("tools"));
}

fn executable(path: &Path, data: &[u8]) {
    fs::write(path, data).unwrap();
    fs::set_permissions(path, fs::Permissions::from_mode(0o755)).unwrap();
}

pub fn prepare(root: &Path) -> PathBuf {
    let tools = root.join("tools");
    fs::create_dir_all(&tools).unwrap();
    for tool in ["tar", "gzip"] {
        symlink(Path::new("/usr/bin").join(tool), tools.join(tool)).unwrap();
    }
    executable(
        &tools.join("xdg-mime"),
        b"#!/bin/sh\n[ ! -f \"$HOME/handler\" ] || { read -r id < \"$HOME/handler\"; echo \"$id\"; }\n",
    );
    executable(&tools.join("update-desktop-database"), b"#!/bin/sh\n");
    let script = root.with_file_name("install");
    fs::write(script, "echo 'Modranth was updated.'\necho \"$@\"\n").unwrap();
    let app = root.join("Applications/Modrinth App für alle.AppImage");
    place_app(&app);
    app
}

pub fn place_app(app: &Path) {
    fs::create_dir_all(app.parent().unwrap()).unwrap();
    let mut image = library("");
    image[8..11].copy_from_slice(b"AI\x02");
    executable(app, &image);
}

pub fn app_program(app: &Path) -> PathBuf {
    app.to_path_buf()
}

pub fn running_program(app: &Path) -> PathBuf {
    app.to_path_buf()
}

pub fn clean_up(_root: &Path) {}

pub fn registry(_root: &Path) -> Snapshot {
    Snapshot::new()
}

pub fn pack(program: &[u8]) -> Vec<u8> {
    let folder = std::env::current_dir().unwrap();
    let name = ASSET.trim_end_matches(".tar.gz");
    executable(&folder.join(name), program);
    let tar = Command::new("tar").args(["-cz", name]).output().unwrap();
    assert!(tar.status.success());
    tar.stdout
}

pub fn check_started(done: &Done) {
    assert_eq!(done.headline, "Modranth was updated.");
    assert_eq!(done.notes, ["--allow-unknown-app"]);
}

pub fn damages(place: &Place) -> Vec<(&'static str, cases::Damage)> {
    [
        ("menu entry missing", MENU),
        (
            "entry for packs missing",
            ".local/share/applications/modranth-mrpack.desktop",
        ),
        (
            "own menu entry missing",
            ".local/share/applications/modranth.desktop",
        ),
        (
            "own icon missing",
            ".local/share/icons/hicolor/scalable/apps/modranth.svg",
        ),
        ("command missing", COMMAND),
        ("default programs missing", DEFAULTS),
    ]
    .into_iter()
    .map(|(name, file)| {
        let path = place.root.join(file);
        let damage: cases::Damage = Box::new(move || fs::remove_file(&path).unwrap());
        (name, damage)
    })
    .collect()
}

pub fn wrong_apps(place: &Place) -> Vec<(PathBuf, Code)> {
    let file = |name: &str| place.root.join(name);
    let mut marked = library("").to_vec();
    marked.extend(b"modrinth/theseus/");
    executable(&file("another package"), &marked);
    executable(&file("other program"), &library(""));
    fs::copy(&place.app, file("not allowed to run")).unwrap();
    let mode = fs::Permissions::from_mode(0o644);
    fs::set_permissions(file("not allowed to run"), mode).unwrap();
    vec![
        (file("no such file"), Code::AppNotFound),
        (file("tools"), Code::AppNotFound),
        (file("not allowed to run"), Code::AppNotFound),
        (file("another package"), Code::NotModrinthApp),
        (file("other program"), Code::NotModrinthApp),
    ]
}

cases! {
    a_menu_entry_of_another_program_is_never_touched(place) {
        let menu = place.root.join(MENU);
        fs::create_dir_all(menu.parent().unwrap()).unwrap();
        fs::write(&menu, "[Desktop Entry]\nExec=other\n").unwrap();
        place.refuses(&place.options(), commands::install, Code::ForeignFile);
        fs::remove_file(&menu).unwrap();
        place.install();
        fs::write(&menu, "[Desktop Entry]\nExec=other\n").unwrap();
        place.refuses(&place.options(), commands::repair, Code::ForeignFile);
        assert_eq!(place.run(commands::uninstall).unwrap_err().code, Code::ForeignFile);
        assert_eq!(fs::read_to_string(&menu).unwrap(), "[Desktop Entry]\nExec=other\n");
        assert!(!place.home.exists());
    }

    own_changes_to_the_menu_entry_are_kept(place) {
        place.install();
        let menu = place.root.join(MENU);
        let text = fs::read_to_string(&menu).unwrap().replace("Name=Modrinth App", "Name=Mine");
        fs::write(&menu, &text).unwrap();
        place.install();
        assert_eq!(fs::read_to_string(&menu).unwrap(), text);
        place.uninstall();
        let copy = menu.with_file_name("Modrinth App.desktop.changed-1");
        assert_eq!(fs::read_to_string(copy).unwrap(), text);
        assert!(!menu.exists());
    }

    default_programs_of_the_user_stay(place) {
        let defaults = place.root.join(DEFAULTS);
        fs::create_dir_all(defaults.parent().unwrap()).unwrap();
        for (text, handler) in [
            ("[Default Applications]\ntext/html=web.desktop;\n", None),
            ("[Default Applications]\nx-scheme-handler/modrinth=other.desktop;\n", None),
            ("# mine\n", Some("other.desktop\n")),
        ] {
            fs::write(&defaults, text).unwrap();
            if let Some(id) = handler {
                fs::write(place.root.join("handler"), id).unwrap();
            }
            let stock = place.snapshot();
            place.install();
            let changed = fs::read_to_string(&defaults).unwrap();
            assert!(changed.contains(text.trim_start_matches("[Default Applications]\n")));
            assert_eq!(changed.contains("modrinth=Modrinth App.desktop"), text.contains("html"));
            place.uninstall();
            place.expect(&stock, text);
        }
    }

    a_settings_file_that_cannot_be_read_stops_nothing(place) {
        let defaults = place.root.join(DEFAULTS);
        place.install();
        let mut text = fs::read(&defaults).unwrap();
        text.push(0xff);
        fs::write(&defaults, &text).unwrap();
        fs::remove_file(place.root.join(COMMAND)).unwrap();
        assert_eq!(place.repair(), "Modranth is repaired.");
        let done = place.run(commands::uninstall).unwrap().to_string();
        assert!(done.contains("mimeapps.list cannot be read"), "{done}");
        assert!(done.contains("modrinth=Modrinth App.desktop;"), "{done}");
        assert_eq!(fs::read(&defaults).unwrap(), text);
        assert!(!place.home.exists() && !place.root.join(MENU).exists());
        place.install();
        place.uninstall();
        assert_eq!(fs::read(&defaults).unwrap(), text);
    }

    an_appimage_that_cannot_be_unpacked_is_named(place) {
        let mut image = fs::read(SHELL).unwrap();
        image[8..11].copy_from_slice(b"AI\x02");
        image.extend(b"--appimage-extract");
        executable(&place.app, &image);
        let said = place.refuses(&place.options(), commands::install, Code::Io);
        assert!(said.contains("cannot be unpacked"), "{said}");
        assert_eq!(place.state().apps.len(), 1);
    }

    a_replaced_appimage_is_known_whatever_the_clock_says(place) {
        place.install();
        let links = Record::read(&place.home).unwrap().links;
        assert!(platform::is_unchanged_image(&place.app, &links));
        let record = File::options().write(true).open(place.home.join(record::FILE)).unwrap();
        record.set_modified(SystemTime::now() + Duration::from_secs(3600)).unwrap();
        let new = place.root.join("new");
        fs::copy(&place.app, &new).unwrap();
        fs::rename(&new, &place.app).unwrap();
        assert!(!platform::is_unchanged_image(&place.app, &links));
    }

    a_command_of_another_program_stays(place) {
        let command = place.root.join(COMMAND);
        fs::create_dir_all(command.parent().unwrap()).unwrap();
        fs::write(&command, "not ours").unwrap();
        let stock = place.snapshot();
        place.install();
        place.uninstall();
        place.expect(&stock, "");
    }

    a_folder_the_menu_entry_cannot_use_is_refused(place) {
        for name in ["with space", "with:colon", "with=sign"] {
            let mut options = place.options();
            options.home = place.root.join(name);
            place.refuses(&options, commands::install, Code::UnusablePath);
        }
    }

    an_archive_with_other_content_is_refused(place) {
        place.install();
        let before = place.snapshot();
        for data in [&b"no program"[..], b""] {
            super::site::publish(super::site::Site::release("99.0.0", data));
            let failure = place.run(crate::update::update).unwrap_err();
            assert!(failure.message.contains("cannot be unpacked"), "{}", failure.message);
            place.expect(&before, "");
        }
    }

    the_command_starts_the_installed_program(place) {
        place.install();
        let program = place.home.join(PROGRAM_FILE);
        assert_eq!(fs::read_link(place.root.join(COMMAND)).unwrap(), program);
        let mode = || fs::metadata(&program).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(), 0o755);
        fs::set_permissions(&program, fs::Permissions::from_mode(0o644)).unwrap();
        assert_eq!(place.state().health, Health::Broken);
        assert_eq!(place.repair(), "Modranth is repaired.");
        assert_eq!(mode(), 0o755);
    }
}
