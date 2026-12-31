//! The copies of the notes' texts: they only save time, and what the files say always counts.
use super::*;
use crate::texts::Texts;
use rusqlite::Connection;
use std::time::{Duration, SystemTime};

/// Files that have just been written are not copied yet, so these get an older time.
fn age(path: &Path, seconds: u64) {
    let file = fs::OpenOptions::new().write(true).open(path).unwrap();
    file.set_modified(SystemTime::now() - Duration::from_secs(seconds)).unwrap();
}
fn old(d: &Desk, name: &str, body: &str) -> PathBuf {
    let path =
        d.put(d.notes("shop").join(name), &note(name.trim_end_matches(".md"), "project", body));
    age(&path, 60);
    path
}
fn files(d: &Desk) -> Vec<PathBuf> {
    let all = fs::read_dir(d.base.join("kept/index")).into_iter().flatten().flatten();
    all.map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "db")).collect()
}
/// The names of all notes that there is a copy of, and all texts together.
fn copies(d: &Desk) -> (Vec<String>, String) {
    let (mut names, mut texts) = (vec![], String::new());
    for file in files(d) {
        let db = Connection::open(file).unwrap();
        let mut ask = db.prepare("SELECT name, text FROM note ORDER BY name").unwrap();
        let row = |r: &rusqlite::Row| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?));
        for row in ask.query_map([], row).unwrap() {
            let (name, text) = row.unwrap();
            names.push(name);
            texts += &text;
        }
    }
    (names, texts)
}
/// The text of the only memory of the shop, asked by a program that has just started.
fn said(d: &mut Desk) -> String {
    d.index = Index::default();
    let card = d.one("shop");
    d.index.full(&card.id).unwrap().text
}

