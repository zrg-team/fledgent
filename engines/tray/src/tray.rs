//! What the icon shows and what a click does.
use crate::{
    desk::{Now, Say, Words},
    face::{icon, Mood},
    watch::Watch,
    Event, Start,
};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    net::TcpStream,
    path::Path,
    process::{Command, Stdio},
    time::{Duration, Instant},
};
use tray_icon::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    TrayIcon, TrayIconBuilder,
};

/// More of them would be a list to read, and that is on the page.
const NAMES: usize = 5;
/// A long name makes the whole menu wide.
const LONGEST: usize = 48;
/// A window needs a second to open. Whoever clicks twice wants one.
const OPENING: Duration = Duration::from_secs(10);

pub struct Tray {
    start: Start,
    words: Option<Words>,
    now: Now,
    update: Option<String>,
    /// The last one that came is in front.
    windows: Vec<(u64, TcpStream)>,
    /// What the window shows that is about to open: a session, or whatever it wants.
    opening: Option<(Instant, Option<String>)>,
    watch: Option<Watch>,
    icon: Option<TrayIcon>,
    /// What the menu says, to change it only when that is different.
    shown: Vec<Row>,
    mood: Mood,
}
#[derive(Debug, PartialEq, Clone)]
enum Row {
    /// What it does, and its text.
    Do(String, String),
    Say(String),
    Line,
}

fn short(name: &str) -> String {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.chars().count() <= LONGEST {
        return name;
    }
    let cut: String = name.chars().take(LONGEST - 1).collect();
    cut.trim_end().to_owned() + "…"
}
fn mood(now: &Now) -> Mood {
    if !now.waiting.is_empty() {
        Mood::Waiting
    } else if now.working > 0 {
        Mood::Working
    } else {
        Mood::Quiet
    }
}
fn rows(words: &Words, now: &Now, update: Option<&str>) -> Vec<Row> {
    let mut rows = vec![];
    for x in now.waiting.iter().take(NAMES) {
        rows.push(Row::Do(format!("show {}", x.id), words.waiting.replace("{title}", &short(&x.name))));
    }
    if now.working > 0 {
        let text = &words.working[usize::from(now.working > 1)];
        rows.push(Row::Say(text.replace("{count}", &now.working.to_string())));
    }
    if !rows.is_empty() {
        rows.push(Row::Line);
    }
    if let Some(update) = update {
        rows.push(Row::Do("open".into(), update.into()));
    }
    rows.extend([Row::Do("open".into(), words.open.clone()), Row::Line]);
    rows.push(Row::Do("quit".into(), words.quit.clone()));
    rows
}
fn menu(rows: &[Row]) -> Menu {
    let menu = Menu::new();
    for row in rows {
        let _ = match row {
            Row::Do(id, text) => menu.append(&MenuItem::with_id(id.as_str(), text, true, None)),
            Row::Say(text) => menu.append(&MenuItem::new(text, false, None)),
            Row::Line => menu.append(&PredefinedMenuItem::separator()),
        };
    }
    menu
}
fn launch(app: &Path) -> bool {
    let mut app = Command::new(app);
    app.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // DETACHED_PROCESS and CREATE_NEW_PROCESS_GROUP.
        app.creation_flags(0x208);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        app.process_group(0);
    }
    let Ok(mut window) = app.spawn() else { return false };
    // Somebody has to take note of its end, or a dead process stays on the list of the system.
    if cfg!(unix) {
        crate::desk::small("end", move || {
            let _ = window.wait();
        });
    }
    true
}

