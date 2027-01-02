//! Saving loses nothing, whoever writes at the same time and wherever the program ends.
mod common;
use common::Desk;
use fledgent_files::{note, put_away, save, tidy, Done, Job, Lock, Step, Why, Wins};
use std::{
    fs, io,
    path::Path,
    process::Command,
    sync::atomic::{AtomicBool, AtomicUsize, Ordering},
    time::Duration,
};

const RULES: &str = "rules.md";
const BASE: &str = "- One rule\n- Two rules\n";
const NEXT: &str = "- One rule\n- Two rules\n- Ours is new\n";
const EDIT: &str = "- One rule\n- Theirs is new\n- Two rules\n";

fn job(base: Option<&str>, next: Option<&str>) -> Job {
    Job { path: RULES.into(), base: base.map(Into::into), next: next.map(Into::into) }
}
fn quiet(_: Step, _: &str) -> io::Result<()> {
    Ok(())
}
fn one(desk: &Desk, job: Job, wins: Wins) -> Done {
    save(&desk.place(), &[job], wins, &quiet).remove(0)
}
/// An editor that writes into the file, like VS Code and Notepad.
fn into(file: &Path, text: &str) {
    fs::write(file, text).unwrap();
}
/// An editor that puts a new file in its place, like vim and the ones of JetBrains.
fn instead(file: &Path, text: &str) {
    let own = file.with_file_name("own~");
    fs::write(&own, text).unwrap();
    fs::rename(own, file).unwrap();
}

