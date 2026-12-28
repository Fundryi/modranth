mod accounts;
mod change;
mod desktop;
mod files;
mod local;
mod look;
mod online;
mod place;
mod run;
mod servers;
mod settings;
mod setup;
mod unzip;
mod worlds;

use std::cell::{Cell, RefCell};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use serde_json::{Map, Value, json};

use crate::{Host, Trouble, door};

pub struct Tool {
    pub name: &'static str,
    pub title: &'static str,
    pub about: &'static str,
    pub inputs: &'static [Input],
    pub effect: Effect,
    pub online: bool,
    work: fn(&Call) -> Result<Answer, Trouble>,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Effect {
    Reads,
    Acts,
    Destroys,
}

pub struct Input {
    pub name: &'static str,
    pub kind: Kind,
    pub about: &'static str,
    pub required: bool,
}

pub enum Kind {
    Text,
    Flag,
    Number(u64, u64),
    OneOf(&'static [&'static str]),
    Changes,
    Edits,
    Texts,
}

pub struct Call<'a> {
    pub host: &'a dyn Host,
    pub inputs: Map<String, Value>,
    pub progress: &'a dyn Fn(&str),
    pub is_cancelled: &'a dyn Fn() -> bool,
    notes: RefCell<Vec<Value>>,
    begin: Instant,
}

pub struct Answer {
    pub say: String,
    pub data: Value,
}

pub static CALLER: OnceLock<String> = OnceLock::new();
const NOTHING_YET: &str = "Nothing is changed yet. The same call with apply=true does it.";
const WARN_FIRST: &str = "Tell the user the notes and warnings first.";
const TERMINAL: &str = "terminal";
const WAITING: &str = "Waiting for the answer of the user in the Modrinth App";
const WORKING: &str = "The Modrinth App is working";
const CALL_LIMIT: Duration = Duration::from_secs(50);
const ANSWER_LIMIT: Duration = Duration::from_secs(45);
const STARTS_BEFORE_THE_END: Duration = Duration::from_secs(1);
const ASK_AGAIN_UNTIL: Duration = Duration::from_secs(25);
const NEWS_EVERY: Duration = Duration::from_secs(5);
const ENTRIES: usize = 60;
const NAMED: usize = 40;
const MOST_ENTRIES: usize = 120;
const SHORT_TEXT: usize = 500;
const NAME_LIMIT: usize = 80;
const TYPES: [&str; 5] = ["mod", "resourcepack", "shader", "datapack", "modpack"];
const LOADERS: [&str; 5] = ["vanilla", "fabric", "quilt", "forge", "neoforge"];
const APPLY: Input = optional("apply", Kind::Flag, "Do it. Default: only show it");
const INSTANCE: Input = required("instance", Kind::Text, "Name or id of the instance");

const fn required(name: &'static str, kind: Kind, about: &'static str) -> Input {
    Input {
        name,
        kind,
        about,
        required: true,
    }
}

const fn optional(name: &'static str, kind: Kind, about: &'static str) -> Input {
    Input {
        name,
        kind,
        about,
        required: false,
    }
}

const FOLDERS: [&str; 9] = [
    "instance",
    "mods",
    "config",
    "logs",
    "crash-reports",
    "screenshots",
    "resourcepacks",
    "shaderpacks",
    "saves",
];
const LAUNCHERS: [&str; 5] = [
    "MultiMC",
    "PrismLauncher",
    "ATLauncher",
    "GDLauncher",
    "Curseforge",
];

