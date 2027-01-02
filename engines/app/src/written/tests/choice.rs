//! Where the files are, and every way from one place to another.
use super::*;
use crate::{home::World, testing::world};
use Choice::{Ignored, Managed, Project};

/// The same programs as this test has, so Git is there.
fn computer(h: &Home) -> World {
    let vars: Vec<(String, String)> = std::env::vars().collect();
    let vars: Vec<(&str, &str)> =
        vars.iter().map(|(k, v)| (&**k, &**v)).filter(|(k, _)| !k.starts_with("GIT_")).collect();
    world(&h.desk, &vars)
}
fn git(h: &Home, a: &Agent, args: &[&str]) -> String {
    let mut run = std::process::Command::new("git");
    let own = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false"];
    let said = run.args(own).args(args).current_dir(&a.root).output().unwrap();
    assert!(said.status.success(), "{args:?} {}", String::from_utf8_lossy(&said.stderr));
    let _ = h;
    String::from_utf8(said.stdout).unwrap()
}
/// A project in Git that has something in every file.
fn project(h: &Home, name: &str) -> Agent {
    let a = h.agent(name);
    git(h, &a, &["init", "-q"]);
    h.change(&a, |x| {
        x.policy.instructions = Some("Build first.".into());
        x.policy.rules = vec![note("First rule"), note("Second rule")];
        x.policy.skills = Some(vec![skill("tea", "Boil water.")]);
    });
    a
}
fn wish(to: Choice) -> Wish {
    Wish { to, ..Wish::default() }
}
fn go(h: &Home, a: &Agent, to: Choice) -> Res<bool> {
    h.store.move_to(&computer(h), &a.id, &wish(to))
}
/// The program ends in the middle of a move.
fn ends_after(h: &Home, a: &Agent, to: Choice, step: u8) {
    h.store.stop_after(step);
    let ended = std::panic::AssertUnwindSafe(|| drop(go(h, a, to)));
    assert!(std::panic::catch_unwind(ended).is_err());
}
/// A file where the project has it now.
fn own(h: &Home, a: &Agent, name: &str) -> String {
    let file = h.store.place_of(&a.id).unwrap().files().join(name);
    fs::read_to_string(file).unwrap_or_default()
}
fn inside(h: &Home, a: &Agent) -> Vec<String> {
    let dir = std::path::Path::new(&a.root).join(".fledgent");
    let _ = h;
    let all = fs::read_dir(dir).into_iter().flatten().flatten();
    let mut all: Vec<String> = all.map(|e| e.file_name().into_string().unwrap()).collect();
    all.sort();
    all
}
fn code(problem: Res<bool>) -> String {
    problem.unwrap_err().0.code().unwrap_or("none").to_owned()
}

