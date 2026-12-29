//! Which parts of a document say how to work. A text that only describes something makes a poor
//! skill.
use crate::{contracts::GUIDES, paths::basename, project::short, rules::rule};
use fledgent_js as js;
use indexmap::{IndexMap, IndexSet};
use serde::Serialize;
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;

/// Short skills are read, long ones are not.
pub const LINES_PER_SKILL: usize = 6;

/// A line of a document that may be kept, as the engine reads it.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Line {
    /// The heading above it, which becomes the topic.
    pub skill_name: String,
    pub applicability: String,
    pub skill_id: String,
    pub tags: Vec<String>,
}
/// The word splitter of Resource2Skill knows only a-z and 0-9.
pub fn plain(text: &str) -> String {
    let bare = text.nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c));
    bare.collect::<String>().replace(['đ', 'Đ'], "d").to_lowercase()
}

const VERBS: &str = "run|use|keep|add|check|verify|test|build|install|create|write|open|start|avoid|prefer|ensure|make|set|put|call|read|\
update|edit|close|reuse|remove|delete|rebuild|restart|commit|push|review|choose|follow|define|place|pass|wait|treat|\
document|name|store|move|copy|handle|validate|register|import|export|declare|wrap|mark|report|ask|record|preserve|give|\
separate|include|merge|stop|leave|limit|work";
const VERBS_VI: &str = "chạy|dùng|sử dụng|kiểm tra|kiểm thử|tạo|viết|cài|đặt|mở|giữ|thêm|sửa|xóa|đọc|cập nhật|tránh|gọi|chọn|đóng|lưu|chờ|làm|ghi";
fn is_command(text: &str) -> bool {
    js::pattern!(
        r"^(?:npm|pnpm|yarn|bun|npx|node|python3?|pip|pytest|uv|cargo|go|docker|git|make|dotnet|gradle|mvn|bash|sh)\s+\S"
    )
    .is_match(text)
}
/// An instruction starts with a verb, also after "To do this," or a label, or says what must or
/// must not happen.
fn instructs(text: &str) -> bool {
    // These look at what comes after a word, which needs another kind of pattern.
    static MORE: LazyLock<Vec<fancy_regex::Regex>> = LazyLock::new(|| {
        let sign = "[A-Za-z0-9_]";
        let edge = format!("(?:(?<!{sign})(?={sign})|(?<={sign})(?!{sign}))");
        let make = |source: String| {
            let source = js::translated(&source).replace(r"(?-u:\b)", &edge);
            fancy_regex::Regex::new(&source).expect("a pattern of our own")
        };
        vec![
            make(format!(
                r"(?i)(?:^|[.:!?—–]\s+)(?:(?:to|when|before|after|if|for|on|in|while|once|from)\b[^.]{{2,90}}?,\s+)?(?:please\s+|always\s+|first,?\s+)?(?:{VERBS})\b(?! (?:in|decisions|questions|issues|source|screen)\b)"
            )),
            make(
                r"(?i)\b(?:always|never|must|should|do not|avoid|make sure|be sure to|required to)\b|\bdon't (?!exist|have|know|need)"
                    .into(),
            ),
            make(format!(
                r"(?i)(?:^|[.:!?—–]\s+)(?:(?:khi|trước khi|sau khi|nếu|để|muốn|trên|với|trong)\s[^.]{{2,90}}?,\s+)?(?:hãy\s+|luôn\s+|không\s+|chỉ\s+)?(?:{VERBS_VI})(?=[\s,.:]|$)"
            )),
            make(r"(?i)(?:^|\s)(?:hãy|luôn|không được|không nên|đừng|phải|bắt buộc)(?=\s)".into()),
        ]
    });
    is_command(text) || MORE.iter().any(|test| test.is_match(text).unwrap_or(false))
}

