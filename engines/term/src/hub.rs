//! The connection to the app. The terminal does not belong to one window: the app can close or
//! start again and then looks at the same terminal, and two windows can look at the same time.
//!
//! A connection stays quiet until it wants to look. Then it gets the picture as it is now, and
//! after that everything new, until it looks away. Nobody has to keep what a terminal has shown.
use crate::{draft::Draft, screen::Terminal};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    io::{self, BufRead, BufReader, Read, Write},
    mem::take,
    net::{Ipv4Addr, Shutdown, TcpListener, TcpStream},
    panic::{catch_unwind, AssertUnwindSafe},
    sync::{Arc, Condvar, Mutex, MutexGuard},
    thread,
    time::{Duration, Instant},
};

/// A window that is this far behind gets the picture instead of all that it has missed.
const BEHIND: usize = 1_000_000;
/// New output goes out at once. What comes this soon after it waits a little and goes together,
/// because a screen does not show more pictures than that, and each one is a request of the page.
const PACE: Duration = Duration::from_millis(8);
/// A program can end before the app, which has just started this one, is connected. Its last words are
/// kept for that long.
const FIRST: Duration = Duration::from_secs(5);

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Size {
    pub cols: u16,
    pub rows: u16,
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Act {
    Write(String),
    Resize { cols: u16, rows: u16 },
    Stop,
    Look(bool),
    Preview,
}

/// Other programs of this computer can reach the port too. Only the app knows both words: it
/// says the first one, and knows by the second one that it talks to this program.
#[derive(Clone)]
pub struct Words {
    pub key: String,
    pub proof: String,
}

enum News {
    Data(String),
    Other(String),
}

/// One connection. A thread of its own writes to it, so a window that hangs holds up nobody.
struct Line {
    id: u64,
    stream: TcpStream,
    news: VecDeque<News>,
    waiting: usize,
    looks: bool,
    /// An app from before there were pictures looks all the time and gets everything as output.
    old: bool,
    /// It fell too far behind, so the next that it gets is the picture.
    lost: bool,
    ends: bool,
}

struct State {
    terminal: Terminal,
    draft: Draft,
    size: Size,
    lines: Vec<Line>,
    /// When the last window left, and when the terminal last showed something.
    left: Instant,
    shown: Instant,
    next: u64,
    /// How the program ended.
    over: Option<u32>,
}

#[derive(Clone)]
pub struct Hub(Arc<(Mutex<State>, Condvar)>);

fn terminal_of(size: Size) -> Terminal {
    Terminal::new(size.cols.into(), size.rows.into(), cfg!(windows))
}

impl Hub {
    pub fn new(size: Size) -> Self {
        let now = Instant::now();
        let terminal = terminal_of(size);
        let state = State {
            terminal,
            draft: Draft::default(),
            size,
            lines: vec![],
            left: now,
            shown: now,
            next: 0,
            over: None,
        };
        Self(Arc::new((Mutex::new(state), Condvar::new())))
    }
    fn state(&self) -> MutexGuard<'_, State> {
        self.0 .0.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn changed(&self) {
        self.0 .1.notify_all();
    }
    /// Shows new output. Returns what the program has asked and no window can answer.
    pub fn show(&self, text: &str) -> String {
        let mut s = self.state();
        s.draw(|terminal| terminal.show(text));
        s.shown = Instant::now();
        let mut seen = false;
        for line in s.lines.iter_mut().filter(|line| line.looks) {
            line.add(text);
            seen = true;
        }
        let answers = s.terminal.answers();
        self.changed();
        if seen {
            String::new()
        } else {
            answers
        }
    }
    pub fn typed(&self, text: &str) {
        self.state().draft.typed(text);
    }
    pub fn resized(&self, size: Size) {
        let mut s = self.state();
        s.size = size;
        s.draw(|terminal| terminal.screen.resize(size.cols.into(), size.rows.into()));
        s.shown = Instant::now();
        for line in s.lines.iter_mut().filter(|line| line.looks) {
            line.say(&json!({ "cols": size.cols, "rows": size.rows }));
        }
        self.changed();
    }
    /// Says how the program ended, and waits until the windows have heard it. Each one keeps the
    /// last picture, because nobody can ask for it later.
    pub fn end(&self, code: u32) {
        {
            let mut s = self.state();
            let picture = s.picture();
            s.over = Some(code);
            s.lines.iter_mut().for_each(|line| line.end(&picture, code));
            self.changed();
        }
        let start = Instant::now();
        let waits = |s: &State| {
            let most = if s.next == 0 { FIRST } else { Duration::from_secs(15) };
            start.elapsed() < most && (s.next == 0 || !s.lines.is_empty())
        };
        while waits(&self.state()) {
            thread::sleep(Duration::from_millis(10));
        }
    }
    /// How long nobody has been looking, and for how long nothing has happened.
    pub fn alone(&self) -> Option<(Duration, Duration)> {
        let s = self.state();
        s.lines.is_empty().then(|| (s.left.elapsed(), s.shown.elapsed()))
    }
    /// Listens on this computer only, and returns the port.
    pub fn open(&self, words: Words, act: impl Fn(Act) + Send + Sync + 'static) -> io::Result<u16> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        let port = listener.local_addr()?.port();
        let (hub, act) = (self.clone(), Arc::new(act));
        thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let (hub, words, act) = (hub.clone(), words.clone(), act.clone());
                thread::spawn(move || hub.serve(stream, &words, &*act));
            }
        });
        Ok(port)
    }
    fn serve(&self, stream: TcpStream, words: &Words, act: &dyn Fn(Act)) -> Option<()> {
        stream.set_write_timeout(Some(Duration::from_secs(15))).ok()?;
        stream.set_nodelay(true).ok()?;
        let mut input = BufReader::new(stream.try_clone().ok()?);
        // Windows keeps this limit with each copy of the stream, so it is set and lifted on one.
        input.get_ref().set_read_timeout(Some(Duration::from_secs(5))).ok()?;
        let mut said = String::new();
        input.by_ref().take(200).read_line(&mut said).ok()?;
        let said = said.trim_end();
        let old = said == words.key;
        if !old && ![" 2", " 3"].iter().any(|v| said.strip_suffix(v) == Some(&words.key)) {
            return None;
        }
        input.get_ref().set_read_timeout(None).ok()?;
        let mut output = stream.try_clone().ok()?;
        output.write_all(format!("{}\n", json!({ "proof": words.proof })).as_bytes()).ok()?;
        let id = self.state().join(stream, old);
        let hub = self.clone();
        thread::spawn(move || hub.write(id, output));
        let mut last_preview = None;
        for line in input.lines().map_while(Result::ok) {
            match serde_json::from_str(&line) {
                Ok(Act::Preview) => {
                    // Sampling a chat reply must not attach an interactive reader
                    // or change who answers terminal queries.
                    let mut s = self.state();
                    let now = Some((s.shown, s.draft.left()));
                    if last_preview != now {
                        last_preview = now;
                        let text = catch_unwind(AssertUnwindSafe(|| s.terminal.screen.preview()));
                        // Rows that go on are one line in it, and the width tells where each begins.
                        let (cols, left) = (s.terminal.screen.cols, s.draft.left());
                        if let Some(line) = s.lines.iter_mut().find(|line| line.id == id) {
                            line.say(&json!({"preview": text.unwrap_or_default(), "cols": cols, "draft": left}));
                            self.changed();
                        }
                    }
                }
                Ok(Act::Look(looks)) => {
                    self.state().look(id, looks);
                    self.changed();
                }
                Ok(what) => act(what),
                Err(_) => {}
            }
        }
        let mut s = self.state();
        s.lines.retain(|line| line.id != id);
        s.left = Instant::now();
        self.changed();
        None
    }
    /// Brings the news of one connection to it, until it is gone.
    fn write(&self, id: u64, mut stream: TcpStream) {
        let mut sent: Option<Instant> = None;
        let mut s = self.state();
        while let Some(at) = s.lines.iter().position(|line| line.id == id) {
            let early = sent.and_then(|at| PACE.checked_sub(at.elapsed()));
            if let (Some(early), [News::Data(_)]) = (early, s.lines[at].news.make_contiguous()) {
                drop(s);
                thread::sleep(early);
                s = self.state();
                sent = None;
                continue;
            }
            if take(&mut s.lines[at].lost) {
                let picture = s.picture();
                s.lines[at].draw(&picture, true);
            }
            let line = &mut s.lines[at];
            let Some(news) = line.news.pop_front() else {
                if line.ends {
                    let _ = stream.shutdown(Shutdown::Write);
                    return;
                }
                s = self.0 .1.wait(s).unwrap_or_else(|e| e.into_inner());
                continue;
            };
            let text = match news {
                News::Data(text) => {
                    line.waiting -= text.len();
                    sent = Some(Instant::now());
                    json!({ "data": text }).to_string()
                }
                News::Other(text) => text,
            };
            drop(s);
            if stream.write_all((text + "\n").as_bytes()).is_err() {
                // The reader of a closed connection takes it off the list.
                let _ = stream.shutdown(Shutdown::Both);
                return;
            }
            s = self.state();
        }
    }
}

