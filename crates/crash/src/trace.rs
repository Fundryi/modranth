use std::sync::LazyLock;

use regex::Regex;

use super::mods::{Who, is_code_of, part_of_fabric_api};
use super::patterns::{names_of, short};
use super::run::Text;
use super::{Cause, Kind, Named, Need, Proof, Sure};
use crate::quoted;

pub const SIGNS_OF_A_CRASH: [&str; 11] = [
    "---- Minecraft Crash Report ----",
    "Exception in thread \"",
    "Uncaught exception in thread",
    "Unreported exception thrown",
    "Encountered an unexpected exception",
    "Failed to start the minecraft server",
    "/FATAL]",
    "Reported exception thrown",
    "Unhandled game exception",
    "Minecraft has crashed!",
    "-- Crash --",
];
const FOLLOWS: [&str; 6] = [
    "Could not initialize class",
    "Registry Object not present",
    "Registry is already frozen",
    "No model for layer",
    "before config is loaded",
    "Trying to access unbound value",
];
const AROUND: [&str; 2] = [".wrapMethod$", ".wrapOperation$"];
const LOADING: [&str; 6] = [
    "java.lang.ClassLoader",
    "java.security.SecureClassLoader",
    "java.net.URLClassLoader",
    "java.lang.Class.",
    "cpw.mods.",
    "ModuleClassLoader",
];
const SYSTEM: [&str; 16] = [
    "kernelbase",
    "kernel32",
    "ntdll",
    "ucrtbase",
    "msvcrt",
    "msvcp",
    "vcruntime",
    "libc.so",
    "libc++",
    "libstdc++",
    "libpthread",
    "libsystem",
    "ld-linux",
    "lwjgl",
    "liblwjgl",
    "jemalloc",
];
const REPORT: &str = "---- Minecraft Crash Report ----";
const GAME: [&str; 2] = ["net.minecraft.", "com.mojang."];
const FABRIC_API: &str = "net.fabricmc.fabric.";
const PROBLEM: &str = "# Problematic frame:";
const NEAR: usize = 12;
const CALLERS: usize = 40;
const NOT_MODS: [&str; 35] = [
    "java.",
    "javax.",
    "jdk.",
    "sun.",
    "com.sun.",
    "net.minecraft.",
    "com.mojang.",
    "net.fabricmc.",
    "net.minecraftforge.",
    "net.neoforged.",
    "cpw.mods.",
    "org.spongepowered.",
    "org.quiltmc.",
    "com.llamalad7.mixinextras.",
    "org.lwjgl.",
    "io.netty.",
    "it.unimi.",
    "com.google.",
    "org.apache.",
    "org.slf4j.",
    "kotlin.",
    "kotlinx.",
    "scala.",
    "org.objectweb.",
    "com.electronwill.",
    "com.modrinth.",
    "org.joml.",
    "org.prismlauncher.",
    "org.multimc.",
    "io.github.zekerzhayard.",
    "oshi.",
    "com.ibm.",
    "gnu.",
    "org.openjdk.",
    "LZMA.",
];
const MISSING: [&str; 6] = [
    "NoSuchMethodError",
    "NoSuchFieldError",
    "NoClassDefFoundError",
    "ClassNotFoundException",
    "AbstractMethodError",
    "IncompatibleClassChangeError",
];
const MIXIN: &str = "org.spongepowered.asm.mixin.";
const LONGEST: usize = 400;
const LEAST_PARTS: usize = 3;
const NEAR_GAME: usize = 5;
const MOST_CHANGERS: usize = 3;
const OWN_PARTS: usize = 4;
const LONGEST_LINE: usize = 16 * 1024;
const LONGEST_MESSAGE: usize = 6;
const MOST_TRACES: usize = 50;
const MOST_MARKED: usize = 3;
const EXITED: &str = "# Process exited";
const MESSAGE_OF_ANOTHER: &str = "InterModProcessEvent";
const NOT_READABLE: [&str; 7] = [
    "JsonSyntaxException",
    "JsonParseException",
    "MalformedJsonException",
    "ParsingException",
    "ParseException",
    "SyntaxError",
    "YAMLException",
];
const READERS: [&str; 8] = [
    "autoconfig.",
    "clothconfig.",
    "nightconfig.",
    ".toml.",
    "jankson.",
    "com.google.gson.",
    "snakeyaml.",
    "typesafe.config.",
];
const NO_SETTINGS: [&str; 3] = [".moddiscovery.", ".resource", ".recipe"];
const OF_SETTINGS: [&str; 6] = [
    "autoconfig.",
    "clothconfig.",
    "nightconfig.",
    ".toml.",
    "jankson.",
    "typesafe.config.",
];
const OF_THE_GAME: &str = "net.minecraft.";
const SETTINGS_OF_THE_GAME: &str = "net.minecraft.client.Options.";

#[derive(Clone)]
struct Block<'a> {
    head: &'a str,
    at: usize,
    frames: Vec<(&'a str, usize)>,
    suppressed: bool,
}

pub struct Last {
    file: String,
    is_report: bool,
    from: usize,
    to: usize,
    configs: Vec<String>,
    changed: Vec<String>,
}

struct Lost {
    class: String,
    member: Option<String>,
    whole: bool,
}

struct Misfit {
    id: &'static str,
    what: String,
    fix: String,
    mods: Vec<Named>,
    needs: Vec<Need>,
    most: Sure,
}

struct Parts {
    module: Regex,
    handler: Regex,
    mixin: Regex,
    jar: Regex,
    marked: Regex,
    changer: Regex,
    config: Regex,
    target: Regex,
    coremod: Regex,
    thing: Regex,
    setting: Regex,
    note: Regex,
    file: Regex,
}

static PARTS: LazyLock<Option<Parts>> = LazyLock::new(|| {
    Some(Parts {
        module: Regex::new(r"^(?:TRANSFORMER|LAYER [A-Z]+|GAME)/([a-z0-9_.]+)@").ok()?,
        handler: Regex::new(r"\.(?:lambda\$)?[A-Za-z]+\$(?:[a-z]{3}[0-9]{3}\$([a-z][a-z0-9_-]+)|([a-z][a-z0-9_-]+)\$[a-z]{3}[0-9]{3})\$").ok()?,
        mixin: Regex::new(r"\.[A-Za-z]+\$(?:[a-z0-9_-]+\$)?[a-z]{3}[0-9]{3}\$").ok()?,
        jar: Regex::new(r"~?\[([^\]\n:]+?(?:\.jar|\.i[0-9]))[%:!]").ok()?,
        marked: Regex::new(r"(?m)^[ \t]+([^|\n]+?\.jar) *\|([^|\n]+)\|([a-z0-9_]+) *\|[^|\n]*\|ERROR *\|").ok()?,
        note: Regex::new(r"pl:mixin:A(?:PP)?:([^:,}]+\.json5?):[^ ,}]+(?: from mod ([A-Za-z0-9_-]+))?").ok()?,
        file: Regex::new(r"\b([a-z][a-z0-9_-]+):([a-z0-9_./-]+/[a-z0-9_.-]+\.(?:json|png|ogg|nbt|fsh|vsh|mcmeta))\b").ok()?,
        changer: Regex::new(r"\bfrom mod ([A-Za-z0-9_-]+)").ok()?,
        config: Regex::new(r"([A-Za-z0-9_.-]*mixins?[A-Za-z0-9_.-]*\.json5?\b|[A-Za-z0-9_.-]+\.json5?:[A-Za-z])").ok()?,
        coremod: Regex::new(r"\bxf:(?:fml:)?([A-Za-z][A-Za-z0-9_-]*):").ok()?,
        thing: Regex::new(r"\b([a-z][a-z0-9_-]+):[a-z0-9_./-]+").ok()?,
        setting: Regex::new(r"([A-Za-z0-9_.-]+\.(?:toml|json5?|ya?ml|cfg|conf|properties))\b").ok()?,
        target: Regex::new(r"Mixin transformation of ([A-Za-z0-9_.$]+) failed").ok()?,
    })
});

