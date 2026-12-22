use std::path::Path;

use super::sha256;
use crate::failure::{Code, Failure, IoContext};

pub const ID: &str = "Modrinth App.desktop";
pub const PACK_ID: &str = "modranth-mrpack.desktop";
pub const LINK_TYPE: &str = "x-scheme-handler/modrinth";
pub const PACK_TYPE: &str = "application/x-modrinth-modpack+zip";
const MARKER: &str = "X-Modranth-Version=";
const CHECKSUM: &str = "X-Modranth-Checksum=";

pub struct Launch {
    preload: String,
    app: String,
}

impl Launch {
    pub fn new(hook: &Path, app: &Path) -> Result<Self, Failure> {
        let unusable = |path: &Path, why: &str| {
            Failure::new(
                Code::UnusablePath,
                format!(
                    "{} cannot be used: {why}\nNothing was changed.",
                    path.display()
                ),
            )
        };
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
        let app_text = app
            .to_str()
            .filter(|p| !p.contains(|c: char| c.is_control() || c == '='))
            .ok_or_else(|| {
                unusable(
                    app,
                    "a menu entry cannot start a file whose path has \"=\" or a control character.\n\
                     Rename or move it, then run this again with --app <new file>.",
                )
            })?;
        Ok(Self {
            preload: format!("LD_PRELOAD={hook_text}"),
            app: quoted(app_text),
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
        let text = format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Modrinth App\n\
             Exec=/usr/bin/env {} {} {argument}\n\
             Terminal=false\n\
             MimeType={kind};\n\
             {extra}\
             {MARKER}{}\n",
            self.preload,
            self.app,
            env!("CARGO_PKG_VERSION")
        );
        let checksum = sha256(text.as_bytes()).at("hash", Path::new(ID))?;
        Ok(format!("{text}{CHECKSUM}{checksum}\n"))
    }

    pub fn is_used_by(&self, entry: &str) -> bool {
        entry
            .lines()
            .filter(|line| line.starts_with("Exec="))
            .any(|line| line.contains(&self.preload) && line.contains(&self.app))
    }
}

pub fn is_ours(entry: &[u8]) -> bool {
    String::from_utf8_lossy(entry)
        .lines()
        .any(|line| line.starts_with(MARKER))
}

pub fn is_untouched(entry: &[u8]) -> bool {
    let text = String::from_utf8_lossy(entry);
    text.rfind(CHECKSUM).is_some_and(|at| {
        sha256(&text.as_bytes()[..at]).is_ok_and(|sum| text[at..] == format!("{CHECKSUM}{sum}\n"))
    })
}

pub fn handler_for(kind: &str) -> &'static str {
    if kind == PACK_TYPE { PACK_ID } else { ID }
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