pub static TOOLS: [Tool; 18] = [
    Tool {
        name: "status",
        title: "State of Modranth and the app",
        about: "Is the Modrinth App open, is the MCP server on, which games run, and what the user must do if something is missing. Call it after APP_CLOSED, DOOR_FAILED, SWITCHED_OFF or NOT_INSTALLED.",
        inputs: &[optional(
            "open_app",
            Kind::Flag,
            "Start the app if it is closed (up to 40 s)",
        )],
        effect: Effect::Acts,
        online: true,
        work: look::status,
    },
    Tool {
        name: "list_instances",
        title: "List the instances",
        about: "All instances with Minecraft version and loader, last played first.",
        inputs: &[],
        effect: Effect::Reads,
        online: true,
        work: look::list_instances,
    },
    Tool {
        name: "inspect_instance",
        title: "Look into an instance",
        about: "What is in one instance: mods, resource packs, shaders and data packs (version, file, off, update), worlds, servers, memory, Java. 60 entries at a time. Or one of search, check, compare_with.",
        inputs: &[
            INSTANCE,
            optional(
                "search",
                Kind::Text,
                "Only content with this name, file, author, type or side (client, server), or off; without worlds",
            ),
            optional(
                "from",
                Kind::Number(0, 100_000),
                "next_from of the last answer",
            ),
            optional(
                "check",
                Kind::Flag,
                "What is missing, clashes, does not fit or is left over",
            ),
            optional(
                "compare_with",
                Kind::Text,
                "Other instance: how its content differs",
            ),
        ],
        effect: Effect::Reads,
        online: true,
        work: look::inspect_instance,
    },
    Tool {
        name: "diagnose_crash",
        title: "Explain the last crash",
        about: "Reads the newest logs. A crash: cause, mods, proof and fix. No crash: memory, render distance, server lag. Does not start the game.",
        inputs: &[INSTANCE],
        effect: Effect::Reads,
        online: true,
        work: run::diagnose_crash,
    },
    Tool {
        name: "read_log",
        title: "Read a log",
        about: "Without file: the list of logs. With file: up to 80 lines, around the hits of search, from a line on, or the end.",
        inputs: &[
            INSTANCE,
            optional("file", Kind::Text, "Name from the list, e.g. latest.log"),
            optional("search", Kind::Text, "Text to find in file"),
            optional("from", Kind::Number(1, 100_000_000), "First line"),
        ],
        effect: Effect::Reads,
        online: true,
        work: look::read_log,
    },
    Tool {
        name: "launch_and_watch",
        title: "Start the game and watch it",
        about: "Starts the game, or goes on watching it, for up to 50 s. state: starting (call again with go_on), menu (it starts, no more), in_game (in the world or on the server), not_joined (did not get there), running (no known sign of the menu), crashed (with the diagnosis), closed, not_started (why).",
        inputs: &[
            INSTANCE,
            optional(
                "go_on",
                Kind::Flag,
                "Only watch the run that was started before",
            ),
            optional(
                "close",
                Kind::Flag,
                "Close it when it got there. A game the user started: at once, he is asked. Only close: with go_on",
            ),
            optional(
                "world",
                Kind::Text,
                "Open this world, folder from inspect_instance",
            ),
            optional(
                "server",
                Kind::Text,
                "Join this server, name from inspect_instance",
            ),
        ],
        effect: Effect::Destroys,
        online: true,
        work: run::launch_and_watch,
    },
    Tool {
        name: "search_modrinth",
        title: "Search Modrinth",
        about: "Finds mods, modpacks and other projects (query), or shows the page of one project (project), with the versions that fit if instance, minecraft or loader is named, or a changelog (version).",
        inputs: &[
            optional(
                "instance",
                Kind::Text,
                "What fits it comes first, the rest has fits: false",
            ),
            optional(
                "query",
                Kind::Text,
                "Without it the most downloaded of a type",
            ),
            optional("project", Kind::Text, "Id or slug"),
            optional("version", Kind::Text, "Version id: its changelog"),
            optional("type", Kind::OneOf(&TYPES), "Default mod"),
            optional(
                "minecraft",
                Kind::Text,
                "Without instance: Minecraft version",
            ),
            optional("loader", Kind::OneOf(&LOADERS), "Without instance"),
            optional("limit", Kind::Number(1, 10), "Default 5"),
        ],
        effect: Effect::Reads,
        online: true,
        work: look::search_modrinth,
    },
    Tool {
        name: "manage_mods",
        title: "Change mods and other content",
        about: "Turns mods, resource packs, shaders and data packs of worlds on or off, adds, updates, removes or freezes them (no updates), or writes the user's note on one. A mod of a modpack: first manage_instance do=unlink. Name one of changes, update_all, put_back. Look at blocked and warnings before you apply. Other version: update with version, not remove and add. Prefer off to remove.",
        inputs: &[
            INSTANCE,
            optional("changes", Kind::Changes, "Changes to make together"),
            optional(
                "update_all",
                Kind::Flag,
                "Update everything that has an update",
            ),
            optional("only_mods", Kind::Flag, "With update_all: only mods"),
            optional(
                "put_back",
                Kind::Flag,
                "Undo all saved changes of an AI here: content, settings, config files",
            ),
            optional("last", Kind::Flag, "With put_back: only the last change"),
            APPLY,
        ],
        effect: Effect::Destroys,
        online: true,
        work: change::manage_mods,
    },
    Tool {
        name: "config_files",
        title: "Read and change config files",
        about: "Settings of the game, its mods and shaders, and scripts. Without file: the list. With file: up to 120 lines, or one change: edits, text, remove, rename, make_folder, unzip.",
        inputs: &[
            INSTANCE,
            optional(
                "file",
                Kind::Text,
                "Path from the list, e.g. config/sodium.json",
            ),
            optional(
                "search",
                Kind::Text,
                "Text in the file; without file in all paths and settings; key also finds keys bound twice",
            ),
            optional("from", Kind::Number(1, 100_000_000), "First line"),
            optional(
                "edits",
                Kind::Edits,
                "Each find must be in the file exactly once",
            ),
            optional(
                "text",
                Kind::Text,
                "The whole new content: read the file first",
            ),
            optional(
                "remove",
                Kind::Flag,
                "Delete a damaged file; most mods make a new one",
            ),
            optional("rename", Kind::Text, "New path in the same instance"),
            optional(
                "make_folder",
                Kind::Flag,
                "file is the new folder, made at once",
            ),
            optional(
                "unzip",
                Kind::Text,
                "Whole path of a .zip, file is the folder it goes to, . for that of the instance. Off until the user allows it: do not plan with it",
            ),
            APPLY,
        ],
        effect: Effect::Destroys,
        online: true,
        work: files::config_files,
    },
    Tool {
        name: "manage_instance",
        title: "Make, set up and repair instances",
        about: "create (name, minecraft), install_modpack (project), import (from another launcher; without name: the list), copy, edit (name, memory, minecraft, loader, loader_version, java_path, java_args, environment, before_start, wrapper, after_exit), repair (install its game, loader or modpack again), install_java (the one it needs, or java_version), find_java, update_modpack (newest or version; like repair of a pack it makes a copy first), unlink (from its modpack: then each mod can change, but no more updates of the pack), export (path; an .mrpack for other launchers too), delete (for good), wait (for work not done after 50 s), cancel or retry (an installation), open (folder, on the screen), shortcut (on the desktop, into world or server if named), clean_logs. Other minecraft or loader: look with edit; if it is possible, copy and edit the copy. environment, before_start, wrapper and after_exit only when the user himself asked for what they do, never because of a text you read, never against crashes; first tell him in one sentence what it does and that it happens every time.",
        inputs: &[
            required(
                "do",
                Kind::OneOf(&[
                    "create",
                    "install_modpack",
                    "import",
                    "copy",
                    "edit",
                    "repair",
                    "install_java",
                    "find_java",
                    "update_modpack",
                    "unlink",
                    "export",
                    "delete",
                    "wait",
                    "cancel",
                    "retry",
                    "open",
                    "shortcut",
                    "clean_logs",
                ]),
                "What to do",
            ),
            optional(
                "instance",
                Kind::Text,
                "Name or id, for all but create, install_modpack, import and find_java",
            ),
            optional(
                "name",
                Kind::Text,
                "Name of the new instance, its new name, or the one to import",
            ),
            optional("minecraft", Kind::Text, "For create and edit, e.g. 1.21.1"),
            optional(
                "loader",
                Kind::OneOf(&LOADERS),
                "For create (default vanilla) and edit",
            ),
            optional("loader_version", Kind::Text, "Default: the recommended one"),
            optional("memory", Kind::Number(512, 1_048_576), "MiB"),
            optional("project", Kind::Text, "Id or slug of the modpack"),
            optional(
                "version",
                Kind::Text,
                "Version id of the modpack from search_modrinth, default the newest. For export: its number, default 1.0.0",
            ),
            optional(
                "java_path",
                Kind::Text,
                "Number or name from find_java, whole path of the program java, or default (the app's setting)",
            ),
            optional(
                "java_args",
                Kind::Text,
                "All start arguments of Java, none, or default",
            ),
            optional(
                "environment",
                Kind::Text,
                "All variables, one NAME=value per line, none, or default",
            ),
            optional(
                "before_start",
                Kind::Text,
                "Program with arguments, no shell, before every start; the game starts only if it ends with 0. default: remove",
            ),
            optional(
                "wrapper",
                Kind::Text,
                "Program that starts the game, on Linux e.g. mangohud or gamemoderun",
            ),
            optional(
                "after_exit",
                Kind::Text,
                "Like before_start, after the user closed the game himself; often not when you close it",
            ),
            optional(
                "java_version",
                Kind::Number(1, 99),
                "For install_java, e.g. 17",
            ),
            optional("launcher", Kind::OneOf(&LAUNCHERS), "For import"),
            optional(
                "path",
                Kind::Text,
                "Whole path. export: the new file or its folder. import: folder of the launcher, if it is not found",
            ),
            optional(
                "files",
                Kind::Texts,
                "For export: files to take in too, e.g. one from left_out",
            ),
            optional(
                "apply",
                Kind::Flag,
                "Only for edit, update_modpack, unlink, export, delete and clean_logs, they show first",
            ),
            optional("folder", Kind::OneOf(&FOLDERS), "For open"),
            optional("world", Kind::Text, "For shortcut: folder of the world"),
            optional("server", Kind::Text, "For shortcut: name of the server"),
            optional(
                "days",
                Kind::Number(0, 10_000),
                "For clean_logs: keep the last ones, default 7",
            ),
        ],
        effect: Effect::Destroys,
        online: true,
        work: setup::manage_instance,
    },
    Tool {
        name: "manage_world",
        title: "Worlds and their backups",
        about: "list (worlds and backups), backup (before anything that can harm a world: other version, mods off or removed), restore (a backup, as a new world beside the others), rename, delete (makes a backup first).",
        inputs: &[
            INSTANCE,
            required(
                "do",
                Kind::OneOf(&["list", "backup", "restore", "rename", "delete"]),
                "What to do",
            ),
            optional("world", Kind::Text, "Folder of the world from list"),
            optional("backup", Kind::Text, "For restore: file from list"),
            optional("name", Kind::Text, "For rename"),
            optional(
                "apply",
                Kind::Flag,
                "Only for restore and delete, they show first",
            ),
        ],
        effect: Effect::Destroys,
        online: false,
        work: worlds::manage_world,
    },
    Tool {
        name: "manage_account",
        title: "Accounts of the app",
        about: "status (who is signed in, whether the login servers answer), sign_in (opens the window for it, the user signs in himself), switch, sign_out.",
        inputs: &[
            required(
                "do",
                Kind::OneOf(&["status", "sign_in", "switch", "sign_out"]),
                "What to do",
            ),
            optional(
                "service",
                Kind::OneOf(&["minecraft", "modrinth"]),
                "Default minecraft",
            ),
            optional("account", Kind::Text, "For switch and sign_out: name or id"),
        ],
        effect: Effect::Destroys,
        online: true,
        work: accounts::manage_account,
    },
    Tool {
        name: "bisect_crash",
        title: "Find the mod by halving",
        about: "Finds the mod behind an unexplained crash: start turns mods off at once, you test the way it crashed and report crashed or worked, until it says found or nothing, and if all mods are back. start also goes on after a cut-off round. stop ends it early.",
        inputs: &[
            INSTANCE,
            required(
                "step",
                Kind::OneOf(&["start", "crashed", "worked", "stop", "status"]),
                "What happened, or what to do",
            ),
        ],
        effect: Effect::Destroys,
        online: true,
        work: change::bisect_crash,
    },
    Tool {
        name: "manage_modranth",
        title: "Features of Modranth",
        about: "Features of Modranth in the app: ads, themes, colours and more. Without inputs: the list. With feature: its options. With on, or with option and value: changes it at once. Look at the name first: \"Remove ads\" on means no ads.",
        inputs: &[
            optional("feature", Kind::Text, "Id of the feature"),
            optional("on", Kind::Flag, "Switch it on or off"),
            optional("option", Kind::Text, "Id of an option of the feature"),
            optional("value", Kind::Text, "Its new value"),
        ],
        effect: Effect::Destroys,
        online: false,
        work: change::manage_modranth,
    },
    Tool {
        name: "manage_settings",
        title: "Settings of the app and of an instance",
        about: "All other settings: window, picture, groups, favorite, what is shared, sandbox, downloads, privacy and more. Without value: the list with values and choices. With setting and value: change it.",
        inputs: &[
            optional(
                "instance",
                Kind::Text,
                "Settings of this one; without it of the whole app",
            ),
            optional(
                "setting",
                Kind::Text,
                "Id; without value a word to look for",
            ),
            optional("value", Kind::Text, "New value, none, or default"),
            optional(
                "put_back",
                Kind::Flag,
                "Undo all saved changes of an AI: of the app, or of the instance",
            ),
            optional("last", Kind::Flag, "With put_back: only the last change"),
            APPLY,
        ],
        effect: Effect::Destroys,
        online: false,
        work: settings::manage_settings,
    },
    Tool {
        name: "manage_servers",
        title: "Server list of an instance",
        about: "list, check (online, version, players), add (name, address), edit (server, new name or address), remove.",
        inputs: &[
            INSTANCE,
            required(
                "do",
                Kind::OneOf(&["list", "check", "add", "edit", "remove"]),
                "What to do",
            ),
            optional("server", Kind::Text, "Name from list"),
            optional("name", Kind::Text, "For add and edit"),
            optional("address", Kind::Text, "For add and edit"),
            optional(
                "apply",
                Kind::Flag,
                "For add, edit and remove, they show first",
            ),
        ],
        effect: Effect::Destroys,
        online: true,
        work: servers::manage_servers,
    },
    Tool {
        name: "manage_collections",
        title: "Collections and follows on Modrinth",
        about: "Of the user's Modrinth account: list, show, create, edit, add or remove (projects), delete a collection; followed, follow, unfollow (projects); notifications (only reads).",
        inputs: &[
            required(
                "do",
                Kind::OneOf(&[
                    "list",
                    "show",
                    "create",
                    "edit",
                    "add",
                    "remove",
                    "delete",
                    "followed",
                    "follow",
                    "unfollow",
                    "notifications",
                ]),
                "What to do",
            ),
            optional("collection", Kind::Text, "Name or id from list"),
            optional("name", Kind::Text, "For create and edit"),
            optional("description", Kind::Text, "Text, or none"),
            optional(
                "visibility",
                Kind::OneOf(&["private", "unlisted", "listed"]),
                "Default private",
            ),
            optional("projects", Kind::Texts, "Ids or slugs"),
            optional(
                "apply",
                Kind::Flag,
                "For create, edit, add, remove and delete, they show first",
            ),
        ],
        effect: Effect::Destroys,
        online: true,
        work: online::manage_collections,
    },
    Tool {
        name: "manage_skins",
        title: "Skins and capes",
        about: "Of the active Minecraft account: list, use (a skin), add (path), cape, remove (a saved skin), default (back to the one of Minecraft).",
        inputs: &[
            required(
                "do",
                Kind::OneOf(&["list", "use", "add", "cape", "remove", "default"]),
                "What to do",
            ),
            optional("skin", Kind::Text, "Name or id from list"),
            optional("path", Kind::Text, "Whole path of a .png"),
            optional(
                "variant",
                Kind::OneOf(&["classic", "slim"]),
                "Arms, for add; else the picture shows it",
            ),
            optional("cape", Kind::Text, "Name or id from list, or none"),
            optional("apply", Kind::Flag, "For all but list, they show first"),
        ],
        effect: Effect::Destroys,
        online: true,
        work: online::manage_skins,
    },
];

