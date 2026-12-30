//! Shows a notification in the way of each system. A click on it comes back as an event.
use crate::{news::Note, shell::send, Event};
use tray_icon::TrayIcon;

/// What a click on it means. It is the same as a line in the menu.
fn choice(show: Option<&str>) -> String {
    show.map_or_else(|| "open".into(), |id| format!("show {id}"))
}
fn clicked(choice: String) {
    send(Event::Chosen(choice));
}
pub fn show(icon: &TrayIcon, note: &Note) {
    system::show(icon, note);
}
/// A Mac wants to know from the user whether this program may show any. The first one would wait for the
/// answer, so the question comes while the user looks at the window.
pub fn ask() {
    #[cfg(target_os = "macos")]
    system::ask();
}

/// The icon has a place for a message, and Windows makes a notification of it. So nothing more has to be
/// loaded, and it also works for a copy that was never installed.
#[cfg(windows)]
mod system {
    use super::{choice, clicked, Note, TrayIcon};
    use std::{
        ptr::null_mut,
        sync::{
            atomic::{AtomicIsize, Ordering},
            Mutex,
        },
    };
    use windows_sys::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        UI::{Shell::*, WindowsAndMessaging::*},
    };

    /// From `tray-icon`: the message about its icon. It also gives each icon a number, but keeps that to
    /// itself. It is one of the first, and Windows says no to the others.
    const ABOUT_ICON: u32 = 6002;
    const NUMBERS: std::ops::Range<u32> = 1..9;
    static BEFORE: AtomicIsize = AtomicIsize::new(0);
    static LAST: Mutex<String> = Mutex::new(String::new());

    unsafe extern "system" fn hear(window: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
        if message == ABOUT_ICON && l as u32 == NIN_BALLOONUSERCLICK {
            clicked(LAST.lock().map(|x| x.clone()).unwrap_or_default());
        }
        let before = std::mem::transmute::<isize, WNDPROC>(BEFORE.load(Ordering::Relaxed));
        CallWindowProcW(before, window, message, w, l)
    }
    /// Windows cuts a longer text in the middle of a letter.
    fn fill<const N: usize>(place: &mut [u16; N], text: &str) {
        let mut at = 0;
        for c in text.chars() {
            if at + c.len_utf16() >= N {
                break;
            }
            at += c.encode_utf16(&mut place[at..]).len();
        }
    }
    pub fn show(icon: &TrayIcon, note: &Note) {
        let window = icon.window_handle();
        if let Ok(mut last) = LAST.lock() {
            *last = choice(note.show.as_deref());
        }
        unsafe {
            if BEFORE.load(Ordering::Relaxed) == 0 {
                BEFORE.store(GetWindowLongPtrW(window, GWLP_WNDPROC), Ordering::Relaxed);
                SetWindowLongPtrW(window, GWLP_WNDPROC, hear as *const () as isize);
            }
            let mut data: NOTIFYICONDATAW = std::mem::zeroed();
            data.cbSize = size_of::<NOTIFYICONDATAW>() as u32;
            data.hWnd = window;
            data.uFlags = NIF_INFO;
            fill(&mut data.szInfoTitle, &note.title);
            fill(&mut data.szInfo, &note.body);
            let (picture, size) = crate::face::LARGE;
            let mut points = picture.to_vec();
            // Windows has the colors in the other order.
            points.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
            let mask: Vec<u8> = points.chunks_exact(4).map(|p| u8::MAX - p[3]).collect();
            let face = CreateIcon(null_mut(), size as i32, size as i32, 1, 32, mask.as_ptr(), points.as_ptr());
            data.hBalloonIcon = face;
            data.dwInfoFlags = if face.is_null() { NIIF_NONE } else { NIIF_USER | NIIF_LARGE_ICON };
            NUMBERS.into_iter().any(|number| {
                data.uID = number;
                { let did = Shell_NotifyIconW(NIM_MODIFY, &data) != 0; eprintln!("SHOWN {number} {did}"); did }
            });
            if !face.is_null() {
                DestroyIcon(face);
            }
        }
    }
}

