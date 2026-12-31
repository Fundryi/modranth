use std::ffi::c_void;
use std::path::Path;
use std::ptr::null_mut;

use hook_core::{Cards, Choice, GraphicsQuestion};
use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
use windows_sys::Win32::System::LibraryLoader::{LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW};
use windows_sys::Win32::System::Registry::{
    HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ, RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW,
};
use windows_sys::core::{GUID, HRESULT};

use crate::hook::{original_get_proc_address, wide_to_string};
use crate::messages::{run_script, wide};
use crate::{com, log};

const CHOICES_KEY: &str = r"Software\Microsoft\DirectX\UserGpuPreferences";
const CHOICE_FIELD: &str = "GpuPreference=";
const VALUE_LIMIT: usize = 2048;
const JAVA_PROGRAMS: [&str; 2] = ["javaw.exe", "java.exe"];

const IID_FACTORY6: GUID = GUID::from_u128(0xc1b6694f_ff09_44a9_b03c_77900a0a1d17);
const IID_ADAPTER1: GUID = GUID::from_u128(0x29038f61_3839_4626_91fd_086879011a05);
const SLOT_ADAPTER_DESCRIPTION: usize = 10;
const SLOT_FACTORY_BY_PREFERENCE: usize = 29;
const SAVING: u32 = 1;
const STRONG: u32 = 2;
const IS_SOFTWARE: u32 = 2;

type CreateFactoryFn = unsafe extern "system" fn(*const GUID, *mut *mut c_void) -> HRESULT;
type ByPreferenceFn =
    unsafe extern "system" fn(*mut c_void, u32, u32, *const GUID, *mut *mut c_void) -> HRESULT;
type DescriptionFn = unsafe extern "system" fn(*mut c_void, *mut Description) -> HRESULT;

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

impl Drop for Com {
    fn drop(&mut self) {
        unsafe { com::release(self.0) };
    }
}

pub unsafe fn heard(webview: *mut c_void, question: &GraphicsQuestion<'_>) {
    let program = question.program_name().filter(|name| is_java(name));
    let cards = program.as_ref().and_then(|_| cards());
    if let (Some(program), Some(_), Some(choice)) = (&program, &cards, question.choose) {
        log::step(&match choose(program, choice) {
            Ok(()) => format!("graphics choice={}", choice.name()),
            Err(error) => format!("graphics choice failed: {error}"),
        });
    }
    let choice = program.map_or(Choice::None, |program| chosen(&program));
    unsafe { run_script(webview, &question.answer(cards.as_ref(), choice)) };
}

fn is_java(name: &str) -> bool {
    let path = Path::new(name);
    name.get(1..3) == Some(r":\")
        && path.file_name().is_some_and(|file| {
            JAVA_PROGRAMS
                .iter()
                .any(|java| file.eq_ignore_ascii_case(java))
        })
        && path.is_file()
}

fn read(program: &str) -> Result<String, u32> {
    let mut text = [0u16; VALUE_LIMIT];
    let mut size = size_of_val(&text) as u32;
    match unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            wide(CHOICES_KEY).as_ptr(),
            wide(program).as_ptr(),
            RRF_RT_REG_SZ,
            null_mut(),
            text.as_mut_ptr().cast(),
            &mut size,
        )
    } {
        ERROR_SUCCESS => Ok(wide_to_string(text.as_ptr())),
        ERROR_FILE_NOT_FOUND => Ok(String::new()),
        error => Err(error),
    }
}

fn chosen(program: &str) -> Choice {
    read(program).map_or(Choice::Other, |value| {
        value
            .split(';')
            .find_map(|field| field.strip_prefix(CHOICE_FIELD))
            .map_or(Choice::None, Choice::from_name)
    })
}

fn choose(program: &str, choice: Choice) -> Result<(), u32> {
    let old = read(program)?;
    let mut fields: Vec<String> = old
        .split(';')
        .filter(|field| !field.is_empty() && !field.starts_with(CHOICE_FIELD))
        .map(str::to_owned)
        .collect();
    if choice != Choice::None {
        fields.push(format!("{CHOICE_FIELD}{}", choice.name()));
    }
    let key = wide(CHOICES_KEY);
    let name = wide(program);
    let result = if fields.is_empty() {
        unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr()) }
    } else {
        let value = wide(fields.join(";") + ";");
        unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                name.as_ptr(),
                REG_SZ,
                value.as_ptr().cast(),
                size_of_val(value.as_slice()) as u32,
            )
        }
    };
    match result {
        ERROR_SUCCESS | ERROR_FILE_NOT_FOUND => Ok(()),
        error => Err(error),
    }
}

fn cards() -> Option<Cards> {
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
        let create = original_get_proc_address(dxgi, c"CreateDXGIFactory1".as_ptr().cast());
        if create == 0 {
            return None;
        }
        let create: CreateFactoryFn = std::mem::transmute(create);
        let mut factory = null_mut();
        (create(&IID_FACTORY6, &mut factory) >= 0 && !factory.is_null()).then_some(Com(factory))
    }
}

unsafe fn first(factory: &Com, preference: u32) -> Option<Description> {
    unsafe {
        let find: ByPreferenceFn =
            std::mem::transmute(com::slot(factory.0, SLOT_FACTORY_BY_PREFERENCE));
        let mut adapter = null_mut();
        if find(factory.0, 0, preference, &IID_ADAPTER1, &mut adapter) < 0 || adapter.is_null() {
            return None;
        }
        let adapter = Com(adapter);
        let describe: DescriptionFn =
            std::mem::transmute(com::slot(adapter.0, SLOT_ADAPTER_DESCRIPTION));
        let mut description: Description = std::mem::zeroed();
        (describe(adapter.0, &mut description) >= 0 && description.flags & IS_SOFTWARE == 0)
            .then_some(description)
    }
}