#[test]
fn a_file_is_made_changed_emptied_and_taken_away() {
    let desk = Desk::new("plain");
    let done = one(&desk, job(None, Some(BASE)), Wins::App);
    assert_eq!((done.text.as_deref(), &done.waits, done.theirs.len()), (Some(BASE), &None, 0));
    assert_eq!(desk.text(RULES), BASE);
    one(&desk, job(Some(BASE), Some(NEXT)), Wins::App);
    assert_eq!(desk.text(RULES), NEXT);
    one(&desk, job(Some(NEXT), Some("")), Wins::App);
    assert_eq!(desk.text(RULES), "");
    let path = "skills/tea/SKILL.md";
    let skill = |base: Option<&str>, next: Option<&str>| {
        let all =
            [Job { path: path.into(), base: base.map(Into::into), next: next.map(Into::into) }];
        save(&desk.place(), &all, Wins::App, &quiet).remove(0)
    };
    skill(None, Some("---\nname: tea\n---\n\nBoil\n"));
    assert!(desk.file(path).is_file());
    // Its folder stays as long as somebody has something else in it.
    desk.put("skills/tea/run.sh", "echo");
    skill(Some("---\nname: tea\n---\n\nBoil\n"), None);
    assert!(!desk.file(path).exists() && desk.file("skills/tea/run.sh").exists());
    fs::remove_file(desk.file("skills/tea/run.sh")).unwrap();
    skill(None, Some("x"));
    skill(Some("x"), None);
    assert!(!desk.file("skills/tea").exists());
    assert_eq!((desk.left().len(), desk.kept().len()), (0, 0));
}
#[test]
fn the_marks_of_a_conflict_go_when_a_file_is_written_again() {
    let half = "<<<<<<< HEAD\n- Theirs\n";
    let whole = "# Mine\n\n<<<<<<< HEAD\n- Theirs\n=======\n- Others\n>>>>>>> work\n";
    for text in [half, whole] {
        let desk = Desk::new("again");
        desk.put(RULES, text);
        one(&desk, job(None, Some(NEXT)), Wins::App);
        assert_eq!(desk.text(RULES), NEXT);
        assert_eq!(desk.kept(), [text]);
    }
}
#[test]
fn an_edit_before_between_and_after_each_step_is_never_lost() {
    let steps = {
        let desk = Desk::new("count");
        desk.put(RULES, BASE);
        let count = AtomicUsize::new(0);
        let hook = |_: Step, _: &str| {
            count.fetch_add(1, Ordering::Relaxed);
            Ok(())
        };
        save(&desk.place(), &[job(Some(BASE), Some(NEXT))], Wins::Both, &hook);
        count.into_inner()
    };
    assert!(steps >= 5, "{steps}");
    for wins in [Wins::App, Wins::Both] {
        for (kind, edit) in [into, instead].into_iter().enumerate() {
            for at in 0..=steps {
                let desk = Desk::new("edit");
                let file = desk.put(RULES, BASE);
                let count = AtomicUsize::new(0);
                // The editor had the file open since before the save, so it knows nothing of it.
                let hook = |_: Step, _: &str| {
                    if count.fetch_add(1, Ordering::Relaxed) == at {
                        edit(&file, EDIT);
                    }
                    Ok(())
                };
                let done =
                    save(&desk.place(), &[job(Some(BASE), Some(NEXT))], wins, &hook).remove(0);
                let said = format!("{wins:?} editor {kind} step {at}: {done:?}");
                if at == steps {
                    edit(&file, EDIT);
                }
                let now = desk.text(RULES);
                let kept = desk.kept().concat();
                assert!(now.contains("Theirs") || kept.contains("Theirs"), "{said}\n{now}");
                // The last step is over when the save has looked at the file for the last time.
                let after = now == EDIT && done.theirs.is_empty();
                assert!(after || now.contains("Ours"), "{said}\n{now}");
                assert!(!after || at >= steps - 1, "{said}");
                if !after {
                    assert_eq!(done.text.as_deref(), Some(&*now), "{said}");
                    assert_eq!(wins == Wins::Both, now.contains("Theirs"), "{said}\n{now}");
                }
                assert!(desk.left().is_empty(), "{said}");
            }
        }
    }
}
#[test]
fn an_editor_that_still_writes_is_waited_for() {
    use std::io::{Seek, Write};
    let desk = Desk::new("open");
    let file = desk.put(RULES, BASE);
    // It opened the file before it was replaced, and writes afterwards.
    let held = parking(fs::OpenOptions::new().write(true).open(&file).unwrap());
    let begun = AtomicBool::new(false);
    std::thread::scope(|threads| {
        let hook = |step: Step, _: &str| {
            if step == Step::Replaced && !begun.swap(true, Ordering::Relaxed) {
                let mut own = held.lock().unwrap().take().unwrap();
                threads.spawn(move || {
                    own.set_len(0).unwrap();
                    std::thread::sleep(Duration::from_millis(5));
                    own.rewind().unwrap();
                    own.write_all(EDIT.as_bytes()).unwrap();
                });
                std::thread::sleep(Duration::from_millis(1));
            }
            Ok(())
        };
        save(&desk.place(), &[job(Some(BASE), Some(NEXT))], Wins::Both, &hook);
    });
    let now = desk.text(RULES);
    assert!(now.contains("Theirs") && now.contains("Ours"), "{now}");
}
fn parking<T>(one: T) -> std::sync::Mutex<Option<T>> {
    std::sync::Mutex::new(Some(one))
}
#[test]
fn two_edits_during_one_save() {
    let desk = Desk::new("twice");
    let file = desk.put(RULES, "- One rule\n- Two rules\n- Before\n");
    let count = AtomicUsize::new(0);
    let hook = |step: Step, _: &str| {
        if step == Step::Replaced && count.fetch_add(1, Ordering::Relaxed) == 0 {
            instead(&file, "- One rule\n- Two rules\n- Before\n- Between\n");
        }
        Ok(())
    };
    let done = save(&desk.place(), &[job(Some(BASE), Some(NEXT))], Wins::Both, &hook).remove(0);
    let now = desk.text(RULES);
    for rule in ["One rule", "Two rules", "Before", "Between", "Ours"] {
        assert_eq!(now.matches(rule).count(), 1, "{rule}: {now}");
    }
    assert_eq!((done.theirs.len(), done.text), (2, Some(now)));
}
#[test]
fn a_rule_that_both_take_away_or_bring_back() {
    let desk = Desk::new("away");
    desk.put(RULES, "- Two rules\n");
    one(&desk, job(Some(BASE), Some("- One rule\n- New\n")), Wins::Both);
    assert_eq!(desk.text(RULES), "- New\n");
    // A skill that is deleted here and was changed there stays.
    let path = "skills/tea/SKILL.md";
    desk.put(path, "---\nname: tea\n---\n\nChanged\n");
    let gone =
        Job { path: path.into(), base: Some("---\nname: tea\n---\n\nOld\n".into()), next: None };
    let done = save(&desk.place(), std::slice::from_ref(&gone), Wins::Both, &quiet).remove(0);
    assert!(done.text.unwrap().contains("Changed") && desk.text(path).contains("Changed"));
    let done = save(&desk.place(), &[gone], Wins::App, &quiet).remove(0);
    assert!(done.text.is_none() && !desk.file(path).exists());
    assert!(desk.kept()[0].contains("Changed"));
    // One that is missing is written again.
    fs::remove_file(desk.file(RULES)).unwrap();
    one(&desk, job(Some(BASE), Some(NEXT)), Wins::Both);
    assert_eq!(desk.text(RULES), NEXT);
}
#[test]
fn the_same_text_is_put_aside_only_once() {
    let desk = Desk::new("aside");
    for _ in 0..3 {
        desk.put(RULES, EDIT);
        one(&desk, job(Some(BASE), Some(NEXT)), Wins::App);
        assert_eq!(desk.text(RULES), NEXT);
    }
    assert_eq!(desk.kept(), [EDIT]);
}
#[test]
fn several_files_at_once() {
    let desk = Desk::new("several");
    let path = |n: usize| format!("skills/s{n}/SKILL.md");
    let jobs: Vec<_> = (0..60)
        .map(|n| Job { path: path(n), base: None, next: Some(format!("Body {n}\n")) })
        .collect();
    let done = save(&desk.place(), &jobs, Wins::App, &quiet);
    assert!(done.iter().enumerate().all(|(n, d)| d.path == path(n) && d.waits.is_none()));
    assert!((0..60).all(|n| desk.text(&path(n)) == format!("Body {n}\n")));
}

