//! A note as a model sees it, and the note with the changes that a model wants.
use super::New;
use crate::model::Head;
use regex::Regex;
use serde::Deserialize;

/// What the question calls the lines that a session sees before it opens a note.
const LABELS: [&str; 3] = ["Title", "In the list", "About"];

/// What a session sees first, and then the text.
pub fn whole(head: &Head, text: &str) -> String {
    let own = LABELS.iter().zip(head.parts());
    let mut out: String =
        own.filter_map(|(label, part)| Some(format!("{label}: {}\n", part?))).collect();
    if !out.is_empty() {
        out.push('\n');
    }
    out + text
}
/// The parts of a changed note. It cannot get one that it did not have.
pub fn apart(text: &str, old: &Head) -> New {
    let mut rest = text;
    let [title, line, about] = [0, 1, 2].map(|i| {
        let own = old.parts()[i]?;
        let (first, below) = rest.split_once('\n').unwrap_or((rest, ""));
        let said = first.split_once(':').filter(|(label, _)| label.eq_ignore_ascii_case(LABELS[i]));
        let Some((_, said)) = said else { return Some(own.to_owned()) };
        rest = below;
        Some(if said.trim().is_empty() { own } else { said.trim() }.to_owned())
    });
    New { head: Head { title, line, about }, text: rest.trim().to_owned() }
}

/// A small change. Everything else in the note stays as it is.
#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct Edit {
    pub find: String,
    #[serde(default)]
    pub put: Option<String>,
}
/// The text with these changes. None when one of them does not fit.
pub fn edited(text: &str, edits: &[Edit]) -> Option<String> {
    let mut text = text.to_owned();
    for Edit { find, put } in edits {
        // The line breaks may be others. The words may not.
        let words: Vec<String> = find.split_whitespace().map(regex::escape).collect();
        let place = Regex::new(&words.join(r"\s+")).ok().filter(|_| !words.is_empty())?;
        let mut places = place.find_iter(&text);
        let at = places.next()?.range();
        if places.next().is_some() {
            return None;
        }
        let (before, after) = (&text[..at.start], &text[at.end..]);
        text = match put.as_deref().map(str::trim).filter(|p| !p.is_empty()) {
            Some(put) => format!("{before}{put}{after}"),
            None => without(before, after),
        };
    }
    Some(text)
}
/// What is left when something between these two goes.
fn without(before: &str, after: &str) -> String {
    let blank = [' ', '\t'];
    let from = before.rfind('\n').unwrap_or(0);
    let lead = before[from..].trim();
    let number = lead.strip_suffix(['.', ')']).unwrap_or_default();
    let bullet = matches!(lead, "" | "-" | "*" | "+")
        || !number.is_empty() && number.bytes().all(|b| b.is_ascii_digit());
    let rest = after.trim_start_matches(blank);
    if !bullet || !(rest.is_empty() || rest.starts_with('\n')) {
        let gap = !rest.is_empty() && !rest.starts_with('\n') && !before.trim().is_empty();
        return before.trim_end_matches(blank).to_owned() + if gap { " " } else { "" } + rest;
    }
    // A line that has nothing left goes, with the sign of its list.
    let before = &before[..from];
    if before.is_empty() {
        return rest.trim_start_matches('\n').to_owned();
    }
    if !rest.starts_with("\n\n") {
        return before.to_owned() + rest;
    }
    before.trim_end_matches('\n').to_owned() + "\n\n" + rest.trim_start_matches('\n')
}

#[cfg(test)]
mod tests {
    use super::*;
    fn head(title: &str, line: &str) -> Head {
        Head { title: Some(title.into()), line: Some(line.into()), about: None }
    }
    #[test]
    fn the_first_lines_are_what_a_session_sees_first() {
        let (old, text) = (head("Port", "5173"), "The port.\n\nTitle: no head");
        let all = whole(&old, text);
        assert_eq!(all, "Title: Port\nIn the list: 5173\n\nThe port.\n\nTitle: no head");
        assert_eq!(apart(&all, &old), New { head: old.clone(), text: text.into() });
        assert_eq!(
            apart("title: Ports\nIn the list:\nAbout: more\n\nNew", &old),
            New { head: head("Ports", "5173"), text: "About: more\n\nNew".into() }
        );
        let bare = Head::default();
        assert_eq!(whole(&bare, "Title: is a word"), "Title: is a word");
        assert_eq!(apart("Title: is a word", &bare).text, "Title: is a word");
    }
    #[test]
    fn a_change_leaves_the_rest_alone() {
        let edit = |find: &str, put: &str| Edit { find: find.into(), put: Some(put.into()) };
        let text = "Intro.\n\n- one\n- two  \n- three\n\n```\n\n\n-\n```\nLast one here.";
        assert_eq!(edited(text, &[]).unwrap(), text);
        for (find, put, old, new) in [
            ("two", "", "- two  \n", ""),
            ("Intro.", "", "Intro.\n\n", ""),
            ("Last one", "First", "Last one", "First"),
            ("- three\n\n```", "- 3\n\n```", "three", "3"),
        ] {
            assert_eq!(edited(text, &[edit(find, put)]).unwrap(), text.replace(old, new), "{find}");
        }
        for (text, find, left) in [
            ("A b. C d. E f.", "C  d.", "A b. E f."),
            ("A b. C d.\nE f.", "C d.", "A b.\nE f."),
            ("One.\n\nTwo.\n\nThree.", "Two.", "One.\n\nThree."),
            ("One.\n\nTwo.\nThree.", "Two.", "One.\n\nThree."),
            ("One.\n1. Two\n2. Three", "Two", "One.\n2. Three"),
            ("One.", "One.", ""),
        ] {
            assert_eq!(edited(text, &[edit(find, "")]).unwrap(), left, "{text}");
        }
        // It has to be clear what is meant.
        for bad in ["a", "c", " "] {
            assert_eq!(edited("a a b", &[edit(bad, "x")]), None, "{bad}");
        }
        assert_eq!(edited("a b", &[edit("a", "b"), edit("b", "c")]), None, "it is there twice now");
    }
}
