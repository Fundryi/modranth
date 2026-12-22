use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{Value, json};

use super::entry::{self, ID, LINK_TYPE, Launch, PACK_TYPE};
use super::{config_home, data_home, defaults, extract, is_image, sha256};
use crate::failure::{Code, Failure, IoContext};
use crate::files::{commit_temp, read_if_present, temp_path, write_atomic, write_temp};
use crate::platform::Unlinked;

pub const ICON_FILE: &str = "app-icon.png";
const ICON_IN_IMAGE: &str = "usr/share/icons/hicolor/256x256@2/apps/ModrinthApp.png";
const KINDS: [(&str, &str); 2] = [("links", LINK_TYPE), ("packs", PACK_TYPE)];

struct Places {
    applications: PathBuf,
    entry: PathBuf,
    cache: PathBuf,
    defaults: PathBuf,
}

impl Places {
    fn find() -> Result<Self, Failure> {
        let missing = || Failure::new(Code::Io, "Cannot find your home folder: HOME is not set.");
        let applications = data_home().ok_or_else(missing)?.join("applications");
        Ok(Self {
            entry: applications.join(ID),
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

pub struct Links {
    places: Places,
    entry_text: String,
    write_entry: bool,
    entry_note: &'static str,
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
        let entry_text = launch.entry(&match &icon {
            Some((path, _)) => path.to_string_lossy(),
            None => "ModrinthApp".into(),
        });
        let entry_sha = sha256(entry_text.as_bytes()).at("hash", &places.entry)?;
        let (write_entry, entry_note) = match entry_state(&places.entry)? {
            EntryState::Absent => (true, "place"),
            EntryState::Foreign => {
                return Err(Failure::new(
                    Code::ForeignFile,
                    format!(
                        "{} exists already and is not from modranth. It is left alone, nothing was changed.\n\
                         Move it to another folder and run this again to let modranth place its own menu entry.",
                        places.entry.display()
                    ),
                ));
            }
            EntryState::Ours(data) if data == entry_text.as_bytes() => (false, "keep (up to date)"),
            EntryState::Ours(data) if unchanged(&data, old)? => (true, "replace"),
            EntryState::Ours(data) if launch.is_used_by(&String::from_utf8_lossy(&data)) => {
                (false, "keep (with your own changes)")
            }
            EntryState::Ours(_) => {
                return Err(Failure::new(
                    Code::ForeignFile,
                    format!(
                        "{} was changed by hand and starts something else than this app with this hook.\n\
                         It is left alone, nothing was changed. Move it to another folder and run this again.",
                        places.entry.display()
                    ),
                ));
            }
        };

        let text = read_text(&places.defaults)?;
        let mut notes = Vec::new();
        let mut add_defaults = Vec::new();
        let mut ours: Vec<String> = strings(old, "defaults")
            .filter(|kind| defaults::has_our_line(&text, kind))
            .collect();
        for (label, kind) in KINDS {
            match effective_handler(&text, kind) {
                Some(id) if id == ID && defaults::handler(&text, kind).is_some() => {
                    notes.push((label, "keep (up to date)".to_owned()));
                }
                Some(id) if id != ID => notes.push((
                    label,
                    format!(
                        "keep {}, as set on this system. To open them with modranth:\n           xdg-mime default \"{ID}\" {kind}",
                        if id.is_empty() { "no program" } else { &id }
                    ),
                )),
                _ => {
                    notes.push((label, format!("add a line to {}", places.defaults.display())));
                    add_defaults.push(kind.to_owned());
                    ours.push(kind.to_owned());
                }
            }
        }

        let mut created: Vec<String> = strings(old, "created").collect();
        let mut create = |path: &Path| {
            let path = path.to_string_lossy().into_owned();
            if !created.contains(&path) {
                created.push(path);
            }
        };
        if write_entry {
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
            "entry": places.entry.to_string_lossy(),
            "entrySha256": entry_sha,
            "defaults": ours,
            "addedSection": added_section,
            "created": created,
        });
        Ok(Self {
            places,
            entry_text,
            write_entry,
            entry_note,
            icon,
            add_defaults,
            notes,
            record,
        })
    }

    pub fn lines(&self) -> Vec<String> {
        let entry = format!(
            "{:<9}{}: {}",
            "menu",
            self.entry_note,
            self.places.entry.display()
        );
        std::iter::once(entry)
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
        if self.write_entry {
            let folder = &self.places.applications;
            fs::create_dir_all(folder).at("create", folder)?;
            write_atomic(&self.places.entry, self.entry_text.as_bytes())?;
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
}

pub fn unlink(record: Option<&Value>, dry_run: bool) -> Result<Unlinked, Failure> {
    let places = Places::find()?;
    let mut done = Unlinked::default();
    match entry_state(&places.entry)? {
        EntryState::Absent => {}
        EntryState::Foreign => done.foreign = Some(places.entry.clone()),
        EntryState::Ours(data) => {
            let line = places.entry.display().to_string();
            if unchanged(&data, record)? {
                if !dry_run {
                    fs::remove_file(&places.entry).at("delete", &places.entry)?;
                }
                done.lines.push(line);
            } else {
                let copy = free_name(&places.entry);
                if !dry_run {
                    fs::rename(&places.entry, &copy).at("rename", &places.entry)?;
                }
                done.lines.push(format!(
                    "{line}\n    (it had your own changes, copy: {})",
                    copy.display()
                ));
            }
            if !dry_run {
                refresh(&places.applications);
            }
        }
    }
    let temp = temp_path(&places.entry);
    if temp.exists() {
        if !dry_run {
            fs::remove_file(&temp).at("delete", &temp)?;
        }
        done.lines.push(temp.display().to_string());
    }

    let text = read_text(&places.defaults)?;
    let ours: Vec<String> = strings(record, "defaults")
        .filter(|kind| defaults::has_our_line(&text, kind))
        .collect();
    if !ours.is_empty() {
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

    for path in strings(record, "created").map(PathBuf::from) {
        if dry_run {
            if path.exists() {
                done.lines.push(format!("{} (when empty)", path.display()));
            }
        } else if delete_if_empty(&path) {
            done.lines.push(path.display().to_string());
        }
    }
    Ok(done)
}

pub fn status_lines(home: &Path, app: Option<&Path>) -> Vec<(&'static str, String)> {
    let Ok(places) = Places::find() else {
        return Vec::new();
    };
    let launch = app.and_then(|app| Launch::new(&home.join(super::HOOK_FILE), app).ok());
    let menu = match entry_state(&places.entry) {
        Ok(EntryState::Ours(data)) => match &launch {
            Some(l) if l.is_used_by(&String::from_utf8_lossy(&data)) => Ok(()),
            _ => Err(
                "without modranth, the menu entry starts another file; run \"modranth install\"",
            ),
        },
        Ok(EntryState::Absent) => Err("without modranth, there is no modranth menu entry"),
        Ok(EntryState::Foreign) => Err("without modranth, the menu entry is not from modranth"),
        Err(_) => Err("unknown, the menu entry cannot be read"),
    };
    let text = read_text(&places.defaults).unwrap_or_default();
    let route = |kind: &str| match (effective_handler(&text, kind), menu) {
        (Some(id), Ok(())) if id == ID => "with modranth".to_owned(),
        (Some(id), Err(_)) if id == ID => "without modranth".to_owned(),
        (Some(id), _) if !id.is_empty() => format!("opened by {id}"),
        _ => "no program is set to open them".to_owned(),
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
    if app.is_some_and(is_image) {
        lines.push((
            "AppImage itself:",
            "without modranth (double-click on the file)".to_owned(),
        ));
    }
    lines
}

fn unchanged(data: &[u8], record: Option<&Value>) -> Result<bool, Failure> {
    let sha = sha256(data).at("hash", Path::new(ID))?;
    Ok(record.is_some_and(|v| v["entrySha256"] == sha.as_str()))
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
    let target = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());
    let temp = write_temp(&target, text.as_bytes())?;
    if let Ok(old) = fs::metadata(&target) {
        fs::set_permissions(&temp, old.permissions()).at("write", &temp)?;
    }
    commit_temp(&temp, &target)
}

fn effective_handler(text: &str, kind: &str) -> Option<String> {
    defaults::handler(text, kind).or_else(|| {
        let output = Command::new("xdg-mime")
            .args(["query", "default", kind])
            .stdin(Stdio::null())
            .stderr(Stdio::null())
            .output()
            .ok()?;
        let id = String::from_utf8_lossy(&output.stdout).trim().to_owned();
        (!id.is_empty()).then_some(id)
    })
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
        .find(|copy| !copy.exists())
        .unwrap_or_else(|| temp_path(path))
}
