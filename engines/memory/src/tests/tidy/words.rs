//! Old memories get words that a search finds them by.
use super::*;
use crate::model::Hit;

/// With words for each of these notes, by its name.
type Given<'a> = &'a [(&'a str, &'a str)];
impl Desk {
    /// The notes that somebody is asked for words about.
    fn wordless(&mut self, more: Value) -> Vec<Value> {
        let mut q = json!({ "op": "look", "place": "shop" });
        q.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        let all = self.ask(q).unwrap();
        let tasks = all.as_array().unwrap().iter();
        tasks.flat_map(|t| t["wordless"].as_array().cloned().unwrap_or_default()).collect()
    }
    /// Gives the program what a client has answered. What can be made at once, and how much was found.
    fn worded(&mut self, notes: Vec<Value>, given: Given) -> (Vec<String>, usize) {
        let id = |n: &Value| n["id"].as_str().unwrap().to_owned();
        let asked = notes.iter().map(id).collect();
        let words = given.iter().map(|(id, words)| (format!("{id}.md"), (*words).into())).collect();
        let q = json!({ "place": "shop", "notes": [], "wordless": notes });
        let q: Think = serde_json::from_value(q).unwrap();
        self.look();
        let named = Named { asked, missed: 0, words };
        match self.index.found(&q, Found::default(), named).unwrap() {
            Next::Taken { make, found, missed: 0 } => (make, found),
            _ => panic!("everything was answered"),
        }
    }
    fn give(&mut self, given: Given) -> (Vec<String>, usize) {
        let notes = self.wordless(json!({ "words": true }));
        self.worded(notes, given)
    }
    /// The one change that is about words.
    fn waits(&mut self) -> Option<Change> {
        let all = self.room("shop").changes.into_iter().filter(|c| c.kind == What::Words);
        let all: Vec<_> = all.collect();
        assert!(all.len() < 2, "one for all of them");
        all.into_iter().next()
    }
    fn hits(&mut self, text: &str) -> Vec<String> {
        self.look();
        let all = self.index.find(text, 9, Some("shop"));
        all.list.iter().filter(|h: &&Hit| !h.near).map(|h| h.card.title.clone()).collect()
    }
}
fn titles(c: &Change) -> Vec<(&str, &str)> {
    assert!(c.added.iter().enumerate().all(|(i, f)| f.note == Some(i) && f.part == "search"));
    c.notes.iter().zip(&c.added).map(|(n, f)| (&*n.title, &*f.text)).collect()
}
const WORDS: Given = &[("run", "unit test, kiểm thử"), ("port", "localhost, cổng")];

