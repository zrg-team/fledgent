//! What a session asks the user, as its screen shows it, and the keys that answer. A client shows
//! a question as a list, and a key in it can mean something else a moment later. So every key is
//! for what is really there: the list is read before each of them, and what it has done after it.
use crate::{fault, fault::Res, terminal::Shown};
use fledgent_js as js;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// The agent has questions of its own.
    Question,
    /// The client asks before it does something.
    Approval,
    /// The agent wants to begin with its plan.
    Plan,
}
/// As `engines/live` says it. Only the screen knows the choices for an approval and for a plan.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Asks {
    pub id: String,
    pub kind: Kind,
    /// The session does not wait, and the next message is the answer.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub message: bool,
    pub title: Option<String>,
    pub about: Option<String>,
    pub text: Option<String>,
    pub questions: Vec<Choice>,
}
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Choice {
    pub header: Option<String>,
    pub text: String,
    pub many: bool,
    pub own: bool,
    pub options: Vec<Pick>,
}
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Pick {
    pub label: String,
    pub about: Option<String>,
}
/// The chosen options of one question by their place, or an answer in other words.
#[derive(Deserialize, Clone, Default, Debug)]
pub struct Answer {
    pub picks: Vec<usize>,
    pub text: Option<String>,
}
impl Answer {
    pub fn is_empty(&self) -> bool {
        self.picks.is_empty() && self.text.is_none()
    }
    /// Whether it can be one for this question.
    pub fn fits(&self, q: &Choice) -> bool {
        let (known, text) = (self.picks.iter().all(|i| *i < q.options.len()), self.text.is_some());
        known && (q.own || !text) && (q.many || self.picks.len() + usize::from(text) <= 1)
    }
}

/// The letters and digits of a text. A client wraps, shortens and decorates all others.
pub fn plain(text: &str) -> String {
    text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect()
}
/// One of them can be shortened.
fn same(a: &str, b: &str) -> bool {
    let (x, y) = (plain(a), plain(b));
    if x.is_empty() || y.is_empty() {
        return a.trim() == b.trim();
    }
    x.starts_with(&y) || y.starts_with(&x)
}

