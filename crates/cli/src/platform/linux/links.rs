use std::ffi::{CString, c_char, c_int};
use std::fs;
use std::os::unix::ffi::OsStrExt;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::SystemTime;

use serde_json::{Value, json};

use super::entry::{self, ID, LINK_TYPE, Launch, OWN_ICON, OWN_ID, OwnLaunch, PACK_ID, PACK_TYPE};
use super::{
    absolute_variable, config_home, data_home, defaults, extract, image_stamp, is_image,
    is_unchanged_image, sha256,
};
use crate::commands::{Action, Part};
use crate::failure::{Code, Failure, IoContext};
use crate::files::{commit_temp, read_if_present, temp_path, write_atomic, write_temp};
use crate::platform::{PROGRAM_FILE, Unlinked};
use crate::turn;

pub const ICON_FILE: &str = "app-icon.png";
const ICON_IN_IMAGE: &str = "usr/share/icons/hicolor/256x256@2/apps/ModrinthApp.png";
const KINDS: [(&str, &str); 2] = [
    ("modrinth:// links", LINK_TYPE),
    (".mrpack files", PACK_TYPE),
];

type Note = (String, String);

struct Places {
    applications: PathBuf,
    menu: PathBuf,
    pack: PathBuf,
    own: PathBuf,
    own_icon: PathBuf,
    icon_theme: PathBuf,
    cache: PathBuf,
    defaults: PathBuf,
    command: PathBuf,
}

impl Places {
    fn find() -> Result<Self, Failure> {
        let missing = || Failure::new(Code::Io, "Cannot find your home folder: HOME is not set.");
        let data = data_home().ok_or_else(missing)?;
        let applications = data.join("applications");
        let icon_theme = data.join("icons/hicolor");
        Ok(Self {
            menu: applications.join(ID),
            pack: applications.join(PACK_ID),
            own: applications.join(OWN_ID),
            own_icon: icon_theme.join("scalable/apps").join(OWN_ICON),
            icon_theme,
            cache: applications.join("mimeinfo.cache"),
            applications,
            defaults: config_home().ok_or_else(missing)?.join("mimeapps.list"),
            command: absolute_variable("HOME")
                .ok_or_else(missing)?
                .join(".local/bin")
                .join(PROGRAM_FILE),
        })
    }
}

enum EntryState {
    Absent,
    Ours(Vec<u8>),
    Foreign,
}

fn entry_state(path: &Path) -> Result<EntryState, Failure> {
    if path.is_symlink() || path.is_dir() {
        return Ok(EntryState::Foreign);
    }
    Ok(match read_if_present(path)? {
        None => EntryState::Absent,
        Some(data) if entry::is_ours(&data) => EntryState::Ours(data),
        Some(_) => EntryState::Foreign,
    })
}

struct Entry {
    path: PathBuf,
    text: String,
    part: Part,
    edited: bool,
}

impl Entry {
    fn is_written(&self) -> bool {
        self.part.action != Action::Keep
    }

    fn plan(
        path: &Path,
        kind: &'static str,
        text: String,
        is_used_by: impl Fn(&str) -> bool,
    ) -> Result<Self, Failure> {
        let state = entry_state(path)?;
        let (action, edited) = match state {
            EntryState::Absent => (Action::Place, false),
            EntryState::Foreign => {
                return Err(Failure::new(
                    Code::ForeignFile,
                    format!(
                        "{} exists already and is not from Modranth. It is left alone, nothing was changed.\n\
                         Move it to another folder and try again to let Modranth place its own file.",
                        path.display()
                    ),
                ));
            }
            EntryState::Ours(data) if data == text.as_bytes() => (Action::Keep, false),
            EntryState::Ours(data) if entry::is_untouched(&data) => (Action::Replace, false),
            EntryState::Ours(data) if is_used_by(&String::from_utf8_lossy(&data)) => {
                (Action::Keep, true)
            }
            EntryState::Ours(_) => {
                return Err(Failure::new(
                    Code::ForeignFile,
                    format!(
                        "{} was changed by hand and starts something else than this app with Modranth.\n\
                         It is left alone, nothing was changed. Move it to another folder and try again.",
                        path.display()
                    ),
                ));
            }
        };
        Ok(Self {
            path: path.to_path_buf(),
            text,
            part: Part::new(kind, action, path.display().to_string()),
            edited,
        })
    }
}

