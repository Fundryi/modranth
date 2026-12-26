mod change;
mod look;
mod run;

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
}

pub struct Call<'a> {
    pub host: &'a dyn Host,
    pub inputs: Map<String, Value>,
    pub progress: &'a dyn Fn(&str),
    pub is_cancelled: &'a dyn Fn() -> bool,
}

pub struct Answer {
    pub say: String,
    pub data: Value,
}

const WAITING: &str = "Waiting for the answer of the user in the Modrinth App";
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

pub static TOOLS: [Tool; 10] = [
    Tool {
        name: "status",
        title: "State of Modranth and the app",
        about: "Is the Modrinth App open, is the AI helper on, which games run, and what the user has to do when something is missing. Works while the app is closed. Call it first, and after the errors APP_CLOSED, SWITCHED_OFF and NOT_INSTALLED.",
        inputs: &[optional(
            "open_app",
            Kind::Flag,
            "Start the Modrinth App if it is closed and wait until it answers (up to 40 s)",
        )],
        effect: Effect::Acts,
        online: false,
        work: look::status,
    },
    Tool {
        name: "list_instances",
        title: "List the instances",
        about: "All instances (modpacks and own profiles) with Minecraft version and loader, last played first.",
        inputs: &[],
        effect: Effect::Reads,
        online: false,
        work: look::list_instances,
    },
    Tool {
        name: "inspect_instance",
        title: "Look into an instance",
        about: "Memory, Java and content of one instance: name, version, file, off, update available. 60 entries at a time. \"file\" is the key for manage_mods.",
        inputs: &[
            INSTANCE,
            optional(
                "search",
                Kind::Text,
                "Only content whose name, file or author holds this text",
            ),
            optional(
                "from",
                Kind::Number(0, 100_000),
                "Entry to begin with, from \"next_from\" of the last answer",
            ),
        ],
        effect: Effect::Reads,
        online: false,
        work: look::inspect_instance,
    },
    Tool {
        name: "diagnose_crash",
        title: "Explain the last crash",
        about: "Reads all logs and reports of the last run and names the cause, how sure that is, the mods involved, the proof and the fix. Does not start the game. Use it when the game has crashed already.",
        inputs: &[INSTANCE],
        effect: Effect::Reads,
        online: false,
        work: run::diagnose_crash,
    },
    Tool {
        name: "read_log",
        title: "Read a log",
        about: "Only when diagnose_crash found no cause. Without file: the list of logs and reports, newest first. With file: up to 80 numbered lines, around the hits of search, or from line from on, or the end.",
        inputs: &[
            INSTANCE,
            optional(
                "file",
                Kind::Text,
                "Name from the list, for example latest.log",
            ),
            optional(
                "search",
                Kind::Text,
                "Text to find, upper and lower case are the same",
            ),
            optional(
                "from",
                Kind::Number(1, 100_000_000),
                "First line to read or to search",
            ),
        ],
        effect: Effect::Reads,
        online: false,
        work: look::read_log,
    },
    Tool {
        name: "launch_and_watch",
        title: "Start the game and watch it",
        about: "Starts the instance, or goes on watching it when it runs, and returns after at most 50 s. state: \"starting\" (still loading: call again with go_on=true), \"menu\" (the main menu is there, it works), \"running\" (up and quiet, but no known sign of the menu), \"crashed\" (with the diagnosis), \"closed\" (ended without a crash), \"not_started\" (the app could not begin, with the reason). The first time the app asks the user for permission.",
        inputs: &[
            INSTANCE,
            optional(
                "go_on",
                Kind::Flag,
                "Only watch the run that was started before, never start a new one",
            ),
            optional(
                "close",
                Kind::Flag,
                "Close the game once it is in the menu or runs, ready for the next try",
            ),
        ],
        effect: Effect::Acts,
        online: false,
        work: run::launch_and_watch,
    },
    Tool {
        name: "search_modrinth",
        title: "Search Modrinth",
        about: "Finds projects on Modrinth that fit the Minecraft version and loader of the instance (query), or lists the fitting versions of one project and what they need (project).",
        inputs: &[
            INSTANCE,
            optional("query", Kind::Text, "What to search for"),
            optional(
                "project",
                Kind::Text,
                "Id or slug of a project: list its versions",
            ),
            optional(
                "limit",
                Kind::Number(1, 10),
                "Number of projects, default 5",
            ),
        ],
        effect: Effect::Reads,
        online: true,
        work: look::search_modrinth,
    },
    Tool {
        name: "manage_mods",
        title: "Change the mods",
        about: "Turns mods on or off, adds, updates or removes them, or puts everything back. Without apply=true nothing changes: the answer shows what would happen, needed mods included. Then call it again with the same changes and apply=true. Prefer \"off\" to \"remove\". The first time the app asks the user for permission.",
        inputs: &[
            INSTANCE,
            optional("changes", Kind::Changes, "Changes to make together"),
            optional(
                "put_back",
                Kind::Flag,
                "Undo every change an AI made to this instance. Instead of changes",
            ),
            optional("apply", Kind::Flag, "Do it. Default false: only show it"),
        ],
        effect: Effect::Destroys,
        online: true,
        work: change::manage_mods,
    },
    Tool {
        name: "bisect_crash",
        title: "Find the mod by halving",
        about: "Finds the mod behind a crash without a known cause: turns half of the mods off, you test, it halves again. \"start\", then launch_and_watch and report \"crashed\" or \"worked\" until it says \"found\". Then all mods are back as before. \"stop\" ends the search early and puts them back too.",
        inputs: &[
            INSTANCE,
            required(
                "step",
                Kind::OneOf(&["start", "crashed", "worked", "stop", "status"]),
                "What happened, or what to do",
            ),
        ],
        effect: Effect::Acts,
        online: false,
        work: change::bisect_crash,
    },
    Tool {
        name: "manage_modranth",
        title: "Features of Modranth",
        about: "Without inputs: all features of Modranth and whether they are on and work. With feature and on: switches one. The app asks the user for permission.",
        inputs: &[
            optional("feature", Kind::Text, "Id of the feature"),
            optional("on", Kind::Flag, "true: switch it on, false: off"),
        ],
        effect: Effect::Acts,
        online: false,
        work: change::manage_modranth,
    },
];

