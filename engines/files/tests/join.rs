//! Two versions of one text become one, and both sides of a conflict are kept.
mod common;
use common::{project, Row};
use fledgent_files::{join, onto, resolve, Clash, Joined, Project, Why};
use std::fs;

const RULES: &str = "rules.md";
const NOTE: &str = "instructions.md";
const TEA: &str = "skills/tea/SKILL.md";

fn rules(all: &[&str]) -> String {
    all.iter().map(|rule| format!("- {rule}\n")).collect()
}
fn read(text: &str) -> Vec<String> {
    let (p, problems) = Project::read(&[(RULES.to_owned(), text.to_owned())].into());
    assert!(problems.is_empty(), "{problems:?}");
    p.rules
}
fn both(base: &[&str], ours: &[&str], theirs: &[&str]) -> (Vec<String>, Vec<Clash>) {
    let Joined { text, clashes } =
        join(RULES, Some(&rules(base)), &rules(ours), &rules(theirs)).unwrap();
    (read(&text), clashes)
}

#[test]
fn rules_are_joined_one_by_one() {
    let base = ["a", "b", "c"];
    assert_eq!(
        both(&base, &["a", "b", "c", "x"], &["a", "b", "c", "y"]).0,
        ["a", "b", "c", "y", "x"]
    );
    assert_eq!(both(&base, &["a", "b", "c", "x"], &["a", "b", "c", "x"]).0, ["a", "b", "c", "x"]);
    assert_eq!(both(&base, &["a", "c"], &["a", "c"]).0, ["a", "c"]);
    assert_eq!(both(&base, &["a", "c"], &["a", "b"]).0, ["a"]);
    assert_eq!(both(&base, &["b", "c"], &["a", "b", "c", "y"]).0, ["b", "c", "y"]);
    assert_eq!(both(&base, &["a", "b2", "c"], &["a", "b", "c", "y"]).0, ["a", "b2", "c", "y"]);
    // One of them has put them in another order.
    assert_eq!(both(&base, &["a", "b", "c", "x"], &["c", "b", "a"]).0.len(), 4);
    // Nobody is asked about any of these.
    assert!(both(&base, &["x", "b", "c"], &["a", "b", "y"]).1.is_empty());
    // Without the text before both, nothing is known to be gone.
    let text = join(RULES, None, &rules(&["a", "x"]), &rules(&["a", "y"])).unwrap().text;
    assert_eq!(read(&text), ["a", "y", "x"]);
}
#[test]
fn the_same_rule_changed_by_both_is_kept_twice_and_asked_once() {
    let (all, clashes) = both(&["a", "b", "c"], &["a", "b ours", "c"], &["a", "b theirs", "c"]);
    assert_eq!(all, ["a", "b theirs", "b ours", "c"]);
    let want = Clash {
        part: "rule".into(),
        before: Some("b".into()),
        ours: "b ours".into(),
        theirs: "b theirs".into(),
    };
    assert_eq!(clashes, [want]);
    // Changed in the same way, and changed while the other one took it away.
    assert_eq!(both(&["a", "b"], &["a", "B"], &["a", "B"]), (vec!["a".into(), "B".into()], vec![]));
    assert_eq!(both(&["a", "b"], &["a", "B"], &["a"]), (vec!["a".into(), "B".into()], vec![]));
    assert_eq!(both(&["a", "b"], &["a"], &["a", "B"]), (vec!["a".into(), "B".into()], vec![]));
}
#[test]
fn joining_again_changes_nothing() {
    // A program that has ended after it wrote the file, but before it noted that, joins once more.
    for n in 0..300 {
        let of = |n: u64| project(n).plain().texts();
        let (base, ours, theirs) = (of(n), of(n + 1000), of(n + 2000));
        for path in [RULES, NOTE, "project.json"] {
            let side = |all: &fledgent_files::Texts| all.get(path).cloned().unwrap_or_default();
            let (base, ours, theirs) = (side(&base), side(&ours), side(&theirs));
            if path == "project.json" || !(base.is_empty() && ours.is_empty() && theirs.is_empty())
            {
                let once = join(path, Some(&base), &ours, &theirs).unwrap().text;
                // Nothing that one of them has added is missing.
                if path == RULES {
                    let (all, before) = (read(&once), read(&base));
                    let is_new = |rule: &&String| !before.contains(rule);
                    let (o, t) = (read(&ours), read(&theirs));
                    for rule in o.iter().chain(&t).filter(is_new) {
                        assert!(all.contains(rule), "{n}: {rule} is not in {all:?}");
                    }
                    let again = join(path, Some(&base), &ours, &once).unwrap().text;
                    assert_eq!(read(&again), all, "{n}");
                }
            }
        }
    }
}
#[test]
fn one_side_alone_is_just_that_side() {
    for n in 0..200 {
        let (base, next) = (project(n).plain(), project(n + 1).plain());
        let (base, next) = (base.texts(), next.texts());
        for (path, text) in &next {
            let Some(old) = base.get(path) else { continue };
            // The app has no skill without steps.
            if !Project::read(&[(path.clone(), text.clone())].into()).1.is_empty() {
                continue;
            }
            for (ours, theirs) in [(old, text), (text, old), (text, text)] {
                let Joined { text: found, clashes } = join(path, Some(old), ours, theirs).unwrap();
                let read = |t: &str| Project::read(&[(path.clone(), t.to_owned())].into()).0;
                assert_eq!(read(&found), read(text), "{n} {path}");
                assert!(clashes.is_empty());
            }
        }
    }
}
#[test]
fn instructions_are_joined_line_by_line() {
    let base = "# Build\n\nRun npm.\n\n# Test\n\nRun all.\n";
    let ours = "# Build\n\nRun pnpm.\n\n# Test\n\nRun all.\n";
    let theirs = "# Build\n\nRun npm.\n\n# Test\n\nRun all.\n\nOnly on Linux.\n";
    let done = join(NOTE, Some(base), ours, theirs).unwrap();
    let want = "# Build\n\nRun pnpm.\n\n# Test\n\nRun all.\n\nOnly on Linux.\n";
    assert_eq!((&*done.text, done.clashes.len()), (want, 0));
    // Both have changed the same line.
    let theirs = base.replace("npm", "yarn");
    let done = join(NOTE, Some(base), ours, &theirs).unwrap();
    assert!(done.text.contains("Run yarn.\nRun pnpm.\n"), "{}", done.text);
    assert_eq!((&*done.clashes[0].ours, &*done.clashes[0].theirs), ("Run pnpm.", "Run yarn."));
    assert_eq!(done.clashes[0].before.as_deref(), Some("Run npm."));
    // Both have added something at the same place. That is no question.
    let add = |line: &str| format!("{base}\n{line}\n");
    let done = join(NOTE, Some(base), &add("Ours"), &add("Theirs")).unwrap();
    assert!(done.text.contains("Ours") && done.text.contains("Theirs") && done.clashes.is_empty());
    // A line that looks like a mark of a conflict is only a line.
    let odd = "<<<<<<< a\n=======\n>>>>>>> b\n";
    let done = join(NOTE, Some(odd), &format!("x\n{odd}"), &format!("{odd}y\n")).unwrap();
    assert_eq!(done.text, format!("x\n{odd}y\n"));
}
#[test]
fn a_skill_is_joined_part_by_part() {
    let of = |about: &str, body: &str, more: &str| {
        format!("---\nname: tea\ndescription: {about}\n{more}---\n\n{body}\n")
    };
    let base = of("Makes tea", "One\n\nTwo\n\nThree", "");
    let ours = of("Makes good tea", "One\n\nTwo\n\n3", "");
    let theirs = of("Makes tea", "1\n\nTwo\n\nThree", "license: MIT\n");
    let done = join(TEA, Some(&base), &ours, &theirs).unwrap();
    assert_eq!(done.text, of("Makes good tea", "1\n\nTwo\n\n3", "license: MIT\n"));
    let theirs = of("Makes green tea", "One\n\nTwo\n\nThree", "");
    let done = join(TEA, Some(&base), &ours, &theirs).unwrap();
    // There is room for one description only, so the one that is there stays until somebody decides.
    assert_eq!(done.text, of("Makes green tea", "One\n\nTwo\n\n3", ""));
    assert_eq!((&*done.clashes[0].part, done.clashes.len()), ("description", 1));
}
#[test]
fn the_project_is_joined_field_by_field() {
    let base = r#"{"format":1,"name":"shop","icon":{"shape":"owl"},"checks":["a","b"]}"#;
    let ours = r#"{"format":1,"name":"store","icon":{"shape":"owl"},"checks":["a","b","c"]}"#;
    let theirs = r#"{"format":1,"name":"shop","icon":{"shape":"cat"},"checks":["b","d"],"new":1}"#;
    let done = join("project.json", Some(base), ours, theirs).unwrap();
    let now: serde_json::Value = serde_json::from_str(&done.text).unwrap();
    let want = serde_json::json!({ "format": 1, "name": "store", "icon": { "shape": "cat" },
        "checks": ["b", "d", "c"], "new": 1 });
    assert_eq!((now, done.clashes.len()), (want, 0));
    let theirs = r#"{"format":1,"name":"market","icon":{"shape":"owl"},"checks":["a","b"]}"#;
    let done = join("project.json", Some(base), ours, theirs).unwrap();
    assert!(done.text.contains("market"));
    assert_eq!((&*done.clashes[0].part, &*done.clashes[0].ours), ("name", "\"store\""));
    assert_eq!(join("project.json", Some(base), ours, "{").unwrap_err(), Why::Json);
    // The same file was approved twice, each time with something else in it. That is no question.
    let sum = |sum: &str| format!(r#"{{"approved":[{{"file":"a.png","sha256":"{sum}"}}]}}"#);
    let done = join("project.json", Some(&sum("1")), &sum("2"), &sum("3")).unwrap();
    assert!(done.text.contains("\"3\"") && done.clashes.is_empty());
}

/// What each source control writes when two people have changed the same rule and each has added one.
/// The files come from the real programs, see `tests/marks/README.md`.
#[test]
fn the_marks_of_every_source_control_are_read() {
    let base = rules(&["Always use tabs", "Never edit dist", "Keep it short"]);
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/marks");
    let mut count = 0;
    for file in fs::read_dir(dir).unwrap().flatten() {
        let name = file.file_name().into_string().unwrap();
        if name == "README.md" {
            continue;
        }
        let text = fs::read_to_string(file.path()).unwrap();
        for windows in [false, true] {
            let text = if windows { text.replace('\n', "\r\n") } else { text.clone() };
            for base in [Some(&*base), None] {
                let done = resolve(RULES, base, &text).unwrap_or_else(|e| panic!("{name}: {e:?}"));
                let all = read(&done.expect("it has marks").text);
                let mut want = vec![
                    "Always use two spaces",
                    "Always use four spaces",
                    "Never edit dist",
                    "Keep it short",
                    "Ours is new",
                    "Theirs is new",
                ];
                if name.contains("three") {
                    want.push("Always use three spaces");
                }
                for rule in &want {
                    assert!(all.contains(&rule.to_string()), "{name}: {rule} is not in {all:?}");
                }
                assert!(base.is_none() || !all.contains(&"Always use tabs".to_owned()), "{name}");
                let most = want.len() + usize::from(base.is_none());
                assert!(all.len() <= most, "{name}: {all:?}");
            }
        }
        count += 1;
    }
    assert!(count >= 12, "{count}");
}
#[test]
fn what_this_branch_has_stays_in_a_conflict() {
    // The app has seen the side of this branch already, and that is not what both began with.
    let seen = "- First\n- Mine\n";
    let text = "- First\n<<<<<<< HEAD\n- Mine\n=======\n- Theirs\n>>>>>>> main\n";
    let done = resolve(RULES, Some(seen), text).unwrap().unwrap();
    assert!(
        ["- First", "- Mine", "- Theirs"].iter().all(|rule| done.text.contains(rule)),
        "{}",
        done.text
    );
    // Another one came after that, and the app has not looked since.
    let more = text.replace("- Mine\n", "- Mine\n- Mine too\n");
    let done = resolve(RULES, Some(seen), &more).unwrap().unwrap();
    assert_eq!(read(&done.text).len(), 4, "{}", done.text);
    let entry = |file: &str| format!("{{\n\"file\": \"{file}\",\n\"sha256\": \"a\"\n}}");
    let json = |list: &str| format!("{{\n\"approved\": [\n{list}\n]\n}}\n");
    let marks = format!("<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> main", entry("a-v2"), entry("b"));
    let done =
        resolve("project.json", Some(&json(&entry("a-v2"))), &json(&marks)).unwrap().unwrap();
    assert!(done.text.contains("\"a-v2\"") && done.text.contains("\"b\""), "{}", done.text);
}
#[test]
fn half_a_mark_makes_a_broken_file() {
    for (text, line) in [
        ("- a\n<<<<<<< HEAD\n- b\n", 2),
        ("- a\n<<<<<<< HEAD\n- b\n=======\n- c\n", 2),
        ("- a\n<<<<<<< HEAD\n- b\n>>>>>>> x\n", 2),
        ("- a\n- b\n>>>>>>> x\n", 3),
        ("<<<<<<< a\n- b\n=======\n- c\n>>>>>>> x\n<<<<<<< b\n", 6),
        ("<<<<<<< a\n<<<<<<< b\n=======\n- c\n>>>>>>> x\n", 1),
    ] {
        assert_eq!(resolve(RULES, None, text).unwrap_err(), (Why::Marks, line), "{text}");
    }
    // No marks at all, and a title with a line below it.
    assert_eq!(resolve(NOTE, None, "Title\n=======\n\nText\n"), Ok(None));
    assert_eq!(resolve(NOTE, None, "<<<<<<<< eight\n"), Ok(None));
    // A text about conflicts had its marks before, so they are part of it.
    let guide = "Look for this:\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> main\n";
    assert_eq!(resolve(NOTE, Some(guide), &format!("{guide}\nMore\n")), Ok(None));
    assert_eq!(resolve(NOTE, Some(guide), guide), Ok(None));
}
#[test]
fn marks_in_every_kind_of_file() {
    let marks =
        |ours: &str, theirs: &str| format!("<<<<<<< HEAD\n{ours}=======\n{theirs}>>>>>>> other\n");
    let tea = |line: String| format!("---\nname: tea\n{line}---\n\nBoil\n");
    let base = tea("description: Tea\n".into());
    let text = tea(marks("description: Ours\n", "description: Theirs\n"));
    let done = resolve(TEA, Some(&base), &text).unwrap().unwrap();
    assert_eq!((done.text, done.clashes.len()), (tea("description: Theirs\n".into()), 1));
    let json = |line: String| format!("{{\n  \"format\": 1,\n{line}}}\n");
    let text = json(marks("  \"name\": \"a\"\n", "  \"name\": \"b\"\n"));
    let done = resolve("project.json", None, &text).unwrap().unwrap();
    assert!(done.text.contains("\"b\"") && done.clashes.len() == 1);
    // Both sides have to be whole again without the marks.
    let text = json(marks("  \"name\": \"a\",\n", "  \"name\": \"b\"\n"));
    assert_eq!(resolve("project.json", None, &text).unwrap_err().0, Why::Json);
}
#[test]
fn no_text_makes_it_fail() {
    let parts = [
        "<<<<<<< a",
        "=======",
        ">>>>>>> b",
        "||||||| c",
        "%%%%%%% d",
        "+++++++ e",
        "------- f",
        "\\\\\\\\\\\\\\ g",
        "- a",
        "+b",
        " c",
        "---",
        "name: x",
        "",
        "{",
        "}",
        "\"a\": 1",
    ];
    for n in 0..5000 {
        let mut row = Row::new(n);
        let mut text = |most: usize| -> String {
            (0..row.below(most)).map(|_| format!("{}\n", parts[row.below(parts.len())])).collect()
        };
        let (base, one, two) = (text(12), text(20), text(12));
        for path in [RULES, NOTE, TEA, "project.json"] {
            let _ = resolve(path, Some(&base), &one);
            let _ = join(path, Some(&base), &one, &two);
            let _ = onto(path, &one, &two);
        }
    }
}
