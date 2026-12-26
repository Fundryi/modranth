use std::sync::LazyLock;

use regex::Regex;

use super::mods::Who;
use super::patterns::short;
use super::run::Text;
use super::{Cause, Kind, Named, Sure};

const STARTS: [&str; 7] = [
    "---- Minecraft Crash Report ----",
    "Exception in thread \"",
    "Uncaught exception in thread",
    "Unreported exception thrown",
    "Encountered an unexpected exception",
    "Failed to start the minecraft server",
    "/FATAL]",
];
const NOT_MODS: [&str; 34] = [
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
const LONGEST: usize = 400;

struct Block<'a> {
    head: &'a str,
    at: usize,
    frames: Vec<(&'a str, usize)>,
}

struct Parts {
    module: Regex,
    handler: Regex,
    mixin: Regex,
    jar: Regex,
}

static PARTS: LazyLock<Option<Parts>> = LazyLock::new(|| {
    Some(Parts {
        module: Regex::new(r"^(?:TRANSFORMER|LAYER [A-Z]+|GAME)/([a-z0-9_.]+)@").ok()?,
        handler: Regex::new(r"\.[A-Za-z]+\$[a-z]{3}[0-9]{3}\$([a-z][a-z0-9_-]+)\$").ok()?,
        mixin: Regex::new(r"\.[A-Za-z]+\$[a-z]{3}[0-9]{3}\$").ok()?,
        jar: Regex::new(r"~?\[([^\]\n]+?\.jar)[%:!]").ok()?,
    })
});

pub fn explain(texts: &[Text], who: &Who) -> Option<Cause> {
    let text = texts
        .iter()
        .find(|text| text.kind == Kind::Crash)
        .or_else(|| texts.iter().find(|text| text.kind != Kind::Java))?;
    let blocks = if text.kind == Kind::Crash {
        blocks(text, 0)
    } else {
        let mut starts: Vec<usize> = STARTS
            .iter()
            .filter_map(|start| text.body.rfind(start))
            .collect();
        starts.sort_unstable();
        starts
            .into_iter()
            .rev()
            .map(|start| blocks(text, start))
            .find(|blocks| blocks.iter().any(|block| !block.frames.is_empty()))?
    };

    let traced = || blocks.iter().rev().filter(|block| !block.frames.is_empty());
    let block = traced()
        .find(|block| is_missing(block.head))
        .or_else(|| traced().next())?;
    let (error, error_at) = (block.head, block.at);
    let kind = kind(error);
    let missing = is_missing(error);
    let lost = error
        .split_once(": ")
        .map_or("", |(_, lost)| lost)
        .trim_matches('\'');
    let lost = lost
        .split([' ', '('])
        .find(|word| word.contains('.') || word.contains('/'));
    let mut frames = blocks.iter().rev().flat_map(|block| &block.frames);
    let mut sure = Sure::Medium;
    let owner = frames.find_map(|(frame, at)| {
        let owner = owner(frame, who);
        if owner.is_none()
            && PARTS
                .as_ref()
                .is_some_and(|parts| parts.mixin.is_match(frame))
        {
            sure = Sure::Low;
        }
        owner.map(|owner| (owner, *at))
    });
    let Some((named, frame_at)) = owner else {
        let lost = lost.filter(|_| missing)?;
        return Some(Cause {
            id: "mods-do-not-fit".to_owned(),
            what: format!("A mod uses {}, which is not there: a mod it builds on is missing or has another version.", short(lost, 100)),
            sure: Sure::Low,
            mods: Vec::new(),
            needs: Vec::new(),
            fix: "Search for the mod that contains this code and install it, or turn off the mod that was added last.".to_owned(),
            proof: vec![text.proof(error_at)],
        });
    };
    let mut mods = vec![named];
    if missing {
        let other = lost.and_then(|class| who.by_class(class));
        mods.extend(other.filter(|other| *other != mods[0]));
    }
    let name = &mods[0].name;
    let (id, what, fix) = match (missing, mods.get(1)) {
        (true, Some(other)) => (
            "mods-do-not-fit",
            format!(
                "{name} uses a part of {} that this version of it does not have.",
                other.name
            ),
            format!(
                "Install versions of {name} and {} that fit together.",
                other.name
            ),
        ),
        (true, None) => (
            "mods-do-not-fit",
            format!(
                "{name} uses code that is not there; it was made for another version of the game or of a mod."
            ),
            format!("Install another version of {name} or turn it off."),
        ),
        _ => (
            "mod-crashed",
            format!(
                "The game crashed while code of {name} was running ({}).",
                short(kind, 60)
            ),
            format!("Update {name} or turn it off."),
        ),
    };
    Some(Cause {
        id: id.to_owned(),
        what,
        sure,
        mods,
        needs: Vec::new(),
        fix,
        proof: vec![text.proof(error_at), text.proof(frame_at)],
    })
}

fn owner(frame: &str, who: &Who) -> Option<Named> {
    let parts = PARTS.as_ref()?;
    let group = |find: &Regex| {
        find.captures(frame)
            .and_then(|found| found.get(1))
            .map(|part| part.as_str())
    };
    if let Some(named) = group(&parts.module)
        .or_else(|| group(&parts.handler))
        .and_then(|id| who.named(None, Some(id), None))
    {
        return Some(named);
    }
    let class = frame.split('(').next()?.rsplit('/').next()?;
    if NOT_MODS.iter().any(|prefix| class.starts_with(prefix)) || !class.contains('.') {
        return None;
    }
    group(&parts.jar)
        .and_then(|file| who.with_file(file))
        .or_else(|| who.by_class(class))
}

fn blocks<'a>(text: &'a Text, start: usize) -> Vec<Block<'a>> {
    let mut blocks: Vec<Block> = Vec::new();
    let mut at = text.line_start(start);
    for line in text.body[at..].lines().take(LONGEST) {
        let here = at;
        at += line.len() + 1;
        let bare = line.trim_start();
        let next_entry = bare.starts_with('[')
            && bare.contains("]: ")
            && blocks.iter().any(|block| !block.frames.is_empty());
        if next_entry || bare.starts_with("A detailed walkthrough") || bare.starts_with("-- ") {
            break;
        }
        if let Some(frame) = bare.strip_prefix("at ") {
            if let Some(block) = blocks.last_mut() {
                block.frames.push((frame, here));
            }
        } else if bare.contains("Exception")
            || bare.contains("Error")
            || bare.starts_with("Caused by: ")
        {
            blocks.push(Block {
                head: bare.trim_start_matches("Caused by: "),
                at: here,
                frames: Vec::new(),
            });
        }
    }
    blocks
}

fn kind(error: &str) -> &str {
    let class = error.split([':', ' ']).next().unwrap_or(error);
    class.rsplit('.').next().unwrap_or(class)
}

fn is_missing(error: &str) -> bool {
    MISSING.contains(&kind(error)) && !error.contains("Could not initialize class")
}