pub struct Links {
    places: Places,
    entries: [Entry; 4],
    icon: Option<(Part, PathBuf, Vec<u8>)>,
    command: Part,
    command_target: PathBuf,
    add_defaults: Vec<String>,
    default_parts: Vec<Part>,
    notes: Vec<Note>,
    hints: Vec<Note>,
    record: Value,
}

impl Links {
    pub fn plan(
        app: &Path,
        home: &Path,
        hook: &Path,
        old: Option<&Value>,
    ) -> Result<Self, Failure> {
        let places = Places::find()?;
        let launch = Launch::new(hook, app)?;
        let own_launch = OwnLaunch::new(&home.join(PROGRAM_FILE))?;
        let image = image_stamp(app);
        let icon_path = home.join(ICON_FILE);
        let icon_data = if !is_image(app) {
            None
        } else if let Some(data) = icon_in_place(app, &icon_path, old) {
            Some(data)
        } else {
            extract(app, ICON_IN_IMAGE)?
        };
        let icon = icon_data
            .map(|data| -> Result<_, Failure> {
                Ok((Part::file("the icon", &icon_path, &data)?, icon_path, data))
            })
            .transpose()?;
        let icon_name = match &icon {
            Some((_, path, _)) => path.to_string_lossy(),
            None => "ModrinthApp".into(),
        };
        let menu_text = launch.menu_entry(&icon_name)?;
        let pack_text = launch.pack_entry(&icon_name)?;
        let entries = [
            Entry::plan(&places.menu, "the menu entry", menu_text, |entry| {
                launch.is_used_by(entry)
            })?,
            Entry::plan(
                &places.pack,
                "the entry for .mrpack files",
                pack_text,
                |entry| launch.is_used_by(entry),
            )?,
            Entry::plan(
                &places.own_icon,
                "the icon of Modranth",
                entry::own_icon()?,
                |_| true,
            )?,
            Entry::plan(
                &places.own,
                "Modranth in the app menu",
                own_launch.menu_entry()?,
                |entry| own_launch.is_used_by(entry),
            )?,
        ];

        let mut notes: Vec<Note> = entries
            .iter()
            .filter(|entry| entry.edited)
            .map(|entry| {
                (
                    format!("Your own changes to {} were kept.", entry.part.name),
                    entry.part.place.clone(),
                )
            })
            .collect();
        let mut hints: Vec<Note> = Vec::new();
        let command_target = home.join(PROGRAM_FILE);
        let command_action = match fs::read_link(&places.command) {
            Ok(target) if target == command_target => Action::Keep,
            _ if places.command.symlink_metadata().is_err() => Action::Place,
            _ => {
                hints.push((
                    "The command modranth belongs to another program, so it was left alone."
                        .to_owned(),
                    places.command.display().to_string(),
                ));
                Action::Keep
            }
        };
        let command = Part::new(
            "the command modranth",
            command_action,
            places.command.display().to_string(),
        );
        if !on_path(&places.command) {
            hints.push((
                "The command modranth works after you log out and in again, or once ~/.local/bin is in your PATH.".to_owned(),
                String::new(),
            ));
        }
        let mut add_defaults = Vec::new();
        let mut default_parts = Vec::new();
        let text = read_text(&places.defaults);
        let is_unreadable = text.is_err();
        let text = text.unwrap_or_default();
        let record_lost = old.is_none()
            && entries
                .iter()
                .any(|entry| entry.part.action != Action::Place);
        let mut ours: Vec<String> = strings(old, "defaults")
            .chain(
                KINDS
                    .iter()
                    .filter(|_| record_lost)
                    .map(|(_, kind)| (*kind).to_owned()),
            )
            .filter(|kind| is_unreadable || defaults::has_our_line(&text, kind))
            .collect();
        let blocked = blocked(&places.defaults);
        let mut unset = Vec::new();
        for (label, kind) in KINDS {
            let name = if kind == LINK_TYPE {
                "the opening of modrinth:// links"
            } else {
                "the opening of .mrpack files"
            };
            let place = places.defaults.display().to_string();
            let own = defaults::handler(&text, kind);
            let other = match (current_handler(kind), &own) {
                (Handler::Found(id), _) if !is_our_id(&id) => Some(id),
                (_, Some(id)) if !is_our_id(id) => Some(id.clone()),
                (_, Some(_)) => {
                    default_parts.push(Part::new(name, Action::Keep, place));
                    continue;
                }
                (Handler::Unknown, None) if blocked.is_none() => {
                    notes.push((
                        format!("This system does not tell which program opens {label}, so that was not set."),
                        format!(
                            "To open them with Modranth, add this line below [Default Applications] in\n  {place}:\n  {}",
                            defaults::our_line(kind)
                        ),
                    ));
                    continue;
                }
                _ => None,
            };
            if let Some(id) = other {
                let program = if id.is_empty() { "no program" } else { &id };
                notes.push((
                    format!("{label} still open with {program}, as set on this system."),
                    format!(
                        "To open them with Modranth: xdg-mime default \"{}\" {kind}",
                        entry::handler_for(kind)
                    ),
                ));
            } else if blocked.is_some() {
                unset.push((label, kind));
            } else {
                default_parts.push(Part::new(name, Action::Place, place));
                add_defaults.push(kind.to_owned());
                ours.push(kind.to_owned());
            }
        }
        if let Some(why) = blocked.filter(|_| !unset.is_empty()) {
            notes.push((
                "Links and packs do not open with Modranth: the settings file for that cannot be changed.".to_owned(),
                unset_note(&places.defaults, why, &unset),
            ));
        }
        if std::env::var_os("LD_PRELOAD").is_some_and(|v| !v.is_empty()) {
            hints.push((
                "LD_PRELOAD is set here. The menu entry replaces it for the Modrinth App."
                    .to_owned(),
                String::new(),
            ));
        }

        let mut created: Vec<String> = strings(old, "created").collect();
        let mut create = |path: &Path| {
            let path = path.to_string_lossy().into_owned();
            if !created.contains(&path) {
                created.push(path);
            }
        };
        if command.action == Action::Place {
            places
                .command
                .parent()
                .into_iter()
                .flat_map(missing_folders)
                .for_each(&mut create);
        }
        if entries.iter().any(Entry::is_written) {
            if !places.cache.exists() {
                create(&places.cache);
            }
            entries
                .iter()
                .filter_map(|entry| entry.path.parent())
                .flat_map(missing_folders)
                .for_each(&mut create);
        }
        if !add_defaults.is_empty() {
            if !places.defaults.exists() {
                create(&places.defaults);
            }
            places
                .defaults
                .parent()
                .into_iter()
                .flat_map(missing_folders)
                .for_each(&mut create);
        }
        if old.is_none() && home.exists() {
            folders_above_home().iter().for_each(|path| create(path));
        }
        created.sort();
        let added_section = old.is_some_and(|v| v["addedSection"] == true)
            || (!add_defaults.is_empty() && !defaults::has_section(&text));
        let icon_sum = icon
            .as_ref()
            .map(|(_, path, data)| sha256(data).at("hash", path))
            .transpose()?;
        let record = json!({
            "image": image,
            "icon": icon_sum,
            "defaults": ours,
            "addedSection": added_section,
            "created": created,
        });
        Ok(Self {
            places,
            entries,
            icon,
            command,
            command_target,
            add_defaults,
            default_parts,
            notes,
            hints,
            record,
        })
    }

