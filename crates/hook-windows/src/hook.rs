use std::ffi::c_void;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU32, AtomicUsize, Ordering};

use hook_core::guard;
use windows_sys::Win32::Foundation::{E_FAIL, S_OK};
use windows_sys::Win32::System::LibraryLoader::{
    FindResourceW, GetModuleFileNameW, GetModuleHandleW, LoadResource, LockResource, SizeofResource,
};
use windows_sys::core::HRESULT;

use crate::com::{self, Handler, HandlerVtbl};
use crate::{log, messages};

pub static ORIG_GET_PROC_ADDRESS: AtomicUsize = AtomicUsize::new(0);
static ORIG_CREATE_ENV: AtomicUsize = AtomicUsize::new(0);
static ORIG_CREATE_CONTROLLER: AtomicUsize = AtomicUsize::new(0);
static ORIG_CREATE_CONTROLLER_WITH_OPTIONS: AtomicUsize = AtomicUsize::new(0);
static CONTROLLER_CALL_DEPTH: AtomicU32 = AtomicU32::new(0);
static SOURCE: OnceLock<Option<String>> = OnceLock::new();
static SCRIPT: OnceLock<Option<Vec<u16>>> = OnceLock::new();

const CREATE_ENV_EXPORT: &[u8] = b"CreateWebViewEnvironmentWithOptionsInternal\0";
const RUNTIME_DLL: &str = "embeddedbrowserwebview.dll";
const RT_VERSION: usize = 16;

type GetProcAddressFn = unsafe extern "system" fn(*mut c_void, *const u8) -> usize;
type CreateEnvFn =
    unsafe extern "system" fn(usize, usize, *const u16, *mut c_void, *mut c_void) -> HRESULT;
type CreateControllerFn = unsafe extern "system" fn(*mut c_void, usize, *mut c_void) -> HRESULT;
type CreateControllerWithOptionsFn =
    unsafe extern "system" fn(*mut c_void, usize, *mut c_void, *mut c_void) -> HRESULT;
type GetCoreWebView2Fn = unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> HRESULT;
type AddScriptFn = unsafe extern "system" fn(*mut c_void, *const u16, *mut c_void) -> HRESULT;

static ENV_HANDLER_VTBL: HandlerVtbl = HandlerVtbl::new(env_completed_invoke);
static CONTROLLER_HANDLER_VTBL: HandlerVtbl = HandlerVtbl::new(controller_completed_invoke);
static ADD_SCRIPT_HANDLER_VTBL: HandlerVtbl = HandlerVtbl::new(add_script_completed_invoke);

pub fn wide_to_string(p: *const u16) -> String {
    if p.is_null() {
        return String::new();
    }
    unsafe {
        let len = (0..).take_while(|&i| *p.add(i) != 0).count();
        String::from_utf16_lossy(std::slice::from_raw_parts(p, len))
    }
}

unsafe fn name_matches(name: *const u8, expected: &[u8]) -> bool {
    for (i, &e) in expected.iter().enumerate() {
        if unsafe { *name.add(i) } != e {
            return false;
        }
    }
    true
}

fn module_path(module: *mut c_void) -> String {
    let mut buf = [0u16; 1024];
    let n = unsafe { GetModuleFileNameW(module, buf.as_mut_ptr(), buf.len() as u32) } as usize;
    String::from_utf16_lossy(buf.get(..n).unwrap_or_default())
}

pub unsafe fn original_get_proc_address(module: *mut c_void, name: *const u8) -> usize {
    match ORIG_GET_PROC_ADDRESS.load(Ordering::Acquire) {
        0 => 0,
        f => unsafe { std::mem::transmute::<usize, GetProcAddressFn>(f)(module, name) },
    }
}

pub unsafe extern "system" fn hook_get_proc_address(module: *mut c_void, name: *const u8) -> usize {
    unsafe {
        let real = original_get_proc_address(module, name);
        if real == 0 || (name as usize) <= 0xffff || !name_matches(name, CREATE_ENV_EXPORT) {
            return real;
        }
        let path = module_path(module);
        if !path.to_ascii_lowercase().ends_with(RUNTIME_DLL) {
            log::step(&format!("gpa_match skipped(module) mod=\"{path}\""));
            return real;
        }
        if let Err(prev) =
            ORIG_CREATE_ENV.compare_exchange(0, real, Ordering::AcqRel, Ordering::Acquire)
            && prev != real
        {
            log::step(&format!(
                "gpa_match skipped(mismatch saved={prev:#x} found={real:#x}) mod=\"{path}\""
            ));
            return real;
        }
        log::step(&format!(
            "gpa_match export=CreateWebViewEnvironmentWithOptionsInternal mod=\"{path}\" orig={real:#x}"
        ));
        hook_create_env_internal as *const () as usize
    }
}

