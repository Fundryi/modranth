use std::ffi::{OsStr, c_void};
use std::mem::{size_of_val, transmute, zeroed};
use std::os::windows::ffi::OsStrExt;
use std::path::{Component, Path, Prefix};
use std::ptr::null_mut;

use serde_json::{Value, json};
use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
use windows_sys::Win32::System::LibraryLoader::{
    GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW,
};
use windows_sys::Win32::System::Registry::{
    HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ, RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW,
};
use windows_sys::core::{GUID, HRESULT};

use super::Cards;

const CHOICES_KEY: &str = r"Software\Microsoft\DirectX\UserGpuPreferences";
const CHOICE_FIELD: &str = "GpuPreference=";
const ONE_CARD_FIELD: &str = "SpecificAdapter=";
const STRONG_CHOICE: &str = "2";
const OWN_CHOICE: &str = "own";
const VALUE_LIMIT: usize = 4096;
const JAVA_PROGRAMS: [&str; 2] = ["javaw.exe", "java.exe"];
const JAVA_LIBRARIES: [&str; 3] = ["server", "client", "j9vm"];
const LOCAL_DRIVES: [u32; 3] = [2, 3, 6];

const IID_FACTORY6: GUID = GUID::from_u128(0xc1b6694f_ff09_44a9_b03c_77900a0a1d17);
const IID_ADAPTER1: GUID = GUID::from_u128(0x29038f61_3839_4626_91fd_086879011a05);
const SLOT_RELEASE: usize = 2;
const SLOT_ADAPTER_DESCRIPTION: usize = 10;
const SLOT_FACTORY_BY_PREFERENCE: usize = 29;
const SAVING: u32 = 1;
const STRONG: u32 = 2;
const IS_SOFTWARE: u32 = 2;

type CreateFactoryFn = unsafe extern "system" fn(*const GUID, *mut *mut c_void) -> HRESULT;
type ByPreferenceFn =
    unsafe extern "system" fn(*mut c_void, u32, u32, *const GUID, *mut *mut c_void) -> HRESULT;
type DescriptionFn = unsafe extern "system" fn(*mut c_void, *mut Description) -> HRESULT;
type ReleaseFn = unsafe extern "system" fn(*mut c_void) -> u32;

#[repr(C)]
struct Description {
    name: [u16; 128],
    vendor: u32,
    device: u32,
    subsystem: u32,
    revision: u32,
    memory: [usize; 3],
    luid: [u32; 2],
    flags: u32,
}

struct Com(*mut c_void);

impl Com {
    unsafe fn slot(&self, index: usize) -> Option<usize> {
        unsafe {
            let table = *(self.0 as *const *const usize);
            (!table.is_null())
                .then(|| *table.add(index))
                .filter(|&function| function != 0)
        }
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        unsafe {
            if let Some(release) = self.slot(SLOT_RELEASE) {
                transmute::<usize, ReleaseFn>(release)(self.0);
            }
        }
    }
}

pub fn answer(question: &Value, cards: Value) -> Value {
    let Some(asked) = question["program"].as_str() else {
        return json!({"cards": cards});
    };
    let Some(program) = real_java(asked) else {
        return json!({"cards": cards, "choice": OWN_CHOICE});
    };
    let before = read(&program);
    let is_done = match (question["choose"].as_str(), &before) {
        (Some("strong"), Ok(now)) => choose_strong(&program, now.as_deref()),
        (Some("back"), Ok(now)) => take_back(
            &program,
            now.as_deref(),
            question["before"].as_str(),
            question["after"].as_str(),
        ),
        _ => Ok(()),
    };
    let now = read(&program);
    json!({
        "cards": cards,
        "program": program,
        "choice": now.as_ref().map_or(OWN_CHOICE, |now| choice_of(now.as_deref())),
        "value": now.ok().flatten(),
        "before": before.ok().flatten(),
        "failed": is_done.err(),
    })
}

fn choose_strong(program: &str, now: Option<&str>) -> Result<(), u32> {
    match choice_of(now) {
        OWN_CHOICE | STRONG_CHOICE => Ok(()),
        _ => write(program, with_choice(now, Some(STRONG_CHOICE)).as_deref()),
    }
}

fn take_back(
    program: &str,
    now: Option<&str>,
    before: Option<&str>,
    after: Option<&str>,
) -> Result<(), u32> {
    if choice_of(now) != STRONG_CHOICE {
        return Ok(());
    }
    let old = match choice_of(before) {
        choice @ ("0" | "1") => Some(choice),
        "none" => None,
        _ => return write(program, with_choice(now, None).as_deref()),
    };
    if after.is_some() && now == after && others(before).eq(others(after)) {
        return write(program, before);
    }
    write(program, with_choice(now, old).as_deref())
}

pub fn choice_of(value: Option<&str>) -> &'static str {
    let fields = || value.unwrap_or_default().split(';');
    let mut choices = fields().filter_map(|field| field.strip_prefix(CHOICE_FIELD));
    if fields().any(|field| field.starts_with(ONE_CARD_FIELD)) {
        return OWN_CHOICE;
    }
    match (choices.next(), choices.next()) {
        (None, _) => "none",
        (Some("0"), None) => "0",
        (Some("1"), None) => "1",
        (Some(STRONG_CHOICE), None) => STRONG_CHOICE,
        _ => OWN_CHOICE,
    }
}

fn others(value: Option<&str>) -> impl Iterator<Item = &str> {
    value
        .unwrap_or_default()
        .split(';')
        .filter(|field| !field.is_empty() && !field.starts_with(CHOICE_FIELD))
}