pub fn explain(texts: &[Text], who: &Who) -> (Option<Cause>, Option<Last>) {
    let Some((text, blocks, ending)) = last_trace(texts) else {
        return (None, None);
    };
    let mut cause = mixin(text, &blocks, who).or_else(|| {
        (ending != Ending::Unknown)
            .then(|| {
                damaged_settings(text, &blocks, who).or_else(|| blame(texts, text, &blocks, who))
            })
            .flatten()
    });
    if let Some(cause) = cause.as_mut().filter(|cause| !is_about_settings(cause)) {
        doubt(cause);
    }
    let is_said = ending == Ending::Said;
    (cause, is_said.then(|| Last::of(text, &blocks)).flatten())
}

pub fn is_about_settings(cause: &Cause) -> bool {
    ["broken-config", "unknown-broken-config"].contains(&cause.id.as_str())
}

fn damaged_settings(text: &Text, blocks: &[Block], who: &Who) -> Option<Cause> {
    let parts = PARTS.as_ref()?;
    let main = || blocks.iter().rev().filter(|block| !block.suppressed);
    let is_reader = |frame: &str| READERS.iter().any(|reader| frame.contains(reader));
    let settings = |frame: &str| {
        if frame.contains(OF_THE_GAME) && !frame.contains(SETTINGS_OF_THE_GAME) {
            return false;
        }
        let class = class_of(frame).unwrap_or_default().to_lowercase();
        ["config", "settings", "options"]
            .iter()
            .any(|word| class.contains(word))
    };
    let block = main().find(|block| {
        let near = || block.frames.iter().take(CALLERS).map(|(frame, _)| *frame);
        let by_reader = near().next().is_some_and(is_reader) || near().take(NEAR).any(is_reader);
        let of_toml = near().next().is_some_and(|frame| frame.contains(".toml."));
        (NOT_READABLE.contains(&kind(block.head)) || of_toml)
            && by_reader
            && near().any(settings)
            && !near().any(|frame| NO_SETTINGS.iter().any(|no| frame.contains(no)))
    })?;
    let frames = || main().flat_map(|block| &block.frames);
    let owner = frames()
        .filter(|(frame, _)| !is_reader(frame))
        .find_map(|(frame, _)| match owner(frame, who) {
            Some(Owner::Mod(named)) => Some(named),
            _ => None,
        });
    let file = main().find_map(|block| Some(parts.setting.captures(block.head)?[1].to_owned()));
    let whose = owner
        .as_ref()
        .map_or_else(String::new, |named| match quoted(&named.name) {
            name if named.is_guess => format!(", most likely of {name},"),
            name => format!(" of {name}"),
        });
    let which = file.as_ref().map_or_else(
        || format!("A settings file{whose}"),
        |file| format!("The settings file {file}{whose}"),
    );
    let why = block.head.split_once(": ").map_or("", |(_, why)| why);
    let why = why.split_whitespace().collect::<Vec<_>>().join(" ");
    let is_known = owner.is_some() || file.is_some();
    let is_of_settings =
        |(frame, _): &(&str, usize)| OF_SETTINGS.iter().any(|of| frame.contains(of));
    let mut asking = block.frames.iter().filter(|(frame, _)| !is_reader(frame));
    let is_sure = (file.is_some() && asking.next().is_some_and(|(frame, _)| settings(frame)))
        || block.frames.iter().take(NEAR).any(is_of_settings);
    Some(Cause {
        id: if is_known { "broken-config" } else { "unknown-broken-config" }.to_owned(),
        what: format!("{which} is damaged and cannot be read: {}", short(&why, 160)),
        sure: if is_sure { Sure::High } else { Sure::Medium },
        mods: owner.into_iter().collect(),
        noticed_in: Vec::new(),
        needs: Vec::new(),
        fix: "Look for that file in the config folder. Repair it, or delete it: most mods write a new one."
            .to_owned(),
        proof: vec![text.proof(block.at)],
    })
}

pub enum Behind {
    Itself,
    Mixin,
    Another(Named),
}

pub fn behind(text: &Text, at: usize, mods: &[Named], who: &Who) -> Behind {
    let blocks = blocks(text, at);
    let main = || blocks.iter().rev().filter(|block| !block.suppressed);
    if main().any(|block| block.head.starts_with(MIXIN)) {
        let named = mixin(text, &blocks, who).map(|cause| cause.mods);
        return match named {
            Some(named) if named.iter().any(|one| mods.contains(one)) => Behind::Itself,
            _ => Behind::Mixin,
        };
    }
    if main().any(|block| is_missing(block.head)) {
        return Behind::Itself;
    }
    let frames = || main().flat_map(|block| &block.frames).copied();
    let is_message = text.body[at..]
        .lines()
        .next()
        .is_some_and(|line| line.contains(MESSAGE_OF_ANOTHER));
    let is_alone = || {
        frames().all(|(frame, _)| match owner(frame, who) {
            Some(Owner::Mod(named)) => !mods.contains(&named),
            Some(Owner::Nobody(_)) => false,
            None => true,
        })
    };
    match owner_of(frames(), who) {
        Some((Owner::Mod(named), _, true))
            if !named.is_guess && !mods.contains(&named) && (is_message || is_alone()) =>
        {
            Behind::Another(named)
        }
        _ => Behind::Itself,
    }
}

fn doubt(cause: &mut Cause) {
    let guessed = cause.mods.iter().filter(|named| named.is_guess);
    let names = names_of(guessed);
    if !names.is_empty() {
        cause.sure = Sure::Low;
        cause.fix = format!(
            "That it is {names} is a guess from the name of the code. Look at the error with read_log, and change a mod only when it shows why."
        );
    }
}

pub fn follow_from_another(places: &[(&Text, usize)]) -> Vec<bool> {
    let traces: Vec<Vec<Block>> = places.iter().map(|(text, at)| blocks(text, *at)).collect();
    let needs = |blocks: &[Block]| {
        blocks
            .iter()
            .rev()
            .find_map(|block| never_built(block.head))
    };
    traces
        .iter()
        .map(|blocks| {
            needs(blocks).is_some_and(|class| {
                let builds = |block: &Block| block.frames.iter().any(|(at, _)| at.contains(&class));
                traces
                    .iter()
                    .any(|other| needs(other).as_ref() != Some(&class) && other.iter().any(builds))
            })
        })
        .collect()
}

fn never_built(error: &str) -> Option<String> {
    let (_, class) = error.split_once("Could not initialize class ")?;
    Some(format!("{}.<clinit>", class.split_whitespace().next()?))
}

#[derive(PartialEq)]
enum Ending {
    Said,
    LastWords,
    Unknown,
}

fn last_trace<'a>(texts: &'a [Text<'a>]) -> Option<(&'a Text<'a>, Vec<Block<'a>>, Ending)> {
    let text = texts
        .iter()
        .find(|text| text.kind == Kind::Crash)
        .or_else(|| texts.iter().find(|text| text.kind != Kind::Java))?;
    if text.kind == Kind::Crash {
        return Some((text, blocks(text, 0), Ending::Said));
    }
    let mut starts: Vec<usize> = SIGNS_OF_A_CRASH
        .iter()
        .filter_map(|start| text.body.rfind(start))
        .collect();
    starts.sort_unstable();
    let known = starts
        .into_iter()
        .rev()
        .map(|start| blocks(text, start))
        .find(|blocks| blocks.iter().any(|block| !block.frames.is_empty()));
    match known {
        Some(known) => Some((text, known, Ending::Said)),
        None => {
            let blocks = blocks(text, traces(&text.body).last()?);
            let end = blocks.last()?.frames.last()?.1;
            let is_the_end = text.body[end..]
                .lines()
                .skip(1)
                .all(|line| line.trim().is_empty() || line.starts_with(EXITED));
            let ending = if is_the_end {
                Ending::LastWords
            } else {
                Ending::Unknown
            };
            Some((text, blocks, ending))
        }
    }
}

