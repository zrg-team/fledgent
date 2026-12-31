//! MEMORY.md: the list of notes that every session starts with.
use crate::text::{alike, title_of};
use regex::Regex;
use std::sync::LazyLock;

/// Only this much of it is read at the start.
pub const LINES: usize = 200;
pub const BYTES: usize = 25_000;

#[derive(Debug, PartialEq)]
pub struct Pointer {
    pub line: usize,
    /// The file without its ending.
    pub name: String,
    pub title: Option<String>,
    pub hook: String,
    /// The line is about nothing else.
    pub alone: bool,
    /// A session starts with this line.
    pub read: bool,
}
static LINK: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\[([^\]\n]*)\]\(<?([^)\n>]+?\.md)>?\)|\[\[([^\]\n|#]+)[^\]\n]*\]\]").unwrap()
});

/// The notes that a text names, with the title that it gives them.
pub fn names(text: &str) -> Vec<(String, Option<String>)> {
    if !text.contains('[') {
        return vec![];
    }
    let found = LINK.captures_iter(text).filter_map(|c| match (c.get(2), c.get(3)) {
        (Some(file), _) => {
            let file = file.as_str().trim_start_matches("./").replace("%20", " ");
            if file.contains("://") {
                return None;
            }
            let name = file.trim_end_matches(".md").to_owned();
            let title = c[1].trim().trim_matches('`').to_owned();
            // The name of the file is no title.
            let own = title.is_empty() || title.trim_end_matches(".md") == name;
            Some((name, (!own).then_some(title)))
        }
        (_, Some(name)) => Some((name.as_str().trim().trim_end_matches(".md").to_owned(), None)),
        _ => None,
    });
    found.collect()
}
/// The text with another name in every link that led to `from`.
pub fn relinked(text: &str, from: &str, to: &str) -> String {
    let change = |c: &regex::Captures| {
        let Some(name) = c.get(2).or(c.get(3)) else { return c[0].to_owned() };
        let own = name.as_str().trim().trim_start_matches("./").replace("%20", " ");
        if !alike(own.trim_end_matches(".md"), from) {
            return c[0].to_owned();
        }
        let end = if own.ends_with(".md") { ".md" } else { "" };
        let all = c.get(0).map_or(0, |m| m.start());
        let (before, after) = (&c[0][..name.start() - all], &c[0][name.end() - all..]);
        format!("{before}{to}{end}{after}")
    };
    LINK.replace_all(text, change).into_owned()
}
pub fn pointers(text: &str) -> Vec<Pointer> {
    let mut out = Vec::new();
    let mut bytes = 0;
    for (line, content) in text.lines().enumerate() {
        bytes += content.len() + 1;
        let read = line < LINES && bytes <= BYTES;
        let all = names(content);
        let alone = all.len() == 1;
        let hook = match (all.len(), LINK.find(content)) {
            (1, Some(m)) => content[m.end()..]
                .trim_start_matches(['*', '`', ' ', '\t', '—', '–', '-', ':'])
                .trim()
                .to_owned(),
            _ => String::new(),
        };
        out.extend(all.into_iter().map(|(name, title)| Pointer {
            line,
            name,
            title,
            hook: hook.clone(),
            alone,
            read,
        }));
    }
    out
}
/// Text in the list that is no pointer: older versions kept everything here, and so do sub-agents.
/// A heading that has only pointers below it does not count.
pub fn facts(text: &str) -> String {
    let level = |l: &str| {
        let rest = l.trim_start_matches('#');
        let own = rest.is_empty() || rest.starts_with([' ', '\t']);
        if own {
            l.len() - rest.len()
        } else {
            0
        }
    };
    // Takes back the headings that have turned out to be empty, down to this level.
    let clear = |out: &mut Vec<&str>, from: usize| {
        while out.last().is_some_and(|l| l.is_empty() || level(l) >= from) {
            out.pop();
        }
    };
    let mut out: Vec<&str> = Vec::new();
    for line in text.trim_start_matches('\u{feff}').lines().filter(|l| names(l).is_empty()) {
        let line = line.trim_end();
        if level(line) > 0 {
            clear(&mut out, level(line));
        }
        let gap = line.is_empty() || level(line) > 0;
        if gap && out.last().is_some_and(|l| !l.is_empty()) {
            out.push("");
        }
        if !line.is_empty() {
            out.push(line);
        }
    }
    clear(&mut out, 1);
    let is_text = |l: &&str| {
        !l.is_empty() && level(l) == 0 && !l.trim_start().starts_with(['>', '<']) && *l != "---"
    };
    if out.iter().any(is_text) {
        out.join("\n")
    } else {
        String::new()
    }
}
fn ending(text: &str) -> &'static str {
    if text.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    }
}
fn joined(lines: &[String], like: &str) -> String {
    let end = ending(like);
    if lines.is_empty() {
        String::new()
    } else {
        lines.join(end) + end
    }
}
pub fn line_of(name: &str, title: &str, hook: &str) -> String {
    let title = title.replace(['[', ']', '\n'], " ");
    let hook = if hook.is_empty() { String::new() } else { format!(" — {hook}") };
    format!("- [{}]({name}.md){hook}", title.trim())
}
/// The line that is only about this note.
pub fn find(text: &str, name: &str) -> Option<(usize, String)> {
    let mut lines = text.lines().enumerate();
    lines
        .find(|(_, l)| matches!(&names(l)[..], [(n, _)] if alike(n, name)))
        .map(|(i, l)| (i, l.to_owned()))
}
/// Puts a line where the note has one now, or else `at` a place or to the end.
/// None takes it away.
pub fn with(text: &str, name: &str, line: Option<&str>, at: Option<usize>) -> String {
    let mut lines: Vec<String> = text.lines().map(str::to_owned).collect();
    match (find(text, name), line) {
        (Some((i, _)), Some(line)) => lines[i] = line.to_owned(),
        (Some((i, _)), None) => {
            lines.remove(i);
        }
        (None, Some(line)) => {
            let first = lines.iter().position(|l| !names(l).is_empty());
            let last = lines.iter().rposition(|l| !names(l).is_empty()).map(|i| i + 1);
            // One at the end of a long list would never be read.
            let long = lines.len() >= LINES || text.len() + line.len() + 1 > BYTES;
            let end = if long { first.or(Some(0)) } else { last };
            lines.insert(at.or(end).unwrap_or(lines.len()).min(lines.len()), line.to_owned());
        }
        (None, None) => return text.to_owned(),
    }
    joined(&lines, text)
}
/// The same line with another title or another text behind it.
pub fn renamed(line: &str, name: &str, title: Option<&str>, hook: Option<&str>) -> String {
    let old = pointers(line);
    let Some(old) = old.first() else { return line_of(name, title.unwrap_or(name), "") };
    let own = title_of(name);
    let title = title.or(old.title.as_deref()).unwrap_or(&own);
    let space: String = line.chars().take_while(|c| c.is_whitespace()).collect();
    space + &line_of(name, title, hook.unwrap_or(&old.hook))
}

