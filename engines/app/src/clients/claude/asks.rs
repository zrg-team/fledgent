//! How Claude Code asks: a list with numbers below a line, and the keys it knows at the bottom.
//! Checked with version 2.1.358. It also has a few dialogs without numbers, with a mark that moves.
use super::super::dialog::{
    block, decide, enter, fill, known, must, parts, point, Answer, Asks, Dialog, Kind, Line, List, Screen, Way, FRAME, UP_DOWN,
};
use crate::{clients::dialog::Desk, fault, fault::Res};
use fledgent_js as js;

/// The line in which the agent is told what to change about its plan.
const CHANGE: &str = "Tell Claude what to change";

fn is_rule(row: &str, sign: &[char]) -> bool {
    let row = row.trim();
    row.chars().count() >= 20 && row.chars().all(|c| sign.contains(&c))
}
/// A list without numbers. All of its entries begin at the same place as the marked one.
fn pointed(s: &Screen) -> Option<List> {
    let mark = js::pattern!(r"^(\s*)❯ (\S.*)$");
    let at = s.rows.iter().rposition(|row| mark.is_match(row))?;
    let place = |row: &str| row.chars().take_while(|c| matches!(c, ' ' | '❯')).count();
    let (own, full) = (place(&s.rows[at]), |row: &&String| !row.trim().is_empty());
    let from = at - s.rows[..at].iter().rev().take_while(|row| full(row) && place(row) == own).count();
    let mut list = List { from, to: from, lines: vec![], at: None };
    for (i, row) in s.rows.iter().enumerate().skip(from).take_while(|(_, row)| full(row)) {
        if place(row) > own {
            list.add(row, s.is_full(&s.rows[i - 1], Some(row)));
        } else if place(row) == own {
            if i == at {
                list.at = Some(list.lines.len());
            }
            let label = row.trim_start_matches([' ', '❯']).to_owned();
            list.lines.push(Line { number: None, label, about: None, ticked: None });
        } else {
            break;
        }
        list.to = i + 1;
    }
    (list.lines.len() > 1).then_some(list)
}
pub fn dialog(s: &Screen) -> Option<Dialog> {
    if !s.end(3).contains("esc to ") {
        return None;
    }
    let list = s.numbered().filter(|list| list.at.is_some()).or_else(|| pointed(s))?;
    let above = &s.rows[..list.from];
    let top = above.iter().rposition(|row| is_rule(row, &['─', '▔'])).map_or(0, |at| at + 1);
    let above = &above[top..];
    // The command or the change is between two dotted lines.
    let dots: Vec<_> = (0..above.len()).filter(|i| is_rule(&above[*i], &['╌'])).collect();
    let (mut heads, text, mut rest) = match dots[..] {
        [from, .., to] => {
            let heads = above[..from].iter().map(|row| row.trim_matches(FRAME).to_owned());
            let heads: Vec<_> = heads.filter(|row| !row.is_empty()).collect();
            (heads, block(&above[from + 1..to]), parts(&above[to + 1..]))
        }
        _ => (vec![], None, parts(above)),
    };
    // Without such lines, the question can also be at the top, with its reasons below it.
    let last = rest.last().is_some_and(|part| part.ends_with('?'));
    let question = if last || rest.len() < 2 { rest.pop() } else { Some(rest.remove(0)) };
    let title = (!heads.is_empty()).then(|| heads.remove(0));
    let about = Some([heads, rest].concat().join("\n")).filter(|about| !about.is_empty());
    let mut lines = list.lines;
    let writes = lines.last().is_some_and(|line| line.label == CHANGE);
    // It tells another way to send the text, which does not work from here.
    if let Some(last) = lines.last_mut().filter(|_| writes) {
        last.about = None;
    }
    // The dialogs about its settings have a longer "No", and no field for it.
    let is_no = |x: &Line| x.label == "No" || (x.number.is_some() && x.label.starts_with("No,"));
    let refuses = lines.iter().position(is_no).filter(|_| !writes);
    let (question, at) = (question.unwrap_or_default(), list.at);
    Some(Dialog { title, about, text, question, lines, at, writes, refuses })
}
fn send(s: &Screen) -> Option<&'static str> {
    let list = s.numbered()?;
    (list.at.is_some() && list.lines[0].label == "Submit answers").then_some("1")
}
pub fn answer(desk: &dyn Desk, asks: &Asks, answers: &[Answer]) -> Res<()> {
    match (asks.kind, &answers[0].text) {
        (Kind::Question, _) => fill(desk, asks, answers, &Way { next: &["\t", "\r"], send }),
        (Kind::Approval, Some(text)) => refuse(desk, asks, text),
        _ => decide(desk, asks, dialog, UP_DOWN, &answers[0]),
    }
}
/// Says no and what to do instead. Its "No" can become a field for that. A message after a plain
/// "No" would come too late, and a dialog of its own could take its place.
fn refuse(desk: &dyn Desk, asks: &Asks, text: &str) -> Res<()> {
    let open = known(desk, asks, dialog)?;
    let no = open.refuses.ok_or_else(|| fault!("askUnread"))?;
    point(desk, dialog, no, UP_DOWN)?;
    must(desk, |s| s.end(3).contains("tab to amend").then_some(()))?;
    desk.press("\t")?;
    let changed = |d: &Dialog| d.at == Some(no) && d.lines[no].label != open.lines[no].label;
    must(desk, |s| dialog(s).filter(changed))?;
    enter(desk, dialog, &open, text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clients::dialog::testing::*;
    const RUN: &str = include_str!("screens/run.txt");
    const REST: &str = include_str!("screens/questions-6.txt");
    fn labels(d: &Dialog) -> Vec<&str> {
        d.lines.iter().map(|x| &*x.label).collect()
    }
    #[test]
    fn reads_what_it_wants_to_do() {
        let run = dialog(&screen(RUN, 100)).unwrap();
        assert_eq!(run.title.as_deref(), Some("Bash command"));
        assert_eq!(run.about.as_deref(), Some("Make a folder"));
        assert_eq!(run.text.as_deref(), Some("mkdir made && echo done > made/a.txt"));
        assert_eq!(run.question, "Do you want to proceed?");
        let [yes, always, auto, no] = labels(&run)[..] else { panic!("{run:?}") };
        assert_eq!((yes, no), ("Yes", "No"));
        assert!(always.starts_with("Yes, and don't ask again for mkdir made * and echo done *"));
        assert!(always.contains("commands in C:\\Users\\"), "{always}");
        assert!(auto.ends_with("these prompts for you"));
        assert_eq!((run.at, run.refuses, run.writes), (Some(0), Some(3), false));
        // The same without the width, as an older program of the terminal says it.
        let old = crate::terminal::Shown { text: RUN.into(), cols: None, draft: None };
        assert_eq!(dialog(&Screen::new(&old)), Some(run));

        let write = dialog(&screen(include_str!("screens/write.txt"), 100)).unwrap();
        assert_eq!(write.about.as_deref(), Some("note.txt"));
        assert_eq!(write.text.as_deref(), Some("1 one\n2 two"));
        assert_eq!(write.question, "Do you want to create note.txt?");
        assert_eq!(labels(&write)[2], "No");
    }
    #[test]
    fn reads_a_dialog_without_numbers() {
        let text = include_str!("screens/mode.txt");
        let mode = dialog(&screen(text, 100)).unwrap();
        assert_eq!(mode.question, "Make auto mode your default permission mode?");
        assert!(mode.about.as_ref().unwrap().starts_with("Auto mode lets Claude handle"));
        let [yes, no] = labels(&mode)[..] else { panic!("{mode:?}") };
        assert_eq!((yes, no), ("Yes, set auto mode as my default permission mode", "No, keep manual mode"));
        assert_eq!((mode.at, mode.refuses), (Some(0), None));
        // The mark goes there first.
        let rows = screen(text, 100).rows.join("\n");
        let moved = rows.replace("❯ Yes", "  Yes").replace("  No, keep", "❯ No, keep");
        let moved: &str = Box::leak(moved.into());
        let stage = Stage::new(100, text, &[("\x1b[B", moved), ("\r", REST)]);
        answer(&stage, &asks(Kind::Approval, &mode), &[picks(&[1])]).unwrap();
        assert!(stage.is_over());
    }
    #[test]
    fn only_a_dialog_is_one() {
        assert_eq!(dialog(&screen(REST, 100)), None);
        assert_eq!(dialog(&screen("● 1. One\n  2. Two\n\n❯ 1. hello\n\n  ? for shortcuts", 100)), None);
    }
    #[test]
    fn answers_a_permission() {
        let seen = asks(Kind::Approval, &dialog(&screen(RUN, 100)).unwrap());
        let stage = Stage::new(100, RUN, &[("4", REST)]);
        answer(&stage, &seen, &[picks(&[3])]).unwrap();
        // Another one has taken its place.
        let stage = Stage::new(100, include_str!("screens/write.txt"), &[]);
        assert!(answer(&stage, &seen, &[picks(&[0])]).unwrap_err().is("askGone"));
    }
    #[test]
    fn says_no_together_with_what_to_do_instead() {
        let page = [
            include_str!("screens/no-0.txt"),
            include_str!("screens/no-1.txt"),
            include_str!("screens/no-2.txt"),
            include_str!("screens/no-3.txt"),
            include_str!("screens/no-4.txt"),
            include_str!("screens/no-5.txt"),
        ];
        let seen = asks(Kind::Approval, &dialog(&screen(page[0], 100)).unwrap());
        let (down, text) = ("\x1b[B", pasted("Use tmp instead 3"));
        let steps = [(down, page[1]), (down, page[2]), (down, page[3])];
        let field = [("\t", page[4]), (&*text, page[5]), ("\r", include_str!("screens/mode.txt"))];
        let stage = Stage::new(100, page[0], &[&steps[..], &field].concat());
        answer(&stage, &seen, &[words("Use tmp\ninstead 3")]).unwrap();
        assert!(stage.is_over());
        // With auto mode, what looks risky has a list without numbers that begins with "No".
        let page = [
            include_str!("screens/first-0.txt"),
            include_str!("screens/first-3.txt"),
            include_str!("screens/first-4.txt"),
            include_str!("screens/first-1.txt"),
        ];
        let open = dialog(&screen(page[0], 100)).unwrap();
        assert_eq!((labels(&open), open.at, open.refuses), (vec!["No", "Yes"], Some(0), Some(0)));
        assert!(open.about.as_ref().unwrap().contains("so this one needs your approval"));
        let (seen, text) = (asks(Kind::Approval, &open), pasted("Use tmp instead"));
        let mode = include_str!("screens/mode.txt");
        let stage = Stage::new(100, page[0], &[("\t", page[1]), (&text, page[2]), ("\r", mode)]);
        answer(&stage, &seen, &[words("Use tmp instead")]).unwrap();
        assert!(stage.is_over());
        let stage = Stage::new(100, page[0], &[(down, page[3]), ("\r", REST)]);
        answer(&stage, &seen, &[picks(&[1])]).unwrap();
        assert!(stage.is_over());
    }
    #[test]
    fn presses_nothing_when_there_is_no_field_for_words() {
        let page = include_str!("screens/no-3.txt");
        let seen = asks(Kind::Approval, &dialog(&screen(page, 100)).unwrap());
        // Another client version could have no field there. Nothing is pressed that says yes or no.
        let text = page.replace("tab to amend", "tab to look");
        let text: &str = Box::leak(text.into());
        let stage = Stage::new(100, text, &[]);
        assert!(answer(&stage, &seen, &[words("Use tmp")]).unwrap_err().is("askUnread"));
    }
    #[test]
    fn answers_about_a_plan() {
        let text = include_str!("screens/plan.txt");
        let plan = dialog(&screen(text, 100)).unwrap();
        assert_eq!(plan.question, "Would you like to proceed?");
        assert_eq!(plan.choice().options.len(), 2);
        assert!(plan.writes && plan.choice().own);
        let seen = asks(Kind::Plan, &plan);
        let field = include_str!("screens/plan-field.txt");
        let written = include_str!("screens/plan-text.txt");
        let paste = pasted("Also do three");
        let steps = [("3", field), (&*paste, written), ("\r", REST)];
        let stage = Stage::new(100, text, &steps);
        answer(&stage, &seen, &[words("Also do\nthree")]).unwrap();
        assert!(stage.is_over());
    }
    #[test]
    fn goes_through_its_questions() {
        let page = [
            include_str!("screens/questions-0.txt"),
            include_str!("screens/questions-1.txt"),
            include_str!("screens/questions-2.txt"),
            include_str!("screens/questions-3.txt"),
            include_str!("screens/questions-4.txt"),
        ];
        let asks = questions(&[
            ("Which color?", false, &["Red", "Blue", "Green"]),
            ("Which sizes?", true, &["Small", "Medium", "Large"]),
        ]);
        let next = |keys, to: usize| (keys, page[to]);
        let steps =
            [next("2", 1), next("1", 2), next("3", 3), next("\t", 3), next("\r", 4), ("1", REST)];
        let stage = Stage::new(100, page[0], &steps);
        answer(&stage, &asks, &[picks(&[1]), picks(&[0, 2])]).unwrap();
        assert!(stage.is_over());
        // The user has ticked one there already, and it is not ticked off again.
        let steps = [next("\x1b[D", 2), next("\x1b[D", 0), next("2", 2), next("3", 3)];
        let steps = [&steps[..], &[next("\t", 3), next("\r", 4), ("1", REST)]].concat();
        let stage = Stage::new(100, page[2], &steps);
        answer(&stage, &asks, &[picks(&[1]), picks(&[0, 2])]).unwrap();
        assert!(stage.is_over());
    }
}