impl Last {
    fn of(text: &Text, blocks: &[Block]) -> Option<Self> {
        let parts = PARTS.as_ref()?;
        let (first, last) = (blocks.first()?, blocks.last()?);
        let end = last.frames.last().map_or(last.at, |(_, at)| *at);
        let messages = blocks
            .iter()
            .filter(|block| block.head.starts_with(MIXIN))
            .map(|block| message(text, block));
        Some(Self {
            file: text.name.to_owned(),
            is_report: text.kind == Kind::Crash,
            from: text.proof(first.at).line,
            to: text.proof(end).line,
            configs: messages
                .filter_map(|message| config(parts, &message))
                .collect(),
            changed: blocks
                .iter()
                .filter_map(|block| Some(parts.target.captures(block.head)?[1].to_owned()))
                .collect(),
        })
    }

    pub fn holds(&self, proof: &Proof) -> bool {
        proof.file == self.file && (self.from..=self.to).contains(&proof.line)
    }

    pub fn is_after(&self, proof: &Proof) -> bool {
        self.is_report || (proof.file == self.file && proof.line < self.from)
    }

    pub fn is_about(&self, config: &str, line: &str) -> bool {
        match self.configs.as_slice() {
            [] => self.changed.iter().any(|class| line.contains(class)),
            configs => configs.iter().any(|one| config == one),
        }
    }
}

fn config(parts: &Parts, message: &str) -> Option<String> {
    let found = parts.config.captures(message)?;
    let config = found[1].split(':').next()?;
    Some(config.to_owned())
}

fn blame(texts: &[Text], text: &Text, blocks: &[Block], who: &Who) -> Option<Cause> {
    let real = blocks.iter().filter(|block| !block.frames.is_empty());
    let traced: Vec<&Block> = match real.clone().filter(|block| !block.suppressed).count() {
        0 => real.rev().collect(),
        _ => real.rev().filter(|block| !block.suppressed).collect(),
    };
    let block = traced
        .iter()
        .find(|block| is_missing(block.head))
        .or(traced.first())?;
    let (error, error_at) = (block.head, block.at);
    let missing = is_missing(error);
    let lost = lost(error).filter(|_| missing);
    let guilty = lost
        .as_ref()
        .filter(|lost| kind(error) == "AbstractMethodError" && !of_the_game(&lost.class))
        .map(|lost| {
            let owner = who.by_class_or_guess(&lost.class).map(Owner::Mod);
            let owner = owner.unwrap_or_else(|| Owner::Nobody(package(&lost.class)));
            (owner, error_at, true)
        });
    let frames = traced.iter().flat_map(|block| &block.frames);
    let blamed = match guilty {
        Some(guilty) => Some(guilty),
        None => owner_of(frames.clone().map(|(frame, at)| (*frame, *at)), who),
    };
    if got_nothing(block)
        && let Some((owner, at, _)) = &blamed
    {
        let proof = vec![text.proof(error_at), text.proof(*at)];
        return Some(broke_here(owner.named(), block, proof));
    }
    if follows(block)
        && let Some((owner, at, _)) = &blamed
    {
        let victim = owner.named();
        return Some(
            earlier(texts, text, block, &victim, who).unwrap_or_else(|| {
                let proof = vec![text.proof(error_at), text.proof(*at)];
                lost_its_own(&victim, block, who, &proof)
                    .unwrap_or_else(|| broke_here(victim, block, proof))
            }),
        );
    }
    if !missing && let Some(cause) = file_of_a_mod(text, blocks, blamed.as_ref(), who) {
        return Some(cause);
    }
    let outer = || {
        let outer = blocks.iter().find(|block| !block.frames.is_empty())?;
        if only_catches(outer) {
            return None;
        }
        match owner_of(outer.frames.iter().copied(), who)? {
            (Owner::Mod(named), _, true) if outer.at != block.at && !named.is_guess => {
                Some((named, outer.at))
            }
            _ => None,
        }
    };
    let (named, at, near) = match blamed {
        Some((Owner::Mod(named), at, near)) => (named, at, near),
        Some((Owner::Nobody(package), at, _)) => {
            let caller = frames
                .take(CALLERS)
                .find_map(|(frame, _)| match owner(frame, who) {
                    Some(Owner::Mod(named)) => Some(named),
                    _ => None,
                });
            if let Some(caller) = caller.clone().filter(|named| is_code_of(&package, named)) {
                let proof = vec![text.proof(error_at), text.proof(at)];
                return Some(ran(caller.guessed(), missing, Sure::Low, error, proof));
            }
            if let Some((user, at)) = outer() {
                let proof = vec![text.proof(at), text.proof(error_at)];
                return Some(failed_with(
                    user,
                    &format!("the library {package}"),
                    error,
                    proof,
                ));
            }
            let called = match &lost {
                Some(lost) => format!(", which needs {}", lost.that()),
                None => caller.as_ref().map_or_else(String::new, |caller| {
                    format!(", called by {}", quoted(&caller.name))
                }),
            };
            return Some(Cause {
                id: if missing {
                    "mods-do-not-fit"
                } else {
                    "mod-crashed"
                }
                .to_owned(),
                what: format!(
                    "The game crashed in the code {package} ({}){called}; no mod with that name was found.",
                    short(kind(error), 60)
                ),
                sure: Sure::Low,
                mods: Vec::new(),
                noticed_in: caller.into_iter().collect(),
                needs: Vec::new(),
                fix: "Look up which mod this code belongs to, then update that mod or turn it off."
                    .to_owned(),
                proof: vec![text.proof(error_at), text.proof(at)],
            });
        }
        None if follows(block) || lost.as_ref().is_some_and(|lost| !of_the_game(&lost.class)) => {
            let lost = lost.filter(|lost| !of_the_game(&lost.class))?;
            let class = short(&lost.class, 100);
            let off = who.turned_off(&lost.class).filter(|_| lost.whole);
            let (what, fix) = match &off {
                Some(off) => (
                    format!("A mod uses {class}. It is in the file of {}, and that mod is turned off.", quoted(&off.name)),
                    format!("Turn {} on again.", quoted(&off.name)),
                ),
                None if lost.whole => (
                    format!("A mod uses {class}, which is not there: a mod it builds on is missing or has another version."),
                    "Look up which mod this code belongs to, and which version of it the other mods ask for.".to_owned(),
                ),
                None => (
                    format!("Something in the game needs {}.", lost.that()),
                    "Look up which mod this code belongs to, and which version of it the other mods ask for.".to_owned(),
                ),
            };
            return Some(Cause {
                id: if off.is_some() {
                    "missing-mod"
                } else {
                    "mods-do-not-fit"
                }
                .to_owned(),
                what,
                sure: Sure::Low,
                mods: Vec::new(),
                noticed_in: Vec::new(),
                needs: off
                    .iter()
                    .map(|off| Need::new(&off.name, None, None))
                    .collect(),
                fix,
                proof: vec![text.proof(error_at)],
            });
        }
        None => {
            return shared(text, block, who)
                .or_else(|| in_fabric_api(text, block, who))
                .or_else(|| changed(text, block, who));
        }
    };
    let sure = if near { Sure::Medium } else { Sure::Low };
    let proof = vec![text.proof(error_at), text.proof(at)];
    if let Some(lost) = &lost {
        if let Some(cause) = asked_by_another(&named, "", lost, block, who, &proof) {
            return Some(cause);
        }
        if let Some(misfit) = misfit(&named, "needs", lost, who) {
            return Some(misfit.cause(sure, proof));
        }
    }
    Some(match outer() {
        Some((user, at))
            if !missing && who.has_files() && !who.builds_on(&named, &user) && user != named =>
        {
            let proof = vec![text.proof(at), text.proof(error_at)];
            let mut cause = failed_with(user, &quoted(&named.name), error, proof);
            cause.mods.push(named);
            cause
        }
        _ => ran(named, missing, sure, error, proof),
    })
}

