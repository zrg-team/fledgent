//! `skills/<name>/SKILL.md`: a head with the name and what the skill is for, and its steps.
use super::prose;
use crate::project::{folder_of, is_name, Skill, Why};
use std::ops::Range;
use yaml_rust2::parser::{Event, Parser};

/// A broken file, and the line where that shows.
type Wrong = (Why, usize);

/// A text of the head, and the lines that it takes there.
struct Field {
    /// None when it is a list or has fields of its own.
    text: Option<String>,
    lines: Range<usize>,
}
/// A file in its parts.
struct Parts<'a> {
    /// The lines between the two `---`, with their ends. None when the file has no head.
    head: Option<Vec<&'a str>>,
    body: &'a str,
}
fn split(text: &str) -> Result<Parts<'_>, Wrong> {
    let mut lines = text.split_inclusive('\n');
    let first = lines.next().unwrap_or_default();
    if first.trim_end() != "---" {
        return Ok(Parts { head: None, body: text });
    }
    let (mut head, mut at) = (vec![], first.len());
    for line in lines {
        at += line.len();
        if line.trim_end() == "---" {
            return Ok(Parts { head: Some(head), body: &text[at..] });
        }
        head.push(line);
    }
    Err((Why::Head, 1))
}
/// Some fields of the head. The events of the parser are taken one by one: nothing is built from
/// them, so neither a name that leads to another one nor a deep value can use up the memory.
fn fields<const N: usize>(head: &[&str], names: [&str; N]) -> Result<[Option<Field>; N], Wrong> {
    let text = head.concat();
    let mut found = [const { None }; N];
    let mut parser = Parser::new_from_str(&text);
    // The line of the head comes after the first `---`.
    let (mut depth, mut key) = (0, None::<(String, usize)>);
    let mut starts = vec![];
    let mut all: Vec<(String, usize, Option<String>)> = vec![];
    loop {
        let (event, mark) = parser.next_token().map_err(|e| (Why::Head, e.marker().line() + 1))?;
        // A value of more than one line is only known at its end.
        let text = match &event {
            Event::Scalar(text, ..) => Some(text.clone()),
            _ => None,
        };
        let ends = matches!(event, Event::SequenceEnd | Event::MappingEnd);
        match event {
            Event::StreamEnd => break,
            Event::MappingStart(..)
            | Event::SequenceStart(..)
            | Event::Scalar(..)
            | Event::Alias(..)
                if depth == 1 =>
            {
                match key.take() {
                    None => {
                        let Some(text) = text else { return Err((Why::Head, mark.line() + 1)) };
                        starts.push(mark.line());
                        key = Some((text, mark.line()));
                    }
                    Some((name, line)) => all.push((name, line, text)),
                }
            }
            Event::SequenceStart(..) | Event::Scalar(..) | Event::Alias(..) if depth == 0 => {
                return Err((Why::Head, mark.line() + 1));
            }
            _ => {}
        }
        match event {
            Event::MappingStart(..) | Event::SequenceStart(..) => depth += 1,
            _ if ends => depth -= 1,
            _ => {}
        }
    }
    for (name, line, text) in all {
        let Some(i) = names.iter().position(|own| *own == name) else { continue };
        if found[i].is_some() {
            return Err((Why::Head, line + 1));
        }
        // It goes until the next field, without the notes and empty lines before that one.
        let next = starts.iter().copied().find(|start| *start > line).unwrap_or(head.len() + 1);
        let own = |line: &usize| {
            let text = head[line - 1];
            !text.trim().is_empty() && !text.starts_with('#')
        };
        let end = (line..next).rev().find(own).unwrap_or(line) + 1;
        found[i] = Some(Field { text, lines: line - 1..end - 1 });
    }
    Ok(found)
}
/// The value of a field in its shortest form that every reader takes for the same text.
fn value(text: &str) -> String {
    let words = ["null", "true", "false", "yes", "no", "on", "off", "y", "n"];
    let simple = text.starts_with(char::is_alphabetic)
        && !text.contains(": ")
        && !text.contains(" #")
        && !text.ends_with([':', ' '])
        && !text
            .chars()
            .any(|c| c.is_control() || matches!(c, '\u{2028}' | '\u{2029}' | '\u{feff}'))
        && !words.contains(&text.to_lowercase().as_str());
    if simple {
        return text.to_owned();
    }
    // A text in JSON is one in YAML too, apart from a few signs that YAML takes for a new line.
    let text = serde_json::Value::from(text).to_string();
    let odd = |c: char| matches!(c, '\u{7f}'..='\u{9f}' | '\u{2028}' | '\u{2029}' | '\u{feff}');
    text.chars().map(|c| if odd(c) { format!("\\u{:04x}", c as u32) } else { c.into() }).collect()
}
fn body(text: &str) -> String {
    let own = prose::bare(text);
    if own.is_empty() {
        own
    } else {
        format!("\n{own}\n")
    }
}
pub fn fresh(s: &Skill) -> String {
    let (name, about) = (value(&s.name), value(&s.description));
    format!("---\nname: {name}\ndescription: {about}\n---\n{}", body(&s.body))
}
pub fn read(path: &str, text: &str) -> Result<Skill, Wrong> {
    let text = prose::lines(text);
    let parts = split(&text)?;
    let folder = folder_of(path).unwrap_or_default();
    let (mut name, mut line) = (folder.strip_suffix('_').unwrap_or(folder).to_owned(), 1);
    let mut description = String::new();
    let after = parts.head.as_ref().map_or(1, |head| head.len() + 2);
    if let Some(head) = &parts.head {
        let [own, about] = fields(head, ["name", "description"])?;
        let text = |field: Field| {
            let at = field.lines.start + 2;
            field.text.map(|text| (text, at)).ok_or((Why::Head, at))
        };
        if let Some((text, at)) = own.map(text).transpose()? {
            (name, line) = (text, at);
        }
        if let Some((text, _)) = about.map(text).transpose()? {
            // A text of more than one line ends with a line end in YAML.
            description = text.trim_end_matches('\n').to_owned();
        }
    }
    if !is_name(&name) {
        return Err((Why::Name, line));
    }
    let body = prose::bare(parts.body);
    if body.is_empty() {
        return Err((Why::Empty, after));
    }
    Ok(Skill { name, description, body })
}
/// The head without the fields that the app knows.
pub fn rest(text: &str) -> Option<String> {
    let text = prose::lines(text);
    let mut head: Vec<String> = split(&text).ok()?.head?.into_iter().map(str::to_owned).collect();
    for key in ["name", "description"] {
        let lines: Vec<&str> = head.iter().map(String::as_str).collect();
        let [field] = fields(&lines, [key]).ok()?;
        if let Some(field) = field {
            head.drain(field.lines);
        }
    }
    Some(head.concat())
}
/// The old file with another text for some of its parts.
pub fn onto(path: &str, old: &str, new: &str) -> Result<String, Why> {
    let code = |(why, _): Wrong| why;
    let next = read(path, new).map_err(code)?;
    // An old file without steps is a start that somebody has made. What it has can stay.
    let was = match read(path, old) {
        Err((Why::Empty, _)) => None,
        was => Some(was.map_err(code)?),
    };
    if was.as_ref() == Some(&next) {
        return Ok(old.to_owned());
    }
    let parts = split(old).map_err(code)?;
    let Some(head) = parts.head else { return Ok(fresh(&next)) };
    let mut head: Vec<String> = head.into_iter().map(str::to_owned).collect();
    for (key, text) in [("description", &next.description), ("name", &next.name)] {
        let lines: Vec<&str> = head.iter().map(String::as_str).collect();
        let [field] = fields(&lines, [key]).map_err(code)?;
        let own = format!("{key}: {}\n", value(text));
        match field {
            Some(field) if field.text.as_ref() == Some(text) => {}
            Some(field) => drop(head.splice(field.lines, [own])),
            None => head.insert(0, own),
        }
    }
    let same = was.is_some_and(|was| was.body == next.body);
    let body = if same { parts.body.to_owned() } else { body(&next.body) };
    Ok(format!("---\n{}---\n{body}", head.concat()))
}
/// The file with other fields in its head than those that the app knows.
pub fn with_rest(path: &str, text: &str, rest: &str) -> Result<String, Why> {
    let code = |(why, _): Wrong| why;
    let own = read(path, text).map_err(code)?;
    let body = split(text).map_err(code)?.body;
    let (name, about) = (value(&own.name), value(&own.description));
    let end = if rest.is_empty() || rest.ends_with('\n') { "" } else { "\n" };
    Ok(format!("---\nname: {name}\ndescription: {about}\n{rest}{end}---\n{body}"))
}
