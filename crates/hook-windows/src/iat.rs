use std::sync::atomic::{AtomicUsize, Ordering};

use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Memory::{PAGE_PROTECTION_FLAGS, PAGE_READWRITE, VirtualProtect};

pub struct Patch {
    pub original: usize,
    pub slots: usize,
}

const ORDINAL_FLAG: usize = 1 << (usize::BITS - 1);
#[cfg(target_pointer_width = "64")]
const OPTIONAL_MAGIC: u16 = 0x20b;
#[cfg(target_pointer_width = "32")]
const OPTIONAL_MAGIC: u16 = 0x10b;
#[cfg(target_pointer_width = "64")]
const DATA_DIRECTORIES: usize = 112;
#[cfg(target_pointer_width = "32")]
const DATA_DIRECTORIES: usize = 96;

unsafe fn read_u16(base: *const u8, offset: usize) -> u16 {
    unsafe { base.add(offset).cast::<u16>().read_unaligned() }
}

unsafe fn read_u32(base: *const u8, offset: usize) -> u32 {
    unsafe { base.add(offset).cast::<u32>().read_unaligned() }
}

unsafe fn ascii_eq(ptr: *const u8, expected: &[u8], ignore_case: bool) -> bool {
    for (i, &e) in expected.iter().enumerate() {
        let c = unsafe { *ptr.add(i) };
        let same = if ignore_case {
            c.eq_ignore_ascii_case(&e)
        } else {
            c == e
        };
        if !same {
            return false;
        }
    }
    unsafe { *ptr.add(expected.len()) == 0 }
}

pub unsafe fn hook_exe_get_proc_address(
    replacement: usize,
    original: &AtomicUsize,
) -> Result<Patch, &'static str> {
    unsafe {
        let base = GetModuleHandleW(std::ptr::null()) as *const u8;
        if base.is_null() {
            return Err("no exe module");
        }
        if read_u16(base, 0) != 0x5a4d {
            return Err("bad dos signature");
        }
        let nt = read_u32(base, 0x3c) as usize;
        if read_u32(base, nt) != 0x4550 {
            return Err("bad nt signature");
        }
        let opt = nt + 24;
        if read_u16(base, opt) != OPTIONAL_MAGIC {
            return Err("unexpected optional header magic");
        }
        let import_rva = read_u32(base, opt + DATA_DIRECTORIES + 8) as usize;
        let import_size = read_u32(base, opt + DATA_DIRECTORIES + 12) as usize;
        if import_rva == 0 || import_size == 0 {
            return Err("no import directory");
        }

        let mut slots = 0usize;
        let mut descriptor = base.add(import_rva);
        loop {
            let ilt = read_u32(descriptor, 0) as usize;
            let name = read_u32(descriptor, 12) as usize;
            let iat = read_u32(descriptor, 16) as usize;
            if name == 0 && iat == 0 {
                break;
            }
            if ilt != 0 && ascii_eq(base.add(name), b"kernel32.dll", true) {
                let mut i = 0usize;
                loop {
                    let entry = base.add(ilt).cast::<usize>().add(i).read_unaligned();
                    if entry == 0 {
                        break;
                    }
                    if entry & ORDINAL_FLAG == 0
                        && ascii_eq(base.add(entry + 2), b"GetProcAddress", false)
                    {
                        let slot = base.add(iat).cast::<usize>().add(i) as *mut usize;
                        if patch_slot(slot, replacement, original) {
                            slots += 1;
                        }
                    }
                    i += 1;
                }
            }
            descriptor = descriptor.add(20);
        }

        match original.load(Ordering::Acquire) {
            0 => Err("GetProcAddress not imported by name from kernel32.dll"),
            orig if slots == 0 => Err(if orig == replacement {
                "already hooked"
            } else {
                "VirtualProtect failed"
            }),
            orig => Ok(Patch {
                original: orig,
                slots,
            }),
        }
    }
}

unsafe fn patch_slot(slot: *mut usize, replacement: usize, original: &AtomicUsize) -> bool {
    unsafe {
        let slot_atomic = AtomicUsize::from_ptr(slot);
        let current = slot_atomic.load(Ordering::Acquire);
        if current == 0 || current == replacement {
            return false;
        }
        if let Err(saved) =
            original.compare_exchange(0, current, Ordering::AcqRel, Ordering::Acquire)
            && saved != current
        {
            return false;
        }
        let mut old: PAGE_PROTECTION_FLAGS = 0;
        let size = size_of::<usize>();
        if VirtualProtect(slot.cast(), size, PAGE_READWRITE, &mut old) == 0 {
            return false;
        }
        slot_atomic.store(replacement, Ordering::Release);
        let mut ignored: PAGE_PROTECTION_FLAGS = 0;
        VirtualProtect(slot.cast(), size, old, &mut ignored);
        true
    }
}