/// The rows of a terminal as somebody sees them.
pub struct Screen {
    pub rows: Vec<String>,
    /// With the colors.
    pub raw: std::sync::Arc<str>,
    pub cols: Option<usize>,
}
/// How many places a sign takes.
fn size(c: char) -> usize {
    match c as u32 {
        0x300..=0x36f | 0x200b..=0x200f | 0xfe00..=0xfe0f => 0,
        0x1100..=0x115f
        | 0x2e80..=0xa4cf
        | 0xac00..=0xd7a3
        | 0xf900..=0xfaff
        | 0xfe30..=0xfe6f
        | 0xff00..=0xff60
        | 0xffe0..=0xffe6
        | 0x1f300..=0x1f64f
        | 0x1f900..=0x1f9ff
        | 0x20000..=0x3fffd => 2,
        _ => 1,
    }
}
/// A program from before the width was said draws a line or an edge, and those have it.
fn width(lines: &[String]) -> Option<usize> {
    let rule = |line: &String| {
        let parts = line.split(|c| !matches!(c, '─' | '▔'));
        parts.map(|part| part.chars().count()).max()
    };
    let rule = lines.iter().filter_map(rule).max().filter(|n| *n >= 30);
    rule.or_else(|| {
        lines.iter().rev().find_map(|line| {
            let edges: Vec<_> = line.chars().enumerate().filter(|(_, c)| *c == '┃').collect();
            edges.windows(2).map(|two| two[1].0 - two[0].0).min().filter(|n| *n >= 30)
        })
    })
}
impl Screen {
    pub fn new(shown: &Shown) -> Self {
        let styles = js::pattern!(
            r"\x1b\[(\d*)C|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;:?]*[ -\/]*[@-~]|\x1b[()*+]."
        );
        let text = styles.replace_all(&shown.text, |found: &js::Captures| match found.get(1) {
            Some(n) => " ".repeat(n.as_str().parse().unwrap_or(1).min(1000)),
            None => String::new(),
        });
        let lines: Vec<String> = text.split('\n').map(str::to_owned).collect();
        let cols = shown.cols.or_else(|| width(&lines)).filter(|n| *n > 0);
        let mut rows = Vec::new();
        for line in lines {
            let (mut row, mut wide) = (String::new(), 0);
            for c in line.chars() {
                let next = size(c);
                if cols.is_some_and(|cols| wide + next > cols) {
                    rows.push(std::mem::take(&mut row).trim_end().to_owned());
                    wide = 0;
                }
                row.push(c);
                wide += next;
            }
            rows.push(row.trim_end().to_owned());
        }
        while rows.last().is_some_and(String::is_empty) {
            rows.pop();
        }
        Screen { rows, raw: shown.text.clone(), cols }
    }
    /// The last rows that are not empty, as one text.
    pub fn end(&self, most: usize) -> String {
        let last = self.rows.iter().rev().filter(|row| !row.trim().is_empty()).take(most);
        last.cloned().collect::<Vec<_>>().join("\n")
    }
    /// The last list whose entries have numbers, when little comes after it.
    pub fn numbered(&self) -> Option<List> {
        let first = self.rows.iter().rposition(|row| entry(row).is_some_and(|x| x.number == 1))?;
        let mut list = List { from: first, to: first, lines: vec![], at: None };
        let (mut place, mut full) = (0, false);
        let mut i = first;
        while let Some(row) = self.rows.get(i) {
            if row.trim_matches(FRAME).is_empty() {
                // Some lists have room between their entries.
                let next = self.rows.get(i + 1).and_then(|row| entry(row));
                if next.is_none_or(|x| x.number != list.lines.len() + 1) {
                    break;
                }
            } else if let Some(x) = entry(row).filter(|x| x.number == list.lines.len() + 1) {
                place = x.place;
                if x.marked {
                    list.at = Some(list.lines.len());
                }
                full = self.is_full(row, self.rows.get(i + 1));
                list.lines.push(x.line());
            } else if indent(row) > place {
                full = list.add(row, full) && self.is_full(row, self.rows.get(i + 1));
            } else {
                break;
            }
            i += 1;
            list.to = i;
        }
        let after = self.rows[list.to..].iter().filter(|row| !row.trim_matches(FRAME).is_empty());
        (list.lines.len() > 1 && after.count() <= 8).then_some(list)
    }
    /// The next word did not fit, so the next row goes on with the same text.
    pub fn is_full(&self, row: &str, next: Option<&String>) -> bool {
        let word = next.and_then(|next| next.trim_matches(FRAME).split(' ').next());
        let long = row.chars().count() + 1 + word.map_or(0, |word| word.chars().count());
        self.cols.is_some_and(|cols| long + 4 > cols)
    }
    /// The list for this question, when it is the one that is open.
    pub fn page(&self, q: &Choice) -> Option<List> {
        let list = self.numbered()?;
        let above = plain(&self.rows[list.from.saturating_sub(40)..list.from].concat());
        let text = plain(&q.text);
        let skipped = text.chars().count().saturating_sub(60);
        let end: String = text.chars().skip(skipped).collect();
        // A client can add a few words of its own below the question.
        let rest = above.rfind(&end).map(|at| above[at + end.len()..].chars().count());
        let known = |(i, o): (usize, &Pick)| {
            list.lines.get(i).is_some_and(|line| same(&line.label, &o.label))
        };
        let right = rest? <= 60 && q.options.iter().enumerate().all(known);
        right.then_some(list)
    }
}
/// The signs that a client draws around a list.
pub const FRAME: [char; 3] = [' ', '│', '┃'];
fn indent(row: &str) -> usize {
    row.chars().take_while(|c| FRAME.contains(c)).count()
}
#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    /// The key that chooses it.
    pub number: Option<usize>,
    pub label: String,
    pub about: Option<String>,
    /// Only where several can be chosen.
    pub ticked: Option<bool>,
}
/// A list on a screen.
#[derive(Clone, Debug, PartialEq)]
pub struct List {
    pub from: usize,
    /// The row after it.
    pub to: usize,
    pub lines: Vec<Line>,
    /// The one with the mark in front.
    pub at: Option<usize>,
}
impl List {
    /// A further row of the last entry. Tells whether it goes on with the label.
    pub fn add(&mut self, row: &str, goes_on: bool) -> bool {
        let text = row.trim_matches(FRAME);
        let Some(last) = self.lines.last_mut() else { return false };
        match &mut last.about {
            Some(about) => *about = format!("{about} {text}"),
            None if goes_on => {
                last.label = format!("{} {text}", last.label);
                return true;
            }
            None => last.about = Some(text.to_owned()),
        }
        false
    }
}
struct Entry {
    place: usize,
    marked: bool,
    number: usize,
    ticked: Option<bool>,
    text: String,
}
fn entry(row: &str) -> Option<Entry> {
    let form = js::pattern!(r"^([ │┃]*)(?:([❯›▸▶>])\s*)?(\d{1,2})\.\s+(?:\[(.)\]\s+)?(\S.*)$");
    let found = form.captures(row)?;
    let ticked = found.get(4).map(|sign| sign.as_str() != " ");
    Some(Entry {
        place: row[..found.get(3)?.start()].chars().count(),
        marked: found.get(2).is_some(),
        number: found[3].parse().ok()?,
        ticked,
        text: found[5].to_owned(),
    })
}
impl Entry {
    fn line(self) -> Line {
        // Some clients put the explanation beside it.
        let (label, about) = match self.text.split_once("  ") {
            Some((label, about)) => (label.to_owned(), Some(about.trim().to_owned())),
            None => (self.text, None),
        };
        Line { number: Some(self.number), label, about, ticked: self.ticked }
    }
}

