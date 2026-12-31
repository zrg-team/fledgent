//! How memories are found, see search.rs.
use super::*;
use rusqlite::Connection;

/// The notes that a session finds, and those on the page. A star is a close match.
fn names(d: &Desk, text: &str, place: Option<&str>) -> Vec<String> {
    let hits = d.index.find(text, 12, place);
    let name = |hit: &crate::model::Hit| {
        let item = d.index.first(hit.card);
        format!("{}{}", item.name, if hit.near { "*" } else { "" })
    };
    hits.list.iter().map(name).collect()
}
fn said(name: &str, text: &str) -> String {
    format!(
        "---\nname: {name}\ndescription: \"A note\"\nmetadata:\n  type: project\n---\n\n{text}\n"
    )
}

#[test]
fn a_part_of_a_word_and_every_language_is_found() {
    let mut d = Desk::new("parts");
    d.at.projects[0].share = true;
    let dir = d.notes("shop");
    for (name, text) in [
        ("steps", "The onboarding has three steps and asks for no address."),
        ("sound", "通知の音を消す設定は「一般」にあります。"),
        ("thai", "การแจ้งเตือนอยู่ในหน้าตั้งค่า"),
        ("chinese", "发布前必须运行所有测试。"),
        ("korean", "알림 소리는 설정에서 끕니다."),
        ("port", "The dev server listens on localhost:5173 and nothing else."),
        ("version", "Version v0.16.0 needs the new updater key."),
        ("path", "The list is drawn in apps/ui/src/features/terminals/SessionList.tsx."),
        ("setting", "Set FLEDGENT_PYTHON only for tests of the build."),
        ("camel", "useMemoryStore keeps the last answer for two seconds, a => b."),
        ("road", "Khi đổi đường dẫn thì phải khởi động lại máy chủ."),
    ] {
        d.put(dir.join(format!("{name}.md")), &said(name, text));
    }
    d.look();
    for (text, name) in [
        ("boarding", "steps"),
        ("消す", "sound"),
        ("設定", "sound"),
        ("ตั้งค่า", "thai"),
        ("测试", "chinese"),
        ("설정", "korean"),
        ("5173", "port"),
        ("0.16", "version"),
        ("updat", "version"),
        ("SessionList", "path"),
        ("List.tsx", "path"),
        ("features/terminals", "path"),
        ("PYTHON", "setting"),
        ("gent_py", "setting"),
        ("MemoryStore", "camel"),
        ("=>", "camel"),
        ("duong dan", "road"),
        ("khởi động", "road"),
    ] {
        let mut found = names(&d, text, Some("shop"));
        found.retain(|name| !name.ends_with('*'));
        assert_eq!(found, [name], "{text}");
        // A session finds the same.
        let lines = d.index.search("shop", text, 12).unwrap().lines;
        assert!(lines[0].starts_with(&format!("- {name} ")), "{text}: {lines:?}");
    }
    // Words of another kind do not hide it.
    let lines = d.index.search("shop", "mute 消す silent", 12).unwrap().lines;
    assert!(lines[0].starts_with("- sound "), "{lines:?}");
}
#[test]
fn forms_of_a_word_and_close_ones_come_after_all_words() {
    let mut d = Desk::new("forms");
    let dir = d.notes("shop");
    for (name, text) in [
        ("both", "Deploy on Friday."),
        ("form", "The deployment runs on Friday."),
        ("one", "Friday is a good day."),
        ("none", "Colors are variables."),
    ] {
        d.put(dir.join(format!("{name}.md")), &said(name, text));
    }
    d.look();
    assert_eq!(names(&d, "deploy friday", None), ["both", "form", "one*"]);
    assert_eq!(names(&d, "deployment friday", None), ["form", "both*", "one*"]);
    assert_eq!(names(&d, "friday", None).len(), 3);
    assert_eq!(names(&d, "", None), [""; 0]);
    // With many full matches, nobody needs the close ones.
    for i in 0..10 {
        d.put(
            dir.join(format!("more{i}.md")),
            &said(&format!("more{i}"), &format!("Deploy {i}. Friday.")),
        );
    }
    d.look();
    let hits = d.index.find("deploy friday", 50, None);
    assert_eq!((hits.total, hits.list.iter().filter(|hit| hit.near).count()), (12, 0));
}
#[test]
fn what_belongs_to_no_project_has_no_index_on_the_disk() {
    let mut d = Desk::new("loose");
    let file = d.put(d.notes("other").join("a.md"), &said("a", "The release waits."));
    d.put(d.notes("shop").join("b.md"), &said("b", "A release on Friday."));
    d.look();
    assert_eq!(names(&d, "release", None).len(), 2);
    let place = d.index.cards.iter().find(|c| c.place != "shop").unwrap().place.clone();
    assert_eq!(names(&d, "release", Some(&place)), ["a"]);
    assert_eq!(names(&d, "release", Some("shop")), ["b"]);
    assert!(d.base.join("kept/projects/shop/index.db").exists());
    let kept = fs::read_dir(d.base.join("kept/projects")).unwrap().count();
    assert_eq!(kept, 1);
    // It is brought up to date like the others, and made again after a while without a search.
    d.put(&file, &said("a", "The deployment waits."));
    d.look();
    assert_eq!(names(&d, "release", Some(&place)), [""; 0]);
    assert_eq!(names(&d, "deployment", Some(&place)), ["a"]);
    *d.index.loose.lock().unwrap() = None;
    assert_eq!(names(&d, "deployment", Some(&place)), ["a"]);
}
#[test]
fn a_search_is_no_news() {
    let mut d = Desk::new("no-news");
    // Claude Code keeps the notes, so the project has no folder of its own before the first search.
    d.at.projects[0].share = true;
    let dir = d.notes("shop");
    d.put(dir.join("tests.md"), &said("tests", "Run the tests with make."));
    d.look();
    let (rev, made) = (d.index.rev.clone(), d.index.made);
    assert_eq!(names(&d, "tests", Some("shop")), ["tests"]);
    assert!(d.base.join("kept/projects/shop/index.db").exists());
    d.look();
    assert_eq!((&d.index.rev, d.index.made), (&rev, made));
}
#[test]
fn a_deleted_note_leaves_the_index_at_once() {
    let mut d = Desk::new("unlisted");
    d.put(d.notes("shop").join("a.md"), &said("a", "A strange secret of mine."));
    let card = d.one("shop");
    let file = d.base.join("kept/projects/shop/index.db");
    // Without a search there is none, and to delete a note makes none.
    let done = d.index.remove(&card.id, None).unwrap();
    assert!(!file.exists());
    d.restore(&done).unwrap();
    let card = d.one("shop");
    assert_eq!(names(&d, "strange", None), ["a"]);
    let has = |file: &Path| {
        let bytes = fs::read(file).unwrap();
        bytes.windows(7).any(|part| part == b"strange")
    };
    assert!(has(&file));
    d.index.remove(&card.id, None).unwrap();
    assert!(!has(&file));
}
#[test]
fn an_index_of_an_older_version_is_made_again() {
    let mut d = Desk::new("older");
    d.put(d.notes("shop").join("a.md"), &said("a", "A release."));
    let file = d.base.join("kept/projects/shop/index.db");
    fs::create_dir_all(file.parent().unwrap()).unwrap();
    let db = Connection::open(&file).unwrap();
    db.execute_batch("CREATE TABLE notes(id INTEGER, member TEXT); PRAGMA user_version = 1")
        .unwrap();
    drop(db);
    d.look();
    assert_eq!(names(&d, "release", None), ["a"]);
    let db = Connection::open(&file).unwrap();
    assert_eq!(
        db.query_row("SELECT count(stamp) FROM notes", [], |r| r.get::<_, i64>(0)).unwrap(),
        1
    );
}
#[test]
fn a_session_gets_no_list_of_what_only_shares_a_common_word() {
    let mut d = Desk::new("weak");
    d.at.projects[0].share = true;
    let dir = d.notes("shop");
    for i in 0..30 {
        let text =
            format!("The list number {i} of the map is long and says a lot about other things.");
        d.put(dir.join(format!("n{i}.md")), &said(&format!("n{i}"), &text));
    }
    d.put(dir.join("right.md"), &said("right", "Never release on a Friday, the map is late."));
    d.look();
    let found = d.index.search("shop", "release friday map", 12).unwrap();
    assert!(found.lines[0].starts_with("- right "), "{:?}", found.lines);
    assert_eq!((found.lines.len(), found.more), (5, 0));
    // When the word is all that was asked, all of them have it.
    let found = d.index.search("shop", "map", 12).unwrap();
    assert_eq!((found.lines.len(), found.more), (12, 19));
}
