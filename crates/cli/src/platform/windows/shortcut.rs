use std::ffi::c_void;
use std::fs;
use std::io;
use std::mem::zeroed;
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};

use windows_sys::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoCreateInstance,
    CoInitializeEx, CoTaskMemFree, CoUninitialize, STGM_READ,
};
use windows_sys::Win32::UI::Shell::{
    FOLDERID_Programs, KF_FLAG_DONT_VERIFY, SEE_MASK_FLAG_NO_UI, SEE_MASK_NOASYNC,
    SHELLEXECUTEINFOW, SHGetKnownFolderPath, ShellExecuteExW, ShellLink as CLSID_SHELL_LINK,
};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
use windows_sys::core::{GUID, HRESULT};

use super::{local_app_data, same_path, until_nul, wide};
use crate::commands::Action;
use crate::failure::{Code, Failure, IoContext};
use crate::files::remove_if_present;
use crate::platform::PROGRAM_FILE;
use crate::release::TEST_BUILD;

const FILE: &str = "Modranth.lnk";
const OWNER_MARK: &str = "Update, repair or uninstall Modranth";
const START_FOLDER: &str = "%USERPROFILE%";
const TEXT_LEN: usize = 1024;

const IID_SHELL_LINK: GUID = GUID::from_u128(0x000214f9_0000_0000_c000_000000000046);
const IID_PERSIST_FILE: GUID = GUID::from_u128(0x0000010b_0000_0000_c000_000000000046);

const QUERY_INTERFACE: usize = 0;
const RELEASE: usize = 2;
const LINK_GET_PATH: usize = 3;
const LINK_GET_DESCRIPTION: usize = 6;
const LINK_SET_DESCRIPTION: usize = 7;
const LINK_SET_WORKING_DIRECTORY: usize = 9;
const LINK_GET_ARGUMENTS: usize = 10;
const LINK_SET_PATH: usize = 20;
const FILE_LOAD: usize = 5;
const FILE_SAVE: usize = 6;

type QueryInterfaceFn =
    unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> HRESULT;
type ReleaseFn = unsafe extern "system" fn(*mut c_void) -> u32;
type GetPathFn = unsafe extern "system" fn(*mut c_void, *mut u16, i32, *mut c_void, u32) -> HRESULT;
type GetTextFn = unsafe extern "system" fn(*mut c_void, *mut u16, i32) -> HRESULT;
type SetTextFn = unsafe extern "system" fn(*mut c_void, *const u16) -> HRESULT;
type FileFn = unsafe extern "system" fn(*mut c_void, *const u16, u32) -> HRESULT;

pub enum Found {
    Absent,
    Ours { current: bool },
    Foreign,
}

impl Found {
    pub fn action(&self) -> Option<Action> {
        match self {
            Self::Absent => Some(Action::Place),
            Self::Ours { current: true } => Some(Action::Keep),
            Self::Ours { current: false } => Some(Action::Replace),
            Self::Foreign => None,
        }
    }
}

pub fn place() -> Result<PathBuf, Failure> {
    Ok(programs_folder()?.join(FILE))
}

fn programs_folder() -> Result<PathBuf, Failure> {
    let unknown = |error: io::Error| {
        Failure::new(
            Code::Io,
            format!("Cannot find the folder of the Start menu: {error}"),
        )
    };
    if TEST_BUILD {
        return local_app_data()
            .map(|folder| folder.join(r"modranth-cli-test\Programs"))
            .ok_or_else(|| unknown(io::ErrorKind::NotFound.into()));
    }
    let mut text = null_mut();
    unsafe {
        let result = SHGetKnownFolderPath(
            &FOLDERID_Programs,
            KF_FLAG_DONT_VERIFY as u32,
            null_mut(),
            &mut text,
        );
        let folder = succeeded(result).map(|()| {
            let len = (0..).take_while(|&i| *text.add(i) != 0).count();
            PathBuf::from(until_nul(std::slice::from_raw_parts(text, len)))
        });
        CoTaskMemFree(text.cast());
        folder.map_err(unknown)
    }
}

pub fn find(path: &Path, home: &Path) -> Result<Found, Failure> {
    match path.symlink_metadata() {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Found::Absent),
        found => found.at("read", path)?,
    };
    let link = ShellLink::new().at("read", path)?;
    if link.load(path).is_err()
        || !link
            .text(LINK_GET_DESCRIPTION)
            .eq_ignore_ascii_case(OWNER_MARK)
    {
        return Ok(Found::Foreign);
    }
    let current = same_path(&link.target(), &home.join(PROGRAM_FILE))
        && link.text(LINK_GET_ARGUMENTS).is_empty();
    Ok(Found::Ours { current })
}