unsafe extern "system" fn hook_create_env_internal(
    check_edge: usize,
    runtime_type: usize,
    user_data_folder: *const u16,
    options: *mut c_void,
    handler: *mut c_void,
) -> HRESULT {
    unsafe {
        let orig = ORIG_CREATE_ENV.load(Ordering::Acquire);
        if orig == 0 {
            return E_FAIL;
        }
        let orig: CreateEnvFn = std::mem::transmute(orig);
        log::step(&format!(
            "create_env_call runtime_type={}",
            runtime_type as u32
        ));
        if handler.is_null() {
            log::step("create_env skipped: no handler");
            return orig(check_edge, runtime_type, user_data_folder, options, handler);
        }
        if script().is_none() {
            guard::no_page();
            log::step("skipped: bundle missing");
            return orig(check_edge, runtime_type, user_data_folder, options, handler);
        }
        let wrapper = Handler::create(&ENV_HANDLER_VTBL, &com::IID_ENV_COMPLETED, handler);
        let hr = orig(check_edge, runtime_type, user_data_folder, options, wrapper);
        com::release(wrapper);
        if hr < 0 {
            log::step(&format!("create_env_call failed hr={:#010x}", hr as u32));
        }
        hr
    }
}

unsafe extern "system" fn env_completed_invoke(
    this: *mut c_void,
    hr: HRESULT,
    env: *mut c_void,
) -> HRESULT {
    unsafe {
        let env10 = (hr >= 0 && !env.is_null())
            .then(|| com::query_interface(env, &com::IID_ENVIRONMENT10))
            .flatten();
        if env10.is_none() {
            guard::no_page();
        }
        if let Some(env10) = env10 {
            let slot3 = com::patch_slot(
                env,
                com::SLOT_ENV_CREATE_CONTROLLER,
                hook_create_controller as *const () as usize,
                &ORIG_CREATE_CONTROLLER,
            );
            let slot21 = com::patch_slot(
                env10,
                com::SLOT_ENV10_CREATE_CONTROLLER_WITH_OPTIONS,
                hook_create_controller_with_options as *const () as usize,
                &ORIG_CREATE_CONTROLLER_WITH_OPTIONS,
            );
            com::release(env10);
            log::step(&format!(
                "env_ready hr={:#010x} env={env:p} patch_slot3={slot3} env10={env10:p} patch_slot21={slot21}",
                hr as u32
            ));
        } else if hr >= 0 && !env.is_null() {
            log::step(&format!(
                "env_ready hr={:#010x} env={env:p} skipped: no Environment10",
                hr as u32
            ));
        } else {
            log::step(&format!(
                "env_ready hr={:#010x} env={env:p} skipped: no environment",
                hr as u32
            ));
        }
        let inner = Handler::inner_of(this);
        if inner.is_null() {
            S_OK
        } else {
            com::invoke(inner, hr, env)
        }
    }
}

struct DepthGuard;

impl DepthGuard {
    fn enter() -> Option<Self> {
        (CONTROLLER_CALL_DEPTH.fetch_add(1, Ordering::AcqRel) == 0)
            .then_some(DepthGuard)
            .or_else(|| {
                CONTROLLER_CALL_DEPTH.fetch_sub(1, Ordering::AcqRel);
                None
            })
    }
}

impl Drop for DepthGuard {
    fn drop(&mut self) {
        CONTROLLER_CALL_DEPTH.fetch_sub(1, Ordering::AcqRel);
    }
}

unsafe extern "system" fn hook_create_controller(
    this: *mut c_void,
    hwnd: usize,
    handler: *mut c_void,
) -> HRESULT {
    unsafe {
        let orig = ORIG_CREATE_CONTROLLER.load(Ordering::Acquire);
        if orig == 0 {
            return E_FAIL;
        }
        let orig: CreateControllerFn = std::mem::transmute(orig);
        let Some(_guard) = DepthGuard::enter().filter(|_| !handler.is_null()) else {
            return orig(this, hwnd, handler);
        };
        log::step("create_ctrl");
        let wrapper = Handler::create(
            &CONTROLLER_HANDLER_VTBL,
            &com::IID_CONTROLLER_COMPLETED,
            handler,
        );
        let hr = orig(this, hwnd, wrapper);
        com::release(wrapper);
        hr
    }
}

unsafe extern "system" fn hook_create_controller_with_options(
    this: *mut c_void,
    hwnd: usize,
    options: *mut c_void,
    handler: *mut c_void,
) -> HRESULT {
    unsafe {
        let orig = ORIG_CREATE_CONTROLLER_WITH_OPTIONS.load(Ordering::Acquire);
        if orig == 0 {
            return E_FAIL;
        }
        let orig: CreateControllerWithOptionsFn = std::mem::transmute(orig);
        let Some(_guard) = DepthGuard::enter().filter(|_| !handler.is_null()) else {
            return orig(this, hwnd, options, handler);
        };
        log::step("create_ctrl_with_opts");
        let wrapper = Handler::create(
            &CONTROLLER_HANDLER_VTBL,
            &com::IID_CONTROLLER_COMPLETED,
            handler,
        );
        let hr = orig(this, hwnd, options, wrapper);
        com::release(wrapper);
        hr
    }
}

