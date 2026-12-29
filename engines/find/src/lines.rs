//! Finds words in the text of files. Every file is read as it is now, with all processors, and the
//! places are ranked: a line that explains something comes before one that only uses it.
use crate::{
    files::{now, recent, Entry, Files, Root, Shown},
    fit::{best, Fit},
};
use fledgent_js::words::{finder, fold, Folded, Marks};
use memchr::{memchr, memchr_iter, memrchr};
use rayon::prelude::*;
use regex::{bytes, Regex};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        LazyLock,
    },
    time::{Duration, Instant},
};

/// Larger files are data. No line in them explains anything.
const LARGEST: u64 = 1 << 20;
/// One answer looks for this long. The files that were changed last come first.
const LONGEST: Duration = Duration::from_millis(1500);
/// So many places of one file are rated.
const PLACES: usize = 200;
/// Places of one file that are given back.
const FEW: usize = 3;
/// Characters of the line before the first word, and after it.
const BEFORE: usize = 40;
const AFTER: usize = 160;
/// Files without any text to read.
const BINARY: [&str; 62] = [
    "png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "icns", "tif", "tiff", "psd", "mp4",
    "webm", "mov", "mkv", "avi", "mp3", "wav", "m4a", "ogg", "opus", "flac", "mid", "pdf", "zip",
    "gz", "tgz", "zst", "br", "7z", "rar", "tar", "jar", "exe", "dll", "so", "dylib", "lib", "a",
    "o", "obj", "pdb", "wasm", "pyc", "class", "bin", "dat", "db", "sqlite", "glb", "stl", "3mf",
    "vox", "ktx2", "hdr", "ttf", "otf", "woff", "woff2", "map", "pyz",
];
/// Written by a program for a program.
const LOCKS: [&str; 9] = [
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lock",
    "Cargo.lock",
    "poetry.lock",
    "uv.lock",
    "composer.lock",
    "go.sum",
];

#[derive(Deserialize)]
pub struct Ask {
    text: String,
    roots: Vec<Root>,
    count: usize,
}
#[derive(Serialize, Debug)]
pub struct Place {
    line: usize,
    text: String,
    marks: Marks,
}
#[derive(Serialize)]
pub struct Item {
    #[serde(flatten)]
    file: Shown,
    /// How many lines of it have the words.
    count: usize,
    places: Vec<Place>,
}
#[derive(Serialize)]
pub struct Found {
    list: Vec<Item>,
    /// How many files have the words.
    total: usize,
    /// Not everything was looked through: there was too much, or something newer was asked.
    cut: bool,
    /// Some projects are read for the first time right now, so there can be more in a moment.
    reading: bool,
}