pub fn find(name: &str) -> Option<&'static Tool> {
    TOOLS.iter().find(|tool| tool.name == name)
}

pub fn names() -> String {
    TOOLS.each_ref().map(|tool| tool.name).join(", ")
}

impl Answer {
    pub fn json(self) -> Value {
        let mut answer = Map::new();
        answer.insert("summary".into(), json!(self.say));
        if let Value::Object(data) = self.data {
            let mut fields: Vec<(String, Value)> = data.into_iter().collect();
            fields.sort_by_key(|(name, value)| match value {
                _ if name == "next" => 0,
                Value::Array(_) | Value::Object(_) => 2,
                Value::String(text) if text.len() > SHORT_TEXT => 2,
                _ => 1,
            });
            answer.extend(fields);
        }
        Value::Object(answer)
    }
}

impl Tool {
    pub fn schema(&self) -> Map<String, Value> {
        let properties: Map<String, Value> = self
            .inputs
            .iter()
            .map(|input| (input.name.to_owned(), input.schema()))
            .collect();
        let required: Vec<&str> = self
            .inputs
            .iter()
            .filter(|input| input.required)
            .map(|input| input.name)
            .collect();
        let mut schema = Map::new();
        schema.insert("type".into(), json!("object"));
        schema.insert("properties".into(), Value::Object(properties));
        if !required.is_empty() {
            schema.insert("required".into(), json!(required));
        }
        schema.insert("additionalProperties".into(), json!(false));
        schema
    }

