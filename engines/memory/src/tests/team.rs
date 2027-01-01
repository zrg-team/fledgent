//! Team memory is scoped to the member, not the client used to launch a session.
use super::*;
use crate::{known::Known, team::Scope};
use rusqlite::Connection;

fn member(id: &str, project: bool) -> Scope {
    Scope { member: id.to_owned(), own: true, project }
}
fn team(d: &mut Desk, who: &str, request: Value) -> Result<Value, String> {
    d.look();
    d.index.team("shop", who, serde_json::from_value(request).unwrap(), true)
}
fn add(d: &mut Desk, id: &str, title: &str, text: &str) -> Value {
    team(d,id,json!({"op":"add","title":title,"text":text,"kind":"feedback","by":"codex","session":"s-1","search":"mute, audio, tắt tiếng"})).unwrap()
}
fn search(d: &Desk, who: &Scope, query: &str) -> Vec<String> {
    d.index.search_for("shop", query, 12, Some(who)).unwrap().lines
}
fn known(d: &Desk, who: &Scope) -> Vec<String> {
    d.index.known_for("shop", Some(Client::Codex), 4800, Some(who)).unwrap().lines
}

#[test]
fn equal_notes_never_merge_between_owners_or_get_optimized_together() {
    let mut d = Desk::new("member-isolation");
    d.at.projects[0].share = true;
    d.set("claudeOn", false);
    let a = member("m-1", true);
    let b = member("m-2", true);
    let first = add(&mut d, "m-1", "Lens", "Review only.");
    let second = add(&mut d, "m-2", "Rivet", "Review only.");
    assert_ne!(first["id"], second["id"]);
    assert!(d.index.known("shop", None, 4800).unwrap().lines.is_empty());
    assert!(d.index.noted("shop", "own/lens").is_none());
    assert_eq!(search(&d, &a, "mute").len(), 1);
    assert_eq!(search(&d, &b, "mute").len(), 1);
    assert!(d.index.search("shop", "mute", 12).unwrap().lines.is_empty());
    assert_eq!(known(&d, &a).len(), 1);
    assert!(known(&d, &a)[0].starts_with("- own/lens"));
    assert!(known(&d, &b)[0].starts_with("- own/rivet"));
    assert_eq!(d.index.within("shop").count(), 2);
    assert_eq!(d.index.project_cards("shop").count(), 0);
    assert_eq!(d.index.page("shop").unwrap().list.len(), 2);
    assert!(d.index.noted_for("shop", first["id"].as_str().unwrap(), Some(&b)).is_none());
    assert!(d.index.noted_for("shop", "Lens", Some(&b)).is_none());
    for op in ["edit", "delete", "share"] {
        assert_eq!(
            team(&mut d, "m-2", json!({"op":op,"id":first["id"],"text":"oops"})).unwrap_err(),
            "gone"
        );
    }
    let out = team(&mut d, "m-1", json!({"op":"share","id":first["id"]})).unwrap();
    assert!(out["token"].is_string());
    assert_eq!(d.index.within("shop").count(), 2);
    assert_eq!(known(&d, &b).len(), 2);
    assert!(known(&d, &b)[0].starts_with("- own/rivet"));
    assert_eq!(known(&d, &member("m-2", false)).len(), 1);
    assert_eq!(search(&d, &b, "mute").len(), 2);
    assert_eq!(search(&d, &member("m-2", false), "mute").len(), 1);
    let undo = json!({"op":"undo","token":out["token"]});
    assert_eq!(team(&mut d, "m-2", undo.clone()).unwrap_err(), "gone");
    team(&mut d, "m-1", undo).unwrap();
    d.index = Index::default();
    d.look();
    assert_eq!(known(&d, &b).len(), 1);
    assert!(known(&d, &a)[0].starts_with("- own/lens"));
    assert!(d.index.search("shop", "mute", 12).unwrap().lines.is_empty());
    assert!(d.index.noted("shop", "lens").is_none());
}