/// `examples/saver.rs`, which has a small book in the place of the database.
fn saver(desk: &Desk, args: &[&str]) -> Command {
    let own = std::env::current_exe().unwrap();
    let name = format!("examples/saver{}", std::env::consts::EXE_SUFFIX);
    let built = own.ancestors().map(|dir| dir.join(&name)).find(|file| file.is_file());
    let mut c = Command::new(built.expect("cargo test builds the examples"));
    c.arg(&desk.0).args(args);
    c
}
#[test]
fn a_program_that_ends_after_any_step_is_repaired_at_the_next_start() {
    for wins in ["app", "both"] {
        for late in ["", "late"] {
            let mut ended = 0;
            for step in 0..40 {
                let desk = Desk::new("ended");
                desk.put(RULES, BASE);
                fs::write(desk.at("book.json"), format!("{{\"text\":{BASE:?}}}")).unwrap();
                let at = step.to_string();
                let run = saver(&desk, &[wins, "add", "Ours is new", &at, late]).status().unwrap();
                if run.success() {
                    break;
                }
                ended += 1;
                // Nobody has to do anything but to start it again.
                assert!(saver(&desk, &[wins, "start"]).status().unwrap().success());
                let now = desk.text(RULES);
                let said = format!("{wins} {late} {step}: {now}");
                assert!(now.contains("Ours is new"), "{said}");
                let found = now.contains("Theirs") || desk.kept().concat().contains("Theirs");
                assert_eq!(found, desk.at("edited").exists(), "{said}");
                assert!(desk.left().is_empty(), "{said} {:?}", desk.left());
                let book = fs::read_to_string(desk.at("book.json")).unwrap();
                assert!(book.contains("\"pending\":null"), "{said} {book}");
                assert!(book.contains(&format!("\"text\":{now:?}")), "{said} {book}");
            }
            assert!(ended >= 5, "{ended}");
        }
    }
}
#[test]
fn thirty_programs_save_at_the_same_moment() {
    let desk = Desk::new("thirty");
    let all: Vec<_> = (0..30)
        .map(|n| saver(&desk, &["both", "add", &format!("Rule number {n}")]).spawn().unwrap())
        .collect();
    for mut one in all {
        assert!(one.wait().unwrap().success());
    }
    let now = desk.text(RULES);
    assert!((0..30).all(|n| now.contains(&format!("- Rule number {n}\n"))), "{now}");
    assert_eq!((now.lines().count(), desk.left().len()), (30, 0));
}
#[test]
fn a_disk_without_room_keeps_the_old_file() {
    let desk = Desk::new("full");
    desk.put(RULES, BASE);
    for (step, left) in [(Step::Writing, Some(BASE)), (Step::Replacing, Some(BASE))] {
        let hook = |now: Step, _: &str| match now == step {
            true => Err(io::Error::from(io::ErrorKind::StorageFull)),
            false => Ok(()),
        };
        let done = save(&desk.place(), &[job(Some(BASE), Some(NEXT))], Wins::App, &hook).remove(0);
        assert_eq!((done.waits, done.text.as_deref()), (Some(Why::Full), left));
        assert_eq!((desk.text(RULES), desk.left().len()), (BASE.into(), 0));
    }
}
#[test]
fn a_folder_that_can_not_be_written() {
    // A file is in the place of the folder, so nothing can be made in it, on any system.
    let desk = Desk::new("denied");
    desk.put("skills", "no folder");
    let path = "skills/tea/SKILL.md";
    let all =
        [Job { path: path.into(), base: None, next: Some("x".into()) }, job(None, Some(BASE))];
    let done = save(&desk.place(), &all, Wins::App, &quiet);
    assert_eq!((&done[0].waits, &done[1].waits), (&Some(Why::Folder), &None));
    assert_eq!((desk.text("skills"), desk.text(RULES)), ("no folder".into(), BASE.into()));
}
#[cfg(unix)]
#[test]
fn a_folder_without_the_right_to_write() {
    use std::os::unix::fs::PermissionsExt;
    let desk = Desk::new("rights");
    desk.put(RULES, BASE);
    fs::create_dir(desk.file("tmp")).unwrap();
    // Some drives know no rights.
    let to = |mode| drop(fs::set_permissions(desk.file("tmp"), PermissionsExt::from_mode(mode)));
    to(0o500);
    // Root may write everywhere.
    if fs::write(desk.file("tmp/x"), "").is_err() {
        let done = one(&desk, job(Some(BASE), Some(NEXT)), Wins::App);
        assert_eq!((done.waits, desk.text(RULES)), (Some(Why::Denied), BASE.into()));
    }
    to(0o700);
}
#[cfg(windows)]
#[test]
fn a_program_that_holds_the_file_is_not_disturbed() {
    use std::os::windows::fs::OpenOptionsExt;
    let desk = Desk::new("held");
    let file = desk.put(RULES, BASE);
    // It lets others read, but neither write nor move the file.
    let held = fs::OpenOptions::new().read(true).share_mode(1).open(&file).unwrap();
    let done = one(&desk, job(Some(BASE), Some(NEXT)), Wins::App);
    assert_eq!((done.waits, done.text.as_deref()), (Some(Why::Held), Some(BASE)));
    assert_eq!((desk.text(RULES), desk.left().len()), (BASE.into(), 0));
    drop(held);
    assert_eq!(one(&desk, job(Some(BASE), Some(NEXT)), Wins::App).waits, None);
    // A virus scanner only holds it for a moment.
    let held = fs::OpenOptions::new().read(true).share_mode(1).open(&file).unwrap();
    let scanner = std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(20));
        drop(held);
    });
    assert_eq!(one(&desk, job(Some(NEXT), Some(BASE)), Wins::App).waits, None);
    scanner.join().unwrap();
    // Perforce makes files read-only until somebody checks them out.
    let mut rights = fs::metadata(&file).unwrap().permissions();
    rights.set_readonly(true);
    fs::set_permissions(&file, rights.clone()).unwrap();
    assert_eq!(one(&desk, job(Some(BASE), Some(NEXT)), Wins::App).waits, Some(Why::Denied));
    #[allow(clippy::permissions_set_readonly_false)]
    rights.set_readonly(false);
    fs::set_permissions(&file, rights).unwrap();
}
#[test]
fn a_broken_file_is_put_aside_before_it_is_written_again() {
    let desk = Desk::new("broken");
    desk.put("project.json", "{ broken");
    let all = [Job {
        path: "project.json".into(),
        base: Some("{\"format\":1,\"name\":\"a\"}".into()),
        next: Some("{\"format\":1,\"name\":\"b\"}".into()),
    }];
    // When the file counts, the last good text stays in use, and nobody writes over the mistake.
    let done = save(&desk.place(), &all, Wins::Both, &quiet).remove(0);
    assert_eq!((done.waits, desk.text("project.json")), (Some(Why::Json), "{ broken".into()));
    let done = save(&desk.place(), &all, Wins::App, &quiet).remove(0);
    assert_eq!((done.waits, desk.kept()), (None, vec!["{ broken".to_owned()]));
    // A version that we do not know is only read.
    desk.put("project.json", "{\"format\":2,\"name\":\"a\"}");
    for wins in [Wins::App, Wins::Both] {
        let done = save(&desk.place(), &all, wins, &quiet).remove(0);
        assert_eq!(done.waits, Some(Why::Newer));
        assert!(desk.text("project.json").contains("\"format\":2"));
    }
}
#[test]
fn what_a_program_left_behind_is_cleaned_up() {
    let desk = Desk::new("left");
    desk.put("tmp/rules.md.part", "half");
    desk.put("tmp/skills+tea+SKILL.md.swap", "Somebody wrote this");
    desk.put("tmp/rules.md.swap", BASE);
    desk.put(RULES, BASE);
    tidy(&desk.place()).unwrap();
    assert_eq!((desk.left().len(), desk.kept()), (0, vec!["Somebody wrote this".to_owned()]));
}
#[test]
fn only_one_program_writes_the_files_of_a_project() {
    let desk = Desk::new("lock");
    let place = desk.place();
    let first = Lock::take(&place, Duration::ZERO).unwrap();
    assert!(first.is_some());
    assert!(Lock::take(&place, Duration::from_millis(20)).unwrap().is_none());
    drop(first);
    assert!(Lock::take(&place, Duration::ZERO).unwrap().is_some());
}
#[test]
fn a_project_that_is_gone_takes_its_files_along() {
    let desk = Desk::new("gone");
    let place = desk.place();
    desk.put(RULES, BASE);
    for text in ["{}", "{}", "{\"a\":1}"] {
        note(&place, "place.json", text).unwrap();
        assert_eq!(fs::read_to_string(desk.at("projects/ra-1/place.json")).unwrap(), text);
    }
    fs::create_dir_all(desk.at("projects/ra-2")).unwrap();
    let other = desk.at("other");
    fs::create_dir(&other).unwrap();
    fs::write(other.join("mine"), "x").unwrap();
    common::link(&other, &desk.file("linked"));
    fs::create_dir(desk.at("projects/ra-1/copies")).unwrap();
    fs::write(desk.at("projects/ra-1/copies/cover.png"), "old").unwrap();
    let lock = Lock::take(&place, Duration::ZERO).unwrap();
    put_away(&place, "2027-01-02-ra-1").unwrap();
    drop(lock);
    let away = |name: &str| fs::read_to_string(desk.at("removed").join(name)).unwrap();
    assert_eq!(away("2027-01-02-ra-1/files/rules.md"), BASE);
    assert_eq!(away("2027-01-02-ra-1/copies/cover.png"), "old");
    // The same once more on this day.
    desk.put(RULES, NEXT);
    put_away(&place, "2027-01-02-ra-1").unwrap();
    assert_eq!(away("2027-01-02-ra-1/files/rules.md"), BASE);
    assert_eq!(away("2027-01-02-ra-1-2/files/rules.md"), NEXT);
    assert!(!desk.at("projects/ra-1").exists() && desk.at("projects/ra-2").exists());
    assert!(other.join("mine").exists());
}
