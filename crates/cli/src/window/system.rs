#[cfg(not(windows))]
pub fn leave_own_console() {}

#[cfg(not(windows))]
pub fn apply_look(_ui: &super::ui::MainWindow) {}

#[cfg(windows)]
pub use windows::{apply_look, leave_own_console};

#[cfg(windows)]
mod windows {
    use std::ffi::c_void;
    use std::ptr;

    use slint::{Color, ComponentHandle};
    use windows_sys::Win32::Graphics::Gdi::{
        COLOR_BTNFACE, COLOR_BTNTEXT, COLOR_HIGHLIGHT, COLOR_HIGHLIGHTTEXT, COLOR_WINDOW,
        COLOR_WINDOWTEXT, GetSysColor, SYS_COLOR_INDEX,
    };
    use windows_sys::Win32::System::Console::{FreeConsole, GetConsoleWindow};
    use windows_sys::Win32::UI::Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SPI_GETCLIENTAREAANIMATION, SPI_GETHIGHCONTRAST, SW_HIDE, SYSTEM_PARAMETERS_INFO_ACTION,
        ShowWindow, SystemParametersInfoW,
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