fn asked_by_another(
    named: &Named,
    failed: &str,
    lost: &Lost,
    block: &Block,
    who: &Who,
    proof: &[Proof],
) -> Option<Cause> {
    let mut asking = block.frames.iter().filter(|(frame, _)| {
        !LOADING.iter().any(|loading| frame.contains(loading))
            && class_of(frame).is_some_and(|class| {
                let java = ["java.", "jdk.", "sun."];
                !java.iter().any(|java| class.starts_with(java))
            })
    });
    let author = |class: &str| {
        class
            .split('.')
            .take(2)
            .map(str::to_owned)
            .collect::<Vec<_>>()
    };
    let (asker, _) = asking.find(|(frame, _)| {
        let is_game = || {
            GAME.iter()
                .any(|game| class_of(frame).is_some_and(|class| class.starts_with(game)))
        };
        owner(frame, who).is_some() || (!lost.whole && !is_game())
    })?;
    let owns = who.by_class_or_guess(&lost.class);
    if !lost.whole && owns.is_some_and(|owner| owner == *named) {
        return None;
    }
    let brought: Vec<Named> = who
        .owners(&lost.class)
        .into_iter()
        .filter(|owner| owner != named)
        .collect();
    let (asker, mut mods) = match owner(asker, who) {
        Some(Owner::Mod(asker)) if asker == *named => return None,
        Some(Owner::Mod(asker)) if lost.whole => {
            let mut cause = misfit(&asker, "needs", lost, who)?.cause(Sure::Medium, proof.to_vec());
            cause.what.push_str(failed);
            cause.noticed_in = vec![named.clone()];
            return Some(cause);
        }
        Some(Owner::Mod(asker)) => (quoted(&asker.name), vec![asker]),
        Some(Owner::Nobody(package)) if is_of_the_entry(&package, block) => return None,
        Some(Owner::Nobody(package)) => (package, Vec::new()),
        None if author(class_of(asker)?) == author(&lost.class) => return None,
        None => (package(class_of(asker)?), Vec::new()),
    };
    mods.extend(brought.iter().take(MOST_CHANGERS).cloned());
    let inside = if brought.is_empty() {
        String::new()
    } else {
        let names = names_of(&brought);
        format!(" That class is in {names}.")
    };
    Some(Cause {
        id: "mods-do-not-fit".to_owned(),
        what: format!(
            "Code of {asker}, not of {}, needs {}.{inside}{failed}",
            quoted(&named.name),
            lost.that()
        ),
        sure: Sure::Low,
        mods,
        noticed_in: vec![named.clone()],
        needs: Vec::new(),
        fix: format!(
            "Find out which mod brings {} in another version than {asker} asks for.",
            if lost.class.is_empty() {
                "that code".to_owned()
            } else {
                short(&package(&lost.class), 100)
            }
        ),
        proof: proof.to_vec(),
    })
}

fn only_catches(block: &Block) -> bool {
    let author = |class: &str| {
        class
            .split('.')
            .take(3)
            .map(str::to_owned)
            .collect::<Vec<_>>()
    };
    let classes = || block.frames.iter().filter_map(|(frame, _)| class_of(frame));
    let Some(first) = classes().next().map(author) else {
        return false;
    };
    let exception = block.head.split([':', ' ']).next().unwrap_or_default();
    let mut next = block
        .frames
        .iter()
        .take(NEAR)
        .skip_while(|(frame, _)| class_of(frame).is_some_and(|class| author(class) == first));
    author(exception) == first
        || next
            .next()
            .is_some_and(|(frame, _)| AROUND.iter().any(|around| frame.contains(around)))
}

fn in_fabric_api(text: &Text, block: &Block, who: &Who) -> Option<Cause> {
    let (frame, at) = block.frames.first()?;
    class_of(frame).filter(|class| class.starts_with(FABRIC_API))?;
    let named = who.named(None, Some("fabric-api"), None)?;
    Some(Cause {
        id: "mod-crashed".to_owned(),
        what: format!(
            "The game crashed inside {} ({}). Often another mod that does not fit this version of it is the reason.",
            quoted(&named.name),
            short(kind(block.head), 60)
        ),
        sure: Sure::Low,
        fix: format!(
            "Look which mods build on {}, first those that draw the world, and install versions that fit together.",
            quoted(&named.name)
        ),
        mods: vec![named],
        noticed_in: Vec::new(),
        needs: Vec::new(),
        proof: vec![text.proof(block.at), text.proof(*at)],
    })
}

fn is_of_the_entry(package: &str, block: &Block) -> bool {
    let author = |package: &str| package.split('.').take(2).collect::<Vec<_>>().join(".");
    let mut classes = block.frames.iter().filter_map(|(frame, _)| class_of(frame));
    classes
        .rfind(|class| !of_the_game(class))
        .is_some_and(|entry| author(entry) == author(package))
}

fn misfit(named: &Named, needs: &str, lost: &Lost, who: &Who) -> Option<Misfit> {
    let (name, class) = (quoted(&named.name), lost.class.as_str());
    let what = format!("{name} {needs} {}", lost.that());
    let of_minecraft = GAME.iter().any(|game| class.starts_with(game));
    let owners = if of_minecraft {
        Vec::new()
    } else {
        who.owners(class)
    };
    let misfit = |what: String, fix: String| Misfit {
        id: "mods-do-not-fit",
        what,
        fix,
        mods: vec![named.clone()],
        needs: Vec::new(),
        most: Sure::High,
    };
    if of_minecraft {
        return Some(misfit(
            format!("{what}. That is a part of the game."),
            format!("Install a version of {name} for this version of the game, or turn it off."),
        ));
    }
    if lost.whole
        && let Some(found) = who.foreign_by_class(class)
    {
        let (other, made_for, runs) = (quoted(&found.named.name), found.made_for, found.runs);
        return Some(Misfit {
            id: "wrong-loader-mod",
            mods: vec![found.named.clone()],
            ..misfit(
                format!(
                    "{what}. It is in the file of {other}, but that is a mod for {made_for}, and this game runs {runs}."
                ),
                format!("Replace {other} by its version for {runs}. Keep {name}."),
            )
        });
    }
    let is_known = !owners.is_empty() || of_the_game(class);
    let by_name = who.by_class_or_guess(class).filter(|_| !is_known);
    if lost.whole && owners.is_empty() && !of_the_game(class) {
        if let Some(off) = who.turned_off(class) {
            return Some(Misfit {
                id: "missing-mod",
                needs: vec![Need::new(&off.name, None, None)],
                ..misfit(
                    format!(
                        "{what}. It is in the file of {}, and that mod is turned off.",
                        quoted(&off.name)
                    ),
                    format!(
                        "Turn {} on again, or turn off {name} too.",
                        quoted(&off.name)
                    ),
                )
            });
        }
        if who.has_nothing_of(class) {
            return Some(Misfit {
                id: "missing-mod",
                most: Sure::Medium,
                ..misfit(
                    format!("{what}. I found no mod with this class in the files."),
                    format!(
                        "Look up which mod or library that class belongs to and which version of it {name} asks for."
                    ),
                )
            });
        }
    }
    let other = match owners.as_slice() {
        [] => by_name,
        [owner] => Some(owner.clone()),
        _ => None,
    };
    let Some(other) = other else {
        let (why, fix) = if of_the_game(class) {
            (
                "That is a part of the mod loader or of a library.",
                format!(
                    "Install a version of {name} that fits this mod loader and the other mods, or turn it off."
                ),
            )
        } else {
            (
                "What it builds on is missing or has another version.",
                format!(
                    "Look up which mods and which versions of them {name} asks for, or turn it off."
                ),
            )
        };
        return Some(misfit(format!("{what}. {why}"), fix));
    };
    if other == *named {
        return None;
    }
    let by = if other.is_guess {
        "By its name that"
    } else {
        "That"
    };
    let mods = if who.builds_on(&other, named) {
        vec![other.clone(), named.clone()]
    } else {
        vec![named.clone(), other.clone()]
    };
    Some(Misfit {
        mods,
        ..misfit(
            format!("{what}. {by} class belongs to {}.", quoted(&other.name)),
            format!(
                "Install versions of {name} and {} that fit together.",
                quoted(&other.name)
            ),
        )
    })
}