/// Whole sentences from the start of a long paragraph.
fn clip(line: &str) -> &str {
    if js::length(line) <= 240 {
        return line;
    }
    let mut end = 0;
    while end < line.len() {
        let next = end + sentence(&line[end..]);
        if js::length(js::trim_end(&line[..next])) > 240 {
            break;
        }
        end = next;
    }
    js::trim_end(&line[..end])
}
/// How long the first sentence is, with the space after it.
fn sentence(text: &str) -> usize {
    let mut signs = text.char_indices().skip(1).peekable();
    while let Some((at, c)) = signs.next() {
        let ends = signs.peek().is_none_or(|(_, next)| js::is_space(*next));
        if matches!(c, '.' | '!' | '?') && ends {
            let after = &text[at + 1..];
            return text.len() - after.trim_start_matches(js::is_space).len();
        }
    }
    text.len()
}
struct Block {
    line: usize,
    text: String,
    /// Of a heading.
    level: Option<usize>,
    parent: String,
}
/// The texts of a document with their first line. Editors wrap sentences over several lines.
fn blocks(raw: &str) -> Vec<Block> {
    let mut found: Vec<Block> = vec![];
    let (mut open, mut fence): (Option<usize>, bool) = (None, false);
    let rows: Vec<&str> = js::lines(raw).collect();
    // Settings at the top of a page are not part of its text.
    let top = (rows[0] == "---").then(|| rows.iter().skip(1).position(|row| *row == "---"));
    let start = top.flatten().map_or(0, |at| at + 2);
    for (n, row) in rows.iter().enumerate().skip(start) {
        let text = js::pattern!(r"^\s*(?:>\s?)+").replace(row, "");
        let (line, text) = (n + 1, js::trim(&text));
        if text.starts_with("```") || text.starts_with("~~~") {
            (open, fence) = (None, !fence);
            continue;
        }
        let new =
            |text: &str, level| Block { line, text: text.to_owned(), level, parent: String::new() };
        if fence {
            let typed = js::pattern!(r"^\$\s+").replace(text, "");
            if is_command(&typed) {
                found.push(new(&typed, None));
            }
            continue;
        }
        let head = js::pattern!(r"^(#{1,6})\s+(.+)").captures(text);
        if let Some(head) = &head {
            found.push(new(&head[2], Some(head[1].len())));
        }
        let aside = js::pattern!(r"^(?:\||<|!\[|[-=*_]{3,}$)").is_match(text);
        if head.is_some() || text.is_empty() || aside {
            open = None;
            continue;
        }
        let item = js::pattern!(r"(?i)^(?:[-*+]|\d+[.)])\s+(?:\[[ x]\]\s+)?").replace(text, "");
        // A line that ends a sentence is complete, so its source stays exact.
        match open.filter(|at| item == text && !found[*at].text.ends_with(['.', '!', '?', ':'])) {
            Some(at) => {
                found[at].text.push(' ');
                found[at].text += text;
            }
            None => {
                found.push(new(&item, None));
                open = Some(found.len() - 1);
            }
        }
    }
    found
}
const NO_TITLE: &str = "Section";
/// The texts of a document that may be kept, each under its heading, and its title.
pub fn guidance(file: &str, raw: &str) -> (Vec<Line>, String) {
    let mut all = blocks(raw);
    let mut trail: Vec<String> = vec![];
    let mut parents: IndexMap<String, IndexSet<String>> = IndexMap::new();
    for b in &mut all {
        let text = js::pattern!(r"!?\[([^\]]*)\]\([^)]*\)").replace_all(&b.text, "$1");
        b.text = js::pattern!(r"\*\*|__|`").replace_all(&text, "").into_owned();
        let Some(level) = b.level else { continue };
        let kept = rule(&format!("Title {}", b.text)).map(|text| text[6..].to_owned());
        b.text = kept.filter(|text| !text.is_empty()).unwrap_or(NO_TITLE.into());
        trail.truncate(level);
        b.parent = trail.iter().rev().find(|t| !t.is_empty()).cloned().unwrap_or_default();
        trail.resize(level, String::new());
        trail.push(b.text.clone());
        parents.entry(b.text.clone()).or_default().insert(b.parent.clone());
    }
    let title = all.iter().find(|b| b.level.is_some()).map(|b| b.text.clone()).unwrap_or_default();
    let (mut lines, mut topic) = (vec![], basename(file).to_owned());
    for b in &all {
        if b.level.is_some() {
            // "Verification" can occur in several parts. Its parent tells which one it is.
            let shared = b.text != NO_TITLE && !b.parent.is_empty() && parents[&b.text].len() > 1;
            topic = if shared { format!("{} · {}", b.parent, b.text) } else { b.text.clone() };
        } else if let Some(kept) = rule(clip(&b.text)) {
            lines.push(Line {
                tags: vec![plain(&format!("{topic} {kept}"))],
                skill_name: topic.clone(),
                applicability: kept,
                skill_id: format!("{file}#L{}", b.line),
            });
        }
    }
    (lines, title)
}
#[derive(Clone, Debug, PartialEq)]
pub struct Topic {
    pub topic: String,
    pub strength: f64,
    pub lines: Vec<Line>,
}
/// The sections that say how to work. The strength puts the clearest guidance first.
pub fn topics(file: &str, lines: &[Line]) -> Vec<Topic> {
    // Sections about the project, not about how to work on it.
    let aside = js::pattern!(
        r"(?i)^(?:licen[cs]e|change ?log|release notes|credits?|acknowledge?ments?|contributors|authors?|(?:table of )?contents|giấy phép|mục lục|tác giả|lịch sử thay đổi)\b"
    );
    // Files that usually say how to work, and folders that usually do not.
    let guide = js::pattern!(
        r"contribut|develop|test|build|review|style|convention|guid|release|deploy|setup|workflow|verif|security|huong|quy"
    );
    let background = js::pattern!(
        r"(?:^|\/)(?:research|notes?|ideas?|archive|history|blog|meetings?|drafts?)\/"
    );
    let mut sections: IndexMap<&str, Vec<&Line>> = IndexMap::new();
    for line in lines {
        sections.entry(&line.skill_name).or_default().push(line);
    }
    let place = plain(&file.replace('\\', "/"));
    let name = place.rsplit('/').next().unwrap_or_default();
    let says_how = guide.is_match(name) || GUIDES.iter().any(|g| name.contains(&**g));
    let weight =
        if says_how { 1.5 } else { 1.0 } * if background.is_match(&place) { 0.4 } else { 1.0 };
    let topic = |(topic, all): (&str, Vec<&Line>)| {
        let useful: Vec<Line> =
            all.iter().filter(|l| instructs(&l.applicability)).map(|l| (*l).clone()).collect();
        let count = useful.len();
        // A section that mostly describes something is not guidance.
        if topic == NO_TITLE || aside.is_match(topic) || count < 2 || count * 2 < all.len() {
            return None;
        }
        let strength =
            count.min(LINES_PER_SKILL) as f64 * (count as f64 / all.len() as f64) * weight;
        Some(Topic { topic: topic.to_owned(), strength, lines: useful })
    };
    sections.into_iter().filter_map(topic).collect()
}
/// The words to look for. Some match any text and would pull in lines about something else.
pub fn search_for(topic: &str) -> String {
    const FILLER: &str = " a an the and or of to in on for with is are be how what when your you we it its this that as at by from va la cua cho de cac mot nhung trong khi voi thi o ve ";
    let text = plain(topic);
    let words = js::pattern!("[a-z0-9]+").find_iter(&text).map(|w| w.as_str());
    let words: Vec<&str> = words.filter(|w| !FILLER.contains(&format!(" {w} "))).collect();
    if words.is_empty() {
        topic.to_owned()
    } else {
        words.join(" ")
    }
}
pub fn skill_name(file: &str, topic: &str) -> String {
    let text = plain(topic);
    let text = js::pattern!("[^a-z0-9]+").replace_all(&text, "-");
    let text = js::cut(&text, 28).trim_matches('-');
    let text = if text.is_empty() { "notes" } else { text };
    format!("doc-{text}-{}", &short(&format!("{file}\n{topic}"))[..9])
}