/// A question of the client itself.
#[derive(Clone, Debug, PartialEq)]
pub struct Dialog {
    /// What it is about, in a few words.
    pub title: Option<String>,
    pub about: Option<String>,
    /// The command or the change.
    pub text: Option<String>,
    pub question: String,
    pub lines: Vec<Line>,
    pub at: Option<usize>,
    /// The last one of them takes an answer in other words.
    pub writes: bool,
    /// The one that says no. What to do instead is then the next message.
    pub refuses: Option<usize>,
}
impl Dialog {
    pub fn options(&self) -> &[Line] {
        &self.lines[..self.lines.len() - usize::from(self.writes)]
    }
    pub fn choice(&self) -> Choice {
        let pick = |x: &Line| Pick { label: x.label.clone(), about: x.about.clone() };
        Choice {
            header: None,
            text: self.question.clone(),
            many: false,
            own: self.writes || self.refuses.is_some(),
            options: self.options().iter().map(pick).collect(),
        }
    }
    /// The same dialog has the same one, wherever its mark is.
    pub fn mark(&self) -> String {
        let all = [&self.title, &self.text, &Some(self.question.clone())];
        let labels = self.lines.iter().map(|x| &*x.label);
        let all = all.iter().map(|x| x.as_deref().unwrap_or_default()).chain(labels);
        crate::project::short(&all.map(plain).collect::<Vec<_>>().join("|"))
    }
}
/// Rows without the room that all of them have in front.
pub fn block(rows: &[String]) -> Option<String> {
    let full = |row: &&String| !row.trim().is_empty();
    let from = rows.iter().position(|row| full(&row))?;
    let to = rows.iter().rposition(|row| full(&row))? + 1;
    let less = rows.iter().filter(full).map(|row| indent(row)).min().unwrap_or(0);
    let cut = |row: &String| row.chars().skip(less).collect::<String>();
    Some(rows[from..to].iter().map(cut).collect::<Vec<_>>().join("\n"))
}
/// The parts of a text between empty rows, each in one line.
pub fn parts(rows: &[String]) -> Vec<String> {
    let mut all = vec![];
    let mut open = false;
    for row in rows.iter().map(|row| row.trim_matches(FRAME)) {
        match (row.is_empty(), all.last_mut()) {
            (true, _) => open = false,
            (false, Some(last)) if open => *last = format!("{last} {row}"),
            (false, _) => {
                all.push(row.to_owned());
                open = true;
            }
        }
    }
    all
}