struct Words {
    all: Vec<String>,
    /// The same, for looking through bytes. The longest one comes first, because fewer lines have it.
    ways: Vec<bytes::Regex>,
    /// All of them as they were typed.
    phrase: String,
}
impl Words {
    fn new(text: &str) -> Option<Self> {
        let phrase = fold(text.trim());
        let mut all: Vec<String> = phrase.split_whitespace().take(8).map(str::to_owned).collect();
        all.sort_by_key(|w| std::cmp::Reverse(w.len()));
        all.dedup();
        let ways = all.iter().map(|w| finder(w)).collect::<Option<Vec<_>>>()?;
        (!all.is_empty()).then_some(Words { all, ways, phrase })
    }
}
/// A line that names something new: `fn name`, `class Name`, `const name`, or a title.
fn names(line: &str) -> Option<&str> {
    static CODE: LazyLock<Regex> = LazyLock::new(|| {
        let before = r"(?:(?:pub(?:\([^)]*\))?|export|default|declare|async|static|public|private|protected|abstract|final|unsafe|override)\s+)*";
        let what = r"(?:fn|func|fun|function\*?|def|class|struct|enum|union|trait|interface|type|const|let|var|val|mod|module|namespace|impl|record|macro_rules!|#define)";
        Regex::new(&format!(r"^\s*{before}{what}\s+([\w$]+)")).unwrap()
    });
    let line = line.trim_start();
    if let Some(title) = line.strip_prefix('#').map(|l| l.trim_start_matches('#')) {
        if title.starts_with(' ') {
            return Some(title.trim());
        }
    }
    Some(CODE.captures(line)?.get(1)?.as_str())
}
/// How good a line is, if it has at least `least` of the words.
fn rate(line: &str, folded: &Folded, words: &Words, least: usize) -> Option<f32> {
    let text = &*folded.text;
    let edge = |c: Option<char>| c.is_none_or(|c| !c.is_alphanumeric() && c != '_');
    let mut sum = 0.0;
    let mut have = 0;
    for word in &words.all {
        let mut top = None::<f32>;
        for (at, _) in text.match_indices(&**word).take(20) {
            let starts = edge(text[..at].chars().next_back());
            let ends = edge(text[at + word.len()..].chars().next());
            let n = if starts && ends { 0.2 } else { f32::from(starts) * 0.08 };
            top = Some(top.map_or(n, |t| t.max(n)));
        }
        have += usize::from(top.is_some());
        sum += top.unwrap_or(0.0);
    }
    if have < least {
        return None;
    }
    let all = words.all.len();
    let mut n = 0.5 * have as f32 / all as f32 + sum / all as f32;
    if all > 1 && text.contains(&*words.phrase) {
        n += 0.2;
    }
    if let Some(name) = names(line).map(fold) {
        let joined = words.phrase.replace(' ', "");
        n += match () {
            _ if name == words.phrase || name == joined => 0.25,
            _ if words.all.iter().all(|w| name.contains(&**w)) => 0.12,
            _ => 0.0,
        };
    }
    // Nobody wrote such a line by hand.
    Some(if line.len() > 500 { n - 0.25 } else { n })
}
/// The part of a line around its words.
fn part(line: &str, words: &Words) -> (String, Marks) {
    let line = line.trim();
    let folded = Folded::new(line);
    let first = words.all.iter().filter_map(|w| folded.text.find(&**w)).min().unwrap_or(0);
    let at = folded.place(first);
    let start = line[..at].char_indices().rev().nth(BEFORE).map_or(0, |(i, _)| i);
    // A line that fits is shown from its start.
    let start = if line.len() <= BEFORE + AFTER { 0 } else { start };
    let end = line[at..].char_indices().nth(AFTER).map_or(line.len(), |(i, _)| at + i);
    let clean = |c: char| if c.is_control() { ' ' } else { c };
    let middle: String = line[start..end].trim().chars().map(clean).collect();
    let text = [if start > 0 { "…" } else { "" }, &middle, if end < line.len() { "…" } else { "" }]
        .concat();
    let folded = Folded::new(&text);
    let every = |w: &String| {
        let own = folded.text.match_indices(&**w).map(|(i, _)| (i, i + w.len()));
        own.collect::<Vec<_>>()
    };
    let marks = folded.marks(&text, words.all.iter().flat_map(every).collect());
    (text, marks)
}