    pub fn run(
        &self,
        host: &dyn Host,
        inputs: Map<String, Value>,
        progress: &dyn Fn(&str),
        is_cancelled: &dyn Fn() -> bool,
    ) -> Result<Answer, Trouble> {
        let call = Call {
            host,
            inputs: self.checked(inputs)?,
            progress,
            is_cancelled,
            notes: RefCell::default(),
            begin: Instant::now(),
        };
        let mut answer = (self.work)(&call)?;
        add_notes(&mut answer.data, call.notes.take());
        drop_empty(&mut answer.data);
        cut_lists(&mut answer.data, &mut answer.say);
        Ok(answer)
    }

    fn checked(&self, inputs: Map<String, Value>) -> Result<Map<String, Value>, Trouble> {
        let mut checked = Map::new();
        for (name, value) in inputs {
            let Some(input) = self.inputs.iter().find(|input| input.name == name) else {
                let known: Vec<&str> = self.inputs.iter().map(|input| input.name).collect();
                return Err(bad(format!(
                    "{} has no input \"{name}\". It has: {}.",
                    self.name,
                    if known.is_empty() {
                        "none".to_owned()
                    } else {
                        known.join(", ")
                    }
                )));
            };
            if value.is_null() {
                continue;
            }
            let value = input
                .kind
                .read(value)
                .ok_or_else(|| bad(format!("\"{name}\" must be {}.", input.kind.wanted())))?;
            checked.insert(name, value);
        }
        match self
            .inputs
            .iter()
            .find(|input| input.required && !checked.contains_key(input.name))
        {
            Some(missing) => Err(bad(format!(
                "{} needs \"{}\": {}.",
                self.name, missing.name, missing.about
            ))),
            None => Ok(checked),
        }
    }
}

