//! A project whose database is gone, and that somebody adds again.
use super::*;
use Choice::{Managed, Project};

/// The database is gone. Everything else of the data folder is still there.
fn without_database(h: Home) -> Home {
    let Home { desk, store } = h;
    drop(store);
    for end in ["", "-wal", "-shm"] {
        let _ = fs::remove_file(desk.at(&format!("data/agents.db{end}")));
    }
    let store = Store::open_in(&desk.at("data")).unwrap();
    assert!(store.roots().unwrap().is_empty());
    Home { desk, store }
}
fn again(h: &Home, name: &str) -> (Agent, bool) {
    h.store.add_again(create(&h.desk.at(name), "other", Client::Codex).unwrap()).unwrap()
}
fn full(h: &Home, name: &str) -> Agent {
    let a = h.agent(name);
    h.change(&a, |x| {
        x.mode = Some("images".into());
        x.policy.instructions = Some("Build first.".into());
        x.policy.rules = vec![note("First rule"), note("Second rule")];
        x.policy.skills = Some(vec![skill("tea", "Boil water."), skill("milk", "Warm it.")]);
    });
    a
}
fn names(a: &Agent) -> Vec<&str> {
    a.policy.skills().iter().map(|skill| &*skill.name).collect()
}

#[test]
fn managed_files_are_there_again_without_their_database() {
    let h = home("found");
    let (a, other) = (full(&h, "one"), full(&h, "two"));
    let had = h.read(&a);
    let h = without_database(h);
    // Somebody goes on writing, because these are files.
    h.put(&a, "rules.md", "- First rule\n- Second rule\n- By hand\n");
    let (b, found) = again(&h, "one");
    assert!(found && b.id == a.id, "everything that belongs to its ID is there again too");
    let now = h.get(&b);
    assert_eq!((&*now.name, now.mode.as_deref()), ("one", Some("images")));
    assert_eq!(now.client, Client::Codex, "what somebody has just chosen stays");
    assert_eq!(now.policy.instructions.as_deref(), Some("Build first."));
    assert_eq!(h.texts_of(&b), ["First rule", "Second rule", "By hand"]);
    assert_eq!(names(&now).len(), 2);
    assert!(h.is_same(&b) && h.store.clashes(&b.id).unwrap().is_empty());
    let edits = "SELECT count(*) FROM project_edits";
    let edits: i64 = h.store.db.query_row(edits, [], |r| r.get(0)).unwrap();
    assert_eq!(edits, 0, "nobody has just changed them");
    assert_eq!(h.read(&b)["skills/tea/SKILL.md"], had["skills/tea/SKILL.md"]);
    // The other one has not moved.
    assert_eq!(h.text(&other, "rules.md"), "- First rule\n- Second rule\n");
    assert_eq!(again(&h, "two").0.id, other.id);
}
#[test]
fn a_file_that_can_not_be_read_stays_as_it_is() {
    let h = home("found-broken");
    let a = full(&h, "one");
    let h = without_database(h);
    h.put(&a, "project.json", "{");
    fs::remove_file(h.at(&a, "files/instructions.md")).unwrap();
    let (b, _) = again(&h, "one");
    assert_eq!(said(&h.store.differences(&b.id).unwrap()), [("project.json", 1, "json")]);
    assert_eq!(h.text(&b, "project.json"), "{");
    assert_eq!((h.texts_of(&b).len(), names(&h.get(&b)).len()), (2, 2));
}
#[test]
fn more_skills_than_an_older_version_can_read_wait_for_a_yes() {
    let h = home("found-many");
    let a = h.agent("one");
    h.change(&a, |x| {
        x.settings.allow_more_skills = Some(true);
        x.policy.skills = Some((10..24).map(|n| skill(&format!("s-{n}"), "Boil water.")).collect());
    });
    let h = without_database(h);
    let (b, _) = again(&h, "one");
    let waits = [("skills/s-22/SKILL.md", 0, "many"), ("skills/s-23/SKILL.md", 0, "many")];
    assert_eq!(said(&h.store.differences(&b.id).unwrap()), waits);
    h.rules(&b, &["Something else is saved"]);
    assert!(h.text(&b, "skills/s-23/SKILL.md").contains("Boil water."), "no file is lost");
    h.change(&b, |x| x.settings.allow_more_skills = Some(true));
    assert!(h.look(&b));
    assert_eq!(names(&h.get(&b)).len(), 14);
    assert!(h.is_same(&b));
}
#[test]
fn what_was_learned_is_there_again_and_still_not_shared() {
    let h = home("found-learned");
    let (a, world) = (full(&h, "one"), world(&h.desk, &[]));
    let learned = |x: &mut Agent| {
        x.policy.rules[1].auto = Some(true);
        x.policy.skills.as_mut().unwrap()[0].auto = Some(true);
    };
    h.change(&a, learned);
    h.store.move_to(&world, &a.id, &Wish { to: Project, ..Wish::default() }).unwrap();
    let kept = fs::read_to_string(h.at(&a, "learned.json")).unwrap();
    let h = without_database(h);
    let (b, found) = again(&h, "one");
    assert!(found && b.id == a.id);
    assert_eq!(h.store.choice_of(&b.id).unwrap(), Managed);
    assert_eq!((h.texts_of(&b), names(&h.get(&b))), (vec!["Second rule".to_owned()], vec!["tea"]));
    let theirs = Wish { to: Project, join: true, theirs: true, ..Wish::default() };
    h.store.move_to(&world, &b.id, &theirs).unwrap();
    let now = h.get(&b);
    assert_eq!(h.texts_of(&b), ["First rule", "Second rule"]);
    assert_eq!(names(&now).len(), 2);
    let own: Vec<&str> =
        now.policy.rules.iter().filter(|r| r.auto == Some(true)).map(|r| &*r.text).collect();
    assert_eq!(own, ["Second rule"]);
    assert_eq!(fs::read_to_string(h.at(&b, "learned.json")).unwrap(), kept);
    assert_eq!(fs::read_to_string(h.desk.at("one/.fledgent/rules.md")).unwrap(), "- First rule\n");
}
#[test]
fn only_a_project_that_nobody_has_deleted_comes_back() {
    let h = home("found-not");
    let (gone, a) = (full(&h, "gone"), full(&h, "one"));
    h.store.remove(&gone.id).unwrap();
    let (b, found) = again(&h, "gone");
    assert!(!found && b.id != gone.id && h.texts_of(&b).is_empty());
    // Another folder has nothing to do with it, and a note that is not ours says nothing.
    fs::create_dir(h.desk.at("one-more")).unwrap();
    assert!(!again(&h, "one-more").1);
    let h = without_database(h);
    let note = h.at(&a, "place.json");
    let text = fs::read_to_string(&note).unwrap();
    let new = text.replace("\"format\": 1", "\"format\": 2");
    for wrong in ["{", "[]", &new, &text.replace(&a.id, &gone.id), &text.replace("one", "../one")] {
        assert_ne!(wrong, text);
        fs::write(&note, wrong).unwrap();
        assert_eq!(h.store.known_before(&a.root).unwrap(), None, "{wrong}");
    }
    fs::write(&note, &text).unwrap();
    assert_eq!(h.store.known_before(&a.root).unwrap(), Some(a.id));
}
#[test]
fn the_last_of_two_is_the_right_one() {
    let h = home("found-two");
    let a = full(&h, "one");
    let text = fs::read_to_string(h.at(&a, "place.json")).unwrap();
    let h = without_database(h);
    let older = format!("ra-{}", "0".repeat(24));
    fs::create_dir(h.desk.at(&format!("data/projects/{older}"))).unwrap();
    let note = h.desk.at(&format!("data/projects/{older}/place.json"));
    fs::write(&note, text.replace(&a.id, &older)).unwrap();
    let at = std::time::SystemTime::now() - Duration::from_secs(7200);
    fs::File::options().write(true).open(&note).unwrap().set_modified(at).unwrap();
    assert_eq!(again(&h, "one").0.id, a.id);
    assert!(fs::metadata(note).is_ok());
}
#[test]
fn when_it_can_not_be_added_its_files_stay() {
    let h = home("found-back");
    let a = full(&h, "one");
    let h = without_database(h);
    let (b, _) = again(&h, "one");
    h.store.let_go(&b.id).unwrap();
    assert!(h.store.roots().unwrap().is_empty() && h.waits() == 0);
    assert_eq!(h.text(&a, "rules.md"), "- First rule\n- Second rule\n");
    let (c, found) = again(&h, "one");
    assert!(found && c.id == a.id && h.is_same(&c));
    assert_eq!(h.texts_of(&c).len(), 2);
}
#[test]
fn a_project_is_found_in_the_folder_where_it_is_now() {
    let h = home("found-moved");
    let a = full(&h, "one");
    fs::rename(h.desk.at("one"), h.desk.at("new")).unwrap();
    h.store.relocate(&h.get(&a), &h.desk.at("new")).unwrap();
    let h = without_database(h);
    fs::create_dir(h.desk.at("one")).unwrap();
    assert!(!again(&h, "one").1);
    assert_eq!(again(&h, "new").0.id, a.id);
}