pub fn with_choice(value: Option<&str>, choice: Option<&str>) -> Option<String> {
    let value = value.unwrap_or_default();
    let field = choice.map(|choice| format!("{CHOICE_FIELD}{choice}"));
    let is_there = value
        .split(';')
        .any(|field| field.starts_with(CHOICE_FIELD));
    if let (Some(field), false) = (&field, is_there) {
        let gap = if value.is_empty() || value.ends_with(';') {
            ""
        } else {
            ";"
        };
        return Some(format!("{value}{gap}{field};"));
    }
    let left: Vec<&str> = value
        .split(';')
        .filter_map(|old| {
            if old.starts_with(CHOICE_FIELD) {
                field.as_deref()
            } else {
                Some(old)
            }
        })
        .collect();
    let left = left.join(";");
    (!left.chars().all(|sign| sign == ';')).then_some(left)
}

pub fn real_java(asked: &str) -> Option<String> {
    let path = Path::new(asked);
    if path.components().any(|part| part == Component::ParentDir) || !is_on_local_drive(path) {
        return None;
    }
    let mut real = path.canonicalize().ok()?;
    if real.is_dir() {
        real = real.join(JAVA_PROGRAMS[0]).canonicalize().ok()?;
    }
    let is_java = is_on_local_drive(&real)
        && real.is_file()
        && real.file_name().is_some_and(|name| {
            JAVA_PROGRAMS
                .iter()
                .any(|java| name.eq_ignore_ascii_case(java))
        })
        && real.parent().is_some_and(|folder| {
            let of_the_kit = folder.with_file_name("jre").join("bin");
            JAVA_LIBRARIES.iter().any(|library| {
                [folder, &of_the_kit]
                    .iter()
                    .any(|place| place.join(library).join("jvm.dll").is_file())
            })
        });
    let name = real.to_str()?;
    is_java.then(|| name.strip_prefix(r"\\?\").unwrap_or(name).to_owned())
}

fn is_on_local_drive(path: &Path) -> bool {
    let mut parts = path.components();
    let Some(Component::Prefix(prefix)) = parts.next() else {
        return false;
    };
    let (Prefix::Disk(letter) | Prefix::VerbatimDisk(letter)) = prefix.kind() else {
        return false;
    };
    let drive = wide(format!("{}:\\", char::from(letter)));
    parts.next() == Some(Component::RootDir)
        && LOCAL_DRIVES.contains(&unsafe { GetDriveTypeW(drive.as_ptr()) })
}

fn wide(text: impl AsRef<OsStr>) -> Vec<u16> {
    text.as_ref().encode_wide().chain(Some(0)).collect()
}

fn read(program: &str) -> Result<Option<String>, u32> {
    let mut text = vec![0u16; VALUE_LIMIT];
    let mut size = size_of_val(text.as_slice()) as u32;
    let result = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            wide(CHOICES_KEY).as_ptr(),
            wide(program).as_ptr(),
            RRF_RT_REG_SZ,
            null_mut(),
            text.as_mut_ptr().cast(),
            &mut size,
        )
    };
    match result {
        ERROR_SUCCESS => {
            let end = text.iter().position(|&unit| unit == 0).unwrap_or(0);
            String::from_utf16(&text[..end]).map(Some).map_err(|_| 0)
        }
        ERROR_FILE_NOT_FOUND => Ok(None),
        error => Err(error),
    }
}

fn write(program: &str, value: Option<&str>) -> Result<(), u32> {
    let (key, name) = (wide(CHOICES_KEY), wide(program));
    let result = match value.map(wide) {
        None => unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr()) },
        Some(value) => unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                name.as_ptr(),
                REG_SZ,
                value.as_ptr().cast(),
                size_of_val(value.as_slice()) as u32,
            )
        },
    };
    match result {
        ERROR_SUCCESS => Ok(()),
        error => Err(error),
    }
}

pub fn cards() -> Option<Cards> {
    let factory = unsafe { factory() }?;
    let strong = unsafe { first(&factory, STRONG) }?;
    let weak = unsafe { first(&factory, SAVING) }?;
    let is_same = (strong.vendor, strong.device) == (weak.vendor, weak.device);
    (!is_same).then(|| Cards {
        strong: name_of(&strong),
        weak: name_of(&weak),
        way: "windows",
    })
}

fn name_of(card: &Description) -> String {
    let end = card.name.iter().position(|&unit| unit == 0);
    String::from_utf16_lossy(&card.name[..end.unwrap_or(card.name.len())])
}

unsafe fn factory() -> Option<Com> {
    unsafe {
        let dxgi = LoadLibraryExW(
            wide("dxgi.dll").as_ptr(),
            null_mut(),
            LOAD_LIBRARY_SEARCH_SYSTEM32,
        );
        if dxgi.is_null() {
            return None;
        }
        let create = GetProcAddress(dxgi, c"CreateDXGIFactory1".as_ptr().cast())?;
        let create: CreateFactoryFn = transmute(create);
        let mut factory = null_mut();
        (create(&IID_FACTORY6, &mut factory) >= 0 && !factory.is_null()).then_some(Com(factory))
    }
}

unsafe fn first(factory: &Com, preference: u32) -> Option<Description> {
    unsafe {
        let find: ByPreferenceFn = transmute(factory.slot(SLOT_FACTORY_BY_PREFERENCE)?);
        let mut adapter = null_mut();
        if find(factory.0, 0, preference, &IID_ADAPTER1, &mut adapter) < 0 || adapter.is_null() {
            return None;
        }
        let adapter = Com(adapter);
        let describe: DescriptionFn = transmute(adapter.slot(SLOT_ADAPTER_DESCRIPTION)?);
        let mut description: Description = zeroed();
        (describe(adapter.0, &mut description) >= 0 && description.flags & IS_SOFTWARE == 0)
            .then_some(description)
    }
}
