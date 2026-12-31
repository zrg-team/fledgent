//! What can be better: found, made, left as it is and taken back.
mod words;
use super::*;
use crate::tidy::{Change, Due, Fate, Found, Named, Next, Room, Think, What};
use std::time::{Duration, SystemTime};

const RUN: &str =
    "Run `pnpm test` before you say that a change is done.\n\n**Why:** a red build went out.";
const AGAIN: &str = "Run `pnpm test` before saying a change is done.";

impl Desk {
    /// A line of the app and its answer.
    fn ask(&mut self, question: Value) -> Result<Value, String> {
        self.index.forget();
        self.look();
        let mut line = question;
        line["at"] = json!({});
        // The places are set by hand here, so the question goes to the index itself.
        let at = self.at.clone();
        let q: crate::Ask = serde_json::from_value(line).unwrap();
        self.index.read(&at);
        crate::reply(&mut self.index, q.question).map(|t| serde_json::from_str(&t).unwrap())
    }
    fn room(&mut self, place: &str) -> Room {
        self.look();
        self.index.tidy(Some(place), None).unwrap().unwrap().places.remove(0)
    }
    fn kinds(&mut self, place: &str) -> Vec<What> {
        self.room(place).changes.iter().map(|c| c.kind).collect()
    }
    /// What the question about a place has, with the name that each memory has there.
    fn asked(&mut self, place: &str) -> Vec<Value> {
        let all = self.ask(json!({ "op": "look", "place": place })).unwrap();
        all.as_array()
            .unwrap()
            .iter()
            .flat_map(|t| t["notes"].as_array().unwrap().clone())
            .collect()
    }
    /// Gives the program what a model has found.
    fn find(&mut self, place: &str, changes: Value) -> Vec<String> {
        let notes = self.asked(place);
        self.found(json!({ "place": place, "notes": notes }), changes)
    }
    fn found(&mut self, q: Value, changes: Value) -> Vec<String> {
        self.found_without(q, changes, &[]).0
    }
    /// The same, when there was no answer about some of them. Says how many these are.
    fn found_without(&mut self, q: Value, changes: Value, missed: &[&str]) -> (Vec<String>, usize) {
        let own = q["notes"].as_array().unwrap().iter();
        let all = own.map(|n| n["id"].as_str().unwrap().to_owned());
        let (missed, looked) = all.partition(|id| missed.contains(&&**id));
        let q: Think = serde_json::from_value(q).unwrap();
        self.look();
        let proposals = serde_json::from_value(changes).unwrap();
        let found = Found { looked, missed, proposals };
        match self.index.found(&q, found, Named::default()).unwrap() {
            Next::Taken { make, missed, .. } => (make, missed),
            Next::Ask { .. } => panic!("there is nothing left to ask"),
        }
    }
    fn make(&mut self, place: &str, change: &Change) -> Done {
        self.look();
        let done = self.index.apply(place, &change.id, false, None);
        self.done(done).unwrap()
    }
    fn undo(&mut self, done: &Done) -> Result<Done, String> {
        self.look();
        let done = self.index.undo(done.token.as_deref().unwrap());
        self.done(done)
    }
    fn due(&mut self) -> Due {
        self.look();
        self.index.due(None).unwrap()
    }
    /// Turns it on or off, everywhere or in one place.
    fn auto(&mut self, more: Value) {
        let mut q = json!({ "op": "auto" });
        q.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        self.ask(q).unwrap();
    }
    /// What counts there: whether it is on, who is asked, and where it is the other way round.
    fn choice(&mut self, place: Option<&str>) -> Value {
        let all = self.ask(json!({ "op": "tidy", "place": place })).unwrap();
        json!([all["auto"], all["client"], all["except"]])
    }
    /// Nobody has written anything for an hour.
    fn rest(&self) {
        let then = SystemTime::now() - Duration::from_secs(3600);
        for (path, _) in all(&self.base) {
            fs::File::options().write(true).open(path).unwrap().set_modified(then).unwrap();
        }
    }
    fn files(&self) -> Vec<(PathBuf, String)> {
        all(&self.base)
    }
}
fn change(kind: &str, notes: &[&str], text: &str, more: Value) -> Value {
    let mut out = json!({
        "kind": kind, "notes": notes, "new": { "head": {}, "text": text }, "summary": "What", "reason": "Why",
        "gone": [], "added": [], "proof": [], "checked": true, "safe": true,
    });
    out.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    out
}
/// Three notes about a shop. The first two say the same, and the last one leads to the second.
fn shop(name: &str) -> (Desk, PathBuf) {
    let d = Desk::new(name);
    let dir = d.notes("shop");
    d.put(dir.join("run.md"), &note("run", "feedback", RUN));
    d.put(dir.join("again.md"), &note("again", "feedback", AGAIN));
    d.put(
        dir.join("port.md"),
        &note(
            "port",
            "reference",
            "The dev server is on port 5173. See [[again]] and [it](again.md).",
        ),
    );
    d.put(
        dir.join("MEMORY.md"),
        "# Notes\n\n- [Run the tests](run.md) — before a change is done\n- [Always test](again.md)\n- [Dev server](port.md) — port 5173\n",
    );
    (d, dir)
}

