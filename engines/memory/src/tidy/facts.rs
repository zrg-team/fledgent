//! What a note says, one statement after the other. With this the program can tell by itself what a
//! change takes away and what it adds, so nobody has to believe a model about that.
use crate::model::Head;
use regex::{Captures, Regex};
use std::{collections::BTreeSet, sync::LazyLock};
use unicode_normalization::UnicodeNormalization;

/// Without these, a sentence says the same. Words like "to", "was" or "only" are not among them.
const EMPTY: [&str; 24] = [
    "a", "an", "the", "is", "are", "be", "it", "its", "this", "that", "these", "those", "there",
    "of", "and", "là", "và", "của", "các", "những", "thì", "mà", "này", "đó",
];
/// Chinese, Japanese and Korean have no spaces between their words, so each sign counts.
const SIGNS: &str = r"\x{3040}-\x{30ff}\x{3400}-\x{9fff}\x{ac00}-\x{d7af}";

/// The statements of a Markdown text.
pub fn sentences(markdown: &str) -> Vec<String> {
    static LEAD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"^\s*(?:>\s*)*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)?").unwrap()
    });
    /// The line of a table or the start of a code block.
    static RULE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[-=|:`~\s]+\w*$").unwrap());
    /// Where a sentence ends. What belongs to it is in the groups.
    static END: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"([.!?]["'”’)\]*_`]*)\s+|([。！？])|\s+[—–]\s+|;\s+"#).unwrap()
    });
    let mut out = Vec::new();
    for line in markdown.lines() {
        let line = LEAD.replace(line, "");
        let line = line.trim();
        if line.is_empty() || RULE.is_match(line) {
            continue;
        }
        let own = |c: &Captures| c.get(1).or(c.get(2)).map_or("", |m| m.as_str()).to_owned() + "\n";
        let ends = END.replace_all(line, own);
        let all = ends.split('\n').map(str::trim);
        out.extend(
            all.filter(|s| !s.trim_matches([' ', '*', '_', '|']).is_empty()).map(str::to_owned),
        );
    }
    out
}
/// The notes, files and addresses that a text leads to.
pub fn links(text: &str) -> BTreeSet<String> {
    static LINK: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\[\[([^\]\n|#]+)|\]\(<?([^)\s>#]+)").unwrap());
    let all = LINK.captures_iter(text).filter_map(|c| c.get(1).or(c.get(2)));
    all.map(|m| name(m.as_str())).collect()
}
/// Which of these notes an answer means, whatever signs it has put around the name.
pub fn named<'a>(mut all: impl Iterator<Item = &'a str>, id: &str) -> Option<usize> {
    let around = |c: char| c.is_whitespace() || "[]()<>{}\"'`,".contains(c);
    let id = name(id.trim_matches(around));
    all.position(|own| name(own) == id)
}
/// The name of a note in a link, however it is written.
pub fn name(id: &str) -> String {
    let id = id.trim().to_lowercase();
    id.strip_suffix(".md").unwrap_or(&id).to_owned()
}
fn plain(text: &str) -> String {
    text.nfkc().flat_map(char::to_lowercase).collect()
}
/// Its words and signs in their order, whatever they look like in Markdown.
pub fn words(text: &str) -> Vec<String> {
    in_order(&plain(text))
}
fn in_order(text: &str) -> Vec<String> {
    /// A word with everything that stands in it without a space, like `src/app.ts`, or a sign that
    /// says something, like < or %.
    static WORD: LazyLock<Regex> = LazyLock::new(|| {
        let word = format!(r"[\w--[{SIGNS}]]+");
        let within = r#"[^\w\s`*|"“”()\[\]{}<>,;]+"#;
        let sign = r#"[^\w\s`*|"'“”‘’()\[\]{},;.:!?…—–−-]"#;
        Regex::new(&format!("[{SIGNS}]|{word}(?:{within}{word})*|[-−]|{sign}")).unwrap()
    });
    let letter = |c: char| c.is_alphanumeric() || c == '_';
    let mut out = Vec::new();
    for m in WORD.find_iter(text) {
        let word = m.as_str();
        // A minus counts before a number, and not as a hyphen or a dash.
        if matches!(word, "-" | "−") {
            let before = text[..m.start()].chars().next_back();
            let after = text[m.end()..].chars().next();
            if before.is_some_and(letter) || !after.is_some_and(|c| c.is_ascii_digit()) {
                continue;
            }
        }
        let word = word.trim_matches('_');
        if !word.is_empty() && !EMPTY.contains(&word) {
            out.push(word.to_owned());
        }
    }
    out
}
/// Whether a sentence says "not" or "only". The same words without it say something else.
#[derive(Clone, Copy, Default, PartialEq)]
struct Turn {
    not: bool,
    only: bool,
}
struct Said {
    words: Vec<String>,
    turn: Turn,
}
fn said(text: &str) -> Said {
    static NOT: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"\b(?:not|no|never|none|nothing|nobody|neither|nor|without|cannot|\w+n['’]t",
            r"|không|chưa|đừng|chẳng|chớ|cấm|nicht|kein\w*|nie|niemals|ohne|pas|jamais|sans|aucun\w*",
            r"|nunca|sin|ningún\w*|não|sem|не|нет|никогда|без)\b|[不没沒無无别勿]|ない|ません|않|없",
        ))
        .unwrap()
    });
    static ONLY: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"\b(?:only|except|unless|rarely|sometimes|chỉ|trừ|nur|außer|seulement|sauf|solo|sólo|salvo",
            r"|только)\b|[仅僅只]|だけ|만",
        ))
        .unwrap()
    });
    let text = plain(text);
    let turn = Turn { not: NOT.is_match(&text), only: ONLY.is_match(&text) };
    Said { words: in_order(&text), turn }
}

