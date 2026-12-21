use std::ffi::c_void;
use std::mem::{size_of, zeroed};
use std::ptr::{null, null_mut};

use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, HMODULE, HWND, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, MODULEENTRY32W, Module32FirstW, Module32NextW, TH32CS_SNAPMODULE,
};
use windows_sys::Win32::System::LibraryLoader::{GetModuleHandleW, GetProcAddress};
use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
use windows_sys::Win32::System::Threading::GetCurrentProcess;
use windows_sys::Win32::UI::WindowsAndMessaging::GetDesktopWindow;
use windows_sys::core::BOOL;

const CANDIDATES: [&str; 8] = [
    "powrprof", "psapi", "userenv", "pdh", "dwmapi", "iphlpapi", "bcrypt", "crypt32",
];
const CURRENT_PROCESS_TOKEN: HANDLE = -4isize as HANDLE;

#[link(name = "psapi", kind = "raw-dylib")]
unsafe extern "system" {
    fn GetModuleFileNameExW(process: HANDLE, module: HMODULE, name: *mut u16, size: u32) -> u32;
    fn GetProcessMemoryInfo(process: HANDLE, counters: *mut c_void, cb: u32) -> BOOL;
}

#[link(name = "bcrypt", kind = "raw-dylib")]
unsafe extern "system" {
    fn BCryptGenRandom(alg: *mut c_void, buffer: *mut u8, len: u32, flags: u32) -> i32;
}

#[link(name = "userenv", kind = "raw-dylib")]
unsafe extern "system" {
    fn GetUserProfileDirectoryW(token: HANDLE, dir: *mut u16, size: *mut u32) -> BOOL;
    fn DeriveAppContainerSidFromAppContainerName(name: *const u16, sid: *mut *mut c_void) -> i32;
}

#[link(name = "advapi32", kind = "raw-dylib")]
unsafe extern "system" {
    fn FreeSid(sid: *mut c_void) -> *mut c_void;
}

#[link(name = "dwmapi", kind = "raw-dylib")]
unsafe extern "system" {
    fn DwmGetWindowAttribute(hwnd: HWND, attr: u32, value: *mut c_void, size: u32) -> i32;
}

#[link(name = "powrprof", kind = "raw-dylib")]
unsafe extern "system" {
    fn CallNtPowerInformation(
        level: i32,
        input: *const c_void,
        input_len: u32,
        output: *mut c_void,
        output_len: u32,
    ) -> i32;
}

#[link(name = "pdh", kind = "raw-dylib")]
unsafe extern "system" {
    fn PdhOpenQueryW(source: *const u16, user: usize, query: *mut isize) -> u32;
    fn PdhCloseQuery(query: isize) -> u32;
}

#[link(name = "iphlpapi", kind = "raw-dylib")]
unsafe extern "system" {
    fn GetAdaptersAddresses(
        family: u32,
        flags: u32,
        reserved: *mut c_void,
        addresses: *mut c_void,
        size: *mut u32,
    ) -> u32;
}

