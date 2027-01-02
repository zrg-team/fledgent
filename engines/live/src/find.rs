//! Finds words in what was said in conversations. A log is searched as it is, with all processors,
//! and only a line that can have the words is read. Case and accents do not matter.
pub mod compacts;
use crate::{
    clients::{self, own, Homes},
    rows::{Part, Row},
    runs::{is_of, run_row},
    view::{self, is_packed, Fold, Open, Talk},
};
use fledgent_clients::Client;
use fledgent_scan::read::Blocks;
use memchr::{memchr, memrchr};
use rayon::prelude::*;
use regex::bytes::Regex;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::LazyLock,
};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// So much of a log is searched in one go.
const PIECE: u64 = 8 << 20;
/// Characters of the text around the first word.
const BEFORE: usize = 50;
const AFTER: usize = 170;

#[derive(Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Role {
    Ask,
    Say,
    Messages,
}
#[derive(Deserialize)]
pub struct Find {
    text: String,
    sessions: Vec<Of>,
    /// Browse or search only messages. With no words, each message is a jump target.
    role: Option<Role>,
    /// Also in what tools were given and gave back.
    #[serde(default)]
    tools: bool,
    /// So many rows of each session are given back, the newest ones.
    most: usize,
}
#[derive(Deserialize)]
struct Of {
    client: Client,
    key: String,
    #[serde(default)]
    from: u64,
    #[serde(default)]
    task: Option<String>,
    /// Where Fledgent wrote down a run of its own.
    #[serde(default)]
    run: Option<PathBuf>,
}
#[derive(Deserialize)]
pub struct Ask {
    find: Find,
    #[serde(flatten)]
    homes: Homes,
}
#[derive(Serialize, Debug)]
pub struct Hit {
    id: String,
    place: u64,
    at: i64,
    kind: &'static str,
    text: String,
    /// Where the words are in the text, counted like JavaScript does.
    marks: Vec<(usize, usize)>,
}
/// Of the session with this number in the question.
#[derive(Serialize, Default, Debug)]
pub struct Found {
    of: usize,
    count: usize,
    hits: Vec<Hit>,
}

/// A letter without its accents, in lower case.
fn fold(c: char) -> impl Iterator<Item = char> {
    let c = if matches!(c, 'đ' | 'Đ') { 'd' } else { c };
    c.nfd().filter(|c| !is_combining_mark(*c)).flat_map(char::to_lowercase)
}
/// The letters of a text as they are compared, and where each of them comes from.
struct Plain {
    text: String,
    from: Vec<u32>,
}
impl Plain {
    fn new(text: &str) -> Self {
        let mut plain = Plain { text: String::with_capacity(text.len()), from: Vec::new() };
        plain.from.reserve(text.len() + 1);
        for (i, c) in text.char_indices() {
            if c.is_ascii() {
                plain.text.push(c.to_ascii_lowercase());
                plain.from.push(i as u32);
                continue;
            }
            for f in fold(c) {
                plain.text.push(f);
                plain.from.extend(std::iter::repeat_n(i as u32, f.len_utf8()));
            }
        }
        plain.from.push(text.len() as u32);
        plain
    }
}