#[cfg(test)]
mod tests {
    use super::*;
    fn found(raw: &str) -> Vec<(usize, String)> {
        blocks(raw).into_iter().map(|b| (b.line, b.text)).collect()
    }
    #[test]
    fn wrapped_lines_are_one_text_and_code_only_counts_as_commands() {
        let raw = "---\ntitle: x\n---\n# Setup\nRun the\nserver first.\nThen wait\n\n- [x] Item one\n  goes on\n> quoted\n```sh\n$ npm test\nnot this\n```\n| a | b |\n---\n";
        let texts: Vec<_> = found(raw);
        let wanted = [
            (4, "Setup"),
            (5, "Run the server first."),
            (7, "Then wait"),
            (9, "Item one goes on quoted"),
            (13, "npm test"),
        ];
        assert_eq!(texts, wanted.map(|(n, t)| (n, t.to_owned())));
    }
    #[test]
    fn a_long_paragraph_keeps_whole_sentences() {
        let one = format!("{} end.", "word ".repeat(30));
        let long = format!("{one} {one} {one}");
        assert_eq!(clip(&long), one);
        assert_eq!(clip(&"x".repeat(300)), "");
        assert_eq!(clip("v1.2 is out. Use it"), "v1.2 is out. Use it");
        assert_eq!(sentence("v1.2 is out.  Use it"), "v1.2 is out.  ".len());
    }
    #[test]
    fn instructions_are_told_from_descriptions() {
        for text in [
            "Run the tests before a commit",
            "When a test fails, use the debugger",
            "Note: you must not push",
            "Hãy chạy kiểm tra trước",
            "Khi sửa mã, chạy lại kiểm thử.",
            "Things that don't work are removed",
            "When it runs, use in tests, run the server",
            "cargo test --all",
            // Only plain letters are parts of a word, as in JavaScript.
            "Runđ",
        ] {
            assert!(instructs(text), "{text}");
        }
        for text in [
            "The server has three parts",
            "Use in production is rare",
            "Files that don't exist are left out",
            "Rust is a language",
        ] {
            assert!(!instructs(text), "{text}");
        }
    }
    #[test]
    fn a_heading_that_occurs_twice_says_where_it_is() {
        let raw = "# Guide\n## Web\n### Tests\nRun the web tests always.\n## App\n### Tests\nRun the app tests always.\nThe tests are quick.\n";
        let (lines, title) = guidance("docs/TESTING.md", raw);
        let topics_: Vec<_> = lines.iter().map(|l| &*l.skill_name).collect();
        assert_eq!(
            (title.as_str(), topics_.as_slice()),
            ("Guide", &["Web · Tests", "App · Tests", "App · Tests"][..])
        );
        assert_eq!(
            (&*lines[0].skill_id, &*lines[2].tags[0]),
            ("docs/TESTING.md#L4", "app · tests the tests are quick.")
        );
        assert_eq!(topics("docs/TESTING.md", &lines).len(), 0);
        let (lines, _) = guidance("a.md", "# Build\nRun make first.\nUse the cache always.\n# License\nUse it freely now.\nKeep this notice here.\n");
        let found = topics("a.md", &lines);
        assert_eq!((found.len(), &*found[0].topic, found[0].strength), (1, "Build", 2.0));
        assert_eq!(topics("notes/a.md", &lines)[0].strength, 0.8);
    }
    #[test]
    fn names_have_only_plain_letters() {
        assert!(skill_name("a.md", "Hướng dẫn Đóng gói & phát hành lần đầu")
            .starts_with("doc-huong-dan-dong-goi-phat-hanh-"));
        assert!(skill_name("a.md", "???").starts_with("doc-notes-"));
        assert_eq!(
            (search_for("How to run the tests"), search_for("of the")),
            ("run tests".into(), "of the".into())
        );
    }
}
