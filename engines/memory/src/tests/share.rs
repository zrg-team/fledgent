//! One memory for all clients of a project.
use super::*;

fn shared(name: &str) -> Desk {
    let mut d = Desk::new(name);
    d.at.projects[0].share = true;
    d
}
fn lines(d: &mut Desk, client: Option<Client>) -> Vec<String> {
    d.look();
    d.index.known("shop", client, 6000).unwrap().lines
}
fn set(d: &mut Desk, name: &str, value: Value) {
    d.at.clients.insert(name.into(), value);
}
/// What a session of this client saves.
fn by(client: Client, title: &str, text: &str) -> Save {
    let title = Some(title.to_owned());
    let session = Some("s-9".to_owned());
    Save { title, by: Some(client), session, ..new("shop", text, &EVERY) }
}

#[test]
fn a_note_of_one_client_is_known_to_all() {
    let mut d = shared("share");
    let dir = d.notes("shop");
    d.put(dir.join("use-pnpm.md"), &note("use-pnpm", "feedback", "Use pnpm, never npm."));
    d.put(dir.join("MEMORY.md"), "- [Package manager](use-pnpm.md) — pnpm, never npm\n");
    let card = d.one("shop");
    assert_eq!(card.clients, EVERY);
    let day = crate::text::day(card.at);
    let line = format!("- use-pnpm — Package manager: pnpm, never npm ({day})");
    assert_eq!(lines(&mut d, Some(Client::Codex)), [line.clone()]);
    assert_eq!(lines(&mut d, Some(Client::Opencode)), [line.clone()]);
    // Claude Code starts with its own list. The user sees everything.
    assert!(lines(&mut d, Some(Client::Claude)).is_empty());
    assert_eq!(lines(&mut d, None), [line]);
    // A new one goes to the same folder, once.
    let done = d.save(by(Client::Codex, "Deploy", "Deploys go through main.")).unwrap();
    assert_eq!(all(&dir).len(), 3);
    let text = d.get(dir.join("deploy.md"));
    assert!(text.contains("  by: codex\n  originSessionId: s-9\n"), "{text}");
    assert!(d.get(dir.join("MEMORY.md")).contains("- [Deploy](deploy.md) — Deploys go through"));
    let n = d.index.noted("shop", "deploy").unwrap();
    assert_eq!((n.by, n.session.as_deref()), (Some(Client::Codex), Some("s-9")));
    // The page leads to the session of the client that has it.
    let full = d.index.full(done.id.as_deref().unwrap()).unwrap();
    assert_eq!(full.session, Some((Client::Codex, "s-9".into())));
    d.restore(&done).unwrap();
    assert_eq!(all(&dir).len(), 2);
}
#[test]
fn nothing_is_shared_before_the_user_wants_it() {
    let mut d = Desk::new("alone");
    d.put(d.notes("shop").join("a.md"), &note("a", "user", "One."));
    assert_eq!(d.one("shop").clients, [Client::Claude]);
    assert!(d.index.known("shop", None, 6000).is_none());
    assert!(d.index.search("shop", "one", 9).is_none());
    assert!(d.index.noted("shop", "a").is_none());
    // One project that shares says nothing about another folder.
    d.at.projects[0].share = true;
    d.know("other");
    d.put(d.notes("other").join("b.md"), &note("b", "user", "Two."));
    d.look();
    let other = d.index.cards.iter().find(|c| c.place != "shop").unwrap().clone();
    assert_eq!(other.clients, [Client::Claude]);
    assert!(d.index.known(&other.place, None, 6000).is_none());
}
#[test]
fn without_the_notes_of_claude_code_there_is_a_folder_of_its_own() {
    for case in ["missing", "off", "here", "one"] {
        let mut d = shared(&format!("own-{case}"));
        match case {
            "missing" => fs::remove_dir_all(d.base.join("claude")).unwrap(),
            "off" => set(&mut d, "claudeOn", json!(false)),
            "here" => _ = d.at.projects[0].own.insert("off".into(), json!(true)),
            _ => {
                let dir = json!(d.base.join("notes"));
                set(&mut d, "claudeDir", dir);
            }
        }
        d.save(by(Client::Opencode, "Ports", "The server uses 4000.")).unwrap();
        let own = d.base.join("kept/projects/shop");
        assert_eq!(all(&own).len(), 2, "{case}");
        assert!(!d.base.join("claude/projects").exists(), "{case}");
        // Now it is told to Claude Code as well.
        for client in EVERY {
            assert_eq!(lines(&mut d, Some(client)).len(), 1, "{case}");
        }
        // It comes later, or is turned on. New ones go to its folder, and the old ones still count.
        fs::create_dir_all(d.base.join("claude")).unwrap();
        set(&mut d, "claudeOn", json!(true));
        set(&mut d, "claudeDir", Value::Null);
        d.at.projects[0].own.clear();
        d.save(by(Client::Codex, "Ports", "The tests use 4001.")).unwrap();
        assert_eq!((all(&own).len(), all(&d.notes("shop")).len()), (2, 2), "{case}");
        let claude = lines(&mut d, Some(Client::Claude));
        assert!(matches!(&claude[..], [one] if one.contains("4000")), "{claude:?}");
        // Both have the same name, and each can be read.
        let codex = lines(&mut d, Some(Client::Codex));
        let names: Vec<&str> = codex.iter().map(|l| l.split(' ').nth(1).unwrap()).collect();
        let text = |name: &str| d.index.noted("shop", name).unwrap().text;
        let mut texts = [text(names[0]), text(names[1])];
        texts.sort();
        assert_eq!(texts, ["The server uses 4000.", "The tests use 4001."], "{case}");
    }
}
#[test]
fn the_most_useful_come_first_and_the_rest_is_counted() {
    let mut d = shared("order");
    let dir = d.notes("shop");
    let at = |name: &str, hours: u64| {
        let file = fs::File::options().write(true).open(dir.join(name)).unwrap();
        let time = std::time::SystemTime::now() - std::time::Duration::from_secs(hours * 3600);
        file.set_modified(time).unwrap();
    };
    d.put(dir.join("new.md"), &note("new", "project", "The newest, about nothing else."));
    d.put(dir.join("old.md"), &note("old", "project", "Leads to [[hub]]."));
    d.put(dir.join("hub.md"), &note("hub", "reference", "Others lead here."));
    d.put(dir.join("way.md"), &note("way", "feedback", "How to work."));
    for (name, hours) in [("new.md", 1), ("old.md", 2), ("hub.md", 90), ("way.md", 99)] {
        at(name, hours);
    }
    let names = |k: &[String]| -> Vec<String> {
        k.iter().map(|l| l.split(' ').nth(1).unwrap().to_owned()).collect()
    };
    assert_eq!(names(&lines(&mut d, Some(Client::Codex))), ["way", "hub", "new", "old"]);
    let all = d.index.known("shop", Some(Client::Codex), 6000).unwrap();
    let room = all.lines[..2].iter().map(|l| l.chars().count() + 1).sum::<usize>();
    let some = d.index.known("shop", Some(Client::Codex), room).unwrap();
    assert_eq!((names(&some.lines), some.more), (vec!["way".into(), "hub".into()], 2));
    let none = d.index.known("shop", Some(Client::Codex), room - 1).unwrap();
    assert_eq!((none.lines.len(), none.more), (1, 3));
    // Every line has an end, however long the note is about itself.
    d.put(dir.join("long.md"), &note("long", "user", &"word ".repeat(900)));
    assert!(lines(&mut d, None).iter().all(|l| l.chars().count() <= 120 && !l.contains('\n')));
    // One note says where it leads and what leads to it.
    let hub = d.index.noted("shop", "Hub.md").unwrap_or_else(|| panic!("no name"));
    assert_eq!((hub.links.len(), &hub.back[..]), (0, &["old".to_owned()][..]));
}
#[test]
fn a_session_finds_changes_and_removes_a_note() {
    let mut d = shared("change");
    let dir = d.notes("shop");
    d.put(dir.join("a.md"), &note("a", "project", "The build needs the old compiler."));
    d.put(dir.join("b.md"), &note("b", "project", "Nothing about it."));
    d.look();
    let found = d.index.search("shop", "compiler build", 5).unwrap();
    assert_eq!((found.lines.len(), found.more), (1, 0));
    assert!(found.lines[0].starts_with("- a — The build needs"), "{found:?}");
    assert_eq!(d.index.search("shop", "it", 0).unwrap().more, 1);
    let n = d.index.noted("shop", "a").unwrap();
    let change = |seen: &str, text: &str| Save {
        id: Some(n.id.clone()),
        seen: Some(seen.to_owned()),
        kind: n.kind,
        ..by(Client::Codex, &n.title, text)
    };
    let done = d.save(change(&n.seen, "The build needs the new compiler.")).unwrap();
    // Who wrote it first and in which session stays.
    let text = d.get(dir.join("a.md"));
    assert!(text.contains("new compiler") && text.contains("originSessionId: s-1"), "{text}");
    // Somebody else was faster.
    assert_eq!(d.save(change(&n.seen, "Other")).unwrap_err(), "changed");
    d.restore(&done).unwrap();
    let n = d.index.noted("shop", "a").unwrap();
    assert!(n.text.contains("old compiler"));
    let gone = d.index.remove(&n.id, Some(&n.seen)).unwrap();
    d.look();
    assert!(d.index.noted("shop", "a").is_none());
    d.restore(&gone).unwrap();
    assert!(d.index.noted("shop", "a").is_some());
}
#[test]
fn no_key_gets_to_a_session_or_from_it() {
    let mut d = shared("keys");
    let (dir, key) = (d.notes("shop"), "ghp_0123456789abcdefghijABCDEFGHIJ012345");
    let head = format!("---\nname: k\ndescription: \"The key is {key}\"\n---\n\nUse {key} here.\n");
    d.put(dir.join("k.md"), &head);
    d.look();
    let all = lines(&mut d, Some(Client::Codex)).join("\n");
    let found = d.index.search("shop", "use", 5).unwrap().lines.join("\n");
    let n = d.index.noted("shop", "k").unwrap();
    assert!(![&*all, &*found, &*n.text, &*n.title].iter().any(|t| t.contains("ghp_")), "{all}");
    assert!(all.contains("[SECRET]") && n.text == "Use [SECRET] here." && n.hidden);
    for (title, text) in [("Key", format!("It is {key}")), (key, "Text".to_owned())] {
        assert_eq!(d.save(by(Client::Codex, title, &text)).unwrap_err(), "secret");
    }
    // The user decides alone what they write down.
    d.save(new("shop", &format!("It is {key}"), &EVERY)).unwrap();
}
#[test]
fn a_note_cannot_have_the_name_of_a_command() {
    let mut d = shared("names");
    for name in ["Find", "Add", "Change", "Remove", "Memory"] {
        d.save(by(Client::Codex, name, &format!("About {name}."))).unwrap();
        let own = format!("{}-note", name.to_lowercase());
        assert_eq!(d.index.noted("shop", &own).unwrap().text, format!("About {name}."));
    }
}
#[test]
fn what_codex_noted_itself_is_told_to_the_others() {
    let mut d = shared("notebook");
    set(&mut d, "codexOn", json!(true));
    let root = d.at.projects[0].root.clone();
    let book = format!("# Task Group: Releases\nscope: How releases work\napplies_to: cwd={root}; reuse\n\n## Tips\n- Tag first.\n");
    d.put("codex/memories/MEMORY.md", &book);
    assert!(lines(&mut d, Some(Client::Codex)).is_empty());
    let claude = lines(&mut d, Some(Client::Claude));
    assert!(claude[0].starts_with("- codex/releases — How releases work"), "{claude:?}");
    let n = d.index.noted("shop", "codex/releases").unwrap();
    assert!(n.text.contains("Tag first") && !n.edits && n.by == Some(Client::Codex));
    // It belongs to Codex, so nobody else changes it.
    let q = Save { id: Some(n.id), ..by(Client::Claude, "Releases", "Other") };
    assert_eq!(d.save(q).unwrap_err(), "fixed");
}
#[test]
fn a_session_cannot_lead_the_shared_folder_elsewhere() {
    let mut d = shared("path");
    set(&mut d, "claudeOn", json!(false));
    d.at.projects[0].id = "../../out".into();
    d.look();
    let place = d.index.place("../../out").unwrap().clone();
    assert_eq!(d.index.base(&place), None);
}
#[test]
fn what_fledgent_told_becomes_notes() {
    let mut d = Desk::new("adopt");
    set(&mut d, "claudeOn", json!(false));
    d.save(Save { title: Some("Tests".into()), ..new("shop", "Run them with make.", &EVERY) })
        .unwrap();
    d.save(new("shop", "Never push on Friday.", &BOTH)).unwrap();
    d.save(new("shop", "There already.", &BOTH)).unwrap();
    let before = d.at.told.clone();
    assert_eq!(before.len(), 3);
    // It has to be shared first.
    assert_eq!(d.index.adopt("shop").unwrap_err(), "noway");
    d.at.projects[0].share = true;
    let own = d.base.join("kept/projects/shop");
    d.put(own.join("there.md"), &note("there", "feedback", "There already."));
    d.look();
    let files = all(&own);
    let done = d.index.adopt("shop");
    let done = d.done(done).unwrap();
    assert!(d.at.told.is_empty());
    let cards = d.cards("shop");
    assert!(cards.iter().all(|c| c.hows == [How::Note] && c.clients == EVERY), "{cards:?}");
    let mut titles: Vec<&str> = cards.iter().map(|c| &*c.title).collect();
    titles.sort_unstable();
    assert_eq!(titles, ["Never push on Friday", "Tests", "There"]);
    assert_eq!(cards.iter().filter(|c| c.mine).count(), 2);
    // A second time there is nothing to do, and all of it can be taken back.
    assert_eq!(d.index.adopt("shop").unwrap().token, None);
    d.restore(&done).unwrap();
    let mut told = d.at.told.clone();
    told.sort_by_key(|t| before.iter().position(|b| b.id == t.id));
    assert_eq!((told, all(&own)), (before, files));
}
