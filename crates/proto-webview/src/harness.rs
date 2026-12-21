use std::borrow::Cow;
use std::ffi::c_void;
use std::mem::{size_of, zeroed};
use std::ptr::{null, null_mut};
use std::time::Duration;

use tao::event::{Event, StartCause};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Window, WindowBuilder};
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, MODULEENTRY32W, Module32FirstW, Module32NextW, TH32CS_SNAPMODULE,
};
use windows_sys::Win32::System::LibraryLoader::{
    FindResourceW, LOAD_LIBRARY_AS_DATAFILE, LOAD_LIBRARY_AS_IMAGE_RESOURCE, LoadLibraryExW,
    LoadResource, LockResource, SizeofResource,
};
use wry::http::{Request, Response};
use wry::{WebContext, WebView, WebViewBuilder};

const CANDIDATES: [&str; 3] = ["pdh", "powrprof", "bcrypt"];
const TIMEOUT: Duration = Duration::from_secs(30);

#[link(name = "pdh", kind = "raw-dylib")]
unsafe extern "system" {
    fn PdhOpenQueryW(source: *const u16, user: usize, query: *mut isize) -> u32;
    fn PdhCloseQuery(query: isize) -> u32;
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

#[link(name = "bcrypt", kind = "raw-dylib")]
unsafe extern "system" {
    fn BCryptGenRandom(alg: *mut c_void, buffer: *mut u8, len: u32, flags: u32) -> i32;
}

const HARNESS_INIT: &str = r#"window.__harnessInit = {
  probeSeen: typeof window.__modranthProbe !== 'undefined',
  ipcType: typeof window.ipc,
  at: performance.now()
};
if (!window.__TAURI_INTERNALS__) {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: { plugins: {} } });
}"#;

const PAGE: &str = r#"<!doctype html><html><head><meta charset="utf-8"><script>
(function () {
  var p = window.__modranthProbe;
  var n = Number(sessionStorage.getItem('n') || '0') + 1;
  sessionStorage.setItem('n', String(n));
  var r = {
    label: new URLSearchParams(location.search).get('label'),
    load: n,
    href: location.href,
    pageScriptAt: performance.now(),
    probeAtPageScript: !!p,
    harnessInit: window.__harnessInit || null
  };
  var o = {};
  o.__VUE_I18N_SYMBOL__ = 'sym';
  r.i18nOwnProperty = Object.prototype.hasOwnProperty.call(o, '__VUE_I18N_SYMBOL__');
  r.i18nPrototypeClean = !Object.prototype.hasOwnProperty.call(Object.prototype, '__VUE_I18N_SYMBOL__');
  r.localStorageProbe = localStorage.getItem('modranth:probe');
  localStorage.removeItem('modranth:probe');
  fetch('http://ipc.localhost/' + encodeURIComponent('plugin:ads|init_ads_window'), { method: 'POST', body: '{}' })
    .then(function (x) { return x.text(); })
    .then(function (t) { r.ipcAnswer = t; }, function (e) { r.ipcAnswer = 'error ' + e; })
    .then(function () {
      r.probe = window.__modranthProbe ? JSON.parse(JSON.stringify(window.__modranthProbe)) : null;
      window.ipc.postMessage(JSON.stringify(r));
    });
})();
</script></head><body>proto</body></html>"#;

pub enum UserEvent {
    Report(String),
}

fn page(_id: wry::WebViewId, _request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .header("Content-Type", "text/html")
        .body(Cow::Borrowed(PAGE.as_bytes()))
        .unwrap_or_else(|_| Response::new(Cow::Borrowed(&[])))
}

fn ipc(_id: wry::WebViewId, _request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .header("Content-Type", "text/plain")
        .header("Access-Control-Allow-Origin", "*")
        .body(Cow::Borrowed(&b"ipc-ok"[..]))
        .unwrap_or_else(|_| Response::new(Cow::Borrowed(&[])))
}

fn touch_candidates() {
    unsafe {
        let mut query = 0isize;
        if PdhOpenQueryW(null(), 0, &mut query) == 0 {
            PdhCloseQuery(query);
        }
        let mut battery = [0u8; 32];
        CallNtPowerInformation(5, null(), 0, battery.as_mut_ptr().cast(), 32);
        let mut random = [0u8; 4];
        BCryptGenRandom(null_mut(), random.as_mut_ptr(), 4, 2);
    }
}

