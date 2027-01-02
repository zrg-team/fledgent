use super::*;
use crate::{
    agent::create,
    fault,
    testing::{world, Desk},
    types::{Agent, ApprovedWork, Client, Note, NoteSource, Origin},
};
use fledgent_files::Step;
use std::{
    collections::BTreeSet,
    fs,
    sync::atomic::{AtomicUsize, Ordering},
};

mod choice;
mod found;
mod moved;
mod shown;

struct Home {
    desk: Desk,
    store: Store,
}
fn home(name: &str) -> Home {
    let desk = Desk::new(&format!("written-{name}"));
    fs::create_dir(desk.at("data")).unwrap();
    let store = Store::open_in(&desk.at("data")).unwrap();
    Home { desk, store }
}
fn note(text: &str) -> Note {
    Note {
        id: crate::project::short(text),
        text: text.into(),
        source: NoteSource::Agent,
        sessions: vec![],
        resource: None,
        at: None,
        auto: None,
        since: None,
    }
}
fn skill(name: &str, body: &str) -> crate::types::Skill {
    crate::types::Skill {
        proof: None,
        name: name.into(),
        description: "Makes tea".into(),
        body: body.into(),
        source_trajectories: vec![],
        origin: Origin::Sleep,
        auto: None,
        file: None,
        baseline: None,
        candidate: None,
        validation: None,
    }
}
impl Home {
    fn agent(&self, name: &str) -> Agent {
        fs::create_dir_all(self.desk.at(name)).unwrap();
        let a = create(&self.desk.at(name), name, Client::Claude).unwrap();
        self.store.add(&a).unwrap();
        a
    }
    fn change(&self, a: &Agent, change: impl FnOnce(&mut Agent)) {
        self.store.commit(&a.id, |x| Ok(change(x))).unwrap();
    }
    fn rules(&self, a: &Agent, all: &[&str]) {
        self.change(a, |x| x.policy.rules = all.iter().map(|text| note(text)).collect());
    }
    fn at(&self, a: &Agent, name: &str) -> String {
        self.desk.at(&format!("data/projects/{}/{name}", a.id))
    }
    fn text(&self, a: &Agent, name: &str) -> String {
        fs::read_to_string(self.at(a, &format!("files/{name}"))).unwrap_or_default()
    }
    fn put(&self, a: &Agent, name: &str, text: &str) {
        fs::write(self.at(a, &format!("files/{name}")), text).unwrap();
    }
    fn get(&self, a: &Agent) -> Agent {
        self.store.get(&a.id).unwrap()
    }
    fn texts_of(&self, a: &Agent) -> Vec<String> {
        self.get(a).policy.rules.into_iter().map(|rule| rule.text).collect()
    }
    /// As before a session.
    fn look(&self, a: &Agent) -> bool {
        self.store.look_at_files(&a.id, When::Now).unwrap()
    }
    /// Everything that is on the disk, as the library reads it.
    fn read(&self, a: &Agent) -> files::Texts {
        files::read(&self.store.place_of(&a.id).unwrap()).texts
    }
    fn is_same(&self, a: &Agent) -> bool {
        let found = self.store.compare_files(&a.id).unwrap();
        let mut all = self.read(a);
        // Two files stay when they have nothing any more.
        all.retain(|_, text| !text.is_empty());
        let own = texts(&self.get(a), false);
        let same = |(path, text): (&String, &String)| {
            own.get(path).is_some_and(|own| files::same(path, own, text))
        };
        found.is_empty() && all.len() == own.len() && all.iter().all(same)
    }
    /// The same as `is_same`, wherever the files are.
    fn is_same_there(&self, a: &Agent) -> bool {
        let found = self.store.compare_files(&a.id).unwrap();
        let all = files::read(&self.store.place_of(&a.id).unwrap()).texts;
        let shared = self.store.choice_of(&a.id).unwrap() == Choice::Project;
        let own = texts(&self.get(a), shared);
        found.is_empty()
            && own
                .iter()
                .all(|(path, own)| all.get(path).is_some_and(|text| files::same(path, own, text)))
    }
    fn waits(&self) -> i64 {
        let sql = "SELECT count(*) FROM project_files WHERE pending IS NOT NULL";
        self.store.db.query_row(sql, [], |r| r.get(0)).unwrap()
    }
}
fn said(all: &[Difference]) -> Vec<(&str, usize, &str)> {
    all.iter().map(|d| (&*d.file, d.line, &*d.why)).collect()
}

