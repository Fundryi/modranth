#[cfg(not(windows))]
pub use other::{apply_look, fit_screen, leave_own_console, pick_app, use_sharp_icon};

#[cfg(windows)]
pub use windows::{apply_look, fit_screen, leave_own_console, pick_app, use_sharp_icon};

#[cfg(not(windows))]
mod other {
    use std::path::PathBuf;

    use slint::ComponentHandle;
    use slint::winit_030::WinitWindowAccessor;

    use super::super::texts;
    use super::super::ui::{MainWindow, Theme};
    use crate::failure::{Code, Failure};
    use crate::platform;

    const PANELS_AND_TITLE: f32 = 80.0;

    pub fn leave_own_console() {}

    pub fn apply_look(ui: &MainWindow) {
        let animations = platform::hidden_command("gsettings")
            .args(["get", "org.gnome.desktop.interface", "enable-animations"])
            .output();
        let still = animations.is_ok_and(|answer| answer.stdout.starts_with(b"false"));
        ui.global::<Theme>().set_motion(!still);
    }

    pub fn use_sharp_icon(_ui: &MainWindow) {}

    pub fn fit_screen(ui: &MainWindow) {
        let ui = ui.clone_strong();
        let _ = slint::spawn_local(async move {
            let Ok(window) = ui.window().winit_window().await else {
                return;
            };
            let monitor = window
                .current_monitor()
                .or_else(|| window.available_monitors().next());
            let Some(screen) = monitor.map(|monitor| monitor.size()) else {
                return;
            };
            let scale = ui.window().scale_factor();
            let theme = ui.global::<Theme>();
            let width = screen.width as f32 / scale;
            let height = screen.height as f32 / scale - PANELS_AND_TITLE;
            theme.set_window_width(theme.get_window_width().min(width).max(1.0));
            theme.set_window_height(theme.get_window_height().min(height).max(1.0));
        });
    }

    pub fn pick_app() -> Result<Option<PathBuf>, Failure> {
        let dialogs: [(&str, &[&str]); 2] = [
            ("zenity", &["--file-selection", texts::PICK_TITLE_OPTION]),
            ("kdialog", &["--getopenfilename"]),
        ];
        for (program, options) in dialogs {
            if let Ok(answer) = platform::hidden_command(program).args(options).output() {
                let path = String::from_utf8_lossy(&answer.stdout)
                    .trim_end()
                    .to_owned();
                return Ok((answer.status.success() && !path.is_empty()).then(|| path.into()));
            }
        }
        Err(Failure::new(Code::Io, texts::NO_FILE_DIALOG))
    }
}

#[cfg(windows)]
mod windows {
    use std::ffi::{OsString, c_void};
    use std::os::windows::ffi::OsStringExt;
    use std::path::{Path, PathBuf};
    use std::ptr;