impl State {
    /// A mistake here must not end the program of the user. The picture then begins anew.
    fn draw(&mut self, change: impl FnOnce(&mut Terminal)) {
        if catch_unwind(AssertUnwindSafe(|| change(&mut self.terminal))).is_err() {
            self.terminal = terminal_of(self.size);
        }
    }
    fn picture(&self) -> Value {
        let picture = catch_unwind(AssertUnwindSafe(|| self.terminal.screen.picture()));
        json!({ "screen": picture.unwrap_or_default(), "cols": self.size.cols, "rows": self.size.rows })
    }
    fn join(&mut self, stream: TcpStream, old: bool) -> u64 {
        self.next += 1;
        let id = self.next;
        let news = VecDeque::new();
        let mut line =
            Line { id, stream, news, waiting: 0, looks: old, old, lost: false, ends: false };
        if old {
            line.say(&json!({ "from": 0, "cols": self.size.cols, "rows": self.size.rows }));
            line.say(&json!({ "data": self.picture()["screen"] }));
        }
        if let Some(code) = self.over {
            line.end(&self.picture(), code);
        }
        self.lines.push(line);
        id
    }
    fn look(&mut self, id: u64, looks: bool) {
        let picture = looks.then(|| self.picture());
        let Some(line) = self.lines.iter_mut().find(|line| line.id == id) else { return };
        // It already gets the last picture, and how the program ended.
        if line.ends {
            return;
        }
        let gap = !line.looks || line.lost;
        line.looks = looks;
        line.lost = false;
        match picture {
            Some(picture) => line.draw(&picture, gap),
            None => line.forget(),
        }
    }
}

