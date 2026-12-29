//! Finds and reads one section of the documents instead of whole files.
use crate::{
    js::{self, cut, ensure, lines, object, trim, Result, Wrong},
    pattern,
    reader::Repo,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

const DOCUMENTS: usize = 1200;

struct Section {
    file: String,
    line: usize,
    level: usize,
    headings: Vec<String>,
    text: String,
}
impl Section {
    fn heading(&self) -> &str {
        self.headings.last().map_or("", |h| h)
    }
}
fn is_document(file: &str) -> bool {
    pattern!(r"(?i)\.(mdx?|markdown|txt|rst)$").is_match(file)
}
/// Without accents, so that somebody who types none finds it too.
fn plain(text: &str) -> String {
    let text = text.to_lowercase();
    text.nfd().filter(|c| !is_combining_mark(*c)).map(|c| if c == 'đ' { 'd' } else { c }).collect()
}
fn terms(text: &str) -> Vec<String> {
    let text = plain(text);
    pattern!(r"[\p{L}\p{N}_]+").find_iter(&text).map(|m| m.as_str().to_owned()).collect()
}
/// Splits a document at its headings. A # inside a code block is not a heading.
fn sections(file: &str, text: &str) -> Vec<Section> {
    let new = |line, level, headings| Section {
        file: file.to_owned(),
        line,
        level,
        headings,
        text: String::new(),
    };
    let mut list = vec![new(1, 0, vec![])];
    let mut fence = String::new();
    for (i, line) in lines(text).enumerate() {
        if let Some(mark) = pattern!(r"^\s*(```+|~~~+)").captures(line).map(|c| c[1].to_owned()) {
            if fence.is_empty() {
                fence = mark;
            } else if mark.starts_with(&fence) {
                fence.clear();
            }
        }
        let head = pattern!(r"^(#{1,6})\s+(.+?)\s*#*$").captures(line).filter(|_| fence.is_empty());
        let above = list.last_mut().expect("there is always one");
        let Some(head) = head else {
            above.text += line;
            above.text.push('\n');
            continue;
        };
        let level = head[1].len();
        let mut headings: Vec<String> = above.headings.iter().take(level - 1).cloned().collect();
        headings.push(head[2].to_owned());
        list.push(new(i + 1, level, headings));
    }
    list.retain(|s| s.level > 0 || !trim(&s.text).is_empty());
    list
}
/// What `work` says about each section of each document.
fn library<T: Send>(repo: &Repo, work: impl Fn(Section) -> T + Sync) -> Vec<T> {
    let all = repo.files().into_iter().filter(|f| is_document(f)).take(DOCUMENTS);
    let all: Vec<String> = all.collect();
    let own = |file: &str, text: &str| -> Vec<T> {
        sections(file, text).into_iter().map(&work).collect()
    };
    repo.each(&all, own).into_iter().flatten().flatten().collect()
}
/// BM25: rare words count more, and a long section does not win by being long.
pub fn search(repo: &Repo, query: &str) -> Result<Value> {
    let mut wanted: Vec<String> = vec![];
    for term in terms(query) {
        if !wanted.contains(&term) {
            wanted.push(term);
        }
    }
    ensure(!wanted.is_empty())?;
    let count = |s: Section| {
        let mut counts = vec![0usize; wanted.len()];
        let mut size = 0;
        let mut add = |text: &str, times: usize| {
            for term in terms(text) {
                size += times;
                if let Some(at) = wanted.iter().position(|w| *w == term) {
                    counts[at] += times;
                }
            }
        };
        add(&s.text, 1);
        // The heading says what a section is about, so its words count three times.
        add(s.heading(), 3);
        (s, counts, size)
    };
    let rows: Vec<(Section, Vec<usize>, usize)> = library(repo, count);
    let all = rows.len() as f64;
    let average = rows.iter().map(|r| r.2 as f64).sum::<f64>() / all.max(1.0);
    let rarity: Vec<f64> = (0..wanted.len())
        .map(|w| {
            let n = rows.iter().filter(|r| r.1[w] > 0).count() as f64;
            (1.0 + (all - n + 0.5) / (n + 0.5)).ln()
        })
        .collect();
    let score = |r: &(Section, Vec<usize>, usize)| {
        let length = 1.2 * (0.25 + (0.75 * r.2 as f64) / average);
        r.1.iter()
            .zip(&rarity)
            .fold(0.0, |sum, (n, rare)| sum + (rare * *n as f64 * 2.2) / (*n as f64 + length))
    };
    let mut found: Vec<(f64, &Section)> =
        rows.iter().map(|r| (score(r), &r.0)).filter(|r| r.0 > 0.0).collect();
    found.sort_by(|a, b| b.0.total_cmp(&a.0));
    let show = |(score, s): &(f64, &Section)| {
        json!({
            "source": format!("{}#L{}", s.file, s.line),
            "headings": s.headings.join(" > "),
            "score": js::number((score * 100.0 + 0.5).floor() / 100.0),
            "text": cut(trim(&s.text), 1200),
        })
    };
    Ok(found.iter().take(6).map(show).collect())
}
pub fn contents(repo: &Repo) -> Value {
    let mut tree: Vec<(String, Vec<String>)> = vec![];
    let mut known: HashMap<String, usize> = HashMap::new();
    for s in library(repo, |s| s) {
        let at = *known.entry(s.file.clone()).or_insert(tree.len());
        if at == tree.len() {
            tree.push((s.file.clone(), vec![]));
        }
        if s.level > 0 {
            tree[at].1.push(format!("{}{} (L{})", "  ".repeat(s.level - 1), s.heading(), s.line));
        }
    }
    object(tree.into_iter().take(200).map(|(file, list)| (file, json!(list))))
}
pub fn section(repo: &Repo, file: &str, heading: &str) -> Result<Value> {
    ensure(is_document(file))?;
    let list = sections(file, &repo.read(file)?);
    let wanted = plain(trim(&pattern!(r"^#+\s*").replace(heading, "")));
    ensure(!wanted.is_empty())?;
    let titles: Vec<String> = list.iter().map(|s| plain(s.heading())).collect();
    let at = titles.iter().position(|t| *t == wanted);
    let at = at.or_else(|| titles.iter().position(|t| t.contains(&wanted))).ok_or(Wrong)?;
    // Everything below the heading, up to the next one of the same or a higher level.
    let part = list[at + 1..].iter().take_while(|s| s.level > list[at].level);
    let part = std::iter::once(&list[at]).chain(part);
    let text: String =
        part.map(|s| format!("{} {}\n{}", "#".repeat(s.level), s.heading(), s.text)).collect();
    Ok(json!({ "source": format!("{file}#L{}", list[at].line), "text": trim(&text) }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::Desk;
    fn desk(name: &str) -> Desk {
        Desk::new(name, &[
            ("docs/guide.md", "# Guide\n\nHello.\n\n## Reset a password\n\nOpen the settings.\n\n```sh\n# no heading\n```\n\n### On a phone\n\nTap your picture.\n\n## Đăng nhập ##\n\nMở trang.\n"),
            ("docs/other.md", "Only text.\n"),
        ])
    }
    #[test]
    fn a_section_has_everything_below_its_heading() {
        let d = desk("section");
        let v = section(&d.repo, "docs/guide.md", "## reset a PASSWORD").unwrap();
        assert_eq!(v["source"], "docs/guide.md#L5");
        let text = v["text"].as_str().unwrap();
        assert!(text.contains("# no heading") && text.ends_with("Tap your picture."), "{text}");
        assert_eq!(
            section(&d.repo, "docs/guide.md", "phone").unwrap()["source"],
            "docs/guide.md#L13"
        );
        assert!(section(&d.repo, "docs/guide.md", "nothing").is_err());
        assert!(section(&d.repo, "docs/guide.md", "#").is_err());
        assert!(section(&d.repo, "a.ts", "x").is_err());
    }
    #[test]
    fn a_search_needs_no_accents() {
        let d = desk("search");
        let v = search(&d.repo, "dang nhap").unwrap();
        assert_eq!(
            (&v[0]["headings"], v.as_array().unwrap().len()),
            (&json!("Guide > Đăng nhập"), 1)
        );
        assert_eq!(
            search(&d.repo, "how to reset password").unwrap()[0]["source"],
            "docs/guide.md#L5"
        );
        assert!(search(&d.repo, "?!").is_err());
    }
    #[test]
    fn contents_show_the_levels() {
        let v = contents(&desk("contents").repo);
        assert_eq!(v["docs/guide.md"][2], "    On a phone (L13)");
        assert_eq!(v["docs/other.md"], json!([]));
    }
}