impl Misfit {
    fn cause(self, sure: Sure, proof: Vec<Proof>) -> Cause {
        Cause {
            id: self.id.to_owned(),
            what: self.what,
            sure: sure.min(self.most),
            mods: self.mods,
            noticed_in: Vec::new(),
            needs: self.needs,
            fix: self.fix,
            proof,
        }
    }
}

impl Lost {
    fn that(&self) -> String {
        let class = short(&self.class, 100);
        match &self.member {
            Some(member) if class.is_empty() => format!(
                "{}; the log does not say in which class. It is there, but in another version",
                short(member, 60)
            ),
            _ if self.whole => format!("the class {class}, which is not there"),
            Some(member) => format!(
                "{} in the class {class}; the class is there, but in another version without it",
                short(member, 60)
            ),
            None => format!("the class {class} in another form than it has here"),
        }
    }
}

fn file_of_a_mod(
    text: &Text,
    blocks: &[Block],
    reader: Option<&(Owner, usize, bool)>,
    who: &Who,
) -> Option<Cause> {
    let parts = PARTS.as_ref()?;
    let main = blocks.iter().filter(|block| !block.suppressed);
    let (block, id, path) = main.into_iter().find_map(|block| {
        let file = parts.file.captures(block.head)?;
        Some((block, file.get(1)?.as_str(), file.get(2)?.as_str()))
    })?;
    let named = who.installed(id)?;
    let reader = reader.map(|(owner, ..)| owner.named());
    if reader.as_ref() == Some(&named) {
        return None;
    }
    let name = quoted(&named.name);
    let by = reader
        .as_ref()
        .map_or("the game".to_owned(), |reader| quoted(&reader.name));
    let what = format!(
        "The game crashed while {by} was reading {id}:{}, by its name a file of {name}. The file or what reads it is at fault.",
        short(path, 100)
    );
    Some(Cause {
        id: "mod-crashed".to_owned(),
        what,
        sure: Sure::Low,
        fix: format!("Look at that file first: {name}, a resource pack or a data pack brings it."),
        mods: Vec::new(),
        noticed_in: [named].into_iter().chain(reader).collect(),
        needs: Vec::new(),
        proof: vec![text.proof(block.at)],
    })
}

fn failed_with(named: Named, library: &str, error: &str, proof: Vec<Proof>) -> Cause {
    Cause {
        id: "mod-crashed".to_owned(),
        what: format!(
            "{} failed while it used {library} ({}).",
            quoted(&named.name),
            short(kind(error), 60)
        ),
        sure: Sure::Low,
        fix: format!("Update {} or turn it off.", quoted(&named.name)),
        mods: vec![named],
        noticed_in: Vec::new(),
        needs: Vec::new(),
        proof,
    }
}

fn shared(text: &Text, block: &Block, who: &Who) -> Option<Cause> {
    let (class, at, mods) = block.frames.iter().take(NEAR).find_map(|(frame, at)| {
        let class = class_of(frame).filter(|class| !of_the_game(class))?;
        let owners = who.owners(class);
        (!owners.is_empty()).then_some((class, *at, owners))
    })?;
    let names = names_of(&mods);
    Some(Cause {
        id: "mod-crashed".to_owned(),
        what: format!(
            "The game crashed in {} ({}), a library that is inside {names}.",
            package(class),
            short(kind(block.head), 60)
        ),
        sure: Sure::Low,
        mods: Vec::new(),
        noticed_in: mods.into_iter().take(MOST_CHANGERS).collect(),
        needs: Vec::new(),
        fix: "The log does not show which mod used that library. Look at the lines before the crash with read_log."
            .to_owned(),
        proof: vec![text.proof(block.at), text.proof(at)],
    })
}

fn ran(named: Named, missing: bool, sure: Sure, error: &str, proof: Vec<Proof>) -> Cause {
    let name = quoted(&named.name);
    let (id, what, fix) = if missing {
        (
            "mods-do-not-fit",
            format!(
                "{name} uses code that is not there; it was made for another version of the game or of a mod."
            ),
            format!("Install another version of {name} or turn it off."),
        )
    } else {
        (
            "mod-crashed",
            format!(
                "The game crashed while code of {name} was running ({}).",
                short(kind(error), 60)
            ),
            format!("Update {name} or turn it off."),
        )
    };
    Cause {
        id: id.to_owned(),
        what,
        sure,
        mods: vec![named],
        noticed_in: Vec::new(),
        needs: Vec::new(),
        fix,
        proof,
    }
}

fn changed(text: &Text, block: &Block, who: &Who) -> Option<Cause> {
    let parts = PARTS.as_ref()?;
    let game = || block.frames.iter().take(NEAR_GAME);
    let noted = game().find_map(|(frame, at)| {
        let mut notes: Vec<(&str, Option<&str>)> = parts
            .note
            .captures_iter(frame)
            .filter_map(|note| Some((note.get(1)?.as_str(), note.get(2).map(|id| id.as_str()))))
            .collect();
        let coremods = parts.coremod.captures_iter(frame);
        notes.extend(coremods.filter_map(|mark| Some(("", Some(mark.get(1)?.as_str())))));
        notes.sort_unstable();
        notes.dedup();
        let ids: Vec<Named> = notes
            .into_iter()
            .filter_map(|(config, id)| changer(config, id, who))
            .collect();
        (!ids.is_empty()).then_some((ids, *at))
    });
    let listed = || {
        let start = text.body.find("Mixins in Stacktrace:")?;
        let list = text.body[start..].lines().skip(1).take(LONGEST);
        let list: Vec<&str> = list.map(short_line).collect();
        game().find_map(|(frame, at)| {
            let class = class_of(frame)?.rsplit_once('.')?.0;
            let class = class.split('$').next()?;
            let head = list.iter().position(|line| {
                line.trim()
                    .strip_suffix(':')
                    .is_some_and(|line| line.replace('/', ".") == class)
            })?;
            let depth = |line: &str| line.len() - line.trim_start().len();
            let ids: Vec<Named> = list[head + 1..]
                .iter()
                .take_while(|line| !line.trim().is_empty() && depth(line) > depth(list[head]))
                .filter_map(|line| {
                    let config = config(parts, line)?;
                    let id = parts.changer.captures(line).and_then(|id| id.get(1));
                    changer(&config, id.map(|id| id.as_str()), who)
                })
                .collect();
            (!ids.is_empty()).then_some((ids, *at))
        })
    };
    let (found, at) = noted.or_else(listed)?;
    let mut mods: Vec<Named> = Vec::new();
    for named in found {
        if !mods.contains(&named) {
            mods.push(named);
        }
    }
    if mods.len() > MOST_CHANGERS {
        return None;
    }
    let names = names_of(&mods);
    let (id, change, fix) = if mods.len() == 1 {
        (
            "mod-crashed",
            "changes it and may be",
            format!("Update {names} or turn it off."),
        )
    } else {
        (
            "mods-conflict",
            "all change it, and may be",
            format!("Turn off {names} one after the other, to see whose change it is."),
        )
    };
    Some(Cause {
        id: id.to_owned(),
        what: format!(
            "A part of the game itself failed ({}). {names} {change} the reason.",
            short(kind(block.head), 60)
        ),
        sure: Sure::Low,
        mods,
        noticed_in: Vec::new(),
        needs: Vec::new(),
        fix,
        proof: vec![text.proof(block.at), text.proof(at)],
    })
}