impl Line {
    fn say(&mut self, what: &Value) {
        self.news.push_back(News::Other(what.to_string()));
    }
    /// The last picture, and how the program ended.
    fn end(&mut self, picture: &Value, code: u32) {
        if !self.old {
            let gap = !self.looks || take(&mut self.lost);
            self.draw(picture, gap);
        }
        self.say(&json!({ "exit": code }));
        self.ends = true;
    }
    /// `gap` says that the picture does not follow what came before it.
    fn draw(&mut self, picture: &Value, gap: bool) {
        if gap {
            self.forget();
        }
        let mut picture = picture.clone();
        picture["gap"] = gap.into();
        self.say(&picture);
    }
    fn forget(&mut self) {
        self.news.clear();
        self.waiting = 0;
    }
    fn add(&mut self, text: &str) {
        if self.lost {
            return;
        }
        self.waiting += text.len();
        if self.waiting > BEHIND {
            if self.old {
                let _ = self.stream.shutdown(Shutdown::Both);
            }
            self.forget();
            self.lost = true;
        } else if let Some(News::Data(last)) = self.news.back_mut() {
            last.push_str(text);
        } else {
            self.news.push_back(News::Data(text.to_owned()));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_window_that_comes_after_the_end_still_hears_it() {
        let hub = Hub::new(Size { cols: 40, rows: 5 });
        let words = Words { key: "key".into(), proof: "proof".into() };
        let port = hub.open(words, |_| {}).unwrap();
        hub.show("bad option");
        let own = hub.clone();
        let start = Instant::now();
        let end = thread::spawn(move || own.end(9));
        thread::sleep(Duration::from_millis(200));
        assert!(!end.is_finished());
        let mut socket = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        // The app asks for the picture at once.
        socket.write_all(b"key 2\n{\"look\":true}\n").unwrap();
        let mut said = String::new();
        socket.try_clone().unwrap().read_to_string(&mut said).unwrap();
        let said: Vec<Value> = said.lines().map(|x| serde_json::from_str(x).unwrap()).collect();
        assert_eq!(said[0]["proof"], "proof");
        assert!(said
            .iter()
            .any(|x| x["screen"].as_str().is_some_and(|x| x.contains("bad option"))));
        assert_eq!(said.iter().filter_map(|x| x["exit"].as_u64()).collect::<Vec<_>>(), [9]);
        drop(socket);
        end.join().unwrap();
        // Nothing holds it up once the window has gone.
        assert!(start.elapsed() < FIRST);
    }
}
