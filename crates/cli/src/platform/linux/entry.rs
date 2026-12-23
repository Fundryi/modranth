use std::path::Path;

use super::sha256;
use crate::failure::{Code, Failure, IoContext};
use crate::release::VERSION;

pub const ID: &str = "Modrinth App.desktop";
pub const PACK_ID: &str = "modranth-mrpack.desktop";
pub const OWN_ID: &str = "modranth.desktop";
pub const OWN_ICON: &str = "modranth.svg";
pub const LINK_TYPE: &str = "x-scheme-handler/modrinth";
pub const PACK_TYPE: &str = "application/x-modrinth-modpack+zip";
const MARKER: &str = "X-Modranth-Version=";
const CHECKSUM: &str = "X-Modranth-Checksum=";
const ICON: &str = include_str!("../../../../../docs/images/icon.svg");
const ICON_END: &str = "-->\n";
const WINDOW_ID: &str = "modranth";
const NEEDS_TERMINAL: bool = false;

pub struct Launch {
    preload: String,
    app: String,
}

impl Launch {
    pub fn new(hook: &Path, app: &Path) -> Result<Self, Failure> {
        let hook_text = hook
            .to_str()
            .filter(|p| {
                !p.contains(|c: char| {
                    c.is_whitespace() || c.is_control() || ":$%\"'`\\<>~|&;*?#()".contains(c)
                })
            })
            .ok_or_else(|| {
                unusable(
                    hook,
                    "Linux cannot preload a library whose path has a space, a colon or another special character.\n\
                     Set XDG_DATA_HOME to a folder without them for your whole session, then run this again.",
                )
            })?;
        let app_text = startable(app).ok_or_else(|| {
            unusable(
                app,
                "a menu entry cannot start a file whose path has \"=\" or a control character.\n\
                 Rename or move it, then run this again with --app <new file>.",
            )
        })?;
        Ok(Self {
            preload: format!("LD_PRELOAD={hook_text}"),
            app: if understood_by_xdg_open(app_text) {
                app_text.to_owned()
            } else {
                quoted(app_text)
            },
        })
    }

    pub fn menu_entry(&self, icon: &str) -> Result<String, Failure> {
        self.entry(
            "%u",
            LINK_TYPE,
            &format!("Icon={icon}\nCategories=Game;\nStartupWMClass=ModrinthApp\n"),
        )
    }

    pub fn pack_entry(&self, icon: &str) -> Result<String, Failure> {
        self.entry("%f", PACK_TYPE, &format!("Icon={icon}\nNoDisplay=true\n"))
    }

    fn entry(&self, argument: &str, kind: &str, extra: &str) -> Result<String, Failure> {
        marked(&format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Modrinth App\n\
             Exec=/usr/bin/env {} {} {argument}\n\
             Terminal=false\n\
             MimeType={kind};\n\
             {extra}",
            self.preload, self.app
        ))
    }

    pub fn is_used_by(&self, entry: &str) -> bool {
        entry
            .lines()
            .filter(|line| line.starts_with("Exec="))
            .any(|line| line.contains(&self.preload) && line.contains(&self.app))
    }
}

pub struct OwnLaunch(String);

impl OwnLaunch {
    pub fn new(program: &Path) -> Result<Self, Failure> {
        let text = startable(program).ok_or_else(|| {
            unusable(
                program,
                "a menu entry cannot start a program whose path has \"=\" or a control character.\n\
                 Set XDG_DATA_HOME to a folder without them for your whole session, then run this again.",
            )
        })?;
        Ok(Self(format!("Exec={}", quoted(text))))
    }

    pub fn menu_entry(&self) -> Result<String, Failure> {
        marked(&format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=modranth\n\
             Comment=Update, repair or remove modranth, the add-on for the Modrinth App\n\
             {}\n\
             Terminal={NEEDS_TERMINAL}\n\
             Icon=modranth\n\
             Categories=Game;\n\
             StartupWMClass={WINDOW_ID}\n",
            self.0
        ))
    }

    pub fn is_used_by(&self, entry: &str) -> bool {
        entry.lines().any(|line| line.starts_with(&self.0))
    }
}

pub fn own_icon() -> Result<String, Failure> {
    let text = marked(&format!("{}\n<!--\n", ICON.trim_end()))?;
    Ok(text + ICON_END)
}

fn marked(text: &str) -> Result<String, Failure> {
    let text = format!("{text}{MARKER}{VERSION}\n");
    let checksum = sha256(text.as_bytes()).at("hash", Path::new(ID))?;
    Ok(format!("{text}{CHECKSUM}{checksum}\n"))
}

pub fn is_ours(entry: &[u8]) -> bool {
    String::from_utf8_lossy(entry)
        .lines()
        .any(|line| line.starts_with(MARKER))
}

pub fn is_untouched(entry: &[u8]) -> bool {
    let text = String::from_utf8_lossy(entry);
    let text = text.strip_suffix(ICON_END).unwrap_or(&text);
    text.rfind(CHECKSUM).is_some_and(|at| {
        sha256(&text.as_bytes()[..at]).is_ok_and(|sum| text[at..] == format!("{CHECKSUM}{sum}\n"))
    })
}

pub fn handler_for(kind: &str) -> &'static str {
    if kind == PACK_TYPE { PACK_ID } else { ID }
}

fn unusable(path: &Path, why: &str) -> Failure {
    Failure::new(
        Code::UnusablePath,
        format!(
            "{} cannot be used: {why}\nNothing was changed.",
            path.display()
        ),
    )
}

fn startable(program: &Path) -> Option<&str> {
    program
        .to_str()
        .filter(|p| !p.contains(|c: char| c.is_control() || c == '='))
}

fn understood_by_xdg_open(argument: &str) -> bool {
    argument
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"/._+-".contains(&b))
}

fn quoted(argument: &str) -> String {
    let mut out = String::from("\"");
    for c in argument.chars() {
        match c {
            '\\' => out.push_str(r"\\\\"),
            '"' | '`' | '$' => {
                out.push_str(r"\\");
                out.push(c);
            }
            '%' => out.push_str("%%"),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}