    pub fn parts(&self) -> Vec<&Part> {
        let icon = self.icon.iter().map(|(part, _, _)| part);
        self.entries
            .iter()
            .map(|entry| &entry.part)
            .chain(icon)
            .chain([&self.command])
            .chain(&self.default_parts)
            .collect()
    }

    pub fn notes(&self) -> &[Note] {
        &self.notes
    }

    pub fn hints(&self) -> &[Note] {
        &self.hints
    }

    pub fn record(&self) -> Value {
        self.record.clone()
    }

    pub fn apply(&self) -> Result<(), Failure> {
        if let Some((_, path, data)) = &self.icon {
            write_atomic(path, data)?;
        }
        if self.command.action == Action::Place {
            let path = &self.places.command;
            if let Some(folder) = path.parent() {
                fs::create_dir_all(folder).at("create", folder)?;
            }
            symlink(&self.command_target, path).at("create", path)?;
        }
        for entry in self.entries.iter().filter(|entry| entry.is_written()) {
            if let Some(folder) = entry.path.parent() {
                fs::create_dir_all(folder).at("create", folder)?;
            }
            write_atomic(&entry.path, entry.text.as_bytes())?;
        }
        if self.entries.iter().any(Entry::is_written) {
            refresh(&self.places);
        }
        if !self.add_defaults.is_empty() {
            let text = read_text(&self.places.defaults)?;
            write_defaults(
                &self.places.defaults,
                &defaults::add(&text, &self.add_defaults),
            )?;
        }
        Ok(())
    }

