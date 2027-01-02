//! Projects from before the files counted, and what stays for 30 days.
use super::*;

/// A project as the version before this one leaves it: with files that do not count.
fn before(h: &Home, name: &str) -> Agent {
    let a = h.agent(name);
    h.rules(&a, &["First rule"]);
    h.store.db.execute("DELETE FROM project_places WHERE agent=?", [&a.id]).unwrap();
    a
}
fn counts(h: &Home, a: &Agent) -> bool {
    h.store.files_count(&a.id).unwrap()
}
/// The folders of `backup` or `removed`.
fn folders(h: &Home, name: &str) -> Vec<String> {
    let all = fs::read_dir(h.desk.at(&format!("data/{name}"))).into_iter().flatten();
    let mut all: Vec<String> =
        all.map(|entry| entry.unwrap().file_name().into_string().unwrap()).collect();
    all.sort();
    all
}
fn saved(h: &Home) -> Store {
    let day = folders(h, "backup").remove(0);
    fs::create_dir(h.desk.at("old")).unwrap();
    fs::copy(h.desk.at(&format!("data/backup/{day}/agents.db")), h.desk.at("old/agents.db"))
        .unwrap();
    Store::open_in(&h.desk.at("old")).unwrap()
}

/// Gives a folder a date of two hours ago.
fn age(path: &str) {
    let mut way = fs::File::options();
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        // Changing the date of a folder is all that is asked for.
        way.access_mode(0x100).custom_flags(0x0200_0000);
    }
    #[cfg(not(windows))]
    way.read(true);
    let at = std::time::SystemTime::now() - Duration::from_secs(7200);
    way.open(path).unwrap().set_modified(at).unwrap();
}