/// Only a program in a bundle may do this, so the build puts this one into one, see `main.rs`.
#[cfg(target_os = "macos")]
mod system {
    use super::{choice, clicked, Note, TrayIcon};
    use block2::{DynBlock, RcBlock};
    use objc2::{
        define_class, msg_send,
        rc::Retained,
        runtime::{Bool, ProtocolObject},
        AnyThread,
    };
    use objc2_foundation::{NSBundle, NSError, NSObject, NSObjectProtocol, NSString, NSURL};
    use objc2_user_notifications::*;
    use std::cell::RefCell;

    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "FledgentEar"]
        struct Ear;
        unsafe impl NSObjectProtocol for Ear {}
        unsafe impl UNUserNotificationCenterDelegate for Ear {
            #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
            fn comes(&self, _: &UNUserNotificationCenter, _: &UNNotification, done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>) {
                use UNNotificationPresentationOptions as How;
                done.call((How::Banner | How::List | How::Sound,));
            }
            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn chosen(&self, _: &UNUserNotificationCenter, answer: &UNNotificationResponse, done: &DynBlock<dyn Fn()>) {
                clicked(answer.notification().request().identifier().to_string());
                done.call(());
            }
        }
    );
    impl Ear {
        fn new() -> Retained<Self> {
            unsafe { msg_send![Self::alloc(), init] }
        }
    }
    thread_local!(static EAR: RefCell<Option<Retained<Ear>>> = const { RefCell::new(None) });

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        fn LSRegisterURL(place: *const NSURL, again: u8) -> i32;
    }
    /// The system only listens to apps that it knows. It finds those in the folder with the applications
    /// by itself, but not one inside of another.
    fn introduce() {
        unsafe { LSRegisterURL(&*NSBundle::mainBundle().bundleURL(), 1) };
    }

    fn center() -> Option<Retained<UNUserNotificationCenter>> {
        // Without a bundle the next line would end this program.
        NSBundle::mainBundle().bundleIdentifier()?;
        let center = UNUserNotificationCenter::currentNotificationCenter();
        EAR.with_borrow_mut(|ear| {
            if ear.is_none() {
                introduce();
                let new = Ear::new();
                center.setDelegate(Some(ProtocolObject::from_ref(&*new)));
                // The center does not hold it.
                *ear = Some(new);
            }
        });
        Some(center)
    }
    /// The system asks the user only the first time.
    fn may(center: &UNUserNotificationCenter, then: impl Fn() + 'static) {
        let how = UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound;
        let then = RcBlock::new(move |may: Bool, why: *mut NSError| {
            eprintln!("ANSWER {} {:?}", may.as_bool(), unsafe { why.as_ref() }.map(|e| e.to_string()));
            if may.as_bool() {
                then();
            }
        });
        center.requestAuthorizationWithOptions_completionHandler(how, &then);
    }
    pub fn ask() {
        if let Some(center) = center() {
            may(&center, || ());
        }
    }
    pub fn show(_: &TrayIcon, note: &Note) {
        let Some(center) = center() else { return };
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(&note.title));
        content.setBody(&NSString::from_str(&note.body));
        content.setSound(Some(&UNNotificationSound::defaultSound()));
        // A newer one about the same session takes the place of the older one.
        let name = NSString::from_str(&choice(note.show.as_deref()));
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(&name, &content, None);
        may(&center, move || {
            UNUserNotificationCenter::currentNotificationCenter()
                .addNotificationRequest_withCompletionHandler(&request, None);
        });
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
mod system {
    use super::{choice, clicked, Note, TrayIcon};
    use std::{
        collections::HashMap,
        sync::{Mutex, OnceLock},
        thread,
    };
    use zbus::{
        blocking::{Connection, MessageIterator},
        zvariant::Value,
        MatchRule,
    };

    const NAME: &str = "org.freedesktop.Notifications";
    const PLACE: &str = "/org/freedesktop/Notifications";
    static BUS: OnceLock<Connection> = OnceLock::new();
    /// What a click on each one means.
    static CHOICES: Mutex<Vec<(u32, String)>> = Mutex::new(vec![]);

    fn listen(bus: Connection) -> zbus::Result<()> {
        let rule = MatchRule::builder()
            .msg_type(zbus::message::Type::Signal)
            .interface(NAME)?
            .path(PLACE)?
            .build();
        for message in MessageIterator::for_match_rule(rule, &bus, None)? {
            let message = message?;
            let invoked = message.header().member().is_some_and(|name| name.as_str() == "ActionInvoked");
            let body = message.body();
            // First comes its number, and then what was chosen or why it was closed.
            let id = match invoked {
                true => body.deserialize::<(u32, String)>().map(|(id, _)| id),
                false => body.deserialize::<(u32, u32)>().map(|(id, _)| id),
            };
            let known = id.ok().and_then(|id| {
                let mut all = CHOICES.lock().ok()?;
                let at = all.iter().position(|(x, _)| *x == id)?;
                Some(all.swap_remove(at).1)
            });
            if let Some(choice) = known.filter(|_| invoked) {
                clicked(choice);
            }
        }
        Ok(())
    }
    fn say(title: &str, body: &str, choice: String) -> zbus::Result<()> {
        let bus = match BUS.get() {
            Some(bus) => bus.clone(),
            None => {
                let bus = Connection::session()?;
                let ear = bus.clone();
                thread::spawn(move || listen(ear));
                BUS.get_or_init(|| bus).clone()
            }
        };
        // Many desktops read it as a kind of HTML.
        let body = body.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
        let hints = HashMap::from([("desktop-entry", Value::from("Fledgent"))]);
        let what = ("Fledgent", 0u32, "fledgent", title, body.as_str(), ["default", "Fledgent"].as_slice(), hints, -1i32);
        let id: u32 = bus.call_method(Some(NAME), PLACE, Some(NAME), "Notify", &what)?.body().deserialize()?;
        if let Ok(mut all) = CHOICES.lock() {
            all.push((id, choice));
        }
        Ok(())
    }
    /// A desktop without notifications says no, and that is all.
    pub fn show(_: &TrayIcon, note: &Note) {
        let (title, body, choice) = (note.title.clone(), note.body.clone(), choice(note.show.as_deref()));
        thread::spawn(move || say(&title, &body, choice));
    }
}