fn changer(config: &str, id: Option<&str>, who: &Who) -> Option<Named> {
    let own =
        |id: &str| part_of_fabric_api(id) || ["neoforge", "forge", "fabric-api"].contains(&id);
    match id {
        Some(id) if own(id) => None,
        Some(id) => who.named(None, Some(id), None),
        None if config.starts_with("fabric-") || config.starts_with("neoforge") => None,
        None => who.by_config(config),
    }
}

fn mixin(text: &Text, blocks: &[Block], who: &Who) -> Option<Cause> {
    let parts = PARTS.as_ref()?;
    let (block, message) = blocks
        .iter()
        .rev()
        .filter(|block| block.head.starts_with(MIXIN) && !block.suppressed)
        .map(|block| (block, message(text, block)))
        .find(|(_, message)| {
            [&parts.changer, &parts.config]
                .iter()
                .any(|find| find.is_match(message))
        })?;
    let part = |find: &Regex| Some(find.captures(&message)?.get(1)?.as_str().to_owned());
    let by_id = part(&parts.changer).and_then(|id| who.named(None, Some(&id), None));
    let sure = if by_id.is_some() {
        Sure::High
    } else {
        Sure::Medium
    };
    let named =
        by_id.or_else(|| config(parts, &message).and_then(|config| who.by_config(&config)))?;
    let lost = blocks
        .iter()
        .rev()
        .find(|block| is_missing(block.head))
        .and_then(|block| lost(block.head));
    let lacks = lost.map_or_else(String::new, |lost| {
        format!(" It looks for {}.", lost.that())
    });
    let name = quoted(&named.name);
    Some(Cause {
        id: "mixin-failed".to_owned(),
        what: format!(
            "{name} could not change the game the way it wants to; it does not fit this version of the game or another mod.{lacks}"
        ),
        sure,
        fix: format!("Install another version of {name} or turn it off."),
        mods: vec![named],
        noticed_in: Vec::new(),
        needs: Vec::new(),
        proof: vec![text.proof(block.at)],
    })
}

fn message(text: &Text, block: &Block) -> String {
    text.body[block.at..]
        .lines()
        .take_while(|line| !line.trim_start().starts_with("at "))
        .take(LONGEST_MESSAGE)
        .map(|line| short_line(line.trim()))
        .collect::<Vec<_>>()
        .join(" ")
}

fn earlier(texts: &[Text], last: &Text, block: &Block, victim: &Named, who: &Who) -> Option<Cause> {
    let never_built = never_built(block.head);
    let mut first: Option<(Vec<Named>, Proof, Sure)> = None;
    for log in texts.iter().filter(|text| text.kind != Kind::Java) {
        let end = if std::ptr::eq(log, last) {
            block.at
        } else {
            log.body.rfind(block.head).unwrap_or(log.body.len())
        };
        let traces: Vec<usize> = traces(&log.body[..end]).collect();
        for at in &traces[traces.len().saturating_sub(MOST_TRACES)..] {
            let at = *at;
            let blocks = blocks(log, at);
            let Some(root) = blocks.iter().rev().find(|block| !block.frames.is_empty()) else {
                continue;
            };
            let frames = || blocks.iter().rev().flat_map(|block| &block.frames);
            let reason = never_built
                .as_ref()
                .is_some_and(|class| frames().any(|(frame, _)| frame.contains(class)));
            if (first.is_some() && !reason) || follows(root) {
                continue;
            }
            let owner = owner_of(frames().map(|(frame, at)| (*frame, *at)), who);
            if let Some((Owner::Mod(named), ..)) = owner {
                let sure = if reason { Sure::Medium } else { Sure::Low };
                first = Some((vec![named], log.proof(root.at), sure));
                if reason || never_built.is_none() {
                    break;
                }
            }
        }
        if let Some((_, _, sure)) = first
            && (sure == Sure::Medium || never_built.is_none())
        {
            break;
        }
    }
    let linked = first
        .as_ref()
        .is_some_and(|(_, _, sure)| *sure == Sure::Medium);
    let marked = marked(last, who).filter(|_| !linked);
    let is_marked = marked.is_some();
    let (mods, proof, sure) = marked.or(first)?;
    let names = names_of(&mods);
    let is_victim = mods.contains(victim);
    let then = if is_victim {
        String::new()
    } else {
        format!(" {} broke only after that.", quoted(&victim.name))
    };
    let maybe = if sure == Sure::Low {
        " Whether that is the reason, the log does not say."
    } else {
        ""
    };
    if !linked && !is_marked {
        let fix = "Look at that earlier error with read_log. Change a mod only when it shows why.";
        return Some(Cause {
            id: "broke-here".to_owned(),
            what: format!(
                "It broke in {}. {names} had an error earlier in the same run.{maybe}",
                quoted(&victim.name)
            ),
            sure,
            mods: Vec::new(),
            noticed_in: [victim.clone()].into_iter().chain(mods).collect(),
            needs: Vec::new(),
            fix: fix.to_owned(),
            proof: vec![last.proof(block.at), proof],
        });
    }
    Some(Cause {
        id: "mod-crashed".to_owned(),
        what: format!("{names} failed earlier in the same run.{then}{maybe}"),
        sure,
        noticed_in: (!is_victim).then(|| victim.clone()).into_iter().collect(),
        mods,
        needs: Vec::new(),
        fix: format!("Update {names} or turn it off."),
        proof: vec![proof, last.proof(block.at)],
    })
}

fn traces(log: &str) -> impl Iterator<Item = usize> {
    let mut at = 0;
    let mut head: Option<usize> = None;
    let mut harmless = false;
    log.split_inclusive('\n').filter_map(move |line| {
        let here = at;
        at += line.len();
        let bare = line.trim_start();
        if bare.starts_with("at ") {
            return head.take();
        }
        if bare.starts_with('[') && bare.contains("]: ") {
            harmless = line.contains("/WARN]");
            head = (!harmless && !line.contains("/INFO]")).then_some(here);
        } else if !harmless && head.is_none() && !bare.starts_with("Caused by: ") && is_error(bare)
        {
            head = Some(here);
        }
        None
    })
}

fn is_error(line: &str) -> bool {
    line.split([':', ' '])
        .next()
        .is_some_and(|class| class.ends_with("Exception") || class.ends_with("Error"))
}

fn marked(text: &Text, who: &Who) -> Option<(Vec<Named>, Proof, Sure)> {
    let parts = PARTS.as_ref()?;
    let rows: Vec<_> = parts.marked.captures_iter(&text.body).collect();
    let mods: Vec<Named> = rows
        .iter()
        .filter_map(|row| {
            let part = |at: usize| Some(row[at].trim());
            who.named(part(2), part(3), part(1))
        })
        .collect();
    (1..=MOST_MARKED).contains(&mods.len()).then(|| {
        let row = rows[0].get(1).map_or(0, |file| file.start());
        (mods, text.proof(row), Sure::Low)
    })
}

