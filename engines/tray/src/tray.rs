//! What the icon shows and what a click does.
use crate::{
    desk::{Mood as State, Now, Say, Words},
    face::{icon, Mood},
    login,
    news::{News, Note},
    toast,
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
    /// Whether the user looks at the window, and whether they want to hear something when not.
    seen: bool,
    notify: bool,
    /// Whether the system knows already that there will be notifications.
    asked: bool,
    news: News,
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
    if now.all(State::Waiting).next().is_some() {
        Mood::Waiting
    } else if now.all(State::Working).next().is_some() {
        Mood::Working
    } else {
        Mood::Quiet
    }
}
fn rows(words: &Words, now: &Now, update: Option<&str>) -> Vec<Row> {
    let mut rows = vec![];
    for x in now.all(State::Waiting).take(NAMES) {
        rows.push(Row::Do(format!("show {}", x.id), words.waiting.replace("{title}", &short(&x.name))));
    }
    let working = now.all(State::Working).count();
    if working > 0 {
        let text = &words.working[usize::from(working > 1)];
        rows.push(Row::Say(text.replace("{count}", &working.to_string())));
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
pub fn launch(app: &Path) -> bool {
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
            seen: false,
            notify: true,
            asked: false,
            news: News::default(),
            windows: vec![],
            opening: None,
            watch: None,
            icon: None,
            shown: vec![],
            mood: Mood::Quiet,
        }
    }
    /// It was started together with the computer, so no window tells it anything.
    pub fn alone(start: Start, words: Words, notify: bool) -> Self {
        Self { words: Some(words), notify, ..Self::new(start) }
    }
    /// Says whether this program goes on.
    pub fn take(&mut self, event: Event) -> bool {
        match event {
            Event::Began => {
                // A session can run already, for example one from a terminal.
                if self.words.is_some() {
                    self.watch = Some(Watch::new());
                }
            }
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
                    self.seen = false;
                    self.watch = self.now.runs().then(Watch::new);
                }
            }
            Event::Seen(now) => {
                // A window that came meanwhile knows more.
                if self.windows.is_empty() {
                    let mut now = now.unwrap_or_default();
                    if !now.runs() {
                        self.watch = None;
                    }
                    // Only the page knows what the projects and the clients are called.
                    for x in &mut now.sessions {
                        if x.turn.is_some() {
                            if let Some(title) = self.words.as_ref().and_then(|words| words.chat.as_ref()) {
                                x.name.clone_from(title);
                            }
                        }
                        let Some(old) = self.now.sessions.iter().find(|old| old.id == x.id) else { continue };
                        x.project.clone_from(&old.project);
                        // A new look at a long log can miss where its turn began. Its end is never missed.
                        if x.mood == State::Open && old.mood == State::Working {
                            x.mood = old.mood;
                        }
                        if x.bare {
                            x.name.clone_from(&old.name);
                        }
                    }
                    self.now = now;
                    self.look();
                }
            }
            Event::Due => {
                let texts = self.words.as_ref().map(|words| &words.news);
                while let Some(note) = texts.and_then(|texts| self.news.take(&self.now, texts)) {
                    self.toast(&note);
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
        // Only now, so that whatever the system does with the question, the icon is there.
        if self.notify && self.seen && !self.asked && self.icon.is_some() {
            self.asked = true;
            toast::ask();
        }
        true
    }
    fn hear(&mut self, say: Say) -> bool {
        if say.quit {
            return self.end();
        }
        if let Some(app) = say.app {
            self.start.app = app;
        }
        self.seen = say.seen.unwrap_or(self.seen);
        self.notify = say.notify.unwrap_or(self.notify);
        if let Some(words) = say.words {
            // Together with the texts comes everything that they are about.
            self.words = Some(words);
            self.update = say.update;
        }
        // When this fails, the user starts the app as before.
        if say.login.is_some() || say.icon_only.is_some() {
            let _ = login::keep(&self.start, self.words.as_ref(), self.notify, say.login, say.icon_only);
        }
        if let Some(now) = say.now {
            self.now = now;
        }
        self.look();
        if let Some(told) = say.told {
            self.draw();
            self.toast(&Note { title: told.title, body: told.body, show: None });
        }
        true
    }
    fn look(&mut self) {
        self.news.look(&self.now, self.seen || !self.notify);
    }
    fn toast(&self, note: &Note) {
        if let Some(icon) = self.icon.as_ref().filter(|_| self.notify && !self.seen) {
            toast::show(icon, note);
        }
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
pub mod tests {
    use super::*;
    use crate::{desk::Session, news::Texts};

    pub fn words() -> Words {
        Words {
            open: "Open Fledgent".into(),
            quit: "Quit".into(),
            chat: Some("Team chat".into()),
            waiting: "{title} needs you".into(),
            working: ["1 session is working".into(), "{count} sessions are working".into()],
            news: Texts { waiting: "Asks".into(), done: "Done".into(), failed: "Failed".into() },
        }
    }
    fn session(name: &str, mood: State) -> Session {
        Session { id: "7".into(), name: name.into(), project: None, mood, bare: false, turn: None }
    }

    #[test]
    fn says_first_what_waits() {
        let moods = [State::Waiting, State::Working, State::Idle, State::Working];
        let now = Now { sessions: moods.map(|mood| session("Add a column", mood)).into() };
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
        let one = Now { sessions: vec![session("A", State::Working)] };
        assert_eq!(super::rows(&words(), &one, None)[0], Row::Say("1 session is working".into()));
    }
    #[test]
    fn keeps_the_names_that_the_page_has_given() {
        let mut tray = Tray::new(Start { app: "nothing".into(), file: "nothing".into() });
        let named = Session { project: Some("shop".into()), ..session("Claude Code", State::Working) };
        tray.now = Now { sessions: vec![named] };
        let seen = |name, bare| Now { sessions: vec![Session { bare, ..session(name, State::Working) }] };
        tray.take(Event::Seen(Some(seen("claude", true))));
        let known = |tray: &Tray| (tray.now.sessions[0].name.clone(), tray.now.sessions[0].project.clone());
        assert_eq!(known(&tray), ("Claude Code".into(), Some("shop".into())));
        tray.take(Event::Seen(Some(seen("Add a column", false))));
        assert_eq!(known(&tray), ("Add a column".into(), Some("shop".into())));
    }
    #[test]
    fn knows_the_end_of_work_whose_begin_was_not_seen() {
        let mut tray = Tray::new(Start { app: "nothing".into(), file: "nothing".into() });
        tray.now = Now { sessions: vec![session("Add a column", State::Working)] };
        tray.look();
        let mut seen = |mood| {
            tray.take(Event::Seen(Some(Now { sessions: vec![session("Add a column", mood)] })));
            tray.now.sessions[0].mood
        };
        assert_eq!(seen(State::Open), State::Working);
        assert_eq!(seen(State::Idle), State::Idle);
        let texts = words().news;
        assert_eq!(tray.news.take(&tray.now, &texts).unwrap().body, texts.done);
    }
    #[test]
    fn a_window_that_opens_for_a_session_hears_which() {
        let door = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let window = std::net::TcpStream::connect(door.local_addr().unwrap()).unwrap();
        let mut tray = Tray::new(Start { app: "nothing".into(), file: "nothing".into() });
        tray.opening = Some((Instant::now(), Some("7".into())));
        assert!(tray.take(Event::Joined(1, door.accept().unwrap().0, Say::default())));
        let mut heard = String::new();
        std::io::BufRead::read_line(&mut std::io::BufReader::new(window), &mut heard).unwrap();
        assert_eq!(heard, "{\"show\":\"7\"}\n");
        assert!(tray.opening.is_none());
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
        let many = Now { sessions: (0..20).map(|_| session("x", State::Waiting)).collect() };
        let rows = rows(&words(), &many, None);
        assert_eq!(rows.iter().filter(|r| matches!(r, Row::Do(id, _) if id == "show 7")).count(), NAMES);
        assert!(tip(&rows).chars().count() < 127);
    }
}
