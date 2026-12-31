//! Texts the way they are compared, shown and named.
use regex::Regex;
use std::{borrow::Cow, sync::LazyLock};
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// Lower case and without accents, so that a search finds both spellings.
pub fn plain(text: &str) -> String {
    let same = |c: char| if matches!(c, 'đ' | 'Đ') { 'd' } else { c };
    let marks = text.nfd().filter(|c| !is_combining_mark(*c));
    marks.map(same).flat_map(char::to_lowercase).collect()
}
/// A number for a longer text. It stays the same between two runs of the program.
fn sum<'a>(parts: impl IntoIterator<Item = &'a str>) -> u64 {
    let mut sum = 0xcbf2_9ce4_8422_2325_u64;
    for part in parts {
        for b in part.bytes().chain([0]) {
            sum = (sum ^ u64::from(b)).wrapping_mul(0x100_0000_01b3);
        }
    }
    sum
}
fn named(sum: u64) -> String {
    format!("{sum:016x}")
}
/// A short name for a longer text, in the same way.
pub fn hash(parts: &[&str]) -> String {
    named(sum(parts.iter().copied()))
}
/// The same for a text whose spaces and line breaks do not matter.
pub fn same(text: &str) -> String {
    named(same_sum(text))
}
pub fn same_sum(text: &str) -> u64 {
    sum(text.split_whitespace())
}
/// The day of a time, where the user is.
pub fn day(at: i64) -> String {
    let day = chrono::DateTime::from_timestamp_millis(at).unwrap_or_default();
    day.with_timezone(&chrono::Local).format("%Y-%m-%d").to_string()
}
/// The words of a Markdown text in one line, without its signs.
pub fn words(markdown: &str) -> String {
    static LINK: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"!?\[([^\]]*)\]\([^)]*\)").unwrap());
    static NOTE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\[\[([^\]\n]+)\]\]").unwrap());
    static LEAD: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+|\|)+").unwrap());
    let mut out = String::new();
    for line in markdown.lines() {
        let line = line.trim();
        if line.starts_with("```") || line.starts_with("~~~") || line.starts_with("<!--") {
            continue;
        }
        if !line.is_empty() && line.bytes().all(|b| matches!(b, b'-' | b'=' | b'|' | b':' | b' ')) {
            continue;
        }
        // Most lines have none of these signs, and to look for one is much faster.
        let is_led = |b: &u8| matches!(b, b'#' | b'>' | b'-' | b'*' | b'+' | b'|' | b'0'..=b'9');
        let mut line = Cow::from(line);
        if line.as_bytes().first().is_some_and(is_led) {
            line = LEAD.replace(&line, "").into_owned().into();
        }
        if line.contains('[') {
            let text = LINK.replace_all(&line, "$1");
            line =
                NOTE.replace_all(&text, |c: &regex::Captures| title_of(&c[1])).into_owned().into();
        }
        if line.contains(['*', '_', '`']) {
            line = line.replace("**", "").replace("__", "").replace('`', "").into();
        }
        for word in line.split_whitespace() {
            if !out.is_empty() {
                out.push(' ');
            }
            out.push_str(word);
        }
    }
    out
}
/// A text cut to a length at the end of a word.
pub fn cut(text: &str, most: usize) -> String {
    if text.chars().count() <= most {
        return text.to_owned();
    }
    let head: String = text.chars().take(most - 1).collect();
    let end = match head.rfind(' ') {
        Some(at) if head[..at].chars().count() > most / 2 => at,
        _ => head.len(),
    };
    head[..end].trim_end_matches([' ', ',', ';', ':', '-', '–', '—', '.']).to_owned() + "…"
}
/// The heading that a text starts with, and what is below it.
pub fn headed(markdown: &str) -> Option<(String, &str)> {
    let text = markdown.trim_start();
    let line = text.lines().next()?;
    let head = line.trim_start_matches('#');
    let own = (1..=6).contains(&(line.len() - head.len())) && head.starts_with([' ', '\t']);
    let head = own.then(|| words(line)).filter(|head| !head.is_empty())?;
    Some((head, text[line.len()..].trim_start()))
}
/// A text without the heading that is its title already.
pub fn below<'a>(markdown: &'a str, title: &str) -> &'a str {
    let title = words(title);
    let title = title.trim_end_matches('…');
    match headed(markdown) {
        Some((head, rest))
            if !title.is_empty() && head.starts_with(title) && !words(rest).is_empty() =>
        {
            rest
        }
        _ => markdown,
    }
}
/// The heading or the first sentence, which can stand for the whole text.
pub fn lead(markdown: &str, most: usize) -> String {
    if let Some((head, _)) = headed(markdown) {
        return cut(&head, most);
    }
    static ITEM: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\s*(?:[-*+]|\d+[.)])\s").unwrap());
    let first = markdown.trim().split("\n\n").find(|p| !words(p).is_empty()).unwrap_or_default();
    // The first entry of a list ends where the next one begins.
    let list = ITEM.is_match(first);
    let more = first.lines().skip(1).take_while(|l| !list || !ITEM.is_match(l));
    let text = words(&first.lines().take(1).chain(more).collect::<Vec<_>>().join("\n"));
    let mut end = text.len();
    for (i, c) in text.char_indices() {
        // "No. 5" does not end after two letters.
        if !matches!(c, '.' | '!' | '?' | '。') || (c == '.' && i < 12) {
            continue;
        }
        // A full stop inside a name or a number is not the end.
        let next = text[i + c.len_utf8()..].chars().next();
        if next.is_none_or(|n| n == ' ') {
            end = if c == '.' { i } else { i + c.len_utf8() };
            break;
        }
    }
    cut(&text[..end], most)
}
/// The name of a file as a title: `no-api-keys` is "No api keys".
pub fn title_of(name: &str) -> String {
    let words = name.trim().trim_end_matches(".md").replace(['-', '_'], " ");
    let mut all = words.chars();
    match all.next() {
        Some(first) => first.to_uppercase().chain(all).collect(),
        None => String::new(),
    }
}
/// A title as the name of a file: small letters, digits and hyphens.
pub fn slug(title: &str) -> String {
    let mut out = String::new();
    for c in plain(title).chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    // A name that is cut ends with a whole word.
    if out.len() > 56 {
        out.truncate(56);
        if let Some(at) = out.rfind('-').filter(|at| *at > 20) {
            out.truncate(at);
        }
    }
    let out = out.trim_matches('-');
    if out.is_empty() {
        "note".to_owned()
    } else {
        out.to_owned()
    }
}
/// Whether two names are the same file or folder on this system.
pub fn alike(a: &str, b: &str) -> bool {
    if cfg!(windows) {
        a.eq_ignore_ascii_case(b)
    } else {
        a == b
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn markdown_becomes_plain_words() {
        let text = "# Costs\n\n- **Never** use `npm`, see [the page](https://x.y) and [[no-api-keys]].\n```\ncode\n```\n| a | b |\n|---|---|";
        assert_eq!(words(text), "Costs Never use npm, see the page and No api keys. code a | b |");
    }
    #[test]
    fn a_text_gets_a_title_and_a_name() {
        assert_eq!(lead("Always use pnpm. Never npm.", 80), "Always use pnpm");
        assert_eq!(lead("Node 22.23 is needed here", 80), "Node 22.23 is needed here");
        assert_eq!(lead("**Do it?** Yes", 80), "Do it?");
        assert_eq!(lead("No. 5 is alive and well.", 80), "No. 5 is alive and well");
        assert_eq!(lead("## `Style`\nNo exclamation marks.", 80), "Style");
        assert_eq!(lead("#1 is the best", 80), "#1 is the best");
        assert_eq!(lead("- Checks\n  twice\n- Sleeps at night", 80), "Checks twice");
        assert_eq!(lead("They like:\n- tea\n- rain", 80), "They like: tea rain");
        assert_eq!(cut("one two three four", 12), "one two…");
        assert_eq!(slug("Luôn trả lời bằng tiếng Việt!"), "luon-tra-loi-bang-tieng-viet");
        assert_eq!(slug("日本"), "note");
        assert!(slug(&"word ".repeat(40)).len() <= 56);
        assert_eq!(title_of("no-api-keys.md"), "No api keys");
    }
    #[test]
    fn a_heading_that_is_the_title_is_not_said_twice() {
        assert_eq!(below("# Style\n\nNo dots.", "Style"), "No dots.");
        assert_eq!(below("# A long **style** guide\nNo dots.", "A long style…"), "No dots.");
        assert_eq!(below("# Style\n\nNo dots.", "Dots"), "# Style\n\nNo dots.");
        assert_eq!(below("# Style\n", "Style"), "# Style\n", "there is nothing else to show");
        assert_eq!(below("Style is all", "Style"), "Style is all");
    }
}
