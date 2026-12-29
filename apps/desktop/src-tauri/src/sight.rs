//! Tells the page when other windows lie over the whole of ours. The browser finds this out by itself
//! only in its own windows, not in one of an app. The page then stops asking for news and drawing,
//! and its last picture stays, so nothing flashes when somebody moves the other window away.
use std::{
    sync::mpsc::{channel, RecvTimeoutError, Sender},
    time::Duration,
};
use windows_sys::{
    core::BOOL,
    Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::{
            Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS},
            Gdi::{EnumDisplayMonitors, GetWindowRgnBox, COMPLEXREGION, HDC, HMONITOR},
        },
        UI::WindowsAndMessaging::{
            GetLayeredWindowAttributes, GetWindow, GetWindowLongW, IsIconic, IsWindowVisible,
            GWL_EXSTYLE, GW_HWNDPREV, LWA_ALPHA, LWA_COLORKEY, WS_EX_LAYERED, WS_EX_TOOLWINDOW,
            WS_EX_TRANSPARENT,
        },
    },
};

/// How long until the next look while another window has the keyboard. With the keyboard here nobody looks.
const SEEN: Duration = Duration::from_secs(1);
/// Shorter, so that the page goes on before somebody notices that it stood still.
const COVERED: Duration = Duration::from_millis(400);

pub enum News {
    /// The window has the keyboard now, or lost it.
    Focus(bool),
    /// A page that has just loaded knows nothing yet.
    Loaded,
}

/// Looks from now on, on a thread of its own, and tells the page about each change.
pub fn watch(window: tauri::WebviewWindow) -> Sender<News> {
    let (tell, news) = channel();
    std::thread::spawn(move || {
        let Ok(own) = window.hwnd().map(|h| h.0 as HWND) else { return };
        let (mut focus, mut told) = (false, false);
        loop {
            let covered = !focus && is_covered(own);
            if covered != told {
                told = covered;
                let _ = window.eval(format!(
                    "dispatchEvent(new CustomEvent('covered',{{detail:{covered}}}))"
                ));
            }
            let next = if focus {
                news.recv().map_err(|_| RecvTimeoutError::Disconnected)
            } else {
                news.recv_timeout(if covered { COVERED } else { SEEN })
            };
            match next {
                Ok(News::Focus(on)) => focus = on,
                Ok(News::Loaded) => told = false,
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
        }
    });
    tell
}

/// A minimized window is not covered. The browser knows about it and does more than resting.
fn is_covered(own: HWND) -> bool {
    if unsafe { IsIconic(own) } != 0 {
        return false;
    }
    // It lies on another desktop of the user.
    if is_cloaked(own) {
        return true;
    }
    let Some(area) = area_of(own) else { return false };
    let shown = monitors().iter().filter_map(|m| area.within(m)).collect();
    let above = std::iter::successors(Some(own), |w| {
        let next = unsafe { GetWindow(*w, GW_HWNDPREV) };
        (!next.is_null()).then_some(next)
    });
    // Windows can change their order during the walk. No computer has this many.
    let above = above.skip(1).take(5000);
    is_hidden(shown, above.filter(|w| hides(*w)).filter_map(area_of))
}

/// Whether nothing can be seen through a window. One that shows what is below it in a way that Windows
/// does not tell about only makes the page stand still.
fn hides(window: HWND) -> bool {
    unsafe {
        if IsWindowVisible(window) == 0 || IsIconic(window) != 0 {
            return false;
        }
        let style = GetWindowLongW(window, GWL_EXSTYLE) as u32;
        if style & (WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW) != 0 {
            return false;
        }
        if style & WS_EX_LAYERED != 0 {
            let (mut key, mut alpha, mut flags) = (0, 0, 0);
            let known = GetLayeredWindowAttributes(window, &mut key, &mut alpha, &mut flags) != 0;
            if !known || flags & LWA_COLORKEY != 0 || flags & LWA_ALPHA != 0 && alpha < 255 {
                return false;
            }
        }
        let mut shape = RECT::default();
        GetWindowRgnBox(window, &mut shape) != COMPLEXREGION && !is_cloaked(window)
    }
}

fn is_cloaked(window: HWND) -> bool {
    let mut cloaked = 0u32;
    let to = (&raw mut cloaked).cast();
    unsafe { DwmGetWindowAttribute(window, DWMWA_CLOAKED as u32, to, 4) == 0 && cloaked != 0 }
}

/// What is seen of a window. Its own size also counts the invisible border for the mouse.
fn area_of(window: HWND) -> Option<Area> {
    let mut at = RECT::default();
    let (to, size) = ((&raw mut at).cast(), size_of::<RECT>() as u32);
    let done =
        unsafe { DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS as u32, to, size) };
    (done == 0).then(|| at.into())
}