    pub fn roll_back(&self, home: &Path, files: &[&Path]) -> bool {
        if !self
            .entries
            .iter()
            .all(|entry| entry.part.action == Action::Place)
        {
            return false;
        }
        let icon = self.icon.iter().map(|(_, path, _)| path.as_path());
        for path in files.iter().copied().chain(icon) {
            let _ = fs::remove_file(path);
        }
        let unlinked = unlink(home, Some(&self.record), false).is_ok_and(|u| u.kept.is_none());
        turn::remove_home(home);
        clean_up(Some(&self.record), false);
        unlinked && files.iter().all(|path| !path.exists())
    }
}

pub fn unlink(home: &Path, record: Option<&Value>, dry_run: bool) -> Result<Unlinked, Failure> {
    let places = Places::find()?;
    let mut done = Unlinked::default();
    let files = [&places.menu, &places.pack, &places.own_icon, &places.own];
    let text = read_text(&places.defaults);
    let ours: Vec<String> = strings(record, "defaults")
        .filter(|kind| {
            text.as_ref()
                .map_or(true, |text| defaults::has_our_line(text, kind))
        })
        .collect();
    if let Some(why) = blocked(&places.defaults).filter(|_| !ours.is_empty()) {
        let lines: Vec<String> = ours
            .iter()
            .map(|kind| format!("\n  {}", defaults::our_line(kind)))
            .collect();
        done.kept = Some(format!(
            "{} {why}, so these lines stay in it:{}\n\
             They do no harm. To remove them, delete them there by hand.",
            places.defaults.display(),
            lines.concat()
        ));
    } else if !ours.is_empty() {
        let drop_section = record.is_some_and(|v| v["addedSection"] == true);
        if !dry_run {
            write_defaults(
                &places.defaults,
                &defaults::remove(&text?, &ours, drop_section),
            )?;
        }
        for kind in &ours {
            done.lines.push(format!(
                "the line for {kind} in {}",
                places.defaults.display()
            ));
        }
    }

    for path in files.into_iter().chain([&resolved(&places.defaults)]) {
        let temp = temp_path(path);
        if temp.is_file() {
            if !dry_run {
                fs::remove_file(&temp).at("delete", &temp)?;
            }
            done.lines.push(temp.display().to_string());
        }
    }

    let mut stale_cache = places.cache.exists()
        && strings(record, "created").any(|path| Path::new(&path) == places.cache);
    for path in files {
        match entry_state(path).unwrap_or(EntryState::Foreign) {
            EntryState::Absent => {}
            EntryState::Foreign => done.foreign.push(path.clone()),
            EntryState::Ours(data) => {
                let line = path.display().to_string();
                if entry::is_untouched(&data) {
                    if !dry_run {
                        fs::remove_file(path).at("delete", path)?;
                    }
                    done.lines.push(line);
                } else {
                    let copy = free_name(path);
                    if !dry_run {
                        fs::rename(path, &copy).at("rename", path)?;
                    }
                    done.lines.push(format!(
                        "{line}\n    (it had your own changes, copy: {})",
                        copy.display()
                    ));
                }
                stale_cache = true;
            }
        }
    }
    if stale_cache && !dry_run {
        refresh(&places);
    }
    if fs::read_link(&places.command).is_ok_and(|target| target == home.join(PROGRAM_FILE)) {
        if !dry_run {
            fs::remove_file(&places.command).at("delete", &places.command)?;
        }
        done.lines.push(places.command.display().to_string());
    }
    Ok(done)
}

