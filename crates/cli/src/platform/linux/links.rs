use std::ffi::{CString, c_char, c_int};
use std::fs;
use std::os::unix::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{Value, json};

use super::entry::{self, ID, LINK_TYPE, Launch, PACK_ID, PACK_TYPE};
use super::{config_home, data_home, defaults, extract, is_image};
use crate::failure::{Code, Failure, IoContext};
use crate::files::{commit_temp, read_if_present, temp_path, write_atomic, write_temp};
use crate::platform::Unlinked;

pub const ICON_FILE: &str = "app-icon.png";
const ICON_IN_IMAGE: &str = "usr/share/icons/hicolor/256x256@2/apps/ModrinthApp.png";
const KINDS: [(&str, &str); 2] = [("links", LINK_TYPE), ("packs", PACK_TYPE)];

struct Places {
    applications: PathBuf,
    menu: PathBuf,
    pack: PathBuf,
    cache: PathBuf,
    defaults: PathBuf,
}

impl Places {
    fn find() -> Result<Self, Failure> {
        let missing = || Failure::new(Code::Io, "Cannot find your home folder: HOME is not set.");
        let applications = data_home().ok_or_else(missing)?.join("applications");
        Ok(Self {
            menu: applications.join(ID),
            pack: applications.join(PACK_ID),
            cache: applications.join("mimeinfo.cache"),
            applications,
            defaults: config_home().ok_or_else(missing)?.join("mimeapps.list"),
        })
    }
}

enum EntryState {
    Absent,
    Ours(Vec<u8>),
    Foreign,
}

