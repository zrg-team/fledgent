//! How Codex asks. Checked with version 0.180.0. It does not write down that it waits for a
//! permission, so only the screen tells. Most questions of its agents are messages, and it goes on
//! without an answer. Only one that plans together with the user waits.
use super::super::dialog::{
    decide, message, parts, point, write, Answer, Asks, Choice, Dialog, Kind, Screen, UP_DOWN,
};
use crate::{clients::dialog::Desk, fault, fault::Res};
use fledgent_js as js;
use std::time::Duration;

/// Its own last option, for which notes say what the user wants.
const OTHER: &str = "None of the above";

pub fn dialog(s: &Screen) -> Option<Dialog> {
    if !s.end(3).contains("esc to ") {
        return None;
    }
    let list = s.numbered()?;
    list.at?;
    let first = js::pattern!(
        r"^\s*(?:Would you like|Do you want|Do you trust|Allow |Approve |Enable |Field \d+\/\d+|Question \d+\/\d+)"
    );
    let above = &s.rows[..list.from];
    // What is above a bullet is the conversation.
    let said = above.iter().rposition(|row| row.trim_start().starts_with('•')).map_or(0, |at| at + 1);
    let top = said + above[said..].iter().rposition(|row| first.is_match(row))?;
    // Some count their fields in a row above the question.
    let above = &above[top..];
    let counted = above[0].trim_start().starts_with(['F', 'Q']);
    let above = &above[usize::from(counted)..];
    let empty = |row: &String| row.trim().is_empty();
    let start = above.iter().position(|row| !empty(row))?;
    let end = above[start..].iter().position(empty).map_or(above.len(), |n| start + n);
    let question = parts(&above[start..end]).join(" ");
    let (mut about, mut text) = (vec![], vec![]);
    for row in &above[end..] {
        let row = row.trim_end();
        let plain = row.trim_start();
        if let Some(why) = plain.strip_prefix("Reason: ").filter(|_| text.is_empty()) {
            about.push(why.to_owned());
        } else if text.is_empty() && (plain.is_empty() || plain == "Environment: local") {
            // A long reason goes on below it.
        } else if text.is_empty() && !about.is_empty() && !plain.starts_with("$ ") {
            about.push(plain.to_owned());
        } else {
            let row = row.strip_prefix("  ").unwrap_or(row);
            text.push(row.strip_prefix("$ ").unwrap_or(row).to_owned());
        }
    }
    let join = |list: Vec<String>, by: &str| {
        Some(list.join(by).trim().to_owned()).filter(|text| !text.is_empty())
    };
    let key = js::pattern!(r" \((?:[a-z]|esc|enter|shift\+tab)\)$");
    let mut lines = list.lines;
    for line in &mut lines {
        line.label = key.replace(&line.label, "").into_owned();
    }
    let refuses = lines.iter().position(|x| x.label.starts_with("No") || x.label == "Cancel");
    Some(Dialog {
        title: None,
        about: join(about, " "),
        text: join(text, "\n"),
        question,
        at: list.at,
        lines,
        writes: false,
        refuses,
    })
}
/// The answers as a message. With several questions each answer has to name its own.
fn said(asks: &Asks, answers: &[Answer]) -> String {
    let words = |q: &Choice, a: &Answer| {
        let picks = a.picks.iter().filter_map(|i| q.options.get(*i)).map(|o| o.label.clone());
        picks.chain(a.text.clone()).collect::<Vec<_>>().join(", ")
    };
    let all = asks.questions.iter().zip(answers).filter(|(_, a)| !a.is_empty());
    if asks.questions.len() == 1 {
        return all.map(|(q, a)| words(q, a)).collect();
    }
    all.map(|(q, a)| format!("{} {}", q.text, words(q, a))).collect::<Vec<_>>().join("\n")
}
pub fn answer(desk: &dyn Desk, asks: &Asks, answers: &[Answer]) -> Res<()> {
    if asks.message {
        return message(desk, dialog, &said(asks, answers));
    }
    if asks.kind != Kind::Question {
        return decide(desk, asks, dialog, UP_DOWN, &answers[0]);
    }
    for (q, answer) in asks.questions.iter().zip(answers) {
        let (mut list, mut looks) = (None, 0);
        while list.is_none() {
            if looks == 100 {
                return Err(fault!("askUnread"));
            }
            list = desk.screen().and_then(|s| s.page(q));
            desk.rest(Duration::from_millis(50));
            looks += 1;
        }
        let lines = list.map(|list| list.lines).unwrap_or_default();
        match (&answer.text, answer.picks.first()) {
            (Some(text), _) => {
                let other = lines.iter().position(|line| line.label == OTHER);
                let other = other.ok_or_else(|| fault!("askUnread"))?;
                point(desk, dialog, other, UP_DOWN)?;
                desk.press("\t")?;
                desk.rest(Duration::from_millis(150));
                write(desk, text)?;
                desk.press("\r")?;
            }
            (None, Some(i)) => {
                let number = lines.get(*i).and_then(|line| line.number).filter(|n| *n < 10);
                desk.press(&number.ok_or_else(|| fault!("askUnread"))?.to_string())?;
            }
            (None, None) => return Err(fault!("invalidInput")),
        }
    }
    for _ in 0..100 {
        let open = |s: Screen| asks.questions.iter().any(|q| s.page(q).is_some());
        if desk.screen().is_some_and(|s| !open(s)) {
            return Ok(());
        }
        desk.rest(Duration::from_millis(50));
    }
    Err(fault!("askStays"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clients::dialog::testing::*;
    const RUN: &str = include_str!("screens/run.txt");
    const REST: &str = include_str!("screens/rest.txt");
    #[test]
    fn reads_what_it_wants_to_do() {
        let run = dialog(&screen(RUN, 100)).unwrap();
        assert_eq!(run.question, "Would you like to run the following command?");
        assert_eq!(run.about.as_deref(), Some("It makes a folder"));
        assert_eq!(run.text.as_deref(), Some("mkdir made"));
        let labels: Vec<_> = run.lines.iter().map(|x| &*x.label).collect();
        assert_eq!((labels[0], run.refuses), ("Yes, proceed", Some(2)));
        assert_eq!(labels[2], "No, and tell Codex what to do differently");

        let tool = dialog(&screen(include_str!("screens/tool.txt"), 100)).unwrap();
        assert_eq!(tool.question, "Allow the fledgent MCP server to run tool \"bash\"?");
        assert_eq!(tool.text.as_deref(), Some("command: mkdir made && echo hello\ntimeout_s: 5"));
        assert_eq!(tool.lines[0].about.as_deref(), Some("Run the tool and continue"));
        assert_eq!((tool.lines.len(), tool.refuses), (2, Some(1)));
        assert_eq!(dialog(&screen(REST, 100)), None);

        // Its browser asks before it opens a site.
        let site = dialog(&screen(include_str!("screens/site.txt"), 120)).unwrap();
        assert_eq!(site.question, "Allow Browser use to access https://example.com?");
        assert_eq!(site.text.as_deref(), Some("origin: https://example.com"));
        let labels: Vec<_> = site.lines.iter().map(|x| &*x.label).collect();
        assert_eq!((labels, site.refuses), (vec!["Allow", "Always allow", "Cancel"], Some(2)));
    }
    #[test]
    fn answers_a_permission() {
        let seen = asks(Kind::Approval, &dialog(&screen(RUN, 100)).unwrap());
        let stage = Stage::new(100, RUN, &[("1", REST)]);
        answer(&stage, &seen, &[picks(&[0])]).unwrap();
        let text = pasted("Use tmp");
        let typed: &str = Box::leak(format!("{REST}\n› Use tmp").into());
        let stage = Stage::new(100, RUN, &[("3", REST), (&text, typed), ("\r", REST)]);
        answer(&stage, &seen, &[words("Use tmp")]).unwrap();
        assert!(stage.is_over());
        // Something else is asked in the meantime. The Enter key would allow it.
        let stage = Stage::new(100, RUN, &[("3", REST), (&text, RUN)]);
        answer(&stage, &seen, &[words("Use tmp")]).unwrap_err();
        assert!(stage.is_over());
    }
    #[test]
    fn goes_through_its_questions() {
        let asks = questions(&[
            ("Which color?", false, &["Red", "Blue", "Green"]),
            ("Which size?", false, &["Red", "Blue"]),
        ]);
        let second = include_str!("screens/questions-1.txt");
        let stage = Stage::new(100, include_str!("screens/questions-0.txt"), &[("3", second), ("1", REST)]);
        answer(&stage, &asks, &[picks(&[2]), picks(&[0])]).unwrap();
        assert!(stage.is_over());
    }
    #[test]
    fn writes_an_answer_of_its_own_into_the_notes() {
        let asks = questions(&[("Which color?", false, &["Red", "Blue", "Green"])]);
        let down = "\x1b[B";
        let text = pasted("Purple 3");
        let steps = [
            (down, include_str!("screens/notes-1.txt")),
            (down, include_str!("screens/notes-2.txt")),
            (down, include_str!("screens/notes-3.txt")),
            ("\t", include_str!("screens/notes-4.txt")),
            (&*text, include_str!("screens/notes-5.txt")),
            ("\r", include_str!("screens/notes-6.txt")),
        ];
        let stage = Stage::new(100, include_str!("screens/notes-0.txt"), &steps);
        answer(&stage, &asks, &[words("Purple 3")]).unwrap();
        assert!(stage.is_over());
    }
    #[test]
    fn a_message_says_what_it_answers() {
        let mut asks = questions(&[("Which color?", false, &["Red", "Blue"])]);
        asks.message = true;
        assert_eq!(said(&asks, &[picks(&[1])]), "Blue");
        let more = questions(&[("Which name?", false, &[]), ("Why?", false, &[])]);
        asks.questions.extend(more.questions);
        let all = [picks(&[0]), Answer::default(), words("It fits")];
        assert_eq!(said(&asks, &all), "Which color? Red\nWhy? It fits");
        let text = pasted("Which color? Red\nWhy? It fits");
        let typed: &str = Box::leak(format!("{REST}\n› Which color? Red\n  Why? It fits").into());
        let stage = Stage::new(100, REST, &[(&text, typed), ("\r", REST)]);
        answer(&stage, &asks, &all).unwrap();
        assert!(stage.is_over());
    }
}