fn version_check() {
    let Some(path) = std::env::var_os("MODRANTH_VERSION_CHECK") else {
        return;
    };
    let wide: Vec<u16> = path
        .to_string_lossy()
        .encode_utf16()
        .chain(Some(0))
        .collect();
    let version = unsafe {
        let module = LoadLibraryExW(
            wide.as_ptr(),
            null_mut(),
            LOAD_LIBRARY_AS_DATAFILE | LOAD_LIBRARY_AS_IMAGE_RESOURCE,
        );
        if module.is_null() {
            None
        } else {
            let resource = FindResourceW(
                module,
                std::ptr::without_provenance(1),
                std::ptr::without_provenance(16),
            );
            let size = SizeofResource(module, resource) as usize;
            let data = LockResource(LoadResource(module, resource)) as *const u8;
            (!resource.is_null() && !data.is_null() && size > 0)
                .then(|| hook_core::fixed_product_version(std::slice::from_raw_parts(data, size)))
        }
    };
    println!("version_check {version:?}");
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
            if CANDIDATES.iter().any(|c| base == format!("{c}.dll"))
                || base == "embeddedbrowserwebview.dll"
            {
                println!("module {path}");
            }
            more = Module32NextW(snapshot, &mut entry) != 0;
        }
        CloseHandle(snapshot);
    }
}

fn finish(code: i32) -> ! {
    modules();
    std::process::exit(code);
}

fn build_webview(
    window: &Window,
    context: &mut WebContext,
    label: &str,
    proxy: tao::event_loop::EventLoopProxy<UserEvent>,
) -> wry::Result<WebView> {
    WebViewBuilder::new_with_web_context(context)
        .with_visible(false)
        .with_initialization_script(HARNESS_INIT)
        .with_custom_protocol("tauri".into(), page)
        .with_custom_protocol("ipc".into(), ipc)
        .with_ipc_handler(move |request: Request<String>| {
            let _ = proxy.send_event(UserEvent::Report(request.into_body()));
        })
        .with_url(format!("http://tauri.localhost/?label={label}"))
        .build(window)
}

fn hidden_window(
    event_loop: &tao::event_loop::EventLoopWindowTarget<UserEvent>,
    title: &str,
) -> Option<Window> {
    WindowBuilder::new()
        .with_title(title)
        .with_visible(false)
        .with_focused(false)
        .build(event_loop)
        .ok()
}

pub fn run() {
    std::thread::spawn(|| {
        std::thread::sleep(TIMEOUT);
        println!("timeout after {}s", TIMEOUT.as_secs());
        finish(3);
    });

    touch_candidates();
    version_check();
    println!(
        "pid {} args {:?}",
        std::process::id(),
        std::env::args().skip(1).collect::<Vec<_>>()
    );

    let data_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("wv2data")));
    let mut context = WebContext::new(data_dir);
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let mut windows: Vec<Window> = Vec::new();
    let mut webviews: Vec<WebView> = Vec::new();
    let mut reports = 0usize;
    let legacy = std::env::args().any(|a| a == crate::legacy::SWITCH);

    event_loop.run(move |event, target, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::NewEvents(StartCause::Init) => {
                let Some(window) = hidden_window(target, "proto main") else {
                    println!("error: window");
                    finish(4);
                };
                match build_webview(&window, &mut context, "main", proxy.clone()) {
                    Ok(webview) => webviews.push(webview),
                    Err(e) => {
                        println!("error: webview main: {e}");
                        finish(4);
                    }
                }
                windows.push(window);
            }
            Event::UserEvent(UserEvent::Report(report)) => {
                reports += 1;
                println!("report {report}");
                match reports {
                    1 => {
                        if let Some(main) = webviews.first()
                            && let Err(e) = main.reload()
                        {
                            println!("error: reload: {e}");
                            finish(4);
                        }
                    }
                    2 => {
                        let Some(window) = hidden_window(target, "proto second") else {
                            println!("error: window");
                            finish(4);
                        };
                        match build_webview(&window, &mut context, "second", proxy.clone()) {
                            Ok(webview) => webviews.push(webview),
                            Err(e) => {
                                println!("error: webview second: {e}");
                                finish(4);
                            }
                        }
                        windows.push(window);
                    }
                    3 if legacy => {
                        let Some(window) = hidden_window(target, "proto legacy") else {
                            println!("error: window");
                            finish(4);
                        };
                        let started = webviews
                            .first()
                            .is_some_and(|main| crate::legacy::start(main, &window, proxy.clone()));
                        if !started {
                            println!("error: legacy controller");
                            finish(4);
                        }
                        windows.push(window);
                    }
                    _ => finish(0),
                }
            }
            _ => {}
        }
    });
}