/// A note in which statements are looked up.
pub struct Text {
    /// Each statement and the part of the note that it is in.
    pub facts: Vec<(&'static str, String)>,
    said: Vec<Said>,
    links: BTreeSet<String>,
}
impl Text {
    /// The title of a note that goes is no statement, so it can be left out.
    pub fn new(head: &Head, text: &str, title: bool) -> Self {
        let names = ["title", "line", "about"].into_iter().zip(head.parts());
        let own = names.filter(|(part, _)| title || *part != "title");
        let own = own.filter_map(|(part, text)| Some((part, text?.to_owned())));
        let facts: Vec<_> =
            own.chain(sentences(text).into_iter().map(|text| ("text", text))).collect();
        let said = facts.iter().map(|(_, text)| said(text)).collect();
        let links = facts.iter().flat_map(|(_, text)| links(text)).collect();
        Self { facts, said, links }
    }
    /// The same words in the same order, in up to three sentences that follow each other.
    ///
    /// This is strict on purpose. What is only said in other words is for somebody who can read.
    /// A link to one of `own`, the notes of the same change, is no statement.
    pub fn says(&self, fact: &str, own: &BTreeSet<String>) -> bool {
        let want = said(fact);
        if links(fact).iter().any(|l| !own.contains(l) && !self.links.contains(l)) {
            return false;
        }
        for at in 0..self.said.len() {
            let (mut near, mut turn) = (Vec::new(), Turn::default());
            for next in self.said[at..].iter().take(3) {
                near.extend(&next.words);
                turn = Turn { not: turn.not || next.turn.not, only: turn.only || next.turn.only };
                let mut rest = near.iter();
                if turn == want.turn && want.words.iter().all(|w| rest.any(|n| *n == w)) {
                    return true;
                }
            }
        }
        want.words.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn says(text: &str, fact: &str) -> bool {
        Text::new(&Head::default(), text, true).says(fact, &BTreeSet::new())
    }
    #[test]
    fn the_same_words_in_the_same_order_are_still_there() {
        for (text, fact) in [
            (
                "Run `pnpm test` before you say that a change is done.",
                "Run pnpm test before you say **that change** is done",
            ),
            ("Always open a pull request.\nNever commit to main.", "never commit to _main_"),
            (
                "Prices are in cents. They never have a comma.",
                "Prices are in cents; they never have a comma",
            ),
            (
                "Các mật khẩu của tài khoản thử được đặt lại mỗi đêm lúc 02:00.",
                "Mật khẩu tài khoản thử được đặt lại mỗi đêm lúc 02:00",
            ),
            ("開発サーバーはポート4000で動きます。", "**開発サーバー**はポート4000で動きます"),
            ("See [[Shop-Page]] and [it](docs/a.md).", "[[shop-page|this]] and [that](docs/a.md)"),
            // The same letter can be one sign, or a letter with an accent after it.
            ("Kho\u{302}ng commit va\u{300}o main.", "Không commit vào main."),
            ("Anything", "---"),
        ] {
            assert!(says(text, fact), "{fact}");
        }
    }
    #[test]
    fn anything_else_is_another_statement() {
        for (text, fact) in [
            ("The server runs on port 4000.", "The server runs on port 5173."),
            (
                "Deploys to production go out on Thursday after the standup.",
                "Deploys to production go out on Tuesday after the standup.",
            ),
            (
                "Port 4000 is for tests and 5173 for design.",
                "Port 5173 is for tests and 4000 for design.",
            ),
            ("Run `pnpm test` before a change is done.", "Run `npm test` before a change is done."),
            ("See `src/app.ts` for the start.", "See `src/app.t` for the start."),
            ("See src/app.ts now.", "See src/app now."),
            ("The start is in [[shop-page]].", "The start is in [[shop]]."),
            ("The start is in shop.", "The start is in [[shop]]."),
            ("It is on https://a.b/c.", "It is on https://a.b/d."),
            ("Read [it](x.md).", "Read [it](y.md)."),
            ("Videos have > 90 seconds.", "Videos have < 90 seconds."),
            ("The offset is 1.", "The offset is -1."),
            ("Turn it off.", "Turn it on."),
            ("It was on main.", "It has been on main."),
            ("Python 3.10 works.", "Python 3.10+ works."),
            (
                "Commits to main are allowed for small fixes.",
                "Commits to main are not allowed for small fixes.",
            ),
            (
                "Commits to main are never allowed for small fixes.",
                "Commits to main are allowed for small fixes.",
            ),
            ("Only admins can deploy.", "Admins can deploy."),
            ("Admins can deploy.", "Only admins can deploy."),
            (
                "Không được commit vào main khi sửa lỗi nhỏ.",
                "Được commit vào main khi sửa lỗi nhỏ.",
            ),
            ("Chạy test trước khi build.", "Chạy test sau khi build."),
            ("Build. One. Two. Three. It is slow.", "The build is slow."),
            ("One. Two.", "Something else entirely"),
        ] {
            assert!(!says(text, fact), "{fact}");
        }
    }
    #[test]
    fn a_link_to_a_note_of_the_same_change_is_no_statement() {
        let text = Text::new(&Head::default(), "See the tests.", true);
        assert!(!text.says("See the [[tests]].", &BTreeSet::new()));
        assert!(text.says("See the [[Tests]].", &[name("tests.md")].into()));
    }
    #[test]
    fn a_text_falls_into_sentences() {
        let text = "# Head\n- One is `a.b`. Two! (Three?) Four\n1. Five — six; seven\n\n```js\ncode here\n```\n| a | b |\n|---|---|\n> quote\n- [ ] To do";
        assert_eq!(
            sentences(text),
            [
                "Head",
                "One is `a.b`.",
                "Two!",
                "(Three?)",
                "Four",
                "Five",
                "six",
                "seven",
                "code here",
                "| a | b |",
                "quote",
                "To do"
            ]
        );
    }
    #[test]
    fn the_title_of_a_note_that_goes_does_not_count() {
        let head = Head { title: Some("Port".into()), line: Some("5173".into()), about: None };
        let parts = |title| Text::new(&head, "It runs.", title).facts;
        assert_eq!(parts(false), [("line", "5173".to_owned()), ("text", "It runs.".to_owned())]);
        assert_eq!(parts(true)[0], ("title", "Port".to_owned()));
    }
}