struct Hit {
    score: f32,
    count: usize,
    places: Vec<Place>,
}
fn text_of(root: &Path, x: &Entry) -> Option<Vec<u8>> {
    let bytes = fs::read(root.join(&*x.path)).ok()?;
    let head = &bytes[..bytes.len().min(8000)];
    memchr(0, head).is_none().then_some(bytes)
}
/// The best lines of a text. Without `apart` a line needs all of the words, and with it the whole
/// text does.
fn look(bytes: &[u8], words: &Words, apart: bool) -> Option<Hit> {
    let ways = if apart { &words.ways[..] } else { &words.ways[..1] };
    if apart && !words.ways.iter().all(|w| w.is_match(bytes)) {
        return None;
    }
    let least = if apart { 1 } else { words.all.len() };
    // The places of lines, and how good each of them is.
    let mut found: Vec<(usize, usize, f32)> = vec![];
    for way in ways {
        let (mut at, mut seen) = (0, 0);
        while let Some(m) = way.find_at(bytes, at).filter(|_| seen < PLACES) {
            let from = memrchr(b'\n', &bytes[..m.start()]).map_or(0, |i| i + 1);
            let to = memchr(b'\n', &bytes[m.start()..]).map_or(bytes.len(), |i| m.start() + i);
            let line = String::from_utf8_lossy(&bytes[from..to]);
            // Only the part around the word counts in a line that is as long as a file.
            if line.len() < 20_000 && !found.iter().any(|x| x.0 == from) {
                if let Some(n) = rate(&line, &Folded::new(&line), words, least) {
                    found.push((from, to, n));
                }
            }
            (at, seen) = (to + 1, seen + 1);
            if at > bytes.len() {
                break;
            }
        }
    }
    let count = found.len();
    found.sort_by(|a, b| b.2.total_cmp(&a.2).then(a.0.cmp(&b.0)));
    let score = found.first()?.2;
    // They stay in the order in which they are written.
    found.truncate(FEW);
    found.sort_by_key(|x| x.0);
    let place = |(from, to, _): (usize, usize, f32)| {
        let line = memchr_iter(b'\n', &bytes[..from]).count() + 1;
        let (text, marks) = part(&String::from_utf8_lossy(&bytes[from..to]), words);
        Place { line, text, marks }
    };
    Some(Hit { score, count, places: found.into_iter().map(place).collect() })
}
/// What speaks for a file, apart from its lines.
fn weight(x: &Entry, words: &Words, now: u64) -> f32 {
    let (name, end) = (fold(x.name()), x.end().to_lowercase());
    let mut n = recent(x.at, now);
    if words.all.iter().any(|w| name.contains(&**w)) {
        n += 0.08;
    }
    if LOCKS.contains(&x.name()) || name.contains(".min.") {
        n -= 0.4;
    }
    if matches!(&*end, "json" | "csv" | "svg" | "xml" | "log") {
        n -= 0.12;
    }
    n
}
fn readable(x: &Entry) -> bool {
    x.size > 0 && x.size <= LARGEST && !BINARY.contains(&&*x.end().to_lowercase())
}

