//! The memory that all clients of a project share, for a session and for a terminal. A session
//! reads the answers, so they are plain text in English.
use super::{options::usage, Desk};
use crate::{
    clients::{own, profile::Known},
    fault,
    fault::Res,
    service::joined,
    types::Client,
};
use fledgent_js as js;
use serde::Deserialize;
use serde_json::{json, Value};

const USAGE: &str = "memory [NAME] | memory find WORDS | memory add KIND \"TITLE\" \"TEXT\" | memory change NAME \"TEXT\" | memory remove NAME";
const KINDS: [&str; 4] = ["user", "feedback", "project", "reference"];
/// So many are shown for some words. More of them would need better words.
const HITS: usize = 12;

#[derive(Deserialize)]
struct Note {
    id: String,
    seen: String,
    name: String,
    title: String,
    kind: String,
    text: String,
    day: String,
    by: Option<Client>,
    session: Option<String>,
    links: Vec<String>,
    back: Vec<String>,
    hidden: bool,
}
fn asked(d: &Desk, op: &str, more: Value) -> Res<Value> {
    d.app.memory.question(&d.app, joined(json!({ "op": op, "place": d.a.id }), more))
}
fn note(d: &Desk, name: &str) -> Res<Note> {
    Ok(serde_json::from_value(asked(d, "note", json!({ "name": name }))?)?)
}
fn listed(known: &Known, none: &str) -> String {
    let mut lines = known.lines.clone();
    if lines.is_empty() {
        lines.push(none.to_owned());
    }
    if known.more > 0 {
        lines.push(format!("And {} more. Use other words to find them.", known.more));
    }
    lines.join("\n")
}
fn shown(n: &Note) -> String {
    let who = n.by.map_or("the user", Client::name);
    let session = n.session.as_ref().map(|s| format!(" in session {s}")).unwrap_or_default();
    let mut lines = vec![
        format!("# {}", n.title),
        format!("{} · {} · {} · by {who}{session}", n.name, n.kind, n.day),
    ];
    if !n.links.is_empty() {
        lines.push(format!("Leads to: {}", n.links.join(", ")));
    }
    if !n.back.is_empty() {
        lines.push(format!("Named in: {}", n.back.join(", ")));
    }
    if n.hidden {
        lines.push("A password or key in it is not shown.".into());
    }
    lines.extend([String::new(), n.text.clone()]);
    lines.join("\n")
}
/// `words` are what follows `memory`. `session` is the client that asks, or nobody but the user.
pub fn memory(d: &Desk, words: &[String], session: Option<Client>) -> Res<String> {
    if !d.a.shares_memory() {
        return Err(fault!("memoryNotShared"));
    }
    let words: Vec<&str> = words.iter().map(String::as_str).collect();
    // The client says which session this is, as far as it tells its programs.
    let world = &d.app.world;
    let talk = session.and_then(|c| world.var(own(c).session_name()?));
    let save = |more: Value| {
        let q = json!({
            "op": "save", "place": d.a.id, "clients": Client::ALL, "by": session, "session": talk
        });
        d.app.memory.make(&d.app, joined(q, more))
    };
    let told = |text: &[&str]| Some(text.join(" ")).filter(|t| !js::trim(t).is_empty());
    match &words[..] {
        [] => {
            let all = asked(d, "known", json!({ "room": 1_000_000 }))?;
            Ok(listed(&serde_json::from_value(all)?, "There are no notes yet."))
        }
        ["find", text @ ..] => {
            let text = told(text).ok_or_else(|| usage(USAGE))?;
            let found = asked(d, "search", json!({ "text": text, "count": HITS }))?;
            Ok(listed(&serde_json::from_value(found)?, "No note has all of these words."))
        }
        ["add", kind, title, text @ ..] if KINDS.contains(kind) => {
            let text = told(text).ok_or_else(|| usage(USAGE))?;
            let done = save(json!({ "kind": kind, "title": title, "text": text }))?;
            let made = note(d, &done.id.unwrap_or_default())?;
            Ok(format!(
                "Saved as {}. Every client of this project knows it from now on.",
                made.name
            ))
        }
        ["change", name, text @ ..] => {
            let text = told(text).ok_or_else(|| usage(USAGE))?;
            let old = note(d, name)?;
            // The session has not seen that part, so it would get lost.
            if old.hidden {
                return Err(fault!("memoryHidden"));
            }
            save(json!({
                "id": old.id, "seen": old.seen, "kind": old.kind, "title": old.title, "text": text
            }))?;
            Ok(format!("Changed {}. The earlier version is kept for 30 days.", old.name))
        }
        ["remove", name] => {
            let old = note(d, name)?;
            let q = json!({ "op": "remove", "id": old.id, "seen": old.seen });
            d.app.memory.make(&d.app, q)?;
            Ok(format!("Removed {}. The user can restore it for 30 days.", old.name))
        }
        ["add" | "change" | "remove", ..] => Err(usage(USAGE)),
        [name] => Ok(shown(&note(d, name)?)),
        _ => Err(usage(USAGE)),
    }
}