/// Where a session can be seen and answered.
pub trait Desk {
    fn press(&self, keys: &str) -> Res<()>;
    /// None as long as nobody knows what it shows.
    fn screen(&self) -> Option<Screen>;
    fn rest(&self, time: Duration);
}
pub type Read = fn(&Screen) -> Option<Dialog>;
const LOOK: Duration = Duration::from_millis(50);
/// A client shows what a key has done within a moment, also on a busy computer.
const LOOKS: usize = 100;
fn until<T>(desk: &dyn Desk, looks: usize, see: impl Fn(&Screen) -> Option<T>) -> Option<T> {
    for _ in 0..looks {
        if let Some(found) = desk.screen().and_then(|screen| see(&screen)) {
            return Some(found);
        }
        desk.rest(LOOK);
    }
    None
}
pub fn must<T>(desk: &dyn Desk, see: impl Fn(&Screen) -> Option<T>) -> Res<T> {
    until(desk, LOOKS, see).ok_or_else(|| fault!("askUnread"))
}
/// A text as it gets into a field. Keys in it would do something there.
pub fn pasted(text: &str) -> String {
    text.trim().replace(|c: char| c.is_control() && c != '\n', " ")
}
/// A client takes a pasted text as one piece, so that a new line in it does not send it too early.
fn paste(desk: &dyn Desk, text: &str) -> Res<()> {
    desk.press(&format!("\x1b[200~{}\x1b[201~", pasted(text)))
}
/// Whether the start of a text that was pasted can be seen, or the end of one that is higher than the
/// field. A client can shorten a long one to a few words in brackets.
fn holds(s: &Screen, text: &str) -> bool {
    let letters: Vec<char> = plain(text).chars().collect();
    let start: String = letters[..letters.len().min(12)].iter().collect();
    let last: String = letters[letters.len().saturating_sub(16)..].iter().collect();
    let end = s.end(40).split('\n').rev().collect::<String>();
    let seen = plain(&end);
    seen.contains(&start)
        || end.contains("[Pasted")
        || (text.lines().count() > 4 && seen.contains(&last))
}
/// Text for a field with one line. It waits until the client shows it.
pub fn write(desk: &dyn Desk, text: &str) -> Res<()> {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    paste(desk, &line)?;
    must(desk, |s| holds(s, &line).then_some(()))
}
/// The next message of the user. A client can ask something at any time, and then the Enter key
/// would answer that. So it is only pressed while there is nothing else than the message.
pub fn message(desk: &dyn Desk, read: Read, text: &str) -> Res<()> {
    hand_in(desk, &read, text, || true)
}
/// The same for a text that the user did not write. `alone` says at the last moment whether nothing
/// else is in the field. Otherwise it stays there, and the user decides.
pub fn hand_in(
    desk: &dyn Desk,
    read: &dyn Fn(&Screen) -> Option<Dialog>,
    text: &str,
    alone: impl Fn() -> bool,
) -> Res<()> {
    let free = |s: &Screen| read(s).is_none().then_some(());
    must(desk, free)?;
    paste(desk, text)?;
    must(desk, |s| free(s).filter(|()| holds(s, text)))?;
    // A client still puts the text in place when the Enter key comes at the same moment.
    desk.rest(Duration::from_millis(180));
    desk.screen().and_then(|s| free(&s)).filter(|()| alone()).ok_or_else(|| fault!("askStays"))?;
    desk.press("\r")
}
/// Moves the mark to one line of a dialog, step by step.
pub fn point(desk: &dyn Desk, read: Read, to: usize, [back, on]: [&str; 2]) -> Res<()> {
    for _ in 0..30 {
        let at = must(desk, |s| read(s).and_then(|d| d.at))?;
        if at == to {
            return Ok(());
        }
        desk.press(if at < to { on } else { back })?;
        must(desk, |s| read(s).filter(|d| d.at != Some(at)).map(drop))?;
    }
    Err(fault!("askUnread"))
}
pub const UP_DOWN: [&str; 2] = ["\x1b[A", "\x1b[B"];

