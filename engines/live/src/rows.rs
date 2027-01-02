//! What was said and done in a conversation, as rows. The file of each client makes them out of the
//! lines of its logs, with what is here.
use crate::{
    acts::{describe, Input},
    model::Act,
};
use fledgent_clients::message;
use fledgent_scan::{lenient::iso, text::mask};
use serde::Serialize;
use serde_json::Value;

/// Characters of one message, command or tool result.
const TEXT: usize = 20_000;
const COMMAND: usize = 3_000;
const RESULT: usize = 3_000;
/// Changed lines of a file, and characters of one of them.
pub const PATCH: usize = 200;
const LINE: usize = 400;

#[derive(Serialize, Debug, PartialEq)]
pub struct Row {
    /// A later row with the same ID takes the place of this one.
    pub id: String,
    pub at: i64,
    /// Where it is in the log, so that the part around it can be asked for.
    pub place: u64,
    #[serde(flatten)]
    pub part: Part,
}
/// A boundary is still useful when the client only supplied opaque state.
pub fn compact(value: &str) -> Part {
    let text = value.trim();
    let readable = !text.is_empty()
        && text.len() <= 80_000
        && !text.contains('\0')
        && (text.split_whitespace().nth(1).is_some()
            || text.chars().any(|c| !c.is_ascii() && c.is_alphabetic()))
        && !["context compacted", "conversation compacted"]
            .iter()
            .any(|s| text.trim_end_matches('.').eq_ignore_ascii_case(s));
    Part::Compact { summary: readable.then(|| mask(text).to_string()) }
}
impl Row {
    /// Leaves out what is too much to show.
    pub fn shorten(&mut self) {
        match &mut self.part {
            Part::Ask { text } | Part::Say { text, .. } | Part::Message { text, .. } => {
                *text = cut(text.trim(), TEXT);
            }
            Part::Result { text, .. } => {
                if let Some((i, _)) = text.char_indices().nth(RESULT) {
                    text.truncate(i);
                    text.push('…');
                }
            }
            _ => {}
        }
    }
}
#[derive(Serialize, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Part {
    /// From the user, or from the agent that started this one.
    Ask { text: String },
    /// From another session, see `fledgent_clients::message`.
    Message {
        /// Its ID. That of the row is another one.
        message: String,
        /// The session that sent it, in words.
        from: String,
        text: String,
    },
    Say {
        text: String,
        /// Some clients distinguish progress from the final assistant response.
        #[serde(skip_serializing_if = "Option::is_none")]
        complete: Option<bool>,
    },
    Step {
        act: Act,
        label: String,
        detail: Option<String>,
        /// The tool, as its client names it.
        tool: String,
        #[serde(skip_serializing_if = "Vec::is_empty")]
        patch: Vec<Line>,
    },
    /// From here on the client only knows a summary of what came before.
    Compact {
        #[serde(skip_serializing_if = "Option::is_none")]
        summary: Option<String>,
    },
    /// What the step with the same ID gave back.
    Result {
        text: String,
        failed: bool,
        /// How many lines there were before the text was cut.
        lines: usize,
        #[serde(skip_serializing_if = "Vec::is_empty")]
        patch: Vec<Line>,
    },
}
/// A line of a changed file: its number, and its text after a plus, a minus or a space.
#[derive(Serialize, Debug, PartialEq)]
pub struct Line(pub Option<i64>, pub String);

