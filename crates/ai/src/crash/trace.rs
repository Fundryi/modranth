use std::sync::LazyLock;

use regex::Regex;

use super::mods::{Who, is_code_of, part_of_fabric_api};
use super::patterns::{joined, short};
use super::run::Text;
use super::{Cause, Kind, Named, Need, Proof, Sure};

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
const REPORT: &str = "---- Minecraft Crash Report ----";
const GAME: [&str; 2] = ["net.minecraft.", "com.mojang."];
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
const NEAR_GAME: usize = 5;
const MOST_CHANGERS: usize = 3;
const OWN_PARTS: usize = 4;
const LONGEST_LINE: usize = 16 * 1024;
const LONGEST_MESSAGE: usize = 6;
const MOST_TRACES: usize = 50;
const MOST_MARKED: usize = 3;

#[derive(Clone)]
struct Block<'a> {
    head: &'a str,
    at: usize,
    frames: Vec<(&'a str, usize)>,
    suppressed: bool,
}

pub struct Last {
    file: String,
    from: usize,
    to: usize,
    by_mixin: bool,
    configs: Vec<String>,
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
    let (text, blocks, ended_the_game) = last_trace(texts)?;
    mixin(text, &blocks, who).or_else(|| {
        ended_the_game
            .then(|| blame(texts, text, &blocks, who))
            .flatten()
    })
}

fn last_trace<'a>(texts: &'a [Text<'a>]) -> Option<(&'a Text<'a>, Vec<Block<'a>>, bool)> {
    let text = texts
        .iter()
        .find(|text| text.kind == Kind::Crash)
        .or_else(|| texts.iter().find(|text| text.kind != Kind::Java))?;
    if text.kind == Kind::Crash {
        return Some((text, blocks(text, 0), true));
    }
    let mut starts: Vec<usize> = STARTS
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
        Some(known) => Some((text, known, true)),
        None => Some((text, blocks(text, traces(&text.body).last()?), false)),
    }
}

impl Last {
    pub fn of(texts: &[Text]) -> Option<Self> {
        let (text, blocks, _) = last_trace(texts).filter(|(.., ended)| *ended)?;
        let parts = PARTS.as_ref()?;
        let (first, last) = (blocks.first()?, blocks.last()?);
        let end = last.frames.last().map_or(last.at, |(_, at)| *at);
        let messages = blocks
            .iter()
            .filter(|block| block.head.starts_with(MIXIN))
            .map(|block| message(text, block));
        Some(Self {
            file: text.name.to_owned(),
            from: text.proof(first.at).line,
            to: text.proof(end).line,
            by_mixin: blocks.iter().any(|block| block.head.contains("ixin")),
            configs: messages
                .filter_map(|message| Some(parts.config.captures(&message)?[1].to_owned()))
                .collect(),
        })
    }

    pub fn holds(&self, proof: &Proof) -> bool {
        proof.file == self.file && (self.from..=self.to).contains(&proof.line)
    }

