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
    // Everybody knows both, and the page still says who wrote which, also without a signature.
    let from = |d: &Desk, title: &str| {
        d.index.cards.iter().find(|c| c.title.starts_with(title)).unwrap().from
    };
    assert_eq!(from(&d, "Deploy"), Some(Client::Codex));
    assert_eq!(from(&d, "Package manager"), Some(Client::Claude));
    // The page leads to the session of the client that has it.
    let full = d.index.full(done.id.as_deref().unwrap()).unwrap();
    assert_eq!(full.session, Some((Client::Codex, "s-9".into())));
    d.restore(&done).unwrap();
    assert_eq!(all(&dir).len(), 2);
    d.save(new("shop", "Ask before a release.", &EVERY)).unwrap();
    assert_eq!(from(&d, "Ask before"), None);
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
fn a_session_finds_the_best_note_with_any_of_its_words() {
    let mut d = shared("best");
    let dir = d.notes("shop");
    d.put(dir.join("friday.md"), &note("friday", "feedback", "Never release on a Friday."));
    d.put(dir.join("tests.md"), &note("tests", "project", "Run them before each release."));
    d.put(dir.join("colors.md"), &note("colors", "project", "Every one is a variable."));
    d.look();
    let found = |words: &str| {
        let found = d.index.search("shop", words, 9).unwrap();
        found.lines.iter().map(|l| l.split(' ').nth(1).unwrap().to_owned()).collect::<Vec<_>>()
    };
    assert_eq!(found("releasing fridays weekend"), ["friday", "tests"]);
    assert_eq!(found("deploy"), [""; 0]);
    // Words that nobody would write into the text lead to it, too.
    let words = " deploy, Âm thanh;deploy ,\nship  it ";
    let mut save = |search: Option<&str>, text: &str| {
        let n = d.index.noted("shop", "friday").unwrap();
        let (id, search) = (Some(n.id), search.map(str::to_owned));
        let q = Save { id, search, kind: n.kind, ..by(Client::Codex, &n.title, text) };
        let done = d.save(q).unwrap();
        (done, d.get(dir.join("friday.md")), d.index.noted("shop", "friday").unwrap())
    };
    let old = "Never release on a Friday.";
    let (done, text, n) = save(Some(words), old);
    assert_eq!(n.search.as_deref(), Some("deploy, Âm thanh, ship it"));
    assert!(text.contains("\nsearch: deploy, Âm thanh, ship it\nmetadata:\n"), "{text}");
    assert!(!text.contains("modified"), "the note says what it said before: {text}");
    // They stay with another text, and go when nobody wants them.
    let (_, text, _) = save(None, "Never release on a Friday or a Sunday.");
    assert!(
        text.contains("\nsearch: deploy") && text.contains("Sunday") && text.contains("modified")
    );
    let (_, text, n) = save(Some(""), old);
    assert!(!text.contains("search:") && n.search.as_deref() == Some(""), "{text}");
    save(Some("deploy"), old);
    assert_eq!(d.index.search("shop", "deployment", 9).unwrap().lines.len(), 1);
    assert_eq!(d.index.find("deploy", 9, Some("shop")).total, 1);
    assert!(done.token.is_some());
}
#[test]
fn other_search_words_are_no_news() {
    let mut d = shared("words");
    let dir = d.notes("shop");
    let file = d.put(dir.join("a.md"), &note("a", "project", "The build is slow."));
    let time = std::time::SystemTime::now() - std::time::Duration::from_secs(90 * 86_400);
    fs::File::options().write(true).open(&file).unwrap().set_modified(time).unwrap();
    let card = d.one("shop");
    let before = d.get(&file);
    let q = |search: &str| Save {
        id: Some(card.id.clone()),
        seen: None,
        title: Some(card.title.clone()),
        kind: card.kind,
        search: Some(search.into()),
        ..new("shop", "The build is slow.", &EVERY)
    };
    for words in ["fast", "slow", "slow, fast"] {
        let done = d.save(q(words)).unwrap();
        let now = d.one("shop");
        assert_eq!((now.at, &now.mark), (card.at, &card.mark), "{words}");
        assert_eq!(d.index.full(&now.id).unwrap().search.as_deref(), Some(words));
        d.restore(&done).unwrap();
        assert_eq!((d.get(&file), d.one("shop").at), (before.clone(), card.at));
    }
    // A text without a head has no place for them.
    d.put(dir.join("a.md"), "Only a text.\n");
    let card = d.one("shop");
    assert_eq!(d.index.full(&card.id).unwrap().search, None);
}
#[test]
fn search_words_go_along_to_another_place() {
    let mut d = Desk::new("along");
    let root = d.base.join("other").to_string_lossy().into_owned();
    let (id, base) = ("other".to_owned(), root.clone());
    d.at.projects.push(Project { id, base, root, ..Default::default() });
    let text = note("a", "project", "The build is slow.");
    let text = text.replace("\nmetadata:", "\nsearch: fast\nmetadata:");
    let file = d.put(d.notes("shop").join("a.md"), &text);
    let card = d.one("shop");
    let done = d
        .save(Save {
            id: Some(card.id.clone()),
            title: Some(card.title.clone()),
            kind: card.kind,
            ..new("other", "The build is slow.", &[Client::Claude])
        })
        .unwrap();
    assert!(!file.exists());
    let moved = d.one("other");
    assert_eq!(d.index.full(&moved.id).unwrap().search.as_deref(), Some("fast"));
    d.restore(&done).unwrap();
    assert_eq!(d.get(&file), text);
}
#[test]
fn a_page_says_which_ones_only_come_close() {
    let mut d = shared("close");
    let dir = d.notes("shop");
    let friday =
        d.put(dir.join("friday.md"), &note("friday", "feedback", "Never release on a Friday."));
    // These close matches have the same score. Give Friday an older timestamp for the tie.
    let earlier = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
    fs::File::options().write(true).open(friday).unwrap().set_modified(earlier).unwrap();
    d.put(dir.join("tests.md"), &note("tests", "project", "Run them before each release."));
    d.put(dir.join("colors.md"), &note("colors", "project", "Every one is a variable."));
    d.look();
    let found = |words: &str, count: usize| {
        let hits = d.index.find(words, count, Some("shop"));
        let list: Vec<(String, bool)> =
            hits.list.iter().map(|h| (h.card.title.to_lowercase(), h.near)).collect();
        (hits.total, list)
    };
    let of = |all: &[(&str, bool)]| -> Vec<(String, bool)> {
        all.iter().map(|(name, near)| (name.to_string(), *near)).collect()
    };
    assert_eq!(found("friday rele", 9), (1, of(&[("friday", false), ("tests", true)])));
    assert_eq!(found("friday rele", 1), (1, of(&[("friday", false)])));
    assert_eq!(found("releases", 9), (0, of(&[("tests", true), ("friday", true)])));
    assert_eq!(found("weather", 9), (0, vec![]));
}
#[test]
fn a_question_about_one_project_does_not_read_the_others() {
    let mut d = shared("one");
    // Another one that shares, one inside of the first, and a folder that is no project.
    for (id, share) in [("blog", true), ("shop/inner", false)] {
        fs::create_dir_all(d.base.join(id).join(".git")).unwrap();
        let root = d.base.join(id).to_string_lossy().into_owned();
        let id = id.replace('/', "-");
        d.at.projects.push(Project { id, base: root.clone(), root, share, ..Default::default() });
    }
    d.know("other");
    for (dir, name) in
        [("shop", "a"), ("shop", "b"), ("blog", "c"), ("shop/inner", "d"), ("other", "e")]
    {
        let text = format!("What {name} says, see [[a]] and [[c]].");
        d.put(d.notes(dir).join(format!("{name}.md")), &note(name, "project", &text));
    }
    d.put(d.notes("shop").join("MEMORY.md"), "- [First](a.md) — a hook\n");
    d.put("kept/projects/shop/own.md", &note("own", "user", "What own says."));
    d.put("shop/.claude/agent-memory/helper/x.md", &note("x", "project", "What x says."));
    d.put("claude/rules/r.md", "# A rule\n\nWhat it says.\n");
    d.put("codex/AGENTS.md", "What everybody has to know.\n");
    let of = |id: &str| d.base.join(id).to_string_lossy().into_owned();
    let group = |name: &str, dir: String| {
        format!("# Task Group: {name}\nscope: About {name}\napplies_to: cwd={dir}; reuse\n\n## Tips\n- What {name} says.\n")
    };
    let book = group("Builds", of("shop"))
        + &group("Texts", of("blog"))
        + &group("Deep", of("shop/inner"));
    d.put("codex/memories/MEMORY.md", &book);
    d.set("codexOn", true);
    d.at.told.push(Told {
        agent: "blog".into(),
        id: "t".into(),
        title: None,
        text: "What the app says.".into(),
        kind: Kind::Project,
        clients: EVERY.to_vec(),
        at: 1,
    });
    let answers = |i: &Index, place: &str| {
        let mut all =
            vec![json!(i.search(place, "what says", 99)), json!(i.known(place, None, 9000))];
        all.extend(EVERY.map(|c| json!(i.known(place, Some(c), 9000))));
        let known = i.known(place, None, 9000).map(|k| k.lines).unwrap_or_default();
        let names = known.iter().map(|l| l.split(' ').nth(1).unwrap());
        all.extend(names.map(|name| json!(i.noted(place, name))));
        all
    };
    d.look();
    let roots: Vec<_> = d.at.projects.iter().map(|p| (p.id.clone(), p.root.clone())).collect();
    let mut counts = vec![];
    for id in ["shop", "blog", "shop-inner"] {
        let full = answers(&d.index, id);
        let mut at = d.at.clone();
        at.projects.retain(|p| p.id == id);
        at.told.retain(|t| t.agent == id);
        at.roots = roots.clone();
        let mut one = Index::default();
        one.read(&at);
        assert_eq!(answers(&one, id), full, "{id}");
        counts.push((full.len(), one.cards.len()));
    }
    assert_eq!(counts, [(9, 4), (7, 3), (5, 2)]);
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