unsafe fn add_script(controller: *mut c_void) -> String {
    unsafe {
        let Some(script) = script() else {
            return "skipped: bundle missing".to_owned();
        };
        let get_webview = com::slot(controller, com::SLOT_CONTROLLER_CORE_WEBVIEW2);
        if get_webview == 0 {
            return "skipped: no CoreWebView2 slot".to_owned();
        }
        let get_webview: GetCoreWebView2Fn = std::mem::transmute(get_webview);
        let mut webview = std::ptr::null_mut();
        let hr = get_webview(controller, &mut webview);
        if hr < 0 || webview.is_null() {
            return format!("skipped: CoreWebView2 hr={:#010x}", hr as u32);
        }
        messages::listen(webview);
        let add = com::slot(webview, com::SLOT_WEBVIEW_ADD_SCRIPT);
        let result = if add == 0 {
            format!("webview={webview:p} skipped: no AddScript slot")
        } else {
            let add: AddScriptFn = std::mem::transmute(add);
            let done = Handler::create(
                &ADD_SCRIPT_HANDLER_VTBL,
                &com::IID_ADD_SCRIPT_COMPLETED,
                std::ptr::null_mut(),
            );
            let hr = add(webview, script.as_ptr(), done);
            com::release(done);
            format!(
                "webview={webview:p} add_script_call_hr={:#010x} script_u16_len={}",
                hr as u32,
                script.len().saturating_sub(1)
            )
        };
        com::release(webview);
        result
    }
}

unsafe extern "system" fn controller_completed_invoke(
    this: *mut c_void,
    hr: HRESULT,
    controller: *mut c_void,
) -> HRESULT {
    unsafe {
        let detail = if hr >= 0 && !controller.is_null() {
            add_script(controller)
        } else {
            "skipped: no controller".to_owned()
        };
        if detail.contains("skipped") {
            guard::no_page();
        }
        log::step(&format!(
            "ctrl_ready hr={:#010x} ctrl={controller:p} {detail}",
            hr as u32
        ));
        let inner = Handler::inner_of(this);
        if inner.is_null() {
            S_OK
        } else {
            com::invoke(inner, hr, controller)
        }
    }
}

unsafe extern "system" fn add_script_completed_invoke(
    _this: *mut c_void,
    hr: HRESULT,
    id: *mut c_void,
) -> HRESULT {
    log::step(&format!(
        "add_script_done hr={:#010x} script_id=\"{}\"",
        hr as u32,
        wide_to_string(id as *const u16)
    ));
    S_OK
}

fn script() -> Option<&'static [u16]> {
    SCRIPT.get_or_init(load_script).as_deref()
}

pub fn source() -> Option<&'static str> {
    SOURCE.get_or_init(load_source).as_deref()
}

fn load_source() -> Option<String> {
    let source = std::fs::read(log::folder()?.join(hook_core::BUNDLE_FILE)).ok()?;
    let source = String::from_utf8_lossy(&source).into_owned();
    if !hook_core::is_for_hook(&source, env!("CARGO_PKG_VERSION")) {
        log::step("script skipped: it belongs to another version of Modranth");
        return None;
    }
    Some(source)
}

fn load_script() -> Option<Vec<u16>> {
    let folder = log::folder()?;
    guard::begin(Some(&folder));
    let source = source()?;
    let app_version = app_version();
    let facts = hook_core::facts_json(
        env!("CARGO_PKG_VERSION"),
        app_version.as_deref(),
        "windows",
        Some(hook_core::auto_update_is_on(&folder)),
        hook_core::read_preset(&folder),
        Some((
            hook_core::ai_is_on(&folder),
            &folder.join(hook_core::PROGRAM_FILE),
        )),
    );
    let wrapped = hook_core::wrap_script(source, &facts)?;
    log::step(&format!(
        "script_loaded bytes={} app_version={}",
        source.len(),
        app_version.as_deref().unwrap_or("null")
    ));
    Some(wrapped.encode_utf16().chain(Some(0)).collect())
}

fn app_version() -> Option<String> {
    unsafe {
        let exe = GetModuleHandleW(std::ptr::null());
        let resource = FindResourceW(
            exe,
            std::ptr::without_provenance(1),
            std::ptr::without_provenance(RT_VERSION),
        );
        if resource.is_null() {
            return None;
        }
        let size = SizeofResource(exe, resource) as usize;
        let data = LockResource(LoadResource(exe, resource)) as *const u8;
        if data.is_null() || size == 0 {
            return None;
        }
        hook_core::fixed_product_version(std::slice::from_raw_parts(data, size))
    }
}