#[test]
fn projects_are_moved_one_by_one_with_a_backup_from_before() {
    let h = home("moved");
    let all: Vec<Agent> =
        ["one", "two", "three", "four", "five"].map(|name| before(&h, name)).into();
    // Something else is in the place of its files.
    fs::remove_dir_all(h.at(&all[1], "files")).unwrap();
    fs::write(h.at(&all[1], "files"), "mine").unwrap();
    // Somebody edited this one while it did not count yet, and broke another one.
    h.put(&all[2], "rules.md", "- First rule\n- By hand\n");
    h.put(&all[3], "project.json", "{");
    h.store.settle_files().unwrap();
    assert_eq!(
        all.iter().map(|a| counts(&h, a)).collect::<Vec<_>>(),
        [true, false, true, true, true]
    );
    assert_eq!(said(&h.store.differences(&all[1].id).unwrap()), [("", 0, "folder")]);
    assert!(h.look(&all[2]) && !h.look(&all[3]));
    assert_eq!(said(&h.store.differences(&all[3].id).unwrap()), [("project.json", 1, "json")]);
    assert_eq!(h.texts_of(&all[2]), ["First rule", "By hand"]);
    assert_eq!(h.get(&all[2]).events[0].kind, "files");
    // The copy is from before the first of them counted.
    let old = saved(&h);
    for a in &all {
        assert_eq!(old.get(&a.id).unwrap().policy.rules.len(), 1);
        assert!(!old.files_count(&a.id).unwrap());
    }
    // A second start does nothing. The last one follows when its folder is free.
    h.store.settle_files().unwrap();
    assert!(!counts(&h, &all[1]) && folders(&h, "backup").len() == 1);
    fs::remove_file(h.at(&all[1], "files")).unwrap();
    h.store.settle_files().unwrap();
    assert!(counts(&h, &all[1]) && h.is_same(&all[1]));
}
#[test]
fn until_a_project_is_moved_its_database_counts() {
    let h = home("unmoved");
    let a = before(&h, "one");
    // There is no place for the copy.
    fs::write(h.desk.at("data/backup"), "mine").unwrap();
    h.put(&a, "rules.md", "- By hand\n");
    assert!(!h.look(&a) && !counts(&h, &a));
    assert_eq!(h.texts_of(&a), ["First rule"]);
    assert_eq!(said(&h.store.differences(&a.id).unwrap())[0].0, "");
    // A change in the app goes into the file, and the edit stays beside it.
    h.rules(&a, &["Second rule"]);
    assert_eq!(
        (h.texts_of(&a), h.text(&a, "rules.md")),
        (vec!["Second rule".into()], "- Second rule\n".into())
    );
    let kept = fs::read_dir(h.at(&a, "kept")).unwrap().next().unwrap().unwrap().path();
    assert_eq!(fs::read_to_string(kept).unwrap(), "- By hand\n");
    fs::remove_file(h.desk.at("data/backup")).unwrap();
    h.look(&a);
    assert!(counts(&h, &a) && h.store.differences(&a.id).unwrap().is_empty());
}
#[test]
fn a_text_that_would_not_come_back_keeps_the_database_counting() {
    let h = home("lost");
    let a = before(&h, "one");
    // As if the library had lost a rule on the way.
    let set = "UPDATE project_files SET seen='- Another rule\n' WHERE path='rules.md'";
    h.store.db.execute(set, []).unwrap();
    h.put(&a, "rules.md", "- Another rule\n");
    assert!(!h.look(&a) && !counts(&h, &a));
    assert_eq!(h.texts_of(&a), ["First rule"]);
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("rules.md", 1, "changed")]);
    assert!(folders(&h, "backup").is_empty());
}
#[test]
fn a_move_that_has_ended_in_the_middle_goes_on() {
    let h = home("middle");
    let a = before(&h, "one");
    // The program ended while it copied, and after that one day had a copy already.
    fs::create_dir_all(h.desk.at("data/backup/.part-1")).unwrap();
    fs::write(h.desk.at("data/backup/.part-1/agents.db"), "half").unwrap();
    h.store.settle_files().unwrap();
    assert!(counts(&h, &a));
    // Another window can still be at work on it, until it is an hour old.
    assert_eq!(folders(&h, "backup")[0], ".part-1");
    age(&h.desk.at("data/backup/.part-1"));
    h.store.settle_files().unwrap();
    let day = folders(&h, "backup");
    assert!(day.len() == 1 && day[0].len() == 10, "{day:?}");
    let b = before(&h, "two");
    let first = fs::read(h.desk.at(&format!("data/backup/{}/agents.db", day[0]))).unwrap();
    h.store.settle_files().unwrap();
    assert!(counts(&h, &b) && folders(&h, "backup") == day);
    // The first copy of a day is the one from before.
    assert_eq!(fs::read(h.desk.at(&format!("data/backup/{}/agents.db", day[0]))).unwrap(), first);
}
#[test]
fn a_new_project_needs_no_copy() {
    let h = home("fresh");
    let a = h.agent("one");
    assert!(counts(&h, &a));
    h.store.settle_files().unwrap();
    assert!(folders(&h, "backup").is_empty());
}
#[test]
fn the_files_of_a_deleted_project_stay_for_a_month() {
    let h = home("removed");
    let (a, b) = (h.agent("one"), h.agent("two"));
    h.rules(&a, &["First rule"]);
    h.store.remove(&a.id).unwrap();
    assert!(fs::metadata(h.desk.at(&format!("data/projects/{}", a.id))).is_err());
    let all = folders(&h, "removed");
    assert!(all.len() == 1 && all[0].ends_with(&a.id), "{all:?}");
    let at = |name: &str| h.desk.at(&format!("data/removed/{}/{name}", all[0]));
    assert_eq!(fs::read_to_string(at("files/rules.md")).unwrap(), "- First rule\n");
    assert!(fs::read_to_string(at("place.json")).unwrap().contains("one"));
    assert!(fs::metadata(at("files.lock")).is_err());
    // Only folders of this app that are old enough go.
    for name in ["removed/2026-01-01-old", "backup/2026-01-01", "backup/mine", "removed/2026-01-01"]
    {
        fs::create_dir_all(h.desk.at(&format!("data/{name}/files"))).unwrap();
    }
    fs::write(h.desk.at("data/backup/2026-01-02"), "a file").unwrap();
    h.store.settle_files().unwrap();
    assert_eq!(folders(&h, "backup"), ["2026-01-02", "mine"]);
    assert_eq!(folders(&h, "removed"), all);
    assert!(fs::metadata(h.at(&b, "files")).is_ok());
}