/// The open dialog, when it is the one that the user has seen and no later one.
pub fn known(desk: &dyn Desk, asks: &Asks, read: Read) -> Res<Dialog> {
    let dialog = must(desk, read)?;
    if asks.id.ends_with(&dialog.mark()) {
        Ok(dialog)
    } else {
        Err(fault!("askGone"))
    }
}
/// Sends what was written into a line of a dialog. The text takes the place of the label, so the
/// dialog is known by the rest.
pub fn enter(desk: &dyn Desk, read: Read, dialog: &Dialog, text: &str) -> Res<()> {
    write(desk, text)?;
    desk.press("\r")?;
    let same = |d: Dialog| d.question == dialog.question && d.text == dialog.text;
    until(desk, LOOKS, |s| (!read(s).is_some_and(same)).then_some(()))
        .ok_or_else(|| fault!("askStays"))
}
/// Answers a question of the client itself.
pub fn decide(
    desk: &dyn Desk,
    asks: &Asks,
    read: Read,
    arrows: [&str; 2],
    answer: &Answer,
) -> Res<()> {
    let dialog = known(desk, asks, read)?;
    let wanted = match (&answer.text, answer.picks.first()) {
        (Some(_), _) if dialog.writes => dialog.lines.len() - 1,
        (Some(_), _) => dialog.refuses.ok_or_else(|| fault!("askUnread"))?,
        (None, Some(i)) => *i,
        (None, None) => return Err(fault!("invalidInput")),
    };
    let line = dialog.lines.get(wanted).ok_or_else(|| fault!("askUnread"))?;
    // The text can depend on what the mark points at.
    let mut mark = dialog.mark();
    match line.number.filter(|n| *n < 10) {
        Some(n) => desk.press(&n.to_string())?,
        None => {
            point(desk, read, wanted, arrows)?;
            mark = must(desk, read)?.mark();
            desk.press("\r")?;
        }
    }
    if let (true, Some(text)) = (dialog.writes, &answer.text) {
        must(desk, |s| read(s).filter(|d| d.at == Some(wanted)))?;
        return enter(desk, read, &dialog, text);
    }
    let gone = |s: &Screen| read(s).is_none_or(|d| d.mark() != mark).then_some(());
    until(desk, LOOKS, gone).ok_or_else(|| fault!("askStays"))?;
    if let Some(text) = &answer.text {
        // The client tidies up before it takes a message.
        desk.rest(Duration::from_millis(500));
        message(desk, read, text)?;
    }
    Ok(())
}

