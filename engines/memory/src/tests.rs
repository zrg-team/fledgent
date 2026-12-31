//! Whole questions and answers, with made-up homes.
mod search;
mod share;
mod team;
mod texts;
mod tidy;

use crate::{
    model::{Card, Done, How, Kind, Project, Reach, Save, Told, Way, Where},
    places::ALL,
    state::Index,
};
use fledgent_clients::Client;
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
};

const BOTH: [Client; 2] = [Client::Claude, Client::Codex];
const EVERY: [Client; 3] = [Client::Claude, Client::Codex, Client::Opencode];

/// A computer with one project of Fledgent, `shop`, and a folder that is none, `other`.
struct Desk {
    base: PathBuf,
    at: Where,
    index: Index,
}
impl Desk {
    fn new(name: &str) -> Self {
        let base = std::env::temp_dir().join(format!("fl-memory-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        for dir in ["shop/.git", "other/.git", "claude", "codex", "opencode", "kept"] {
            fs::create_dir_all(base.join(dir)).unwrap();
        }
        let base = PathBuf::from(crate::files::shown(&fs::canonicalize(&base).unwrap()));
        let root = base.join("shop").to_string_lossy().into_owned();
        let at = Where {
            home: base.to_string_lossy().into_owned(),
            projects: vec![Project {
                id: "shop".into(),
                root: root.clone(),
                base: root,
                ..Default::default()
            }],
            kept: base.join("kept"),
            clients: json!({
                "claude": base.join("claude"),
                "claudeState": base.join("claude.json"),
                "claudeOn": true,
                "claudeDir": null,
                "codex": base.join("codex"),
                "codexDir": base.join("codex/memories"),
                "codexOn": false,
                "opencode": base.join("opencode"),
                "opencodeClaude": base.join("claude/CLAUDE.md"),
            })
            .as_object()
            .unwrap()
            .clone(),
            ..Default::default()
        };
        Desk { base, at, index: Index::default() }
    }
    fn put(&self, path: impl AsRef<Path>, text: &str) -> PathBuf {
        let path = self.base.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, text).unwrap();
        path
    }
    fn get(&self, path: impl AsRef<Path>) -> String {
        fs::read_to_string(self.base.join(path)).unwrap_or_default()
    }
    /// The notes of Claude Code about a folder of this desk.
    fn notes(&self, dir: &str) -> PathBuf {
        let sign = |c: char| if c.is_ascii_alphanumeric() { c } else { '-' };
        let name = self.base.join(dir).to_string_lossy().chars().map(sign).collect::<String>();
        self.base.join("claude/projects").join(name).join("memory")
    }
    /// What the app says about a client.
    fn set(&mut self, key: &str, value: impl Into<Value>) {
        self.at.clients.insert(key.into(), value.into());
    }
    /// Claude Code was in this folder before.
    fn know(&self, dir: &str) {
        let dir = self.base.join(dir).to_string_lossy().into_owned();
        self.put("claude.json", &serde_json::json!({ "projects": { dir: {} } }).to_string());
    }
    fn look(&mut self) {
        self.index.forget();
        let at = self.at.clone();
        self.index.read(&at);
    }
    fn cards(&mut self, place: &str) -> Vec<Card> {
        self.look();
        self.index.cards.iter().filter(|c| c.place == place).cloned().collect()
    }
    fn one(&mut self, place: &str) -> Card {
        let all = self.cards(place);
        assert_eq!(all.len(), 1, "{all:?}");
        all.into_iter().next().unwrap()
    }
    /// Does for Fledgent what it has to do itself after a change.
    fn done(&mut self, done: Result<Done, String>) -> Result<Done, String> {
        let done = done?;
        let gone = |t: &Told| {
            done.untell.iter().any(|(_, id)| *id == t.id) || done.tell.iter().any(|n| n.id == t.id)
        };
        self.at.told.retain(|t| !gone(t));
        self.at.told.extend(done.tell.iter().cloned());
        self.look();
        Ok(done)
    }
    fn save(&mut self, q: Save) -> Result<Done, String> {
        self.look();
        let done = self.index.save(&q);
        self.done(done)
    }
    fn restore(&mut self, done: &Done) -> Result<Done, String> {
        self.look();
        let done = self.index.restore(done.token.as_deref().unwrap());
        self.done(done)
    }
}
impl Drop for Desk {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.base);
    }
}
fn new(place: &str, text: &str, clients: &[Client]) -> Save {
    Save {
        id: None,
        seen: None,
        place: place.into(),
        kind: Kind::Feedback,
        title: None,
        text: text.into(),
        clients: clients.to_vec(),
        by: None,
        session: None,
        search: None,
    }
}
/// Every file below a folder with its text, to see that nothing is left of a change.
fn all(dir: &Path) -> Vec<(PathBuf, String)> {
    let mut out: Vec<_> = crate::files::markdown(dir, true, 9)
        .into_iter()
        .map(|(p, _)| (p.clone(), fs::read_to_string(p).unwrap()))
        .collect();
    out.sort();
    out
}
fn note(name: &str, kind: &str, body: &str) -> String {
    format!("---\nname: {name}\ndescription: \"About {name}\"\nmetadata:\n  node_type: memory\n  type: {kind}\n  originSessionId: s-1\n---\n\n{body}\n")
}

