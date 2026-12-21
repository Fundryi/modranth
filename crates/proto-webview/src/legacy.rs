use std::cell::RefCell;

use tao::event_loop::EventLoopProxy;
use tao::platform::windows::WindowExtWindows;
use tao::window::Window;
use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2, ICoreWebView2Controller};
use webview2_com::{
    CreateCoreWebView2ControllerCompletedHandler, ExecuteScriptCompletedHandler,
    NavigationCompletedEventHandler,
};
use windows::Win32::Foundation::HWND;
use windows::core::HSTRING;
use wry::{WebView, WebViewExtWindows};

use crate::harness::UserEvent;

pub const SWITCH: &str = "--legacy-controller";

const PAGE: &str = "<!doctype html><html><body>legacy</body></html>";
const QUERY: &str = "({label:'legacy-slot3',load:1,probeAtPageScript:!!window.__modranthProbe,probe:window.__modranthProbe||null})";

thread_local! {
    static KEEP: RefCell<Vec<ICoreWebView2Controller>> = const { RefCell::new(Vec::new()) };
}

fn report(proxy: &EventLoopProxy<UserEvent>, text: String) {
    let _ = proxy.send_event(UserEvent::Report(text));
}

fn on_controller(
    controller: Option<ICoreWebView2Controller>,
    proxy: EventLoopProxy<UserEvent>,
) -> windows::core::Result<()> {
    let Some(controller) = controller else {
        report(
            &proxy,
            "{\"label\":\"legacy-slot3\",\"error\":\"no controller\"}".into(),
        );
        return Ok(());
    };
    let webview: ICoreWebView2 = unsafe { controller.CoreWebView2()? };
    KEEP.with(|k| k.borrow_mut().push(controller));
    let target = webview.clone();
    let done = NavigationCompletedEventHandler::create(Box::new(move |_, _| {
        let proxy = proxy.clone();
        let answer = ExecuteScriptCompletedHandler::create(Box::new(move |_, json| {
            report(&proxy, json);
            Ok(())
        }));
        unsafe { target.ExecuteScript(&HSTRING::from(QUERY), &answer) }
    }));
    let mut token = 0i64;
    unsafe {
        webview.add_NavigationCompleted(&done, &mut token)?;
        webview.NavigateToString(&HSTRING::from(PAGE))
    }
}

pub fn start(main: &WebView, window: &Window, proxy: EventLoopProxy<UserEvent>) -> bool {
    let env = main.environment();
    let handler =
        CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |hr, controller| {
            if let Err(e) = hr {
                report(
                    &proxy,
                    format!(
                        "{{\"label\":\"legacy-slot3\",\"error\":\"{:#x}\"}}",
                        e.code().0
                    ),
                );
                return Ok(());
            }
            on_controller(controller, proxy)
        }));
    let hwnd = HWND(window.hwnd() as *mut _);
    unsafe { env.CreateCoreWebView2Controller(hwnd, &handler) }.is_ok()
}
