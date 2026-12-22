use std::path::Path;

use crate::failure::{Code, Failure};

pub const ID: &str = "Modrinth App.desktop";
pub const LINK_TYPE: &str = "x-scheme-handler/modrinth";
pub const PACK_TYPE: &str = "application/x-modrinth-modpack+zip";
const MARKER: &str = "X-Modranth-Version=";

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
                    "{} cannot be used: {why}. Nothing was changed.",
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
                    "Linux cannot preload a library whose path has a space, a colon or another special character",
                )
            })?;
        let app_text = app
            .to_str()
            .filter(|p| !p.contains(|c: char| c.is_control() || c == '='))
            .ok_or_else(|| {
                unusable(
                    app,
                    "a menu entry cannot start a file whose path has \"=\" or a control character",
                )
            })?;
        Ok(Self {
            preload: format!("LD_PRELOAD={hook_text}"),
            app: quoted(app_text),
        })
    }

    pub fn entry(&self, icon: &str) -> String {
        format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Modrinth App\n\
             Exec=/usr/bin/env {} {} %u\n\
             Icon={icon}\n\
             Terminal=false\n\
             Categories=Game;\n\
             MimeType={PACK_TYPE};{LINK_TYPE};\n\
             StartupWMClass=ModrinthApp\n\
             {MARKER}{}\n",
            self.preload,
            self.app,
            env!("CARGO_PKG_VERSION")
        )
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