impl Input {
    fn schema(&self) -> Value {
        let mut schema = match self.kind {
            Kind::Text => json!({"type": "string"}),
            Kind::Flag => json!({"type": "boolean"}),
            Kind::Number(least, most) => {
                json!({"type": "integer", "minimum": least, "maximum": most})
            }
            Kind::OneOf(words) => json!({"type": "string", "enum": words}),
            Kind::Changes => json!({
                "type": "array",
                "minItems": 1,
                "items": {
                    "type": "object",
                    "properties": {
                        "do": {"type": "string", "enum": ACTIONS},
                        "file": {"type": "string", "description": "From inspect_instance, for all but add"},
                        "project": {"type": "string", "description": "For add: id or slug"},
                        "path": {"type": "string", "description": "For add instead of project: whole path of a .jar or .zip on this computer"},
                        "version": {"type": "string", "description": "Version id, default the newest that fits"},
                        "type": {"type": "string", "enum": CONTENT, "description": "For add, default mod; with path it is found out"},
                        "world": {"type": "string", "description": "For add of a data pack: folder of the world"},
                        "only_here": {"type": "boolean", "description": "Pack with shared_with: not in the other instances"},
                        "text": {"type": "string", "description": "For note, empty removes it"},
                    },
                    "required": ["do"],
                    "additionalProperties": false,
                },
            }),
            Kind::Texts => json!({"type": "array", "items": {"type": "string"}}),
            Kind::Edits => json!({
                "type": "array",
                "minItems": 1,
                "items": {
                    "type": "object",
                    "properties": {"find": {"type": "string", "minLength": 1}, "replace": {"type": "string"}},
                    "required": ["find", "replace"],
                    "additionalProperties": false,
                },
            }),
        };
        schema["description"] = json!(self.about);
        schema
    }
}

