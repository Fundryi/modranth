use std::env;
use std::fs;
use std::path::PathBuf;

#[path = "../windows-resources.rs"]
mod windows_resources;

const FORWARD_ROOT: &str = r"\\?\GLOBALROOT\SystemRoot\System32\";
const PRIVATE_EXPORTS: [&str; 6] = [
    "DllCanUnloadNow",
    "DllGetActivationFactory",
    "DllGetClassObject",
    "DllInstall",
    "DllRegisterServer",
    "DllUnregisterServer",
];

struct Export {
    ordinal: u32,
    name: Option<String>,
}

fn main() {
    println!("cargo:rerun-if-env-changed=MODRANTH_PROXY");
    println!("cargo:rerun-if-env-changed=MODRANTH_PROXY_SOURCE");
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=../windows-resources.rs");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }

    let proxy = env::var("MODRANTH_PROXY")
        .unwrap_or_else(|_| "pdh".to_owned())
        .trim_end_matches(".dll")
        .to_ascii_lowercase();
    if proxy.is_empty() || !proxy.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        panic!("MODRANTH_PROXY must be a plain DLL base name, got {proxy:?}");
    }

    let source = env::var_os("MODRANTH_PROXY_SOURCE")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let root = env::var_os("SystemRoot").expect("SystemRoot is not set");
            PathBuf::from(root)
                .join("System32")
                .join(format!("{proxy}.dll"))
        });
    println!("cargo:rerun-if-changed={}", source.display());

    let image =
        fs::read(&source).unwrap_or_else(|e| panic!("cannot read {}: {e}", source.display()));
    let exports = read_exports(&image).unwrap_or_else(|e| panic!("{}: {e}", source.display()));
    if exports.is_empty() {
        panic!("{} has no exports", source.display());
    }

    let target = format!("{FORWARD_ROOT}{proxy}");
    let mut directives = String::new();
    for export in &exports {
        let directive = match &export.name {
            Some(name) => {
                if !name.is_ascii() || name.contains(['.', '=', ',', ' ', '"', '\\']) {
                    panic!("export name {name:?} of {proxy} cannot be forwarded through /EXPORT");
                }
                let private = if PRIVATE_EXPORTS.contains(&name.as_str()) {
                    ",PRIVATE"
                } else {
                    ""
                };
                format!(
                    " /EXPORT:{name}={target}.{name},@{}{private}",
                    export.ordinal
                )
            }
            None => format!(
                " /EXPORT:modranth_ordinal_{0}={target}.#{0},@{0},NONAME",
                export.ordinal
            ),
        };
        directives.push_str(&directive);
    }
    directives.push(' ');

    let out = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR is not set"));
    let len = directives.len();
    let code = format!(
        "#[used]\n#[unsafe(link_section = \".drectve\")]\nstatic FORWARDERS: [u8; {len}] = *b{directives:?};\n\
         pub const FORWARDER_COUNT: usize = {};\n",
        exports.len()
    );
    fs::write(out.join("forwarders.rs"), code).expect("cannot write forwarders.rs");
    println!("cargo:rustc-cdylib-link-arg=/IGNORE:4222");
    let resources = windows_resources::compile(
        &out,
        "",
        "2",
        &format!("{proxy}.dll"),
        "modranth, loads its modules into the Modrinth App",
    );
    println!("cargo:rustc-cdylib-link-arg={}", resources.display());
    if env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
        && !env::var("CARGO_CFG_TARGET_FEATURE")
            .is_ok_and(|f| f.split(',').any(|x| x == "crt-static"))
    {
        panic!(
            "hook-windows must be built with crt-static: the app folder has no VCRUNTIME140.dll"
        );
    }
    println!("cargo:rustc-env=MODRANTH_PROXY_NAME={proxy}");
}

fn u16_at(b: &[u8], o: usize) -> Result<u16, String> {
    b.get(o..o + 2)
        .map(|s| u16::from_le_bytes([s[0], s[1]]))
        .ok_or_else(|| format!("truncated at {o:#x}"))
}

fn u32_at(b: &[u8], o: usize) -> Result<u32, String> {
    b.get(o..o + 4)
        .map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
        .ok_or_else(|| format!("truncated at {o:#x}"))
}

fn read_exports(b: &[u8]) -> Result<Vec<Export>, String> {
    if u16_at(b, 0)? != 0x5a4d {
        return Err("not an MZ image".into());
    }
    let pe = u32_at(b, 0x3c)? as usize;
    if u32_at(b, pe)? != 0x4550 {
        return Err("not a PE image".into());
    }
    let sections = u16_at(b, pe + 6)? as usize;
    let opt_size = u16_at(b, pe + 20)? as usize;
    let opt = pe + 24;
    let dirs = match u16_at(b, opt)? {
        0x20b => opt + 112,
        0x10b => opt + 96,
        m => return Err(format!("unknown optional header magic {m:#x}")),
    };
    let export_rva = u32_at(b, dirs)?;
    if export_rva == 0 {
        return Ok(Vec::new());
    }
    let table = opt + opt_size;
    let to_offset = |rva: u32| -> Result<usize, String> {
        for i in 0..sections {
            let s = table + i * 40;
            let va = u32_at(b, s + 12)?;
            let size = u32_at(b, s + 8)?.max(u32_at(b, s + 16)?);
            if rva >= va && rva < va + size {
                return Ok((rva - va + u32_at(b, s + 20)?) as usize);
            }
        }
        Err(format!("rva {rva:#x} is outside every section"))
    };
    let dir = to_offset(export_rva)?;
    let base = u32_at(b, dir + 16)?;
    let functions = u32_at(b, dir + 20)? as usize;
    let names = u32_at(b, dir + 24)? as usize;
    let functions_at = to_offset(u32_at(b, dir + 28)?)?;
    let names_at = if names > 0 {
        to_offset(u32_at(b, dir + 32)?)?
    } else {
        0
    };
    let ordinals_at = if names > 0 {
        to_offset(u32_at(b, dir + 36)?)?
    } else {
        0
    };

    let mut named: Vec<Option<String>> = vec![None; functions];
    for i in 0..names {
        let index = u16_at(b, ordinals_at + i * 2)? as usize;
        let name_at = to_offset(u32_at(b, names_at + i * 4)?)?;
        let end = b[name_at..]
            .iter()
            .position(|&c| c == 0)
            .ok_or("unterminated export name")?;
        let name = String::from_utf8(b[name_at..name_at + end].to_vec())
            .map_err(|_| "export name is not UTF-8")?;
        let slot = named.get_mut(index).ok_or("name ordinal out of range")?;
        if let Some(first) = slot {
            return Err(format!("export {first} and {name} share one ordinal"));
        }
        *slot = Some(name);
    }

    let mut out = Vec::new();
    for (index, name) in named.into_iter().enumerate() {
        if u32_at(b, functions_at + index * 4)? != 0 {
            out.push(Export {
                ordinal: base + index as u32,
                name,
            });
        }
    }
    Ok(out)
}
