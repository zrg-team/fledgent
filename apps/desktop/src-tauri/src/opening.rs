//! What the window shows until its page is drawn. The browser needs most of a second for that, nearly all
//! of it to start the graphics card, and Windows fills a window without colors with white. So the window
//! has the colors that the page had the last time, and on Windows the frame of the app, from the start.
use crate::data;
use serde::{Deserialize, Serialize};
#[cfg(windows)]
use std::sync::atomic::{AtomicBool, Ordering};
use std::{
    fs,
    path::PathBuf,
    sync::{LazyLock, Mutex, MutexGuard, PoisonError},
};
use tauri::{utils::config::WindowConfig, window::Color, Theme, WebviewWindow};

/// The frame around the page, and the page. Without others they are those of Graphite in `theme.css`.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default)]
struct Colors {
    nav: Color,
    bg: Color,
}
impl Default for Colors {
    fn default() -> Self {
        Self { nav: Color(0x15, 0x18, 0x19, 255), bg: Color(0x10, 0x12, 0x13, 255) }
    }
}
/// What the page has said about its theme.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(default)]
pub struct Look {
    /// None follows the system. Then both colors are known, because it can change while the app is closed.
    theme: Option<Theme>,
    dark: Colors,
    light: Colors,
}
impl Look {
    fn colors(&self, system: impl FnOnce() -> Theme) -> Colors {
        match self.theme.unwrap_or_else(system) {
            Theme::Light => self.light,
            _ => self.dark,
        }
    }
}

/// The look of the last page, also of the one before this start.
static LOOK: LazyLock<Mutex<Look>> = LazyLock::new(|| {
    let kept = file().and_then(|file| serde_json::from_slice(&fs::read(file).ok()?).ok());
    Mutex::new(kept.unwrap_or_default())
});
/// Whether a page has been drawn.
#[cfg(windows)]
static DRAWN: AtomicBool = AtomicBool::new(false);

fn look() -> MutexGuard<'static, Look> {
    LOOK.lock().unwrap_or_else(PoisonError::into_inner)
}
fn file() -> Option<PathBuf> {
    Some(data()?.join("window.json"))
}

/// Before Tauri makes the window.
pub fn dress(window: &mut WindowConfig) {
    let known = *look();
    window.theme = known.theme;
    window.background_color = Some(known.colors(system).nav);
    #[cfg(windows)]
    {
        // The page brings its own title bar. What is below it is as high as with that of the system.
        window.decorations = false;
        window.height += f64::from(frame::BAR);
        frame::paint();
    }
}

/// Once the window is there.
#[cfg(not(windows))]
pub fn settle(window: &WebviewWindow) {
    // Before, only Windows could be asked for the theme of the system.
    let colors = look().colors(|| window.theme().unwrap_or_else(|_| system()));
    let _ = window.set_background_color(Some(colors.nav));
}
#[cfg(not(windows))]
fn system() -> Theme {
    Theme::Dark
}
#[cfg(windows)]
use frame::system;

/// Once the window is there. A page that never comes must not take the window with it.
#[cfg(windows)]
pub fn settle(window: &WebviewWindow) {
    let (window, late) = (window.clone(), window.clone());
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(10));
        // Without a title bar, nobody could move or close it.
        let _ = window.run_on_main_thread(move || {
            if !DRAWN.load(Ordering::Relaxed) {
                frame::show(&late);
                let _ = late.set_decorations(true);
            }
        });
    });
}

/// The page is drawn, so it takes its place.
#[tauri::command]
pub fn drawn(window: WebviewWindow) {
    #[cfg(windows)]
    if !DRAWN.swap(true, Ordering::Relaxed) {
        frame::show(&window);
        // The page has its own title bar, and was only too slow when there is another one by now.
        let _ = window.set_decorations(false);
    }
    #[cfg(not(windows))]
    let _ = window;
}

/// The theme of the page, for this window and the next one.
#[tauri::command]
pub fn theme(window: WebviewWindow, look: Look) -> Result<(), String> {
    // Every page says it once more at its start. Only that of the system can have changed since then.
    if !keep(look) && look.theme.is_some() {
        return Ok(());
    }
    window.set_theme(look.theme).map_err(|e| e.to_string())?;
    let colors = look.colors(|| window.theme().unwrap_or_else(|_| system()));
    window.set_background_color(Some(colors.nav)).map_err(|e| e.to_string())
}
/// Whether it is another one than before.
fn keep(new: Look) -> bool {
    let mut known = look();
    if *known == new {
        return false;
    }
    *known = new;
    // Without the file, the next window only starts with the colors of Graphite.
    if let (Some(file), Ok(text)) = (file(), serde_json::to_string(&new)) {
        let _ = fs::write(file, text);
    }
    true
}