fn entry_state(path: &Path) -> Result<EntryState, Failure> {
    if path.is_symlink() {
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
    note: &'static str,
    write: bool,
    first: bool,
}

impl Entry {
    fn plan(path: &Path, kind: &str, text: String, launch: &Launch) -> Result<Self, Failure> {
        let state = entry_state(path)?;
        let first = matches!(state, EntryState::Absent);
        let (write, note) = match state {
            EntryState::Absent => (true, "place"),
            EntryState::Foreign => {
                return Err(Failure::new(
                    Code::ForeignFile,
                    format!(
                        "{} exists already and is not from modranth. It is left alone, nothing was changed.\n\
                         Move it to another folder and run this again to let modranth place its own {kind}.",
                        path.display()
                    ),
                ));
            }
            EntryState::Ours(data) if data == text.as_bytes() => (false, "keep (up to date)"),
            EntryState::Ours(data) if entry::is_untouched(&data) => (true, "replace"),
            EntryState::Ours(data) if launch.is_used_by(&String::from_utf8_lossy(&data)) => {
                (false, "keep (with your own changes)")
            }
            EntryState::Ours(_) => {
                return Err(Failure::new(
                    Code::ForeignFile,
                    format!(
                        "{} was changed by hand and starts something else than this app with this hook.\n\
                         It is left alone, nothing was changed. Move it to another folder and run this again.",
                        path.display()
                    ),
                ));
            }
        };
        Ok(Self {
            path: path.to_path_buf(),
            text,
            note,
            write,
            first,
        })
    }
}

pub struct Links {
    places: Places,
    entries: [Entry; 2],
    icon: Option<(PathBuf, Vec<u8>)>,
    add_defaults: Vec<String>,
    notes: Vec<(&'static str, String)>,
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
        let icon = is_image(app)
            .then(|| extract(app, ICON_IN_IMAGE))
            .flatten()
            .map(|data| (home.join(ICON_FILE), data));
        let icon_name = match &icon {
            Some((path, _)) => path.to_string_lossy(),
            None => "ModrinthApp".into(),
        };
        let menu_text = launch.menu_entry(&icon_name)?;
        let pack_text = launch.pack_entry(&icon_name)?;
        let entries = [
            Entry::plan(&places.menu, "menu entry", menu_text, &launch)?,
            Entry::plan(&places.pack, "entry for .mrpack files", pack_text, &launch)?,
        ];

        let mut notes = Vec::new();
        let mut add_defaults = Vec::new();
        let text = read_text(&places.defaults)?;
        let mut ours: Vec<String> = strings(old, "defaults")
            .filter(|kind| defaults::has_our_line(&text, kind))
            .collect();
        let blocked = blocked(&places.defaults);
        let mut unset = Vec::new();
        for (label, kind) in KINDS {
            let own = defaults::handler(&text, kind);
            let other = match (current_handler(kind), &own) {
                (Handler::Found(id), _) if !is_our_id(&id) => Some(id),
                (_, Some(id)) if !is_our_id(id) => Some(id.clone()),
                (_, Some(_)) => {
                    notes.push((label, "keep (up to date)".to_owned()));
                    continue;
                }
                (Handler::Unknown, None) if blocked.is_none() => {
                    notes.push((
                        label,
                        format!(
                            "not set, xdg-mime cannot tell which program opens them. To open them with\n           \
                             modranth, add this line below [Default Applications] in\n           {}:\n           {}",
                            places.defaults.display(),
                            defaults::our_line(kind)
                        ),
                    ));
                    continue;
                }
                _ => None,
            };
            if let Some(id) = other {
                notes.push((
                    label,
                    format!(
                        "keep {}, as set on this system. To open them with modranth:\n           xdg-mime default \"{}\" {kind}",
                        if id.is_empty() { "no program" } else { &id },
                        entry::handler_for(kind)
                    ),
                ));
            } else if blocked.is_some() {
                unset.push((label, kind));
            } else {
                notes.push((
                    label,
                    format!("add a line to {}", places.defaults.display()),
                ));
                add_defaults.push(kind.to_owned());
                ours.push(kind.to_owned());
            }
        }
        if let Some(why) = blocked.filter(|_| !unset.is_empty()) {
            notes.push(("defaults", unset_note(&places.defaults, why, &unset)));
        }
        if std::env::var_os("LD_PRELOAD").is_some_and(|v| !v.is_empty()) {
            notes.push((
                "note",
                "LD_PRELOAD is set here. The menu entry replaces it for the Modrinth App."
                    .to_owned(),
            ));
        }

        let mut created: Vec<String> = strings(old, "created").collect();
        let mut create = |path: &Path| {
            let path = path.to_string_lossy().into_owned();
            if !created.contains(&path) {
                created.push(path);
            }
        };
        if entries.iter().any(|entry| entry.write) {
            if !places.cache.exists() {
                create(&places.cache);
            }
            missing_folders(&places.applications).for_each(&mut create);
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
        let added_section = old.is_some_and(|v| v["addedSection"] == true)
            || (!add_defaults.is_empty() && !defaults::has_section(&text));
        let record = json!({
            "defaults": ours,
            "addedSection": added_section,
            "created": created,
        });
        Ok(Self {
            places,
            entries,
            icon,
            add_defaults,
            notes,
            record,
        })
    }

    pub fn lines(&self) -> Vec<String> {
        let entries = ["menu", "opener"].into_iter().zip(&self.entries);
        entries
            .map(|(label, e)| format!("{label:<9}{}: {}", e.note, e.path.display()))
            .chain(
                self.notes
                    .iter()
                    .map(|(label, note)| format!("{label:<9}{note}")),
            )
            .collect()
    }

    pub fn record(&self) -> Value {
        self.record.clone()
    }

    pub fn apply(&self) -> Result<(), Failure> {
        if let Some((path, data)) = &self.icon {
            write_atomic(path, data)?;
        }
        let folder = &self.places.applications;
        for entry in self.entries.iter().filter(|entry| entry.write) {
            fs::create_dir_all(folder).at("create", folder)?;
            write_atomic(&entry.path, entry.text.as_bytes())?;
        }
        if self.entries.iter().any(|entry| entry.write) {
            refresh(folder);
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
        if !self.entries.iter().all(|entry| entry.first) {
            return false;
        }
        let icon = self.icon.iter().map(|(path, _)| path.as_path());
        for path in files.iter().copied().chain(icon) {
            let _ = fs::remove_file(path);
        }
        let _ = fs::remove_dir(home);
        let unlinked = unlink(Some(&self.record), false).is_ok_and(|u| u.kept.is_none());
        clean_up(Some(&self.record), false);
        unlinked && files.iter().all(|path| !path.exists())
    }
}

pub fn unlink(record: Option<&Value>, dry_run: bool) -> Result<Unlinked, Failure> {
    let places = Places::find()?;
    let mut done = Unlinked::default();
    let mut stale_cache = places.cache.exists()
        && strings(record, "created").any(|path| Path::new(&path) == places.cache);
    for path in [&places.menu, &places.pack] {
        match entry_state(path)? {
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
        refresh(&places.applications);
    }

    let text = read_text(&places.defaults)?;
    let ours: Vec<String> = strings(record, "defaults")
        .filter(|kind| defaults::has_our_line(&text, kind))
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
                &defaults::remove(&text, &ours, drop_section),
            )?;
        }
        for kind in &ours {
            done.lines.push(format!(
                "the line for {kind} in {}",
                places.defaults.display()
            ));
        }
    }

    for path in [&places.menu, &places.pack, &resolved(&places.defaults)] {
        let temp = temp_path(path);
        if temp.exists() {
            if !dry_run {
                fs::remove_file(&temp).at("delete", &temp)?;
            }
            done.lines.push(temp.display().to_string());
        }
    }
    Ok(done)
}

pub fn clean_up(record: Option<&Value>, dry_run: bool) -> Vec<String> {
    strings(record, "created")
        .map(PathBuf::from)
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
        (Ok(EntryState::Absent), _) => Err("without modranth, there is no modranth menu entry"),
        (Ok(EntryState::Foreign), _) => {
            Err("without modranth, the menu entry is not from modranth")
        }
        (_, None) => Err("unknown, the app file was not found; name it with --app <file>"),
        (_, Some(Err(_))) => Err("unknown, a path cannot be used; \"modranth install\" says which"),
        (Ok(EntryState::Ours(data)), Some(Ok(launch)))
            if launch.is_used_by(&String::from_utf8_lossy(&data)) =>
        {
            Ok(())
        }
        _ => Err("without modranth, the menu entry starts another file; run \"modranth install\""),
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
                Ok(()) => "with modranth",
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
            menu.err().unwrap_or("with modranth").to_owned(),
        ),
        ("modrinth:// links:", route(LINK_TYPE)),
        (".mrpack files:", packs),
        ("From a terminal:", "without modranth".to_owned()),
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
            "without modranth (double-click on the file)".to_owned(),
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

fn is_our_id(id: &str) -> bool {
    id == ID || id == PACK_ID
}

fn blocked(defaults: &Path) -> Option<&'static str> {
    if defaults.ancestors().any(|p| p.is_symlink() && !p.exists()) {
        return Some("is a link to a missing file");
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

fn refresh(applications: &Path) {
    let _ = Command::new("update-desktop-database")
        .arg(applications)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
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
