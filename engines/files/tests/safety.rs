//! What a file may be, and where it may be.
mod common;
use common::{link, Desk};
use fledgent_files::{compare, read, save, Job, Place, Project, Texts, Why, Wins, LIMIT};
use serde_json::json;
use std::fs;

const RULES: &str = "rules.md";
fn why(desk: &Desk) -> Vec<(String, Why, usize)> {
    let problems = read(&desk.place()).problems;
    problems.into_iter().map(|p| (p.file, p.why, p.line)).collect()
}
fn write(desk: &Desk, path: &str) -> Option<Why> {
    let all = [Job { path: path.into(), base: None, next: Some("- New rule\n".into()) }];
    save(&desk.place(), &all, Wins::App, &|_, _| Ok(())).remove(0).waits
}

#[test]
fn a_link_is_never_followed() {
    // The whole folder
    let desk = Desk::new("link-all");
    let other = desk.at("other");
    fs::create_dir_all(other.join("skills/tea")).unwrap();
    fs::write(other.join(RULES), "- Private rule\n").unwrap();
    fs::write(other.join("skills/tea/SKILL.md"), "Private").unwrap();
    fs::create_dir_all(desk.at("projects/ra-1")).unwrap();
    link(&other, &desk.file("").with_file_name("files"));
    assert_eq!(why(&desk), [(String::new(), Why::Link, 0)]);
    assert!(read(&desk.place()).texts.is_empty());
    assert_eq!(write(&desk, RULES), Some(Why::Link));
    assert_eq!(fs::read_to_string(other.join(RULES)).unwrap(), "- Private rule\n");

    // The folder of all skills
    let desk = Desk::new("link-skills");
    desk.put(RULES, "- Own rule\n");
    link(&other_of(&desk), &desk.file("skills"));
    assert_eq!(why(&desk), [("skills".into(), Why::Link, 0)]);
    assert_eq!(read(&desk.place()).texts.len(), 1);
    assert_eq!(write(&desk, "skills/tea/SKILL.md"), Some(Why::Link));
    assert_eq!(write(&desk, "skills/new/SKILL.md"), Some(Why::Link));
    assert_eq!(fs::read_dir(other_of(&desk)).unwrap().count(), 1);

    // The folder of one skill
    let desk = Desk::new("link-one");
    desk.put("skills/a/SKILL.md", "Own");
    link(&other_of(&desk).join("tea"), &desk.file("skills/tea"));
    assert_eq!(why(&desk), [("skills/tea".into(), Why::Link, 0)]);
    assert_eq!(read(&desk.place()).texts.len(), 1);
    assert_eq!(write(&desk, "skills/tea/SKILL.md"), Some(Why::Link));

    // The folder for new files
    let desk = Desk::new("link-tmp");
    desk.put(RULES, "- Own rule\n");
    link(&other_of(&desk), &desk.file("tmp"));
    assert_eq!(write(&desk, RULES), Some(Why::Link));
    assert_eq!(fs::read_dir(other_of(&desk)).unwrap().count(), 1);
}
/// A folder with one skill that is not part of the project.
fn other_of(desk: &Desk) -> std::path::PathBuf {
    let other = desk.at("other");
    fs::create_dir_all(other.join("tea")).unwrap();
    fs::write(other.join("tea/SKILL.md"), "Private").unwrap();
    other
}
#[cfg(unix)]
#[test]
fn one_file_can_be_a_link_too() {
    let desk = Desk::new("link-file");
    let secret = desk.at("secret");
    fs::write(&secret, "- Private rule\n").unwrap();
    desk.put("instructions.md", "x");
    std::os::unix::fs::symlink(&secret, desk.file(RULES)).unwrap();
    assert_eq!(why(&desk), [(RULES.into(), Why::Link, 0)]);
    assert_eq!(write(&desk, RULES), Some(Why::Link));
    assert_eq!(fs::read_to_string(secret).unwrap(), "- Private rule\n");
    assert!(desk.file(RULES).is_symlink());
}
#[test]
fn a_file_has_limits() {
    let desk = Desk::new("limits");
    let full = format!("- {}\n", "x".repeat(LIMIT - 3));
    desk.put(RULES, &full);
    assert_eq!((full.len(), why(&desk).len()), (512 << 10, 0));
    desk.put(RULES, "x".repeat(513 << 10));
    desk.put("instructions.md", b"One\nTwo \xff\n");
    desk.put("project.json", b"{\n\n\0}");
    fs::create_dir_all(desk.file("skills/tea/SKILL.md")).unwrap();
    let want = [
        ("instructions.md", Why::NotText, 2),
        ("project.json", Why::NotText, 3),
        (RULES, Why::Large, 0),
        ("skills/tea/SKILL.md", Why::Folder, 0),
    ];
    assert_eq!(why(&desk), want.map(|(file, why, line)| (file.to_owned(), why, line)));
    assert!(read(&desk.place()).texts.is_empty());
    // A new text has the same limit.
    let desk = Desk::new("limits-new");
    let all = [Job { path: RULES.into(), base: None, next: Some("x".repeat(513 << 10)) }];
    let done = save(&desk.place(), &all, Wins::App, &|_, _| Ok(())).remove(0);
    assert_eq!((done.waits, desk.file(RULES).exists()), (Some(Why::Large), false));
}
#[test]
fn only_paths_of_a_project_are_written() {
    let desk = Desk::new("paths");
    for path in [
        "../x.md",
        "/x",
        "skills/../../x/SKILL.md",
        "skills/A/SKILL.md",
        "skills/a/b/SKILL.md",
        "skills/a/run.sh",
        "other.md",
        "",
        "skills//SKILL.md",
        "skills/nul/SKILL.md",
        "rules.md/",
        "skills/a:b/SKILL.md",
        "tmp/x",
        "C:\\x",
    ] {
        assert_eq!(write(&desk, path), Some(Why::Name), "{path}");
    }
    assert!(!desk.at("projects").exists());
}
#[test]
fn a_folder_that_is_missing_or_has_more() {
    let desk = Desk::new("missing");
    assert!(read(&desk.place()).missing);
    desk.put("notes.txt", "Mine");
    desk.put("skills/readme.md", "Mine");
    fs::create_dir_all(desk.file("skills/empty")).unwrap();
    let found = read(&desk.place());
    assert!(!found.missing && found.texts.is_empty() && found.problems.is_empty());
}
#[test]
fn names_that_differ_only_in_capital_letters() {
    let desk = Desk::new("capital");
    desk.put("skills/Foo/SKILL.md", "---\nname: Foo\n---\nUpper\n");
    // On Windows and macOS both are the same folder.
    let one_folder = desk.file("skills/foo").exists();
    if !one_folder {
        desk.put("skills/foo/SKILL.md", "---\nname: foo\n---\nLower\n");
    }
    let (p, problems) = Project::read(&read(&desk.place()).texts);
    assert_eq!((problems.len(), p.skills.len()), (1, usize::from(!one_folder)));
    assert_eq!((&*problems[0].file, problems[0].why.clone()), ("skills/Foo/SKILL.md", Why::Name));
    assert_eq!(write(&desk, "skills/foo/SKILL.md"), None);
    assert!(desk.text("skills/foo/SKILL.md").contains("New rule"));
    // What another name had is not gone.
    assert!(one_folder == desk.kept().concat().contains("Upper"));
    assert!(one_folder || desk.text("skills/Foo/SKILL.md").contains("Upper"));
}
#[test]
fn a_difference_has_its_file_and_its_line() {
    let desk = Desk::new("compare");
    let p = Project {
        instructions: Some("One\nTwo\nThree".into()),
        rules: vec!["First rule".into(), "Second rule".into()],
        skills: vec![common::skill("tea", "Boil\n\nPour"), common::skill("cake", "Bake")],
        about: json!({ "name": "shop" }).as_object().unwrap().clone(),
    };
    let wanted: Texts = p.texts();
    for (path, text) in &wanted {
        desk.put(path, text.replace('\n', "\r\n"));
    }
    let differs = |desk: &Desk| -> Vec<(String, Why, usize)> {
        compare(&desk.place(), &wanted).into_iter().map(|p| (p.file, p.why, p.line)).collect()
    };
    assert_eq!(differs(&desk), []);
    desk.put("instructions.md", "One\nTwo!\nThree\n");
    desk.put(RULES, "# Rules\n\n- First rule\n- Second rule\n- Third rule\n");
    desk.put("project.json", "{\n  \"format\": 1,\n  \"name\": \"store\"\n}\n");
    desk.put(
        "skills/tea/SKILL.md",
        "---\nname: tea\ndescription: Makes tea\n---\n\nBoil\n\nDrink\n",
    );
    fs::remove_file(desk.file("skills/cake/SKILL.md")).unwrap();
    desk.put("skills/soup/SKILL.md", "Cook\n");
    let want = [
        ("instructions.md", Why::Changed, 2),
        ("project.json", Why::Changed, 3),
        (RULES, Why::Changed, 5),
        ("skills/cake/SKILL.md", Why::Missing, 0),
        ("skills/soup/SKILL.md", Why::Added, 0),
        ("skills/tea/SKILL.md", Why::Changed, 8),
    ];
    assert_eq!(differs(&desk), want.map(|(file, why, line)| (file.to_owned(), why, line)));
    // A rule that is missing has the line where it would be.
    desk.put(RULES, "- First rule\n");
    assert!(differs(&desk).contains(&(RULES.into(), Why::Changed, 2)));
    desk.put("project.json", "{");
    assert!(differs(&desk)
        .iter()
        .any(|(file, why, _)| file == "project.json" && *why == Why::Json));
    fs::remove_dir_all(desk.file("")).unwrap();
    assert_eq!(differs(&desk), [(String::new(), Why::Missing, 0)]);
}
#[test]
fn private_files_belong_to_the_user_alone() {
    let desk = Desk::new("private");
    assert_eq!(write(&desk, "skills/tea/SKILL.md"), None);
    #[cfg(unix)]
    for (path, want) in [("skills/tea/SKILL.md", 0o600), ("skills", 0o700), ("", 0o700)] {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(desk.file(path)).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, want, "{path}");
    }
    let _: Place = desk.place();
}