pub fn clean_up(record: Option<&Value>, dry_run: bool) -> Vec<String> {
    let mut created: Vec<PathBuf> = match record {
        Some(_) => strings(record, "created").map(PathBuf::from).collect(),
        None => folders_above_home(),
    };
    created.sort_by_key(|path| std::cmp::Reverse(path.components().count()));
    created
        .into_iter()
        .filter_map(|path| {
            if dry_run {
                path.exists()
                    .then(|| format!("{} (when empty)", path.display()))
            } else {
                delete_if_empty(&path).then(|| path.display().to_string())
            }
        })
        .collect()
}

pub fn status_lines(home: &Path, app: Option<&Path>) -> Vec<(&'static str, String)> {
    let Ok(places) = Places::find() else {
        return Vec::new();
    };
    let launch = app.map(|app| Launch::new(&home.join(super::HOOK_FILE), app));
    let start = |path: &Path| match (entry_state(path), &launch) {
        (Err(_), _) => Err("unknown, the menu entry cannot be read"),
        (Ok(EntryState::Absent), _) => Err("without Modranth, there is no Modranth menu entry"),
        (Ok(EntryState::Foreign), _) => {
            Err("without Modranth, the menu entry is not from Modranth")
        }
        (_, None) => Err("unknown, the app file was not found; name it with --app <file>"),
        (_, Some(Err(_))) => Err("unknown, a path cannot be used; \"modranth install\" says which"),
        (Ok(EntryState::Ours(data)), Some(Ok(launch)))
            if launch.is_used_by(&String::from_utf8_lossy(&data)) =>
        {
            Ok(())
        }
        _ => Err("without Modranth, the menu entry starts another file; run \"modranth install\""),
    };
    let menu = start(&places.menu);
    let route = |kind: &str| match current_handler(kind) {
        Handler::Unknown => "unknown, xdg-mime cannot tell which program opens them".to_owned(),
        Handler::NoneSet => "no program is set to open them".to_owned(),
        Handler::Found(id) if is_our_id(&id) => {
            let result = if id == PACK_ID {
                start(&places.pack)
            } else {
                menu
            };
            match result {
                Ok(()) => "with Modranth",
                Err(why) => why.split(',').next().unwrap_or(why),
            }
            .to_owned()
        }
        Handler::Found(id) => format!("opened by {id}"),
    };
    let packs = if pack_type_known() {
        route(PACK_TYPE)
    } else {
        "not opened by the app, this system does not know the file type".to_owned()
    };
    let mut lines = vec![
        (
            "Start from menu:",
            menu.err().unwrap_or("with Modranth").to_owned(),
        ),
        ("modrinth:// links:", route(LINK_TYPE)),
        (".mrpack files:", packs),
        ("From a terminal:", "without Modranth".to_owned()),
    ];
    if let (Ok(()), Some(why)) = (menu, blocked(&places.defaults)) {
        let text = read_text(&places.defaults).unwrap_or_default();
        let unset: Vec<_> = KINDS
            .into_iter()
            .filter(|(_, kind)| {
                defaults::handler(&text, kind).is_none()
                    && match current_handler(kind) {
                        Handler::Found(id) => is_our_id(&id),
                        _ => true,
                    }
            })
            .collect();
        if !unset.is_empty() {
            lines.push(("Defaults:", unset_note(&places.defaults, why, &unset)));
        }
    }
    if app.is_some_and(is_image) {
        lines.push((
            "AppImage itself:",
            "without Modranth (double-click on the file)".to_owned(),
        ));
    }
    lines
}

fn strings<'a>(record: Option<&'a Value>, key: &str) -> impl Iterator<Item = String> + use<'a> {
    record
        .and_then(|v| v[key].as_array())
        .into_iter()
        .flatten()
        .filter_map(|v| v.as_str().map(str::to_owned))
}

fn icon_in_place(app: &Path, icon: &Path, old: Option<&Value>) -> Option<Vec<u8>> {
    let old = old?;
    let recorded = old["icon"].as_str()?;
    let data = fs::read(icon).ok()?;
    let is_same = sha256(&data).is_ok_and(|sum| sum == recorded) && is_unchanged_image(app, old);
    is_same.then_some(data)
}

fn read_text(path: &Path) -> Result<String, Failure> {
    String::from_utf8(read_if_present(path)?.unwrap_or_default())
        .map_err(|e| Failure::io("read", path, e))
}