#[test]
fn all_six_ways_between_the_three_places() {
    let h = home("ways");
    let a = project(&h, "one");
    let before = h.get(&a);
    let wanted = texts(&before, false);
    for to in [Project, Ignored, Project, Managed, Ignored, Managed, Project] {
        assert!(!go(&h, &a, to).unwrap(), "{to:?} brings nothing new");
        let place = h.store.place_of(&a.id).unwrap();
        assert_eq!(files::read(&place).texts, wanted, "{to:?}");
        assert_eq!(h.store.compare_files(&a.id).unwrap(), [], "{to:?}");
        // What is in a place where it is not any more would be read by the next person.
        let (here, managed) = (inside(&h, &a), h.at(&a, "files"));
        assert_eq!(fs::metadata(managed).is_ok(), to == Managed, "{to:?}");
        match to {
            Managed => assert!(here.is_empty(), "{here:?}"),
            _ => assert_eq!(here.contains(&".gitignore".into()), to == Ignored, "{here:?}"),
        }
        let status = git(&h, &a, &["status", "--porcelain"]);
        assert_eq!(status.contains(".fledgent"), to == Project, "{to:?} {status}");
        // It goes on there: an edit counts, and the app writes to the same place.
        let edit = own(&h, &a, "rules.md") + "- By hand\n";
        fs::write(place.files().join("rules.md"), edit).unwrap();
        assert!(h.look(&a), "{to:?}");
        h.change(&a, |x| x.policy.rules.truncate(2));
        assert_eq!(own(&h, &a, "rules.md"), "- First rule\n- Second rule\n", "{to:?}");
    }
    assert_eq!(h.get(&a).policy.skills, before.policy.skills);
    assert!(!go(&h, &a, Project).unwrap(), "the same place again is nothing");
}
#[test]
fn a_key_never_goes_where_others_see_it() {
    let h = home("keys");
    let (a, world) = (project(&h, "one"), computer(&h));
    let key = "sk-ant-".to_owned() + &"aB3dE5gH7jK9mN1pQ2sT".repeat(2);
    h.change(&a, |x| x.policy.instructions = Some(format!("Build first.\n\nUse {key} there.")));
    assert_eq!(code(go(&h, &a, Project)), "filesKey");
    assert!(inside(&h, &a).is_empty() && fs::metadata(h.at(&a, "files")).is_ok());
    let plan = h.store.plan_files(&world, &a.id, Project).unwrap();
    assert_eq!(plan.files, ["instructions.md", "project.json", "rules.md", "skills/tea/SKILL.md"]);
    let found = &plan.keys[0];
    assert_eq!((&*found.file, found.line, &*found.hint), ("instructions.md", 3, "sk-a…"));
    assert!(!fledgent_js::text(&plan).contains(&key));
    // Nobody else sees the other two places.
    go(&h, &a, Ignored).unwrap();
    assert!(h.store.plan_files(&world, &a.id, Ignored).unwrap().keys.is_empty());
    h.change(&a, |x| x.policy.instructions = Some("Build first.".into()));
    go(&h, &a, Project).unwrap();
    // The same later: the file keeps its last text until somebody has taken it out.
    h.change(&a, |x| x.policy.rules.push(note(&format!("The token is {key}"))));
    assert_eq!(own(&h, &a, "rules.md"), "- First rule\n- Second rule\n");
    let found = h.store.compare_files(&a.id).unwrap();
    assert_eq!(said(&found), [("rules.md", 3, "key")]);
    h.change(&a, |x| drop(x.policy.rules.pop()));
    assert!(h.store.compare_files(&a.id).unwrap().is_empty());
}
#[test]
fn a_file_that_waits_or_is_gone_does_not_hold_the_others_back() {
    let h = home("leaves");
    let a = project(&h, "one");
    go(&h, &a, Project).unwrap();
    // To keep the files for oneself is a way out when one of them has a key.
    let key = "sk-ant-".to_owned() + &"aB3dE5gH7jK9mN1pQ2sT".repeat(2);
    h.change(&a, |x| x.policy.rules.push(note(&format!("The token is {key}"))));
    assert_eq!(h.store.differences(&a.id).unwrap()[0].why, "key");
    go(&h, &a, Managed).unwrap();
    assert!(own(&h, &a, "rules.md").contains(&key) && inside(&h, &a).is_empty());
    assert!(h.store.differences(&a.id).unwrap().is_empty() && h.is_same_there(&a));
    h.change(&a, |x| drop(x.policy.rules.pop()));
    // Nobody has said that a file which is gone should be empty.
    go(&h, &a, Project).unwrap();
    fs::remove_file(format!("{}/.fledgent/rules.md", a.root)).unwrap();
    go(&h, &a, Ignored).unwrap();
    assert_eq!(h.texts_of(&a), ["First rule", "Second rule"]);
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("rules.md", 0, "missing")]);
    go(&h, &a, Managed).unwrap();
    assert_eq!(own(&h, &a, "rules.md"), "- First rule\n- Second rule\n");
    assert!(h.is_same_there(&a));
}
#[test]
fn somebody_can_say_that_it_is_no_key() {
    let h = home("nokey");
    let (a, world) = (project(&h, "one"), computer(&h));
    h.change(&a, |x| x.policy.instructions = Some("The password is Sommer2026!".into()));
    let keys = h.store.plan_files(&world, &a.id, Project).unwrap().keys;
    let wish = Wish { no_keys: vec![keys[0].id.clone()], ..wish(Project) };
    h.store.move_to(&world, &a.id, &wish).unwrap();
    assert_eq!(own(&h, &a, "instructions.md"), "The password is Sommer2026!\n");
    // It stays like that, and another one is found.
    h.change(&a, |x| x.policy.instructions = Some("The password is Sommer2026! Hi".into()));
    assert!(own(&h, &a, "instructions.md").ends_with("Hi\n"));
    h.change(&a, |x| x.policy.instructions = Some("The password is Winter2027!".into()));
    assert_eq!(h.store.compare_files(&a.id).unwrap()[0].why, "key");
}
#[test]
fn files_that_are_there_already_are_asked_about_and_join() {
    let h = home("there");
    let (a, world) = (project(&h, "one"), computer(&h));
    let dir = format!("{}/.fledgent", a.root);
    fs::create_dir_all(format!("{dir}/skills/cake")).unwrap();
    fs::write(format!("{dir}/rules.md"), "- Theirs\n- First rule\n").unwrap();
    let cake = "---\nname: cake\ndescription: Bakes\n---\n\nBake.\n";
    fs::write(format!("{dir}/skills/cake/SKILL.md"), cake).unwrap();
    assert_eq!(code(go(&h, &a, Project)), "filesThere");
    assert_eq!(fs::read_to_string(format!("{dir}/rules.md")).unwrap(), "- Theirs\n- First rule\n");
    assert_eq!(
        h.store.plan_files(&world, &a.id, Project).unwrap().there,
        ["rules.md", "skills/cake/SKILL.md"]
    );
    assert!(h.store.move_to(&world, &a.id, &Wish { join: true, ..wish(Project) }).unwrap());
    let mut rules = h.texts_of(&a);
    rules.sort();
    assert_eq!(rules, ["First rule", "Second rule", "Theirs"]);
    assert_eq!(h.get(&a).policy.skills().len(), 2);
    assert!(h.is_same_there(&a));
}
#[test]
fn a_move_that_can_not_be_done_changes_nothing() {
    let h = home("refused");
    let (a, world) = (project(&h, "one"), computer(&h));
    // A broken file would be lost on the way.
    h.put(&a, "rules.md", "<<<<<<< HEAD\n- x\n");
    assert_eq!(code(go(&h, &a, Ignored)), "filesBroken");
    h.store.restore_files(&world, &a.id).unwrap();
    // Something else is in the place.
    fs::write(format!("{}/.fledgent", a.root), "mine").unwrap();
    assert_eq!(code(go(&h, &a, Project)), "filesFolder");
    fs::remove_file(format!("{}/.fledgent", a.root)).unwrap();
    h.desk.write("other/x", "");
    let at = std::path::Path::new(&a.root).join(".fledgent");
    crate::testing::link(&h.desk.at("other"), &at.to_string_lossy());
    assert_eq!(code(go(&h, &a, Project)), "filesLink");
    assert_eq!(fs::read_dir(h.desk.at("other")).unwrap().count(), 1);
    // Without a source control, nothing can leave them out.
    let b = h.agent("two");
    assert_eq!(code(go(&h, &b, Ignored)), "controlNone");
    for x in [&a, &b] {
        assert!(fs::metadata(h.at(x, "files")).is_ok());
        assert_eq!(h.store.choice_of(&x.id).unwrap(), Managed);
        assert!(h.store.compare_files(&x.id).unwrap().is_empty());
    }
}
#[test]
fn files_that_git_follows_already_can_not_be_left_out() {
    let h = home("followed");
    let a = project(&h, "one");
    go(&h, &a, Project).unwrap();
    git(&h, &a, &["add", "-A"]);
    git(&h, &a, &["commit", "-qm", "x"]);
    assert_eq!(code(go(&h, &a, Ignored)), "controlFollowed");
    assert_eq!(h.store.choice_of(&a.id).unwrap(), Project);
    go(&h, &a, Managed).unwrap();
    assert!(git(&h, &a, &["status", "--porcelain"]).contains(" D .fledgent/rules.md"));
}
#[test]
fn a_folder_that_is_gone_deletes_nothing_and_is_not_made_by_itself() {
    let h = home("lacks");
    let (a, world) = (project(&h, "one"), computer(&h));
    go(&h, &a, Ignored).unwrap();
    let dir = format!("{}/.fledgent", a.root);
    fs::remove_dir_all(&dir).unwrap();
    assert!(!h.look(&a));
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("", 0, "missing")]);
    h.rules(&a, &["First rule", "Newer"]);
    h.store.write_waiting().unwrap();
    assert!(fs::metadata(&dir).is_err(), "another branch can lack it");
    assert_eq!(h.texts_of(&a), ["First rule", "Newer"]);
    assert!(h.store.restore_files(&world, &a.id).unwrap().is_empty());
    assert_eq!(own(&h, &a, "rules.md"), "- First rule\n- Newer\n");
    assert!(own(&h, &a, ".gitignore").contains('*'));
    // One of several files is the same: nobody has asked for it.
    fs::remove_file(format!("{dir}/rules.md")).unwrap();
    assert!(!h.look(&a) && own(&h, &a, "rules.md").is_empty());
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("rules.md", 0, "missing")]);
    h.store.restore_files(&world, &a.id).unwrap();
    assert_eq!(own(&h, &a, "rules.md"), "- First rule\n- Newer\n");
    // The whole drive is away. Fledgent can keep the files then.
    fs::rename(&a.root, h.desk.at("away")).unwrap();
    assert!(!h.look(&a));
    assert_eq!(said(&h.store.differences(&a.id).unwrap()), [("", 0, "away")]);
    h.rules(&a, &["Newest"]);
    assert!(fs::metadata(&a.root).is_err());
    assert_eq!(h.store.restore_files(&world, &a.id).unwrap()[0].why, "away");
    fs::rename(h.desk.at("away"), &a.root).unwrap();
    assert!(!h.look(&a), "nothing was lost, and what waited is there");
    assert_eq!(own(&h, &a, "rules.md"), "- Newest\n");
    fs::rename(&a.root, h.desk.at("away")).unwrap();
    go(&h, &a, Managed).unwrap();
    assert_eq!(own(&h, &a, "rules.md"), "- Newest\n");
}
#[test]
fn a_move_that_has_ended_in_the_middle_is_taken_back_or_finished() {
    let h = home("half");
    let (a, world) = (project(&h, "one"), computer(&h));
    let dir = format!("{}/.fledgent", a.root);
    // It ended after the new files were written, and before they counted.
    ends_after(&h, &a, Ignored, 1);
    assert!(fs::metadata(format!("{dir}/rules.md")).is_ok());
    assert_eq!(h.store.choice_of(&a.id).unwrap(), Managed);
    h.store.finish_moves(&world);
    assert!(fs::metadata(&dir).is_err() && h.is_same_there(&a));
    // It ended when they counted, and the old ones were still there.
    ends_after(&h, &a, Ignored, 2);
    assert_eq!(h.store.choice_of(&a.id).unwrap(), Ignored);
    assert!(fs::metadata(h.at(&a, "files")).is_ok());
    h.store.finish_moves(&world);
    assert!(fs::metadata(h.at(&a, "files")).is_err() && h.is_same_there(&a));
    // Files of somebody else in the same folder are never part of it.
    fs::write(format!("{dir}/mine.txt"), "x").unwrap();
    ends_after(&h, &a, Managed, 2);
    h.store.finish_moves(&world);
    assert_eq!(inside(&h, &a), ["mine.txt"]);
}
#[test]
fn an_older_fledgent_with_the_same_data_changes_nothing_back() {
    let h = home("older-one");
    let (a, world) = (project(&h, "one"), computer(&h));
    go(&h, &a, Project).unwrap();
    // It knows nothing of the other place: it saves the project, and writes its own folder.
    let mut old = h.get(&a);
    old.policy.rules.push(note("From the older one"));
    let body = fledgent_js::text(&old);
    h.store.sql("UPDATE agents SET body=? WHERE id=?").unwrap().execute([&body, &a.id]).unwrap();
    for (path, text) in texts(&old, false) {
        let add = "INSERT INTO project_files(agent,path,digest,seen) VALUES(?,?,?,?)";
        h.store.sql(add).unwrap().execute([&a.id, &path, &hash(&text), &text]).unwrap();
        let file = h.at(&a, &format!("files/{path}"));
        fs::create_dir_all(std::path::Path::new(&file).parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }
    // At the same time somebody has edited the file in the project.
    let file = format!("{}/.fledgent/rules.md", a.root);
    fs::write(&file, "- By hand\n- First rule\n- Second rule\n").unwrap();
    h.store.finish_moves(&world);
    h.store.settle_files().unwrap();
    h.look(&a);
    let all = ["By hand", "First rule", "Second rule", "From the older one"];
    assert_eq!(h.texts_of(&a), all);
    assert!(h.is_same_there(&a));
    assert!(fs::metadata(h.at(&a, "files")).is_err(), "its folder is gone again");
}
#[test]
fn what_was_learned_stays_here_until_somebody_shares_it() {
    let h = home("learned");
    let a = project(&h, "one");
    h.change(&a, |x| {
        x.policy.rules[1].auto = Some(true);
        x.policy.skills.as_mut().unwrap()[0].auto = Some(true);
    });
    assert!(h.text(&a, "rules.md").contains("Second rule"), "only this computer sees it");
    go(&h, &a, Project).unwrap();
    assert_eq!(own(&h, &a, "rules.md"), "- First rule\n");
    assert!(!inside(&h, &a).contains(&"skills".into()));
    // An edit there does not take it away.
    let file = h.store.place_of(&a.id).unwrap().files().join("rules.md");
    fs::write(&file, "- First rule\n- Third rule\n").unwrap();
    assert!(h.look(&a));
    assert_eq!(h.texts_of(&a), ["First rule", "Third rule", "Second rule"]);
    assert_eq!(h.get(&a).policy.skills().len(), 1);
    // Somebody writes it down themselves. Then it is theirs.
    fs::write(&file, "- First rule\n- Third rule\n- Second rule\n").unwrap();
    assert!(h.look(&a));
    assert!(h.get(&a).policy.rules.iter().all(|rule| rule.auto.is_none()));
    assert_eq!(h.texts_of(&a).len(), 3);
}
#[test]
fn what_was_learned_is_shared_when_somebody_says_so() {
    let h = home("share");
    let a = project(&h, "one");
    h.change(&a, |x| {
        x.policy.rules[1].auto = Some(true);
        x.policy.skills.as_mut().unwrap()[0].auto = Some(true);
    });
    let shown = |h: &Home| h.store.show_files(&computer(h), &a.id, false).unwrap().learned;
    assert!(shown(&h).is_empty(), "with Fledgent nobody has to share anything");
    let kept = h.at(&a, "learned.json");
    assert!(fs::metadata(&kept).is_err());
    go(&h, &a, Project).unwrap();
    // Without the database, it is still on this computer.
    let text = fs::read_to_string(&kept).unwrap();
    assert!(
        text.contains("Second rule") && text.contains("Boil water.") && !text.contains("First")
    );
    let all = shown(&h);
    let names: Vec<(&str, &str)> = all.iter().map(|x| (&*x.file, &*x.text)).collect();
    assert_eq!(names, [("rules.md", "Second rule"), ("skills/tea/SKILL.md", "tea")]);
    // One of them.
    h.store.share_files(&a.id, Some(&["skills/tea/SKILL.md".into()])).unwrap();
    assert!(own(&h, &a, "skills/tea/SKILL.md").contains("Boil water."));
    assert_eq!(own(&h, &a, "rules.md"), "- First rule\n");
    assert_eq!(shown(&h), [all[0].clone()]);
    assert!(!fs::read_to_string(&kept).unwrap().contains("Boil"));
    // A rule is named by its text, because all rules are in one file.
    h.store.share_files(&a.id, Some(&["Second rule".into()])).unwrap();
    assert_eq!(own(&h, &a, "rules.md"), "- First rule\n- Second rule\n");
    assert!(shown(&h).is_empty() && fs::metadata(&kept).is_err());
    assert!(h.is_same_there(&a));
    // Learning goes on. All at once, and a key stays here.
    let key = "sk-ant-".to_owned() + &"aB3dE5gH7jK9mN1pQ2sT".repeat(2);
    h.change(&a, |x| {
        for text in [&*format!("Use {key} there"), "Third rule"] {
            x.policy.rules.push(Note { auto: Some(true), ..note(text) });
        }
    });
    let refused = h.store.share_files(&a.id, None).unwrap_err();
    assert_eq!(refused.0.code(), Some("filesKey"));
    assert_eq!(shown(&h).len(), 2);
    h.store.share_files(&a.id, Some(&["Third rule".into()])).unwrap();
    assert!(own(&h, &a, "rules.md").ends_with("- Third rule\n"));
    // Back with Fledgent, everything is in the files again.
    go(&h, &a, Managed).unwrap();
    assert!(own(&h, &a, "rules.md").contains(&key) && fs::metadata(&kept).is_err());
}
#[test]
fn a_rule_that_somebody_has_deleted_comes_back() {
    let h = home("rule");
    let (a, world) = (project(&h, "one"), computer(&h));
    go(&h, &a, Ignored).unwrap();
    let rule = format!("{}/.fledgent/.gitignore", a.root);
    fs::remove_file(&rule).unwrap();
    assert!(git(&h, &a, &["status", "--porcelain"]).contains(".fledgent"));
    h.store.keep_out(&world, &a.id).unwrap();
    assert!(!git(&h, &a, &["status", "--porcelain"]).contains(".fledgent"));
    // Somebody has shared a file in spite of the rule. Only they can undo that.
    git(&h, &a, &["add", "-f", ".fledgent/rules.md"]);
    fs::remove_file(&rule).unwrap();
    let found = h.store.show_files(&world, &a.id, false).unwrap().differences;
    assert_eq!(said(&found), [("", 0, "open")]);
    git(&h, &a, &["rm", "-q", "--cached", ".fledgent/rules.md"]);
    assert!(h.store.show_files(&world, &a.id, false).unwrap().differences.is_empty());
    // The folder itself does not come back with it.
    fs::remove_dir_all(format!("{}/.fledgent", a.root)).unwrap();
    h.store.keep_out(&world, &a.id).unwrap();
    assert!(fs::metadata(format!("{}/.fledgent", a.root)).is_err());
    // Nothing of this is for the other places.
    h.store.restore_files(&world, &a.id).unwrap();
    for to in [Project, Managed] {
        go(&h, &a, to).unwrap();
        h.store.keep_out(&world, &a.id).unwrap();
        assert!(fs::metadata(&rule).is_err());
    }
}
#[test]
fn a_deleted_project_leaves_its_folder_and_a_new_one_starts_from_it() {
    let h = home("again");
    let (a, world) = (project(&h, "one"), computer(&h));
    go(&h, &a, Project).unwrap();
    h.store.remove(&a.id).unwrap();
    assert!(inside(&h, &a).contains(&"rules.md".into()));
    let b = create(&a.root, "other", Client::Claude).unwrap();
    h.store.add(&b).unwrap();
    let theirs = Wish { join: true, theirs: true, ..wish(Project) };
    h.store.move_to(&world, &b.id, &theirs).unwrap();
    let now = h.get(&b);
    assert_eq!((&*now.name, now.policy.rules.len(), now.policy.skills().len()), ("one", 2, 1));
    assert!(h.store.clashes(&b.id).unwrap().is_empty() && h.is_same_there(&b));
}
#[test]
fn an_older_fledgent_takes_no_new_field_away() {
    for place in [Managed, Project] {
        let h = home(&format!("older-{place:?}"));
        let a = h.agent("one");
        go(&h, &a, place).unwrap();
        h.change(&a, |x| {
            x.mode = Some("images".into());
            x.approved = Some(vec![approved("b.png")]);
        });
        // It saves a project without what it does not know.
        let older = || {
            let sql = "UPDATE agents SET body=json_remove(body,'$.mode','$.approved') WHERE id=?";
            h.store.db.execute(sql, [&a.id]).unwrap();
            assert!(h.get(&a).mode.is_none() && h.get(&a).approved.is_none());
        };
        let has = |n: usize| {
            let now = h.get(&a);
            assert_eq!(now.mode.as_deref(), Some("images"), "{place:?}");
            assert_eq!(now.approved.map_or(0, |all| all.len()), n, "{place:?}");
            assert!(h.is_same_there(&a));
            let text = own(&h, &a, "project.json");
            assert_eq!(text.matches("sha256").count(), n, "{text}");
        };
        // With the next look, and with the next change.
        older();
        h.look(&a);
        has(1);
        older();
        h.rules(&a, &["A rule"]);
        has(1);
        // What the user takes away here is gone, and stays so.
        h.change(&a, |x| x.approved = Some(vec![]));
        has(0);
        older();
        h.look(&a);
        has(0);
    }
}
