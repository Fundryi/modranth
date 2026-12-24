use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

pub fn compile(out: &Path, extra: &str, kind: &str, file: &str, description: &str) -> PathBuf {
    let version = env::var("CARGO_PKG_VERSION").expect("CARGO_PKG_VERSION is not set");
    let numbers = version.replace('.', ",");
    let text = format!(
        r#"{extra}
1 VERSIONINFO
FILEVERSION {numbers},0
PRODUCTVERSION {numbers},0
FILEOS 0x40004
FILETYPE {kind}
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "CompanyName", "Fundryi"
      VALUE "FileDescription", "{description}"
      VALUE "FileVersion", "{version}"
      VALUE "InternalName", "modranth"
      VALUE "LegalCopyright", "AGPL-3.0-or-later"
      VALUE "OriginalFilename", "{file}"
      VALUE "ProductName", "Modranth"
      VALUE "ProductVersion", "{version}"
      VALUE "Comments", "https://github.com/Fundryi/modranth"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x409, 1200
  END
END
"#
    );
    let script = out.join("modranth.rc");
    let resources = out.join("modranth.res");
    fs::write(&script, text).expect("cannot write modranth.rc");
    let done = Command::new(resource_compiler())
        .args(["/nologo", "/fo"])
        .args([&resources, &script])
        .status()
        .expect("cannot start rc.exe");
    assert!(done.success(), "rc.exe failed");
    resources
}

fn resource_compiler() -> PathBuf {
    let programs = env::var_os("ProgramFiles(x86)").expect("ProgramFiles(x86) is not set");
    let kits = PathBuf::from(programs).join(r"Windows Kits\10\bin");
    let mut found: Vec<PathBuf> = fs::read_dir(&kits)
        .unwrap_or_else(|e| panic!("no Windows SDK in {}: {e}", kits.display()))
        .flatten()
        .map(|item| item.path().join(r"x64\rc.exe"))
        .filter(|path| path.is_file())
        .collect();
    found.sort();
    found.pop().expect("the Windows SDK has no rc.exe")
}