#[test]
fn a_folder_without_a_project_is_named() {
    let (mut d, _) = shop("named");
    d.know("other");
    d.put(d.notes("other").join("run.md"), &note("run", "feedback", RUN));
    d.put(d.notes("other").join("again.md"), &note("again", "feedback", AGAIN));
    let all = d.ask(json!({ "op": "look" })).unwrap();
    let mut named: Vec<_> = all.as_array().unwrap().iter().map(|t| t["folder"].as_str()).collect();
    named.sort_unstable();
    assert_eq!(named, [None, Some("other")]);
}

#[test]
fn a_repeated_note_goes_and_its_links_follow() {
    let (mut d, dir) = shop("merge");
    let (before, then) = (d.files(), SystemTime::now() - Duration::from_secs(9000));
    fs::File::options().write(true).open(dir.join("port.md")).unwrap().set_modified(then).unwrap();
    let room = d.room("shop");
    assert_eq!((room.at, room.notes, room.fresh, room.questions), (0, 3, 3, 2));
    assert_eq!(room.clients, [Client::Claude]);

    let asked = d.asked("shop");
    let run = asked.iter().find(|n| n["id"] == "run.md").unwrap();
    assert_eq!(
        run["head"],
        json!({ "title": "Run the tests", "line": "before a change is done", "about": "About run" })
    );
    assert_eq!((&run["text"], &run["new"]), (&json!(RUN), &json!(true)));

    assert!(d
        .find("shop", json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]))
        .is_empty());
    let room = d.room("shop");
    assert_eq!((room.fresh, room.changes.len()), (0, 1));
    assert_eq!(
        room.changes[0].notes.iter().map(|s| &*s.title).collect::<Vec<_>>(),
        ["Run the tests", "Always test"]
    );
    assert_eq!(d.files(), before, "nothing changes before the user has decided");

    let done = d.make("shop", &room.changes[0]);
    assert_eq!(
        d.get(dir.join("run.md")),
        note("run", "feedback", RUN),
        "what stays is not touched"
    );
    assert!(!dir.join("again.md").exists());
    assert!(d.get(dir.join("port.md")).contains("See [[run]] and [it](run.md)."));
    let at = fs::metadata(dir.join("port.md")).unwrap().modified().unwrap();
    assert!(
        at < then + Duration::from_secs(5),
        "its own text has not changed, so its time has not either"
    );
    assert_eq!(
        d.get(dir.join("MEMORY.md")),
        "# Notes\n\n- [Run the tests](run.md) — before a change is done\n- [Dev server](port.md) — port 5173\n"
    );
    let room = d.room("shop");
    assert_eq!(
        (room.fresh, room.changes.len(), room.done.len()),
        (0, 0, 1),
        "a change made here is no news"
    );
    assert_eq!(
        (&*room.done[0].title, room.done[0].less, room.done[0].auto),
        ("Run the tests", 1, false)
    );

    d.undo(&done).unwrap();
    assert_eq!(d.files(), before);
    let room = d.room("shop");
    assert_eq!((room.fresh, room.changes.len(), room.done.len()), (0, 0, 0));
    // What was taken back does not come again, also in other words.
    d.find("shop", json!([change("merge", &["again.md", "run.md"], AGAIN, json!({}))]));
    assert!(d.room("shop").changes.is_empty());
}
#[test]
fn what_finds_a_note_that_goes_finds_the_one_that_stays() {
    let (mut d, dir) = shop("found-by");
    for (name, text, words) in [("run", RUN, "check, kiểm tra"), ("again", AGAIN, "Check, vitest")]
    {
        let text = note(name, "feedback", text);
        let text = text.replace("\nmetadata:", &format!("\nsearch: {words}\nmetadata:"));
        d.put(dir.join(name.to_owned() + ".md"), &text);
    }
    let before = d.files();
    d.find("shop", json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]));
    let open = d.room("shop").changes.remove(0);
    let done = d.make("shop", &open);
    assert!(d.get(dir.join("run.md")).contains("\nsearch: check, kiểm tra, vitest\nmetadata:"));
    d.undo(&done).unwrap();
    assert_eq!(d.files(), before);
}

