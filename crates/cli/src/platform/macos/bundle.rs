use std::ffi::{CString, c_char, c_int};
use std::fs::{self, File};
use std::io::{self, Write};
use std::os::unix::ffi::OsStrExt;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

use hook_core::PROGRAM_BUNDLE;

use super::super::unix::{allow_running, output};
use super::super::{PROGRAM_FILE, hidden_command};
use super::links::codesign;
use super::macho;
use crate::failure::{Code, Failure, IoContext};
use crate::files::{aside_path, temp_path};

type Files = Vec<(PathBuf, Vec<u8>)>;

const MOST_FILES: usize = 100;
const OWN_IDENTITY: &str = "-R=identifier \"io.github.fundryi.modranth\"";
const NOT_PERMITTED: i32 = 1;

static OWN_FILES: OnceLock<Option<Files>> = OnceLock::new();

pub fn of_program(program: &Path) -> Option<&Path> {
    let folder = program.ancestors().nth(3)?;
    let inside = Path::new(PROGRAM_FILE).strip_prefix(PROGRAM_BUNDLE).ok()?;
    (folder.join(inside) == program).then_some(folder)
}

pub fn own() -> Option<PathBuf> {
    let program = std::env::current_exe().ok()?;
    of_program(&program).map(Path::to_path_buf)
}

pub fn remember_own() -> Option<&'static Files> {
    OWN_FILES
        .get_or_init(|| read(&own()?).ok().filter(|files| !files.is_empty()))
        .as_ref()
}

pub fn is_whole(program: &Path) -> bool {
    let Some(files) = remember_own() else {
        return true;
    };
    of_program(program)
        .and_then(|bundle| read(bundle).ok())
        .is_some_and(|found| found == *files)
}

pub fn open(bundle: &Path, options: &[&str]) -> Command {
    let mut command = hidden_command("/usr/bin/open");
    command.args(options).arg(bundle).arg("--args");
    command
}

pub fn place(program: &Path) -> Result<(), Failure> {
    let files = remember_own().ok_or_else(|| {
        Failure::new(
            Code::ReleaseFiles,
            "This program is not complete. Download it again and open Modranth from Applications.",
        )
    })?;
    let bundle =
        of_program(program).ok_or_else(|| Failure::io("write", program, "it is not in an app"))?;
    let new = temp_path(bundle);
    let old = aside_path(bundle);
    remove(&new)?;
    if bundle.exists() {
        remove(&old)?;
    }
    let result = write(&new, files)
        .at("write", &new)
        .and_then(|()| check(&new))
        .and_then(|()| {
            if bundle.exists() {
                trade((&new, bundle), (&new, bundle), &old)
            } else {
                fs::rename(&new, bundle)
            }
            .at("replace", bundle)
        });
    let _ = fs::remove_dir_all(&new);
    result
}

pub fn leftovers(home: &Path) -> [PathBuf; 2] {
    let bundle = home.join(PROGRAM_BUNDLE);
    [temp_path(&bundle), aside_path(&bundle)]
}

fn check(bundle: &Path) -> Result<(), Failure> {
    codesign(&["--verify", "--strict", OWN_IDENTITY], bundle)?.map_err(|_| {
        Failure::new(
            Code::ReleaseFiles,
            "This program is damaged. Download it again. Nothing was changed.",
        )
    })
}

pub fn remove(folder: &Path) -> Result<(), Failure> {
    match fs::remove_dir_all(folder) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(Failure::io("delete", folder, e)),
        _ => Ok(()),
    }
}

fn read(bundle: &Path) -> io::Result<Files> {
    let mut files = Vec::new();
    let mut folders = vec![PathBuf::new()];
    while let Some(folder) = folders.pop() {
        for item in fs::read_dir(bundle.join(&folder))? {
            let item = item?;
            let name = folder.join(item.file_name());
            let kind = item.file_type()?;
            if kind.is_dir() {
                folders.push(name);
            } else if kind.is_file() {
                files.push((name.clone(), fs::read(bundle.join(&name))?));
            }
        }
    }
    files.sort();
    Ok(files)
}

fn write(folder: &Path, files: &Files) -> io::Result<()> {
    for (name, data) in files {
        let path = folder.join(name);
        fs::create_dir_all(path.parent().unwrap_or(folder))?;
        let mut file = File::create(&path)?;
        file.write_all(data)?;
        if name.starts_with("Contents/MacOS") {
            allow_running(&path)?;
        }
        file.sync_all()?;
    }
    Ok(())
}

pub fn unpack(archive: &Path, program: &Path, size_limit: u64) -> io::Result<()> {
    let list = unzip(archive, &["-Z1"], None, size_limit)?;
    let list = String::from_utf8(list).map_err(io::Error::other)?;
    let names: Vec<&str> = list.lines().filter(|name| !name.ends_with('/')).collect();
    if names.iter().filter(|name| **name == PROGRAM_FILE).count() != 1 {
        return Err(io::Error::other("it does not hold exactly one program"));
    }
    if names.len() > MOST_FILES || !names.iter().all(|name| is_inside(name)) {
        return Err(io::Error::other("it holds files that do not belong there"));
    }
    let mut files = Vec::new();
    for name in names {
        let data = unzip(archive, &["-p"], Some(name), size_limit)?;
        if name == PROGRAM_FILE && !macho::is_program(&data) {
            return Err(io::Error::other("it does not hold a program"));
        }
        let inside = Path::new(name).strip_prefix(PROGRAM_BUNDLE);
        files.push((inside.map_err(io::Error::other)?.to_path_buf(), data));
    }
    let bundle = of_program(program).ok_or(io::ErrorKind::InvalidInput)?;
    let new = temp_path(bundle);
    write(&new, &files)?;
    fs::rename(&new, bundle)?;
    fs::remove_file(archive)
}

fn is_inside(name: &str) -> bool {
    Path::new(name).starts_with(PROGRAM_BUNDLE)
        && Path::new(name)
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
        && !name.contains(['*', '?', '[', '\\'])
}

fn unzip(
    archive: &Path,
    options: &[&str],
    name: Option<&str>,
    size_limit: u64,
) -> io::Result<Vec<u8>> {
    let mut unzip = hidden_command("/usr/bin/unzip");
    unzip
        .args(options)
        .arg(archive)
        .args(name)
        .env_remove("UNZIP")
        .env_remove("UNZIPOPT")
        .env_remove("ZIPINFO")
        .env_remove("ZIPINFOOPT");
    output(unzip, size_limit)
}

pub fn trade(swapped: (&Path, &Path), moved: (&Path, &Path), aside: &Path) -> io::Result<()> {
    let Err(refused) = swap(swapped.0, swapped.1) else {
        return Ok(());
    };
    let (new, place) = moved;
    fs::rename(place, aside).map_err(|error| {
        if refused.raw_os_error() == Some(NOT_PERMITTED) {
            refused
        } else {
            error
        }
    })?;
    if let Err(error) = fs::rename(new, place) {
        fs::rename(aside, place)?;
        return Err(error);
    }
    match fs::rename(aside, new) {
        Err(error) if !new.exists() => Err(error),
        _ => Ok(()),
    }
}

fn swap(a: &Path, b: &Path) -> io::Result<()> {
    unsafe extern "C" {
        fn renamex_np(from: *const c_char, to: *const c_char, flags: u32) -> c_int;
    }
    const RENAME_SWAP: u32 = 2;
    let a = CString::new(a.as_os_str().as_bytes())?;
    let b = CString::new(b.as_os_str().as_bytes())?;
    if unsafe { renamex_np(a.as_ptr(), b.as_ptr(), RENAME_SWAP) } == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}
