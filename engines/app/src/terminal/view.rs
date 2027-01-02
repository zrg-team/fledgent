//! What a page sees of a terminal. The program of the terminal knows the picture, so nothing has to
//! be kept here, and nothing arrives while nobody looks. A page that comes, or that has fallen
//! behind, gets the picture first and then everything new.
use super::host::{Draft, Line, Wire};
use crate::types::now;
use parking_lot::{Condvar, Mutex, MutexGuard};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    sync::Arc,
    time::{Duration, Instant},
};

/// A question for more output is answered after this long, even when there is none.
const PATIENCE: Duration = Duration::from_secs(20);
/// Takes the place of a new size in the output. Terminals ignore this sign.
const RESIZED: &str = "\0";
/// How much of the output stays after it was read, for a second window. In bytes.
const KEPT: u64 = 65_536;
/// With this much that nobody has read yet, the terminal has to wait.
const PLENTY: u64 = 524_288;
/// A page asks again at once. When it has not for this long, nobody looks any more.
const GONE: Duration = Duration::from_secs(3);
/// How much stays of the output of a program from before there were pictures.
const ALL_KEPT: usize = 1_000_000;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Size {
    pub cols: f64,
    pub rows: f64,
}
/// A part of the output. `from` is later than asked when the start is no longer kept. The text is
/// laid out for `size`, so it has to be shown in that size.
#[derive(Serialize, Debug, PartialEq)]
pub struct Part {
    pub text: String,
    pub from: u64,
    pub to: u64,
    pub size: Size,
    /// There is more output already.
    pub more: bool,
    /// The program has ended, and this was the last part.
    pub ended: bool,
}
/// The recent rows of a terminal, with their colors.
#[derive(Clone)]
pub struct Shown {
    pub text: Arc<str>,
    /// How wide a row is. A program from before this was needed does not say it.
    pub cols: Option<usize>,
    pub draft: Option<Draft>,
}
struct Picture {
    text: String,
    at: u64,
    size: Size,
}
/// Output in order, with the sizes that it was laid out for.
struct Output {
    /// The place of the first kept byte in the whole output.
    start: u64,
    text: String,
    /// From which place on which size was used.
    sizes: Vec<(u64, Size)>,
}
/// The last place up to `at` that is not inside of a sign.
fn whole(text: &str, at: usize) -> usize {
    (0..=at.min(text.len())).rev().find(|&at| text.is_char_boundary(at)).unwrap_or(0)
}
impl Output {
    fn last(&self) -> u64 {
        self.start + self.text.len() as u64
    }
    fn begin(&mut self, at: u64, size: Option<Size>) {
        let size = size.unwrap_or(self.sizes[self.sizes.len() - 1].1);
        *self = Output { start: at, text: String::new(), sizes: vec![(at, size)] };
    }
    fn add(&mut self, text: &str, size: Option<Size>) {
        if let Some(size) = size {
            self.sizes.push((self.last(), size));
        }
        self.text += text;
    }
    fn forget(&mut self, until: u64) {
        let cut = whole(&self.text, until.saturating_sub(self.start) as usize);
        self.text.drain(..cut);
        self.start += cut as u64;
        let first = self.sizes.iter().rposition(|(at, _)| *at <= self.start).unwrap_or(0);
        self.sizes.drain(..first);
        if self.text.is_empty() {
            self.text = String::new();
        }
    }
    fn part(&self, from: u64, ended: bool) -> Part {
        let from = from.clamp(self.start, self.last());
        let begin = whole(&self.text, (from - self.start) as usize);
        let at = self.start + begin as u64;
        let next = self.sizes.iter().find(|(place, _)| *place > at);
        let to = next.map_or(self.last(), |(place, _)| *place);
        let size = self.sizes.iter().rfind(|(place, _)| *place <= at).unwrap_or(&self.sizes[0]).1;
        let text = self.text[begin..(to - self.start) as usize].to_owned();
        Part { text, from: at, to, size, more: to < self.last(), ended: ended && to == self.last() }
    }
}
struct Seen {
    out: Output,
    ended: bool,
    closed: bool,
    /// Goes up with everything that a waiting page wants to know.
    news: u64,
    picture: Option<Arc<Picture>>,
    preview: Option<(Instant, String)>,
    /// The newest of them for whoever looks at a question there. It stays until the next one.
    shown: Option<Shown>,
    /// The terminal says what is new.
    looks: bool,
    /// The picture that was asked for, and how many pages wait for it.
    asked: bool,
    waiting: usize,
    answers: u64,
    answer: Option<Arc<Picture>>,
    /// How far the fastest page has read.
    read: u64,
    readers: usize,
    /// When the last page has stopped to ask.
    left: Option<Instant>,
}
pub struct View {
    /// For a program from before there were pictures. It says all of its output, and only once.
    all: bool,
    wire: Arc<Wire>,
    seen: Mutex<Seen>,
    changed: Condvar,
}
impl View {
    pub fn new(size: Size, all: bool, wire: Arc<Wire>) -> Self {
        // Places only go up, also when this process starts again and an open page goes on asking.
        let start = if all { 0 } else { now() as u64 * 1000 };
        let seen = Seen {
            out: Output { start, text: String::new(), sizes: vec![(start, size)] },
            ended: false,
            closed: false,
            news: 0,
            picture: None,
            preview: None,
            shown: None,
            looks: false,
            asked: false,
            waiting: 0,
            answers: 0,
            answer: None,
            read: 0,
            readers: 0,
            left: None,
        };
        View { all, wire, seen: Mutex::new(seen), changed: Condvar::new() }
    }
    fn wake(&self, seen: &mut Seen) {
        seen.news += 1;
        self.changed.notify_all();
    }
    /// What is new after `from`. A page that was not there before starts with 0.
    pub fn read(&self, from: u64, now: bool) -> Part {
        let until = Instant::now() + PATIENCE;
        let mut seen = self.seen.lock();
        self.leave(&mut seen);
        seen.readers += 1;
        seen.left = None;
        let mut waited = now;
        let part = loop {
            let lost = !self.all && (from < seen.out.start || from > seen.out.last());
            if lost {
                let picture = self.look(&mut seen);
                if let Some(Picture { text, at, size }) = picture.as_deref() {
                    self.reach(&mut seen, *at);
                    let ended = seen.ended && *at == seen.out.last();
                    let (text, at, size) = (text.clone(), *at, *size);
                    break Part { text, from: at, to: at, size, more: false, ended };
                }
            } else {
                self.reach(&mut seen, from);
            }
            if waited || seen.ended || seen.closed || from < seen.out.last() {
                break seen.out.part(from, seen.ended);
            }
            let (mine, left) = (seen.news, until.saturating_duration_since(Instant::now()));
            let quiet = |seen: &mut Seen| seen.news == mine && !seen.closed;
            self.changed.wait_while_for(&mut seen, quiet, left);
            waited = true;
        };
        seen.readers -= 1;
        if seen.readers == 0 {
            seen.left = Some(Instant::now());
        }
        part
    }
    /// Request the next changed sample and take the previous one. Older
    /// helpers ignore this request and still stream via the session log.
    pub(super) fn tail(&self, since: Instant) -> Option<String> {
        let mut seen = self.seen.lock();
        if self.all || seen.ended || seen.closed {
            return None;
        }
        self.wire.tell(&json!("preview"));
        seen.preview.take().filter(|(at, _)| *at >= since).map(|(_, text)| text)
    }
    /// The recent rows as they were known last. The next look has those of this moment, because the
    /// terminal only says something when they have changed.
    pub(super) fn shown(&self) -> Option<Shown> {
        let seen = self.seen.lock();
        if self.all || seen.ended || seen.closed {
            return None;
        }
        self.wire.tell(&json!("preview"));
        seen.shown.clone()
    }
    /// The picture as it is now. There is none when the program ended without a word.
    fn look(&self, seen: &mut MutexGuard<Seen>) -> Option<Arc<Picture>> {
        if seen.ended || seen.closed || seen.picture.is_some() {
            return seen.picture.clone();
        }
        if !seen.asked {
            seen.asked = true;
            self.wire.tell(&json!({ "look": true }));
        }
        self.wire.hold(false);
        seen.waiting += 1;
        let mine = seen.answers;
        let open = |seen: &mut Seen| seen.answers == mine && !seen.closed;
        self.changed.wait_while(seen, open);
        let picture = seen.answer.clone();
        seen.waiting -= 1;
        if seen.waiting == 0 {
            seen.answer = None;
        }
        picture
    }
    fn answer(&self, seen: &mut Seen) {
        seen.answers += 1;
        seen.answer = seen.picture.clone().filter(|_| seen.waiting > 0);
        seen.asked = false;
        self.changed.notify_all();
    }
    fn reach(&self, seen: &mut Seen, at: u64) {
        if at > seen.read {
            seen.read = at;
            // Also when nothing new comes after it.
            self.make_room(seen);
        }
        if seen.out.last().saturating_sub(seen.read) <= PLENTY {
            self.wire.hold(false);
        }
    }
    /// Lets go of what was read, apart from a little for a second window.
    fn make_room(&self, seen: &mut Seen) {
        let old = seen.read.min(seen.out.last()).saturating_sub(KEPT);
        if !self.all && old.saturating_sub(seen.out.start) > KEPT {
            seen.out.forget(old);
        }
    }
    pub fn hear(&self, line: &Line) {
        let mut seen = self.seen.lock();
        if let Some(text) = &line.preview {
            seen.preview = Some((Instant::now(), text.clone()));
            let cols = line.cols.map(|cols| cols as usize);
            seen.shown = Some(Shown { text: text.as_str().into(), cols, draft: line.draft });
            return;
        }
        self.leave(&mut seen);
        let size = line.cols.zip(line.rows).map(|(cols, rows)| Size { cols, rows });
        if self.all {
            return self.repeat(&mut seen, line, size);
        }
        if let (Some(screen), Some(size)) = (&line.screen, size) {
            if line.gap {
                let at = seen.out.last() + 1;
                seen.out.begin(at, Some(size));
                self.wake(&mut seen);
            }
            let at = seen.out.last();
            seen.looks = true;
            seen.picture = Some(Arc::new(Picture { text: screen.clone(), at, size }));
            self.answer(&mut seen);
        } else if seen.looks
            && (size.is_some() || line.data.as_ref().is_some_and(|d| !d.is_empty()))
        {
            seen.picture = None;
            seen.out.add(line.data.as_deref().unwrap_or(RESIZED), size);
            self.wake(&mut seen);
            self.make_room(&mut seen);
            if seen.out.last().saturating_sub(seen.read) > PLENTY && !seen.asked {
                self.wire.hold(true);
            }
        }
    }
    fn repeat(&self, seen: &mut Seen, line: &Line, size: Option<Size>) {
        match (line.from, size) {
            (Some(from), size) => seen.out.begin(from, size),
            (None, Some(_)) => seen.out.add(RESIZED, size),
            _ => {}
        }
        seen.out.add(line.data.as_deref().unwrap_or_default(), None);
        self.wake(seen);
        let text = &seen.out.text;
        if text.len() > ALL_KEPT {
            // Cut at the end of a line, so that no control sequence is left in half.
            let least = whole(text, text.len() - ALL_KEPT * 4 / 5);
            let cut = text[least..].find('\n').map_or(0, |at| least + at + 1) as u64;
            let until = seen.out.start + cut;
            seen.out.forget(until);
        }
    }
    /// The program has ended.
    pub fn end(&self) {
        let mut seen = self.seen.lock();
        seen.ended = true;
        self.answer(&mut seen);
        self.wake(&mut seen);
    }
    /// Answers all who still wait, because nothing more will come.
    pub fn close(&self) {
        let mut seen = self.seen.lock();
        seen.closed = true;
        self.answer(&mut seen);
        self.wake(&mut seen);
    }
    #[cfg(test)]
    pub fn kept(&self) -> usize {
        self.seen.lock().out.text.len()
    }
    /// Lets go of what nobody reads any more. It is called from time to time.
    pub fn tidy(&self) {
        self.leave(&mut self.seen.lock());
    }
    fn leave(&self, seen: &mut Seen) {
        if self.all || seen.left.is_none_or(|left| left.elapsed() < GONE) {
            return;
        }
        seen.left = None;
        self.wire.hold(false);
        let last = seen.out.last();
        if seen.ended {
            seen.out.forget(last);
        } else if seen.looks {
            seen.looks = false;
            seen.picture = None;
            self.wire.tell(&json!({ "look": false }));
            seen.out.begin(last + 1, None);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;
    use std::thread;
    const SMALL: Size = Size { cols: 40.0, rows: 10.0 };
    const LARGE: Size = Size { cols: 90.0, rows: 30.0 };
    fn hear(view: &View, line: Value) {
        view.hear(&serde_json::from_value(line).unwrap());
    }
    #[test]
    fn sampling_does_not_subscribe_or_consume_terminal_output() {
        let wire = Arc::new(Wire::default());
        let view = View::new(SMALL, false, wire.clone());
        let since = Instant::now();
        assert!(view.tail(since).is_none());
        assert_eq!(wire.told(), "\"preview\"\n");
        hear(&view, json!({"preview":"hello"}));
        assert_eq!(view.tail(since).as_deref(), Some("hello"));
        assert!(view.tail(since).is_none());
        let part = first(&view, "screen");
        hear(&view, json!({"data":"more"}));
        hear(&view, json!({"preview":"hello again"}));
        assert_eq!(view.tail(since).as_deref(), Some("hello again"));
        // Another reader has them as well, and they stay the same until there are others.
        let shown = || view.shown().map(|x| (x.text.to_string(), x.cols));
        assert_eq!((shown(), shown()), (Some(("hello again".into(), None)), shown()));
        hear(&view, json!({"preview":"wide","cols":120}));
        assert_eq!(shown(), Some(("wide".into(), Some(120))));
        assert_eq!(view.read(part.to, true).text, "more");
    }
    /// Reads from the start, and answers the question for the picture.
    fn first(view: &View, screen: &str) -> Part {
        thread::scope(|scope| {
            let part = scope.spawn(|| view.read(0, false));
            while !view.seen.lock().asked {
                thread::sleep(Duration::from_millis(1));
            }
            hear(view, json!({ "screen": screen, "gap": true, "cols": 40, "rows": 10 }));
            part.join().unwrap()
        })
    }
    #[test]
    fn a_page_asks_for_the_picture_and_goes_on_from_there() {
        let wire = Arc::new(Wire::default());
        let view = View::new(LARGE, false, wire.clone());
        // Nobody looks, so nothing is kept.
        hear(&view, json!({ "data": "unseen" }));
        assert_eq!(view.kept(), 0);
        let part = first(&view, "picture");
        assert_eq!(wire.told(), "{\"look\":true}\n");
        assert_eq!((&*part.text, part.size, part.more), ("picture", SMALL, false));
        assert_eq!(part.from, part.to, "a picture is no output");
        hear(&view, json!({ "data": "one" }));
        hear(&view, json!({ "cols": 90, "rows": 30 }));
        hear(&view, json!({ "data": "two" }));
        // Each part is for one size.
        let one = view.read(part.to, false);
        assert_eq!((&*one.text, one.size, one.more), ("one", SMALL, true));
        let two = view.read(one.to, false);
        assert_eq!((&*two.text, two.size, two.more), ("\0two", LARGE, false));
        let nothing = view.read(two.to, true);
        assert_eq!((&*nothing.text, nothing.ended), ("", false));
        view.end();
        assert!(view.read(two.to, false).ended);
        // There is no picture of a program that has ended after its last words, only these.
        assert_eq!(&*view.read(0, false).text, "one");
    }
    #[test]
    fn a_picture_after_a_gap_starts_again() {
        let view = View::new(SMALL, false, Arc::default());
        let part = first(&view, "before");
        hear(&view, json!({ "data": "lost" }));
        hear(&view, json!({ "screen": "after", "gap": true, "cols": 40, "rows": 10 }));
        let next = view.read(part.to, false);
        assert_eq!((&*next.text, view.kept()), ("after", 0));
        assert!(next.from > part.to + 4);
    }
    #[test]
    fn a_terminal_waits_while_nobody_reads() {
        let wire = Arc::new(Wire::default());
        let view = View::new(SMALL, false, wire.clone());
        let part = first(&view, "x");
        hear(&view, json!({ "data": "ầ".repeat(100_000) }));
        assert!(!wire.is_held());
        hear(&view, json!({ "data": "ầ".repeat(100_000) }));
        assert!(wire.is_held());
        let all = view.read(part.to, false);
        assert!(!wire.is_held() || all.text.len() == 600_000);
        view.read(all.to, true);
        assert!(!wire.is_held());
        // What was read makes room, and never cuts a sign in half.
        assert!(view.kept() <= KEPT as usize + 8, "{}", view.kept());
        hear(&view, json!({ "data": "." }));
        assert!(view.kept() <= KEPT as usize + 8, "{}", view.kept());
        assert!(view.read(all.to - KEPT + 1, false).text.starts_with('ầ'));
        view.close();
        assert_eq!(view.read(all.to + 1, false).text, "");
    }
    #[test]
    fn a_place_is_never_inside_of_a_sign() {
        assert_eq!([0, 1, 2, 3, 4, 9].map(|at| whole("aầb", at)), [0, 1, 1, 1, 4, 5]);
    }
}