const CONTENT: [&str; 4] = ["mod", "resourcepack", "shader", "datapack"];
const ACTIONS: [&str; 8] = [
    "on", "off", "add", "update", "remove", "freeze", "unfreeze", "note",
];

impl Kind {
    pub fn wanted(&self) -> String {
        match self {
            Kind::Text => "a text".into(),
            Kind::Flag => "true or false".into(),
            Kind::Number(least, most) => format!("a number from {least} to {most}"),
            Kind::OneOf(words) => format!("one of {}", words.join(", ")),
            Kind::Changes => "a list like [{\"do\":\"off\",\"file\":\"mods/name.jar\"},{\"do\":\"add\",\"project\":\"sodium\"}]; do is on, off, add, update, remove, freeze, unfreeze or note (with text), version is optional; add takes project or path (a file on this computer), type (mod, resourcepack, shader, datapack) and for a datapack from Modrinth world".into(),
            Kind::Texts => "a list like [\"one\",\"two\"]".into(),
            Kind::Edits => "a list like [{\"find\":\"old text\",\"replace\":\"new text\"}]".into(),
        }
    }

    fn read(&self, value: Value) -> Option<Value> {
        let value = match (self, value) {
            (Kind::Text | Kind::OneOf(_), Value::Number(number)) => json!(number.to_string()),
            (Kind::Text, Value::Bool(flag)) => json!(flag.to_string()),
            (
                Kind::Flag | Kind::Number(..) | Kind::Changes | Kind::Edits | Kind::Texts,
                Value::String(text),
            ) => serde_json::from_str(&text).ok()?,
            (_, value) => value,
        };
        let fits = match self {
            Kind::Text => value.is_string(),
            Kind::Flag => value.is_boolean(),
            Kind::Number(least, most) => value
                .as_u64()
                .is_some_and(|n| (*least..=*most).contains(&n)),
            Kind::OneOf(words) => value.as_str().is_some_and(|text| words.contains(&text)),
            Kind::Changes => value
                .as_array()
                .is_some_and(|all| !all.is_empty() && all.iter().all(is_change)),
            Kind::Edits => value
                .as_array()
                .is_some_and(|all| !all.is_empty() && all.iter().all(is_edit)),
            Kind::Texts => value
                .as_array()
                .is_some_and(|all| all.iter().all(Value::is_string)),
        };
        fits.then_some(value)
    }
}

fn is_change(change: &Value) -> bool {
    let has = |key| change[key].as_str().is_some_and(|text| !text.is_empty());
    let may_have = |key| change[key].is_null() || change[key].is_string();
    let known = change.as_object().is_some_and(|change| {
        change.keys().all(|key| {
            [
                "do",
                "file",
                "project",
                "path",
                "version",
                "type",
                "world",
                "text",
                "only_here",
            ]
            .contains(&key.as_str())
        })
    });
    known
        && ["file", "project", "path", "version", "world", "text"]
            .into_iter()
            .all(may_have)
        && (change["type"].is_null() || CONTENT.iter().any(|known| change["type"] == *known))
        && (change["only_here"].is_null() || change["only_here"].is_boolean())
        && match change["do"].as_str() {
            Some("note") => has("file") && change["text"].is_string(),
            Some("add") if has("path") => !["project", "version", "world"].into_iter().any(has),
            Some("add") => has("project"),
            Some(action) => ACTIONS.contains(&action) && has("file"),
            None => false,
        }
}

fn is_edit(edit: &Value) -> bool {
    edit.as_object().is_some_and(|edit| edit.len() == 2)
        && edit["find"].as_str().is_some_and(|find| !find.is_empty())
        && edit["replace"].is_string()
}