    use slint::winit_030::WinitWindowAccessor;
    use slint::winit_030::winit::dpi::PhysicalSize;
    use slint::winit_030::winit::platform::windows::{IconExtWindows, WindowExtWindows};
    use slint::winit_030::winit::window::Icon;
    use slint::{Color, ComponentHandle, PhysicalPosition};
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Gdi::{
        COLOR_BTNFACE, COLOR_BTNTEXT, COLOR_HIGHLIGHT, COLOR_HIGHLIGHTTEXT, COLOR_WINDOW,
        COLOR_WINDOWTEXT, GetSysColor, SYS_COLOR_INDEX,
    };
    use windows_sys::Win32::System::Console::{FreeConsole, GetConsoleWindow};
    use windows_sys::Win32::UI::Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW};
    use windows_sys::Win32::UI::Controls::Dialogs::{
        GetOpenFileNameW, OFN_FILEMUSTEXIST, OFN_HIDEREADONLY, OFN_NOCHANGEDIR, OPENFILENAMEW,
    };
    use windows_sys::Win32::UI::HiDpi::{
        AdjustWindowRectExForDpi, GetDpiForSystem, GetSystemMetricsForDpi,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SM_CXICON, SM_CXSMICON, SPI_GETCLIENTAREAANIMATION, SPI_GETHIGHCONTRAST, SPI_GETWORKAREA,
        SW_HIDE, SYSTEM_PARAMETERS_INFO_ACTION, ShowWindow, SystemParametersInfoW,
        WS_OVERLAPPEDWINDOW,
    };

    use super::super::texts;
    use super::super::ui::{Colors, MainWindow, Theme};
    use crate::failure::Failure;
    use crate::platform;

    const ICON_RESOURCE: u16 = 1;

    pub fn leave_own_console() {
        if platform::has_own_window() {
            unsafe {
                ShowWindow(GetConsoleWindow(), SW_HIDE);
                FreeConsole();
            }
        }
    }

    pub fn apply_look(ui: &MainWindow) {
        let theme = ui.global::<Theme>();
        let mut animations = 1i32;
        read_setting(SPI_GETCLIENTAREAANIMATION, 0, &mut animations);
        theme.set_motion(animations != 0);

        let size = size_of::<HIGHCONTRASTW>() as u32;
        let mut contrast = HIGHCONTRASTW {
            cbSize: size,
            dwFlags: 0,
            lpszDefaultScheme: ptr::null_mut(),
        };
        read_setting(SPI_GETHIGHCONTRAST, size, &mut contrast);
        if contrast.dwFlags & HCF_HIGHCONTRASTON != 0 {
            theme.set_contrast(contrast_colors());
            theme.set_high_contrast(true);
        }
    }

    pub fn use_sharp_icon(ui: &MainWindow) {
        let ui = ui.clone_strong();
        let _ = slint::spawn_local(async move {
            let Ok(window) = ui.window().winit_window().await else {
                return;
            };
            let dpi = (window.scale_factor() * 96.0) as u32;
            let icon = |metric| {
                let side = unsafe { GetSystemMetricsForDpi(metric, dpi) } as u32;
                Icon::from_resource(ICON_RESOURCE, Some(PhysicalSize::new(side, side))).ok()
            };
            window.set_window_icon(icon(SM_CXSMICON));
            window.set_taskbar_icon(icon(SM_CXICON));
        });
    }

    pub fn fit_screen(ui: &MainWindow) {
        let mut screen = RECT::default();
        let mut frame = RECT::default();
        read_setting(SPI_GETWORKAREA, 0, &mut screen);
        let dpi = unsafe { GetDpiForSystem() };
        unsafe { AdjustWindowRectExForDpi(&mut frame, WS_OVERLAPPEDWINDOW, 0, 0, dpi) };

        let scale = dpi as f32 / 96.0;
        let theme = ui.global::<Theme>();
        let free = |from: i32, to: i32, frame: i32| (to - from - frame).max(1) as f32;
        let frame_width = frame.right - frame.left;
        let frame_height = frame.bottom - frame.top;
        let width =
            (theme.get_window_width() * scale).min(free(screen.left, screen.right, frame_width));
        let height =
            (theme.get_window_height() * scale).min(free(screen.top, screen.bottom, frame_height));
        theme.set_window_width(width / scale);
        theme.set_window_height(height / scale);
        ui.window().set_position(PhysicalPosition::new(
            screen.left + (screen.right - screen.left - frame_width - width as i32) / 2,
            screen.top + (screen.bottom - screen.top - frame_height - height as i32) / 2,
        ));
    }

    pub fn pick_app() -> Result<Option<PathBuf>, Failure> {
        let title: Vec<u16> = texts::PICK_TITLE.encode_utf16().chain(Some(0)).collect();
        let filter: Vec<u16> = "Modrinth App.exe\0*.exe\0\0".encode_utf16().collect();
        let mut file = [0u16; 1024];
        let mut dialog = OPENFILENAMEW {
            lStructSize: size_of::<OPENFILENAMEW>() as u32,
            lpstrFilter: filter.as_ptr(),
            lpstrFile: file.as_mut_ptr(),
            nMaxFile: file.len() as u32,
            lpstrTitle: title.as_ptr(),
            Flags: OFN_FILEMUSTEXIST | OFN_HIDEREADONLY | OFN_NOCHANGEDIR,
            ..Default::default()
        };
        if unsafe { GetOpenFileNameW(&mut dialog) } == 0 {
            return Ok(None);
        }
        let length = file.iter().position(|&letter| letter == 0).unwrap_or(0);
        let program = PathBuf::from(OsString::from_wide(&file[..length]));
        Ok(program.parent().map(Path::to_path_buf))
    }

    fn read_setting<T>(setting: SYSTEM_PARAMETERS_INFO_ACTION, size: u32, value: &mut T) {
        unsafe {
            SystemParametersInfoW(setting, size, ptr::from_mut(value).cast::<c_void>(), 0);
        }
    }

    fn contrast_colors() -> Colors {
        let text = system_color(COLOR_WINDOWTEXT);
        let highlight = system_color(COLOR_HIGHLIGHT);
        Colors {
            ground: system_color(COLOR_WINDOW),
            stage: system_color(COLOR_WINDOW),
            raised: system_color(COLOR_BTNFACE),
            line: system_color(COLOR_BTNTEXT),
            text,
            soft_text: text,
            accent: highlight,
            accent_hover: highlight,
            on_accent: system_color(COLOR_HIGHLIGHTTEXT),
            ring: text,
        }
    }

    fn system_color(index: SYS_COLOR_INDEX) -> Color {
        let [red, green, blue, _] = unsafe { GetSysColor(index) }.to_le_bytes();
        Color::from_rgb_u8(red, green, blue)
    }
}