pub fn cut(text: &str, most: usize) -> String {
    match text.char_indices().nth(most) {
        Some((i, _)) => text[..i].to_owned() + "…",
        None => text.to_owned(),
    }
}
pub fn when(v: &Value) -> i64 {
    v.as_str().and_then(iso).or(v.as_i64()).unwrap_or(0)
}
/// The text of a message or a result, which can be in several blocks.
pub fn words(v: &Value) -> String {
    let one = |b: &Value| b["text"].as_str().map(str::to_owned);
    match v {
        Value::String(s) => s.clone(),
        Value::Array(list) => list.iter().filter_map(one).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}
/// The list uses the short label. The conversation keeps line breaks and indentation in scripts.
pub fn command_detail(act: Act, input: &Value, label: &str) -> Option<String> {
    if act != Act::Run {
        return None;
    }
    let command = ["command", "cmd"]
        .into_iter()
        .find_map(|key| input[key].as_str().filter(|s| !s.is_empty()))?;
    // Mask before cutting, so a key that crosses the limit is still recognized.
    let safe = mask(command);
    (safe != label).then(|| cut(&safe, COMMAND))
}
pub fn step(tool: &str, input: &Value) -> Part {
    let text = input.to_string();
    let given: Input = serde_json::from_str(&text).unwrap_or_default();
    let (act, label, _) = describe(tool, &given, "");
    let detail = command_detail(act, input, &label);
    // A sub-agent goes by its kind.
    let tool = input["subagent_type"].as_str().unwrap_or(tool);
    Part::Step { act, label, detail, tool: cut(tool.trim(), 80), patch: vec![] }
}
pub fn result(text: &str, failed: bool, patch: Vec<Line>) -> Part {
    // The first line keeps its indent, so that it stays in line with the others.
    let text = text.trim_end().trim_start_matches(['\r', '\n']);
    Part::Result { text: text.to_owned(), failed, lines: text.lines().count(), patch }
}
/// Gives the lines of a change their numbers. A removed line has its old one.
pub fn numbered<'a>(old: i64, new: i64, lines: impl Iterator<Item = &'a str>) -> Vec<Line> {
    let (mut old, mut new) = (old, new);
    let one = |line: &'a str| {
        let at = if line.starts_with('-') { old } else { new };
        old += i64::from(!line.starts_with('+'));
        new += i64::from(!line.starts_with('-'));
        Line(Some(at), cut_line(line))
    };
    // A note such as "No newline at end of file" is not a line of the file.
    lines.filter(|l| !l.starts_with('\\')).map(one).collect()
}
pub fn cut_line(line: &str) -> String {
    line.trim_end().chars().take(LINE).collect()
}
/// The lines of a unified diff. The patches of Codex have the same marks, but no numbers.
pub fn diff(text: &str) -> Vec<Line> {
    let mut patch = Vec::new();
    let numbers = |head: &str| {
        let mut parts = head.split([' ', ',']).filter(|p| p.starts_with(['-', '+']));
        let mut next = || parts.next()?[1..].parse::<i64>().ok();
        Some((next()?, next()?))
    };
    let mut hunk: Option<(Option<(i64, i64)>, Vec<&str>)> = None;
    let mut close = |hunk: Option<(Option<(i64, i64)>, Vec<&str>)>| match hunk {
        Some((Some((old, new)), lines)) => patch.extend(numbered(old, new, lines.into_iter())),
        Some((None, lines)) => {
            patch.extend(lines.into_iter().map(|l| Line(None, cut_line(l))));
        }
        None => {}
    };
    for line in text.lines() {
        if line.starts_with("@@") || line.starts_with("*** ") || line.starts_with("diff ") {
            close(hunk.take());
            let new = line.starts_with("*** Add File");
            if line.starts_with("@@") || new {
                hunk = Some((numbers(line), vec![]));
            }
        } else if let Some((_, lines)) = &mut hunk {
            if line.starts_with(['+', '-', ' ']) {
                lines.push(line);
            }
        }
    }
    close(hunk);
    patch.truncate(PATCH);
    patch
}
/// What stands in a log in the name of the user: a request, or the message of another session.
pub fn heard(text: &str) -> Part {
    match message::read(text) {
        Some(m) => Part::Message {
            message: m.id.to_owned(),
            from: mask(m.from).into_owned(),
            text: m.text.to_owned(),
        },
        None => Part::Ask { text: text.trim().to_owned() },
    }
}
/// What the client writes in the name of the user is not something that was asked.
pub fn asked(text: &str) -> bool {
    let text = text.trim_start();
    !text.is_empty() && !text.starts_with('<') && !text.starts_with("[Request interrupted")
}

#[cfg(test)]
pub mod tests {
    use super::*;
    pub fn said(rows: &[Row]) -> Vec<String> {
        let one = |r: &Row| match &r.part {
            Part::Ask { text } => format!("> {text}"),
            Part::Message { message, from, text } => format!("{message} {from}: {text}"),
            Part::Say { text, .. } => text.clone(),
            Part::Compact { .. } => "compact".into(),
            Part::Step { act, label, detail, .. } => {
                format!("{act:?} {label} {}", detail.as_deref().unwrap_or("-"))
            }
            Part::Result { text, failed, .. } => format!("= {text} {failed}"),
        };
        rows.iter().map(one).collect()
    }
    pub fn shown(lines: &[Line]) -> Vec<String> {
        let one = |l: &Line| l.0.map(|n| n.to_string()).unwrap_or_default() + &l.1;
        lines.iter().map(one).collect()
    }
    #[test]
    fn reads_a_diff() {
        let unified = "--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@ fn a()\n one\n-two\n+zwei\n";
        assert_eq!(shown(&diff(unified)), ["1 one", "2-two", "2+zwei"]);
        let codex = "*** Begin Patch\n*** Update File: a.rs\n@@ fn a()\n one\n-two\n+zwei\n*** Add File: b.rs\n+new\n*** End Patch";
        assert_eq!(shown(&diff(codex)), [" one", "-two", "+zwei", "+new"]);
    }
    #[test]
    fn counts_the_lines_of_a_long_result() {
        let part = result(&"line\n".repeat(2000), false, vec![]);
        let mut row = Row { id: "1".into(), at: 0, place: 0, part };
        row.shorten();
        let Part::Result { text, lines, .. } = row.part else { panic!() };
        assert_eq!((lines, text.chars().count()), (2000, RESULT + 1));
    }
    #[test]
    fn keeps_command_layout_without_exposing_keys() {
        let input = serde_json::json!({
            "description": "Print a file",
            "command": "  export API_KEY=abcd1234\ncat <<'EOF'\n    a  b\nEOF"
        });
        let Part::Step { label, detail, .. } = step("Bash", &input) else { panic!() };
        assert_eq!(label, "Print a file");
        assert_eq!(detail.unwrap(), "  export API_KEY=•••\ncat <<'EOF'\n    a  b\nEOF");
    }
    #[test]
    fn limits_long_commands_after_masking() {
        let prefix = "á".repeat(COMMAND - 6);
        let input =
            serde_json::json!({"command": format!("{prefix} sk-abcdefghijklmnop and more")});
        let Part::Step { label, detail, .. } = step("bash", &input) else { panic!() };
        assert!(label.ends_with('…'));
        assert_eq!(detail.unwrap(), format!("{prefix} ••• a…"));
    }
}