    pub fn is_about(&self, config: &str) -> bool {
        match self.configs.as_slice() {
            [] => self.by_mixin,
            configs => configs.iter().any(|one| config.ends_with(one.as_str())),
        }
    }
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
        .filter(|_| kind(error) == "AbstractMethodError")
        .map(|lost| match who.by_class_or_guess(&lost.class) {
            Some((named, is_guess)) => (Owner::Mod(named), error_at, !is_guess),
            None => (Owner::Nobody(package(&lost.class)), error_at, true),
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
        return Some(broke_here(owner.named(), proof));
    }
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
            let own = caller
                .as_ref()
                .and_then(|named| Some((named.clone(), is_code_of(&package, named)?)));
            if let Some((caller, is_guess)) = own {
                let sure = if is_guess { Sure::Low } else { Sure::Medium };
                let proof = vec![text.proof(error_at), text.proof(at)];
                return Some(ran(caller, missing, sure, error, proof));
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
            let lost = lost.filter(|lost| !of_the_game(&lost.class))?;
            let class = short(&lost.class, 100);
            let off = who.turned_off(&lost.class).filter(|_| lost.whole);
            let (what, fix) = match &off {
                Some((off, _)) => (
                    format!("A mod uses {class}. It belongs to {}, and that mod is turned off.", off.name),
                    format!("Turn {} on again.", off.name),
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
                    .map(|(off, _)| Need::new(&off.name, None, None))
                    .collect(),
                fix,
                proof: vec![text.proof(error_at)],
            });
        }
        None => return shared(text, block, who).or_else(|| changed(text, block, who)),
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
            let mut cause = failed_with(user, &named.name, error, proof);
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
    let asker = block
        .frames
        .iter()
        .find(|(frame, _)| {
            class_of(frame).is_some_and(|class| {
                !["java.", "jdk.", "sun."]
                    .iter()
                    .any(|java| class.starts_with(java))
            })
        })
        .filter(|_| !lost.whole)?;
    let owns = who.by_class_or_guess(&lost.class);
    if owns.is_some_and(|(owner, _)| owner == *named) {
        return None;
    }
    let brought: Vec<Named> = who
        .owners(&lost.class)
        .into_iter()
        .filter(|owner| owner != named)
        .collect();
    let (asker, mut mods) = match owner(asker.0, who) {
        Some((Owner::Mod(asker), _)) if asker == *named => return None,
        Some((Owner::Nobody(_), _)) => return None,
        Some((Owner::Mod(asker), _)) => (asker.name.clone(), vec![asker]),
        None => (package(class_of(asker.0)?), Vec::new()),
    };
    mods.extend(brought.iter().take(MOST_CHANGERS).cloned());
    let inside = if brought.is_empty() {
        String::new()
    } else {
        let names = joined(brought.iter().map(|named| named.name.as_str()));
        format!(" That class is in {names}.")
    };
    Some(Cause {
        id: "mods-do-not-fit".to_owned(),
        what: format!(
            "Code of {asker}, not of {}, needs {}.{inside}{failed}",
            named.name,
            lost.that()
        ),
        sure: Sure::Low,
        mods,
        noticed_in: vec![named.clone()],
        needs: Vec::new(),
        fix: format!(
            "Find out which mod brings {} in another version than {asker} asks for.",
            short(&package(&lost.class), 100)
        ),
        proof: proof.to_vec(),
    })
}

fn misfit(named: &Named, needs: &str, lost: &Lost, who: &Who) -> Option<Misfit> {
    let (name, class) = (&named.name, lost.class.as_str());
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
    let is_known = !owners.is_empty() || of_the_game(class);
    let by_name = who.by_class_or_guess(class).filter(|_| !is_known);
    if lost.whole && owners.is_empty() && !of_the_game(class) {
        let off = who.turned_off(class);
        if let Some((off, is_fact)) = off.filter(|(_, is_fact)| *is_fact || by_name.is_none()) {
            return Some(Misfit {
                id: "missing-mod",
                most: if is_fact { Sure::High } else { Sure::Low },
                needs: vec![Need::new(&off.name, None, None)],
                ..misfit(
                    format!(
                        "{what}. It belongs to {}, and that mod is turned off.",
                        off.name
                    ),
                    format!("Turn {} on again, or turn off {name} too.", off.name),
                )
            });
        }
        if who.has_nothing_of(class) {
            return Some(Misfit {
                id: "missing-mod",
                most: Sure::Medium,
                ..misfit(
                    format!("{what}: it is in none of the installed mods."),
                    format!(
                        "Look up which mod that class belongs to and which version of it {name} asks for. It is not installed, or in a version without that class."
                    ),
                )
            });
        }
    }
    let (other, is_guess) = match owners.as_slice() {
        [] => by_name.unzip(),
        [owner] => (Some(owner.clone()), Some(false)),
        _ => (None, None),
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
    let is_guess = is_guess == Some(true);
    let by = if is_guess { "By its name that" } else { "That" };
    let mods = if who.builds_on(&other, named) {
        vec![other.clone(), named.clone()]
    } else {
        vec![named.clone(), other.clone()]
    };
    Some(Misfit {
        mods,
        most: if is_guess { Sure::Low } else { Sure::High },
        ..misfit(
            format!("{what}. {by} class belongs to {}.", other.name),
            format!(
                "Install versions of {name} and {} that fit together.",
                other.name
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
    let (block, id, path) = blocks.iter().find_map(|block| {
        let file = parts.file.captures(block.head)?;
        Some((block, file.get(1)?.as_str(), file.get(2)?.as_str()))
    })?;
    let named = who.installed(id)?;
    let reader = reader.map(|(owner, ..)| owner.named());
    if reader.as_ref() == Some(&named) {
        return None;
    }
    let name = &named.name;
    let by = reader.as_ref().map_or("the game", |reader| &reader.name);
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
        (!owners.is_empty()).then_some((class, *at, owners))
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
        fix: "The log does not show which mod used that library. Look at the lines before the crash with read_log."
            .to_owned(),
        proof: vec![text.proof(block.at), text.proof(at)],
    })
}

fn ran(named: Named, missing: bool, sure: Sure, error: &str, proof: Vec<Proof>) -> Cause {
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
        .filter(|block| block.head.starts_with(MIXIN))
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
        format!(" It looks for {}.", lost.that())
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
        .map(|line| short_line(line.trim()))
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
    let linked = first
        .as_ref()
        .is_some_and(|(_, _, sure)| *sure == Sure::Medium);
    let marked = marked(last, who).filter(|_| !linked);
    let is_marked = marked.is_some();
    let (mods, proof, sure) = marked.or(first)?;
    let names = joined(mods.iter().map(|named| named.name.as_str()));
    let is_victim = mods.contains(victim);
    let then = if is_victim {
        String::new()
    } else {
        format!(" {} broke only after that.", victim.name)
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
                victim.name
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

fn broke_here(named: Named, proof: Vec<Proof>) -> Cause {
    let name = &named.name;
    Cause {
        id: "broke-here".to_owned(),
        what: format!(
            "It broke in {name}. That is where, not why: something {name} needs was not there yet, and the log does not say why."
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

fn follows(block: &Block) -> bool {
    let head = block.head;
    let own_field_is_empty = || {
        head.split_once("because ").is_some_and(|(_, field)| {
            let field = field.trim_start_matches('"');
            let field = field.split('"').next().unwrap_or_default();
            field.starts_with("this.") || (field.contains('.') && of_a_class(field))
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
    let own: Vec<&str> = lost.class.split('.').collect();
    let own = own[..own.len().saturating_sub(1).min(OWN_PARTS)].join(".");
    if lost.whole && said.contains(&format!("{own}.")) {
        return;
    }
    let named = cause.mods[0].clone();
    if !crashed {
        let misfit = misfit(&named, "needs", &lost, who);
        if let Some(misfit) = misfit.filter(|misfit| !misfit.needs.is_empty()) {
            *cause = misfit.cause(cause.sure, cause.proof.clone());
        }
        return;
    }
    let rest = &cause.mods[1..];
    let failed = if rest.is_empty() {
        String::new()
    } else {
        let names = joined(rest.iter().map(|named| named.name.as_str()));
        format!(" {names} could not load either.")
    };
    let proof: Vec<Proof> = cause.proof.iter().take(1).cloned().chain([proof]).collect();
    if let Some(mut other) = asked_by_another(&named, &failed, &lost, &root, who, &proof) {
        other.what = format!("{} could not load. {}", named.name, other.what);
        other.noticed_in.extend(rest.iter().cloned());
        *cause = other;
    } else if let Some(misfit) = misfit(&named, "could not load: it needs", &lost, who) {
        let rest = rest.to_vec();
        *cause = misfit.cause(cause.sure, proof);
        cause.what.push_str(&failed);
        for named in rest {
            if !cause.mods.contains(&named) {
                cause.mods.push(named);
            }
        }
    }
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
    if let Some(named) = who.wrote(class) {
        return Some((Owner::Mod(named), true));
    }
    if !who.owners(class).is_empty() {
        return None;
    }
    if let Some((named, is_guess)) = who.by_name_of_class(class) {
        return Some((Owner::Mod(named), !is_guess && !who.has_files()));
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
            let said = said.strip_prefix("Class ")?;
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
    let (mut heads, mut times) = (0, 0);
    let is_report = start == 0 || text.body[start..].starts_with(REPORT);
    for line in text.body[at..].lines().take(LONGEST) {
        let here = at;
        at += line.len() + 1;
        let bare = line.trim_start();
        heads += usize::from(line.contains(REPORT));
        times += usize::from(line.starts_with("Time: "));
        if heads.max(times) > usize::from(is_report) {
            break;
        }
        let next_entry = bare.starts_with('[')
            && bare.contains("]: ")
            && blocks.iter().any(|block| !block.frames.is_empty());
        if next_entry || bare.starts_with("A detailed walkthrough") || bare.starts_with("-- ") {
            break;
        }
        let bare = short_line(bare);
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
