//! The questions and the answers, with made-up notes.
use super::*;
use serde_json::json;

fn note(id: &str, at: &str, head: [&str; 3], text: &str) -> Asked {
    let [title, line, about] = head.map(|t| (!t.is_empty()).then(|| t.to_owned()));
    Asked {
        id: format!("{id}.md"),
        card: id.into(),
        seen: id.into(),
        title: title.clone().unwrap_or_else(|| id.to_owned()),
        head: Head { title, line, about },
        text: text.into(),
        at: at.into(),
        new: false,
    }
}
fn port() -> Asked {
    let text = "The dev server runs on http://localhost:5173.\n\nStart it with `pnpm dev`.";
    let head = ["Dev server", "port 5173", "Where the dev server is"];
    note("dev-port", "2026-07-01T09:00:00Z", head, text)
}
fn moved() -> Asked {
    let text = "Since December the design tool uses port 5173. The dev server moved to port 4000.";
    note("design-tool", "2026-12-02T10:31:07Z", ["Design tool", "takes 5173", ""], text)
}
fn tests() -> Asked {
    let text = "Run `pnpm test` before you say that a change is done.\n\n**Why:** on 2026-09-02 a red build went out.";
    note("tests", "2026-10-01T09:00:00Z", ["Run the tests", "", ""], text)
}
fn again() -> Asked {
    let text = "**Run `pnpm test`** before you say a change is done";
    note("tests-again", "2026-11-20T09:00:00Z", ["Always test", "", ""], text)
}
fn video() -> Asked {
    note("video", "2026-10-01T09:00:00Z", ["Videos", "", ""], "Videos are at most 90 seconds long.")
}
fn with(mut note: Asked, text: &str) -> Asked {
    note.text = text.into();
    note
}
fn new(mut note: Asked) -> Asked {
    note.new = true;
    note
}

/// The dev server has another port now. `more` replaces parts of it.
fn to_4000(more: Value) -> Value {
    let mut out = json!({
        "type": "update", "targets": ["dev-port.md"], "confidence": 0.9,
        "edits": [
            { "find": "Title: Dev server\nIn the list: port 5173", "put": "Title: Dev server\nIn the list: port 4000" },
            { "find": "The dev server runs on http://localhost:5173.", "put": "The dev server runs on http://localhost:4000." },
        ],
        "evidence": [{ "entry": "[design-tool]", "quote": "The dev server moved to **port 4000**." }],
        "summary": "The dev server is on port 4000 now", "reason": "The design tool took port 5173",
    });
    out.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    out
}
fn same(more: Value) -> Value {
    let mut out = json!({
        "type": "merge", "targets": ["tests.md", "tests-again.md"], "edits": null, "confidence": "0.95",
        "summary": "Both say to run the tests", "reason": "Nothing is only in the second one",
    });
    out.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
    out
}
fn all(changes: Vec<Value>) -> String {
    json!({ "changes": changes }).to_string()
}
fn fine() -> String {
    all(vec![json!({ "change": 1, "lost": [], "unproven": [] })])
}

/// In place of an answer: there is none, and nobody asks again.
const NONE: &str = "-";
struct Out {
    looked: Vec<String>,
    missed: Vec<String>,
    proposals: Vec<Proposal>,
    prompts: Vec<String>,
}
/// Asks until there is nothing left to ask. The answers are given in their order.
fn ask(notes: &[Asked], near: bool, answers: &[String]) -> Out {
    let (mut given, mut skipped) = (HashMap::new(), HashSet::new());
    let (mut prompts, mut left) = (vec![], answers.iter());
    loop {
        let said = Said { language: "Tiếng Việt\n{x}", answers: &given, skipped: &skipped };
        match next(notes, near, &said) {
            Step::Ask { requests, more } => {
                assert!(more + requests.len() > 0 && prompts.len() < 9);
                for r in requests {
                    prompts.push(r.prompt);
                    match left.next().expect("one more answer") {
                        answer if answer == NONE => _ = skipped.insert(r.id),
                        answer => _ = given.insert(r.id, answer.clone()),
                    }
                }
            }
            Step::Done(Found { looked, missed, proposals }) => {
                assert_eq!(left.len(), 0, "every answer was needed");
                return Out { looked, missed, proposals, prompts };
            }
        }
    }
}
/// The only change that comes of it.
fn one(notes: &[Asked], answers: &[String]) -> (Proposal, Vec<String>) {
    let mut out = ask(notes, false, answers);
    assert_eq!(out.proposals.len(), 1);
    (out.proposals.remove(0), out.prompts)
}
fn texts(facts: &[Fact]) -> Vec<(&str, &str)> {
    facts.iter().map(|f| (&*f.part, &*f.text)).collect()
}

