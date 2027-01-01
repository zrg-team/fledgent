//! `rules.md`: one rule in each item of a list. Everything else in it is for people.
use super::prose;
use std::collections::HashSet;

pub const PATH: &str = "rules.md";

/// Some lines of the file that belong together.
struct Part {
    /// None when it is no rule.
    rule: Option<String>,
    raw: String,
}
/// A rule in one line, as the file has it.
pub fn line(rule: &str) -> String {
    let text = prose::lines(rule);
    let parts: Vec<&str> = text.lines().map(str::trim).filter(|line| !line.is_empty()).collect();
    parts.join(" ")
}
/// Each rule once. Small and capital letters make no difference, as in the app.
pub fn distinct(rules: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut seen = HashSet::new();
    let new = |rule: &String| !rule.is_empty() && seen.insert(rule.to_lowercase());
    rules.into_iter().filter(new).collect()
}
/// What comes after the sign of a list item: `-`, `*`, `+`, `1.` or `1)`.
fn item(line: &str) -> Option<&str> {
    let text = line.trim_start();
    let digits = text.bytes().take_while(u8::is_ascii_digit).count();
    let sign = match digits {
        0 => text.starts_with(['-', '*', '+']),
        1..=9 => text[digits..].starts_with(['.', ')']),
        _ => false,
    };
    let rest = text.get(digits + 1..).filter(|_| sign)?;
    (rest.is_empty() || rest.starts_with([' ', '\t'])).then(|| rest.trim())
}
/// A line across the page, such as `- - -`.
fn is_break(line: &str) -> bool {
    let signs: Vec<char> = line.chars().filter(|c| !c.is_whitespace()).collect();
    signs.len() > 2 && matches!(signs[0], '-' | '*' | '_') && signs.iter().all(|c| *c == signs[0])
}
fn parts(text: &str) -> Vec<Part> {
    let mut all: Vec<Part> = vec![];
    // What ends the example or the comment that the line is in, and whether an item goes on.
    let (mut until, mut open) = (None::<&str>, false);
    for raw in text.split_inclusive('\n') {
        let text = raw.trim();
        let other = Part { rule: None, raw: raw.to_owned() };
        if let Some(end) = until {
            if text.contains(end) {
                until = None;
            }
            all.push(other);
            continue;
        }
        if let (Some(rule), false) = (item(raw), is_break(raw)) {
            open = !rule.is_empty();
            all.push(Part { rule: open.then(|| rule.to_owned()), raw: raw.to_owned() });
            continue;
        }
        let fence = ["```", "~~~"].into_iter().find(|sign| text.starts_with(sign));
        let comment = text.starts_with("<!--");
        if fence.is_some() || comment {
            until = if comment { Some("-->").filter(|end| !text.contains(end)) } else { fence };
            open = false;
            all.push(other);
            continue;
        }
        // An item goes on in the next line, until an empty one or a title.
        if open && !text.is_empty() && !text.starts_with('#') && !is_break(raw) {
            if let Some(Part { rule: Some(rule), raw: own }) = all.last_mut() {
                *rule = format!("{rule} {text}");
                own.push_str(raw);
                continue;
            }
        }
        open = false;
        all.push(other);
    }
    all
}
pub fn read(text: &str) -> Vec<String> {
    distinct(parts(&prose::lines(text)).into_iter().filter_map(|part| part.rule))
}
pub fn fresh(rules: &[String]) -> String {
    rules.iter().map(|rule| format!("- {}\n", line(rule))).collect()
}
/// The rules that are in both lists in the same order, by their places in `one`, and as many as
/// possible.
pub fn common(one: &[String], other: &[String]) -> HashSet<usize> {
    let wide = other.len() + 1;
    let mut best = vec![0u32; (one.len() + 1) * wide];
    for i in (0..one.len()).rev() {
        for j in (0..other.len()).rev() {
            best[i * wide + j] = if one[i] == other[j] {
                best[(i + 1) * wide + j + 1] + 1
            } else {
                best[(i + 1) * wide + j].max(best[i * wide + j + 1])
            };
        }
    }
    let (mut i, mut j, mut found) = (0, 0, HashSet::new());
    while i < one.len() && j < other.len() {
        if one[i] == other[j] {
            found.insert(i);
            (i, j) = (i + 1, j + 1);
        } else if best[(i + 1) * wide + j] >= best[i * wide + j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    found
}
/// The old text with these rules. Each new one comes after the one before it.
pub fn onto(old: &str, wanted: &[String]) -> String {
    if read(old) == wanted {
        return old.to_owned();
    }
    let parts = parts(old);
    let have: Vec<String> = parts.iter().filter_map(|part| part.rule.clone()).collect();
    let stays = common(&have, wanted);
    let (mut text, mut next, mut at) = (String::new(), wanted.iter().peekable(), 0);
    let put = |text: &mut String, raw: &str| {
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        text.push_str(raw);
    };
    // New rules go before the next one that stays, but not below the title that comes before it.
    let mut kept: Vec<(bool, String)> = vec![];
    for part in &parts {
        let Some(rule) = &part.rule else {
            kept.push((false, part.raw.clone()));
            continue;
        };
        at += 1;
        if stays.contains(&(at - 1)) {
            let mut new = String::new();
            while let Some(own) = next.next_if(|own| *own != rule) {
                put(&mut new, &format!("- {own}\n"));
            }
            next.next();
            if !new.is_empty() {
                let after = kept.iter().rposition(|(is_rule, _)| *is_rule).map(|at| at + 1);
                let after = after.unwrap_or(kept.len());
                kept.insert(after, (true, new));
            }
            kept.push((true, part.raw.clone()));
        }
    }
    let new: String = next.map(|own| format!("- {own}\n")).collect();
    if !new.is_empty() {
        let after = kept.iter().rposition(|(is_rule, _)| *is_rule).map(|at| at + 1);
        kept.insert(after.unwrap_or(kept.len()), (true, new));
    }
    for (_, raw) in &kept {
        put(&mut text, raw);
    }
    text
}