#[cfg(test)]
mod tests {
    use super::*;
    const LIST: &str = "# Notes\n\n- [No npm](no-npm.md) — use pnpm\n- [[old-name]] is the past\n- [no-npm.md](no-npm.md), [[a]] and [B](b.md)\n- [site](https://x.y/z.md)\n";
    #[test]
    fn both_notations_are_pointers() {
        let all = pointers(LIST);
        let short: Vec<_> = all.iter().map(|p| (p.line, &*p.name, p.title.as_deref())).collect();
        assert_eq!(
            short,
            [
                (2, "no-npm", Some("No npm")),
                (3, "old-name", None),
                (4, "no-npm", None),
                (4, "a", None),
                (4, "b", Some("B"))
            ]
        );
        assert_eq!((&*all[0].hook, &*all[1].hook), ("use pnpm", "is the past"));
        assert!(facts(LIST).contains("site"));
        assert_eq!(facts("# Notes\n\n- [No npm](no-npm.md) — use pnpm\n"), "");
        assert_eq!(facts("# Notes\n- We use pnpm\n"), "# Notes\n- We use pnpm");
    }
    #[test]
    fn text_in_the_list_keeps_its_paragraphs() {
        let list = "# Notes\r\n\r\nOne.\r\n\r\nTwo.\r\n\r\n## Files\r\n- [A](a.md)\r\n\r\n### Old\r\n- [B](b.md)\r\n\r\n\r\n## Rules\r\n#1 is first\r\n\r\n## End\r\n";
        assert_eq!(facts(list), "# Notes\n\nOne.\n\nTwo.\n\n## Rules\n#1 is first");
        assert_eq!(facts("## Files\n- [A](a.md)\n# Rules\n---\n"), "");
    }
    #[test]
    fn a_line_is_added_changed_and_taken_away() {
        let line = line_of("new-one", "New [one]", "why");
        assert_eq!(line, "- [New  one](new-one.md) — why");
        let more = with(LIST, "new-one", Some(&line), None);
        assert!(more.ends_with("z.md)\n") && more.contains("[B](b.md)\n- [New  one]"), "{more}");
        assert_eq!(with(&more, "new-one", None, None), LIST);
        let (at, old) = find(LIST, "no-npm").unwrap();
        assert_eq!(at, 2);
        assert_eq!(renamed(&old, "no-npm", Some("Pnpm"), None), "- [Pnpm](no-npm.md) — use pnpm");
        assert_eq!(renamed("- [[x-y]] is z", "x-y", None, Some("w")), "- [X y](x-y.md) — w");
        let less = with(LIST, "no-npm", None, None);
        assert_eq!(with(&less, "no-npm", Some(&old), Some(at)), LIST, "it goes back to its place");
        assert_eq!(with("", "a", Some("- [A](a.md)"), None), "- [A](a.md)\n");
        assert_eq!(with("- [B](b.md)\r\n", "b", Some("- [C](b.md)"), None), "- [C](b.md)\r\n");
    }
    #[test]
    fn links_follow_a_note_to_its_new_name() {
        let text = "See [[old-one]], [[old-one|this]], [it](old-one.md) and [x](./old-one.md#a).\n[[old-one-2]] [y](https://a.b/old-one.md)\n";
        let new = "See [[new]], [[new|this]], [it](new.md) and [x](./old-one.md#a).\n[[old-one-2]] [y](https://a.b/old-one.md)\n";
        assert_eq!(relinked(text, "old-one", "new"), new);
        assert_eq!(relinked("[[a]] [b](b c.md)", "b c", "d"), "[[a]] [b](d.md)");
    }
    #[test]
    fn only_the_start_of_a_long_list_is_read() {
        let long: String = (0..250).map(|i| format!("- [N{i}](n{i}.md)\n")).collect();
        let all = pointers(&long);
        assert!(all[199].read && !all[200].read);
        let more = with(&long, "x", Some("- [X](x.md)"), None);
        assert!(more.starts_with("- [X](x.md)\n"), "a new one is read");
        let wide = format!("- [A](a.md) {}\n- [B](b.md)\n", "x".repeat(BYTES));
        assert!(!pointers(&wide)[1].read);
    }
}