/// How a client leads through several questions.
pub struct Way {
    /// From a question with several answers to what comes after it.
    pub next: &'static [&'static str],
    /// The keys that send all answers, when it shows them once more at the end.
    pub send: fn(&Screen) -> Option<&'static str>,
}
/// Answers the questions of an agent, for a client that shows each of them as a list with numbers.
pub fn fill(desk: &dyn Desk, asks: &Asks, answers: &[Answer], way: &Way) -> Res<()> {
    let first = asks.questions.first().ok_or_else(|| fault!("invalidInput"))?;
    // The user can have gone on to another one of them there.
    if until(desk, 12, |s| s.page(first)).is_none() {
        for _ in 1..=asks.questions.len() {
            desk.press("\x1b[D")?;
            desk.rest(LOOK);
        }
    }
    for (q, answer) in asks.questions.iter().zip(answers) {
        let page = |s: &Screen| s.page(q);
        let list = must(desk, page)?;
        // The one below the options is for other words.
        let own = q.options.len();
        let key = |i: usize| -> Res<String> {
            let number = list.lines.get(i).and_then(|line| line.number).filter(|n| *n < 10);
            Ok(number.ok_or_else(|| fault!("askUnread"))?.to_string())
        };
        if !q.many {
            match (&answer.text, answer.picks.first()) {
                (Some(text), _) => {
                    desk.press(&key(own)?)?;
                    desk.rest(Duration::from_millis(150));
                    write(desk, text)?;
                    desk.press("\r")?;
                }
                (None, Some(i)) => desk.press(&key(*i)?)?,
                (None, None) => return Err(fault!("invalidInput")),
            }
            continue;
        }
        let ticked = |i: usize| move |list: List| list.lines.get(i).and_then(|line| line.ticked);
        for i in 0..own {
            let wanted = answer.picks.contains(&i);
            if must(desk, |s| page(s).and_then(ticked(i)))? != wanted {
                desk.press(&key(i)?)?;
                must(desk, |s| page(s).and_then(ticked(i)).filter(|on| *on == wanted))?;
            }
        }
        if let Some(text) = &answer.text {
            desk.press(&key(own)?)?;
            desk.rest(Duration::from_millis(150));
            write(desk, text)?;
        }
        for keys in way.next {
            desk.press(keys)?;
            desk.rest(Duration::from_millis(120));
        }
    }
    let open = |s: &Screen| asks.questions.iter().any(|q| s.page(q).is_some());
    let last = until(desk, LOOKS, |s| match (way.send)(s) {
        Some(keys) => Some(Some(keys)),
        None => (!open(s)).then_some(None),
    });
    if let Some(keys) = last.ok_or_else(|| fault!("askStays"))? {
        desk.press(keys)?;
        let sent = |s: &Screen| ((way.send)(s).is_none() && !open(s)).then_some(());
        until(desk, LOOKS, sent).ok_or_else(|| fault!("askStays"))?;
    }
    Ok(())
}

#[cfg(test)]
pub mod testing {
    use super::*;
    use parking_lot::Mutex;
    use std::collections::VecDeque;

    pub fn screen(text: &str, cols: usize) -> Screen {
        Screen::new(&Shown { text: text.into(), cols: Some(cols), draft: None })
    }
    /// A terminal that goes on to its next screen when the right keys come, and takes no others.
    pub struct Stage {
        cols: usize,
        now: Mutex<&'static str>,
        next: Mutex<VecDeque<(String, &'static str)>>,
    }
    impl Stage {
        pub fn new(cols: usize, first: &'static str, next: &[(&str, &'static str)]) -> Self {
            let next = next.iter().map(|(keys, then)| ((*keys).to_owned(), *then)).collect();
            Stage { cols, now: Mutex::new(first), next: Mutex::new(next) }
        }
        pub fn is_over(&self) -> bool {
            self.next.lock().is_empty()
        }
    }
    impl Desk for Stage {
        fn press(&self, keys: &str) -> Res<()> {
            let (wanted, then) = self.next.lock().pop_front().expect("no more keys");
            assert_eq!(keys, wanted);
            *self.now.lock() = then;
            Ok(())
        }
        fn screen(&self) -> Option<Screen> {
            Some(screen(*self.now.lock(), self.cols))
        }
        fn rest(&self, _: Duration) {}
    }
    pub fn pasted(text: &str) -> String {
        format!("\x1b[200~{text}\x1b[201~")
    }
    pub fn picks(list: &[usize]) -> Answer {
        Answer { picks: list.to_vec(), text: None }
    }
    pub fn words(text: &str) -> Answer {
        Answer { picks: vec![], text: Some(text.into()) }
    }
    /// What the user sees of a dialog.
    pub fn asks(kind: Kind, dialog: &Dialog) -> Asks {
        let id = format!("5-{}", dialog.mark());
        let (title, about, text) = (None, None, None);
        Asks { id, kind, message: false, title, about, text, questions: vec![dialog.choice()] }
    }
    pub fn questions(list: &[(&str, bool, &[&str])]) -> Asks {
        let pick = |label: &&str| Pick { label: (*label).to_owned(), about: None };
        let choice = |(text, many, options): &(&str, bool, &[&str])| Choice {
            header: None,
            text: (*text).to_owned(),
            many: *many,
            own: true,
            options: options.iter().map(pick).collect(),
        };
        let (title, about, text, message) = (None, None, None, false);
        let questions = list.iter().map(choice).collect();
        Asks { id: "q".into(), kind: Kind::Question, message, title, about, text, questions }
    }
}