#[test]
fn a_repeated_note_goes_without_a_second_question() {
    let out = ask(&[tests(), again(), video()], false, &[all(vec![same(json!({}))])]);
    assert_eq!((out.prompts.len(), out.proposals.len()), (1, 1));
    let p = &out.proposals[0];
    assert_eq!(
        (p.kind, &p.notes[..], p.safe),
        (What::Merge, &["tests.md".into(), "tests-again.md".into()][..], true)
    );
    assert_eq!(p.new.as_ref().unwrap().text, tests().text, "the kept one is not touched");
    assert!(p.gone.is_empty() && p.added.is_empty());
    assert_eq!(out.looked, ["tests.md", "tests-again.md", "video.md"]);
}
#[test]
fn other_words_are_for_the_second_question() {
    let other = with(again(), "No change is done without a green `pnpm test`.");
    let (p, prompts) = one(&[tests(), other], &[all(vec![same(json!({}))]), fine()]);
    assert_eq!(texts(&p.gone), [("text", "No change is done without a green `pnpm test`.")]);
    assert_eq!((p.gone[0].note, p.checked, p.safe, prompts.len()), (Some(1), true, true, 2));
}
#[test]
fn an_outdated_sentence_is_corrected_and_checked() {
    let (p, prompts) = one(&[port(), moved(), video()], &[all(vec![to_4000(json!({}))]), fine()]);
    let now = p.new.unwrap();
    assert_eq!(now.head, Head { line: Some("port 4000".into()), ..port().head });
    assert_eq!(now.text, port().text.replace("5173", "4000"));
    assert_eq!(
        texts(&p.gone),
        [("line", "port 5173"), ("text", "The dev server runs on http://localhost:5173.")]
    );
    assert_eq!(
        p.proof,
        [("design-tool.md".into(), "The dev server moved to **port 4000**.".into())]
    );
    assert!(p.safe);
    // The second question only has what changes, and where that comes from.
    let second = &prompts[1];
    assert!(second.contains("1. port 5173 (from \"Dev server\", 2026-07-01 09:00)\n"), "{second}");
    assert!(
        second.contains("**port 4000**.\" (from \"Design tool\", 2026-12-02 10:31)\n"),
        "{second}"
    );
    assert!(!second.contains("90 seconds"));
}
#[test]
fn what_would_get_lost_needs_the_user() {
    let mut edits = to_4000(json!({}))["edits"].as_array().unwrap().clone();
    edits.push(json!({ "find": "Start it with `pnpm dev`.", "put": "" }));
    let lost = all(vec![json!({ "change": 1, "lost": [3], "unproven": [] })]);
    let gone = all(vec![to_4000(json!({ "edits": edits }))]);
    let (p, _) = one(&[port(), moved()], &[gone, lost]);
    assert_eq!(p.new.unwrap().text, "The dev server runs on http://localhost:4000.");
    assert_eq!((p.gone[2].doubt, p.checked, p.safe), (true, true, false));
    for bad in [
        NONE.to_owned(),
        all(vec![]),
        all(vec![json!({ "change": 1, "lost": [9], "unproven": [] })]),
        all(vec![json!({ "change": 2, "lost": [], "unproven": [] })]),
    ] {
        let (p, _) = one(&[port(), moved()], &[all(vec![to_4000(json!({}))]), bad.clone()]);
        assert_eq!((p.checked, p.safe), (false, false), "{bad}");
    }
}
#[test]
fn only_a_newer_note_proves_something() {
    let safe =
        |tool: Asked, more: Value| one(&[port(), tool], &[all(vec![to_4000(more)]), fine()]).0.safe;
    assert!(safe(moved(), json!({})));
    assert!(!safe(moved(), json!({ "confidence": 0.6 })));
    assert!(!safe(moved(), json!({ "confidence": null })));
    let mut older = moved();
    older.at = "2026-01-01T09:00:00Z".into();
    assert!(!safe(older, json!({})));
    for (entry, quote) in [
        ("design-tool.md", "It never said that at all."),
        ("design-tool.md", "port"),
        ("dev-port.md", "The dev server runs on http://localhost:5173."),
        ("nobody.md", "The dev server moved to port 4000."),
    ] {
        let evidence = json!({ "evidence": [{ "entry": entry, "quote": quote }] });
        assert!(!safe(moved(), evidence), "{quote}");
    }
}
#[test]
fn a_change_that_does_not_fit_is_left_out() {
    let none = |notes: &[Asked], changes: Vec<Value>| {
        let out = ask(notes, false, &[all(changes.clone())]);
        assert!(out.proposals.is_empty(), "{changes:?}");
        assert_eq!(out.looked.len(), 2);
    };
    for edits in [
        json!([{ "find": "It is not in there.", "put": "x" }]),
        json!([{ "find": "server", "put": "x" }]),
        json!([{ "put": "x" }]),
        json!("x"),
        json!(null),
        json!([]),
    ] {
        none(&[port(), moved()], vec![to_4000(json!({ "edits": edits }))]);
    }
    for more in [
        json!({ "targets": ["tests.md", "other.md"] }),
        json!({ "targets": ["tests.md", "[tests.md]"] }),
        json!({ "targets": [] }),
        json!({ "type": "line" }),
        json!({ "type": 5 }),
    ] {
        none(&[tests(), again()], vec![same(more), json!(5)]);
    }
}
#[test]
fn each_note_is_in_one_change() {
    // Two sentences of the same note belong together.
    let edits = to_4000(json!({}))["edits"].as_array().unwrap().clone();
    let half = |i: usize, say: &str| to_4000(json!({ "edits": [edits[i]], "summary": say }));
    let twice = all(vec![half(0, "The list."), half(1, "The text.")]);
    let (p, _) = one(&[port(), moved()], &[twice, fine()]);
    assert_eq!((p.gone.len(), &*p.summary, p.safe), (2, "The list. The text.", true));
    // Of two that contradict each other, only the first one is made.
    let gone = to_4000(
        json!({ "type": "merge", "targets": ["design-tool.md", "dev-port.md"], "edits": [] }),
    );
    let (p, _) = one(&[port(), moved()], &[all(vec![to_4000(json!({})), gone]), fine()]);
    assert_eq!(p.kind, What::Update);
}
#[test]
fn a_contradiction_without_an_answer_only_shows_both() {
    let head = ["", "", ""];
    let a = note("a", "2026-10-01T09:00:00Z", head, "Commits to main are allowed for small fixes.");
    let b = note("b", "2026-10-01T09:00:00Z", head, "Commits to main are never allowed.");
    let both = |kind: &str, edits: Value| {
        let quote = |n: &Asked| json!({ "entry": n.id, "quote": n.text });
        json!({ "type": kind, "targets": ["a.md", "b.md"], "edits": edits, "confidence": 1,
            "evidence": [quote(&a), quote(&b)] })
    };
    let notes =
        [with(note("a", &a.at, head, ""), &a.text), with(note("b", &b.at, head, ""), &b.text)];
    let (p, prompts) = one(&notes, &[all(vec![both("conflict", json!([]))])]);
    assert_eq!((p.kind, p.new.is_none(), p.safe), (What::Conflict, true, false));
    assert_eq!((p.proof.len(), prompts.len()), (2, 1));
    let edits =
        json!([{ "find": a.text, "put": "Commits to main are not allowed for small fixes." }]);
    let (p, _) = one(&notes, &[all(vec![both("update", edits)]), fine()]);
    assert_eq!((p.kind, p.notes.len()), (What::Update, 2));
    assert_eq!(p.gone.len(), 2, "the word not makes a sentence another one");
}
#[test]
fn an_answer_can_have_something_around_it() {
    let notes = [tests(), again()];
    let own = all(vec![same(json!({}))]);
    for answer in [
        format!("Here it is {{as asked}}:\n```json\n{own}\n```\nAnything else?"),
        own.replace("]}", "],\n}"),
    ] {
        assert!(one(&notes, &[answer]).0.safe);
    }
    for bad in ["I would rather not.", "", "{\"changes\": 5}", &own[..own.len() / 2]] {
        let (p, prompts) = one(&notes, &[bad.into(), own.clone()]);
        assert!(p.safe && prompts[0] == prompts[1], "the same is asked again: {bad}");
    }
}
#[test]
fn without_any_answer_nobody_has_looked_at_them() {
    // This one cannot be shown to anybody, which is known without a question.
    let odd = with(video(), "An old [SECRET 1] in the text");
    let out = ask(&[tests(), odd, again()], false, &[NONE.into()]);
    assert_eq!(out.missed, ["tests.md", "tests-again.md"]);
    assert!(out.looked.is_empty() && out.proposals.is_empty());
}
#[test]
fn a_change_that_nobody_has_checked_is_for_the_user() {
    let notes = [port(), moved(), video()];
    let out = ask(&notes, false, &[all(vec![to_4000(json!({}))]), "no idea".into(), NONE.into()]);
    assert_eq!((out.prompts.len(), out.prompts[1] == out.prompts[2]), (3, true));
    let p = &out.proposals[0];
    assert_eq!((p.checked, p.safe, p.gone.len()), (false, false, 2));
    // Those that it is about have to be looked at again, and no others.
    assert_eq!(out.missed, ["dev-port.md", "design-tool.md"]);
    assert_eq!(out.looked, ["video.md"]);
}
#[test]
fn nothing_to_compare_is_no_question() {
    for notes in [vec![], vec![port()]] {
        let out = ask(&notes, false, &[]);
        assert_eq!((out.looked.len(), out.prompts.len()), (notes.len(), 0));
    }
}
#[test]
fn the_question_has_the_language_and_what_is_new() {
    let out = ask(&[port(), new(moved()), video()], true, &[all(vec![])]);
    let prompt = &out.prompts[0];
    for part in [
        "one short and simple sentence each, in Tiếng Việtx, for",
        "since the last time: design-tool.md. Start",
        "\n[dev-port.md] Title: Dev server\n    In the list: port 5173\n    About: Where the dev server is\n    \n    The dev server runs on http://localhost:5173.\n",
        "\n    (written: 2026-12-02 10:31)\n",
    ] {
        assert!(prompt.contains(part), "{part}\n\n{prompt}");
    }
    assert!(!prompt.contains("These are not all notes"));
    assert_eq!(out.looked.len(), 3, "a small store is always read as a whole");
}
#[test]
fn a_large_store_only_sends_what_is_close_to_something_new() {
    let text = |i| {
        format!("Topic{i} uses colour{i} and size{i}. ") + &format!("Detail{i} text. ").repeat(30)
    };
    let head = ["", "", ""];
    let mut notes: Vec<_> = (0..120).map(|i| note(&format!("n{i}"), "", head, &text(i))).collect();
    notes.push(new(note("fresh", "", head, "Topic7 uses colour7 no more, see [[n55]].")));
    let out = ask(&notes, true, &[all(vec![])]);
    assert!(out.prompts[0].contains("[n7.md]") && out.prompts[0].contains("[n55.md]"));
    assert!(out.looked.len() <= 12, "{:?}", out.looked);
    assert_eq!(ask(&notes, false, &[all(vec![])]).looked.len(), 121);
}
#[test]
fn a_store_that_is_too_large_is_asked_about_in_parts() {
    let long =
        |i| format!("Rule {i} about thing{i} and place{i}. ") + &format!("word{i} ").repeat(1200);
    let head = ["", "", ""];
    let mut notes: Vec<_> = (0..80).map(|i| note(&format!("n{i}"), "", head, &long(i))).collect();
    // The last one says the same as the first, and only these are new.
    notes[79] = new(with(note("n79", "", head, ""), &long(0)));
    let letters: usize = notes.iter().map(|n| n.text.len()).sum();
    let parts = letters.div_ceil(QUESTION);
    assert!(parts > 2 && parts < QUESTIONS, "{parts}");
    let empty = vec![all(vec![]); parts];
    let out = ask(&notes, false, &empty);
    assert_eq!((out.prompts.len(), out.looked.len()), (parts, 80));
    assert!(out.prompts.iter().all(|p| p.len() < QUESTION + FIND.len() + 500));
    assert!(out.prompts.iter().all(|p| p.contains("These are not all notes")));
    let first = &out.prompts[0];
    assert!(first.contains("\n[n0.md]") && first.contains("\n[n79.md]"), "they belong together");

    // What does not fit into the last question is looked at the next time.
    let many: Vec<_> = (0..200).map(|i| new(note(&format!("n{i}"), "", head, &long(i)))).collect();
    let out = ask(&many, false, &vec![all(vec![]); QUESTIONS]);
    assert!(out.looked.len() > 100 && out.looked.len() < 200, "{}", out.looked.len());
}
#[test]
fn a_part_without_an_answer_does_not_cost_the_others() {
    let head = ["", "", ""];
    let long = |i: usize, own: &str| own.to_owned() + &format!(" word{i}").repeat(9000);
    let mut notes: Vec<_> =
        (0..3).map(|i| note(&format!("n{i}"), "", head, &long(i, &format!("Own {i}.")))).collect();
    notes.extend([tests(), again()]);
    let names = |all: &[&Vec<String>]| {
        let mut all: Vec<String> = all.iter().copied().flatten().cloned().collect();
        all.sort();
        all
    };
    let all_of_them = names(&[&notes.iter().map(|n| n.id.clone()).collect()]);
    // Which part has the two that are the same is not known before, so both orders are tried.
    let merge = all(vec![same(json!({}))]);
    let found = [[NONE, &*merge], [&*merge, NONE]].map(|answers| {
        let out = ask(&notes, false, &answers.map(str::to_owned));
        assert!(!out.looked.is_empty() && !out.missed.is_empty());
        assert_eq!(names(&[&out.looked, &out.missed]), all_of_them, "each one is counted once");
        let own = out.looked.contains(&"tests.md".to_owned());
        assert_eq!(out.proposals.len(), usize::from(own));
        own
    });
    assert_eq!(found.iter().filter(|own| **own).count(), 1);
}
#[test]
fn passwords_stay_here_and_come_back() {
    let shop =
        "The test account is demo@example.com with the password `Sommer2026!`. Reset at 02:00.";
    let more = "Test account: demo@example.com, mật khẩu là Sommer2026!, PIN 4711.\nAPI_KEY=abc123def456ghi";
    let head = ["Shop", "", ""];
    let notes = [note("shop", "", head, shop), note("shop-2", "", ["", "", ""], more)];
    let put = "Reset at 02:00. PIN [SECRET 2]. API_KEY=[SECRET 3]";
    let merge = json!({ "type": "merge", "targets": ["shop.md", "shop-2.md"], "confidence": 1,
        "edits": [{ "find": "Reset at 02:00.", "put": put }], "summary": "One account", "reason": "Same" });
    let (p, prompts) = one(&notes, &[all(vec![merge]), fine()]);
    for prompt in &prompts {
        for secret in ["Sommer2026", "4711", "abc123def456ghi"] {
            assert!(!prompt.contains(secret), "{secret}");
        }
    }
    assert_eq!(
        prompts[0].matches("[SECRET 1]").count(),
        3,
        "two in the notes, and one in the rules"
    );
    let text = p.new.unwrap().text;
    assert!(
        text.ends_with("`Sommer2026!`. Reset at 02:00. PIN 4711. API_KEY=abc123def456ghi"),
        "{text}"
    );
    assert!(p.gone.iter().any(|f| f.text.contains("Sommer2026!")));
}
#[test]
fn a_note_that_cannot_be_shown_is_left_out() {
    let odd = with(video(), "An old [SECRET 1] in the text");
    let long = with(note("long", "", ["", "", ""], ""), &"word ".repeat(QUESTION / 8));
    let out = ask(&[tests(), odd, again(), long], false, &[all(vec![])]);
    assert!(!out.prompts[0].contains("[video.md]") && !out.prompts[0].contains("[long.md]"));
    assert_eq!(out.looked.len(), 4, "and it is not tried again before it changes");
}