#[test]
fn old_notes_get_words_in_one_change() {
    let (mut d, dir) = shop("named");
    // One as somebody has written it by hand, with other line ends.
    let hand = "---\r\nname: port\r\nmetadata:\r\n  type: reference   \r\n---\r\nThe port. See [[again]].\r\n\r\n";
    d.put(dir.join("port.md"), hand);
    let old = SystemTime::now() - Duration::from_secs(9000);
    for name in ["run.md", "again.md", "port.md"] {
        fs::File::options().write(true).open(dir.join(name)).unwrap().set_modified(old).unwrap();
    }
    let before = d.files();
    let room = d.room("shop");
    assert_eq!((room.words.notes, room.words.questions, room.fresh), (3, 1, 3));
    assert!(room.words.tokens > 300, "{}", room.words.tokens);
    assert!(d.hits("cổng").is_empty() && d.hits("unit").is_empty());

    // Both questions go to the same client at the same time.
    let look = d.ask(json!({ "op": "look", "place": "shop" })).unwrap();
    let size = |key: &str| look[0][key].as_array().unwrap().len();
    assert_eq!((look.as_array().unwrap().len(), size("notes"), size("wordless")), (1, 3, 3));
    let (make, found) = d.give(WORDS);
    assert_eq!((make.len(), found), (0, 1));
    let c = d.waits().unwrap();
    assert_eq!(titles(&c), [("Run the tests", WORDS[0].1), ("Dev server", WORDS[1].1)]);
    assert!(c.safe && c.checked && c.gone.is_empty());
    let room = d.room("shop");
    assert_eq!((room.words.notes, room.at, room.fresh), (0, 0, 3), "nobody has compared them");
    assert_eq!(d.files(), before, "nothing was changed yet");

    // A Fledgent that does not know this kind reads the same file.
    let kept = |d: &Desk| serde_json::from_str::<Value>(&d.get("kept/tidy.json")).unwrap();
    let shop = &kept(&d)["places"]["shop"];
    assert_eq!((&shop["open"], &shop["open_words"][0]["kind"]), (&json!([]), &json!("words")));
    let done = d.make("shop", &c);
    let shop = &kept(&d)["places"]["shop"];
    assert_eq!((&shop["done"], &shop["done_words"][0]["kind"]), (&json!([]), &json!("words")));
    assert_eq!((done.count, &done.id), (Some(2), &None));
    let line = |name: &str| d.get(dir.join(name));
    assert_eq!(line("port.md"), hand.replace("metadata:", "search: localhost, cổng\r\nmetadata:"));
    assert!(line("run.md").contains("\nsearch: unit test, kiểm thử\nmetadata:"));
    assert_eq!(line("again.md").matches("search:").count(), 0);
    let at = |name: &str| fs::metadata(dir.join(name)).unwrap().modified().unwrap();
    assert_eq!((at("run.md"), at("port.md")), (old, old), "what it says is as old as before");
    assert_eq!(d.hits("cong"), ["Dev server"]);
    assert_eq!(d.hits("kiem thu"), ["Run the tests"]);
    let room = d.room("shop");
    let made = &room.done[0];
    assert_eq!((made.kind, made.less, made.count), (What::Words, 0, Some(2)));
    assert_eq!((made.notes.len(), made.added.len(), room.changes.len()), (2, 2, 0));
    assert_eq!((room.words.notes, room.fresh), (0, 3), "words are no news for a comparison");

    // Taken back, every file is as before, and nobody is asked again.
    d.undo(&done).unwrap();
    assert_eq!(d.files(), before);
    assert_eq!((at("run.md"), at("port.md")), (old, old));
    assert!(d.hits("cong").is_empty());
    let room = d.room("shop");
    assert_eq!((room.words.notes, room.changes.len(), room.done.len()), (0, 0, 0));
    assert!(d.wordless(json!({})).is_empty());
}
#[test]
fn a_change_leaves_out_what_it_no_longer_fits() {
    let (mut d, dir) = shop("named-left");
    let all: Given = &[("run", "one"), ("again", "two"), ("port", "three")];
    assert_eq!(d.give(all).1, 1);
    let c = d.waits().unwrap();
    assert_eq!(c.notes.len(), 3);

    // The user does not want any for these. A slip can be undone.
    d.look();
    d.index.leave("shop", &c.id, false).unwrap();
    assert!(d.waits().is_none());
    d.index.leave("shop", &c.id, true).unwrap();
    assert_eq!(d.waits().unwrap().notes.len(), 3);

    // One has changed since, and somebody has given another one words of their own.
    let text = d.get(dir.join("again.md"));
    d.put(dir.join("again.md"), &text.replace("Run `pnpm test`", "Always run `pnpm test`"));
    let text = d.get(dir.join("port.md"));
    d.put(dir.join("port.md"), &text.replace("metadata:", "search: mine\nmetadata:"));
    assert_eq!(titles(&d.waits().unwrap()), [("Run the tests", "one")]);
    // Nobody was asked about the new text yet. What comes of it is in the same change.
    let again = d.wordless(json!({ "words": true }));
    assert_eq!(again.iter().map(|n| &n["id"]).collect::<Vec<_>>(), ["again.md"]);
    assert_eq!(d.worded(again, &[("again", "four")]).1, 1);
    let c = d.waits().unwrap();
    assert_eq!(titles(&c), [("Always test", "four"), ("Run the tests", "one")]);
    d.make("shop", &c);
    assert_eq!(d.get(dir.join("port.md")).matches("search: mine\n").count(), 1);

    // Those that it is still about go, and then the change is gone, too.
    let (mut d, dir) = shop("named-gone");
    d.give(&[("run", "one")]);
    let c = d.waits().unwrap();
    fs::remove_file(dir.join("run.md")).unwrap();
    assert!(d.waits().is_none());
    d.look();
    assert_eq!(d.index.apply("shop", &c.id, false, None).unwrap_err(), "changed");
}
#[test]
fn words_and_a_merge_do_not_disturb_each_other() {
    let given: Given = &[("run", "one"), ("again", "two"), ("port", "three")];
    let merge = || json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]);
    let first = |d: &mut Desk| d.room("shop").changes.remove(0);
    let (mut d, dir) = shop("named-merge");
    d.find("shop", merge());
    d.give(given);
    let kinds = d.kinds("shop");
    assert_eq!(kinds, [What::Merge, What::Words], "what is wrong comes first");
    // The merge first. It repairs a link in the third one, and all words that wait still fit.
    let both = [("Run the tests", "one"), ("Dev server", "three")];
    let three = [("Run the tests", "one"), ("Always test", "two"), ("Dev server", "three")];
    assert_eq!(titles(&d.waits().unwrap()), three);
    let merged = first(&mut d);
    let merged = d.make("shop", &merged);
    assert_eq!(titles(&d.waits().unwrap()), both);
    assert_eq!(d.room("shop").words.notes, 0, "nobody has to be asked again");
    d.undo(&merged).unwrap();
    assert_eq!(titles(&d.waits().unwrap()), three, "it is back, and its words are still there");
    assert_eq!(d.room("shop").words.notes, 0);
    let c = d.waits().unwrap();
    d.make("shop", &c);
    assert!(d.get(dir.join("run.md")).contains("\nsearch: one\n"));

    // The words first: the one that stays gets those of both.
    let (mut d, dir) = shop("named-first");
    let before = d.files();
    d.find("shop", merge());
    d.give(given);
    let c = d.waits().unwrap();
    let words = d.make("shop", &c);
    let merged = first(&mut d);
    let merged = d.make("shop", &merged);
    assert!(d.get(dir.join("run.md")).contains("\nsearch: one, two\n"));
    // The older one can be taken back first. What has other words by now keeps them.
    d.undo(&words).unwrap();
    assert!(d.get(dir.join("run.md")).contains("\nsearch: one, two\n"));
    assert!(!d.get(dir.join("port.md")).contains("search:"));
    d.undo(&merged).unwrap();
    let left: Vec<_> = d.files().into_iter().map(|(path, _)| path).collect();
    assert_eq!(left, before.iter().map(|(path, _)| path.clone()).collect::<Vec<_>>());
}
#[test]
fn an_older_version_comes_back_with_the_words_that_came_later() {
    let (mut d, dir) = shop("named-older");
    let card = d.cards("shop").into_iter().find(|c| c.title == "Dev server").unwrap();
    let old = d.get(dir.join("port.md"));
    let edit = Save {
        id: Some(card.id),
        title: Some("Dev server".into()),
        kind: Kind::Reference,
        ..new("shop", "The dev server is on port 5180.", &[Client::Claude])
    };
    let edited = d.save(edit).unwrap();
    d.give(&[("port", "localhost")]);
    let c = d.waits().unwrap();
    let words = d.make("shop", &c);
    d.restore(&edited).unwrap();
    let text = d.get(dir.join("port.md"));
    assert_eq!(text, old.replace("metadata:", "search: localhost\nmetadata:"));
    d.undo(&words).unwrap();
    assert_eq!(d.get(dir.join("port.md")), old);
}
#[test]
fn it_gives_words_by_itself_where_that_is_on() {
    let (mut d, dir) = shop("named-auto");
    d.rest();
    assert!(d.due().ask.is_empty(), "nothing is on");
    d.auto(json!({ "on": true, "language": "Tiếng Việt" }));
    let due = d.due();
    assert_eq!((due.ask.len(), due.ask[0].notes.len(), due.ask[0].wordless.len()), (1, 3, 3));
    assert!(d.due().ask.is_empty(), "once a day");
    let notes = d.wordless(json!({ "words": true }));
    let (make, found) = d.worded(notes, &[("run", "one"), ("again", "two")]);
    assert_eq!((make.len(), found), (1, 0), "nothing to decide");
    // A window that ends before it is made leaves it to the next one. Words come before a merge.
    d.find("shop", json!([change("merge", &["run.md", "again.md"], RUN, json!({}))]));
    let due = d.due().make;
    assert_eq!(due.len(), 2);
    assert_eq!(due[0].1, make[0]);
    for (place, id) in due {
        d.look();
        let done = d.index.apply(&place, &id, true, None);
        d.done(done).unwrap();
    }
    assert!(d.get(dir.join("run.md")).contains("\nsearch: one, two\n"));
    let done = d.room("shop").done;
    assert_eq!((done.len(), done[1].count, done[1].auto), (2, Some(2), true));

    // A single new note has nothing that it could be compared with, but a search has to find it.
    let mut d = Desk::new("named-alone");
    let path = d.notes("shop").join("run.md");
    d.put(&path, &note("run", "feedback", RUN));
    d.rest();
    d.auto(json!({ "on": true }));
    let room = d.room("shop");
    assert_eq!((room.notes, room.words.notes, &*room.clients), (0, 1, &[Client::Claude][..]));
    let ask = d.due().ask;
    assert_eq!((ask.len(), ask[0].notes.len(), ask[0].wordless.len()), (1, 0, 1));
}
#[test]
fn nobody_is_asked_about_what_has_no_place_for_words() {
    let (mut d, dir) = shop("named-none");
    d.put(dir.join("run.md"), "Run the tests. This one has no head.");
    let text = d.get(dir.join("port.md"));
    d.put(dir.join("port.md"), &text.replace("metadata:", "search: mine\nmetadata:"));
    // A rule that the user has written, and one of an agent in the team.
    d.put("claude/rules/own.md", "---\nname: own\n---\n\nA rule of the user.");
    d.put("kept/projects/shop/members/ada/a.md", &note("a", "feedback", "Only for Ada."));
    let all = d.wordless(json!({ "words": true }));
    assert_eq!(all.iter().map(|n| &n["id"]).collect::<Vec<_>>(), ["again.md"]);
    assert!(d.wordless(json!({ "missed": true })).is_empty());
    let look = d.ask(json!({ "op": "look", "place": "shop", "words": true })).unwrap();
    assert_eq!(look[0]["notes"], json!([]), "nothing is compared");
}