pub struct Words {
    all: Vec<String>,
    /// Finds lines that can have the longest word. Without one, every line can.
    first: Option<Regex>,
}
impl Words {
    fn new(text: &str) -> Self {
        let plain = Plain::new(text).text;
        let mut all: Vec<String> = plain.split_whitespace().map(str::to_owned).collect();
        all.sort_by_key(|w| std::cmp::Reverse(w.chars().count()));
        all.dedup();
        // In a log these two have a backslash before them.
        let parts = all.iter().flat_map(|w| w.split(['"', '\\']));
        let longest = parts.max_by_key(|p| p.chars().count()).unwrap_or_default();
        let first = (!longest.is_empty()).then(|| Regex::new(&pattern(longest)).ok()).flatten();
        Words { all, first }
    }
    /// `marked` text has signs for code and strong words, which are not shown.
    fn hit(&self, text: &str, marked: bool) -> Option<(String, Vec<(usize, usize)>)> {
        let at = if let Some(first) = self.all.first() {
            let plain = Plain::new(text);
            if !self.all.iter().all(|w| plain.text.contains(w.as_str())) {
                return None;
            }
            plain.from[plain.text.find(first.as_str())?] as usize
        } else {
            // Browsing only needs the opening words, even for a very long message.
            0
        };
        let start = text[..at].char_indices().rev().nth(BEFORE).map_or(0, |(i, _)| i);
        let end = text[at..].char_indices().nth(AFTER).map_or(text.len(), |(i, _)| at + i);
        let part: String = text[start..end]
            .chars()
            .map(|c| if c.is_whitespace() { ' ' } else { c })
            .collect::<String>();
        let part = [
            if start > 0 { "…" } else { "" },
            part.trim(),
            if end < text.len() { "…" } else { "" },
        ]
        .concat();
        let part = if marked { part.replace("**", "").replace('`', "") } else { part };
        let marks = if self.all.is_empty() { vec![] } else { self.marks(&part) };
        Some((part, marks))
    }
    fn marks(&self, text: &str) -> Vec<(usize, usize)> {
        let plain = Plain::new(text);
        let mut list: Vec<(usize, usize)> = self
            .all
            .iter()
            .flat_map(|w| plain.text.match_indices(w.as_str()))
            .map(|(i, w)| {
                let last = plain.from[i + w.len() - 1] as usize;
                let end = last + text[last..].chars().next().map_or(0, char::len_utf8);
                (plain.from[i] as usize, end)
            })
            .collect();
        list.sort_unstable();
        let mut out: Vec<(usize, usize)> = Vec::new();
        for (from, to) in list {
            match out.last_mut().filter(|last| from <= last.1) {
                Some(last) => last.1 = last.1.max(to),
                None => out.push((from, to)),
            }
        }
        let units = |i: usize| text[..i].encode_utf16().count();
        out.into_iter().map(|(a, b)| (units(a), units(b))).collect()
    }
}
/// All ways to write each letter of a word.
fn pattern(word: &str) -> String {
    static WAYS: LazyLock<HashMap<char, String>> = LazyLock::new(|| {
        let mut ways: HashMap<char, String> = HashMap::new();
        for c in ('\u{c0}'..='\u{24f}').chain('\u{1e00}'..='\u{1eff}') {
            let mut plain = fold(c);
            if let (Some(p), None) = (plain.next(), plain.next()) {
                if p != c {
                    ways.entry(p).or_default().push(c);
                }
            }
        }
        ways
    });
    let one = |c: char| {
        let mut all = regex::escape(&c.to_string());
        all.extend(c.to_uppercase().filter(|u| *u != c));
        all += WAYS.get(&c).map_or("", String::as_str);
        format!("[{all}]")
    };
    word.chars().map(one).collect()
}

/// What a row says, if it is one that is searched.
fn said(part: Part, q: &Find) -> Option<(&'static str, String)> {
    let tools = q.tools && q.role.is_none();
    match part {
        Part::Ask { text } if q.role != Some(Role::Say) => Some(("ask", text)),
        // Nobody who talks here has written it.
        Part::Message { text, .. } if !matches!(q.role, Some(Role::Ask | Role::Say)) => {
            Some(("message", text))
        }
        // Some clients identify progress updates separately from the answer. They
        // remain searchable in a regular text search, but are not jump targets.
        Part::Say { complete: Some(false), .. } if q.role.is_some() => None,
        Part::Say { text, .. } if q.role != Some(Role::Ask) => Some(("say", text)),
        Part::Step { label, detail, patch, .. } if tools => {
            let mut text = label;
            for more in detail.iter().chain(patch.iter().map(|l| &l.1)) {
                text = text + "\n" + more;
            }
            Some(("step", text))
        }
        Part::Result { text, .. } if tools => Some(("result", text)),
        _ => None,
    }
}
/// Within each piece of a log the hits are oldest first.
impl Found {
    fn take(&mut self, rows: Vec<Row>, words: &Words, q: &Find) {
        // A run stores all questions in one log. Only the selected one is in the viewer.
        let session = &q.sessions[self.of];
        let question = session.run.as_ref().and(session.task.as_deref());
        for row in rows {
            if question.is_some_and(|id| !is_of(&row, id)) {
                continue;
            }
            // The ID of a message leads to it, and nobody reads that in its text.
            let named = matches!(&row.part, Part::Message { message, .. } if *message == q.text);
            let Some((kind, text)) = said(row.part, q) else { continue };
            let marked = matches!(kind, "ask" | "say");
            let hit =
                if named { Words::new("").hit(&text, marked) } else { words.hit(&text, marked) };
            let Some((text, marks)) = hit else { continue };
            self.count += 1;
            self.hits.push(Hit { id: row.id, place: row.place, at: row.at, kind, text, marks });
        }
        // Only the newest ones are needed, and there can be very many.
        if self.hits.len() > q.most * 2 {
            self.hits.drain(..self.hits.len() - q.most);
        }
    }
    fn block(&mut self, bytes: &[u8], start: u64, read: Fold, words: &Words, q: &Find) {
        let mut at = 0;
        while at < bytes.len() {
            let found = match &words.first {
                Some(first) => match first.find_at(bytes, at) {
                    Some(m) => m.start(),
                    None => break,
                },
                None => at,
            };
            let from = memrchr(b'\n', &bytes[at..found]).map_or(at, |i| at + i + 1);
            let to = memchr(b'\n', &bytes[found..]).map_or(bytes.len(), |i| found + i + 1);
            let mut rows = Vec::new();
            view::lines(&bytes[from..to], start + from as u64, read, &mut rows);
            self.take(rows, words, q);
            at = to;
        }
    }
}

