use super::*;
use crate::{
    agent::create,
    fault,
    testing::Desk,
    types::{Agent, Client, Note, NoteSource, Origin},
};
use fledgent_files::Step;
use std::{
    fs,
    sync::atomic::{AtomicUsize, Ordering},
};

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
    /// Everything that is on the disk, as the library reads it.
    fn read(&self, a: &Agent) -> files::Texts {
        files::read(&place(&self.store.dir, &a.id)).texts
    }
    fn is_same(&self, a: &Agent) -> bool {
        let found = self.store.compare_files(&a.id).unwrap();
        let mut all = self.read(a);
        // Two files stay when they have nothing any more.
        all.retain(|_, text| !text.is_empty());
        found.is_empty() && all == texts(&self.store.get(&a.id).unwrap())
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
fn an_edit_outside_is_shown_and_the_database_counts() {
    let h = home("edit");
    let a = h.agent("one");
    h.rules(&a, &["First rule", "Second rule"]);
    h.change(&a, |x| x.policy.skills = Some(vec![skill("tea", "Boil")]));
    let edit = "# Mine\n\n- First rule\n- Second rule\n- Third rule\n";
    h.put(&a, "rules.md", edit);
    h.put(&a, "project.json", "{");
    let found = h.store.compare_files(&a.id).unwrap();
    assert_eq!(said(&found), [("project.json", 1, "json"), ("rules.md", 5, "changed")]);
    // It stays as it is, and the app goes on with its own.
    assert_eq!(h.text(&a, "rules.md"), edit);
    assert_eq!(h.store.get(&a.id).unwrap().policy.rules.len(), 2);
    assert_eq!(h.store.differences(&a.id).unwrap(), found);
    // Changing something else does not touch the file, and a new rule does.
    h.change(&a, |x| x.policy.instructions = Some("Build".into()));
    assert_eq!(h.text(&a, "rules.md"), edit);
    h.rules(&a, &["First rule", "Second rule", "Own rule"]);
    assert_eq!(h.text(&a, "rules.md"), "# Mine\n\n- First rule\n- Second rule\n- Own rule\n");
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("project.json", 1, "json")]);
    let kept = || {
        let list = fs::read_dir(h.at(&a, "kept")).into_iter().flatten().flatten();
        list.map(|e| fs::read_to_string(e.path()).unwrap()).collect::<String>()
    };
    assert!(kept().contains("Third rule"));
    // One click brings everything back to the text of the app.
    assert!(h.store.restore_files(&a.id).unwrap().is_empty());
    assert!(h.text(&a, "project.json").contains("one") && kept().contains('{'));
}
#[test]
fn what_is_deleted_outside_comes_back() {
    let h = home("deleted");
    let a = h.agent("one");
    h.rules(&a, &["First rule"]);
    h.change(&a, |x| x.policy.skills = Some(vec![skill("tea", "Boil")]));
    fs::remove_file(h.at(&a, "files/rules.md")).unwrap();
    assert!(h.is_same(&a));
    fs::remove_dir_all(h.at(&a, "files")).unwrap();
    // Without these files everything works as before, and they are made again.
    assert_eq!(h.store.get(&a.id).unwrap().policy.rules.len(), 1);
    h.store.settle_files().unwrap();
    assert!(h.is_same(&a));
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
        assert_eq!(said(&h.store.show_files(&a.id, restore).unwrap().differences), []);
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
        h.store.write_files(&a.id, &hook).unwrap();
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
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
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
