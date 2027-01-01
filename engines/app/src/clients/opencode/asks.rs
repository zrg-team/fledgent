//! How OpenCode asks. Checked with version 2.6.7. Its questions are lists with numbers. The choices
//! for a permission are words in one row, and only their color tells which of them is chosen.
use super::super::dialog::{
    block, decide, fill, Answer, Asks, Dialog, Kind, Line, Screen, Way, FRAME,
};
use crate::{clients::dialog::Desk, fault::Res};
use fledgent_js as js;

const HEAD: &str = "△ Permission required";
const CHOICES: [&str; 3] = ["Allow once", "Always allow", "Reject"];
const LEFT_RIGHT: [&str; 2] = ["\x1b[D", "\x1b[C"];

/// The background that a change of the style sets, if it sets one.
fn ground(set: &str) -> Option<String> {
    let all: Vec<&str> = set.split([';', ':']).collect();
    let (mut found, mut i) = (None, 0);
    while i < all.len() {
        let long = match (all[i], all.get(i + 1)) {
            ("38" | "48", Some(&"2")) => 5,
            ("38" | "48", Some(&"5")) => 3,
            _ => 1,
        };
        let end = all.len().min(i + long);
        match all[i] {
            "" | "0" | "27" | "49" => found = Some(String::new()),
            "7" | "48" => found = Some(all[i..end].join(";")),
            n if matches!(n.parse(), Ok(40..=47 | 100..=107)) => found = Some(n.to_owned()),
            _ => {}
        }
        i = end;
    }
    found
}
/// The place of the one that has another background than the others.
fn chosen(raw: &str) -> Option<usize> {
    let style = js::pattern!(r"\x1b\[([0-9;:]*)m");
    let behind = |label: &&str| {
        let before = &raw[..raw.rfind(*label)?];
        style.captures_iter(before).filter_map(|found| ground(&found[1])).last()
    };
    let all = CHOICES.iter().map(behind).collect::<Option<Vec<_>>>()?;
    let mut alone = (0..all.len()).filter(|i| all.iter().filter(|x| **x == all[*i]).count() == 1);
    alone.next().filter(|_| alone.next().is_none())
}
pub fn dialog(s: &Screen) -> Option<Dialog> {
    let top = s.rows.iter().rposition(|row| row.trim_matches(FRAME) == HEAD)?;
    let has = |row: &String| CHOICES.iter().all(|label| row.contains(label));
    let row = top + s.rows[top..].iter().position(has)?;
    // Below it is only the edge.
    if s.rows[row + 1..].iter().any(|row| !row.trim_matches(FRAME).is_empty()) {
        return None;
    }
    // While another choice is pointed at, it tells what that one would allow.
    let text = block(&s.rows[top + 1..row]).map(|text| {
        let text = text.trim().to_owned();
        text.strip_prefix("$ ").map(str::to_owned).unwrap_or(text)
    });
    let line = |label: &&str| Line {
        number: None,
        label: (*label).to_owned(),
        about: None,
        ticked: None,
    };
    Some(Dialog {
        title: None,
        about: None,
        text,
        question: HEAD[HEAD.find('P')?..].to_owned(),
        lines: CHOICES.iter().map(line).collect(),
        at: chosen(&s.raw),
        writes: false,
        refuses: Some(2),
    })
}
fn send(s: &Screen) -> Option<&'static str> {
    let end = s.end(3);
    (end.contains("enter submit") && s.numbered().is_none()).then_some("\r")
}
pub fn answer(desk: &dyn Desk, asks: &Asks, answers: &[Answer]) -> Res<()> {
    match asks.kind {
        Kind::Question => fill(desk, asks, answers, &Way { next: &["\t"], send }),
        _ => decide(desk, asks, dialog, LEFT_RIGHT, &answers[0]),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clients::dialog::testing::*;
    const RUN: &str = include_str!("screens/run.txt");
    const REST: &str = include_str!("screens/questions-5.txt");
    const COLS: usize = 110;
    /// The same with another choice in its color.
    fn with(label: &str) -> &'static str {
        let on = "\x1b[48;2;35;52;75m";
        let off = "\x1b[48;2;32;32;32m";
        let plain = RUN.replace(&format!("{on} Allow once "), &format!("{off} Allow once "));
        Box::leak(plain.replace(label, &format!("{on}{label}{off}")).into())
    }
    #[test]
    fn reads_what_it_wants_to_do() {
        let run = dialog(&screen(RUN, COLS)).unwrap();
        assert_eq!((&*run.question, run.text.as_deref()), ("Permission required", Some("mkdir made")));
        assert_eq!((run.at, run.lines.len(), run.refuses), (Some(0), 3, Some(2)));
        assert_eq!(dialog(&screen(with("Always allow"), COLS)).unwrap().at, Some(1));
        assert_eq!(dialog(&screen(with("Reject"), COLS)).unwrap().at, Some(2));
        assert_eq!(dialog(&screen(REST, COLS)), None);
    }
    #[test]
    fn answers_a_permission() {
        let seen = asks(Kind::Approval, &dialog(&screen(RUN, COLS)).unwrap());
        let stage = Stage::new(COLS, RUN, &[("\r", REST)]);
        answer(&stage, &seen, &[picks(&[0])]).unwrap();
        let right = "\x1b[C";
        let text = pasted("Use tmp");
        let steps = [(right, with("Always allow")), (right, with("Reject")), ("\r", REST)];
        let typed: &str = Box::leak(format!("{REST}\nUse tmp").into());
        let steps = [&steps[..], &[(&*text, typed), ("\r", REST)]].concat();
        let stage = Stage::new(COLS, RUN, &steps);
        answer(&stage, &seen, &[words("Use tmp")]).unwrap();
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
            ("Which sizes?", true, &["Red", "Blue", "Green"]),
        ]);
        let steps = [("2", page[1]), ("1", page[2]), ("3", page[3]), ("\t", page[4]), ("\r", REST)];
        let stage = Stage::new(COLS, page[0], &steps);
        answer(&stage, &asks, &[picks(&[1]), picks(&[0, 2])]).unwrap();
        assert!(stage.is_over());
    }
}
