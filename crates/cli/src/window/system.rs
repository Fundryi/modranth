#[cfg(target_os = "linux")]
use crate::failure::Code;
use crate::failure::Failure;

use super::texts;

#[cfg(not(windows))]
pub fn leave_own_console() {}

#[cfg(target_os = "linux")]
pub fn apply_look(_ui: &super::ui::MainWindow) {}

#[cfg(not(windows))]
pub fn fit_screen(_ui: &super::ui::MainWindow) {}

#[cfg(not(target_os = "linux"))]
pub fn has_display() -> bool {
    true
}

#[cfg(target_os = "linux")]
pub fn has_display() -> bool {
    on_wayland() || is_set("DISPLAY")
}

#[cfg(not(target_os = "linux"))]
pub fn check_libraries() -> Result<(), Failure> {
    Ok(())
}

#[cfg(target_os = "linux")]
pub fn check_libraries() -> Result<(), Failure> {
    const FOR_X11: &std::ffi::CStr = c"libxkbcommon-x11.so.0";
    const RTLD_LAZY: std::ffi::c_int = 1;
    unsafe extern "C" {
        fn dlopen(file: *const std::ffi::c_char, mode: std::ffi::c_int) -> *mut std::ffi::c_void;
    }
    if on_wayland() || !unsafe { dlopen(FOR_X11.as_ptr(), RTLD_LAZY) }.is_null() {
        return Ok(());
    }
    Err(Failure::new(Code::Io, texts::MISSING_LIBRARY))
}

#[cfg(target_os = "linux")]
fn on_wayland() -> bool {
    is_set("WAYLAND_DISPLAY") || is_set("WAYLAND_SOCKET")
}

#[cfg(target_os = "linux")]
fn is_set(variable: &str) -> bool {
    std::env::var_os(variable).is_some_and(|value| !value.is_empty())
}

pub fn tell(message: &str) {
    rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title(texts::PRODUCT)
        .set_description(message)
        .show();
}

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::apply_look;

#[cfg(windows)]
pub use windows::{apply_look, fit_screen, leave_own_console};

#[cfg(windows)]
mod windows {
    use std::ffi::c_void;
    use std::ptr;

    use slint::{Color, ComponentHandle, PhysicalPosition, PhysicalSize};
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Gdi::{
        COLOR_BTNFACE, COLOR_BTNTEXT, COLOR_HIGHLIGHT, COLOR_HIGHLIGHTTEXT, COLOR_WINDOW,
        COLOR_WINDOWTEXT, GetSysColor, SYS_COLOR_INDEX,
    };
    use windows_sys::Win32::System::Console::{FreeConsole, GetConsoleWindow};
    use windows_sys::Win32::UI::Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW};
    use windows_sys::Win32::UI::HiDpi::{AdjustWindowRectExForDpi, GetDpiForSystem};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SPI_GETCLIENTAREAANIMATION, SPI_GETHIGHCONTRAST, SPI_GETWORKAREA, SW_HIDE,
        SYSTEM_PARAMETERS_INFO_ACTION, ShowWindow, SystemParametersInfoW, WS_OVERLAPPEDWINDOW,
    };

    use super::super::ui::{Colors, MainWindow, Theme};
    use crate::platform;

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
        ui.window()
            .set_size(PhysicalSize::new(width as u32, height as u32));
        ui.window().set_position(PhysicalPosition::new(
            screen.left + (screen.right - screen.left - frame_width - width as i32) / 2,
            screen.top + (screen.bottom - screen.top - frame_height - height as i32) / 2,
        ));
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
            raised: system_color(COLOR_BTNFACE),
            raised_hover: system_color(COLOR_BTNFACE),
            line: system_color(COLOR_BTNTEXT),
            text,
            soft_text: text,
            accent: highlight,
            accent_hover: highlight,
            on_accent: system_color(COLOR_HIGHLIGHTTEXT),
            ring: text,
            good: text,
            careful: text,
            bad: text,
        }
    }

    fn system_color(index: SYS_COLOR_INDEX) -> Color {
        let [red, green, blue, _] = unsafe { GetSysColor(index) }.to_le_bytes();
        Color::from_rgb_u8(red, green, blue)
    }
}