fn broke_here(named: Named, block: &Block, proof: Vec<Proof>) -> Cause {
    let name = quoted(&named.name);
    let empty = own_empty_field(block).map_or_else(String::new, |(field, method)| {
        format!(": {field} was empty in {method}")
    });
    Cause {
        id: "broke-here".to_owned(),
        what: format!(
            "It broke in {name}{empty}. That is where, not why: something {name} needs was not there yet, and the log does not say why."
        ),
        sure: Sure::Low,
        mods: Vec::new(),
        fix: "Look for an error or a warning before this one with read_log. If there is none, the log does not show the reason."
            .to_owned(),
        noticed_in: vec![named],
        needs: Vec::new(),
        proof,
    }
}

fn lost_its_own(victim: &Named, block: &Block, who: &Who, proof: &[Proof]) -> Option<Cause> {
    let thing = PARTS.as_ref()?.thing.captures(block.head)?;
    let owner = who.named(None, Some(&thing[1]), None)?;
    let name = quoted(&victim.name);
    (owner == *victim && !victim.is_guess).then(|| Cause {
        id: "mod-crashed".to_owned(),
        what: format!(
            "{name} did not find {}, a part of itself. Either it never made it, or an error before this one stopped it.",
            short(&thing[0], 100)
        ),
        sure: Sure::Low,
        mods: vec![victim.clone()],
        noticed_in: Vec::new(),
        needs: Vec::new(),
        fix: format!(
            "Look for an error before this one with read_log. If there is none, update {name} or turn it off."
        ),
        proof: proof.to_vec(),
    })
}

fn follows(block: &Block) -> bool {
    let head = block.head;
    FOLLOWS.iter().any(|sign| head.contains(sign))
        || (kind(head) == "ExceptionInInitializerError" && !head.contains(": Exception "))
        || own_empty_field(block).is_some()
}

fn own_empty_field<'a>(block: &Block<'a>) -> Option<(&'a str, &'a str)> {
    let (_, field) = block.head.split_once("because ")?;
    let field = field.trim_start_matches('"').split('"').next()?;
    let is_own = field.starts_with("this.") || (field.contains('.') && of_a_class(field));
    let mut code = block.frames.iter().filter_map(|(frame, _)| class_of(frame));
    let code = code.find(|class| !class.starts_with("java."))?;
    let is_empty = kind(block.head) == "NullPointerException" && is_own && !of_the_game(code);
    let class = code.rsplit_once('.').map_or(code, |(class, _)| class);
    let start = class.rfind('.').map_or(0, |at| at + 1);
    is_empty.then_some((field, &code[start..]))
}

fn got_nothing(block: &Block) -> bool {
    let first = block.frames.first().and_then(|(frame, _)| class_of(frame));
    block.head.contains("because the return value of \"")
        && first.is_some_and(|class| class.contains(".<clinit>"))
}

fn of_a_class(field: &str) -> bool {
    field
        .rsplit_once('.')
        .and_then(|(class, _)| class.rsplit_once('.'))
        .is_some_and(|(_, class)| class.starts_with(char::is_uppercase))
}

fn class_of(frame: &str) -> Option<&str> {
    frame.split('(').next()?.rsplit('/').next()
}

pub fn lacking(texts: &[Text], who: &Who, cause: &mut Cause) {
    let crashed = cause.id == "mod-crashed" && cause.sure == Sure::High;
    let by_mixin = ["mixin-failed", "mods-do-not-fit"].contains(&cause.id.as_str());
    if cause.mods.is_empty() || !(crashed || by_mixin) {
        return;
    }
    let Some(proof) = cause.proof.first() else {
        return;
    };
    let Some(text) = texts.iter().find(|text| text.name == proof.file) else {
        return;
    };
    let before = text.body.split_inclusive('\n').take(proof.line - 1);
    let at = before.map(str::len).sum();
    let report = (text.kind == Kind::Crash).then_some(0);
    let found = [Some(at), report].into_iter().flatten().find_map(|at| {
        let blocks = blocks(text, at);
        let mut main: Vec<&Block> = blocks.iter().filter(|block| !block.suppressed).collect();
        if main.len() < 2 {
            main = blocks.iter().collect();
        }
        let root = main
            .into_iter()
            .rev()
            .find(|block| is_missing(block.head))?;
        Some((lost(root.head)?, root.clone(), text.proof(root.at)))
    });
    let Some((lost, root, proof)) = found else {
        return;
    };
    let said = cause.proof.first().map_or("", |proof| proof.text.as_str());
    if lost.whole && is_own(&lost.class, said) {
        return;
    }
    let named = cause.mods[0].clone();
    if !crashed {
        let misfit = misfit(&named, "needs", &lost, who);
        if let Some(misfit) = misfit.filter(|misfit| !misfit.needs.is_empty()) {
            *cause = misfit.cause(cause.sure, cause.proof.clone());
            doubt(cause);
        }
        return;
    }
    let rest = &cause.mods[1..];
    let failed = if rest.is_empty() {
        String::new()
    } else {
        let names = names_of(rest.iter());
        format!(" {names} could not load either.")
    };
    let proof: Vec<Proof> = cause.proof.iter().take(1).cloned().chain([proof]).collect();
    if let Some(mut other) = asked_by_another(&named, &failed, &lost, &root, who, &proof) {
        other.what = format!("{} could not load. {}", quoted(&named.name), other.what);
        other.noticed_in.extend(rest.iter().cloned());
        *cause = other;
    } else if let Some(misfit) = misfit(&named, "could not load: it needs", &lost, who) {
        let noticed_in = [&cause.noticed_in, rest].concat();
        *cause = misfit.cause(cause.sure, proof);
        cause.what.push_str(&failed);
        cause.noticed_in = noticed_in;
    }
    doubt(cause);
}

fn is_own(class: &str, said: &str) -> bool {
    let package = |class: &str| -> Vec<String> {
        let parts = class.split(['.', '/']);
        let parts = parts.take_while(|part| !part.starts_with(char::is_uppercase));
        parts.take(OWN_PARTS).map(str::to_owned).collect()
    };
    let lost = package(class);
    said.split(|letter: char| !(letter.is_alphanumeric() || "._$/".contains(letter)))
        .filter(|word| word.contains('.'))
        .map(package)
        .filter(|entry| entry.len() > 1)
        .any(|entry| {
            lost.starts_with(&entry) || (lost.len() >= LEAST_PARTS && entry.starts_with(&lost))
        })
}

pub fn native(texts: &[Text], who: &Who, cause: &mut Cause) {
    let Some(text) = texts.iter().rev().find(|text| text.body.contains(PROBLEM)) else {
        return;
    };
    let start = text.body.find(PROBLEM).unwrap_or_default();
    let lines = || text.body[start..].lines().take(LONGEST);
    let library = lines()
        .filter_map(|line| line.trim_start_matches("# ").strip_prefix("C "))
        .filter_map(|line| line.trim_start().strip_prefix('['))
        .filter_map(|line| line.split(['+', ']']).next())
        .find(|library| {
            let library = library.to_lowercase();
            !SYSTEM.iter().any(|system| library.starts_with(system))
        });
    let calls = lines()
        .filter(|line| line.starts_with("j ") || line.starts_with("J "))
        .filter_map(|line| line.split_whitespace().find(|word| word.contains('(')));
    let caller = match owner_of(calls.map(|call| (call, 0)), who) {
        Some((Owner::Mod(named), ..)) => Some(named),
        _ => None,
    };
    match (cause.id.as_str(), library, caller) {
        ("graphics-driver", _, Some(caller)) => {
            cause.what = format!(
                "{} {} was drawing at that moment.",
                cause.what,
                quoted(&caller.name)
            );
        }
        ("native-crash", library, Some(caller)) => {
            let library = library.unwrap_or("a part of the system");
            cause.what = format!(
                "A native library crashed ({library}) when {} called it.",
                quoted(&caller.name)
            );
            cause.fix = format!("Update {} or turn it off.", quoted(&caller.name));
            cause.mods = vec![caller];
        }
        ("native-crash", Some(library), None) => {
            cause.what = format!("A native library crashed: {library}.");
        }
        ("native-crash", None, None) => cause.sure = Sure::Low,
        _ => {}
    }
    doubt(cause);
}

