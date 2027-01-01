//! The memory that all clients of a project share, for a session and for a terminal. A session
//! gets the answers in English, and the user in their own language.
use super::{options::usage, Desk};
use crate::{
    clients::{members::SESSION_MEMBER, own, profile::Known},
    fault,
    fault::Res,
    say::Say,
    service::joined,
    types::Client,
};
use fledgent_js as js;
use serde::Deserialize;
use serde_json::{json, Value};

const USAGE: &str = r#"memory [own] [NAME] | memory [own] find WORDS | memory [own] add KIND "TITLE" "TEXT" [--search "WORDS"] | memory [own] change NAME ["TEXT"] [--search "WORDS"] | memory [own] remove NAME"#;
const KINDS: [&str; 4] = ["user", "feedback", "project", "reference"];
/// So many are shown for some words. More of them would need better words.
const HITS: usize = 12;

#[derive(Deserialize)]
struct Note {
    id: String,
    own: bool,
    seen: String,
    name: String,
    title: String,
    kind: String,
    text: String,
    /// What a search finds it by, beside its own words.
    search: Option<String>,
    day: String,
    by: Option<Client>,
    session: Option<String>,
    links: Vec<String>,
    back: Vec<String>,
    hidden: bool,
}
/// The text of a note, and what else it is found by. Any other word with two dashes is text.
fn body(args: &[&str]) -> Res<(Option<String>, Option<String>)> {
    let mut words = args.to_vec();
    let mut search = None;
    if let Some(at) = words.iter().position(|w| *w == "--search" || w.starts_with("--search=")) {
        let own = words.remove(at).split_once('=').map(|(_, words)| words);
        let next = || (at < words.len()).then(|| words.remove(at));
        search = Some(own.or_else(next).ok_or_else(|| usage(USAGE))?.to_owned());
    }
    let text = Some(words.join(" ")).filter(|text| !js::trim(text).is_empty());
    if text.is_none() && search.is_none() {
        return Err(usage(USAGE));
    }
    Ok((text, search))
}
fn listed(say: &Say, known: &Known, none: &str) -> String {
    let mut lines = known.lines.clone();
    if lines.is_empty() {
        lines.push(say.say(none, Value::Null));
    }
    if known.more > 0 {
        lines.push(say.say("command.memory_more", json!({ "count": known.more })));
    }
    lines.join("\n")
}
fn shown(say: &Say, n: &Note) -> String {
    let by = match (n.by.map(Client::title), &n.session) {
        (Some(client), Some(session)) => {
            say.say("command.memory_bySession", json!({ "client": client, "session": session }))
        }
        (Some(client), None) => say.say("command.memory_byClient", json!({ "client": client })),
        (None, _) => say.say("command.memory_byUser", Value::Null),
    };
    let mut lines =
        vec![format!("# {}", n.title), format!("{} · {} · {} · {by}", n.name, n.kind, n.day)];
    for (key, names) in [("command.memory_links", &n.links), ("command.memory_back", &n.back)] {
        if !names.is_empty() {
            lines.push(say.say(key, json!({ "names": names.join(", ") })));
        }
    }
    if n.hidden {
        lines.push(say.say("command.memory_hidden", Value::Null));
    }
    lines.extend([String::new(), n.text.clone()]);
    lines.join("\n")
}
/// `words` are what follows `memory`. `session` is the client that asks, or nobody but the user.
pub fn memory(d: &Desk, words: &[String], session: Option<Client>) -> Res<String> {
    let member = d.app.world.var(SESSION_MEMBER);
    if member.is_some() && session.is_none() {
        return Err(fault!("wrongSession"));
    }
    if member.is_none() && !d.a.shares_memory() {
        return Err(fault!("memoryNotShared"));
    }
    let words: Vec<&str> = words.iter().map(String::as_str).collect();
    let only = member.is_some() && words.first() == Some(&"own");
    let words = if only { &words[1..] } else { &words[..] };
    let mut scope = member.map(|id| d.app.memory.member_scope(&d.app, &d.a.id, id)).transpose()?;
    // A member writes to one place at most: to its own notes, or to those of the project.
    let may = |what: &str| scope.as_ref().is_none_or(|s| s[what] == true);
    let (own_notes, writes) = (member.is_some() && may("own"), may("writes"));
    if (only && !own_notes) || (!own_notes && !may("project")) {
        return Err(fault!("memoryMode"));
    }
    if let Some(s) = scope.as_mut().filter(|_| only) {
        s["project"] = false.into()
    }
    let asked = |op: &str, more: Value| {
        d.app.memory.question(&d.app, joined(json!({"op":op,"place":d.a.id,"scope":scope}), more))
    };
    let note = |name: &str| -> Res<Note> {
        Ok(serde_json::from_value(asked("note", json!({"name":name}))?)?)
    };
    // The client says which session this is, as far as it tells its programs.
    let world = &d.app.world;
    let say = Say::new(world);
    let talk = session.and_then(|c| world.var(own(c).session_name()?));
    let save = |private: bool, more: Value| -> Res<String> {
        if private {
            let member = member.ok_or_else(|| fault!("wrongSession"))?;
            let op = if more["id"].is_string() { "edit" } else { "add" };
            let request = joined(json!({"op":op,"by":session,"session":talk}), more);
            let result = d.app.memory.write_member(&d.app, &d.a.id, member, request)?;
            return Ok(result["id"].as_str().unwrap_or_default().into());
        }
        if !writes {
            return Err(fault!("memoryMode"));
        }
        let q = json!({
            "op": "save", "place": d.a.id, "clients": Client::ALL, "by": session, "session": talk
        });
        Ok(d.app.memory.make(&d.app, joined(q, more))?.id.unwrap_or_default())
    };
    let told = |text: &[&str]| Some(text.join(" ")).filter(|t| !js::trim(t).is_empty());
    match words {
        [] => {
            let all = asked("known", json!({ "room": 1_000_000 }))?;
            Ok(listed(&say, &serde_json::from_value(all)?, "command.memory_none"))
        }
        ["find", text @ ..] => {
            let text = told(text).ok_or_else(|| usage(USAGE))?;
            let found = asked("search", json!({ "text": text, "count": HITS }))?;
            Ok(listed(&say, &serde_json::from_value(found)?, "command.memory_noHit"))
        }
        ["add", kind, title, text @ ..] if KINDS.contains(kind) => {
            let (text, search) = body(text)?;
            let text = text.ok_or_else(|| usage(USAGE))?;
            let q = json!({ "kind": kind, "title": title, "text": text, "search": search });
            let made = note(&save(own_notes, q)?)?;
            let said = if own_notes { "command.memory_savedOwn" } else { "command.memory_saved" };
            Ok(say.say(said, json!({ "name": made.name })))
        }
        ["change", name, text @ ..] => {
            let (text, search) = body(text)?;
            let old = note(name)?;
            // The session has not seen that part, so it would get lost.
            if old.hidden {
                return Err(fault!("memoryHidden"));
            }
            // It has not seen the words of before either, so they stay.
            let before = old.search.unwrap_or_default();
            let search = search.map(|new| format!("{new}, {before}"));
            let q = json!({
                "id": old.id, "seen": old.seen, "kind": old.kind, "title": old.title,
                "text": text.unwrap_or(old.text), "search": search
            });
            save(old.own, q)?;
            Ok(say.say("command.memory_changed", json!({ "name": old.name })))
        }
        ["remove", name] => {
            let old = note(name)?;
            if old.own {
                let member = member.ok_or_else(|| fault!("wrongSession"))?;
                let request = json!({"op":"delete","id": old.id,"seen":old.seen});
                d.app.memory.write_member(&d.app, &d.a.id, member, request)?;
            } else if !writes {
                return Err(fault!("memoryMode"));
            } else {
                let q = json!({ "op": "remove", "id": old.id, "seen": old.seen, "place":d.a.id, "by":session });
                d.app.memory.make(&d.app, q)?;
            }
            Ok(say.say("command.memory_removed", json!({ "name": old.name })))
        }
        ["add" | "change" | "remove", ..] => Err(usage(USAGE)),
        [name] => Ok(shown(&say, &note(name)?)),
        _ => Err(usage(USAGE)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        service::Service,
        store::Store,
        testing::{agent, world, Desk as Folder},
    };

    #[test]
    fn search_words_are_separate_from_the_note() {
        let some = |text: &str| Some(text.to_owned());
        for (line, text, search) in [
            (&["Many", "words", "--search", "extra"][..], "Many words", some("extra")),
            (&["--search", "a, b", "text"], "text", some("a, b")),
            (&["text", "--search=a, b"], "text", some("a, b")),
            (&["use", "--locked"], "use --locked", None),
            (&["use --search in the shell"], "use --search in the shell", None),
        ] {
            assert_eq!(body(line).unwrap(), (some(text), search));
        }
        assert_eq!(body(&["--search", "extra"]).unwrap(), (None, some("extra")));
        assert!(body(&["note", "--search"]).is_err());
        assert!(body(&["  "]).is_err());
    }

    /// Tests the Rust CLI handler and prompt builder with the real memory executable.
    #[test]
    #[ignore = "build engines/memory in debug mode first"]
    fn member_commands_and_prompts_follow_live_settings() {
        let folder = Folder::new("member-memory");
        let mut a = agent(&folder);
        a.sync.get_or_insert_default().share = Some(true);
        let mut w = world(&folder, &[(SESSION_MEMBER, "m-1")]);
        w.app = crate::paths::join(&[
            env!("CARGO_MANIFEST_DIR"),
            "../memory/target/debug/fledgent-app",
        ]);
        let store = Store::open(&w).unwrap();
        store.add(&a).unwrap();
        let project = a.id.clone();
        let save = |member: &str, mode: &str| {
            let body = json!({"id":member,"memory":{"mode":mode}});
            store
                .db
                .execute(
                    "INSERT OR REPLACE INTO members(agent,id,position,body) VALUES (?, ?, 0, ?)",
                    rusqlite::params![project, member, js::text(&body)],
                )
                .unwrap();
        };
        save("m-1", "project");
        save("m-2", "reads");
        let d = Desk { app: Service::new(w).unwrap(), a };
        let call = |args: &[&str]| {
            let words = args.iter().map(|s| s.to_string()).collect::<Vec<_>>();
            memory(&d, &words, Some(Client::Codex))
        };
        let known = |member: &str| {
            d.app
                .memory
                .known_for_member(&d.app, &project, member, Client::Codex)
                .unwrap()
                .lines
                .join("\n")
        };
        assert!(memory(&d, &[], None).unwrap_err().is("wrongSession"));
        // In this mode it writes for everybody, and has no notes of its own.
        let said = call(&["add", "project", "Release", "Due Friday."]).unwrap();
        assert!(said.contains("Saved as release") && said.contains("Every client"));
        assert!(call(&["own", "add", "user", "No", "No."]).unwrap_err().is("memoryMode"));
        assert!(call(&["own"]).unwrap_err().is("memoryMode"));
        call(&["change", "release", "Due on Friday."]).unwrap();
        save("m-1", "reads");
        call(&[
            "own",
            "add",
            "feedback",
            "Chime",
            "Review with sound off.",
            "--search",
            "tắt tiếng",
        ])
        .unwrap();
        // Without the word it is the same place, because there is only one.
        let said = call(&["add", "feedback", "Lines", "One for each bug."]).unwrap();
        assert!(said.contains("Saved as own/lines. Only you"));
        call(&["remove", "own/lines"]).unwrap();
        for words in [&["change", "release", "Monday."][..], &["remove", "release"]] {
            assert!(call(words).unwrap_err().is("memoryMode"));
        }
        assert!(call(&["release"]).unwrap().contains("Due on Friday."));
        assert!(call(&["find", "tat tieng"]).unwrap().contains("own/chime"));
        assert!(call(&["own/chime"]).unwrap().contains("Review with sound off."));
        call(&["change", "own/chime", "Review twice."]).unwrap();
        assert!(call(&["own", "find", "tat tieng"]).unwrap().contains("Review twice."));
        // More search words alone, and those of before stay.
        call(&["change", "own/chime", "--search", "bell"]).unwrap();
        for words in ["bell", "tat tieng"] {
            let said = call(&["own", "find", words]).unwrap();
            assert!(said.contains("Review twice."), "{words}: {said}");
        }
        assert!(call(&["change", "own/chime"]).is_err());
        assert!(known("m-1").contains("own/chime"));
        assert!(known("m-1").contains("release"));
        assert!(!known("m-2").contains("chime"));
        assert!(known("m-2").contains("release"));
        assert!(call(&["own", "release"]).unwrap_err().is("memoryGone"));
        save("m-1", "private");
        assert!(!known("m-1").contains("release"));
        assert!(call(&["release"]).unwrap_err().is("memoryGone"));
        // What it has written stays while it does not use it.
        save("m-1", "off");
        for words in [&[][..], &["own/chime"], &["add", "project", "No", "No."]] {
            assert!(call(words).unwrap_err().is("memoryMode"));
        }
        assert!(known("m-1").is_empty());
        save("m-1", "private");
        let panel = |q: Value| d.app.memory.team(&d.app, &project, "m-1", &q).unwrap();
        let id = panel(json!({"op":"list"}))["notes"][0]["id"].clone();
        let token = panel(json!({"op":"share","id":id}))["token"].clone();
        assert!(known("m-2").contains("chime"));
        panel(json!({"op":"undo","token":token}));
        assert!(!known("m-2").contains("chime"));
        call(&["remove", "own/chime"]).unwrap();
        assert!(known("m-1").is_empty());
        store.db.execute("DELETE FROM members WHERE agent=?", [&project]).unwrap();
        assert!(call(&[]).unwrap_err().is("permissionChanged"));
        d.app.close();
    }
}
