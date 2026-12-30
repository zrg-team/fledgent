//! Sleeps until something happens. Each system has its own way to do that for a program with an icon.
use crate::{tray::Tray, Event};
use std::sync::{
    mpsc::{channel, Sender},
    OnceLock,
};
use tray_icon::{menu::MenuEvent, MouseButton, MouseButtonState, TrayIconEvent};

static DOOR: OnceLock<Sender<Event>> = OnceLock::new();

pub fn send(event: Event) {
    if DOOR.get().is_some_and(|door| door.send(event).is_ok()) {
        system::wake();
    }
}
/// The desk can be open before the loop is there, and then an event would be lost. So this comes first.
pub fn run(mut tray: Tray) {
    let (door, events) = channel();
    let _ = DOOR.set(door);
    send(Event::Began);
    MenuEvent::set_event_handler(Some(std::sync::Arc::new(|event: MenuEvent| {
        send(Event::Chosen(event.id.0.clone()));
    })));
    TrayIconEvent::set_event_handler(Some(|event| {
        let TrayIconEvent::Click { button, button_state, .. } = event else { return };
        if button == MouseButton::Left && button_state == MouseButtonState::Up && !cfg!(target_os = "macos") {
            send(Event::Clicked);
        }
    }));
    system::run(events, move |event| tray.take(event));
}

#[cfg(windows)]
mod system {
    use crate::Event;
    use std::{
        ptr::null_mut,
        sync::{
            atomic::{AtomicU32, Ordering},
            mpsc::Receiver,
        },
    };
    use windows_sys::Win32::{
        System::Threading::GetCurrentThreadId,
        UI::{HiDpi::*, WindowsAndMessaging::*},
    };
    static THREAD: AtomicU32 = AtomicU32::new(0);

    pub fn wake() {
        unsafe { PostThreadMessageW(THREAD.load(Ordering::Acquire), WM_APP, 0, 0) };
    }
    pub fn run(events: Receiver<Event>, mut take: impl FnMut(Event) -> bool) {
        unsafe {
            // Otherwise the menu is a small picture made larger.
            SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            let mut message: MSG = std::mem::zeroed();
            // This makes the queue, so that nothing is lost from here on.
            PeekMessageW(&mut message, null_mut(), 0, 0, PM_NOREMOVE);
            THREAD.store(GetCurrentThreadId(), Ordering::Release);
            loop {
                // After every message, because an open menu swallows those that wake this program.
                while let Ok(event) = events.try_recv() {
                    if !take(event) {
                        return;
                    }
                }
                if GetMessageW(&mut message, null_mut(), 0, 0) <= 0 {
                    return;
                }
                TranslateMessage(&message);
                DispatchMessageW(&message);
            }
        }
    }
}

#[cfg(target_os = "macos")]
mod system {
    use crate::Event;
    use dispatch2::DispatchQueue;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSApplicationActivationPolicy};
    use std::{cell::RefCell, sync::mpsc::Receiver};

    type Work = Box<dyn FnMut() -> bool>;
    thread_local!(static WORK: RefCell<Option<Work>> = const { RefCell::new(None) });

    pub fn wake() {
        DispatchQueue::main().exec_async(|| {
            WORK.with_borrow_mut(|work| {
                if work.as_mut().is_some_and(|work| !work()) {
                    *work = None;
                    std::process::exit(0);
                }
            });
        });
    }
    pub fn run(events: Receiver<Event>, mut take: impl FnMut(Event) -> bool + 'static) {
        let main = MainThreadMarker::new().expect("the first thread");
        WORK.set(Some(Box::new(move || {
            while let Ok(event) = events.try_recv() {
                if !take(event) {
                    return false;
                }
            }
            true
        })));
        let app = NSApplication::sharedApplication(main);
        // Only in the menu bar, not in the Dock.
        app.setActivationPolicy(NSApplicationActivationPolicy::Accessory);
        // What came before the loop was there.
        wake();
        app.run();
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
mod system {
    use crate::Event;
    use std::sync::mpsc::Receiver;

    /// The channel itself wakes the only thread that waits.
    pub fn wake() {}
    pub fn run(events: Receiver<Event>, mut take: impl FnMut(Event) -> bool) {
        for event in events {
            if !take(event) {
                return;
            }
        }
    }
}
