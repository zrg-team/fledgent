//! `project.json`: the name of the project, and lists that are no text.
use super::prose;
use crate::project::{Why, FORMAT};
use serde_json::{Map, Value};

pub const PATH: &str = "project.json";
const NUMBER: &str = "format";
/// What this version knows. Everything else in the file stays there, and nobody is told.
const KNOWN: [&str; 7] = ["name", "mode", "icon", "checks", "apps", "documents", "approved"];
/// The fields of an icon, as in `packages/contracts`.
pub const ICON: [&str; 16] = [
    "shape",
    "color",
    "motion",
    "speed",
    "accent",
    "eyes",
    "face",
    "hat",
    "effect",
    "hover",
    "working",
    "waiting",
    "intensity",
    "blink",
    "adaptive",
    "pixels",
];
/// The fields of an entry in a list. The first one tells two apart.
const APP: [&str; 4] = ["id", "brief", "skills", "tools"];
const DOCUMENT: [&str; 2] = ["path", "folder"];
const APPROVED: [&str; 2] = ["file", "sha256"];

/// The known fields of a list, the first of which tells two entries apart.
fn entries(key: &str) -> Option<&'static [&'static str]> {
    Some(match key {
        "apps" => &APP,
        "documents" => &DOCUMENT,
        "approved" => &APPROVED,
        _ => return None,
    })
}
/// The field that tells two entries of a list apart.
pub fn tells_apart(key: &str) -> Option<&'static str> {
    entries(key).map(|fields| fields[0])
}
/// The line of a place in a text.
fn line_of(text: &str, part: &str) -> usize {
    text.find(part).map_or(1, |at| text[..at].matches('\n').count() + 1)
}
pub fn read(text: &str) -> Result<Value, (Why, usize)> {
    let text = prose::lines(text);
    if text.trim().is_empty() {
        return Ok(Value::Object(Map::new()));
    }
    let all: Value = serde_json::from_str(&text).map_err(|e| (Why::Json, e.line().max(1)))?;
    let fields = all.as_object().ok_or((Why::Json, 1))?;
    let at = || line_of(&text, "\"format\"");
    match fields.get(NUMBER).map(Value::as_u64) {
        None => {}
        Some(None) => return Err((Why::Json, at())),
        Some(Some(n)) if n > FORMAT => return Err((Why::Newer, at())),
        Some(Some(_)) => {}
    }
    Ok(all)
}
fn only(value: &Value, known: &[&str]) -> Value {
    let Some(fields) = value.as_object() else { return value.clone() };
    let own = known.iter().filter_map(|key| Some(((*key).to_owned(), fields.get(*key)?.clone())));
    Value::Object(own.collect())
}
/// Without the format number and without what this version does not know.
pub fn known(all: &Value) -> Map<String, Value> {
    let own = |key: &&str| {
        let value = all.get(*key)?;
        let value = match (*key, entries(key), value) {
            ("icon", ..) => only(value, &ICON),
            (_, Some(fields), Value::Array(list)) => {
                list.iter().map(|entry| only(entry, fields)).collect()
            }
            _ => value.clone(),
        };
        let empty = value.as_array().is_some_and(Vec::is_empty) || value.is_null();
        (!empty).then(|| ((*key).to_owned(), value))
    };
    KNOWN.iter().filter_map(own).collect()
}
fn text(all: Map<String, Value>) -> String {
    format!("{:#}\n", Value::Object(all))
}
pub fn fresh(about: &Map<String, Value>) -> String {
    let own = known(&Value::Object(about.clone()));
    text([(NUMBER.to_owned(), FORMAT.into())].into_iter().chain(own).collect())
}
/// The known fields of `new` in the place of those of `old`, and the others as they were.
fn over(old: &Value, new: &Value, known: &[&str]) -> Value {
    let (Some(was), Some(next)) = (old.as_object(), new.as_object()) else { return new.clone() };
    let stays = |key: &str| !known.contains(&key) || next.contains_key(key);
    let mut all: Map<String, Value> =
        was.iter().filter(|(k, _)| stays(k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    for (key, value) in next {
        all.insert(key.clone(), value.clone());
    }
    Value::Object(all)
}
/// What only the old file knows about the icon and the entries of the lists.
fn merged(key: &str, old: Option<&Value>, new: &Value) -> Value {
    match (key, entries(key), old, new) {
        ("icon", _, Some(old), _) => over(old, new, &ICON),
        (_, Some(fields), Some(Value::Array(was)), Value::Array(list)) => {
            let old = |entry: &Value| was.iter().find(|own| own[fields[0]] == entry[fields[0]]);
            let own = |entry: &Value| old(entry).map_or(entry.clone(), |o| over(o, entry, fields));
            list.iter().map(own).collect()
        }
        _ => new.clone(),
    }
}
pub fn onto(old: &str, new: &str) -> Result<String, Why> {
    let code = |(why, _)| why;
    let (was, next) = (read(old).map_err(code)?, known(&read(new).map_err(code)?));
    if known(&was) == next && !old.trim().is_empty() {
        return Ok(old.to_owned());
    }
    let mut own = Map::from_iter([(NUMBER.to_owned(), Value::from(FORMAT))]);
    for (key, value) in &next {
        own.insert(key.clone(), merged(key, was.get(key), value));
    }
    let all = over(&was, &Value::Object(own), &KNOWN);
    Ok(text(all.as_object().cloned().unwrap_or_default()))
}