enum Log {
    /// A part of a file: the lines that start in it.
    Piece(PathBuf, u64, u64, Fold),
    Packed(PathBuf, Fold),
    Base(PathBuf, String, Open),
}
fn search(of: usize, log: &Log, words: &Words, q: &Find) -> Option<Found> {
    let mut hits = Found { of, ..Default::default() };
    match log {
        Log::Piece(path, from, to, read) => {
            let (bytes, start) = whole_lines(path, *from, *to)?;
            hits.block(&bytes, start, *read, words, q);
        }
        Log::Packed(path, read) => {
            let mut blocks = Blocks::open(path, 0).ok()?;
            let mut at = 0;
            while let Ok(Some(block)) = blocks.next(PIECE as usize) {
                hits.block(&block, at, *read, words, q);
                at += block.len() as u64;
            }
        }
        Log::Base(path, id, open) => {
            let mut rows = Vec::new();
            open(path, id)?.rows(0, 0, u32::MAX as u64, &mut rows)?;
            hits.take(rows, words, q);
        }
    }
    Some(hits)
}
/// The lines that start between two places, and where the first of them does.
fn whole_lines(path: &Path, from: u64, to: u64) -> Option<(Vec<u8>, u64)> {
    let mut file = fs::File::open(path).ok()?;
    // The end of the line before tells whether one starts right here.
    let start = from.saturating_sub(1);
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut bytes = Vec::with_capacity((to - start) as usize + 1024);
    file.by_ref().take(to - start).read_to_end(&mut bytes).ok()?;
    let cut = if from > 0 { memchr(b'\n', &bytes).map_or(bytes.len(), |i| i + 1) } else { 0 };
    if cut == bytes.len() {
        return Some((vec![], to));
    }
    while bytes.last() != Some(&b'\n') {
        let before = bytes.len();
        let n = file.by_ref().take(1 << 20).read_to_end(&mut bytes).ok()?;
        if n == 0 {
            break;
        }
        if let Some(i) = memchr(b'\n', &bytes[before..]) {
            bytes.truncate(before + i + 1);
        }
    }
    bytes.drain(..cut);
    Some((bytes, start + cut as u64))
}