pub fn write(path: &Path, home: &Path) -> Result<(), Failure> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).at("create", folder)?;
    }
    save(path, &home.join(PROGRAM_FILE))
        .inspect_err(|_| {
            let _ = remove_if_present(path);
        })
        .at("write", path)
}

fn save(path: &Path, program: &Path) -> io::Result<()> {
    let link = ShellLink::new()?;
    link.set(LINK_SET_PATH, program)?;
    link.set(LINK_SET_DESCRIPTION, Path::new(OWNER_MARK))?;
    link.set(LINK_SET_WORKING_DIRECTORY, Path::new(START_FOLDER))?;
    link.save(path)
}

fn succeeded(result: HRESULT) -> io::Result<()> {
    if result < 0 {
        return Err(io::Error::from_raw_os_error(result));
    }
    Ok(())
}

struct Apartment {
    entered: bool,
}

impl Apartment {
    fn enter() -> Self {
        let mode = (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32;
        Self {
            entered: unsafe { CoInitializeEx(null(), mode) } >= 0,
        }
    }
}

impl Drop for Apartment {
    fn drop(&mut self) {
        if self.entered {
            unsafe { CoUninitialize() };
        }
    }
}

pub fn double_click(program: &Path) -> io::Result<()> {
    let _apartment = Apartment::enter();
    let file = wide(program);
    let folder = program.parent().map(wide);
    let started = unsafe {
        ShellExecuteExW(&mut SHELLEXECUTEINFOW {
            cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
            lpFile: file.as_ptr(),
            lpDirectory: folder.as_ref().map_or(null(), |folder| folder.as_ptr()),
            nShow: SW_SHOWNORMAL,
            ..zeroed()
        })
    };
    if started == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

struct Object(*mut c_void);

impl Object {
    unsafe fn method<F: Copy>(&self, slot: usize) -> F {
        const { assert!(size_of::<F>() == size_of::<usize>()) };
        unsafe {
            let table = *self.0.cast::<*const usize>();
            std::mem::transmute_copy(&*table.add(slot))
        }
    }
}

impl Drop for Object {
    fn drop(&mut self) {
        unsafe { self.method::<ReleaseFn>(RELEASE)(self.0) };
    }
}

struct ShellLink {
    link: Object,
    file: Object,
    _apartment: Apartment,
}

impl ShellLink {
    fn new() -> io::Result<Self> {
        let apartment = Apartment::enter();
        let mut link = null_mut();
        succeeded(unsafe {
            CoCreateInstance(
                &CLSID_SHELL_LINK,
                null_mut(),
                CLSCTX_INPROC_SERVER,
                &IID_SHELL_LINK,
                &mut link,
            )
        })?;
        let link = Object(link);
        let mut file = null_mut();
        succeeded(unsafe {
            link.method::<QueryInterfaceFn>(QUERY_INTERFACE)(link.0, &IID_PERSIST_FILE, &mut file)
        })?;
        Ok(Self {
            link,
            file: Object(file),
            _apartment: apartment,
        })
    }

    fn load(&self, path: &Path) -> io::Result<()> {
        succeeded(unsafe {
            self.file.method::<FileFn>(FILE_LOAD)(self.file.0, wide(path).as_ptr(), STGM_READ)
        })
    }

    fn save(&self, path: &Path) -> io::Result<()> {
        succeeded(unsafe {
            self.file.method::<FileFn>(FILE_SAVE)(self.file.0, wide(path).as_ptr(), 0)
        })
    }

    fn set(&self, slot: usize, text: &Path) -> io::Result<()> {
        succeeded(unsafe { self.link.method::<SetTextFn>(slot)(self.link.0, wide(text).as_ptr()) })
    }

    fn text(&self, slot: usize) -> String {
        let mut text = [0u16; TEXT_LEN];
        unsafe {
            self.link.method::<GetTextFn>(slot)(self.link.0, text.as_mut_ptr(), TEXT_LEN as i32)
        };
        until_nul(&text).to_string_lossy().into_owned()
    }

    fn target(&self) -> PathBuf {
        let mut text = [0u16; TEXT_LEN];
        unsafe {
            self.link.method::<GetPathFn>(LINK_GET_PATH)(
                self.link.0,
                text.as_mut_ptr(),
                TEXT_LEN as i32,
                null_mut(),
                0,
            )
        };
        PathBuf::from(until_nul(&text))
    }
}