#[test]
fn a_member_without_notes_of_its_own_knows_the_project_like_everybody() {
    let mut d = Desk::new("member-modes");
    d.at.projects[0].share = true;
    add(&mut d, "m-1", "Lens", "Review only.");
    d.save(new("shop", "Releases go out on Monday.", &EVERY)).unwrap();
    let scope = |own, project| Scope { member: "m-1".into(), own, project };
    let told = |d: &Desk, client, who: &Scope| {
        d.index.known_for("shop", Some(client), 4800, Some(who)).unwrap()
    };
    let (ours, off) = (scope(false, true), scope(false, false));
    assert!(known(&d, &ours).iter().all(|line| !line.contains("own/")));
    assert_eq!(known(&d, &ours).len(), 1);
    assert!(known(&d, &off).is_empty());
    assert!(search(&d, &ours, "mute").is_empty() && search(&d, &off, "Monday").is_empty());
    assert_eq!(search(&d, &ours, "Monday").len(), 1);
    assert!(d.index.noted_for("shop", "own/lens", Some(&ours)).is_none());
    // One that writes notes itself goes on with those of the project then, and gets no folder.
    let k = told(&d, Client::Claude, &ours);
    assert!(k.keeps && k.folder.is_none() && k.lines.is_empty());
    let k = told(&d, Client::Claude, &off);
    assert!(!k.keeps && k.folder.is_none());
    let k = told(&d, Client::Claude, &scope(true, true));
    assert!(k.keeps && k.folder.is_some());
    // Nobody shares anything, so nobody keeps the notes of a project for it.
    d.at.projects[0].share = false;
    d.look();
    let k = told(&d, Client::Claude, &ours);
    assert!(!k.keeps && k.folder.is_none());
    // Its notes are all there again with the next mode.
    assert_eq!(known(&d, &scope(true, false)).len(), 1);
}

#[test]
fn only_own_works_when_project_memory_is_disabled() {
    let mut d = Desk::new("member-only");
    let a = member("m-1", true);
    let id = add(&mut d, "m-1", "Checks", "Test long filenames.")["id"].clone();
    assert_eq!(known(&d, &a).len(), 1);
    assert!(d.index.known("shop", None, 4800).is_none());
    assert_eq!(team(&mut d, "m-1", json!({"op":"share","id":id})).unwrap_err(), "noway");
    let old = d.index.noted_for("shop", "own/checks", Some(&a)).unwrap();
    assert_eq!(old.session.as_deref(), Some("s-1"));
    let edit = json!({"op":"edit","id":id,"seen":old.seen,"title":"Release","text":"Check every release."});
    let out = team(&mut d, "m-1", edit.clone()).unwrap();
    assert_eq!(out["notes"][0]["title"], "Release");
    assert_eq!(out["notes"][0]["search"], "mute, audio, tắt tiếng");
    assert_eq!(team(&mut d, "m-1", edit).unwrap_err(), "changed");
    assert_eq!(search(&d, &a, "audio").len(), 1);
    assert_eq!(search(&d, &a, "releases").len(), 1);
    let gone = team(&mut d, "m-1", json!({"op":"delete","id":id})).unwrap();
    assert!(known(&d, &a).is_empty());
    assert!(search(&d, &a, "audio").is_empty());
    team(&mut d, "m-1", json!({"op":"undo","token":gone["token"]})).unwrap();
    assert_eq!(known(&d, &a).len(), 1);
    // Other search words leave the note as old as it was, and they can be taken back, too.
    let at = d.one("shop").at;
    let text = "Check every release.";
    let words = json!({"op":"edit","id":id,"text":text,"search":"ship; ship, deploy"});
    let out = team(&mut d, "m-1", words).unwrap();
    assert_eq!(out["notes"][0]["search"], "ship, deploy");
    assert_eq!(d.one("shop").at, at);
    let out = team(&mut d, "m-1", json!({"op":"undo","token":out["token"]})).unwrap();
    assert_eq!(out["notes"][0]["search"], "mute, audio, tắt tiếng");
    assert_eq!(team(&mut d, "../m-2", json!({"op":"list"})).unwrap_err(), "gone");
    assert!(team(
        &mut d,
        "m-1",
        json!({"op":"add","by":"codex","text":"ghp_0123456789abcdefghijABCDEFGHIJ012345"})
    )
    .is_err());
}

