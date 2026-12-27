use std::sync::LazyLock;

use regex::Regex;

use super::mods::{Who, is_code_of, part_of_fabric_api};
use super::patterns::{joined, short};
use super::run::Text;
use super::{Cause, Kind, Named, Proof, Sure};

const STARTS: [&str; 11] = [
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
const LONGEST: usize = 400;
const NEAR_GAME: usize = 5;
const MOST_CHANGERS: usize = 3;
const LONGEST_MESSAGE: usize = 6;
const MOST_TRACES: usize = 50;
const MOST_MARKED: usize = 3;

struct Block<'a> {
    head: &'a str,
    at: usize,
    frames: Vec<(&'a str, usize)>,
    suppressed: bool,
}

struct Parts {
    module: Regex,
    handler: Regex,
    mixin: Regex,
    jar: Regex,
    marked: Regex,
    changer: Regex,
    config: Regex,
    note: Regex,
    file: Regex,
}

static PARTS: LazyLock<Option<Parts>> = LazyLock::new(|| {
    Some(Parts {
        module: Regex::new(r"^(?:TRANSFORMER|LAYER [A-Z]+|GAME)/([a-z0-9_.]+)@").ok()?,
        handler: Regex::new(r"\.[A-Za-z]+\$(?:[a-z]{3}[0-9]{3}\$([a-z][a-z0-9_-]+)|([a-z][a-z0-9_-]+)\$[a-z]{3}[0-9]{3})\$").ok()?,
        mixin: Regex::new(r"\.[A-Za-z]+\$(?:[a-z0-9_-]+\$)?[a-z]{3}[0-9]{3}\$").ok()?,
        jar: Regex::new(r"~?\[([^\]\n:]+?(?:\.jar|\.i[0-9]))[%:!]").ok()?,
        marked: Regex::new(r"(?m)^[ \t]+([^|\n]+?\.jar) *\|([^|\n]+)\|([a-z0-9_]+) *\|[^|\n]*\|ERROR *\|").ok()?,
        note: Regex::new(r"pl:mixin:A(?:PP)?:([^:,}]+\.json5?):[^ ,}]+(?: from mod ([A-Za-z0-9_-]+))?").ok()?,
        file: Regex::new(r"\b([a-z][a-z0-9_-]+):([a-z0-9_./-]+/[a-z0-9_.-]+\.(?:json|png|ogg|nbt|fsh|vsh|mcmeta))\b").ok()?,
        changer: Regex::new(r"\bfrom mod ([A-Za-z0-9_-]+)").ok()?,
        config: Regex::new(r"([A-Za-z0-9_.-]*mixins?[A-Za-z0-9_.-]*\.json5?)\b").ok()?,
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
        let traced = |blocks: &Vec<Block>| blocks.iter().any(|block| !block.frames.is_empty());
        let known = starts
            .into_iter()
            .rev()
            .map(|start| blocks(text, start))
            .find(traced);
        let Some(known) = known else {
            return mixin(text, &blocks(text, traces(&text.body).last()?), who);
        };
        known
    };
    mixin(text, &blocks, who).or_else(|| blame(texts, text, &blocks, who))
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
        .filter(|_| kind(error) == "AbstractMethodError")
        .map(|class| {
            who.by_class(class)
                .map_or(Owner::Nobody(package(class)), Owner::Mod)
        });
    let frames = traced.iter().flat_map(|block| &block.frames);
    let blamed = match guilty {
        Some(owner) => Some((owner, error_at, true)),
        None => owner_of(frames.clone().map(|(frame, at)| (*frame, *at)), who),
    };
    if follows(block)
        && let Some((owner, at, _)) = &blamed
    {
        let victim = owner.named();
        return Some(
            earlier(texts, text, block, &victim, who)
                .unwrap_or_else(|| broke_here(victim, vec![text.proof(error_at), text.proof(*at)])),
        );
    }
    if !missing && let Some(cause) = file_of_a_mod(text, blocks, blamed.as_ref(), who) {
        return Some(cause);
    }
    let outer = || {
        let outer = blocks.iter().find(|block| !block.frames.is_empty())?;
        match owner_of(outer.frames.iter().copied(), who)? {
            (Owner::Mod(named), _, true) if outer.at != block.at => Some((named, outer.at)),
            _ => None,
        }
    };
    let (named, at, near) = match blamed {
        Some((Owner::Mod(named), at, near)) => (named, at, near),
        Some((Owner::Nobody(package), at, _)) => {
            let caller = frames
                .take(CALLERS)
                .find_map(|(frame, _)| match owner(frame, who) {
                    Some((Owner::Mod(named), _)) => Some(named),
                    _ => None,
                });
            if let Some(caller) = caller.clone().filter(|named| is_code_of(&package, named)) {
                return Some(ran(
                    caller,
                    missing,
                    error,
                    vec![text.proof(error_at), text.proof(at)],
                ));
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
            let called = match lost.and_then(|class| who.by_class(class)) {
                Some(other) => format!(
                    ", which uses a part of {} that is not there in this version",
                    other.name
                ),
                None => caller
                    .as_ref()
                    .map_or_else(String::new, |caller| format!(", called by {}", caller.name)),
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
        None if missing || follows(block) => {
            let lost = lost.filter(|class| !of_the_game(class))?;
            return Some(Cause {
                id: "mods-do-not-fit".to_owned(),
                what: format!("A mod uses {}, which is not there: a mod it builds on is missing or has another version.", short(lost, 100)),
                sure: Sure::Low,
                mods: Vec::new(),
                noticed_in: Vec::new(),
                needs: Vec::new(),
                fix: "Search for the mod that contains this code and install it, or turn off the mod that was added last.".to_owned(),
                proof: vec![text.proof(error_at)],
            });
        }
        None => return shared(text, block, who).or_else(|| changed(text, block, who)),
    };
    let sure = if near { Sure::Medium } else { Sure::Low };
    let proof = vec![text.proof(error_at), text.proof(at)];
    let other = lost.and_then(|class| who.by_class(class));
    let Some(other) = other.filter(|other| *other != named) else {
        return Some(match outer() {
            Some((user, at))
                if !missing
                    && who.has_files()
                    && !who.builds_on(&named, &user)
                    && user != named =>
            {
                let proof = vec![text.proof(at), text.proof(error_at)];
                let mut cause = failed_with(user, &named.name, error, proof);
                cause.mods.push(named);
                cause
            }
            _ => Cause {
                sure,
                ..ran(named, missing, error, proof)
            },
        });
    };
    let what = format!(
        "{} uses a part of {} that is not there; one of the two is too old or too new.",
        named.name, other.name
    );
    let fix = format!(
        "Install versions of {} and {} that fit together.",
        named.name, other.name
    );
    let mods = if who.builds_on(&other, &named) {
        vec![other, named]
    } else {
        vec![named, other]
    };
    Some(Cause {
        id: "mods-do-not-fit".to_owned(),
        what,
        sure,
        mods,
        noticed_in: Vec::new(),
        needs: Vec::new(),
        fix,
        proof,
    })
}

fn file_of_a_mod(
    text: &Text,
    blocks: &[Block],
    reader: Option<&(Owner, usize, bool)>,
    who: &Who,
) -> Option<Cause> {
    let parts = PARTS.as_ref()?;
    let (block, id, path) = blocks.iter().find_map(|block| {
        let file = parts.file.captures(block.head)?;
        Some((block, file.get(1)?.as_str(), file.get(2)?.as_str()))
    })?;
    let named = who.named(None, Some(id), None)?;
    let reader = reader.map(|(owner, ..)| owner.named());
    if reader.as_ref() == Some(&named) {
        return None;
    }
    let name = &named.name;
    Some(Cause {
        id: "mod-crashed".to_owned(),
        what: format!(
            "The game crashed while it was reading {}, a file of {name}.",
            short(path, 100)
        ),
        sure: Sure::Medium,
        fix: format!("Update {name} or turn it off."),
        mods: vec![named],
        noticed_in: reader.into_iter().collect(),
        needs: Vec::new(),
        proof: vec![text.proof(block.at)],
    })
}

fn failed_with(named: Named, library: &str, error: &str, proof: Vec<Proof>) -> Cause {
    Cause {
        id: "mod-crashed".to_owned(),
        what: format!(
            "{} failed while it used {library} ({}).",
            named.name,
            short(kind(error), 60)
        ),
        sure: Sure::Low,
        fix: format!("Update {} or turn it off.", named.name),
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
        (owners.len() > 1).then_some((class, *at, owners))
    })?;
    let names = joined(mods.iter().map(|named| named.name.as_str()));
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
        fix: "Update these mods; if that does not help, turn them off one after the other."
            .to_owned(),
        proof: vec![text.proof(block.at), text.proof(at)],
    })
}

fn ran(named: Named, missing: bool, error: &str, proof: Vec<Proof>) -> Cause {
    let name = &named.name;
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
        sure: Sure::Medium,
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
        let ids: Vec<Named> = parts
            .note
            .captures_iter(frame)
            .filter_map(|note| {
                changer(
                    note.get(1)?.as_str(),
                    note.get(2).map(|id| id.as_str()),
                    who,
                )
            })
            .collect();
        (!ids.is_empty()).then_some((ids, *at))
    });
    let listed = || {
        let start = text.body.find("Mixins in Stacktrace:")?;
        let list: Vec<&str> = text.body[start..].lines().skip(1).take(LONGEST).collect();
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
                    let config = parts.config.captures(line)?.get(1)?.as_str();
                    let id = parts.changer.captures(line).and_then(|id| id.get(1));
                    changer(config, id.map(|id| id.as_str()), who)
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
    let names = joined(mods.iter().map(|named| named.name.as_str()));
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
        .filter(|block| block.head.starts_with("org.spongepowered.asm.mixin."))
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
    let named = by_id.or_else(|| part(&parts.config).and_then(|config| who.by_config(&config)))?;
    let lost = blocks
        .iter()
        .rev()
        .find(|block| is_missing(block.head))
        .and_then(|block| lost(block.head));
    let lacks = lost.map_or_else(String::new, |lost| {
        format!(" It looks for {}, which is not there.", short(lost, 100))
    });
    let name = &named.name;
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
        .map(str::trim)
        .collect::<Vec<_>>()
        .join(" ")
}

fn earlier(texts: &[Text], last: &Text, block: &Block, victim: &Named, who: &Who) -> Option<Cause> {
    let never_built = block
        .head
        .split_once("Could not initialize class ")
        .and_then(|(_, class)| class.split_whitespace().next())
        .map(|class| format!("{class}.<clinit>"));
    let mut first: Option<(Vec<Named>, Proof, Sure)> = None;
    for log in texts.iter().filter(|text| text.kind != Kind::Java) {
        let end = if std::ptr::eq(log, last) {
            block.at
        } else {
            log.body.rfind(block.head).unwrap_or(log.body.len())
        };
        for at in traces(&log.body[..end]).take(MOST_TRACES) {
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
                if reason {
                    break;
                }
            }
        }
        if matches!(first, Some((_, _, Sure::Medium))) {
            break;
        }
    }
    let (mods, proof, sure) = first.or_else(|| marked(last, who))?;
    let names = joined(mods.iter().map(|named| named.name.as_str()));
    let is_victim = mods.contains(victim);
    let then = if is_victim {
        String::new()
    } else {
        format!(" {} broke only after that.", victim.name)
    };
    Some(Cause {
        id: "mod-crashed".to_owned(),
        what: format!("{names} failed earlier in the same run.{then}"),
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

fn broke_here(named: Named, proof: Vec<Proof>) -> Cause {
    let name = &named.name;
    Cause {
        id: "broke-here".to_owned(),
        what: format!(
            "It broke in {name}, but that is where, not why: something {name} needs was never set up, because something went wrong earlier."
        ),
        sure: Sure::Low,
        mods: Vec::new(),
        fix: format!(
            "Find the first error before this one with read_log. Only if there is none, update {name} or turn it off."
        ),
        noticed_in: vec![named],
        needs: Vec::new(),
        proof,
    }
}

fn follows(block: &Block) -> bool {
    let head = block.head;
    let own_field_is_empty = || {
        head.split_once("because ").is_some_and(|(_, field)| {
            let field = field.trim_start_matches('"');
            let field = field.split('"').next().unwrap_or_default();
            field.starts_with("this.")
                || of_the_same_mod(head, block)
                || (field.contains('.') && of_a_class(field))
        }) && block
            .frames
            .iter()
            .filter_map(|(frame, _)| class_of(frame))
            .find(|class| !class.starts_with("java."))
            .is_some_and(|class| !of_the_game(class))
    };
    FOLLOWS.iter().any(|sign| head.contains(sign))
        || (kind(head) == "ExceptionInInitializerError" && !head.contains(": Exception "))
        || (kind(head) == "NullPointerException" && own_field_is_empty())
}

fn of_the_same_mod(head: &str, block: &Block) -> bool {
    let Some((_, getter)) = head.split_once("because the return value of \"") else {
        return false;
    };
    let mut frames = block.frames.iter().filter_map(|(frame, _)| class_of(frame));
    let first = |class: &str| package(class);
    frames
        .next()
        .is_some_and(|class| class.contains(".<clinit>") && first(class) == first(getter))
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
    if cause.mods.is_empty() || !(crashed || cause.id == "mods-do-not-fit") {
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
        let depth = |block: &Block| {
            let line = &text.body[block.at..];
            line.len() - line.trim_start_matches([' ', '\t']).len()
        };
        let first = blocks.first().map(depth)?;
        let mut main: Vec<&Block> = blocks
            .iter()
            .filter(|block| !block.suppressed && depth(block) == first)
            .collect();
        if main.len() < 2 {
            main = blocks.iter().collect();
        }
        let root = main.iter().rev().find(|block| is_missing(block.head))?;
        let whole = ["NoClassDefFoundError", "ClassNotFoundException"].contains(&kind(root.head));
        Some((lost(root.head)?.to_owned(), whole, text.proof(root.at)))
    });
    let Some((lost, whole, proof)) = found else {
        return;
    };
    let names = joined(cause.mods.iter().map(|named| named.name.as_str()));
    let class = lost.replace('/', ".");
    let said = cause.proof.first().map_or("", |proof| proof.text.as_str());
    if said.contains(&format!("{}.", package(&class))) {
        return;
    }
    if whole && !of_the_game(&class) && who.has_nothing_of(&class) {
        cause.id = "missing-mod".to_owned();
        cause.what = format!(
            "{names} needs {}, which is in none of the installed mods.",
            short(&class, 100)
        );
        cause.fix = format!("Install the mod that this code belongs to, or turn off {names}.");
        cause.proof.truncate(1);
        cause.proof.push(proof);
        return;
    }
    let other = who.by_class(&class).filter(|_| !of_the_game(&class));
    if !crashed
        || other
            .as_ref()
            .is_some_and(|other| cause.mods.contains(other))
    {
        return;
    }
    let mut what = short(&class, 100);
    if cause.mods.len() > 1 {
        what = format!("at least for one of them {what}");
    }
    let of_minecraft = ["net.minecraft.", "com.mojang."]
        .iter()
        .any(|game| class.starts_with(game));
    (cause.what, cause.fix) = match &other {
        _ if of_minecraft => (
            format!("{names} could not load: {what} is not there in this version of the game."),
            format!("Install a version of {names} for this version of the game, or turn it off."),
        ),
        Some(other) => (
            format!(
                "{names} could not load: {what}, a part of {}, is not there; one of them is too old or too new.",
                other.name
            ),
            format!(
                "Install versions of {names} and {} that fit together.",
                other.name
            ),
        ),
        None => (
            format!(
                "{names} could not load: {what} is not there; what this needs is missing or has another version."
            ),
            format!("Install what {names} builds on in a version that fits, or turn it off."),
        ),
    };
    cause.id = "mods-do-not-fit".to_owned();
    cause.mods.extend(other);
    cause.proof.truncate(1);
    cause.proof.push(proof);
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
        Some((Owner::Mod(named), _, _)) => Some(named),
        _ => None,
    };
    match (cause.id.as_str(), library, caller) {
        ("graphics-driver", _, Some(caller)) => {
            cause.what = format!("{} {} was drawing at that moment.", cause.what, caller.name);
        }
        ("native-crash", library, Some(caller)) => {
            let library = library.unwrap_or("a part of the system");
            cause.what = format!(
                "A native library crashed ({library}) when {} called it.",
                caller.name
            );
            cause.fix = format!("Update {} or turn it off.", caller.name);
            cause.mods = vec![caller];
        }
        ("native-crash", Some(library), None) => {
            cause.what = format!("A native library crashed: {library}.");
        }
        ("native-crash", None, None) => cause.sure = Sure::Low,
        _ => {}
    }
}

enum Owner {
    Mod(Named),
    Nobody(String),
}

impl Owner {
    fn named(&self) -> Named {
        match self {
            Self::Mod(named) => named.clone(),
            Self::Nobody(package) => Named {
                name: package.clone(),
                file: None,
            },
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
            found.map(|(owner, sure)| (owner, at, near && sure))
        })
}

fn owner(frame: &str, who: &Who) -> Option<(Owner, bool)> {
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
        return by_id(id).map(|named| (Owner::Mod(named), true));
    }
    if let Some(named) = group(&parts.module).and_then(by_id) {
        return Some((Owner::Mod(named), true));
    }
    let class = class_of(frame)?;
    if of_the_game(class) || class.split('.').count() < 3 {
        return None;
    }
    let jar = group(&parts.jar);
    let known = jar.and_then(|jar| who.with_file(jar));
    if let Some(named) = known {
        return Some((Owner::Mod(named), true));
    }
    match who.owners(class).as_slice() {
        [] => {}
        [owner] => return Some((Owner::Mod(owner.clone()), true)),
        _ => return None,
    }
    if let Some(named) = who.by_name_of_class(class) {
        return Some((Owner::Mod(named), !who.has_files()));
    }
    let unknown = jar.and_then(|jar| who.named(None, None, Some(jar)));
    Some((
        unknown.map_or_else(|| Owner::Nobody(package(class)), Owner::Mod),
        false,
    ))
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

fn lost(error: &str) -> Option<&str> {
    let (_, lost) = error.split_once(": ")?;
    let lost = lost.trim_matches('\'');
    let method = lost
        .split_once('(')
        .filter(|_| kind(error) == "NoSuchMethodError");
    let owner = method
        .and_then(|(method, _)| method.rsplit(' ').next())
        .and_then(|method| method.rsplit_once('.'));
    if let Some((class, _)) = owner {
        return Some(class);
    }
    lost.split([' ', '('])
        .map(|word| word.trim_matches(['\'', ':', ',']))
        .find(|word| word.contains('.') || word.contains('/'))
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
                head: bare
                    .trim_start_matches("Suppressed: ")
                    .trim_start_matches("Caused by: "),
                suppressed: bare.starts_with("Suppressed: "),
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