pub fn find(name: &str) -> Option<&'static Tool> {
    TOOLS.iter().find(|tool| tool.name == name)
}

pub fn names() -> String {
    TOOLS.each_ref().map(|tool| tool.name).join(", ")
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
        let mut answer = (self.work)(&Call {
            host,
            inputs: self.checked(inputs)?,
            progress,
            is_cancelled,
        })?;
        drop_empty(&mut answer.data);
        Ok(answer)
    }

    fn checked(&self, inputs: Map<String, Value>) -> Result<Map<String, Value>, Trouble> {
        let mut checked = Map::new();
        for (name, value) in inputs.into_iter().filter(|(_, value)| !value.is_null()) {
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
                        "file": {"type": "string", "description": "For on, off, update, remove: the file from inspect_instance"},
                        "project": {"type": "string", "description": "For add: id or slug of the project"},
                        "version": {"type": "string", "description": "For add and update: a version id, default the newest that fits"},
                    },
                    "required": ["do"],
                    "additionalProperties": false,
                },
            }),
        };
        schema["description"] = json!(self.about);
        schema
    }
}

const ACTIONS: [&str; 5] = ["on", "off", "add", "update", "remove"];

impl Kind {
    pub fn wanted(&self) -> String {
        match self {
            Kind::Text => "a text".into(),
            Kind::Flag => "true or false".into(),
            Kind::Number(least, most) => format!("a number from {least} to {most}"),
            Kind::OneOf(words) => format!("one of {}", words.join(", ")),
            Kind::Changes => "a list like [{\"do\":\"off\",\"file\":\"mods/name.jar\"},{\"do\":\"add\",\"project\":\"sodium\"}]; do is on, off, add, update or remove, version is optional".into(),
        }
    }

    fn read(&self, value: Value) -> Option<Value> {
        let value = match (self, value) {
            (Kind::Text | Kind::OneOf(_), Value::Number(number)) => json!(number.to_string()),
            (Kind::Flag | Kind::Number(..) | Kind::Changes, Value::String(text)) => {
                serde_json::from_str(&text).ok()?
            }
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
        };
        fits.then_some(value)
    }
}

fn is_change(change: &Value) -> bool {
    let has = |key| change.get(key).is_some_and(Value::is_string);
    let known = change.as_object().is_some_and(|change| {
        change
            .keys()
            .all(|key| ["do", "file", "project", "version"].contains(&key.as_str()))
    });
    known
        && match change["do"].as_str() {
            Some("add") => has("project"),
            Some(action) => ACTIONS.contains(&action) && has("file"),
            None => false,
        }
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
        door::ask(self.host.home(), what, with)
    }

    fn ask_with_consent(&self, what: &str, with: Value) -> Result<Value, Trouble> {
        match self.ask(what, with.clone()) {
            Err(trouble) if trouble.code == "WAITING_FOR_USER" && !(self.is_cancelled)() => {
                (self.progress)(WAITING);
                self.ask(what, with)
            }
            answer => answer,
        }
    }

    fn instance(&self) -> Result<Value, Trouble> {
        let wanted = self.text("instance").unwrap_or_default();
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
        let choice: Vec<String> = choice
            .iter()
            .take(40)
            .map(|instance| format!("{} (id {})", text(instance, "name"), text(instance, "id")))
            .collect();
        Err(Trouble::new(
            "NOT_FOUND",
            format!("{problem}: {}", choice.join(", ")),
        ))
    }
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

fn is_empty(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(text) => text.is_empty(),
        Value::Array(items) => items.is_empty(),
        Value::Object(fields) => fields.is_empty(),
        _ => false,
    }
}