#[test]
fn every_change_is_in_the_files_too() {
    let h = home("change");
    let a = h.agent("shop");
    assert!(h.is_same(&a));
    assert_eq!(h.text(&a, "project.json"), "{\n  \"format\": 1,\n  \"name\": \"shop\"\n}\n");
    h.rules(&a, &["Always use tabs", "Never edit `dist`"]);
    h.change(&a, |x| {
        x.policy.instructions = Some("Build first.\n\nDùng pnpm.".into());
        x.policy.skills = Some(vec![skill("tea", "Boil"), skill("nul", "Nothing")]);
    });
    assert!(h.is_same(&a));
    assert_eq!(h.text(&a, "rules.md"), "- Always use tabs\n- Never edit `dist`\n");
    assert_eq!(h.text(&a, "instructions.md"), "Build first.\n\nDùng pnpm.\n");
    assert!(h.text(&a, "skills/nul_/SKILL.md").contains("Nothing"));
    h.change(&a, |x| {
        x.policy.instructions = None;
        x.policy.skills = Some(vec![skill("tea", "Boil twice")]);
    });
    assert!(h.text(&a, "skills/tea/SKILL.md").contains("Boil twice"));
    assert!(fs::metadata(h.at(&a, "files/skills/nul_")).is_err());
    assert_eq!((h.text(&a, "instructions.md"), h.waits()), (String::new(), 0));
    assert!(h.store.compare_files(&a.id).unwrap().is_empty());
    // Undo is a change like every other.
    h.change(&a, |x| {
        x.checkpoint();
        x.policy.rules.clear();
    });
    assert_eq!(h.text(&a, "rules.md"), "");
    h.store.commit(&a.id, |x| h.store.rollback(x)).unwrap();
    assert_eq!(h.text(&a, "rules.md").lines().count(), 2);
    let place: Value =
        serde_json::from_str(&fs::read_to_string(h.at(&a, "place.json")).unwrap()).unwrap();
    assert_eq!((&place["id"], &place["root"]), (&json!(a.id), &json!(a.root)));
    // Nothing is written into the folder of the project.
    assert_eq!(fs::read_dir(h.desk.at("shop")).unwrap().count(), 0);
}
#[test]
fn no_file_has_anything_of_this_computer_alone() {
    let h = home("private");
    let a = h.agent("one");
    let mut value = json!(a);
    let full = h.desk.at("elsewhere");
    value["icon"] = json!({"shape":"owl","motion":"blink","color":"#112233","speed":"normal"});
    value["documents"] = json!({"sources":[{"path":"docs","folder":true},{"path":full,"folder":true}],
        "at":1,"every":0,"files":{},"dropped":[],"drafts":[]});
    value["policy"]["checks"] = json!([{"id":"0123456789abcdef","command":"npm test","passes":3,
        "fails":0,"sessions":["secret-session"]}]);
    value["policy"]["rules"] = json!([{"id":"abcdef0123456789","text":"Always use tabs",
        "source":"history","sessions":["secret-session"]}]);
    let changed: Agent = crate::schema::read("Agent", value).unwrap();
    h.store.commit(&a.id, |x| Ok(*x = changed.clone())).unwrap();
    let all = h.read(&a);
    let about: Value = serde_json::from_str(&all["project.json"]).unwrap();
    assert_eq!(about["documents"], json!([{ "path": "docs", "folder": true }]));
    assert_eq!((&about["checks"], &about["icon"]["shape"]), (&json!(["npm test"]), &json!("owl")));
    let text = all.values().cloned().collect::<String>();
    for private in ["secret", &*a.id, "elsewhere", "passes"] {
        assert!(!text.contains(private), "{private}: {text}");
    }
}
#[test]
fn an_edit_outside_is_a_step_like_any_other() {
    let h = home("edit");
    let a = h.agent("one");
    h.rules(&a, &["First rule", "Second rule"]);
    h.change(&a, |x| x.policy.skills = Some(vec![skill("tea", "Boil")]));
    let before = h.get(&a);
    let edit =
        "# Mine\n\n- First rule\n- Second rule, and more\n- Use `any` [link](https://x.org)\n";
    h.put(&a, "rules.md", edit);
    h.put(&a, "instructions.md", "Build first.\r\n");
    h.put(&a, "skills/tea/SKILL.md", "---\nname: tea\ndescription: Green\n---\nBoil less\n");
    fs::create_dir_all(h.at(&a, "files/skills/soup")).unwrap();
    h.put(&a, "skills/soup/SKILL.md", "Cook\n");
    assert!(h.look(&a));
    let now = h.get(&a);
    assert_eq!(
        h.texts_of(&a),
        ["First rule", "Second rule, and more", "Use `any` [link](https://x.org)"]
    );
    assert_eq!(now.policy.instructions.as_deref(), Some("Build first."));
    let skills = now.policy.skills().iter().map(|s| (&*s.name, &*s.description, &*s.body));
    assert_eq!(skills.collect::<Vec<_>>(), [("tea", "Green", "Boil less"), ("soup", "", "Cook")]);
    // One step, which the history names, and the files stay as somebody has written them.
    assert_eq!((now.rev, &*now.events[0].kind), (before.rev + 1.0, "files"));
    assert!(now.events[0].detail.contains("rules.md") && now.events[0].detail.contains("soup"));
    assert_eq!((h.text(&a, "rules.md"), h.waits()), (edit.to_owned(), 0));
    assert!(h.store.differences(&a.id).unwrap().is_empty());
    assert!(!h.look(&a), "nothing is taken over twice");
    assert_eq!(h.get(&a).version, now.version);
    // What the app changes afterwards keeps the title of the person.
    h.change(&a, |x| x.policy.rules.push(note("Own rule")));
    assert_eq!(h.text(&a, "rules.md"), format!("{edit}- Own rule\n"));
    // Undo takes everything back, also in the files.
    for _ in 0..1 {
        h.store.commit(&a.id, |x| h.store.rollback(x)).unwrap();
    }
    assert_eq!(h.texts_of(&a), ["First rule", "Second rule"]);
    assert_eq!(h.text(&a, "rules.md"), "# Mine\n\n- First rule\n- Second rule\n");
    assert!(h.text(&a, "instructions.md").is_empty());
    assert!(fs::metadata(h.at(&a, "files/skills/soup/SKILL.md")).is_err());
    assert!(!h.look(&a) && h.is_same(&a));
}
#[test]
fn what_a_person_wrote_belongs_to_the_person() {
    let h = home("person");
    let a = h.agent("one");
    h.change(&a, |x| {
        let learned = |text: &str| Note {
            id: crate::project::short(&format!("{}\n{}", x.id, text.to_lowercase())),
            auto: Some(true),
            sessions: vec!["s1".into()],
            ..note(text)
        };
        x.policy.rules = ["Always use tabs", "Always test first", "Never push"].map(learned).into();
        x.policy.skills = Some(vec![crate::types::Skill {
            auto: Some(true),
            proof: Some(Default::default()),
            ..skill("tea", "Boil")
        }]);
    });
    let id = |text: &str| crate::project::short(&format!("{}\n{}", a.id, text.to_lowercase()));
    h.put(&a, "rules.md", "- Always use tabs\n- Always test twice\n");
    h.put(&a, "skills/tea/SKILL.md", "Boil twice");
    assert!(h.look(&a));
    let now = h.get(&a);
    let [tabs, twice] = &now.policy.rules[..] else { panic!("{:?}", now.policy.rules) };
    assert_eq!((tabs.auto, tabs.sessions.len()), (Some(true), 1), "what nobody touched stays");
    assert_eq!((twice.auto, &twice.id), (None, &id("Always test twice")));
    let tea = &now.policy.skills()[0];
    assert!(tea.auto.is_none() && tea.proof.is_none(), "its test was for another text");
    // Learning does not bring back what somebody has taken out.
    assert_eq!(now.policy.blocked, [id("Always test first"), id("Never push")]);
    let again = |text: &str| h.get(&a).propose(text, NoteSource::History, &[], None).unwrap();
    assert_eq!(again("Never push"), None);
    // A new word of the user in a session goes against it, and the rule of the person stays.
    h.change(&a, |x| {
        x.grow = Some(serde_json::from_value(json!({ "sessions": true })).unwrap());
        x.propose("Never test twice", NoteSource::History, &["s2".into()], None).unwrap();
        crate::learning::rules::take_over(x);
    });
    assert_eq!(h.texts_of(&a), ["Always use tabs", "Always test twice"]);
    // It was turned down here, and it is in the file again.
    h.put(&a, "rules.md", "- Always use tabs\n- Always test twice\n- Never push\n");
    assert!(h.look(&a));
    assert!(!h.get(&a).policy.blocked.contains(&id("Never push")));
}
#[test]
fn a_broken_file_changes_nothing_and_names_its_line() {
    let h = home("broken");
    let a = h.agent("one");
    h.rules(&a, &["First rule"]);
    h.change(&a, |x| x.policy.skills = Some(vec![skill("tea", "Boil")]));
    let before = h.get(&a);
    fs::create_dir_all(h.at(&a, "files/skills/soup")).unwrap();
    let long = format!("- Short rule\n- {}\n", "word ".repeat(60));
    let head = "---\nname: soup\n---\nCook\n";
    for (file, text, line, why) in [
        ("project.json", "{\n  \"name\": \"one\",\n}", 3, "json"),
        ("project.json", "{\n  \"name\": \"Not Good\"\n}", 2, "value"),
        ("project.json", "{\n  \"icon\": { \"shape\": \"table\" }\n}", 2, "value"),
        ("project.json", "{\n  \"checks\": [\"npm test && rm -rf /\"]\n}", 2, "value"),
        ("project.json", "{\n  \"mode\": 7\n}", 2, "value"),
        (
            "project.json",
            "{\n  \"approved\": [{\"file\": \"a.png\", \"sha256\": \"x\"}]\n}",
            2,
            "value",
        ),
        (
            "project.json",
            "{\n  \"documents\": [{ \"path\": \"../other\", \"folder\": true }]\n}",
            2,
            "value",
        ),
        ("project.json", "{ \"format\": 9 }", 1, "newer"),
        ("rules.md", &long, 2, "long"),
        ("instructions.md", &"word ".repeat(1300), 0, "long"),
        ("skills/tea/SKILL.md", "---\nname: tea\n", 1, "head"),
        ("skills/tea/SKILL.md", head, 2, "differs"),
        ("skills/soup/SKILL.md", &"word ".repeat(1300), 0, "long"),
        ("rules.md", "<<<<<<< HEAD\n- One\n", 1, "marks"),
    ] {
        let was = fs::read_to_string(h.at(&a, &format!("files/{file}"))).ok();
        h.put(&a, file, text);
        assert!(!h.look(&a), "{file} {why}");
        assert_eq!(said(&h.store.differences(&a.id).unwrap()), [(file, line, why)]);
        assert_eq!(h.text(&a, file), text, "nobody writes over it");
        let now = h.get(&a);
        assert_eq!((now.version, &now.policy), (before.version, &before.policy), "{file} {why}");
        match was {
            Some(was) => h.put(&a, file, &was),
            None => fs::remove_file(h.at(&a, &format!("files/{file}"))).unwrap(),
        }
        assert!(!h.look(&a) && h.store.differences(&a.id).unwrap().is_empty(), "{file} {why}");
    }
    // The others are taken over all the same. What was broken counts as soon as it is whole.
    h.put(&a, "rules.md", "- Second rule\n");
    h.put(&a, "project.json", "{");
    assert!(h.look(&a));
    assert_eq!(h.texts_of(&a), ["Second rule"]);
    // The app changes the same file. Its text waits until somebody has repaired it.
    h.change(&a, |x| x.name = "new-name".into());
    assert_eq!((h.text(&a, "project.json"), h.waits()), ("{".to_owned(), 1));
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("project.json", 1, "json")]);
    h.put(&a, "project.json", "{ \"mine\": 1, \"checks\": [\"npm test\"] }");
    assert!(h.look(&a) && h.waits() == 0);
    let now = h.get(&a);
    assert_eq!((&*now.name, &*now.policy.checks[0].command), ("new-name", "npm test"));
    assert!(h.text(&a, "project.json").contains("\"mine\": 1"));
}
#[test]
fn one_click_gives_a_broken_file_the_last_good_text() {
    let h = home("restore");
    let a = h.agent("one");
    h.rules(&a, &["First rule"]);
    h.put(&a, "project.json", "{ half");
    assert!(h.store.restore_files(&world(&h.desk, &[]), &a.id).unwrap().is_empty());
    assert!(h.text(&a, "project.json").contains("one") && h.is_same(&a));
    let list = fs::read_dir(h.at(&a, "kept")).unwrap().flatten();
    let kept: String = list.map(|e| fs::read_to_string(e.path()).unwrap()).collect();
    assert!(kept.contains("{ half"));
}
#[test]
fn every_field_of_the_project_comes_back() {
    let h = home("fields");
    let (a, b) = (h.agent("one"), h.agent("two"));
    let full = h.desk.at("elsewhere");
    h.change(&a, |x| {
        x.documents = Some(crate::types::Documents {
            sources: vec![crate::types::DocumentPlace { path: full.clone(), folder: true }],
            ..Default::default()
        });
    });
    let icon = json!({ "shape": "owl", "color": "#112233", "motion": "blink", "speed": "normal",
        "accent": "#445566", "pixels": "1".repeat(256), "intensity": 50 });
    let about = json!({ "format": 1, "name": "shop", "icon": icon, "checks": ["npm test"],
        "apps": [{ "id": "recordly", "brief": "Short.", "skills": ["cut"], "tools": ["player"] }],
        "documents": [{ "path": "docs", "folder": true }], "mode": "images",
        "approved": [{ "file": "art/cover-v2.png", "sha256": "a1".repeat(32) }] });
    for x in [&a, &b] {
        h.put(x, "project.json", &format!("{about:#}"));
        assert!(h.look(x), "{:?}", h.store.differences(&x.id));
        let now = h.get(x);
        assert_eq!((&*now.name, now.icon.as_ref()), ("shop", Some(&icon)));
        assert_eq!(now.mode.as_deref(), Some("images"));
        let approved = &now.approved.unwrap()[0];
        assert_eq!((&*approved.file, approved.sha256.len()), ("art/cover-v2.png", 64));
        let app = &now.policy.apps()[0];
        assert_eq!((&*app.id, &*app.skills[0].name, app.tools[0].own), ("recordly", "cut", false));
        // The app has nothing to write, so the file has everything already.
        assert!(h.is_same(x) && h.waits() == 0);
    }
    let paths = |x: &Agent| {
        let d = h.get(x).documents.unwrap();
        d.sources.into_iter().map(|own| own.path).collect::<Vec<_>>()
    };
    assert_eq!((paths(&a), paths(&b)), (vec!["docs".into(), full], vec!["docs".to_owned()]));
    // What somebody takes out is gone.
    h.put(&b, "project.json", "{ \"name\": \"shop\" }");
    assert!(h.look(&b));
    let now = h.get(&b);
    assert!(now.icon.is_none() && now.policy.checks.is_empty() && now.policy.apps().is_empty());
    assert!(now.mode.is_none() && now.approved.is_none());
}
#[test]
fn both_have_changed_a_file() {
    let h = home("both");
    let a = h.agent("one");
    h.rules(&a, &["First rule", "Second rule", "Third rule"]);
    // Somebody adds one, and the app adds another one before it has looked.
    h.put(&a, "rules.md", "- First rule\n- Second rule\n- Third rule\n- By hand\n");
    h.change(&a, |x| x.policy.rules.push(note("By the app")));
    let all = ["First rule", "Second rule", "Third rule", "By hand", "By the app"];
    assert_eq!(h.texts_of(&a), all);
    assert_eq!(h.text(&a, "rules.md").lines().count(), 5);
    assert!(h.store.differences(&a.id).unwrap().is_empty() && h.is_same(&a));
    // The same rule: both stay, and one question is left.
    let clash = |outside: &str, here: &str| {
        let text = h.text(&a, "rules.md").replace("Second rule", outside);
        h.put(&a, "rules.md", &text);
        // File and app timestamps have millisecond precision. Both writes can share a tick.
        let file = fs::File::options().write(true).open(h.at(&a, "files/rules.md")).unwrap();
        file.set_modified(UNIX_EPOCH + Duration::from_secs(1_700_000_000)).unwrap();
        drop(file);
        h.change(&a, |x| {
            let rule = x.policy.rules.iter_mut().find(|rule| rule.text == "Second rule").unwrap();
            *rule = note(here);
        });
        assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("rules.md", 0, "both")]);
        let both = h.store.clashes(&a.id).unwrap().remove(0);
        assert_eq!((&*both.parts[0].theirs, &*both.parts[0].ours), (outside, here));
        assert_eq!(both.theirs_at, 1_700_000_000_000.0);
        assert!(both.ours_at > both.theirs_at);
        let now = h.texts_of(&a);
        assert!(now.contains(&outside.to_owned()) && now.contains(&here.to_owned()), "{now:?}");
    };
    let back = || h.store.commit(&a.id, |x| h.store.rollback(x)).unwrap();
    for (keep, tied, stays, goes) in [
        (Keep::File, false, "Second by hand", "Second by the app"),
        (Keep::App, false, "Second by the app", "Second by hand"),
        (Keep::Newer, false, "Second by the app", "Second by hand"),
        (Keep::Newer, true, "Second by hand", "Second by the app"),
    ] {
        clash("Second by hand", "Second by the app");
        if tied {
            let mut both = h.store.clashes(&a.id).unwrap().remove(0);
            both.theirs_at = both.ours_at;
            h.store.write_clashes(&a.id, &both).unwrap();
        }
        h.store.decide_files(&a.id, None, keep).unwrap();
        let (now, text) = (h.texts_of(&a), h.text(&a, "rules.md"));
        assert!(now.contains(&stays.to_owned()) && !now.contains(&goes.to_owned()), "{now:?}");
        assert!(text.contains(stays) && !text.contains(goes), "{text}");
        assert!(h.store.clashes(&a.id).unwrap().is_empty() && h.is_same(&a));
        // The decision is one step back, and the rules go back to where they were for the next round.
        back();
        assert!(h.texts_of(&a).contains(&goes.to_owned()));
        h.rules(&a, &all);
        assert!(h.is_same(&a));
    }
    // Somebody answers the question in the file.
    clash("Second by hand", "Second by the app");
    h.put(&a, "rules.md", &h.text(&a, "rules.md").replace("- Second by hand\n", ""));
    assert!(h.look(&a) && h.store.clashes(&a.id).unwrap().is_empty());
    assert!(h.store.differences(&a.id).unwrap().is_empty());
}
#[test]
fn the_sides_of_a_conflict_are_joined() {
    let h = home("marks");
    let a = h.agent("one");
    h.rules(&a, &["First rule"]);
    let marked = "- First rule\n<<<<<<< HEAD\n- Mine\n=======\n- Theirs\n>>>>>>> main\n";
    h.put(&a, "rules.md", marked);
    assert!(h.look(&a));
    let mut all = h.texts_of(&a);
    all.sort();
    assert_eq!(all, ["First rule", "Mine", "Theirs"]);
    assert!(!h.text(&a, "rules.md").contains("<<<") && h.is_same(&a));
}
fn approved(file: &str) -> ApprovedWork {
    ApprovedWork { file: file.into(), sha256: "a1".repeat(32), stamp: None }
}
#[test]
fn a_conflict_in_project_json_is_joined() {
    let h = home("json-marks");
    let a = h.agent("one");
    h.change(&a, |x| x.approved = Some(vec![approved("b.png")]));
    // Two people have approved a file each, and a source control puts its marks inside of an entry.
    let own = |file: &str| format!("\"file\": \"{file}\",\n\"sha256\": \"{}\"\n", "a1".repeat(32));
    let marks = format!("<<<<<<< HEAD\n{}=======\n{}>>>>>>> main\n", own("a.png"), own("c.png"));
    let text = h.text(&a, "project.json");
    let text = text.replace("\"approved\": [\n", &format!("\"approved\": [\n{{\n{marks}}},\n"));
    h.put(&a, "project.json", &text.replace("\"format\": 1,", "\"format\": 1,\n  \"ours\": true,"));
    assert!(h.look(&a), "{:?}", h.store.differences(&a.id));
    let all: Vec<_> = h.get(&a).approved.unwrap().into_iter().map(|own| own.file).collect();
    assert_eq!(all.len(), 3, "{all:?}");
    let text = h.text(&a, "project.json");
    assert!(!text.contains("<<<") && text.contains("\"ours\": true") && h.is_same(&a));
}
#[test]
fn what_is_deleted_outside() {
    let h = home("deleted");
    let a = h.agent("one");
    h.rules(&a, &["First rule"]);
    h.change(&a, |x| x.policy.skills = Some(vec![skill("tea", "Boil"), skill("soup", "Cook")]));
    // A file of the project itself comes back. To have no rules, somebody empties it.
    fs::remove_file(h.at(&a, "files/rules.md")).unwrap();
    assert!(!h.look(&a) && h.is_same(&a));
    assert_eq!(h.text(&a, "rules.md"), "- First rule\n");
    h.put(&a, "rules.md", "");
    assert!(h.look(&a) && h.texts_of(&a).is_empty());
    // A skill goes with its file, but not in the moment when a source control brings a new one.
    fs::remove_dir_all(h.at(&a, "files/skills/tea")).unwrap();
    assert!(!h.look(&a));
    assert_eq!(h.get(&a).policy.skills().len(), 2);
    std::thread::sleep(QUIET + Duration::from_millis(100));
    assert!(h.look(&a));
    assert_eq!(h.get(&a).policy.skills()[0].name, "soup");
    h.store.commit(&a.id, |x| h.store.rollback(x)).unwrap();
    assert!(h.text(&a, "skills/tea/SKILL.md").contains("Boil") && h.is_same(&a));
    // The whole folder is gone. That is no wish of anybody.
    for act in [false, true] {
        fs::remove_dir_all(h.at(&a, "files")).unwrap();
        match act {
            true => h.change(&a, |x| x.policy.instructions = Some("Build".into())),
            false => h.store.settle_files().unwrap(),
        }
        assert_eq!(h.get(&a).policy.skills().len(), 2);
        assert!(h.is_same(&a) && h.text(&a, "skills/soup/SKILL.md").contains("Cook"));
    }
    // Somebody cleans up, and is not done yet.
    fs::remove_dir_all(h.at(&a, "files/skills")).unwrap();
    fs::remove_file(h.at(&a, "files/project.json")).unwrap();
    std::thread::sleep(QUIET + Duration::from_millis(100));
    h.look(&a);
    assert_eq!(h.get(&a).policy.skills().len(), 2);
}
#[test]
fn a_file_that_somebody_is_writing_is_left_alone() {
    let h = home("busy");
    let a = h.agent("one");
    h.rules(&a, &["First rule"]);
    h.put(&a, "rules.md", "- Half a ru");
    let quiet = || h.store.look_at_files(&a.id, When::Quiet).unwrap();
    assert!(!quiet() && h.texts_of(&a) == ["First rule"]);
    std::thread::sleep(QUIET + Duration::from_millis(100));
    assert!(quiet() && h.texts_of(&a) == ["Half a ru"]);
    // A session that starts gets what is there.
    h.put(&a, "rules.md", "- Another rule\n");
    assert!(h.look(&a) && h.texts_of(&a) == ["Another rule"]);
}
#[test]
fn many_skills_and_how_many_a_project_can_have() {
    let h = home("skills");
    let a = h.agent("one");
    let put = |from: usize, to: usize| {
        for n in from..to {
            fs::create_dir_all(h.at(&a, &format!("files/skills/skill-{n:02}"))).unwrap();
            h.put(&a, &format!("skills/skill-{n:02}/SKILL.md"), &format!("Step {n}"));
        }
    };
    h.look(&a);
    put(0, 13);
    assert!(h.look(&a));
    // 0.21.0 can not list a project with more, so somebody has to say yes first.
    assert_eq!(h.get(&a).policy.skills().len(), 12);
    assert_eq!(
        said(&h.store.differences(&a.id).unwrap()),
        [("skills/skill-12/SKILL.md", 0, "many")]
    );
    h.change(&a, |x| x.settings.allow_more_skills = Some(true));
    assert!(h.look(&a) && h.store.differences(&a.id).unwrap().is_empty());
    put(13, 65);
    assert!(h.look(&a));
    assert_eq!(h.get(&a).policy.skills().len(), 64);
    assert_eq!(h.store.differences(&a.id).unwrap().len(), 1);
}
#[test]
fn the_app_changes_the_project_while_somebody_looks() {
    let h = home("meanwhile");
    let a = h.agent("one");
    h.rules(&a, &["First rule"]);
    let other = Store::open_in(&h.store.dir).unwrap();
    for n in 0..20 {
        h.put(&a, "rules.md", &format!("{}- By hand {n}\n", h.text(&a, "rules.md")));
        std::thread::scope(|threads| {
            threads.spawn(|| h.desk.0.len());
            let id = a.id.clone();
            let other = Store::open_in(&other.dir).unwrap();
            threads.spawn(move || {
                other
                    .commit(&id, |x| Ok(x.policy.rules.push(note(&format!("By the app {n}")))))
                    .unwrap();
            });
            h.look(&a);
        });
    }
    h.look(&a);
    assert_eq!(h.texts_of(&a).len(), 41, "{}", h.text(&a, "rules.md"));
    assert!(h.is_same(&a) && h.store.clashes(&a.id).unwrap().is_empty());
}
#[test]
fn a_program_that_ends_after_the_change_is_repaired_at_the_next_start() {
    let h = home("ended");
    let a = h.agent("one");
    let ended = |change: &dyn Fn(&mut Agent)| {
        h.store
            .transaction(|| {
                h.store.commit(&a.id, |x| Ok(change(x)))?;
                // The program is gone before it can write a file.
                h.store.staged.borrow_mut().clear();
                Ok(())
            })
            .unwrap();
    };
    ended(&|x| x.policy.rules = vec![note("First rule")]);
    ended(&|x| x.policy.rules.push(note("Second rule")));
    assert_eq!((h.text(&a, "rules.md"), h.waits()), (String::new(), 1));
    h.store.settle_files().unwrap();
    assert_eq!(h.text(&a, "rules.md"), "- First rule\n- Second rule\n");
    assert!(h.is_same(&a) && h.waits() == 0);
    // The next save repairs it as well.
    ended(&|x| x.policy.rules.clear());
    h.change(&a, |x| x.policy.instructions = Some("Build".into()));
    assert!(h.is_same(&a) && h.text(&a, "rules.md").is_empty());
}
#[test]
fn a_change_of_an_older_version_comes_into_the_files() {
    let h = home("older");
    let (a, b) = (h.agent("one"), h.agent("two"));
    let mut old = h.store.get(&a.id).unwrap();
    old.policy.rules = vec![note("Written by 0.21.0")];
    let set = |id: &str, body: &str| {
        h.store.db.execute("UPDATE agents SET body=? WHERE id=?", [body, id]).unwrap()
    };
    set(&a.id, &fledgent_js::text(&old));
    // One project that can not be read does not stop the others.
    set(&b.id, "{");
    h.store.settle_files().unwrap();
    assert_eq!(h.text(&a, "rules.md"), "- Written by 0.21.0\n");
    // A home from before these files has none of it, and gets everything at the start.
    h.store.db.execute_batch("DROP TABLE project_files; DROP TABLE project_problems").unwrap();
    fs::remove_dir_all(h.desk.at("data/projects")).unwrap();
    let store = Store::open_in(&h.store.dir).unwrap();
    store.settle_files().unwrap();
    assert_eq!(h.text(&a, "rules.md"), "- Written by 0.21.0\n");
    assert!(h.text(&a, "project.json").contains("one"));
}
#[test]
fn the_command_line_needs_no_start_of_the_app() {
    let h = home("first");
    let a = h.agent("one");
    h.rules(&a, &["Use tabs"]);
    for restore in [false, true] {
        h.store.db.execute_batch("DELETE FROM project_files").unwrap();
        fs::remove_dir_all(h.desk.at("data/projects")).unwrap();
        assert_eq!(
            said(&h.store.show_files(&world(&h.desk, &[]), &a.id, restore).unwrap().differences),
            []
        );
        assert_eq!(h.text(&a, "rules.md"), "- Use tabs\n");
    }
}
#[test]
fn the_database_is_free_while_files_are_written() {
    let h = home("free");
    let a = h.agent("one");
    let other = Store::open_in(&h.store.dir).unwrap();
    other.db.busy_timeout(Duration::ZERO).unwrap();
    h.store
        .transaction(|| {
            h.store.commit(&a.id, |x| Ok(x.policy.rules = vec![note("First rule")]))?;
            h.store.staged.borrow_mut().clear();
            Ok(())
        })
        .unwrap();
    // At each step another program changes the same rules, and nobody has to wait for anybody.
    let count = AtomicUsize::new(0);
    let (sender, steps) = std::sync::mpsc::channel::<Step>();
    let (answer, answers) = std::sync::mpsc::channel::<bool>();
    let (sender, answers) = (std::sync::Mutex::new(sender), std::sync::Mutex::new(answers));
    std::thread::scope(|threads| {
        let id = a.id.clone();
        threads.spawn(move || {
            for (n, _) in steps.iter().enumerate() {
                let done = other.transaction(|| {
                    other.commit(&id, |x| {
                        Ok(x.policy.rules.push(note(&format!("Rule of step {n}"))))
                    })?;
                    other.staged.borrow_mut().clear();
                    Ok(())
                });
                answer.send(done.is_ok()).unwrap();
            }
        });
        let hook = |step: Step, _: &str| {
            if count.fetch_add(1, Ordering::Relaxed) < 12 {
                sender.lock().unwrap().send(step).unwrap();
                assert!(answers.lock().unwrap().recv().unwrap(), "{step:?}");
            }
            Ok(())
        };
        h.store.write_files(&a.id, When::Now, &hook).unwrap();
        drop(sender);
    });
    assert_eq!(h.text(&a, "rules.md").lines().count(), 13);
    assert!(h.is_same(&a) && h.waits() == 0);
}
#[test]
fn many_programs_change_one_project() {
    let h = home("many");
    let a = h.agent("one");
    std::thread::scope(|threads| {
        for n in 0..30 {
            let (dir, id) = (h.store.dir.clone(), a.id.clone());
            threads.spawn(move || {
                let store = Store::open_in(&dir).unwrap();
                let rule = note(&format!("Rule number {n}"));
                store.commit(&id, |x| Ok(x.policy.rules.push(rule))).unwrap();
            });
        }
    });
    h.store.write_waiting().unwrap();
    assert_eq!((h.text(&a, "rules.md").lines().count(), h.waits()), (30, 0));
    assert!(h.is_same(&a));
}
#[test]
fn a_file_that_can_not_be_written_never_fails_the_change() {
    let h = home("blocked");
    let a = h.agent("one");
    fs::create_dir_all(h.at(&a, "files/rules.md")).unwrap();
    h.rules(&a, &["First rule"]);
    h.change(&a, |x| x.policy.instructions = Some("Build".into()));
    assert_eq!(h.store.get(&a.id).unwrap().policy.rules.len(), 1);
    assert_eq!(h.text(&a, "instructions.md"), "Build\n");
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("rules.md", 0, "folder")]);
    assert_eq!(h.waits(), 1);
    fs::remove_dir(h.at(&a, "files/rules.md")).unwrap();
    h.store.write_waiting().unwrap();
    assert!(h.store.differences(&a.id).unwrap().is_empty() && h.is_same(&a));
    // The whole folder leads to another place.
    let other = h.desk.at("other");
    fs::create_dir(&other).unwrap();
    fs::remove_dir_all(h.desk.at("data/projects")).unwrap();
    crate::testing::link(&other, &h.desk.at("data/projects"));
    h.rules(&a, &["Second rule"]);
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("", 0, "link")]);
    assert_eq!(fs::read_dir(&other).unwrap().count(), 0);
}
#[test]
fn a_change_that_fails_writes_nothing_and_a_project_takes_its_files_along() {
    let h = home("gone");
    let (a, b) = (h.agent("one"), h.agent("two"));
    h.rules(&a, &["First rule"]);
    let failed: Res<()> = h.store.transaction(|| {
        h.store.commit(&a.id, |x| Ok(x.policy.rules.clear()))?;
        Err(fault!("serverMissing"))
    });
    assert!(failed.is_err() && h.waits() == 0);
    assert_eq!(h.text(&a, "rules.md"), "- First rule\n");
    h.store.remove(&a.id).unwrap();
    assert!(fs::metadata(h.desk.at(&format!("data/projects/{}", a.id))).is_err());
    // The program ends before the files of the other one are gone.
    h.store
        .transaction(|| {
            h.store.remove(&b.id)?;
            h.store.staged.borrow_mut().clear();
            Ok(())
        })
        .unwrap();
    assert!(fs::metadata(h.at(&b, "files")).is_ok());
    h.store.settle_files().unwrap();
    assert!(fs::metadata(h.desk.at(&format!("data/projects/{}", b.id))).is_err());
    let left = "SELECT count(*) FROM project_files";
    assert_eq!(h.store.db.query_row(left, [], |r| r.get::<_, i64>(0)).unwrap(), 0);
}
#[test]
fn every_reason_has_a_text() {
    // The page shows them, so the texts are not in this program. See `packages/contracts/written.ts`.
    let file = |path: &str| {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        fs::read_to_string(root.join(path)).unwrap()
    };
    let list = file("packages/contracts/written.ts");
    let texts = ["en", "vi"].map(|l| file(&format!("packages/i18n/locales/{l}/settings.ts")));
    for why in Why::all() {
        let code = why.code();
        assert!(list.contains(&format!("  '{code}',")), "{code}");
        assert!(texts.iter().all(|text| text.contains(&format!("  file_{code}:"))), "{code}");
    }
}

/// A new field of the icon would be lost on the way to another computer.
#[test]
fn a_file_has_every_field_of_an_icon() {
    let all: Value = serde_json::from_str(include_str!("../../contracts.json")).unwrap();
    fn find(v: &Value, found: &mut Vec<BTreeSet<String>>) {
        match v {
            Value::Array(all) => all.iter().for_each(|v| find(v, found)),
            Value::Object(all) => {
                let names = |f: &Vec<Value>| {
                    f.iter().filter_map(|f| f[0].as_str().map(str::to_owned)).collect()
                };
                found.extend(all.get("fields").and_then(Value::as_array).map(names));
                all.values().for_each(|v| find(v, found));
            }
            _ => {}
        }
    }
    let mut found = Vec::new();
    find(&all["schemas"], &mut found);
    found.retain(|names| names.contains("shape") && names.contains("motion"));
    assert!(!found.is_empty());
    let wanted: BTreeSet<_> = files::ICON.iter().map(|name| name.to_string()).collect();
    assert!(found.iter().all(|names| *names == wanted), "{found:?}");
}
