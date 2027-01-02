//! What happens when somebody has decided about a text that both have changed.
use crate::{
    form::{about, onto, prose, rules, skill, styled, Kind},
    join::{shown, Clash},
    project::Why,
};
use serde_json::{Map, Value};
use std::ops::Range;

/// Where theirs and ours stand one after the other, as `join` has left them.
fn place(text: &str, clash: &Clash) -> Option<Range<usize>> {
    let whole = |at: &Range<usize>| {
        (at.start == 0 || text[..at.start].ends_with('\n'))
            && (at.end == text.len() || text[at.end..].starts_with('\n'))
    };
    let after = |start: usize| {
        let end = start + clash.theirs.len();
        // What both have added in the same way is there once.
        if clash.theirs.contains(&clash.ours) {
            return Some(start..end);
        }
        let rest = &text[end..];
        let gap = rest.len() - rest.trim_start_matches('\n').len();
        rest[gap..].starts_with(&clash.ours).then(|| start..end + gap + clash.ours.len())
    };
    let starts = text.match_indices(clash.theirs.as_str()).map(|(at, _)| at);
    starts.filter_map(after).find(whole)
}
/// A value in `project.json` by the name that `join` gave it, such as `icon color`. The entries of a
/// list have the value of their first field as a name.
fn find<'a>(value: &'a mut Value, part: &str, list: &str) -> Option<&'a mut Value> {
    if part.is_empty() {
        return Some(value);
    }
    let rest = |name: &str| {
        let rest = part.strip_prefix(name)?;
        rest.is_empty().then_some("").or_else(|| rest.strip_prefix(' '))
    };
    match value {
        Value::Object(fields) => {
            let (key, rest) = fields.keys().find_map(|key| Some((key.clone(), rest(key)?)))?;
            find(fields.get_mut(&key)?, rest, &key)
        }
        Value::Array(entries) => {
            let field = about::tells_apart(list);
            let name = |entry: &Value| field.map_or(entry, |field| &entry[field]).to_string();
            let (at, rest) = entries
                .iter()
                .enumerate()
                .find_map(|(at, entry)| Some((at, rest(&name(entry))?)))?;
            find(&mut entries[at], rest, "")
        }
        _ => None,
    }
}
impl Clash {
    /// Whether the file still has what the question is about. Somebody can have answered it there.
    pub fn is_open(&self, path: &str, text: &str) -> bool {
        let text = prose::lines(text);
        let open = || -> Option<bool> {
            Some(match (Kind::of(path)?, &*self.part) {
                (Kind::Rules, _) => {
                    let all = rules::read(&text);
                    all.contains(&self.ours) && all.contains(&self.theirs)
                }
                (Kind::Prose, _) => place(&text, self).is_some(),
                (Kind::Skill, "text") => {
                    place(&skill::read(path, &text).ok()?.body, self).is_some()
                }
                (Kind::Skill, "description") => {
                    skill::read(path, &text).ok()?.description == self.theirs
                }
                (Kind::Skill, _) => skill::rest(&text)? == self.theirs,
                (Kind::About, part) => {
                    let mut all = about::read(&text).ok()?;
                    find(&mut all, part, "").is_some_and(|own| shown(own) == self.theirs)
                }
            })
        };
        // A broken file can still have it.
        open().unwrap_or(true)
    }
    /// The file with one of the two texts: that of the app, or the one that was in the file.
    pub fn settle(&self, path: &str, text: &str, ours: bool) -> Result<String, Why> {
        let code = |(why, _): (Why, usize)| why;
        let now = prose::lines(text);
        let (wins, loses) =
            if ours { (&self.ours, &self.theirs) } else { (&self.theirs, &self.ours) };
        let one = |text: &str| match place(text, self) {
            Some(at) => format!("{}{wins}{}", &text[..at.start], &text[at.end..]),
            None => text.to_owned(),
        };
        let next = match (Kind::of(path).ok_or(Why::Name)?, &*self.part) {
            (Kind::Prose, _) => one(&now),
            (Kind::Rules, _) => {
                let all = rules::read(&now);
                let kept: Vec<String> = match all.contains(wins) {
                    true => all.into_iter().filter(|rule| rule != loses).collect(),
                    false => all,
                };
                rules::onto(&now, &kept)
            }
            (Kind::Skill, part) => {
                let mut own = skill::read(path, &now).map_err(code)?;
                match part {
                    "text" => own.body = one(&own.body),
                    "description" => own.description.clone_from(wins),
                    _ => return Ok(styled(text, skill::with_rest(path, &now, wins)?)),
                }
                onto(path, &now, &skill::fresh(&own))?
            }
            (Kind::About, part) => {
                let mut all = about::read(&now).map_err(code)?;
                let wins = serde_json::from_str(wins).map_err(|_| Why::Json)?;
                match find(&mut all, part, "") {
                    Some(own) if *own != wins => *own = wins,
                    _ => return Ok(text.to_owned()),
                }
                let all = all.as_object().cloned().unwrap_or_else(Map::new);
                format!("{:#}\n", Value::Object(all))
            }
        };
        Ok(if next == now { text.to_owned() } else { styled(text, next) })
    }
}
