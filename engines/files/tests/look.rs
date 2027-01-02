//! Looking at the files without reading them, and deciding about a text that both have changed.
mod common;

use common::{link, Desk};
use fledgent_files::{
    glance, join, news, path_of, save, Clash, Job, Joined, Place, Why, Wins, ICON,
};
use std::{
    fs::{self, File},
    time::{Duration, SystemTime},
};

fn mark(place: &Place) -> String {
    glance(place).mark
}
/// Gives a file another time, as a slow clock would.
fn aged(desk: &Desk, name: &str, seconds: u64) {
    let file = File::options().write(true).open(desk.file(name)).unwrap();
    file.set_modified(SystemTime::now() - Duration::from_secs(seconds)).unwrap();
}

#[test]
fn a_glance_changes_with_every_file_that_counts_and_no_other() {
    let desk = Desk::new("glance");
    let place = desk.place();
    let none = glance(&place);
    assert!(none.missing && none.is_quiet(Duration::from_secs(2)));
    desk.put("rules.md", "- One\n");
    desk.put("skills/tea/SKILL.md", "Boil\n");
    let first = glance(&place);
    assert!(!first.missing && first.mark != none.mark && first.mark == mark(&place));
    // What lies beside them is not part of the project.
    desk.put("notes.md", "mine");
    desk.put("skills/tea/picture.svg", "mine");
    desk.put("tmp/rules.md.part", "half");
    assert_eq!(mark(&place), first.mark);
    let mut seen = vec![first.mark];
    let mut differs = |what: &str| {
        let now = mark(&place);
        assert!(!seen.contains(&now), "{what}");
        seen.push(now);
    };
    desk.put("rules.md", "- One\n- Two\n");
    differs("a longer file");
    aged(&desk, "rules.md", 60);
    differs("another time");
    desk.put("skills/soup/SKILL.md", "Cook\n");
    differs("a new skill");
    fs::remove_dir_all(desk.file("skills/tea")).unwrap();
    differs("a skill is gone");
    desk.put("project.json", "{}");
    differs("a new file");
}
#[test]
fn a_file_that_was_just_written_is_not_quiet() {
    let desk = Desk::new("quiet");
    desk.put("rules.md", "- One\n");
    desk.put("skills/tea/SKILL.md", "Boil\n");
    let quiet = || glance(&desk.place()).is_quiet(Duration::from_secs(2));
    assert!(!quiet());
    for name in ["rules.md", "skills/tea/SKILL.md"] {
        aged(&desk, name, 5);
    }
    // The folder still tells that something came or went in it just now.
    assert!(!quiet());
    std::thread::sleep(Duration::from_millis(2100));
    assert!(quiet());
    // A clock that goes wrong must not keep a file away for good.
    let file = File::options().write(true).open(desk.file("rules.md")).unwrap();
    file.set_modified(SystemTime::now() + Duration::from_secs(3600)).unwrap();
    assert!(quiet());
}
#[test]
fn a_glance_follows_no_link() {
    let desk = Desk::new("glance-link");
    desk.put("rules.md", "- One\n");
    let before = mark(&desk.place());
    let other = desk.at("other");
    fs::create_dir_all(other.join("tea")).unwrap();
    fs::write(other.join("tea/SKILL.md"), "Secret").unwrap();
    link(&other, &desk.file("skills"));
    let linked = mark(&desk.place());
    assert_ne!(linked, before, "the page has to hear of it");
    fs::write(other.join("tea/SKILL.md"), "Another secret").unwrap();
    assert_eq!(mark(&desk.place()), linked);
}

