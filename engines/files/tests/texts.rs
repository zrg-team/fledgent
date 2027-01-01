//! Texts of a project and back, also after somebody has edited them.
mod common;
use common::{project, skill};
use fledgent_files::{onto, same, Project, Texts, Why};
use serde_json::json;

fn read(texts: &Texts) -> Project {
    let (project, problems) = Project::read(texts);
    assert!(problems.is_empty(), "{problems:?}");
    project
}
fn texts(all: &[(&str, &str)]) -> Texts {
    all.iter().map(|(path, text)| (path.to_string(), text.to_string())).collect()
}

#[test]
fn a_thousand_projects_come_back_the_same() {
    for n in 0..1000 {
        let p = project(n).plain();
        let all = p.texts();
        assert_eq!(read(&all), p, "{n}: {all:#?}");
        // A program of Windows wrote them, with its line ends and its mark at the start.
        let windows = |text: &String| format!("\u{feff}{}", text.replace('\n', "\r\n"));
        let other: Texts = all.iter().map(|(path, t)| (path.clone(), windows(t))).collect();
        assert_eq!(read(&other), p, "{n}");
        // The last line has no end, or a few too many.
        for end in ["", "\n\n"] {
            let cut = |t: &String| format!("{}{end}", t.trim_end_matches('\n'));
            let other: Texts = all.iter().map(|(path, t)| (path.clone(), cut(t))).collect();
            assert_eq!(read(&other), p, "{n}");
            assert!(all.iter().all(|(path, text)| same(path, text, &other[path])));
        }
        // Written over itself, nothing changes.
        for (path, text) in all.iter().chain(&other) {
            assert_eq!(onto(path, text, &all[path]).unwrap(), *text, "{n} {path}");
        }
    }
}
#[test]
fn another_project_can_be_written_over_any_file() {
    for n in 0..300 {
        let (one, two) = (project(n).plain().texts(), project(n + 1).plain());
        let over = two.texts().into_iter().map(|(path, text)| {
            let text = one.get(&path).map_or(text.clone(), |old| onto(&path, old, &text).unwrap());
            (path, text)
        });
        assert_eq!(read(&over.collect()), two, "{n}");
    }
}
#[test]
fn the_files_look_as_if_a_person_wrote_them() {
    let mut p = Project { instructions: Some("Build first.".into()), ..Default::default() };
    p.rules = vec!["Always use `npm test`".into(), "Never edit dist".into()];
    p.skills = vec![skill("tea", "Bring water to a boil.")];
    p.about = json!({ "name": "shop", "checks": ["npm test"] }).as_object().unwrap().clone();
    let all = p.texts();
    assert_eq!(all["instructions.md"], "Build first.\n");
    assert_eq!(all["rules.md"], "- Always use `npm test`\n- Never edit dist\n");
    let tea = "---\nname: tea\ndescription: Makes tea\n---\n\nBring water to a boil.\n";
    assert_eq!(all["skills/tea/SKILL.md"], tea);
    let about =
        "{\n  \"format\": 1,\n  \"name\": \"shop\",\n  \"checks\": [\n    \"npm test\"\n  ]\n}\n";
    assert_eq!(all["project.json"], about);
}
#[test]
fn rules_that_people_write_by_hand() {
    let hand = "# Rules\n\nOnly what counts everywhere.\n\n* Always use `npm test`\n+ See [the \
                guide](docs/GUIDE.md)\n  before a release\n1. Always use tabs\n2) Never use tabs\n\n\
                ## Later\n- always use TABS\n- \n- - -\n<!-- - Not this one\n- nor this -->\n\
                ```\n- an example\n```\n    - Deeper\n";
    let p = read(&texts(&[("rules.md", hand)]));
    // Two that go against each other are both there, and the same one only once.
    let rules = [
        "Always use `npm test`",
        "See [the guide](docs/GUIDE.md) before a release",
        "Always use tabs",
        "Never use tabs",
        "Deeper",
    ];
    assert_eq!(p.rules, rules);
    // What is no rule stays where it is, and a new rule comes after the one before it.
    let next = Project {
        rules: ["Always use `npm test`", "Always build", "Never use tabs", "Deeper", "Last"]
            .map(String::from)
            .into(),
        ..Default::default()
    };
    let text = onto("rules.md", hand, &next.texts()["rules.md"]).unwrap();
    assert_eq!(read(&texts(&[("rules.md", &text)])).rules, next.rules);
    for stays in ["# Rules\n\nOnly what", "`npm test`\n- Always build\n", "## Later\n", "- an exa"]
    {
        assert!(text.contains(stays), "{stays}: {text}");
    }
    assert!(!text.contains("guide") && !text.to_lowercase().contains("always use tabs"), "{text}");
    assert!(text.ends_with("    - Deeper\n- Last\n"), "{text}");
}
#[test]
fn an_empty_file_has_nothing() {
    for text in ["", "\n", "\u{feff}", "  \r\n"] {
        let p = read(&texts(&[("rules.md", text), ("instructions.md", text)]));
        assert_eq!(p, Project::default());
    }
    assert_eq!(onto("rules.md", "", "- One rule\n").unwrap(), "- One rule\n");
}
#[test]
fn a_head_in_any_form_of_yaml() {
    let of = |head: &str| {
        let text = format!("---\n{head}\n---\nBody\n");
        let p = read(&texts(&[("skills/tea/SKILL.md", &text)]));
        assert_eq!(p.skills[0].body, "Body");
        (p.skills[0].name.clone(), p.skills[0].description.clone())
    };
    let tea = |about: &str| ("tea".to_owned(), about.to_owned());
    assert_eq!(of("name: 'tea'\ndescription: 'It''s tea'"), tea("It's tea"));
    assert_eq!(of("description: >-\n  Makes\n  tea\nname: tea # short"), tea("Makes tea"));
    assert_eq!(of("name: tea\ndescription: |\n  a\n  b"), tea("a\nb"));
    assert_eq!(of("name: tea\ndescription: Makes\n  tea"), tea("Makes tea"));
    assert_eq!(of("\"name\": \"tea\"\n\n# why\ndescription: \"a\\nb\""), tea("a\nb"));
    // Without a name it has the one of its folder, and without a head no description.
    assert_eq!(of("license: MIT"), tea(""));
    let p = read(&texts(&[("skills/nul_/SKILL.md", "Only steps\n")]));
    assert_eq!((&*p.skills[0].name, &*p.skills[0].body), ("nul", "Only steps"));
}
#[test]
fn what_only_the_file_has_stays() {
    let hand = "---\n# Ours\nname: tea\nlicense: MIT\ndescription: >\n  Makes\n  tea\n\
                metadata:\n  by: me\n---\n\n\n# Steps\n\nBoil.\n\n";
    let path = "skills/tea/SKILL.md";
    let mut p = read(&texts(&[(path, hand)]));
    // The same skill changes nothing at all.
    assert_eq!(onto(path, hand, &p.texts()[path]).unwrap(), hand);
    p.skills[0].description = "Makes: coffee".into();
    let text = onto(path, hand, &p.texts()[path]).unwrap();
    let want = "---\n# Ours\nname: tea\nlicense: MIT\ndescription: \"Makes: coffee\"\n\
                metadata:\n  by: me\n---\n\n\n# Steps\n\nBoil.\n\n";
    assert_eq!(text, want);
    p.skills[0].body = "New".into();
    let text = onto(path, hand, &p.texts()[path]).unwrap();
    assert!(text.contains("license: MIT") && text.ends_with("---\n\nNew\n"), "{text}");
    // Line ends and the mark of Windows stay too.
    let windows = "\u{feff}- One\r\n- Two\r\n";
    assert_eq!(onto("rules.md", windows, "- One\n- New\n").unwrap(), "\u{feff}- One\r\n- New\r\n");

    let json = "{\"format\":1,\"later\":{\"a\":1},\"name\":\"old\",\"icon\":{\"shape\":\"owl\",\
                \"glow\":2},\"apps\":[{\"id\":\"site\",\"brief\":\"b\",\"pin\":true}],\"checks\":[]}";
    let next = json!({ "name": "new", "icon": { "shape": "cat" },
        "apps": [{ "id": "game", "brief": "g" }, { "id": "site", "brief": "c" }] });
    let next = Project { about: next.as_object().unwrap().clone(), ..Default::default() };
    let text = onto("project.json", json, &next.texts()["project.json"]).unwrap();
    let want = json!({ "format": 1, "later": { "a": 1 }, "name": "new",
        "icon": { "shape": "cat", "glow": 2 },
        "apps": [{ "id": "game", "brief": "g" }, { "id": "site", "brief": "c", "pin": true }] });
    assert_eq!(serde_json::from_str::<serde_json::Value>(&text).unwrap(), want);
    // The app is told only what it knows.
    assert_eq!(read(&texts(&[("project.json", &text)])).about, next.about);
}
#[test]
fn a_broken_file_names_its_line() {
    let why = |path: &str, text: &str| {
        let (p, problems) = Project::read(&texts(&[(path, text)]));
        assert_eq!(p, Project::default(), "{text}");
        assert_eq!(problems.len(), 1, "{text}: {problems:?}");
        assert_eq!(problems[0].file, path);
        (problems[0].why.clone(), problems[0].line)
    };
    let tea = "skills/tea/SKILL.md";
    assert_eq!(why(tea, "---\nname: tea\nno end"), (Why::Head, 1));
    assert_eq!(why(tea, "---\nname: tea\ndescription: \"open\n---\nBody"), (Why::Head, 3));
    assert_eq!(why(tea, "---\nname: tea\ndescription: a: b\n---\nBody"), (Why::Head, 3));
    assert_eq!(why(tea, "---\nname: tea\ndescription: [a]\n---\nBody"), (Why::Head, 3));
    assert_eq!(why(tea, "---\nname: Foo\n---\nBody"), (Why::Name, 2));
    assert_eq!(why(tea, "---\nname: tea\n---\n\n"), (Why::Empty, 3));
    assert_eq!(why("skills/Foo/SKILL.md", "Body"), (Why::Name, 1));
    assert_eq!(why("project.json", "{\n \"name\": \"a\",\n}"), (Why::Json, 3));
    assert_eq!(why("project.json", "[]"), (Why::Json, 1));
    assert_eq!(why("project.json", "{\"format\":\"x\"}"), (Why::Json, 1));
    assert_eq!(why("project.json", "{\n\"format\": 2}"), (Why::Newer, 2));
    // Names that lead to each other would take all memory, and values in values all of the stack.
    let bomb = format!("---\na: &a [x, x]\nb: {}\n---\nBody", "[".repeat(100_000));
    assert_eq!(why(tea, &bomb).0, Why::Head);
    let p = read(&texts(&[(tea, "---\na: &a {b: c}\nd: *a\nname: tea\n---\nBody")]));
    assert_eq!(p.skills.len(), 1);
}
#[test]
fn skills_with_the_same_name_or_a_name_of_windows() {
    let all: Vec<_> = (0..24).map(|n| skill(&format!("skill-{n}"), "Body")).collect();
    let p = Project { skills: all, ..Default::default() }.plain();
    assert_eq!(read(&p.texts()).skills.len(), 24);
    let p = Project {
        skills: ["com1", "com10", "con", "nul"].map(|name| skill(name, "x")).into(),
        ..Default::default()
    };
    let all = p.texts();
    let paths: Vec<&str> = all.keys().map(String::as_str).filter(|p| p.contains('/')).collect();
    let want = ["skills/com10/", "skills/com1_/", "skills/con_/", "skills/nul_/"];
    assert_eq!(paths, want.map(|dir| format!("{dir}SKILL.md")));
    assert_eq!(read(&all).skills, p.skills);
    // Only the first one counts, and the other is named.
    let two =
        texts(&[("skills/a/SKILL.md", "---\nname: tea\n---\nA"), ("skills/tea/SKILL.md", "B")]);
    let (p, problems) = Project::read(&two);
    assert_eq!((p.skills.len(), &*p.skills[0].body), (1, "B"), "the one in its own folder");
    assert_eq!((&*problems[0].file, problems[0].why.clone()), ("skills/a/SKILL.md", Why::Twice));
}