#[test]
fn copies_follow_the_files() {
    let mut d = Desk::new("copies");
    let a = old(&d, "a.md", "The first one");
    old(&d, "b.md", "The second one");
    d.look();
    assert_eq!(copies(&d).0, ["a.md", "b.md"]);
    fs::remove_file(&a).unwrap();
    d.look();
    let (names, texts) = copies(&d);
    assert_eq!((names.len(), texts.contains("The first one")), (1, false));
    for file in files(&d) {
        let raw = fs::read(file).unwrap();
        assert!(!raw.windows(13).any(|w| w == b"The first one"), "a removed text is still there");
    }
    old(&d, "b.md", "Another text!!");
    assert_eq!(said(&mut d), "Another text!!");
    assert!(copies(&d).1.contains("Another text!!"));
    fs::remove_dir_all(d.notes("shop")).unwrap();
    d.look();
    assert_eq!(copies(&d).0.len(), 0);
}
#[test]
fn a_new_file_is_copied_later() {
    let mut d = Desk::new("young");
    let a = d.put(d.notes("shop").join("a.md"), &note("a", "project", "one"));
    assert_eq!(said(&mut d), "one");
    assert_eq!(copies(&d).0.len(), 0);
    // The same size and the same time, as when a program writes twice within one tick of the clock.
    let at = fs::metadata(&a).unwrap().modified().unwrap();
    fs::write(&a, note("a", "project", "two")).unwrap();
    fs::OpenOptions::new().write(true).open(&a).unwrap().set_modified(at).unwrap();
    assert_eq!(said(&mut d), "two");
}
#[test]
fn a_broken_copy_is_made_again() {
    let mut d = Desk::new("broken");
    old(&d, "a.md", "What counts");
    assert_eq!(said(&mut d), "What counts");
    let file = files(&d).remove(0);
    fs::write(&file, "this is no database at all".repeat(400)).unwrap();
    assert_eq!(said(&mut d), "What counts");
    assert_eq!(copies(&d).0, ["a.md"]);
    Connection::open(&file).unwrap().execute_batch("PRAGMA user_version = 999").unwrap();
    assert_eq!(said(&mut d), "What counts");
    assert_eq!(copies(&d).0, ["a.md"]);
}
#[test]
fn it_works_without_any_copy() {
    let mut d = Desk::new("nowhere");
    d.put("kept/index", "a file where the folder should be");
    old(&d, "a.md", "What counts");
    assert_eq!(said(&mut d), "What counts");
    // Another program has the file for itself.
    fs::remove_file(d.base.join("kept/index")).unwrap();
    assert_eq!(said(&mut d), "What counts");
    let db = Connection::open(files(&d).remove(0)).unwrap();
    db.execute_batch("BEGIN EXCLUSIVE").unwrap();
    assert_eq!(said(&mut d), "What counts");
}
#[test]
fn a_change_that_keeps_the_time_is_noticed() {
    let mut d = Desk::new("renew");
    let a = old(&d, "a.md", "one");
    assert_eq!(said(&mut d), "one");
    let at = fs::metadata(&a).unwrap().modified().unwrap();
    fs::write(&a, note("a", "project", "two")).unwrap();
    fs::OpenOptions::new().write(true).open(&a).unwrap().set_modified(at).unwrap();
    d.index.renew([a.as_path()].into_iter());
    let card = d.one("shop");
    assert_eq!(d.index.full(&card.id).unwrap().text, "two");
    assert_eq!(said(&mut d), "two");
}
#[test]
fn answers_are_the_same_after_a_rest() {
    let mut d = Desk::new("rest");
    let list = "- [Way one](a.md) — see it\n- [Way two](b.md) — or this\n";
    d.put(d.notes("shop").join("MEMORY.md"), list);
    old(&d, "a.md", "Leads to [[b]] and [[missing]].");
    old(&d, "b.md", "Second");
    d.put("codex/AGENTS.md", "Use pnpm.\n");
    d.look();
    let id = d.cards("shop")[0].id.clone();
    let all = |d: &mut Desk| {
        let i = &mut d.index;
        let page = serde_json::to_value(i.page("shop")).unwrap();
        let home = serde_json::to_value(i.home()).unwrap();
        let full = serde_json::to_value(i.full(&id)).unwrap();
        let known = serde_json::to_value(i.known("shop", Some(Client::Codex), 4800)).unwrap();
        json!([page, home, full, known, serde_json::to_value(i.find("second", 9, None)).unwrap()])
    };
    let before = all(&mut d);
    assert_eq!(before[4]["total"], 1);
    d.index.rest();
    assert!(d.index.cards.is_empty() && d.index.items.is_empty());
    let (at, rev) = (d.at.clone(), d.index.rev.clone());
    d.index.forget();
    d.index.glance(&at);
    // Nothing is new, and nothing was read for that.
    assert_eq!((d.index.rev == rev, d.index.cards.len()), (true, 0));
    d.index.wake();
    assert_eq!(all(&mut d), before);
}
#[test]
fn a_glance_sees_what_is_new() {
    let mut d = Desk::new("glance");
    old(&d, "a.md", "one");
    d.look();
    let (at, rev) = (d.at.clone(), d.index.rev.clone());
    for rests in [false, true] {
        if rests {
            d.index.rest();
        }
        let (name, text) = if rests { ("c.md", "three") } else { ("b.md", "two") };
        old(&d, name, text);
        d.index.forget();
        d.index.glance(&at);
        assert_ne!(d.index.rev, rev);
        d.index.wake();
        assert_eq!(d.index.cards.len(), if rests { 3 } else { 2 });
    }
}
#[test]
fn a_few_notes_leave_no_copy() {
    let d = Desk::new("few");
    old(&d, "a.md", "one");
    let dir = d.notes("shop");
    let all = crate::files::listing(&dir, true, 2);
    let (few, many) = (Texts::new(&d.at.kept, false), Texts::new(&d.at.kept, true));
    let one = [(PathBuf::from("a.md"), all[0].at)];
    let read = |texts: &Texts| {
        let text = texts.read(&dir, &all).remove(0).unwrap();
        assert_eq!(texts.some(&dir, &one), [text.clone()]);
        text
    };
    let text = read(&few);
    assert!(!d.base.join("kept/index").exists());
    assert_eq!(read(&many), text);
    assert_eq!(copies(&d).0, ["a.md"]);
    // A large folder keeps its copies, also when there are only a few notes in total.
    few.only([(dir.as_path(), 129)].into_iter());
    assert_eq!(files(&d).len(), 1);
    // There were many before, and now there are only a few.
    few.only([(dir.as_path(), 1)].into_iter());
    assert_eq!(files(&d).len(), 0);
}
#[test]
fn a_large_folder_always_has_copies() {
    let d = Desk::new("large");
    for i in 0..129 {
        old(&d, &format!("n{i}.md"), "one");
    }
    let dir = d.notes("shop");
    let texts = Texts::new(&d.at.kept, false);
    assert_eq!(texts.read(&dir, &crate::files::listing(&dir, true, 2)).len(), 129);
    assert_eq!(copies(&d).0.len(), 129);
}