fn write_defaults(path: &Path, text: &str) -> Result<(), Failure> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).at("create", folder)?;
    }
    let target = resolved(path);
    let temp = write_temp(&target, text.as_bytes())?;
    if let Ok(old) = fs::metadata(&target) {
        fs::set_permissions(&temp, old.permissions()).at("write", &temp)?;
    }
    commit_temp(&temp, &target)
}

enum Handler {
    Found(String),
    NoneSet,
    Unknown,
}

fn current_handler(kind: &str) -> Handler {
    let output = Command::new("xdg-mime")
        .args(["query", "default", kind])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output();
    match output {
        Ok(output) if output.status.success() => {
            let id = String::from_utf8_lossy(&output.stdout).trim().to_owned();
            if id.is_empty() {
                Handler::NoneSet
            } else {
                Handler::Found(id)
            }
        }
        _ => Handler::Unknown,
    }
}

fn on_path(command: &Path) -> bool {
    let path = std::env::var_os("PATH").unwrap_or_default();
    command
        .parent()
        .is_some_and(|folder| std::env::split_paths(&path).any(|item| item == folder))
}

fn is_our_id(id: &str) -> bool {
    id == ID || id == PACK_ID
}

fn blocked(defaults: &Path) -> Option<&'static str> {
    if defaults.ancestors().any(|p| p.is_symlink() && !p.exists()) {
        return Some("is a link to a missing file");
    }
    if read_text(defaults).is_err() {
        return Some("cannot be read");
    }
    let target = resolved(defaults);
    let folder = target.ancestors().skip(1).find(|path| path.exists());
    let read_only = (target.exists() && !is_writable(&target))
        || folder.is_some_and(|folder| !is_writable(folder));
    read_only.then_some("is read-only")
}

fn is_writable(path: &Path) -> bool {
    unsafe extern "C" {
        fn access(path: *const c_char, mode: c_int) -> c_int;
    }
    const W_OK: c_int = 2;
    CString::new(path.as_os_str().as_bytes())
        .is_ok_and(|path| unsafe { access(path.as_ptr(), W_OK) } == 0)
}

fn unset_note(path: &Path, why: &str, unset: &[(&str, &str)]) -> String {
    let labels: Vec<&str> = unset.iter().map(|(label, _)| *label).collect();
    let mut note = format!(
        "not set for {}, {} {why} and is left alone. To set them, add below [Default Applications]:",
        labels.join(" and "),
        path.display()
    );
    for (_, kind) in unset {
        note.push_str("\n           ");
        note.push_str(&defaults::our_line(kind));
    }
    note
}

fn resolved(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

fn pack_type_known() -> bool {
    let system = std::env::var_os("XDG_DATA_DIRS")
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    data_home()
        .into_iter()
        .chain(std::env::split_paths(&system))
        .any(|folder| {
            folder
                .join("mime")
                .join(format!("{PACK_TYPE}.xml"))
                .is_file()
        })
}

fn refresh(places: &Places) {
    let _ = fs::File::open(&places.icon_theme)
        .and_then(|folder| folder.set_modified(SystemTime::now()));
    let _ = Command::new("update-desktop-database")
        .arg(&places.applications)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

fn folders_above_home() -> Vec<PathBuf> {
    let (Some(data), Some(user)) = (data_home(), absolute_variable("HOME")) else {
        return Vec::new();
    };
    data.ancestors()
        .take_while(|folder| folder.starts_with(&user) && **folder != user)
        .map(Path::to_path_buf)
        .collect()
}

fn missing_folders(folder: &Path) -> impl Iterator<Item = &Path> {
    folder.ancestors().take_while(|path| !path.exists())
}

fn delete_if_empty(path: &Path) -> bool {
    if path.is_symlink() {
        return false;
    }
    if path.is_dir() {
        return fs::remove_dir(path).is_ok();
    }
    fs::read_to_string(path).is_ok_and(|text| matches!(text.trim(), "" | "[MIME Cache]"))
        && fs::remove_file(path).is_ok()
}

fn free_name(path: &Path) -> PathBuf {
    (1..)
        .map(|n| {
            let mut name = path.as_os_str().to_owned();
            name.push(format!(".changed-{n}"));
            PathBuf::from(name)
        })
        .find(|copy| copy.symlink_metadata().is_err())
        .unwrap_or_else(|| temp_path(path))
}