/// Where each of the sessions is written down, in the order of the question.
fn talks(homes: &Homes, list: &[Of]) -> Vec<Vec<Talk>> {
    let run = |s: &Of| s.run.iter().map(|run| Talk::Log(run.clone(), run_row)).collect();
    let mut all: Vec<Vec<Talk>> = list.iter().map(run).collect();
    for client in Client::ALL.iter().copied() {
        // One look at the folders of a client is enough for all of its sessions.
        let theirs = |i: &usize| list[*i].client == client && list[*i].run.is_none();
        let theirs: Vec<usize> = (0..list.len()).filter(theirs).collect();
        let of = |i: &usize| clients::Of { key: &list[*i].key, task: list[*i].task.as_deref() };
        let of: Vec<_> = theirs.iter().map(of).collect();
        for (i, talks) in theirs.into_iter().zip(own(client).talks(homes, &of)) {
            all[i] = talks;
        }
    }
    all
}
pub fn find(q: &Ask) -> Vec<Found> {
    let f = &q.find;
    let mut words = Words::new(&f.text);
    if words.all.is_empty() {
        if !f.text.trim().is_empty() {
            return vec![];
        }
        // Skip large tool outputs before decoding JSON. The client readers still
        // decide what is visible, including in logs that record tool results as users.
        let candidates = match f.role {
            Some(Role::Ask) => r#""(user|ask)""#,
            Some(Role::Say) => r#""(assistant|say|fail)""#,
            Some(Role::Messages) => r#""(user|assistant|ask|say|fail)""#,
            None => return vec![],
        };
        words.first = Regex::new(candidates).ok();
    }
    let mut work: Vec<(usize, Log)> = Vec::new();
    let talks = talks(&q.homes, &f.sessions).into_iter().enumerate();
    for (i, talk) in talks.flat_map(|(i, talks)| talks.into_iter().map(move |talk| (i, talk))) {
        let (path, read) = match talk {
            Talk::Log(path, read) => (path, read),
            Talk::Base(path, id, open) => {
                work.push((i, Log::Base(path, id, open)));
                continue;
            }
        };
        if let Some(packed) = is_packed(&path) {
            work.push((i, Log::Packed(packed, read)));
            continue;
        }
        let size = fs::metadata(&path).map_or(0, |m| m.len());
        let pieces = (0..size.div_ceil(PIECE)).map(|n| {
            let from = n * PIECE;
            (i, Log::Piece(path.clone(), from, size.min(from + PIECE), read))
        });
        work.extend(pieces);
    }
    let parts: Vec<Found> =
        work.par_iter().filter_map(|(i, log)| search(*i, log, &words, f)).collect();
    let mut out: Vec<Found> = Vec::new();
    // They are in the order of the question, and those of one session in the order of its log.
    for part in parts.into_iter().filter(|part| part.count > 0) {
        if let Some(found) = out.last_mut().filter(|last| last.of == part.of) {
            found.count += part.count;
            found.hits.extend(part.hits);
        } else {
            out.push(part);
        }
    }
    for found in &mut out {
        found.hits.reverse();
        found.hits.truncate(f.most);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    fn ask(home: &Path, text: &str, tools: bool, most: usize) -> Ask {
        let of = |key: &str| Of {
            client: Client::Claude,
            key: key.into(),
            from: 0,
            task: None,
            run: None,
        };
        let homes = serde_json::json!({ "claude": home, "archive": home.join("archive") });
        Ask {
            find: Find {
                text: text.into(),
                sessions: vec![of("a"), of("b"), of("c")],
                role: None,
                tools,
                most,
            },
            homes: serde_json::from_value(homes).unwrap(),
        }
    }
    fn of_open() -> Of {
        Of { client: Client::Opencode, key: "r".into(), from: 0, task: None, run: None }
    }
    fn say(text: &str) -> String {
        let block = serde_json::json!({ "type": "text", "text": text });
        serde_json::json!({ "type": "assistant", "message": { "content": [block] } }).to_string()
            + "\n"
    }
    #[test]
    fn jumps_stay_in_the_selected_question_of_a_run() {
        let log = concat!(
            r#"{"kind":"ask","id":"7","text":"Selected question"}"#,
            "\n",
            r#"{"kind":"say","id":"7","text":"Selected answer"}"#,
            "\n",
            r#"{"kind":"ask","id":"8","text":"Another question"}"#,
            "\n",
        );
        let mut q = ask(Path::new("."), "", true, 9).find;
        q.role = Some(Role::Messages);
        q.sessions[0].run = Some("run.jsonl".into());
        q.sessions[0].task = Some("7".into());
        let mut found = Found::default();
        found.block(log.as_bytes(), 0, run_row, &Words::new(""), &q);
        assert_eq!(found.count, 2);
        assert_eq!(found.hits[0].id, "7-ask");
        assert_eq!(found.hits[1].id, "7-say");
    }
    #[test]
    fn finds_words_whatever_their_accents() {
        let home = std::env::temp_dir().join(format!("fl-find-{}", std::process::id()));
        let _ = fs::remove_dir_all(&home);
        fs::create_dir_all(home.join("projects/-x")).unwrap();
        let used = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t","name":"Bash","input":{"command":"login now"}}]}}"#;
        let log =
            say("Sửa lỗi Đăng nhập\ncho xong") + used + "\n" + &say("The LOGIN is fixed 🎉 login");
        fs::write(home.join("projects/-x/a.jsonl"), &log).unwrap();
        fs::write(home.join("projects/-x/b.jsonl"), say("Nothing") + "{\"half").unwrap();
        // A log of several pieces, where lines go from one into the next.
        let long = "x".repeat(700_000);
        let many: String = (0..40).map(|i| say(&format!("{long} walrus {i}"))).collect::<String>();
        fs::write(home.join("projects/-x/c.jsonl"), &many).unwrap();

        let found = find(&ask(&home, "nhap DANG", false, 9));
        assert_eq!((found.len(), found[0].of, found[0].count), (1, 0, 1));
        let hit = &found[0].hits[0];
        assert_eq!(
            (hit.text.as_str(), &hit.marks),
            ("Sửa lỗi Đăng nhập cho xong", &vec![(8, 12), (13, 17)])
        );
        assert_eq!((hit.place, hit.kind), (0, "say"));
        assert_eq!(find(&ask(&home, "đăng nhập", false, 9))[0].count, 1);
        let login = find(&ask(&home, "login", false, 9));
        assert_eq!((login[0].count, login[0].hits[0].marks.clone()), (1, vec![(4, 9), (22, 27)]));
        assert_eq!(find(&ask(&home, "login", true, 9))[0].count, 2);
        assert!(find(&ask(&home, "tool_use", true, 9)).is_empty(), "only what can be seen");

        fs::write(home.join("projects/-x/b.jsonl"), say("Set **the `flag`** first")).unwrap();
        let flag = &find(&ask(&home, "flag", false, 9))[0].hits[0];
        assert_eq!((flag.text.as_str(), &flag.marks), ("Set the flag first", &vec![(8, 12)]));

        let run = home.join("run.jsonl");
        let line = r#"{"kind":"say","at":1,"id":"7","text":"{\"note\":\"Die Flagge weht\"}"}"#;
        fs::write(&run, line.to_owned() + "\n").unwrap();
        let mut asked = ask(&home, "flagge", false, 9);
        asked.find.sessions[2] = Of { run: Some(run), ..of_open() };
        let found = find(&asked);
        assert_eq!((found[0].of, found[0].hits[0].id.as_str()), (2, "7-say"));
        assert!(found[0].hits[0].text.contains("Die Flagge weht"));

        let walrus = find(&ask(&home, "walrus", false, 5));
        assert_eq!((walrus[0].of, walrus[0].count, walrus[0].hits.len()), (2, 40, 5));
        assert!(walrus[0].hits[0].text.ends_with("walrus 39"));
        for hit in &walrus[0].hits {
            assert!(
                many[hit.place as usize..].starts_with("{\"message")
                    || many[hit.place as usize..].starts_with("{\"type")
            );
        }
        // A message of another session is found by what it says, and by its ID.
        let message = concat!(
            "[Message from another session, m-00000000a1]\nFrom: \"Page\" (Codex), session 3f9a\n",
            "Which fields does it need?\n[End of message m-00000000a1]\nTo write back: answer"
        );
        let line = serde_json::json!({ "type": "user", "message": { "content": message } });
        fs::write(
            home.join("projects/-x/b.jsonl"),
            say("About m-00000000a1") + &line.to_string() + "\n",
        )
        .unwrap();
        for text in ["m-00000000a1", "which FIELDS"] {
            let found = &find(&ask(&home, text, false, 9))[0];
            let hit = found.hits.iter().find(|hit| hit.kind == "message").unwrap();
            assert_eq!(hit.text, "Which fields does it need?");
            assert_eq!(hit.marks.is_empty(), text.starts_with("m-"));
        }
        assert!(find(&ask(&home, "  ", true, 9)).is_empty());
        fs::remove_dir_all(home).unwrap();
    }
}