#[test]
fn a_link_that_was_repaired_does_not_block_the_way_back() {
    let (mut d, dir) = shop("near");
    d.find("shop", json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]));
    let found = d.room("shop").changes.remove(0);
    let done = d.make("shop", &found);
    let port = d.get(dir.join("port.md")).replace("5173", "4000");
    d.put(dir.join("port.md"), &port);
    d.undo(&done).unwrap();
    assert!(dir.join("again.md").exists());
    assert_eq!(
        d.get(dir.join("port.md")),
        port,
        "a newer text stays, and its link leads somewhere"
    );
    // The other note itself is not overwritten when it is newer.
    let mut d = shop("near-2").0;
    d.find("shop", json!([change("update", &["run.md"], "Run them.", json!({}))]));
    let found = d.room("shop").changes.remove(0);
    let done = d.make("shop", &found);
    d.put(d.notes("shop").join("run.md"), &note("run", "feedback", "Newer"));
    assert_eq!(d.undo(&done).unwrap_err(), "changed");
}
#[test]
fn a_note_says_itself_when_it_was_written() {
    let mut d = Desk::new("written");
    let dir = d.notes("shop");
    for (name, when) in
        [("full", "2026-12-02T09:30:00.000Z"), ("day", "2026-12-02"), ("odd", "yesterday")]
    {
        let text = note(name, "project", &format!("This is about {name}."));
        let text = text.replace("originSessionId: s-1", &format!("modified: {when}"));
        d.put(dir.join(name.to_owned() + ".md"), &text);
    }
    let asked = d.asked("shop");
    let at = |id: &str| asked.iter().find(|n| n["id"] == id).unwrap()["at"].as_str().unwrap();
    assert_eq!((at("full.md"), at("day.md")), ("2026-12-02T09:30:00Z", "2026-12-02T00:00:00Z"));
    assert!(at("odd.md") > at("full.md"), "otherwise the time of its file counts");
}
#[test]
fn an_outdated_note_is_corrected_where_a_session_sees_it() {
    let (mut d, dir) = shop("update");
    d.put(dir.join("tool.md"), &note("tool", "project", "The dev server moved to port 4000."));
    let new = json!({ "head": { "title": "Dev server", "line": "port 4000", "about": "About port" },
        "text": "The dev server is on port 4000. See [[again]] and [it](again.md)." });
    let more = json!({ "new": new, "proof": [["tool.md", "The dev server moved to port 4000."]],
        "gone": [{ "note": 0, "part": "line", "text": "port 5173" }],
        "added": [{ "part": "line", "text": "port 4000", "doubt": true }] });
    d.find("shop", json!([change("update", &["port.md"], "", more)]));
    let found = d.room("shop").changes.into_iter().find(|c| c.kind == What::Update).unwrap();
    assert_eq!(
        (found.gone[0].note, found.gone[0].doubt, found.added[0].doubt),
        (Some(0), false, true)
    );
    assert_eq!((&*found.proof[0].side.title, found.proof.len()), ("Tool", 1));
    let before = d.files();
    let done = d.make("shop", &found);
    assert!(d
        .get(dir.join("MEMORY.md"))
        .contains("- [Always test](again.md)\n- [Dev server](port.md) — port 4000\n"));
    let text = d.get(dir.join("port.md"));
    assert!(
        text.contains("description: \"About port\"\n") && text.contains("  modified: 20"),
        "{text}"
    );
    assert!(
        text.ends_with("\n\nThe dev server is on port 4000. See [[again]] and [it](again.md).\n"),
        "{text}"
    );
    d.undo(&done).unwrap();
    assert_eq!(d.files(), before);
}
#[test]
fn a_change_ends_when_one_of_its_memories_does() {
    let (mut d, dir) = shop("stale");
    let merge = json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]);
    let notes = d.asked("shop");
    // Somebody writes while the model thinks.
    d.put(dir.join("again.md"), &note("again", "feedback", "Never test."));
    d.found(json!({ "place": "shop", "notes": notes }), merge.clone());
    let room = d.room("shop");
    assert_eq!((room.changes.len(), room.fresh), (0, 1), "the new text is looked at the next time");

    // Or after it.
    d.find("shop", merge.clone());
    let found = d.room("shop").changes.remove(0);
    d.put(dir.join("run.md"), &note("run", "feedback", "Other"));
    assert!(d.room("shop").changes.is_empty());
    d.look();
    assert_eq!(d.index.apply("shop", &found.id, false, None).unwrap_err(), "changed");
    assert_eq!(d.index.apply("shop", "nothing", false, None).unwrap_err(), "gone");
    // An older proposal stays, unless something newer is about the same.
    d.find("shop", merge.clone());
    d.find("shop", json!([]));
    assert_eq!(d.room("shop").changes.len(), 1);
    d.find("shop", json!([change("update", &["run.md"], "Test it.", json!({}))]));
    assert_eq!(d.kinds("shop"), [What::Update]);
}
#[test]
fn nobody_loses_a_memory_that_goes() {
    let mut d = Desk::new("readers");
    d.save(new("shop", "Prices are in cents. Never use floats.", &EVERY)).unwrap();
    d.put(d.notes("shop").join("cents.md"), &note("cents", "project", "Prices are in cents."));
    d.put(d.notes("shop").join("zz.md"), &note("zz", "project", "Other"));
    let asked = d.asked("shop");
    assert_eq!(asked.len(), 3);
    // The model keeps the one that only Claude Code reads. The other one stays, with the new text.
    let more = json!({ "new": { "head": { "title": "Cents" }, "text": "All prices are in cents, never floats." } });
    d.find("shop", json!([change("merge", &["cents.md", "prices-are-in-cents.md"], "", more)]));
    let found = d.room("shop").changes.into_iter().find(|c| c.kind == What::Merge).unwrap();
    assert_eq!(found.notes[0].title, "Prices are in cents");
    let done = d.make("shop", &found);
    assert_eq!((done.tell.len(), done.untell.len()), (1, 0));
    let card = d.cards("shop").into_iter().find(|c| c.clients.len() == 3).unwrap();
    assert_eq!(
        (&*card.title, &*d.index.text(&card)),
        ("Cents", "All prices are in cents, never floats.")
    );
    assert_eq!(d.at.told[0].text, "All prices are in cents, never floats.");
    assert!(!d.notes("shop").join("cents.md").exists());
    assert_eq!(d.room("shop").fresh, 0);
    d.undo(&done).unwrap();
    assert_eq!(d.at.told[0].text, "Prices are in cents. Never use floats.");
    assert_eq!(d.cards("shop").len(), 3);

    // What is told to a session has less room.
    let long = json!([change(
        "merge",
        &["prices-are-in-cents.md", "zz.md"],
        &"x".repeat(2001),
        json!({})
    )]);
    d.find("shop", long);
    assert!(d.room("shop").changes.iter().all(|c| c.kind != What::Merge));
}
#[test]
fn what_nobody_has_to_be_asked_about() {
    let (mut d, dir) = shop("free");
    d.put(dir.join("lost.md"), &note("lost", "project", "Nobody finds this."));
    d.put(dir.join("twin.md"), &note("twin", "feedback", AGAIN));
    d.put(dir.join("port.md"), &note("port", "reference", "See [[twin]]."));
    let list = d.get(dir.join("MEMORY.md"));
    d.put(dir.join("MEMORY.md"), &format!("{list}- [Old](old.md)\n- [Older](older.md) — never use tabs\n- [[wish]]\n- [Doc](../doc.md)\n"));
    d.put(dir.join("../doc.md"), "There");
    let before = d.files();
    let room = d.room("shop");
    let mut all: Vec<_> = room.changes.iter().map(|c| (format!("{:?}", c.kind), c.safe)).collect();
    all.sort();
    let kind = |k: &str, safe| (k.to_owned(), safe);
    assert_eq!(
        all,
        [kind("Line", false), kind("Line", true), kind("List", true), kind("Twice", true)]
    );
    let of = |kind, part: &str| {
        room.changes
            .iter()
            .find(|c| c.kind == kind && format!("{:?}", c.gone).contains(part))
            .unwrap()
    };

    let twice = d.make("shop", of(What::Twice, "twin.md"));
    assert!(
        dir.join("again.md").exists() && !dir.join("twin.md").exists(),
        "the one on the list stays"
    );
    assert!(d.get(dir.join("port.md")).contains("[[again]]"));
    let line = d.make("shop", of(What::Line, "Old]"));
    assert!(!d.get(dir.join("MEMORY.md")).contains("old.md"));
    let lost = d.make("shop", of(What::List, ""));
    assert!(d.get(dir.join("MEMORY.md")).contains("- [Lost](lost.md) — About lost\n"));
    assert_eq!(d.kinds("shop"), [What::Line]);
    let last = d.room("shop").changes.remove(0);
    d.look();
    d.index.leave("shop", &last.id, false).unwrap();
    assert!(d.room("shop").changes.is_empty(), "the user wants it as it is");
    for done in [&lost, &line, &twice] {
        d.undo(done).unwrap();
    }
    assert_eq!(d.files(), before);
    assert!(d.room("shop").changes.is_empty(), "nor does what was taken back come again");
}
#[test]
fn what_the_user_wants_to_keep_stays_until_it_changes() {
    let (mut d, dir) = shop("leave");
    let merge = json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]);
    d.find("shop", merge.clone());
    let found = d.room("shop").changes.remove(0);
    let leave = |back| json!({ "op": "leave", "place": "shop", "change": found.id, "back": back });
    assert_eq!(d.ask(leave(false)), Ok(Value::Null));
    assert!(d.room("shop").changes.is_empty());
    assert_eq!(d.ask(leave(true)), Ok(Value::Null));
    assert_eq!(d.kinds("shop"), [What::Merge], "the user can think about it again");
    d.ask(leave(false)).unwrap();
    d.find("shop", merge.clone());
    assert!(d.room("shop").changes.is_empty());
    d.put(dir.join("again.md"), &note("again", "feedback", "Run `pnpm test` first."));
    d.find("shop", merge);
    assert_eq!(d.kinds("shop"), [What::Merge]);
    // A contradiction has no change that could be made.
    let both =
        change("conflict", &["run.md", "port.md"], "", json!({ "new": null, "safe": false }));
    d.find("shop", json!([both]));
    let found = d.room("shop").changes.into_iter().find(|c| c.kind == What::Conflict).unwrap();
    d.look();
    assert_eq!(d.index.apply("shop", &found.id, false, None).unwrap_err(), "fixed");
}
#[test]
fn only_memories_of_the_same_agent_are_compared() {
    let mut d = shop("groups").0;
    d.put("claude/rules/style.md", "Mine");
    d.put("claude/rules/other.md", "Mine too");
    d.put("shop/.claude/agent-memory/tester/a.md", "Tests at night");
    d.put("shop/.claude/agent-memory/tester/b.md", "Tests at noon");
    d.put("shop/.claude/agent-memory/reviewer/c.md", "Alone");
    let all = d.ask(json!({ "op": "look" })).unwrap();
    let sizes: Vec<_> = all
        .as_array()
        .unwrap()
        .iter()
        .map(|t| (t["place"].clone(), t["notes"].as_array().unwrap().len()))
        .collect();
    assert_eq!(sizes, [(json!("shop"), 3), (json!("shop"), 2)]);
    let room = d.room("shop");
    assert_eq!((room.notes, room.questions), (5, 4));
    assert_eq!(d.room(ALL).notes, 0, "a rule that the user wrote is not touched");

    // What a client writes again by itself is counted and not compared.
    let shop = d.base.join("shop");
    let book = format!(
        "# Task Group: Builds\nscope: the build\napplies_to: cwd={}; reuse_rule=x\n\nUse make.\n",
        shop.display()
    );
    d.put("codex/memories/MEMORY.md", &book);
    let room = d.room("shop");
    assert_eq!((room.notes, room.theirs), (5, [(Client::Codex, 1)].into()));

    // Notes without a name are named by their ID.
    d.save(new(ALL, "One", &[Client::Codex])).unwrap();
    d.save(new(ALL, "Two", &BOTH[1..])).unwrap();
    let asked = d.asked(ALL);
    assert_eq!(
        (asked.len(), &asked[0]["id"], &asked[0]["head"]),
        (2, &asked[0]["card"], &json!({}))
    );
    assert_eq!(d.room(ALL).clients, [Client::Codex]);
    assert_eq!(d.ask(json!({ "op": "look", "place": ALL })).unwrap()[0]["client"], "codex");
}
#[test]
fn it_works_by_itself_only_when_it_is_on() {
    let (mut d, dir) = shop("auto");
    let merge = json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]);
    d.put(dir.join("lost.md"), &note("lost", "project", "Nobody finds this."));
    d.rest();
    assert!(d.due().ask.is_empty() && d.due().make.is_empty());
    assert!(d.find("shop", merge.clone()).is_empty(), "it is off, so nothing is made");
    d.ask(json!({ "op": "auto", "on": true, "client": "codex", "language": "Tiếng Việt" }))
        .unwrap();
    d.put(dir.join("new.md"), &note("new", "project", "Just written"));
    let kinds = |d: &mut Desk| -> Vec<What> {
        let (make, room) = (d.due().make, d.room("shop"));
        let made = room.changes.iter().filter(|c| make.iter().any(|(_, id)| *id == c.id));
        made.map(|c| c.kind).collect()
    };
    assert_eq!(kinds(&mut d), [What::Merge], "a client may still be writing its list");
    d.rest();
    let now = d.due();
    assert_eq!(
        (now.make.len(), &*now.language),
        (3, "Tiếng Việt"),
        "the merge, and two that nothing leads to"
    );
    assert!(now.ask.is_empty(), "it was looked at today");

    let mut d = shop("auto-2").0;
    d.ask(json!({ "op": "auto", "on": true })).unwrap();
    d.rest();
    let now = d.due();
    assert_eq!((now.ask.len(), now.ask[0].near, now.ask[0].client), (1, true, Client::Claude));
    assert!(d.due().ask.is_empty(), "another window does not ask the same");
    let ids = d.find("shop", merge);
    assert_eq!(ids.len(), 1);
    d.look();
    let done = d.index.apply("shop", &ids[0], true, None);
    d.done(done).unwrap();
    assert!(d.room("shop").done[0].auto);
    d.rest();
    assert!(d.due().ask.is_empty());
}
#[test]
fn a_place_can_have_a_choice_of_its_own() {
    let mut d = shop("own").0;
    d.put(d.notes("other").join("a.md"), &note("a", "project", "One"));
    d.put(d.notes("other").join("b.md"), &note("b", "project", "Two"));
    d.know("other");
    // As it was written before places had one.
    d.put(
        "kept/tidy.json",
        r#"{ "auto": false, "client": "codex", "places": { "shop": { "at": 5 } } }"#,
    );
    d.look();
    let other = d.index.places.iter().find(|p| p.name == "other").unwrap().id.clone();

    // Only in this one. Who is asked stays as it is until somebody says so.
    d.auto(json!({ "place": "shop", "on": true }));
    assert_eq!(d.choice(Some("shop")), json!([true, "codex", []]));
    assert_eq!(d.choice(Some(&other)), json!([false, "codex", []]));
    assert_eq!(d.choice(None), json!([false, "codex", ["shop"]]));
    d.auto(json!({ "place": "shop", "on": true, "client": null }));
    assert_eq!(d.choice(Some("shop")), json!([true, null, []]));
    d.rest();
    d.look();
    assert!(d.index.due(Some(&other)).unwrap().ask.is_empty());
    let asked: Vec<_> = [d.due(), d.due()].into_iter().flat_map(|now| now.ask).collect();
    assert_eq!((asked.len(), &*asked[0].place, asked[0].client), (1, "shop", Client::Claude));

    // For all of them it leaves out none, until one of them is taken out.
    d.auto(json!({ "on": true }));
    assert_eq!(d.choice(Some("shop")), json!([true, "codex", []]));
    d.auto(json!({ "place": "shop", "on": false }));
    assert_eq!(d.choice(None), json!([true, "codex", ["shop"]]));
    let merge = json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]);
    assert!(d.find("shop", merge).is_empty(), "it is off here, so nothing is made");
    d.auto(json!({ "on": true, "client": "claude" }));
    assert_eq!(
        d.choice(Some("shop")),
        json!([false, "codex", []]),
        "another client turns nothing on"
    );
    d.rest();
    assert_eq!(d.due().ask[0].place, other);
    d.auto(json!({ "place": "shop", "on": true, "client": "claude" }));
    d.auto(json!({ "on": false }));
    assert_eq!(d.choice(Some("shop")), json!([false, "claude", []]), "off for all is off here too");
    assert_eq!(d.ask(json!({ "op": "auto", "place": "nowhere", "on": true })), Err("gone".into()));

    // What is off in a project stays off, also when it was away for a while.
    d.auto(json!({ "on": true }));
    d.auto(json!({ "place": "shop", "on": false }));
    let projects = std::mem::take(&mut d.at.projects);
    d.due();
    d.at.projects = projects;
    assert_eq!(d.choice(Some("shop")), json!([false, "claude", []]));
    // One that was taken out of the app leaves nothing behind that is on.
    d.auto(json!({ "on": false }));
    d.auto(json!({ "place": "shop", "on": true }));
    let on = |d: &Desk| d.get("kept/tidy.json").contains(r#""auto":true"#);
    assert!(on(&d));
    d.at.projects.clear();
    assert!(d.due().ask.is_empty() && !on(&d));
}
#[test]
fn a_client_that_does_not_answer_is_left_alone() {
    let mut d = shop("missed").0;
    let mut known = serde_json::Map::new();
    for name in ["other", "third", "was-here"] {
        d.put(d.notes(name).join("a.md"), &note("a", "project", "One"));
        d.put(d.notes(name).join("b.md"), &note("b", "project", "Two"));
        if name != "was-here" {
            fs::create_dir_all(d.base.join(name).join(".git")).unwrap();
            known.insert(d.base.join(name).to_string_lossy().into_owned(), json!({}));
        }
    }
    d.put("claude.json", &json!({ "projects": known }).to_string());
    d.ask(json!({ "op": "auto", "on": true })).unwrap();
    d.rest();
    let mut asked = vec![];
    for _ in 0..2 {
        asked.extend(d.due().ask.into_iter().map(|t| t.place));
        d.ask(json!({ "op": "missed" })).unwrap();
    }
    assert_eq!(asked.len(), 2);
    assert!(d.due().ask.is_empty(), "two in a row are enough");
    d.ask(json!({ "op": "auto", "on": true })).unwrap();
    asked.extend(d.due().ask.into_iter().map(|t| t.place));
    asked.sort();
    assert_eq!(asked.len(), 3, "turned on again, it goes on");
    assert!(
        !asked.iter().any(|p| p.contains("was-here")),
        "nobody reads those of a folder that is gone"
    );
    assert!(d.due().ask.is_empty(), "each place once a day");
}
#[test]
fn what_had_no_answer_is_asked_about_again() {
    let (mut d, dir) = shop("left");
    d.put(dir.join("video.md"), &note("video", "project", "Videos are short."));
    let list = d.get(dir.join("MEMORY.md")) + "- [Videos](video.md)\n";
    d.put(dir.join("MEMORY.md"), &list);
    let q = |d: &mut Desk| json!({ "place": "shop", "notes": d.asked("shop") });
    let counts = |d: &mut Desk| {
        let room = d.room("shop");
        (room.at > 0, room.fresh, room.missed, room.changes.len())
    };
    let again = |d: &mut Desk, place: Value| -> Vec<String> {
        let all = d.ask(json!({ "op": "look", "place": place, "missed": true })).unwrap();
        let notes = all.as_array().unwrap().iter().flat_map(|t| t["notes"].as_array().unwrap());
        let mut ids: Vec<_> = notes.map(|n| n["id"].as_str().unwrap().to_owned()).collect();
        ids.sort();
        ids
    };
    // Without any answer it is as if nobody had asked.
    let (first, all) = (q(&mut d), ["run.md", "again.md", "port.md", "video.md"]);
    assert_eq!(d.found_without(first, json!([]), &all).1, 4);
    assert_eq!(counts(&mut d), (false, 4, 0, 0));
    assert!(again(&mut d, json!("shop")).is_empty());

    // Half of them had one, and what came of it is there. The others are not called new.
    let (half, left) = (q(&mut d), ["port.md", "video.md"]);
    let merge = json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]);
    assert_eq!(d.found_without(half, merge.clone(), &left), (vec![], 2));
    assert_eq!(counts(&mut d), (true, 0, 2, 1));
    // It is known after a restart, too, and only these are asked about.
    assert!(d.get("kept/tidy.json").contains(r#""missed":["#));
    for place in [json!("shop"), Value::Null] {
        assert_eq!(again(&mut d, place), left);
    }
    // Another failure loses nothing.
    let rest = d.ask(json!({ "op": "look", "place": "shop", "missed": true })).unwrap();
    let rest = json!({ "place": "shop", "notes": rest[0]["notes"] });
    assert_eq!(d.found_without(rest.clone(), json!([]), &left).1, 2);
    assert_eq!(counts(&mut d), (true, 0, 2, 1));
    // One alone cannot be compared, so it is only new.
    let text = d.get(dir.join("video.md"));
    fs::remove_file(dir.join("video.md")).unwrap();
    assert_eq!((counts(&mut d).1, counts(&mut d).2), (1, 0));
    d.put(dir.join("video.md"), &text);
    assert_eq!(d.found_without(rest, json!([]), &[]).1, 0);
    assert_eq!(counts(&mut d), (true, 0, 0, 1), "the suggestion from before is still there");
    assert!(!d.get("kept/tidy.json").contains("missed"));

    // By itself it takes them up again a day later, also those that were known before.
    let whole = q(&mut d);
    d.found_without(whole, json!([]), &left);
    d.auto(json!({ "on": true }));
    d.rest();
    assert!(d.due().ask.is_empty(), "not on the same day");
    let mut state: Value = serde_json::from_str(&d.get("kept/tidy.json")).unwrap();
    state["places"]["shop"]["at"] = json!(5);
    d.put("kept/tidy.json", &state.to_string());
    let ask = d.due().ask;
    assert_eq!((ask.len(), ask[0].near), (1, true));
    assert_eq!(ask[0].notes.iter().filter(|n| n.new).count(), 2);
}
#[test]
fn a_change_without_a_check_waits_for_the_user_or_the_next_look() {
    let (mut d, dir) = shop("unchecked");
    let gone = json!([{ "note": 0, "part": "text", "text": "The dev server is on port 5173." }]);
    let proof = json!([["run.md", "a red build went out"]]);
    let more = json!({ "checked": false, "safe": false, "gone": gone, "proof": proof });
    let update = json!([change("update", &["port.md"], "There is none.", more)]);
    let find = |d: &mut Desk| {
        let q = json!({ "place": "shop", "notes": d.asked("shop") });
        assert_eq!(d.found_without(q, update.clone(), &["port.md", "run.md"]), (vec![], 2));
        d.room("shop")
    };
    d.auto(json!({ "on": true }));
    let room = find(&mut d);
    assert_eq!((room.fresh, room.missed, room.changes[0].fate), (0, 2, Fate::Leave));
    // Whoever has read it knows enough.
    d.make("shop", &room.changes[0]);
    let room = d.room("shop");
    assert_eq!((room.fresh, room.missed, room.changes.len()), (0, 0, 0));
    assert!(d.get(dir.join("port.md")).contains("There is none."));

    let d = &mut shop("unchecked-2").0;
    let room = find(d);
    let leave = json!({ "op": "leave", "place": "shop", "change": room.changes[0].id });
    d.ask(leave).unwrap();
    let room = d.room("shop");
    assert_eq!((room.fresh, room.missed, room.changes.len()), (0, 0, 0));
}
#[test]
fn everything_but_a_contradiction_is_decided() {
    let (mut d, dir) = shop("fate");
    let dated = |name: &str, day: &str, text: &str| {
        note(name, "project", text)
            .replace("metadata:\n", &format!("metadata:\n  modified: {day}\n"))
    };
    for (name, day) in [("a", "2026-12-01"), ("b", "2026-12-02"), ("c", "2026-12-03")] {
        let text = format!("The build takes a minute. It is about {name}.");
        d.put(dir.join(format!("{name}.md")), &dated(name, day, &text));
    }
    let list = d.get(dir.join("MEMORY.md")) + "- [A](a.md)\n- [B](b.md)\n- [C](c.md)\n";
    d.put(dir.join("MEMORY.md"), &list);
    d.auto(json!({ "on": true }));
    let fact = |doubt| json!([{ "note": 0, "part": "text", "text": "A minute.", "doubt": doubt }]);
    let quote = "The build takes a minute.";
    let update = |note: &str, from: &str, more: Value| {
        let mut out = change(
            "update",
            &[note],
            "The build takes an hour.",
            json!({ "safe": false, "gone": fact(false), "proof": [[from, quote]] }),
        );
        out.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        out
    };
    let fate = |d: &mut Desk, change: Value| {
        let make = d.find("shop", json!([change]));
        let room = d.room("shop");
        // The ones from before are still there.
        let found = room.changes.iter().rfind(|c| c.kind != What::List).unwrap();
        assert_eq!(make.contains(&found.id), found.fate == Fate::Make);
        found.fate
    };
    let unproven = json!({ "added": [{ "part": "text", "text": "An hour.", "doubt": true }] });
    assert_eq!(fate(&mut d, update("a.md", "b.md", json!({}))), Fate::Make);
    assert_eq!(fate(&mut d, update("a.md", "b.md", unproven)), Fate::Make, "it is the best guess");
    let lost = json!({ "gone": fact(true) });
    assert_eq!(fate(&mut d, update("a.md", "b.md", lost)), Fate::Leave, "nothing may get lost");
    let blind = json!({ "checked": false });
    assert_eq!(fate(&mut d, update("a.md", "b.md", blind)), Fate::Leave, "nobody has compared it");
    assert_eq!(
        fate(&mut d, update("c.md", "b.md", json!({}))),
        Fate::Leave,
        "the newer one counts"
    );
    let both = json!({ "new": null, "safe": false, "proof": [["a.md", quote], ["b.md", quote]] });
    assert_eq!(fate(&mut d, change("conflict", &["a.md", "b.md"], "", both)), Fate::Ask);

    // However many there are, nobody has to go through them. A guess says that it is one.
    let many: Value = [("a.md", "b.md"), ("b.md", "c.md")]
        .iter()
        .map(|(note, from)| update(note, from, json!({})))
        .chain([change("merge", &["run.md", "again.md"], RUN, json!({}))])
        .collect();
    let make = d.find("shop", many);
    assert_eq!(make.len(), 3);
    for id in &make {
        d.look();
        let done = d.index.apply("shop", id, true, None);
        d.done(done).unwrap();
    }
    let done = d.room("shop").done;
    let guesses: Vec<_> = done.iter().map(|m| (m.kind, m.guess, m.gone.len())).collect();
    let wanted = [(What::Merge, false, 0), (What::Update, true, 1), (What::Update, true, 1)];
    assert_eq!(guesses, wanted);
    assert_eq!((&*done[1].reason, done[1].proof.len()), ("Why", 1));
}
#[test]
fn the_user_says_which_of_two_is_right() {
    let (mut d, dir) = shop("right");
    let old = "Deploy by hand.\n\nThe port is **5173**. It never changes.";
    d.put(dir.join("ship.md"), &note("ship", "project", old));
    d.put(dir.join("MEMORY.md"), &(d.get(dir.join("MEMORY.md")) + "- [Ship](ship.md)\n"));
    let before = d.files();
    let both = |quote: &str| {
        let proof = json!([["ship.md", quote], ["port.md", "The dev server is on port 5173."]]);
        change(
            "conflict",
            &["ship.md", "port.md"],
            "",
            json!({ "new": null, "safe": false, "proof": proof }),
        )
    };
    let conflict =
        |d: &mut Desk| d.room("shop").changes.into_iter().find(|c| c.kind == What::Conflict);
    // It is not clear which words these are, so only the other one can follow.
    d.find("shop", json!([both("The port is 5173.")]));
    assert_eq!(conflict(&mut d).unwrap().picks, [0]);
    d.find("shop", json!([both("The port is **5173**.")]));
    let found = conflict(&mut d).unwrap();
    assert_eq!((found.fate, &*found.picks), (Fate::Ask, &[0, 1][..]));
    d.look();
    assert_eq!(d.index.apply("shop", &found.id, false, None).unwrap_err(), "fixed");
    assert_eq!(d.index.apply("shop", &found.id, false, Some(2)).unwrap_err(), "fixed");
    let done = d.index.apply("shop", &found.id, false, Some(1));
    let done = d.done(done).unwrap();
    let text = d.get(dir.join("ship.md"));
    assert!(text.contains("Deploy by hand.\n\nThe dev server is on port 5173. It never changes."));
    assert!(d.get(dir.join("port.md")).contains("The dev server is on port 5173."));
    let room = d.room("shop");
    let made = &room.done[0];
    assert_eq!((made.kind, made.less, made.auto, made.guess), (What::Conflict, 0, false, false));
    assert_eq!(made.gone[0].text, "The port is **5173**.");
    assert!(conflict(&mut d).is_none());
    // Taken back, it is as open as before.
    d.undo(&done).unwrap();
    assert_eq!(d.files(), before);
    assert_eq!(conflict(&mut d).unwrap().id, found.id);
}
#[test]
fn half_a_change_is_taken_back() {
    let (mut d, dir) = shop("half");
    d.find("shop", json!([change("merge", &["run.md", "again.md"], "Test.", json!({}))]));
    let found = d.room("shop").changes.remove(0);
    let before = d.files();
    // The list is written last, and this is in its way.
    let block = dir.join(format!(".MEMORY.md.{}.tmp", std::process::id()));
    fs::create_dir(&block).unwrap();
    d.look();
    assert!(d.index.apply("shop", &found.id, false, None).unwrap_err().starts_with("write "));
    assert_eq!(d.files(), before);
    let room = d.room("shop");
    assert_eq!((room.changes.len(), room.done.len()), (1, 0), "it can be tried again");
    fs::remove_dir(&block).unwrap();
    d.make("shop", &found);
    assert_eq!(d.room("shop").done.len(), 1);
}
#[test]
fn an_answer_about_changes_is_empty_when_nothing_is_new() {
    let mut d = shop("tidy-rev").0;
    let first = d.ask(json!({ "op": "tidy" })).unwrap();
    assert_eq!(first["places"].as_array().unwrap().len(), 1);
    assert_eq!(d.ask(json!({ "op": "tidy", "rev": first["rev"] })), Ok(Value::Null));
    d.ask(json!({ "op": "auto", "on": true })).unwrap();
    let next = d.ask(json!({ "op": "tidy", "rev": first["rev"] })).unwrap();
    assert_eq!((&next["auto"], &next["client"]), (&json!(true), &Value::Null));
    assert_eq!(d.ask(json!({ "op": "tidy", "place": "nowhere" })), Err("gone".into()));
}