#[cfg(test)]
mod tests {
    use super::{testing::*, *};
    fn row(number: usize, label: &str, about: Option<&str>) -> Line {
        let (label, about) = (label.to_owned(), about.map(str::to_owned));
        Line { number: Some(number), label, about, ticked: None }
    }
    #[test]
    fn rows_are_as_wide_as_the_terminal() {
        let rows = |text: &str, cols: Option<usize>| {
            Screen::new(&Shown { text: text.into(), cols, draft: None }).rows
        };
        // Room is a step of the cursor, and a wide sign takes two places.
        assert_eq!(rows("\x1b[2Ca\x1b[1mb\x1b[m\x1b[6Ccd\n\n", Some(5)), ["  ab", "", "cd"]);
        assert_eq!(rows("日本語の", Some(5)), ["日本", "語の"]);
        assert_eq!(rows("\x1b]8;;https://a.b\x07link\x1b]8;;\x07", Some(9)), ["link"]);
        // Older programs do not say how wide it is.
        let rule = "─".repeat(40);
        assert_eq!(rows(&format!("{rule}> x"), None), [rule, "> x".into()]);
        assert_eq!(rows(&format!("┃{0}┃{0}", " ".repeat(49)), None), ["┃", "┃"]);
        assert_eq!(rows("no way to know it", None).len(), 1);
    }
    #[test]
    fn reads_a_list_with_its_explanations() {
        let text = "Old\n1. Not this\n2. one\n\nWhich?\n\n  1. Red  Warm\n› 2. Blue, which is a long\n     name\n     and cold\n\n  3. Green\n     Calm\n     and quiet\n\n  esc to cancel";
        let list = screen(text, 28).numbered().unwrap();
        let blue = row(2, "Blue, which is a long name", Some("and cold"));
        let lines = [row(1, "Red", Some("Warm")), blue, row(3, "Green", Some("Calm and quiet"))];
        assert_eq!((list.lines, list.at), (lines.to_vec(), Some(1)));
        // Text that follows on many rows is a conversation that goes on.
        let more = format!("{text}{}", "\nword".repeat(9));
        assert_eq!(screen(&more, 28).numbered(), None);
        assert_eq!(screen("1. One\nno more", 28).numbered(), None);
    }
    #[test]
    fn an_open_question_is_known_by_its_words_and_options() {
        let asks = questions(&[("Which `color`\nis best?", false, &["Red", "**Blue**"])]);
        let text = "Which color is\nbest?\n\n1. Red\n2. Blue\n3. Other";
        let page = |text: &str| screen(text, 40).page(&asks.questions[0]).is_some();
        assert!(page(text));
        assert!(!page(&text.replace("Blue", "Green")));
        assert!(!page(&text.replace("best", "worst")));
        assert!(!page(&text.replace("2. Blue\n3. Other", "")));
    }
    #[test]
    fn an_answer_fits_its_question() {
        let asks = questions(&[("One?", false, &["a", "b"]), ("Many?", true, &["a", "b"])]);
        let [one, many] = &asks.questions[..] else { unreachable!() };
        let both = Answer { picks: vec![0], text: Some("c".into()) };
        assert!(picks(&[1]).fits(one) && words("c").fits(one) && both.fits(many));
        assert!(!picks(&[2]).fits(one) && !picks(&[0, 1]).fits(one) && !both.fits(one));
        assert!(!words("c").fits(&Choice { own: false, ..one.clone() }));
        assert!(picks(&[]).is_empty());
    }
}