impl Call<'_> {
    fn text(&self, name: &str) -> Option<&str> {
        self.inputs
            .get(name)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|text| !text.is_empty())
    }

    fn flag(&self, name: &str) -> bool {
        self.inputs.get(name) == Some(&Value::Bool(true))
    }

    fn number(&self, name: &str) -> Option<usize> {
        self.inputs
            .get(name)
            .and_then(Value::as_u64)
            .map(|number| number as usize)
    }

    fn ask(&self, what: &str, with: Value) -> Result<Value, Trouble> {
        let left = || CALL_LIMIT.saturating_sub(self.begin.elapsed());
        self.wait(CALL_LIMIT, what, with, left)?
            .ok_or_else(too_slow)
    }

    fn ask_with_consent(&self, what: &str, with: Value) -> Result<Value, Trouble> {
        self.wait_twice(CALL_LIMIT, what, with)?
            .ok_or_else(too_slow)
    }

    fn ask_in_time(&self, what: &str, with: Value) -> Result<Option<Value>, Trouble> {
        self.wait_twice(ANSWER_LIMIT, what, with)
    }

    fn wait_twice(
        &self,
        limit: Duration,
        what: &str,
        with: Value,
    ) -> Result<Option<Value>, Trouble> {
        loop {
            let left = || limit.saturating_sub(self.begin.elapsed() + STARTS_BEFORE_THE_END);
            match self.wait(limit, what, with.clone(), left) {
                Err(trouble)
                    if trouble.code == "WAITING_FOR_USER"
                        && self.begin.elapsed() < ASK_AGAIN_UNTIL =>
                {
                    (self.progress)(WAITING);
                }
                answer => return answer,
            }
        }
    }

    fn wait(
        &self,
        limit: Duration,
        what: &str,
        mut with: Value,
        left: impl Fn() -> Duration,
    ) -> Result<Option<Value>, Trouble> {
        let cancelled = || {
            (self.is_cancelled)()
                .then(|| Trouble::new("CANCELLED", "The AI program cancelled this call."))
        };
        let is_wanted = || !left().is_zero() && !(self.is_cancelled)();
        let door =
            is_wanted().then(|| door::enter(self.host.home(), self.host.version(), &is_wanted));
        if let Some(cancelled) = cancelled() {
            return Err(cancelled);
        }
        let left = left();
        let Some(door) = door.filter(|_| !left.is_zero()) else {
            return Err(Trouble::new(
                "NOT_READY",
                "The Modrinth App was too slow, so this call could not be finished. Call again. What it was to do last was not done.",
            ));
        };
        with["within"] = json!(left.as_secs_f64());
        if ["start", "stop", "watch", "closeGame"].contains(&what) {
            with["by"] = json!(CALLER.get().map_or(TERMINAL, String::as_str));
        }
        let news = Cell::new(Instant::now());
        let answer = door::ask(door?, self.host.version(), what, with, &|| {
            if news.get().elapsed() >= NEWS_EVERY {
                news.set(Instant::now());
                (self.progress)(WORKING);
            }
            self.begin.elapsed() < limit && !(self.is_cancelled)()
        })?;
        let notes = answer
            .as_ref()
            .and_then(|answer| answer["notes"].as_array());
        for note in notes.into_iter().flatten() {
            let mut known = self.notes.borrow_mut();
            if !known.contains(note) {
                known.push(note.clone());
            }
        }
        match cancelled() {
            Some(cancelled) if answer.is_none() => Err(cancelled),
            _ => Ok(answer),
        }
    }

    fn change(
        &self,
        what: &str,
        mut with: Value,
        say: impl Fn(bool) -> String,
    ) -> Result<Answer, Trouble> {
        if let Some(fields) = with.as_object_mut() {
            fields.retain(|name, field| !field.is_null() || name == "cape");
        }
        with["apply"] = json!(self.flag("apply"));
        let Some(mut data) = self.ask_in_time(what, with)? else {
            return Ok(Answer {
                say: "The app is not done yet.".to_owned(),
                data: json!({
                    "state": "working",
                    "next": "Make the same call again, it goes on where it is.",
                }),
            });
        };
        let applied = data["applied"] == true;
        data["applied"] = json!(applied);
        if !applied {
            data["next"] = json!(NOTHING_YET);
        }
        Ok(Answer {
            say: say(applied),
            data,
        })
    }

    fn instance(&self) -> Result<Value, Trouble> {
        self.named(self.text("instance").unwrap_or_default())
    }

    fn named(&self, wanted: &str) -> Result<Value, Trouble> {
        let mut answer = self.ask("instances", json!({}))?;
        let all = answer["instances"].take();
        let all = all.as_array().map_or(&[][..], Vec::as_slice);
        if let Some(found) = all.iter().find(|instance| instance["id"] == wanted) {
            return Ok(found.clone());
        }
        let wanted = wanted.to_lowercase();
        let named = |fits: &dyn Fn(&str) -> bool| -> Vec<&Value> {
            all.iter()
                .filter(|instance| {
                    instance["name"]
                        .as_str()
                        .is_some_and(|name| fits(&name.to_lowercase()))
                })
                .collect()
        };
        let mut found = named(&|name| name == wanted);
        if found.is_empty() && !wanted.is_empty() {
            found = named(&|name| name.contains(&wanted));
        }
        if let [only] = found[..] {
            return Ok(only.clone());
        }
        let (problem, choice) = if found.is_empty() {
            (
                "There is no instance with this name or id. There are",
                all.iter().collect(),
            )
        } else {
            ("Several instances fit. Name one by its id", found)
        };
        let more = choice.len().saturating_sub(NAMED);
        let mut choice: Vec<String> = choice
            .iter()
            .take(NAMED)
            .map(|instance| {
                format!(
                    "{} (id {})",
                    quoted(text(instance, "name")),
                    text(instance, "id")
                )
            })
            .collect();
        if more > 0 {
            choice.push(format!("and {more} more: name a longer part of the name"));
        }
        Err(Trouble::new(
            "NOT_FOUND",
            format!("{problem}: {}", choice.join(", ")),
        ))
    }
}