enum Owner {
    Mod(Named),
    Nobody(String),
}

impl Owner {
    fn named(&self) -> Named {
        match self {
            Self::Mod(named) => named.clone(),
            Self::Nobody(package) => Named::new(package, None),
        }
    }
}

fn owner_of<'a>(
    frames: impl Iterator<Item = (&'a str, usize)>,
    who: &Who,
) -> Option<(Owner, usize, bool)> {
    let mut mixin = false;
    frames
        .filter(|(frame, _)| !LOADING.iter().any(|loading| frame.contains(loading)))
        .enumerate()
        .find_map(|(depth, (frame, at))| {
            let near = depth < NEAR && !mixin;
            let around = depth > 1 && AROUND.iter().any(|around| frame.contains(around));
            let found = owner(frame, who).filter(|_| !around);
            mixin |= PARTS
                .as_ref()
                .is_some_and(|parts| found.is_none() && parts.mixin.is_match(frame));
            found.map(|owner| (owner, at, near))
        })
}

fn owner(frame: &str, who: &Who) -> Option<Owner> {
    let parts = PARTS.as_ref()?;
    let group = |find: &Regex| {
        let found = find.captures(frame)?;
        found
            .iter()
            .skip(1)
            .flatten()
            .next()
            .map(|part| part.as_str())
    };
    let by_id = |id| who.named(None, Some(id), None);
    if parts.mixin.is_match(frame) {
        let id = group(&parts.handler).filter(|id| !part_of_fabric_api(id))?;
        return by_id(id).map(Owner::Mod);
    }
    if let Some(named) = group(&parts.module)
        .filter(|id| !of_the_game(&format!("{id}.")))
        .and_then(by_id)
    {
        return Some(Owner::Mod(named));
    }
    let class = class_of(frame)?;
    if of_the_game(class) || class.split('.').count() < 3 {
        return None;
    }
    let jar = group(&parts.jar);
    let known = jar.and_then(|jar| who.with_file(jar));
    if let Some(named) = known.or_else(|| who.wrote(class)) {
        return Some(Owner::Mod(named));
    }
    if !who.owners(class).is_empty() {
        return None;
    }
    let named = who
        .by_name_of_class(class)
        .or_else(|| jar.and_then(|jar| who.named(None, None, Some(jar))));
    Some(named.map_or_else(|| Owner::Nobody(package(class)), Owner::Mod))
}

fn of_the_game(class: &str) -> bool {
    let class = class.replace('/', ".");
    NOT_MODS.iter().any(|prefix| class.starts_with(prefix))
}

fn package(class: &str) -> String {
    let class = class.replace('/', ".");
    let parts: Vec<&str> = class
        .split('.')
        .take_while(|part| !part.starts_with(char::is_uppercase))
        .take(3)
        .collect();
    if parts.is_empty() {
        class
    } else {
        parts.join(".")
    }
}

fn called(method: &str) -> String {
    match method {
        "<init>" => "a constructor".to_owned(),
        name => format!("the method {name}"),
    }
}

fn lost(error: &str) -> Option<Lost> {
    let (_, said) = error.split_once(": ")?;
    let said = said.trim_matches('\'');
    let word = |text: &str| {
        text.split([' ', '('])
            .map(|word| word.trim_matches(['\'', ':', ',']))
            .find(|word| word.contains('.') || word.contains('/'))
            .map(|word| word.replace('/', "."))
    };
    let method = |text: &str| {
        let (method, _) = text.split_once('(')?;
        let (class, name) = method.rsplit(' ').next()?.rsplit_once('.')?;
        Some((class.replace('/', "."), called(name)))
    };
    let name = |text: &str| Some(called(text.split_once('(')?.0.rsplit([' ', '.']).next()?));
    let (class, member) = match kind(error) {
        "NoClassDefFoundError" | "ClassNotFoundException" => {
            return Some(Lost {
                class: word(said)?,
                member: None,
                whole: true,
            });
        }
        "NoSuchMethodError" => match said.split_once(": method '") {
            Some((class, method)) => (class.replace('/', "."), name(method)?),
            None => method(said)?,
        },
        "NoSuchFieldError" => {
            let Some(said) = said.strip_prefix("Class ") else {
                let field = said.split_whitespace().next()?;
                return Some(Lost {
                    class: String::new(),
                    member: Some(format!("the field {field}")),
                    whole: false,
                });
            };
            let (class, field) = said.split_once(" does not have member field ")?;
            let field = field.trim_matches('\'').rsplit(' ').next()?;
            (class.replace('/', "."), format!("the field {field}"))
        }
        "AbstractMethodError" => match said.split_once("resolved method '") {
            Some((receiver, resolved)) => {
                let class = word(receiver.split("$$Lambda").next()?)?;
                (class, name(resolved)?)
            }
            None => method(said)?,
        },
        _ => {
            return Some(Lost {
                class: word(said)?,
                member: None,
                whole: false,
            });
        }
    };
    Some(Lost {
        class,
        member: Some(member),
        whole: false,
    })
}

fn short_line(line: &str) -> &str {
    let mut end = LONGEST_LINE.min(line.len());
    while !line.is_char_boundary(end) {
        end -= 1;
    }
    &line[..end]
}

fn blocks<'a>(text: &'a Text, start: usize) -> Vec<Block<'a>> {
    let mut blocks: Vec<Block> = Vec::new();
    let mut at = text.line_start(start);
    let mut suppressed = None;
    for line in text.body[at..].lines().take(LONGEST) {
        let here = at;
        at += line.len() + 1;
        let bare = line.trim_start();
        if line.contains(REPORT) && here > start {
            break;
        }
        let next_entry = bare.starts_with('[')
            && bare.contains("]: ")
            && blocks.iter().any(|block| !block.frames.is_empty());
        if next_entry || bare.starts_with("A detailed walkthrough") || bare.starts_with("-- ") {
            break;
        }
        let bare = short_line(bare);
        let indent = line.len() - line.trim_start().len();
        if let Some(frame) = bare.strip_prefix("at ") {
            if let Some(block) = blocks.last_mut() {
                block.frames.push((frame, here));
            }
        } else if bare.contains("Exception")
            || bare.contains("Error")
            || bare.starts_with("Caused by: ")
        {
            if bare.starts_with("Suppressed: ") {
                suppressed = Some(indent.max(1));
            } else if suppressed.is_some_and(|by| indent < by) {
                suppressed = None;
            }
            blocks.push(Block {
                head: head_of(bare),
                suppressed: suppressed.is_some(),
                at: here,
                frames: Vec::new(),
            });
        }
    }
    blocks
}

fn head_of(line: &str) -> &str {
    let line = line
        .trim_start_matches('`')
        .trim_start_matches("Suppressed: ")
        .trim_start_matches("Exception message: ");
    match line
        .strip_prefix("Caused by")
        .and_then(|rest| rest.split_once(": "))
    {
        Some((number, error)) if number.trim().parse::<u8>().is_ok() || number.is_empty() => error,
        _ => line,
    }
}

fn kind(error: &str) -> &str {
    let class = error.split([':', ' ']).next().unwrap_or(error);
    class.rsplit('.').next().unwrap_or(class)
}

fn is_missing(error: &str) -> bool {
    MISSING.contains(&kind(error)) && !error.contains("Could not initialize class")
}
