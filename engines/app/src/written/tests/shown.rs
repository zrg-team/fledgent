//! What the page shows about the files, and what somebody can decide there.
use super::*;
use crate::home::World;

fn shown(h: &Home, world: &World, a: &Agent) -> Shown {
    h.store.show_files(world, &a.id, false).unwrap()
}
fn lines(all: &[String]) -> Vec<&str> {
    all.iter().map(String::as_str).collect()
}

#[test]
fn a_change_from_outside_is_shown_and_can_be_taken_back() {
    let h = home("edits");
    let world = crate::testing::world(&h.desk, &[]);
    let a = h.agent("one");
    h.change(&a, |x| {
        x.policy.instructions = Some("Build first.\nThen test.".into());
        x.policy.rules = vec![note("First rule"), note("Second rule")];
        x.policy.skills = Some(vec![skill("tea", "Boil water.")]);
    });
    let now = shown(&h, &world, &a);
    let all: Vec<(&str, usize)> = now.all.iter().map(|x| (&*x.file, x.count)).collect();
    let count = [("instructions.md", 2), ("project.json", 1), ("rules.md", 2)];
    assert_eq!(all, [&count[..], &[("skills/tea/SKILL.md", 1)]].concat());
    assert!(now.edits.is_empty(), "what the app writes is no change from outside");

    // Two changes in a row are one.
    h.put(&a, "rules.md", "- First rule\n- Another rule\n");
    h.look(&a);
    h.put(&a, "rules.md", "- First rule\n- Another rule\n- Third rule\n");
    let edit = &shown(&h, &world, &a).edits[0];
    assert_eq!((&*edit.file, lines(&edit.less)), ("rules.md", vec!["- Second rule"]));
    assert_eq!(lines(&edit.more), ["- Another rule", "- Third rule"]);
    h.store.undo_edit(&a.id, "rules.md").unwrap();
    assert_eq!(h.texts_of(&a), ["First rule", "Second rule"]);
    assert_eq!(h.text(&a, "rules.md"), "- First rule\n- Second rule\n");
    assert!(shown(&h, &world, &a).edits.is_empty() && h.is_same(&a));

    // A skill that is gone, and one that is new.
    fs::remove_dir_all(h.at(&a, "files/skills/tea")).unwrap();
    std::thread::sleep(QUIET + Duration::from_millis(200));
    assert_eq!(shown(&h, &world, &a).edits[0].file, "skills/tea/SKILL.md");
    assert!(h.get(&a).policy.skills().is_empty());
    h.store.undo_edit(&a.id, "skills/tea/SKILL.md").unwrap();
    assert!(h.text(&a, "skills/tea/SKILL.md").contains("Boil water."));
    fs::create_dir_all(h.at(&a, "files/skills/cake")).unwrap();
    h.put(&a, "skills/cake/SKILL.md", "---\nname: cake\ndescription: Bakes\n---\n\nBake.\n");
    assert!(shown(&h, &world, &a).edits[0].less.is_empty());
    h.store.undo_edit(&a.id, "skills/cake/SKILL.md").unwrap();
    assert!(fs::metadata(h.at(&a, "files/skills/cake")).is_err());

    // The text from before is only there for a day, also when nobody edits anything after that.
    h.put(&a, "rules.md", "- Only this rule\n");
    h.look(&a);
    let count = || -> i64 {
        let sql = "SELECT count(*) FROM project_edits";
        h.store.sql(sql).unwrap().query_row([], |r| r.get(0)).unwrap()
    };
    h.store.settle_files().unwrap();
    assert_eq!(count(), 1);
    h.store.sql("UPDATE project_edits SET at=at-90000000").unwrap().execute([]).unwrap();
    h.store.settle_files().unwrap();
    assert_eq!(count(), 0);

    // Somebody puts the old text back by hand, so nothing has changed.
    h.put(&a, "instructions.md", "Something else.\n");
    h.look(&a);
    h.put(&a, "instructions.md", "Build first.\nThen test.\n");
    assert!(shown(&h, &world, &a).edits.is_empty());
    // The app has changed it since. Taking back the old change would lose that.
    h.put(&a, "instructions.md", "Something else.\n");
    h.look(&a);
    h.change(&a, |x| x.policy.instructions = Some("The newest.".into()));
    assert!(shown(&h, &world, &a).edits.is_empty());
    let refused = h.store.undo_edit(&a.id, "instructions.md").unwrap_err();
    assert_eq!(refused.0.code(), Some("versionChanged"));
    assert_eq!(h.text(&a, "instructions.md"), "The newest.\n");
}
#[test]
fn a_file_that_was_empty_is_empty_again() {
    let h = home("emptied");
    let world = crate::testing::world(&h.desk, &[]);
    let a = h.agent("one");
    for to in [Choice::Managed, Choice::Project] {
        h.store.move_to(&world, &a.id, &Wish { to, ..Wish::default() }).unwrap();
        let file = h.store.place_of(&a.id).unwrap().files().join("rules.md");
        fs::write(&file, "- Theirs\n").unwrap();
        assert_eq!(shown(&h, &world, &a).edits.len(), 1);
        h.store.undo_edit(&a.id, "rules.md").unwrap();
        assert!(h.texts_of(&a).is_empty());
        assert_eq!(fs::read_to_string(&file).unwrap(), "", "{to:?}");
    }
}
#[test]
fn a_file_that_waits_because_of_a_key_says_where_and_goes_on_after_a_no() {
    let h = home("allow");
    let world = crate::testing::world(&h.desk, &[]);
    let a = h.agent("one");
    let wish = Wish { to: Choice::Project, ..Wish::default() };
    h.store.move_to(&world, &a.id, &wish).unwrap();
    h.change(&a, |x| x.policy.instructions = Some("Hi.\nThe password is Sommer2026!".into()));
    let now = shown(&h, &world, &a);
    assert_eq!(said(&now.differences), [("instructions.md", 2, "key")]);
    let key = &now.keys[0];
    assert_eq!((&*key.file, key.line), ("instructions.md", 2));
    assert!(!fledgent_js::text(&now).contains("Sommer2026!"));
    let brief = h.store.briefs().unwrap().remove(&a.id).unwrap();
    assert_eq!((brief.place, brief.check), (Choice::Project, 1));
    h.store.allow_keys(&a.id, &[key.id.clone()]).unwrap();
    let now = shown(&h, &world, &a);
    assert!(now.differences.is_empty() && now.keys.is_empty());
    let file = format!("{}/.fledgent/instructions.md", a.root);
    assert!(fs::read_to_string(file).unwrap().contains("Sommer2026!"));
    let next = h.store.briefs().unwrap().remove(&a.id).unwrap();
    assert!(next.check == 0 && next.mark != brief.mark);
}