fn monitors() -> Vec<Area> {
    unsafe extern "system" fn add(_: HMONITOR, _: HDC, at: *mut RECT, to: LPARAM) -> BOOL {
        (*(to as *mut Vec<Area>)).push((*at).into());
        1
    }
    let mut all = Vec::<Area>::new();
    unsafe {
        EnumDisplayMonitors(
            std::ptr::null_mut(),
            std::ptr::null(),
            Some(add),
            &raw mut all as LPARAM,
        )
    };
    all
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Area {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

impl From<RECT> for Area {
    fn from(r: RECT) -> Self {
        Self { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }
}

impl Area {
    fn some(self) -> Option<Self> {
        (self.left < self.right && self.top < self.bottom).then_some(self)
    }

    fn within(&self, other: &Self) -> Option<Self> {
        Self {
            left: self.left.max(other.left),
            top: self.top.max(other.top),
            right: self.right.min(other.right),
            bottom: self.bottom.min(other.bottom),
        }
        .some()
    }

    /// What is left of it above, below and beside another area.
    fn without(self, other: &Self) -> impl Iterator<Item = Self> {
        let rest = match self.within(other) {
            None => [Some(self), None, None, None],
            Some(cut) => [
                Self { bottom: cut.top, ..self }.some(),
                Self { top: cut.bottom, ..self }.some(),
                Self { top: cut.top, bottom: cut.bottom, right: cut.left, ..self }.some(),
                Self { top: cut.top, bottom: cut.bottom, left: cut.right, ..self }.some(),
            ],
        };
        rest.into_iter().flatten()
    }
}

/// Whether the areas above hide all of what is shown, one of them alone or several together.
fn is_hidden(mut shown: Vec<Area>, above: impl Iterator<Item = Area>) -> bool {
    for other in above {
        if shown.is_empty() {
            break;
        }
        shown = shown.into_iter().flat_map(|part| part.without(&other)).collect();
    }
    shown.is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area(left: i32, top: i32, right: i32, bottom: i32) -> Area {
        Area { left, top, right, bottom }
    }

    #[test]
    fn a_window_is_hidden_only_when_nothing_of_it_is_left() {
        let own = area(100, 100, 900, 700);
        for (above, hidden) in [
            (vec![], false),
            (vec![area(0, 0, 1920, 1080)], true),
            (vec![own], true),
            (vec![area(0, 0, 899, 1080)], false),
            (vec![area(300, 300, 400, 400)], false),
            // Two halves, and a frame of four around a window that fills the hole.
            (vec![area(0, 0, 500, 1080), area(500, 0, 1920, 1080)], true),
            (vec![area(0, 0, 500, 1080), area(501, 0, 1920, 1080)], false),
            (
                vec![
                    area(100, 100, 900, 200),
                    area(100, 600, 900, 700),
                    area(100, 200, 200, 600),
                    area(800, 200, 900, 600),
                    area(200, 200, 800, 600),
                ],
                true,
            ),
        ] {
            assert_eq!(is_hidden(vec![own], above.clone().into_iter()), hidden, "{above:?}");
        }
    }

    #[test]
    fn the_part_outside_of_the_screen_does_not_count() {
        let (own, screen) = (area(-400, 100, 400, 700), area(0, 0, 1920, 1080));
        let shown: Vec<_> = own.within(&screen).into_iter().collect();
        assert_eq!(shown, [area(0, 100, 400, 700)]);
        assert!(is_hidden(shown, [screen].into_iter()));
        assert!(area(-900, 0, -100, 500).within(&screen).is_none());
    }

    #[test]
    fn reads_the_windows_of_this_computer() {
        // A program without a screen, like one of a build server, has none.
        for screen in monitors() {
            assert!(screen.some().is_some());
        }
        assert!(!hides(std::ptr::null_mut()) && area_of(std::ptr::null_mut()).is_none());
    }
}