#[test]
fn notes_belong_to_projects_and_folders() {
    let mut d = Desk::new("places");
    let shop = d.notes("shop");
    d.put(shop.join("a.md"), &note("a", "user", "See [[b]] and [the c](c.md), [[nowhere]]."));
    d.put(shop.join("b.md"), &note("b", "project", "Text of b"));
    d.put(shop.join("c.md"), &note("c", "reference", "Text of c"));
    d.put(shop.join("d.md"), &note("d", "feedback", "Alone"));
    d.put(shop.join("MEMORY.md"), "- [First note](a.md) — hook\n");
    d.put(d.notes("other").join("x.md"), &note("x", "project", "Of the other one"));
    d.know("other");
    d.put("claude/projects/Q--long-gone/memory/z.md", "no head at all");
    d.put(d.notes("was-here").join("w.md"), &note("w", "project", "Of one that is gone"));
    d.put("claude/projects/Q--nothing/memory/.keep", "");
    d.look();

    let home = d.index.home();
    assert_eq!(home.total, 7);
    let names: Vec<_> = home.places.iter().map(|p| (&*p.name, p.count, p.there)).collect();
    assert_eq!(names.len(), 4, "{names:?}");
    assert!(names.contains(&("shop", 4, true)) && names.contains(&("other", 1, true)));
    assert!(names.contains(&("long-gone", 1, false)), "{names:?}");
    let gone = home.places.iter().find(|p| p.name == "was-here").unwrap();
    assert_eq!((gone.near.as_deref(), &gone.folder), (Some(&*d.at.home), &None));
    let place = home.places.iter().find(|p| p.name == "shop").unwrap();
    assert_eq!((place.agent.as_deref(), place.dots.len(), place.wires.len()), (Some("shop"), 4, 2));
    assert_eq!(place.kinds[&Kind::User], 1);
    let claude = &home.clients[0];
    assert_eq!((claude.count, claude.places, claude.there), (7, 4, true));

    let page = d.index.page("shop").unwrap();
    let find = |name: &str| page.list.iter().find(|c| c.text.contains(name)).unwrap();
    assert_eq!(find("About a").title, "First note");
    assert_eq!(find("About a").reach, Some(Reach::Start));
    assert_eq!(find("About b").reach, Some(Reach::Linked));
    assert_eq!(find("About d").reach, Some(Reach::Lost));
    assert_eq!(page.links.len(), 2);
    assert_eq!(page.start.as_ref().map(|s| s.lines), Some(1));

    let id = find("About a").id.clone();
    let full = d.index.full(&id).unwrap();
    assert_eq!(full.links.iter().map(|n| &*n.title).collect::<Vec<_>>(), ["B", "C"]);
    assert_eq!(full.links[1].name, "c");
    assert_eq!(full.missing, ["nowhere"]);
    assert_eq!(full.session, Some((Client::Claude, "s-1".into())));
    let b = d.index.full(&full.links[0].id).unwrap();
    assert_eq!(b.back[0].title, "First note");

    assert_eq!(full.place.as_ref().map(|p| &*p.id), Some("shop"));
    assert_eq!(full.ways[&Client::Claude].how, Way::Note);

    // Those with all of the words come first, and a missing word does not hide a close one.
    let hits = d.index.find("ngòai other", 9, None);
    assert_eq!((hits.total, &*hits.list[0].part, hits.list[0].near), (0, "Of the other one", true));
    let hits = d.index.find("OTHER one", 9, None);
    assert_eq!(
        (hits.total, &*hits.list[0].part, hits.list[0].near),
        (1, "Of the other one", false)
    );
    assert_eq!((&*hits.list[1].part, hits.list[1].near), ("Of one that is gone", true));
    assert_eq!(d.index.find("OTHER one", 9, Some("shop")).total, 0);
    assert_eq!(d.index.find("text of", 9, Some("shop")).total, 2);

    let every = d.index.every();
    assert_eq!((every.list.len(), every.links.len(), every.place.id.as_str()), (7, 2, ALL));
    let [from, to] = [every.links[0].0, every.links[0].1].map(|i| every.list[i]);
    assert_eq!((&*from.title, &*from.place, &*to.place), ("First note", "shop", "shop"));
    assert!(every.list.windows(2).all(|two| two[0].at >= two[1].at));
}
#[test]
fn a_lost_note_gets_its_line() {
    let mut d = Desk::new("lost");
    let dir = d.notes("shop");
    d.put(dir.join("a.md"), &note("a", "project", "Prices are in cents."));
    let card = d.one("shop");
    assert_eq!(card.reach, Some(Reach::Lost));
    let same = |card: &Card| Save {
        id: Some(card.id.clone()),
        title: Some(card.title.clone()),
        kind: card.kind,
        ..new("shop", "Prices are in cents.", &[Client::Claude])
    };
    let before = d.get(dir.join("a.md"));
    let done = d.save(same(&card)).unwrap();
    assert_eq!(d.one("shop").reach, Some(Reach::Start));
    assert_eq!(d.get(dir.join("MEMORY.md")), "- [A](a.md) — About a\n");
    assert_eq!(d.get(dir.join("a.md")), before, "the note itself stays as it is");
    assert_eq!(d.save(same(&card)).unwrap_err(), "noway", "there is nothing left to do");
    d.restore(&done).unwrap();
    assert_eq!(d.one("shop").reach, Some(Reach::Lost));
}
#[test]
fn a_project_memory_reaches_every_client() {
    let mut d = Desk::new("project");
    let before = all(&d.base);
    let done = d.save(new("shop", "Always use pnpm here. Never npm.", &EVERY)).unwrap();
    let card = d.one("shop");
    assert_eq!(done.id.as_deref(), Some(&*card.id));
    assert_eq!((&*card.title, card.clients.len()), ("Always use pnpm here", 3));
    assert_eq!(card.hows, [How::Note, How::Told]);
    assert!(card.mine && card.edits);
    let dir = d.notes("shop");
    let file = d.get(dir.join("always-use-pnpm-here.md"));
    assert!(
        file.starts_with(
            "---\nname: always-use-pnpm-here\ndescription: \"Always use pnpm here\"\n"
        ),
        "{file}"
    );
    assert!(
        file.contains("  type: feedback\n  by: user\n")
            && file.ends_with("\n\nAlways use pnpm here. Never npm.\n")
    );
    assert_eq!(
        d.get(dir.join("MEMORY.md")),
        "- [Always use pnpm here](always-use-pnpm-here.md) — Never npm\n"
    );
    assert_eq!(d.at.told[0].clients, [Client::Codex, Client::Opencode]);

    // Another text goes to all of them, and the title follows it.
    let full = d.index.full(&card.id).unwrap();
    let q = Save {
        id: Some(card.id.clone()),
        seen: Some(full.seen),
        title: Some(card.title.clone()),
        ..new("shop", "Always use yarn here.", &BOTH)
    };
    let changed = d.save(q).unwrap();
    let card = d.one("shop");
    assert_eq!((&*card.title, &card.clients[..]), ("Always use yarn here", &BOTH[..]));
    assert_eq!(d.get(dir.join("MEMORY.md")), "- [Always use yarn here](always-use-pnpm-here.md)\n");
    assert_eq!((&*d.at.told[0].text, d.at.told.len()), ("Always use yarn here.", 1));

    // One client less, then none of it.
    let q = Save { id: Some(card.id), ..new("shop", "Always use yarn here.", &[Client::Codex]) };
    let less = d.save(q).unwrap();
    let card = d.one("shop");
    assert_eq!((&card.hows[..], less.id.as_deref()), (&[How::Told][..], Some(&*card.id)));
    assert_eq!(all(&d.base), before);
    let gone = d.index.remove(&card.id, None);
    let gone = d.done(gone).unwrap();
    assert!(d.cards("shop").is_empty() && d.at.told.is_empty());
    let page = d.index.page("shop").unwrap();
    assert_eq!(page.gone.iter().map(|g| &*g.title).collect::<Vec<_>>(), ["Always use yarn here"]);

    // Everything can be taken back, the last change first.
    for (step, clients) in [(&gone, 1), (&less, 2), (&changed, 3)] {
        d.restore(step).unwrap();
        assert_eq!(d.one("shop").clients.len(), clients);
    }
    assert_eq!(d.one("shop").title, "Always use pnpm here");
    d.restore(&done).unwrap();
    assert!(d.cards("shop").is_empty() && d.at.told.is_empty());
    assert_eq!(d.get(dir.join("MEMORY.md")), "");
}
#[test]
fn a_memory_for_all_projects_goes_where_each_client_looks() {
    let mut d = Desk::new("all");
    d.put("codex/AGENTS.md", "# Mine\n\nBe short.\n");
    let q = Save {
        kind: Kind::User,
        title: Some("Language".into()),
        ..new(ALL, "Speaks Vietnamese.", &EVERY)
    };
    let done = d.save(q).unwrap();
    let card = d.one(ALL);
    assert_eq!((&*card.title, card.clients.len(), card.kind), ("Language", 3, Kind::User));
    assert_eq!(card.hows, [How::Rule, How::Entry]);
    assert!(d.get("claude/rules/memory/language.md").contains("title: \"Language\"\n"));
    let text = d.get("codex/AGENTS.md");
    assert!(
        text.starts_with("# Mine\n\nBe short.\n\n<!-- Fledgent memory")
            && text.contains("- **Language**\n  Speaks Vietnamese."),
        "{text}"
    );
    assert!(d.get("opencode/AGENTS.md").contains("### About the user"));
    let files = d.index.page(ALL).unwrap().files;
    assert_eq!(files.iter().map(|f| f.there).collect::<Vec<_>>(), [false, true, true]);

    let gone = d.index.remove(&card.id, None);
    let gone = d.done(gone).unwrap();
    assert_eq!(d.get("codex/AGENTS.md"), "# Mine\n\nBe short.\n");
    assert!(!d.base.join("opencode/AGENTS.md").exists(), "an empty one would hide CLAUDE.md");
    assert!(!d.base.join("claude/rules/memory").exists());
    d.restore(&gone).unwrap();
    assert_eq!(d.one(ALL).hows, [How::Rule, How::Entry]);
    d.restore(&done).unwrap();
    assert!(d.cards(ALL).is_empty());
}
#[test]
fn opencode_keeps_the_claude_file_that_it_reads() {
    let mut d = Desk::new("shared");
    d.put("claude/CLAUDE.md", "Be kind.\n");
    d.look();
    let page = d.index.page(ALL).unwrap();
    assert_eq!(page.ways[&Client::Opencode].how, Way::Shared);
    assert_eq!(page.files[0].clients, [Client::Claude, Client::Opencode]);
    d.save(new(ALL, "Use tabs", &[Client::Opencode])).unwrap();
    let card = d.one(ALL);
    assert_eq!(card.clients, [Client::Claude, Client::Opencode], "both read the same file");
    assert!(!d.base.join("opencode/AGENTS.md").exists());
    let gone = d.index.remove(&card.id, None);
    d.done(gone).unwrap();
    assert_eq!(d.get("claude/CLAUDE.md"), "Be kind.\n");

    // Claude Code does not read the same twice, whoever is added or taken away.
    d.save(new(ALL, "Use tabs", &EVERY)).unwrap();
    let card = d.one(ALL);
    assert_eq!((&card.clients[..], &card.hows[..]), (&EVERY[..], &[How::Entry][..]));
    assert!(!d.base.join("claude/rules").exists());
    let to = |card: &Card, clients: &[Client]| Save {
        id: Some(card.id.clone()),
        title: Some(card.title.clone()),
        ..new(ALL, "Use tabs", clients)
    };
    d.save(to(&card, &BOTH)).unwrap();
    let card = d.one(ALL);
    assert_eq!((&card.clients[..], &card.hows[..]), (&BOTH[..], &[How::Rule, How::Entry][..]));
    assert_eq!(d.get("claude/CLAUDE.md"), "Be kind.\n");
    d.save(to(&card, &EVERY)).unwrap();
    assert_eq!(d.one(ALL).hows, [How::Entry]);
    assert!(!d.base.join("claude/rules/memory").exists());
}
#[test]
fn a_file_that_nobody_else_reads_is_not_shared() {
    let mut d = Desk::new("lent");
    // Claude Code has its folder somewhere else, and OpenCode still reads the file in the usual one.
    let other = d.put("usual/CLAUDE.md", "Be kind.\n");
    d.set("opencodeClaude", other.to_string_lossy().into_owned());
    d.look();
    let ways = d.index.page(ALL).unwrap().ways;
    assert_eq!((ways[&Client::Opencode].how, ways[&Client::Opencode].with), (Way::Entry, None));
    d.save(new(ALL, "Use tabs", &EVERY)).unwrap();
    assert!(d.get("usual/CLAUDE.md").contains("- Use tabs"));
    assert!(d.get("claude/rules/memory/use-tabs.md").contains("Use tabs"));
    assert_eq!(d.one(ALL).hows, [How::Rule, How::Entry]);
}
#[test]
fn only_what_the_app_has_named_is_read() {
    let mut d = Desk::new("unnamed");
    // One folder for the notes about all projects.
    let dir = d.base.join("mine");
    d.put(dir.join("a.md"), &note("a", "user", "Likes tea"));
    d.put(dir.join("MEMORY.md"), "- [A](a.md)\n");
    assert!(d.cards(ALL).is_empty());
    d.set("claudeDir", dir.to_string_lossy().into_owned());
    let card = d.one(ALL);
    assert_eq!((card.hows, card.reach), (vec![How::Note], Some(Reach::Start)));
    let start = d.index.page(ALL).unwrap().start.unwrap();
    assert_eq!((start.client, start.lines), (Client::Claude, 1));
    assert_eq!(d.index.full(&start.id).unwrap().start.map(|s| s.client), Some(Client::Claude));
    let shop = |d: &Desk| d.index.ways(d.index.place("shop").unwrap())[&Client::Claude].how;
    assert_eq!(shop(&d), Way::Told, "a new note about one project would be read in all of them");
    // Without a word about a client, nobody guesses where its files could be.
    for key in ["claudeState", "codexDir", "opencode"] {
        d.at.clients.remove(key);
    }
    assert!(d.cards(ALL).is_empty());
    let home = d.index.home();
    assert!(home.clients.iter().all(|k| k.dir.is_empty() && !k.on && !k.there));
    assert_eq!(d.save(new(ALL, "Use tabs", &EVERY)).unwrap_err(), "noway");
}
#[test]
fn a_memory_moves_to_another_place() {
    let mut d = Desk::new("move");
    d.put(d.notes("other").join("x.md"), &note("x", "project", "Use pnpm"));
    d.know("other");
    d.look();
    let card = d.index.cards[0].clone();
    assert_eq!(d.index.ways(d.index.place(&card.place).unwrap())[&Client::Codex].how, Way::None);
    let q = Save {
        id: Some(card.id.clone()),
        title: Some(card.title.clone()),
        ..new(ALL, "Use pnpm", &EVERY)
    };
    let done = d.save(q).unwrap();
    assert!(d.cards(&card.place).is_empty());
    assert_eq!(d.one(ALL).clients.len(), 3);
    d.restore(&done).unwrap();
    assert!(d.cards(ALL).is_empty());
    assert_eq!(d.one(&card.place).id, card.id);
    // Nobody can be told anything in a folder that is no project.
    assert_eq!(d.save(new(&card.place, "x", &[Client::Opencode])).unwrap_err(), "noway");
}
#[test]
fn a_session_does_not_start_with_too_much() {
    let mut d = Desk::new("full");
    let before = all(&d.base);
    let text = "x".repeat(1900);
    assert_eq!(d.save(new("shop", &"x".repeat(2001), &EVERY)).unwrap_err(), "long");
    assert_eq!(all(&d.base), before, "nothing was written for the client that has room");
    d.save(new("shop", &"x".repeat(2001), &[Client::Claude])).unwrap();
    for n in 0..4 {
        d.save(new("shop", &format!("{n} {text}"), &[Client::Opencode])).unwrap();
    }
    assert_eq!(d.save(new("shop", &text, &[Client::Opencode])).unwrap_err(), "full");
    // Changing one of them does not count it twice.
    let card = d.cards("shop").into_iter().find(|c| c.hows == [How::Told]).unwrap();
    let q = Save { id: Some(card.id), ..new("shop", &format!("9 {text}"), &[Client::Opencode]) };
    d.save(q).unwrap();
    assert_eq!(d.at.told.len(), 4);
}
#[test]
fn nothing_newer_is_lost() {
    let mut d = Desk::new("newer");
    let path = d.put(d.notes("shop").join("a.md"), &note("a", "project", "Old text"));
    let card = d.one("shop");
    let seen = d.index.full(&card.id).unwrap().seen;
    d.put(&path, &note("a", "project", "A new text of Claude"));
    let q = Save {
        id: Some(card.id.clone()),
        seen: Some(seen.clone()),
        ..new("shop", "Mine", &[Client::Claude])
    };
    assert_eq!(d.save(q).unwrap_err(), "changed");
    assert_eq!(d.index.remove(&card.id, Some(&seen)).unwrap_err(), "changed");
    assert!(d.get(&path).contains("A new text of Claude"));
    // A change is not taken back over what came after it.
    let q = Save { id: Some(card.id), ..new("shop", "Mine", &[Client::Claude]) };
    let done = d.save(q).unwrap();
    assert!(d.get(&path).contains("originSessionId: s-1"), "what the note says about itself stays");
    d.put(&path, &note("a", "project", "Newer again"));
    assert_eq!(d.restore(&done).unwrap_err(), "changed");
    assert!(d.get(&path).contains("Newer again"));
    assert_eq!(d.index.remove("no-such", None).unwrap_err(), "gone");
    assert_eq!(d.index.restore("../../claude/x").unwrap_err(), "gone");
}
#[test]
fn a_whole_file_is_changed_and_taken_back() {
    let mut d = Desk::new("whole");
    d.put("codex/AGENTS.md", "One\r\nTwo\r\n");
    d.look();
    let file = d
        .index
        .page(ALL)
        .unwrap()
        .files
        .into_iter()
        .find(|f| f.clients == [Client::Codex])
        .unwrap();
    let full = d.index.full(&file.id).unwrap();
    assert_eq!(full.text, "One\r\nTwo\r\n");
    let q = Save {
        id: Some(file.id.clone()),
        seen: Some(full.seen.clone()),
        ..new(ALL, "One\nThree", &[])
    };
    let done = d.save(q).unwrap();
    assert_eq!(d.get("codex/AGENTS.md"), "One\r\nThree\r\n");
    assert_eq!(done.id.as_deref(), Some(&*file.id));
    let q = Save { id: Some(file.id), seen: Some(full.seen), ..new(ALL, "x", &[]) };
    assert_eq!(d.save(q).unwrap_err(), "changed");
    d.restore(&done).unwrap();
    assert_eq!(d.get("codex/AGENTS.md"), "One\r\nTwo\r\n");
}
#[test]
fn the_memory_of_codex_is_grouped_by_folder() {
    let mut d = Desk::new("codex");
    d.set("codexOn", true);
    let shop = d.base.join("shop").to_string_lossy().into_owned();
    let summary = d.put(
        "codex/memories/memory_summary.md",
        "v1\n\n## User preferences\n\n- Likes tea\n\n## What's in Memory\n",
    );
    d.put("codex/memories/MEMORY.md", &format!("# Task Group: Builds\nscope: the build\napplies_to: cwd={shop}; reuse_rule=x\n\nUse make.\n"));
    d.put("codex/memories/rollout_summaries/2026-a.md", &format!("thread_id: t-1\nupdated_at: 2026-03-01T10:00:00+00:00\ncwd: {shop}\n\n# Fixed the build\n\nDone.\n"));
    d.put(
        "codex/memories/skills/release/SKILL.md",
        "---\nname: release\ndescription: How to release\n---\nSteps\n",
    );
    let cards = d.cards("shop");
    let kinds: Vec<_> = cards.iter().map(|c| (&*c.title, c.hows[0], c.edits)).collect();
    assert_eq!(kinds.len(), 2);
    assert!(
        kinds.contains(&("Builds", How::Handbook, false))
            && kinds.contains(&("Fixed the build", How::Recap, false))
    );
    let all: Vec<_> = d.cards(ALL).into_iter().map(|c| (c.title, c.hows[0])).collect();
    assert!(
        all.contains(&("Likes tea".into(), How::Profile))
            && all.contains(&("Release".into(), How::Skill))
    );

    // A new one waits until Codex has taken it in.
    let later = std::time::SystemTime::now() - std::time::Duration::from_secs(60);
    fs::File::options().write(true).open(&summary).unwrap().set_modified(later).unwrap();
    let done = d.save(new("shop", "Run `make fast`", &[Client::Codex])).unwrap();
    let card = d.cards("shop").into_iter().find(|c| Some(&c.id) == done.id.as_ref()).unwrap();
    assert_eq!(
        (card.hows.clone(), card.waits, card.kind),
        (vec![How::Later], true, Kind::Feedback)
    );
    let file = d.index.full(&card.id).unwrap().copies[0].file.clone();
    let name = Path::new(&file).file_name().unwrap().to_string_lossy().into_owned();
    assert!(
        name.ends_with("-run-make-fast.md")
            && name.as_bytes()[10] == b'T'
            && name.len() == 20 + "run-make-fast.md".len(),
        "{name}"
    );
    assert!(fs::read_to_string(&file)
        .unwrap()
        .contains(&format!("Applies to: {shop}\nKind: feedback\n")));
    let q = Save { id: Some(done.id.unwrap()), ..new("shop", "Run `make slow`", &[Client::Codex]) };
    d.save(q).unwrap();
    assert!(fs::read_to_string(&file).unwrap().ends_with("Run `make slow`\n"));
    fs::File::options()
        .write(true)
        .open(&summary)
        .unwrap()
        .set_modified(std::time::SystemTime::now() + std::time::Duration::from_secs(5))
        .unwrap();
    assert!(d.cards("shop").iter().all(|c| !c.waits));
}
#[test]
fn rules_and_notes_of_sub_agents() {
    let mut d = Desk::new("rules");
    d.put("claude/rules/style.md", "---\npaths:\n  - \"**/*.css\"\n---\n# Style\n\nNo colors.\n");
    d.put("claude/agent-memory/reviewer/a.md", "Checks twice");
    d.put("shop/.claude/agent-memory/tester/b.md", "Tests at night");
    let all = d.cards(ALL);
    let rule = all.iter().find(|c| c.hows == [How::Rule]).unwrap();
    assert_eq!(
        (&*rule.title, &*rule.text, &rule.paths[..], rule.kind),
        ("Style", "No colors.", &["**/*.css".to_owned()][..], Kind::Feedback)
    );
    assert_eq!(
        all.iter().find(|c| c.hows == [How::Helper]).unwrap().by.as_deref(),
        Some("reviewer")
    );
    assert_eq!(d.one("shop").by.as_deref(), Some("tester"));
    // One that keeps everything in its list has no better title than how that begins.
    let list = "shop/.claude/agent-memory/tester/MEMORY.md";
    for text in
        ["# Tester memory\n\n- Runs them twice\n- Sleeps\n", "- Runs them twice\n- Sleeps\n"]
    {
        d.put(list, text);
        // Both can be equally old, so the order does not tell which one it is.
        let all = d.cards("shop");
        let own = all.iter().find(|c| c.title != "Tests at night").unwrap();
        assert_eq!((&*own.title, own.by.as_deref()), ("Runs them twice", Some("tester")));
        assert!(own.text.ends_with("Runs them twice Sleeps"), "{own:?}");
    }
    // Such a text is changed together with its list.
    let id = d.cards("shop").iter().find(|c| c.title != "Tests at night").unwrap().id.clone();
    let full = d.index.full(&id).unwrap();
    let (edits, whole) = (full.card.unwrap().edits, full.whole.unwrap());
    assert!(!edits);
    let file = d.index.full(&whole).unwrap();
    assert_eq!((&*file.text, file.start.unwrap().lines), (&*d.get(list), 2));
    let seen = Some(file.seen);
    d.save(Save { id: Some(whole), seen, ..new(ALL, "- Runs them once", &[]) }).unwrap();
    assert_eq!(d.get(list), "- Runs them once\n");
}
#[test]
fn an_answer_is_empty_when_nothing_is_new() {
    let mut d = Desk::new("rev");
    d.put(d.notes("shop").join("a.md"), &note("a", "project", "x"));
    d.look();
    let rev = d.index.rev.clone();
    d.look();
    assert_eq!(d.index.rev, rev);
    d.put(d.notes("shop").join("b.md"), &note("b", "project", "y"));
    d.look();
    assert_ne!(d.index.rev, rev);
}
#[test]
fn nothing_is_made_again_when_nothing_has_changed() {
    let mut d = Desk::new("idle");
    let a = d.put(d.notes("shop").join("a.md"), &note("a", "project", "x"));
    d.look();
    fn made(d: &mut Desk) -> (usize, String) {
        d.look();
        (d.index.made, d.index.rev.clone())
    }
    let mut last = made(&mut d);
    assert_eq!(made(&mut d), last);
    let mut news = |d: &mut Desk, what: &str| {
        let now = made(d);
        assert!(now.0 != last.0, "{what} was not noticed");
        assert_eq!(made(d), now, "{what} was noticed twice");
        last = now;
    };
    fs::write(&a, note("a", "project", "x and more")).unwrap();
    news(&mut d, "a changed note");
    d.put(d.notes("shop").join("b.md"), &note("b", "project", "y"));
    news(&mut d, "a new note");
    fs::remove_file(&a).unwrap();
    news(&mut d, "a note that is gone");
    d.put("codex/AGENTS.md", "Use pnpm.\n");
    news(&mut d, "a file of another client");
    d.at.told.push(Told {
        agent: "shop".into(),
        id: "t".into(),
        title: None,
        text: "Be short.".into(),
        kind: Kind::Feedback,
        clients: vec![Client::Codex],
        at: 1,
    });
    news(&mut d, "something that Fledgent tells");
    d.set("codexOn", true);
    news(&mut d, "a switch");
    d.put("kept/times.json", r#"{"x":5}"#);
    news(&mut d, "the time of an entry");
    d.at.projects.pop();
    news(&mut d, "a project that was removed");
}
