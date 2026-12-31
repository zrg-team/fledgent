use super::*;
use crate::model::Head;
use std::collections::{HashMap, HashSet};

fn asked(id: &str, title: &str, text: &str) -> Asked {
    let head = Head { title: Some(title.into()), ..Head::default() };
    Asked {
        id: id.into(),
        card: id.into(),
        seen: "1".into(),
        title: title.into(),
        head,
        text: text.into(),
        at: String::new(),
        new: false,
    }
}
/// Asks until there is nothing left to ask. `None` is a question that never gets an answer.
fn run(
    notes: &[Asked],
    language: &str,
    mut answer: impl FnMut(&str) -> Option<String>,
) -> (Vec<String>, Named) {
    let (mut answers, mut skipped, mut sent) = (HashMap::new(), HashSet::new(), vec![]);
    loop {
        match next(notes, &Said { language, answers: &answers, skipped: &skipped }) {
            Step::Done(named) => return (sent, named),
            Step::Ask { requests, more } => {
                assert_eq!(more, 0, "nobody has to check them");
                for q in requests {
                    match answer(&q.prompt) {
                        Some(text) => _ = answers.insert(q.id, text),
                        None => _ = skipped.insert(q.id),
                    }
                    sent.push(q.prompt);
                }
            }
        }
    }
}
fn said(rows: &[(&str, &[&str])]) -> String {
    let rows = rows.iter().map(|(id, words)| serde_json::json!({ "id": id, "words": words }));
    serde_json::json!({ "notes": rows.collect::<Vec<_>>() }).to_string()
}

#[test]
fn each_note_gets_words_that_it_does_not_have() {
    let notes = [
        asked("beep.md", "The beep at the end", "Start the player with a pause, or it is cut."),
        asked("port.md", "Dev server", "Port 5173. The password is Sommer-2026!."),
        asked("other.md", "Other", "Something else."),
    ];
    let words: [(&str, &[&str]); 4] = [
        // The beep and the pause are there already, but "art" is only a part of "start".
        ("[beep.md]", &["sound", "Beep", "a pause", "art", "sound", "âm thanh, tắt tiếng"]),
        // One that looks like a password, and one that is in the note but not in the question.
        (
            "port",
            &[
                "localhost",
                "[SECRET 1]",
                "token=ghp_0123456789abcdefghijABCDEFGHIJ012345",
                "Sommer-2026!",
            ],
        ),
        ("nobody.md", &["x"]),
        ("other.md", &[]),
    ];
    let answer = "Here it is:\n```json\n".to_owned() + &said(&words) + "\n```";
    let (sent, named) = run(&notes, "Tiếng Việt\n{x}", |_| Some(answer.clone()));
    assert_eq!(sent.len(), 1);
    assert!(sent[0].contains("4 to 8 words in Tiếng Việtx for each note"), "{}", sent[0]);
    assert!(sent[0].contains("[port.md] Title: Dev server\n"), "{}", sent[0]);
    assert!(!sent[0].contains("Sommer-2026") && sent[0].contains("[SECRET 1]"), "{}", sent[0]);
    let got: Vec<_> = named.words.iter().map(|(id, words)| (&**id, &**words)).collect();
    assert_eq!(got, [("beep.md", "sound, art, âm thanh, tắt tiếng"), ("port.md", "localhost")]);
    assert_eq!((named.asked.len(), named.missed), (3, 0), "one without words was asked, too");

    let (sent, _) = run(&notes, "English", |_| Some(answer.clone()));
    assert!(sent[0].contains("8 to 14 words in English for each note"), "{}", sent[0]);
}
#[test]
fn many_notes_are_several_questions_and_a_missing_answer_costs_only_its_own() {
    let long = "word ".repeat(2_000);
    let notes: Vec<_> =
        (0..NOTES * 2 + 5).map(|i| asked(&format!("n{i}.md"), "T", &long)).collect();
    let (mut sent, named) = run(&notes, "", |q| {
        let first = q.contains("\n[n0.md] ");
        (!first).then(|| said(&[("n100.md", &["once"]), ("n0.md", &["never"])]))
    });
    assert_eq!((sent.len(), named.asked.len(), named.missed), (3, NOTES + 5, NOTES));
    assert_eq!(named.words, [("n100.md".to_owned(), "once".to_owned())]);
    let text = sent.remove(0);
    assert!(text.len() < NOTES * (LETTERS + 40) + ASK.len() * 2, "a long text is cut");
    assert_eq!(text.matches(" …\n").count(), NOTES);

    let all = effort(notes.iter().map(|n| n.text.len()));
    assert_eq!((all.notes, all.questions), (NOTES * 2 + 5, 3));
    assert!(all.tokens > 60_000 && all.tokens < 75_000, "{}", all.tokens);
    assert_eq!(effort([].into_iter()), Effort::default(), "nothing to ask about");
    // What does not fit into one look comes the next time.
    let more = effort(std::iter::repeat_n(100, NOTES * QUESTIONS * 2));
    assert_eq!((more.notes, more.questions), (NOTES * QUESTIONS * 2, QUESTIONS));
}
#[test]
fn an_answer_that_nobody_can_read_is_none() {
    let notes = [asked("a.md", "A", "One.")];
    let mut tries = 0;
    let (sent, named) = run(&notes, "", |_| {
        tries += 1;
        Some(if tries < 3 { "I would rather not.".into() } else { said(&[("a.md", &["b"])]) })
    });
    assert_eq!((sent.len(), named.words.len()), (3, 1));
    // One that has such a number already could not be told apart from a password.
    let hidden = asked("a.md", "A", "[SECRET 1]");
    let (sent, named) = run(std::slice::from_ref(&hidden), "", |_| None);
    assert_eq!((sent.len(), named.asked, named.missed), (0, vec!["a.md".to_owned()], 0));
    // Nobody can know words for a note that was not in the question.
    let answer = said(&[("a.md", &["guess"]), ("b.md", &["two words"])]);
    let (_, named) = run(&[hidden, asked("b.md", "B", "Two.")], "", |_| Some(answer.clone()));
    assert_eq!(named.words, [("b.md".to_owned(), "two words".to_owned())]);
    assert_eq!(named.asked.len(), 2);
}
