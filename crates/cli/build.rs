use std::env;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

#[path = "../windows-resources.rs"]
mod windows_resources;

fn main() {
    let window = slint_build::CompilerConfiguration::new()
        .with_edition((1, 19))
        .with_style("fluent".into())
        .with_debug_info(env::var("PROFILE").as_deref() == Ok("debug"));
    slint_build::compile_with_config("src/window/ui/window.slint", window)
        .expect("the window does not compile");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=../windows-resources.rs");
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
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rustc-link-arg-bins=-Wl,-weak_framework,UniformTypeIdentifiers");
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
    let folder = env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR is not set");
    let icon = format!("{folder}/modranth.ico").replace('\\', "/");
    let manifest = format!("{folder}/modranth.manifest").replace('\\', "/");
    let extra = format!("1 ICON \"{icon}\"\n1 24 \"{manifest}\"");
    let resources = windows_resources::compile(out, &extra, "1", "modranth.exe", "Modranth");
    println!("cargo:rustc-link-arg-bins={}", resources.display());
}