impl Tray {
    pub fn new(start: Start) -> Self {
        Self {
            start,
            words: None,
            now: Now::default(),
            update: None,
            windows: vec![],
            opening: None,
            watch: None,
            icon: None,
            shown: vec![],
            mood: Mood::Quiet,
        }
    }
    /// Says whether this program goes on.
    pub fn take(&mut self, event: Event) -> bool {
        match event {
            Event::Joined(id, window, say) => {
                self.windows.push((id, window));
                self.watch = None;
                // First what it says. A newer window that takes over waits for the end of this program, and
                // any other word would look like it.
                if !self.hear(say) {
                    return false;
                }
                if let Some((_, show)) = self.opening.take() {
                    self.tell(&json!({ "show": show }));
                }
            }
            Event::Said(say) => {
                if !self.hear(say) {
                    return false;
                }
            }
            Event::Left(id) => {
                self.windows.retain(|(x, _)| *x != id);
                if self.windows.is_empty() {
                    // The next one says it again.
                    self.update = None;
                    self.watch = (self.now.running > 0).then(Watch::new);
                }
            }
            Event::Seen(now) => {
                // A window that came meanwhile knows more.
                if self.windows.is_empty() {
                    if now.is_none() {
                        self.watch = None;
                    }
                    self.now = now.unwrap_or_default();
                }
            }
            Event::Clicked => self.open(None),
            Event::Chosen(what) => match what.split_once(' ') {
                Some(("show", id)) => self.open(Some(id.to_owned())),
                None if what == "open" => self.open(None),
                None if what == "quit" => {
                    self.tell(&json!({ "quit": true }));
                    return self.end();
                }
                _ => {}
            },
        }
        self.draw();
        true
    }
    fn hear(&mut self, say: Say) -> bool {
        if say.quit {
            return self.end();
        }
        if let Some(app) = say.app {
            self.start.app = app;
        }
        if let Some(words) = say.words {
            // Together with the texts comes everything that they are about.
            self.words = Some(words);
            self.update = say.update;
        }
        if let Some(now) = say.now {
            self.now = now;
        }
        true
    }
    /// Lets the icon go at once. On Windows it would stay until somebody points at it.
    fn end(&mut self) -> bool {
        self.icon = None;
        self.watch = None;
        let _ = fs::remove_file(&self.start.file);
        false
    }
    fn tell(&mut self, what: &Value) {
        if let Some((_, window)) = self.windows.last_mut() {
            let _ = window.write_all(format!("{what}\n").as_bytes());
        }
    }
    fn open(&mut self, session: Option<String>) {
        if self.windows.is_empty() {
            let fresh = self.opening.as_ref().is_none_or(|(since, _)| since.elapsed() > OPENING);
            if !fresh || launch(&self.start.app) {
                self.opening = Some((Instant::now(), session));
            }
            return;
        }
        // Only the program that was clicked may bring another one to the front.
        #[cfg(windows)]
        unsafe {
            use windows_sys::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, ASFW_ANY};
            AllowSetForegroundWindow(ASFW_ANY);
        }
        self.tell(&json!({ "show": session }));
    }
    fn draw(&mut self) {
        let Some(words) = &self.words else { return };
        let rows = rows(words, &self.now, self.update.as_deref());
        let mood = mood(&self.now);
        let Some(shown) = &self.icon else {
            self.icon = TrayIconBuilder::new()
                .with_id("fledgent")
                .with_tooltip(tip(&rows))
                .with_menu(Box::new(menu(&rows)))
                // On a Mac a click always opens the menu.
                .with_menu_on_left_click(cfg!(target_os = "macos"))
                .with_icon(icon(mood).expect("the picture belongs to this program"))
                .build()
                .ok();
            (self.shown, self.mood) = (rows, mood);
            return;
        };
        if self.mood != mood {
            let _ = shown.set_icon(icon(mood));
            self.mood = mood;
        }
        if self.shown != rows {
            shown.set_menu(Some(Box::new(menu(&rows))));
            let _ = shown.set_tooltip(Some(tip(&rows)));
            self.shown = rows;
        }
    }
}
/// The name, and what the menu says about the sessions. Windows has room for 127 letters.
fn tip(rows: &[Row]) -> String {
    let mut text = "Fledgent".to_owned();
    for row in rows.iter().take_while(|row| **row != Row::Line) {
        let (Row::Do(_, more) | Row::Say(more)) = row else { continue };
        if row != &Row::Do("open".into(), more.clone()) && text.chars().count() + more.chars().count() < 126 {
            text = text + "\n" + more;
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::desk::Session;

    fn words() -> Words {
        Words {
            open: "Open Fledgent".into(),
            quit: "Quit".into(),
            waiting: "{title} needs you".into(),
            working: ["1 session is working".into(), "{count} sessions are working".into()],
        }
    }
    fn session(name: &str) -> Session {
        Session { id: "7".into(), name: name.into() }
    }

    #[test]
    fn says_first_what_waits() {
        let now = Now { waiting: vec![session("Add a column")], working: 2, running: 4 };
        let rows = rows(&words(), &now, Some("Fledgent 2.0.0 is available"));
        let row = |id: &str, text: &str| Row::Do(id.into(), text.into());
        assert_eq!(
            rows,
            [
                row("show 7", "Add a column needs you"),
                Row::Say("2 sessions are working".into()),
                Row::Line,
                row("open", "Fledgent 2.0.0 is available"),
                row("open", "Open Fledgent"),
                Row::Line,
                row("quit", "Quit"),
            ]
        );
        assert_eq!(tip(&rows), "Fledgent\nAdd a column needs you\n2 sessions are working");
        assert_eq!(mood(&now), Mood::Waiting);
    }
    #[test]
    fn is_short_when_nothing_happens() {
        let rows = rows(&words(), &Now::default(), None);
        assert_eq!(rows.len(), 3);
        assert_eq!(tip(&rows), "Fledgent");
        assert_eq!(mood(&Now::default()), Mood::Quiet);
        let one = Now { working: 1, running: 1, ..Now::default() };
        assert_eq!(super::rows(&words(), &one, None)[0], Row::Say("1 session is working".into()));
    }
    #[test]
    fn a_newer_window_only_hears_the_end() {
        let door = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let mut newer = std::net::TcpStream::connect(door.local_addr().unwrap()).unwrap();
        let file = std::env::temp_dir().join(format!("fledgent-tray-{}.json", std::process::id()));
        fs::write(&file, "{}").unwrap();
        let mut tray = Tray::new(Start { app: "nothing".into(), file: file.clone() });
        // Somebody clicked, and the app that opened is newer than this icon.
        tray.opening = Some((Instant::now(), None));
        let say = serde_json::from_str(r#"{"quit":true}"#).unwrap();
        assert!(!tray.take(Event::Joined(1, door.accept().unwrap().0, say)));
        assert!(!file.exists());
        drop(tray);
        let mut heard = String::new();
        std::io::Read::read_to_string(&mut newer, &mut heard).unwrap();
        assert_eq!(heard, "");
    }
    #[test]
    fn long_names_do_not_make_the_menu_wide() {
        let name = short(&"một phiên rất dài\n".repeat(9));
        assert!(name.chars().count() <= LONGEST && name.ends_with('…') && !name.contains('\n'));
        assert_eq!(short("Short"), "Short");
        let many = Now { waiting: (0..20).map(|_| session("x")).collect(), ..Now::default() };
        let rows = rows(&words(), &many, None);
        assert_eq!(rows.iter().filter(|r| matches!(r, Row::Do(id, _) if id == "show 7")).count(), NAMES);
        assert!(tip(&rows).chars().count() < 127);
    }
}