const SKILL: &str = "---\nname: tea\ndescription: Makes tea\n---\n\nBoil the water.\n\nWait.\n";
fn joined(path: &str, base: &str, ours: &str, theirs: &str) -> Joined {
    let done = join(path, Some(base), ours, theirs).unwrap();
    assert!(!done.clashes.is_empty(), "{done:?}");
    done
}
/// Decides about everything, one after the other.
fn settled(path: &str, done: &Joined, ours: bool) -> String {
    let next = |text: String, clash: &Clash| {
        assert!(clash.is_open(path, &text), "{clash:?} in {text}");
        let text = clash.settle(path, &text, ours).unwrap();
        // Without a change there is nothing to see in the file, and the app remembers the answer.
        assert!(!ours || !clash.is_open(path, &text), "{clash:?} in {text}");
        text
    };
    done.clashes.iter().fold(done.text.clone(), next)
}
#[test]
fn a_decision_leaves_one_of_two_rules() {
    let base = "# Mine\n\n- Use tabs\n- Test first\n";
    let (ours, theirs) =
        ("- Use two spaces\n- Test first\n", "# Mine\n\n- Use four spaces\n- Test first\n");
    let done = joined("rules.md", base, ours, theirs);
    assert!(done.text.contains("two") && done.text.contains("four"));
    assert_eq!(settled("rules.md", &done, true), "# Mine\n\n- Use two spaces\n- Test first\n");
    assert_eq!(settled("rules.md", &done, false), theirs);
    // Somebody has taken one of them out by hand, so nothing is open any more.
    assert!(!done.clashes[0].is_open("rules.md", theirs));
}
#[test]
fn a_decision_leaves_one_of_two_texts_and_everything_around_it() {
    let base = "Start.\n\nAnswer briefly.\n\nEnd.\n";
    let (ours, theirs) =
        (base.replace("briefly", "in ten lines"), base.replace("briefly", "at length"));
    let theirs = theirs.replace('\n', "\r\n");
    let done = joined("instructions.md", base, &ours, &theirs);
    assert_eq!(settled("instructions.md", &done, true), ours.replace('\n', "\r\n"));
    assert_eq!(settled("instructions.md", &done, false), theirs);
    // What came after it stays as well.
    let later = Joined { text: done.text.clone() + "More.\r\n", ..done };
    assert!(settled("instructions.md", &later, true).ends_with("End.\r\nMore.\r\n"));
}
#[test]
fn a_decision_about_a_skill_and_about_a_field() {
    let path = path_of("tea");
    let ours = SKILL.replace("Makes tea", "Makes green tea").replace("Wait.", "Wait a minute.");
    let theirs = SKILL.replace("Makes tea", "Makes black tea").replace("Wait.", "Wait for five.");
    let done = joined(&path, SKILL, &ours, &theirs);
    assert_eq!(done.clashes.len(), 2);
    assert_eq!(settled(&path, &done, true), ours);
    assert_eq!(settled(&path, &done, false), theirs);

    let about = |name: &str, color: &str| {
        format!(
            "{{\n  \"format\": 1,\n  \"name\": \"{name}\",\n  \"icon\": {{\n    \"color\": \"{color}\"\n  }},\n  \
             \"mine\": true\n}}\n"
        )
    };
    let (ours, theirs) = (about("shop", "#111111"), about("store", "#222222"));
    let done = joined("project.json", &about("one", "#000000"), &ours, &theirs);
    assert_eq!(done.clashes.len(), 2);
    assert!(done.clashes.iter().all(|clash| clash.is_open("project.json", &done.text)));
    assert!(done.clashes.iter().all(|clash| !clash.is_open("project.json", &ours)));
    assert_eq!(settled("project.json", &done, true), ours);
    assert_eq!(settled("project.json", &done, false), theirs);
}
#[test]
fn a_decision_about_a_broken_file_waits() {
    let clash = Clash {
        part: "description".into(),
        before: None,
        ours: "One".into(),
        theirs: "Two".into(),
    };
    let broken = "---\nname: tea\n";
    assert!(clash.is_open(&path_of("tea"), broken), "nobody can say yet");
    assert_eq!(clash.settle(&path_of("tea"), broken, true), Err(Why::Head));
}
#[test]
fn an_icon_keeps_all_of_its_fields() {
    // `engines/app` compares this list with the one that is checked there.
    for field in ["shape", "color", "accent", "pixels", "hover", "adaptive"] {
        assert!(ICON.contains(&field), "{field}");
    }
}
fn seen(all: &[(&str, &str)]) -> fledgent_files::Texts {
    all.iter().map(|(path, text)| ((*path).to_owned(), (*text).to_owned())).collect()
}
#[test]
fn news_are_what_somebody_has_changed() {
    let desk = Desk::new("news");
    let place = desk.place();
    let tea = path_of("tea");
    let before = seen(&[("rules.md", "- One\n"), ("instructions.md", "Build\n"), (&*tea, SKILL)]);
    assert!(news(&place, &before).missing && news(&place, &before).gone.is_empty());
    for (path, text) in &before {
        desk.put(path, text);
    }
    let none = news(&place, &before);
    assert!(none.changed.is_empty() && none.gone.is_empty() && none.problems.is_empty());
    // Line ends, the mark at the start and another sign for a list are no change.
    desk.put("rules.md", "\u{feff}* One\r\n");
    // An empty file that nobody knows has nothing to say.
    desk.put("project.json", "");
    assert!(news(&place, &before).changed.is_empty());
    desk.put("rules.md", "- One\n- Two\n");
    desk.put("skills/soup/SKILL.md", "Cook\n");
    fs::remove_dir_all(desk.file("skills/tea")).unwrap();
    desk.put("instructions.md", [0xff, 0xfe]);
    let found = news(&place, &before);
    assert_eq!(
        found.changed,
        seen(&[("rules.md", "- One\n- Two\n"), (&path_of("soup"), "Cook\n")])
    );
    assert_eq!((found.gone, found.problems[0].why.clone()), (vec![tea], Why::NotText));
    // Somebody has emptied it, which is a change. A file that is away is something else.
    desk.put("instructions.md", "");
    fs::remove_file(desk.file("rules.md")).unwrap();
    let found = news(&place, &before);
    assert_eq!(found.changed.get("instructions.md").map(String::as_str), Some(""));
    assert!(found.gone.contains(&"rules.md".to_owned()));
}
#[test]
fn a_folder_that_can_not_be_read_has_no_deleted_files() {
    let desk = Desk::new("news-link");
    desk.put("rules.md", "- One\n");
    fs::create_dir_all(desk.at("other")).unwrap();
    link(&desk.at("other"), &desk.file("skills"));
    let found = news(&desk.place(), &seen(&[("rules.md", "- One\n"), (&path_of("tea"), SKILL)]));
    assert!(found.gone.is_empty() && found.changed.is_empty(), "{found:?}");
    assert_eq!((&*found.problems[0].file, &found.problems[0].why), ("skills", &Why::Link));
}
#[test]
fn a_saved_file_has_no_marks_of_a_conflict_any_more() {
    let desk = Desk::new("marks");
    let marked = "# Mine\n\n- One\n<<<<<<< HEAD\n- Two ours\n=======\n- Two theirs\n>>>>>>> other\n- Three\n";
    desk.put("rules.md", marked);
    let base = Some("# Mine\n\n- One\n- Two\n- Three\n".to_owned());
    let job = Job { path: "rules.md".into(), base: base.clone(), next: base };
    let done = save(&desk.place(), &[job], Wins::Both, &|_, _| Ok(())).remove(0);
    assert_eq!(done.waits, None);
    let text = desk.text("rules.md");
    assert!(["<<<<", "====", ">>>>"].iter().all(|sign| !text.contains(sign)), "{text}");
    assert!(text.starts_with("# Mine\n\n- One\n") && text.ends_with("- Three\n"), "{text}");
    assert!(text.contains("- Two ours\n") && text.contains("- Two theirs\n"), "{text}");
    assert_eq!((done.text.as_deref(), done.clashes.len()), (Some(&*text), 1));
}
