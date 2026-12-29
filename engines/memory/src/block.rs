//! The part of an AGENTS.md or CLAUDE.md that Fledgent writes. The rest stays as it is.
use crate::{model::Kind, text::same};

const START: &str = "<!-- Fledgent memory: start. You can edit this list here or in Fledgent. -->";
const END: &str = "<!-- Fledgent memory: end -->";
const OPEN: &str = "<!-- Fledgent memory: start";
/// The order in the file. The headings also tell the agent what an entry is.
const PARTS: [(Kind, &str); 4] = [
    (Kind::User, "About the user"),
    (Kind::Feedback, "How to work"),
    (Kind::Project, "Good to know"),
    (Kind::Reference, "Where to look"),
];

#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Entry {
    pub kind: Kind,
    pub title: Option<String>,
    pub text: String,
}
impl Entry {
    pub fn is(&self, other: &Entry) -> bool {
        same(&self.text) == same(&other.text)
    }
}
/// The text before the part, in it and behind it.
fn split(text: &str) -> Option<(&str, &str, &str)> {
    let from = text.find(OPEN)?;
    let inner = from + text[from..].find("-->")? + 3;
    // Without its end, it goes on to the end of the file.
    let (to, after) = match text[inner..].find(END) {
        Some(at) => (inner + at, inner + at + END.len()),
        None => (text.len(), text.len()),
    };
    Some((&text[..from], &text[inner..to], &text[after..]))
}
pub fn read(text: &str) -> Vec<Entry> {
    let Some((_, inner, _)) = split(text) else { return vec![] };
    let mut out: Vec<Entry> = Vec::new();
    let mut kind = Kind::Feedback;
    let mut open = false;
    for line in inner.lines() {
        if let Some(head) = line.strip_prefix('#') {
            let head = head.trim_start_matches('#').trim();
            kind = PARTS.iter().find(|p| p.1.eq_ignore_ascii_case(head)).map_or(kind, |p| p.0);
            open = false;
        } else if let Some(first) = line.strip_prefix("- ").or(line.strip_prefix("* ")) {
            let first = first.trim();
            let title = first.strip_prefix("**").and_then(|t| t.strip_suffix("**"));
            let title = title.filter(|t| !t.contains("**")).map(str::to_owned);
            let text = if title.is_some() { String::new() } else { first.to_owned() };
            out.push(Entry { kind, title, text });
            open = true;
        } else if let (true, Some(last)) = (open, out.last_mut()) {
            if line.trim().is_empty() || line.starts_with([' ', '\t']) {
                let line = line.strip_prefix("  ").unwrap_or(line.trim_start());
                if !last.text.is_empty() {
                    last.text.push('\n');
                }
                last.text += line.trim_end();
            } else {
                open = false;
            }
        }
    }
    for e in &mut out {
        e.text = e.text.trim().to_owned();
        // A bold line alone is the text itself.
        if e.text.is_empty() {
            e.text = e.title.take().unwrap_or_default();
        }
    }
    out.retain(|e| !e.text.is_empty());
    out
}
/// The file with exactly these entries. An empty text when nothing is left of it.
pub fn write(text: &str, entries: &[Entry]) -> String {
    let (before, after) = match split(text) {
        Some((before, _, after)) => (before, after),
        None => (text, ""),
    };
    let (before, after) = (before.trim_end(), after.trim());
    let part = part(entries);
    let all: Vec<&str> =
        [before, &part, after].into_iter().filter(|p| !p.trim().is_empty()).collect();
    if all.is_empty() {
        return String::new();
    }
    let all = all.join("\n\n") + "\n";
    if text.contains("\r\n") {
        all.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        all
    }
}
fn part(entries: &[Entry]) -> String {
    if entries.is_empty() {
        return String::new();
    }
    let mut out = format!("{START}\n## Memory\n");
    for (kind, head) in PARTS {
        let own = |k: Kind| if k == Kind::Session { Kind::Project } else { k };
        let mut mine = entries.iter().filter(|e| own(e.kind) == kind).peekable();
        if mine.peek().is_none() {
            continue;
        }
        out += &format!("\n### {head}\n\n");
        for e in mine {
            let body = e.text.replace('\n', "\n  ");
            let body = body.lines().map(str::trim_end).collect::<Vec<_>>().join("\n");
            out += &match &e.title {
                Some(title) => format!("- **{}**\n  {body}\n", title.replace("**", "").trim()),
                None => format!("- {body}\n"),
            };
        }
    }
    out + "\n" + END
}

#[cfg(test)]
mod tests {
    use super::*;
    fn entry(kind: Kind, title: Option<&str>, text: &str) -> Entry {
        Entry { kind, title: title.map(str::to_owned), text: text.to_owned() }
    }
    #[test]
    fn entries_come_back_as_they_were() {
        let all = [
            entry(Kind::User, None, "Speaks Vietnamese"),
            entry(Kind::Feedback, Some("No npm"), "Use pnpm.\n\n- one\n- two"),
            entry(Kind::Feedback, None, "**Never** push"),
            entry(Kind::Reference, None, "The wiki is at https://x.y"),
        ];
        let text = write("# Mine\n\nKeep this.\n", &all);
        assert!(text.starts_with("# Mine\n\nKeep this.\n\n<!-- Fledgent memory"), "{text}");
        assert_eq!(read(&text), all);
        // Changing it leaves the rest alone, also behind it.
        let text = text + "\nAnd this.\n";
        let less = write(&text, &all[..1]);
        assert!(
            less.starts_with("# Mine\n\nKeep this.\n\n<!--")
                && less.ends_with("-->\n\nAnd this.\n")
        );
        assert_eq!(read(&less), &all[..1]);
        assert_eq!(write(&less, &[]), "# Mine\n\nKeep this.\n\nAnd this.\n");
        assert_eq!(write(&write("", &all), &[]), "");
        assert_eq!(read("# Mine\n- not ours\n"), []);
    }
    #[test]
    fn a_list_that_was_edited_by_hand_is_read() {
        let text = "<!-- Fledgent memory: start -->\n- first\n* second\n  goes on\n### About the user\n- third\n\nloose text\n<!-- Fledgent memory: end -->";
        let kinds: Vec<_> = read(text).into_iter().map(|e| (e.kind, e.text)).collect();
        assert_eq!(
            kinds,
            [
                (Kind::Feedback, "first".to_owned()),
                (Kind::Feedback, "second\ngoes on".to_owned()),
                (Kind::User, "third".to_owned())
            ]
        );
        assert_eq!(read("<!-- Fledgent memory: start -->\n- open end").len(), 1);
        let windows = write("a\r\nb\r\n", &[entry(Kind::User, None, "x\ny")]);
        assert!(!windows.replace("\r\n", "").contains('\n'), "{windows:?}");
        assert_eq!(read(&windows)[0].text, "x\ny");
    }
}