#[link(name = "crypt32", kind = "raw-dylib")]
unsafe extern "system" {
    fn CertOpenStore(
        provider: *const u8,
        encoding: u32,
        prov: usize,
        flags: u32,
        para: *const c_void,
    ) -> *mut c_void;
    fn CertCloseStore(store: *mut c_void, flags: u32) -> BOOL;
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

fn calls() {
    unsafe {
        let process = GetCurrentProcess();
        let mut name = [0u16; 512];
        let n = GetModuleFileNameExW(process, null_mut(), name.as_mut_ptr(), name.len() as u32);
        println!("psapi GetModuleFileNameExW ok={}", n > 0);
        let mut counters = [0u64; 9];
        counters[0] = 72;
        let ok = GetProcessMemoryInfo(process, counters.as_mut_ptr().cast(), 72);
        println!("psapi GetProcessMemoryInfo ok={}", ok != 0);

        let mut random = [0u8; 16];
        let status = BCryptGenRandom(null_mut(), random.as_mut_ptr(), 16, 2);
        println!("bcrypt BCryptGenRandom status={status:#x}");

        let mut size = 512u32;
        let ok = GetUserProfileDirectoryW(CURRENT_PROCESS_TOKEN, name.as_mut_ptr(), &mut size);
        println!("userenv GetUserProfileDirectoryW ok={}", ok != 0);
        let mut sid = null_mut();
        let hr =
            DeriveAppContainerSidFromAppContainerName(wide("modranth.proto").as_ptr(), &mut sid);
        println!("userenv DeriveAppContainerSidFromAppContainerName hr={hr:#x}");
        if !sid.is_null() {
            FreeSid(sid);
        }

        let mut rect = [0i32; 4];
        let hr = DwmGetWindowAttribute(GetDesktopWindow(), 9, rect.as_mut_ptr().cast(), 16);
        println!("dwmapi DwmGetWindowAttribute hr={hr:#x}");

        let mut battery = [0u8; 32];
        let status = CallNtPowerInformation(5, null(), 0, battery.as_mut_ptr().cast(), 32);
        println!("powrprof CallNtPowerInformation status={status:#x}");

        let mut query = 0isize;
        let status = PdhOpenQueryW(null(), 0, &mut query);
        println!("pdh PdhOpenQueryW status={status:#x}");
        if status == 0 {
            println!("pdh PdhCloseQuery status={:#x}", PdhCloseQuery(query));
        }

        let mut size = 0u32;
        let status = GetAdaptersAddresses(0, 0, null_mut(), null_mut(), &mut size);
        println!("iphlpapi GetAdaptersAddresses status={status}");

        let store = CertOpenStore(2 as *const u8, 0, 0, 0, null());
        println!("crypt32 CertOpenStore ok={}", !store.is_null());
        if !store.is_null() {
            println!(
                "crypt32 CertCloseStore ok={}",
                CertCloseStore(store, 0) != 0
            );
        }
    }
}

fn system_dir() -> String {
    let mut buf = [0u16; 260];
    let n = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), buf.len() as u32) } as usize;
    String::from_utf16_lossy(&buf[..n])
}

fn ordinal_check() -> bool {
    let system = system_dir();
    let mut all_match = true;
    for candidate in CANDIDATES {
        unsafe {
            let by_name = GetModuleHandleW(wide(&format!("{candidate}.dll")).as_ptr());
            let real = GetModuleHandleW(wide(&format!(r"{system}\{candidate}.dll")).as_ptr());
            if by_name.is_null() || real.is_null() {
                println!("check {candidate}: module missing");
                all_match = false;
                continue;
            }
            let (mut resolved, mut mismatched) = (0, 0);
            for ordinal in 1usize..=4096 {
                let a = GetProcAddress(by_name, ordinal as *const u8).map(|f| f as usize);
                let b = GetProcAddress(real, ordinal as *const u8).map(|f| f as usize);
                if b.is_some() {
                    resolved += 1;
                }
                if a != b {
                    mismatched += 1;
                }
            }
            let proxied = by_name != real;
            println!(
                "check {candidate}: proxied={proxied} ordinals={resolved} mismatched={mismatched}"
            );
            all_match &= mismatched == 0;
        }
    }
    all_match
}

fn modules() {
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            println!("modules: snapshot failed");
            return;
        }
        let mut entry: MODULEENTRY32W = zeroed();
        entry.dwSize = size_of::<MODULEENTRY32W>() as u32;
        let mut more = Module32FirstW(snapshot, &mut entry) != 0;
        while more {
            let len = entry.szExePath.iter().position(|&c| c == 0).unwrap_or(0);
            let path = String::from_utf16_lossy(&entry.szExePath[..len]);
            let base = path.rsplit('\\').next().unwrap_or("").to_ascii_lowercase();
            if CANDIDATES.iter().any(|c| base == format!("{c}.dll")) {
                println!("module {path}");
            }
            more = Module32NextW(snapshot, &mut entry) != 0;
        }
        CloseHandle(snapshot);
    }
}

pub fn run() -> i32 {
    calls();
    let ok = ordinal_check();
    modules();
    if ok { 0 } else { 1 }
}