#[test]
fn index_is_per_project_and_can_be_missing_busy_stale_or_corrupt() {
    let mut d = Desk::new("member-index");
    d.at.projects[0].share = true;
    let a = member("m-1", true);
    add(&mut d, "m-1", "Đường dẫn", "No releases on Friday.");
    let mut q = new("shop", "Look after the machines.", &EVERY);
    q.search = Some("servers, máy chủ".into());
    d.save(q).unwrap();
    let file = d.base.join("kept/projects/shop/index.db");
    assert!(!file.exists());
    assert_eq!(search(&d, &a, "duong dan").len(), 1);
    assert_eq!(search(&d, &a, "DUONG").len(), 1);
    assert_eq!(search(&d, &a, "TẮT tiếng").len(), 1);
    assert_eq!(search(&d, &a, "Can I release tomorrow?").len(), 1);
    assert_eq!(d.index.search("shop", "server", 12).unwrap().lines.len(), 1);
    assert!(search(&d, &a, "#*|:)").is_empty());
    assert!(search(&d, &a, "unrelated").is_empty());
    let db = Connection::open(&file).unwrap();
    assert_eq!(db.query_row("SELECT COUNT(*) FROM notes", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
    db.execute_batch("BEGIN EXCLUSIVE").unwrap();
    assert_eq!(search(&d, &a, "mute").len(), 1);
    drop(db);
    fs::write(&file, "corrupt".repeat(300)).unwrap();
    assert_eq!(search(&d, &a, "mute").len(), 1);
    let db = Connection::open(&file).unwrap();
    assert_eq!(db.query_row("SELECT COUNT(*) FROM notes", [], |r| r.get::<_, i64>(0)).unwrap(), 2);
    drop(db);
    fs::remove_file(file).unwrap();
    d.put("kept/projects/shop/members/m-1/duong-dan.md", "Replacement");
    d.look();
    assert!(search(&d, &a, "mute").is_empty());
    assert_eq!(search(&d, &a, "replacement").len(), 1);
}

#[test]
fn parallel_sessions_keep_every_note_and_cannot_use_share() {
    let mut d = Desk::new("member-concurrent");
    d.at.projects[0].share = true;
    let p = &d.at.projects[0];
    let at = json!({"home":d.at.home,"kept":d.at.kept,
        "projects":[{"id":p.id,"base":p.base,"root":p.root,"share":true}]});
    let call = |request: Value| {
        let line = json!({"op":"team","place":p.id,"member":"m-1","at":at,"request":request});
        crate::answer(&mut crate::Windows::default(), &line.to_string())
            .map(|s| serde_json::from_str::<Value>(&s).unwrap())
    };
    let ids = std::thread::scope(|scope| {
        let workers = (1..=6)
            .map(|i| {
                scope.spawn(move || {
                    let answer =
                        call(json!({"op":"add","title":"One","text":format!("Text {i}")})).unwrap();
                    assert!(answer.get("notes").is_none());
                    answer["id"].as_str().unwrap().to_owned()
                })
            })
            .collect::<Vec<_>>();
        workers
            .into_iter()
            .map(|thread| thread.join().unwrap())
            .collect::<std::collections::HashSet<_>>()
    });
    assert_eq!(ids.len(), 6);
    let id = ids.iter().next().unwrap();
    assert_eq!(call(json!({"op":"share","id":id})).unwrap_err(), "fixed");
    assert_eq!(call(json!({"op":"list"})).unwrap_err(), "fixed");
    d.look();
    assert_eq!(known(&d, &member("m-1", false)).len(), 6);
    assert_eq!(known(&d, &member("m-2", true)).len(), 0);
}

#[test]
fn session_scans_just_its_project_and_respects_nested_boundaries() {
    let mut d = Desk::new("member-focused");
    d.at.projects[0].share = true;
    d.put("shop/child/.git/HEAD", "");
    d.put(d.notes("shop").join("project.md"), "Right project");
    d.put(d.notes("shop/child").join("hidden.md"), "Nested project");
    d.put(d.notes("other").join("else.md"), "Different project");
    d.put("kept/projects/shop/members/m-1/first-name.md", "Own note");
    d.put("kept/projects/child/members/m-1/first-name.md", "Different own note");
    d.at.roots = vec![
        ("shop".into(), d.at.projects[0].root.clone()),
        ("child".into(), d.base.join("shop/child").to_string_lossy().into_owned()),
    ];
    d.look();
    let who = member("m-1", true);
    assert_eq!(known(&d, &who).len(), 2);
    assert_eq!(d.index.cards.len(), 2);
    assert!(d.index.noted_for("shop", "hidden", Some(&who)).is_none());
    assert_eq!(d.index.noted_for("shop", "first-name", Some(&who)).unwrap().text, "Own note");
    assert_eq!(d.index.noted("shop", "project").unwrap().text, "Right project");
    assert_eq!(search(&d, &who, "different nested").len(), 0);
    d.at.roots.clear();
    d.look();
    assert!(d.index.cards.len() > 2);
}

#[test]
fn memory_page_ranks_any_word_and_all_owners_without_expanding_session_reads() {
    let mut d = Desk::new("member-page");
    add(&mut d, "m-1", "Đường dẫn", "No releases on Friday.");
    add(&mut d, "m-2", "Network", "Wait before connecting.");
    d.put(d.notes("other").join("tag.md"), "Elsewhere on Friday.");
    d.put("shop/.claude/agent-memory/helper/memo.md", "Helper note.");
    d.look();
    // None has all of the words, so these are only close.
    let all = d.index.find("Can I release the app on Friday?", 1, None);
    assert_eq!((all.total, all.list.len(), all.list[0].near), (0, 1, true));
    assert_eq!(all.list[0].card.member.as_deref(), Some("m-1"));
    // How many have all of the words, and how many only some.
    let find = |text: &str| {
        let hits = d.index.find(text, 12, Some("shop"));
        (hits.total, hits.list.iter().filter(|hit| hit.near).count())
    };
    assert_eq!(find("duong da"), (1, 0));
    assert_eq!(find("tắt tiến"), (2, 0));
    assert_eq!(find("connect"), (1, 0));
    assert_eq!(find("unseen friday"), (0, 1));
    assert_eq!(find("helpe"), (1, 0));
    assert_eq!(find("AND *("), (0, 0));
    assert_eq!(find("can i crochet"), (0, 0));
    assert_eq!(find("x^"), (0, 0));
    assert_eq!(search(&d, &member("m-1", true), "connect").len(), 0);
    assert_eq!(search(&d, &member("m-1", true), "helper").len(), 0);
    assert_eq!(search(&d, &member("m-1", true), "audio").len(), 1);
    d.at.projects[0].share = true;
    d.look();
    assert_eq!(d.index.find("audio", 12, Some("shop")).total, 2);
    assert!(d.index.search("shop", "audio helper", 12).unwrap().lines.is_empty());
}

#[test]
fn a_member_has_a_graph_of_its_own_that_leads_to_notes_of_the_project() {
    let mut d = Desk::new("member-graph");
    d.at.projects[0].share = true;
    d.put(d.notes("shop").join("MEMORY.md"), "- [Old](old.md) — x\n");
    d.put(d.notes("shop").join("releases.md"), &note("releases", "project", "See [[chime]]."));
    add(&mut d, "m-1", "Chime", "Mute it. Read [[releases]] and [[own/pace]] and [[later]].");
    add(&mut d, "m-1", "Pace", "One review each day.");
    add(&mut d, "m-2", "Pace", "Two reviews each day.");
    let members = d.base.join("kept/projects/shop/members");
    let list = |id: &str| fs::read_to_string(members.join(id).join("MEMORY.md")).unwrap();
    assert_eq!(list("m-1"), "- [Chime](chime.md) — Mute it. Read Releases and Pace and Later\n- [Pace](pace.md) — One review each day\n");
    assert_eq!(list("m-2"), "- [Pace](pace.md) — Two reviews each day\n");

    let page = d.index.page("shop").unwrap();
    let who = |i: usize| (page.list[i].member.as_deref(), &*page.list[i].title);
    let mut links: Vec<_> = page.links.iter().map(|l| (who(l.0), who(l.1))).collect();
    links.sort_unstable();
    let chime = (Some("m-1"), "Chime");
    // Nothing leads from the project to what only a member knows, and nothing to another member.
    assert_eq!(links, [(chime, (None, "Releases")), (chime, (Some("m-1"), "Pace"))]);
    let of = |title: &str| page.list.iter().find(|c| c.title == title).unwrap();
    assert_eq!((of("Chime").reach, of("Releases").reach), (Some(Reach::Start), Some(Reach::Lost)));
    assert_eq!(d.index.full(&of("Chime").id).unwrap().missing, ["later"]);

    let noted = |project: bool| {
        d.index.noted_for("shop", "own/chime", Some(&member("m-1", project))).unwrap().links
    };
    assert_eq!(noted(true), ["releases", "own/pace"]);
    assert_eq!(noted(false), ["own/pace"]);
    assert!(d.index.noted("shop", "releases").unwrap().back.is_empty());

    // Another title is also one on the list, and a note that goes leaves it.
    let id = of("Chime").id.clone();
    let edit = json!({"op":"edit","id":id,"title":"Sound","text":"Mute it."});
    team(&mut d, "m-1", edit).unwrap();
    assert!(list("m-1").starts_with("- [Sound](chime.md) — Mute it\n"));
    let out = team(&mut d, "m-1", json!({"op":"delete","id":id})).unwrap();
    assert!(!list("m-1").contains("chime"));
    team(&mut d, "m-1", json!({"op":"undo","token":out["token"]})).unwrap();
    assert!(list("m-1").contains("(chime.md)"));
}

#[test]
fn a_client_that_keeps_the_notes_of_a_member_itself_hears_only_of_the_others() {
    let mut d = Desk::new("member-native");
    d.at.projects[0].share = true;
    d.put(d.notes("shop").join("MEMORY.md"), "- [Releases](releases.md) — x\n");
    d.put(d.notes("shop").join("releases.md"), &note("releases", "project", "Due Friday."));
    let dir = d.base.join("kept/projects/shop/members/m-1");
    d.put(dir.join("MEMORY.md"), "- [Short reviews](short.md) — Only what is wrong\n");
    d.put(dir.join("short.md"), &note("short", "feedback", "Only what is wrong. See [[old]]."));
    // It was written before there was a list.
    d.put(dir.join("old.md"), &note("old", "feedback", "With the line."));
    d.look();
    let a = member("m-1", true);
    let of = |d: &Desk, client: Option<Client>| {
        d.index.known_for("shop", client, 4800, Some(&a)).unwrap()
    };
    let names = |k: &Known| {
        let name = |l: &String| l[2..].split(' ').next().unwrap().to_owned();
        k.lines.iter().map(name).collect::<Vec<_>>()
    };
    let claude = of(&d, Some(Client::Claude));
    assert_eq!((claude.keeps, claude.folder.as_deref()), (true, Some(dir.as_path())));
    assert_eq!(names(&claude), ["own/old", "releases"]);
    // The command lists all of them, and the others keep them through Fledgent.
    for client in [None, Some(Client::Codex)] {
        let k = of(&d, client);
        assert_eq!((k.keeps, &k.folder, names(&k).len()), (false, &None, 3), "{client:?}");
    }
    // Also where all notes of the user are in one folder, but not where the user wants none.
    let dir = d.base.join("mem");
    d.set("claudeDir", dir.to_string_lossy());
    d.look();
    assert!(of(&d, Some(Client::Claude)).keeps);
    d.set("claudeOn", false);
    d.look();
    let k = of(&d, Some(Client::Claude));
    assert!(!k.keeps && k.folder.is_none() && k.lines.len() == 3);
}