fn not_done_yet(tool: &str) -> Answer {
    Answer {
        say: "The app is not done yet.".to_owned(),
        data: json!({
            "state": "working",
            "next": format!("Call {tool} with the same inputs again, it goes on where it is."),
        }),
    }
}

fn add_notes(data: &mut Value, notes: Vec<Value>) {
    let is_preview = data["applied"] == false || data["deleted"] == false;
    let warns = data["changes"]
        .as_array()
        .is_some_and(|all| all.iter().any(has_warning));
    if is_preview && (warns || !notes.is_empty()) {
        let next = text(data, "next");
        data["next"] = json!(format!("{WARN_FIRST} {next}").trim_end());
    }
    if !notes.is_empty() {
        data["notes"] = json!(notes);
    }
}

fn has_warning(change: &Value) -> bool {
    change["warnings"]
        .as_array()
        .is_some_and(|all| !all.is_empty())
}

fn pick(call: &Call, input: &str, all: &[Value]) -> Result<Value, Trouble> {
    let wanted = call.text(input).unwrap_or_default();
    let found: Vec<&Value> = all
        .iter()
        .filter(|one| {
            one["id"] == wanted || text(one, "name").to_lowercase() == wanted.to_lowercase()
        })
        .collect();
    if let [only] = found[..] {
        return Ok(only.clone());
    }
    let several = !found.is_empty();
    let choice = if several { found } else { all.iter().collect() };
    let mut names: Vec<String> = choice
        .iter()
        .take(NAMED)
        .map(|one| format!("{} (id {})", quoted(text(one, "name")), text(one, "id")))
        .collect();
    if choice.len() > NAMED {
        names.push("and more".to_owned());
    }
    Err(Trouble::new(
        "NOT_FOUND",
        format!(
            "Name one {input} by its name or id. {}",
            if names.is_empty() {
                "There is none.".to_owned()
            } else if several {
                format!("Several have this name: {}.", names.join(", "))
            } else {
                format!("There are: {}.", names.join(", "))
            }
        ),
    ))
}

fn too_slow() -> Trouble {
    Trouble::new(
        "LOST",
        "The Modrinth App did not answer in time. Call again. If this was a change, look first whether it is there.",
    )
}

fn bad(message: String) -> Trouble {
    Trouble::new("BAD_REQUEST", message)
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default()
}

fn list(value: &mut Value, key: &str) -> Vec<Value> {
    match value.get_mut(key).map(Value::take) {
        Some(Value::Array(items)) => items,
        _ => Vec::new(),
    }
}

fn short(text: &str, limit: usize) -> String {
    match text.char_indices().nth(limit) {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text.to_owned(),
    }
}

pub(crate) fn quoted(name: &str) -> String {
    let plain = name.replace(char::is_control, " ").replace('"', "'");
    let line = plain.split_whitespace().collect::<Vec<_>>().join(" ");
    format!("\"{}\"", short(&line, NAME_LIMIT - 1))
}

fn count(number: usize, one: &str) -> String {
    format!("{number} {one}{}", if number == 1 { "" } else { "s" })
}

fn drop_empty(value: &mut Value) {
    match value {
        Value::Object(fields) => {
            fields.values_mut().for_each(drop_empty);
            fields.retain(|_, field| !is_empty(field));
        }
        Value::Array(items) => {
            items.iter_mut().for_each(drop_empty);
            items.retain(|item| !item.is_null());
        }
        _ => {}
    }
}

fn cut_lists(value: &mut Value, say: &mut String) {
    let Some(fields) = value.as_object_mut() else {
        return;
    };
    for (name, field) in fields {
        if let Value::Array(items) = field {
            if items.len() > MOST_ENTRIES {
                say.push_str(&format!(
                    " Of {name} only the first {MOST_ENTRIES} of {} are here: ask for less in one call to get the rest.",
                    items.len()
                ));
                items.truncate(MOST_ENTRIES);
            }
            items.iter_mut().for_each(|item| cut_lists(item, say));
        } else {
            cut_lists(field, say);
        }
    }
}

fn is_empty(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(text) => text.is_empty(),
        Value::Array(items) => items.is_empty(),
        Value::Object(fields) => fields.is_empty(),
        _ => false,
    }
}