/// `newer` says that somebody waits for the answer to another question.
pub fn find(files: &Files, q: &Ask, newer: &(dyn Fn() -> bool + Sync)) -> Found {
    let (lists, reading) = files.of(&q.roots);
    let none = |cut| Found { list: vec![], total: 0, cut, reading };
    let Some(words) = Words::new(&q.text) else { return none(false) };
    let own = |(n, (_, list)): (usize, &(Root, _))| {
        let list: &std::sync::Arc<Vec<Entry>> = list;
        let some = list.iter().enumerate().filter(|(_, x)| readable(x));
        some.map(|(i, _)| (n, i)).collect::<Vec<_>>()
    };
    let mut work: Vec<(usize, usize)> = lists.iter().enumerate().flat_map(own).collect();
    let entry = |(n, i): (usize, usize)| &lists[n].1[i];
    work.sort_by_key(|x| std::cmp::Reverse(entry(*x).at));
    let (start, cut, now) = (Instant::now(), AtomicBool::new(false), now());
    let run = |apart: bool| -> Vec<((usize, usize), Hit)> {
        let one = |x: &(usize, usize)| {
            if cut.load(Ordering::Relaxed) {
                return None;
            }
            if start.elapsed() > LONGEST || newer() {
                cut.store(true, Ordering::Relaxed);
                return None;
            }
            let file = entry(*x);
            let mut hit = look(&text_of(&lists[x.0].0.path, file)?, &words, apart)?;
            hit.score += weight(file, &words, now) + 0.02 * (hit.count.min(5) as f32 - 1.0);
            Some((*x, hit))
        };
        // Small pieces, so that the newest files are done first.
        work.par_iter().with_max_len(8).filter_map(one).collect()
    };
    let mut found = run(false);
    if found.is_empty() && words.all.len() > 1 {
        found = run(true);
    }
    let total = found.len();
    let fit = |(i, x): (usize, &(_, Hit))| Fit { at: i as u32, score: x.1.score, loose: false };
    let fits: Vec<Fit> = found.iter().enumerate().map(fit).collect();
    let near = |i: u32| (entry(found[i as usize].0).path.len(), &entry(found[i as usize].0).path);
    let order = best(fits, q.count, near);
    let mut found: Vec<Option<_>> = found.into_iter().map(Some).collect();
    let item = |fit: Fit| {
        let (x, hit) = found[fit.at as usize].take()?;
        let file = Shown::new(&lists[x.0].0, entry(x), fit, vec![]);
        Some(Item { file, count: hit.count, places: hit.places })
    };
    let list = order.into_iter().filter_map(item).collect();
    Found { list, total, cut: cut.into_inner(), reading }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::tests::Desk;
    fn ask(files: &Files, desk: &Desk, text: &str) -> Found {
        desk.ready(files);
        find(files, &Ask { text: text.into(), roots: desk.roots(), count: 9 }, &|| false)
    }
    fn first(found: &Found) -> (&str, usize, &str) {
        let x = &found.list[0];
        (&x.file.path, x.places[0].line, &x.places[0].text)
    }
    #[test]
    fn the_line_that_explains_a_word_comes_first() {
        let desk = Desk::new(
            "explains",
            &[
                ("a.ts", "import { price } from './b'\nprice(1)\nprice(2)\nprice(3)\n"),
                ("b.ts", "// all sums\nexport function price(n: number) {\n  return n\n}\n"),
                ("c.ts", "const priceless = 1\n"),
                ("package-lock.json", "{ \"price\": 1 }\n"),
                ("d.png", "price"),
                ("e.dat2", "price\0"),
            ],
        );
        let files = Files::default();
        let found = ask(&files, &desk, "price");
        assert_eq!(first(&found), ("b.ts", 2, "export function price(n: number) {"));
        let order: Vec<&str> = found.list.iter().map(|x| &*x.file.path).collect();
        assert_eq!(order, ["b.ts", "a.ts", "c.ts", "package-lock.json"]);
        assert_eq!((found.list[1].count, found.list[1].places.len(), found.total), (4, 3, 4));
        assert!(!found.cut && !found.reading);
    }
    #[test]
    fn words_are_found_together_or_else_in_one_file() {
        let desk = Desk::new(
            "together",
            &[
                ("one.md", "# Sửa trang\n\nTrang Đăng nhập mới\n"),
                ("two.md", "nhap hang\n\nthe walrus\n\ndang lam\n"),
            ],
        );
        let files = Files::default();
        let found = ask(&files, &desk, "đang NHAP");
        assert_eq!((found.total, first(&found)), (1, ("one.md", 3, "Trang Đăng nhập mới")));
        assert_eq!(found.list[0].places[0].marks, [(6, 10), (11, 15)]);
        let apart = ask(&files, &desk, "walrus hang");
        assert_eq!((apart.total, first(&apart).0, apart.list[0].places.len()), (1, "two.md", 2));
        assert_eq!(ask(&files, &desk, "walrus nobody").total, 0);
        assert_eq!(ask(&files, &desk, " ").total, 0);
    }
    #[test]
    fn a_long_line_is_shown_around_its_word() {
        let long = format!("{} walrus {}", "x ".repeat(400), "y ".repeat(400));
        let (desk, files) = (Desk::new("long", &[("a.txt", &long)]), Files::default());
        let found = ask(&files, &desk, "walrus");
        let place = &found.list[0].places[0];
        assert!(place.text.starts_with("…x") && place.text.ends_with('…'));
        assert!(place.text.chars().count() < 220);
        let (from, to) = place.marks[0];
        assert_eq!(place.text.chars().skip(from).take(to - from).collect::<String>(), "walrus");
    }
    #[test]
    fn a_newer_question_ends_the_search() {
        let (desk, files) = (Desk::new("newer", &[("a.txt", "walrus")]), Files::default());
        desk.ready(&files);
        let q = Ask { text: "walrus".into(), roots: desk.roots(), count: 9 };
        let found = find(&files, &q, &|| true);
        assert!(found.cut && found.list.is_empty());
    }
    #[test]
    fn names_are_told_from_other_lines() {
        assert_eq!(names("  pub(crate) async fn look(a: u8) {"), Some("look"));
        assert_eq!(names("export default class Shop extends X {"), Some("Shop"));
        assert_eq!((names("## The way"), names("#[test]")), (Some("The way"), None));
        assert_eq!(names("return constant"), None);
    }
}
