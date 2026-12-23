use std::env;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::process::Command;

fn main() {
    let window = slint_build::CompilerConfiguration::new()
        .with_edition((1, 19))
        .with_style("fluent".into());
    slint_build::compile_with_config("src/window/ui/window.slint", window)
        .expect("the window does not compile");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=modranth.manifest");
    println!("cargo:rerun-if-changed=modranth.ico");
    println!("cargo:rerun-if-env-changed=MODRANTH_PARTS");
    println!("cargo:rerun-if-env-changed=MODRANTH_TEST_RELEASES");
    println!("cargo:rustc-check-cfg=cfg(test_build)");
    if env::var_os("MODRANTH_TEST_RELEASES").is_some() {
        println!("cargo:rustc-cfg=test_build");
    }
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR is not set"));
    let parts = env::var_os("MODRANTH_PARTS").map(PathBuf::from);
    for name in ["hook", "hook-arm64", "modranth.js", "LICENSES.txt"] {
        let data = match &parts {
            Some(folder) => {
                let path = folder.join(name);
                println!("cargo:rerun-if-changed={}", path.display());
                match fs::read(&path) {
                    Err(e) if name == "hook-arm64" && e.kind() == ErrorKind::NotFound => Vec::new(),
                    data => data.unwrap_or_else(|e| panic!("cannot read {}: {e}", path.display())),
                }
            }
            None => Vec::new(),
        };
        fs::write(out.join(name), data).unwrap_or_else(|e| panic!("cannot write {name}: {e}"));
    }
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        add_resources(&out);
        println!("cargo:rustc-link-arg-bins=/DEPENDENTLOADFLAG:0x800");
        println!("cargo:rustc-link-arg-bins=/DELAYLOAD:secur32.dll");
        println!("cargo:rustc-link-arg-bins=/DELAYLOAD:wtsapi32.dll");
        println!("cargo:rustc-link-arg-bins=delayimp.lib");
    }
}

fn add_resources(out: &Path) {
    let version = env::var("CARGO_PKG_VERSION").expect("CARGO_PKG_VERSION is not set");
    let folder = env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR is not set");
    let numbers = version.replace('.', ",");
    let icon = format!("{folder}/modranth.ico").replace('\\', "/");
    let manifest = format!("{folder}/modranth.manifest").replace('\\', "/");
    let text = format!(
        r#"1 ICON "{icon}"
1 24 "{manifest}"
1 VERSIONINFO
FILEVERSION {numbers},0
PRODUCTVERSION {numbers},0
FILEOS 0x40004
FILETYPE 1
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "FileDescription", "modranth"
      VALUE "FileVersion", "{version}"
      VALUE "LegalCopyright", "AGPL-3.0-or-later"
      VALUE "OriginalFilename", "modranth.exe"
      VALUE "ProductName", "modranth"
      VALUE "ProductVersion", "{version}"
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
    println!("cargo:rustc-link-arg-bins={}", resources.display());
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