/// The frame of the app: the side panel, and the page as a sheet beside it. Windows itself paints it.
#[cfg(windows)]
mod frame {
    use super::{look, Color, Colors, Theme, WebviewWindow};
    use std::{cell::Cell, ptr::null_mut};
    use windows_sys::{
        w,
        Win32::{
            Foundation::{COLORREF, HWND, LPARAM, LRESULT, RECT, WPARAM},
            Graphics::Gdi::{
                BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreatePen, CreateSolidBrush,
                DeleteDC, DeleteObject, FillRect, RoundRect, SelectObject, HDC, PS_SOLID, SRCCOPY,
            },
            System::{
                Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD},
                Threading::GetCurrentThreadId,
            },
            UI::{
                HiDpi::GetDpiForWindow,
                Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
                WindowsAndMessaging::{
                    CallNextHookEx, GetClassNameW, GetClientRect, GetParent, SetWindowPos,
                    SetWindowsHookExW, UnhookWindowsHookEx, CBT_CREATEWNDW, HCBT_CREATEWND, HHOOK,
                    SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER, WH_CBT, WINDOWPOS, WM_ERASEBKGND,
                    WM_NCDESTROY, WM_WINDOWPOSCHANGING,
                },
            },
        },
    };

    // The measures of `shell.css`, compared in `tests/opening.test.mjs`.
    pub const BAR: f32 = 32.0;
    const SIDE: f32 = 236.0;
    const GAP: f32 = 8.0;
    const ROUND: f32 = 13.0;

    thread_local!(static HOOK: Cell<HHOOK> = const { Cell::new(null_mut()) });

    /// A window has to paint itself as soon as it is shown. That is inside of the call that makes it, which
    /// then waits for the browser. So this listens to both from their first message on.
    pub fn paint() {
        HOOK.set(unsafe {
            SetWindowsHookExW(WH_CBT, Some(made), null_mut(), GetCurrentThreadId())
        });
    }
    unsafe extern "system" fn made(code: i32, a: WPARAM, b: LPARAM) -> LRESULT {
        let window = a as HWND;
        if code == HCBT_CREATEWND as i32 {
            match class(window).as_str() {
                "Tauri Window" => {
                    SetWindowSubclass(window, Some(ours), 0, 0);
                }
                "WRY_WEBVIEW" => {
                    let new = (*(b as *const CBT_CREATEWNDW)).lpcs;
                    (*new).y = (*new).cy;
                    SetWindowSubclass(window, Some(browser), 0, 0);
                    UnhookWindowsHookEx(HOOK.get());
                }
                // Hidden helpers.
                _ => {}
            }
        }
        CallNextHookEx(null_mut(), code, a, b)
    }
    fn class(window: HWND) -> String {
        let mut name = [0; 32];
        let long = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) };
        String::from_utf16_lossy(&name[..long as usize])
    }

    unsafe extern "system" fn ours(
        window: HWND,
        message: u32,
        a: WPARAM,
        b: LPARAM,
        _: usize,
        _: usize,
    ) -> LRESULT {
        match message {
            WM_ERASEBKGND => {
                draw(window, a as HDC);
                return 1;
            }
            WM_NCDESTROY => {
                RemoveWindowSubclass(window, Some(ours), 0);
            }
            _ => {}
        }
        DefSubclassProc(window, message, a, b)
    }
    /// Before its page is there, the browser draws empty ones. So it stays below the lower edge of our
    /// window, also when that gets another size. Hidden, it would stop drawing and lose the keyboard.
    unsafe extern "system" fn browser(
        window: HWND,
        message: u32,
        a: WPARAM,
        b: LPARAM,
        _: usize,
        _: usize,
    ) -> LRESULT {
        if message == WM_WINDOWPOSCHANGING {
            let mut all = RECT::default();
            GetClientRect(GetParent(window), &mut all);
            (*(b as *mut WINDOWPOS)).y = all.bottom;
        }
        DefSubclassProc(window, message, a, b)
    }
    /// The browser takes its place.
    pub fn show(window: &WebviewWindow) {
        let _ = window.with_webview(|view| unsafe {
            let (controller, mut own) = (view.controller(), Default::default());
            if controller.ParentWindow(&mut own).is_ok() {
                RemoveWindowSubclass(own.0, Some(browser), 0);
                let only = SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE;
                SetWindowPos(own.0, null_mut(), 0, 0, 0, 0, only);
                // Its menus open where it believes to be.
                let _ = controller.NotifyParentWindowPositionChanged();
            }
        });
    }

    /// First beside the window and then into it at once, because each single step could be seen.
    unsafe fn draw(window: HWND, to: HDC) {
        let mut all = RECT::default();
        GetClientRect(window, &mut all);
        let Colors { nav, bg } = look().colors(system);
        let scale = GetDpiForWindow(window) as f32 / 96.0;
        let (sheet, round) = (sheet(&all, scale), (2.0 * ROUND * scale) as i32);

        let picture = CreateCompatibleBitmap(to, all.right, all.bottom);
        let (frame, page) = (CreateSolidBrush(value(nav)), CreateSolidBrush(value(bg)));
        let line = CreatePen(PS_SOLID, scale as i32, value(hair(nav)));
        let on = CreateCompatibleDC(to);
        let before = [picture, page, line].map(|tool| SelectObject(on, tool));
        FillRect(on, &all, frame);
        RoundRect(on, sheet.left, sheet.top, sheet.right, sheet.bottom, round, round);
        BitBlt(to, 0, 0, all.right, all.bottom, on, 0, 0, SRCCOPY);
        for tool in before {
            SelectObject(on, tool);
        }
        DeleteDC(on);
        for used in [picture, frame, page, line] {
            DeleteObject(used);
        }
    }
    /// Where the page is, with the line around it.
    fn sheet(all: &RECT, scale: f32) -> RECT {
        let px = |n: f32| (n * scale).round() as i32;
        RECT {
            left: px(SIDE) - 1,
            top: px(BAR) - 1,
            right: all.right - px(GAP) + 1,
            bottom: all.bottom - px(GAP) + 1,
        }
    }
    /// `--hair` on this color.
    fn hair(Color(r, g, b, a): Color) -> Color {
        let veil = if r.max(g).max(b) < 128 { 255.0 } else { 0.0 };
        let mix = |c: u8| (f32::from(c) * 0.92 + veil * 0.08).round() as u8;
        Color(mix(r), mix(g), mix(b), a)
    }
    fn value(Color(r, g, b, _): Color) -> COLORREF {
        u32::from_le_bytes([r, g, b, 0])
    }

    pub fn system() -> Theme {
        let (mut light, mut size) = (1u32, 4u32);
        unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"),
                w!("AppsUseLightTheme"),
                RRF_RT_REG_DWORD,
                null_mut(),
                (&raw mut light).cast(),
                &mut size,
            );
        }
        if light == 0 {
            Theme::Dark
        } else {
            Theme::Light
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn the_page_lies_beside_the_panel_on_every_screen() {
            let at = |width, height, scale| {
                let all = RECT { left: 0, top: 0, right: width, bottom: height };
                let RECT { left, top, right, bottom } = sheet(&all, scale);
                [left, top, right, bottom]
            };
            assert_eq!(at(1260, 852, 1.0), [235, 31, 1253, 845]);
            assert_eq!(at(1575, 1065, 1.25), [294, 39, 1566, 1056]);
            assert_eq!(at(2520, 1704, 2.0), [471, 63, 2505, 1689]);
        }
        #[test]
        fn the_line_is_seen_on_dark_and_on_light() {
            assert_eq!(hair(Color(0x15, 0x18, 0x19, 255)), Color(40, 42, 43, 255));
            assert_eq!(hair(Color(0xf1, 0xf2, 0xf2, 255)), Color(222, 223, 223, 255));
            assert_eq!(value(Color(1, 2, 3, 255)), 0x030201);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{from_value, json};

    #[test]
    fn a_window_has_the_colors_that_the_page_had() {
        let paper = json!({ "nav": "#f1f2f2", "bg": "#f6f7f7" });
        let [nav, bg] = [Color(241, 242, 242, 255), Color(246, 247, 247, 255)];
        let said: Look = from_value(json!({ "theme": "light", "light": paper })).unwrap();
        assert_eq!(said.colors(|| Theme::Dark), Colors { nav, bg });
        // Graphite is known here, so the page has nothing to say about it.
        let both: Look = from_value(json!({ "theme": null, "dark": {}, "light": paper })).unwrap();
        assert_eq!(both.colors(|| Theme::Light), Colors { nav, bg });
        assert_eq!(both.colors(|| Theme::Dark), Colors::default());
        // It comes back from the file as it was.
        let kept = serde_json::to_vec(&both).unwrap();
        assert_eq!(serde_json::from_slice::<Look>(&kept).unwrap(), both);
    }
    #[test]
    fn the_first_window_is_like_graphite() {
        assert_eq!(Look::default().colors(|| Theme::Light), Colors::default());
        assert_eq!(Look::default().theme, None);
    }
}
