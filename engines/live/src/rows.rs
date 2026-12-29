//! What a line in the log of a client says, as rows of a conversation.
use crate::{
    acts::{describe, Input},
    codex,
    model::Act,
};
use fledgent_scan::{lenient::iso, text::mask};
use serde::Serialize;
use serde_json::Value;

/// Characters of one message, command or tool result.
const TEXT: usize = 20_000;
const COMMAND: usize = 3_000;
const RESULT: usize = 3_000;
/// Changed lines of a file, and characters of one of them.
const PATCH: usize = 200;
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
impl Row {
    /// Leaves out what is too much to show.
    pub fn shorten(&mut self) {
        match &mut self.part {
            Part::Ask { text } | Part::Say { text } => *text = cut(text.trim(), TEXT),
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
    Ask {
        text: String,
    },
    Say {
        text: String,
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
    Compact,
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

fn cut(text: &str, most: usize) -> String {
    match text.char_indices().nth(most) {
        Some((i, _)) => text[..i].to_owned() + "…",
        None => text.to_owned(),
    }
}
fn when(v: &Value) -> i64 {
    v.as_str().and_then(iso).or(v.as_i64()).unwrap_or(0)
}
/// The text of a message or a result, which can be in several blocks.
fn words(v: &Value) -> String {
    let one = |b: &Value| b["text"].as_str().map(str::to_owned);
    match v {
        Value::String(s) => s.clone(),
        Value::Array(list) => list.iter().filter_map(one).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}
/// The list uses the short label. The conversation keeps line breaks and indentation in scripts.
fn command_detail(act: Act, input: &Value, label: &str) -> Option<String> {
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
fn step(tool: &str, input: &Value) -> Part {
    let text = input.to_string();
    let given: Input = serde_json::from_str(&text).unwrap_or_default();
    let (act, label, _) = describe(tool, &given, "");
    let detail = command_detail(act, input, &label);
    // A sub-agent goes by its kind.
    let tool = input["subagent_type"].as_str().unwrap_or(tool);
    Part::Step { act, label, detail, tool: cut(tool.trim(), 80), patch: vec![] }
}
fn result(text: &str, failed: bool, patch: Vec<Line>) -> Part {
    // The first line keeps its indent, so that it stays in line with the others.
    let text = text.trim_end().trim_start_matches(['\r', '\n']);
    Part::Result { text: text.to_owned(), failed, lines: text.lines().count(), patch }
}
/// Gives the lines of a change their numbers. A removed line has its old one.
fn numbered<'a>(old: i64, new: i64, lines: impl Iterator<Item = &'a str>) -> Vec<Line> {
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
fn cut_line(line: &str) -> String {
    line.trim_end().chars().take(LINE).collect()
}
/// What Claude Code writes down about a file that it changed or made.
fn changed(v: &Value) -> Vec<Line> {
    let hunks = v["structuredPatch"].as_array().map(Vec::as_slice).unwrap_or_default();
    let mut patch: Vec<Line> = hunks
        .iter()
        .flat_map(|h| {
            let lines = h["lines"].as_array().into_iter().flatten().filter_map(Value::as_str);
            let start = |name: &str| h[name].as_i64().unwrap_or(1);
            numbered(start("oldStart"), start("newStart"), lines)
        })
        .collect();
    if hunks.is_empty() && v["type"] == "create" {
        let lines = v["content"].as_str().unwrap_or_default().lines();
        patch = (1..).zip(lines).map(|(n, l)| Line(Some(n), cut_line(&format!("+{l}")))).collect();
    }
    patch.truncate(PATCH);
    patch
}
/// The lines of a unified diff. The patches of Codex have the same marks, but no numbers.
fn diff(text: &str) -> Vec<Line> {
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
/// What the client writes in the name of the user is not something that was asked.
fn asked(text: &str) -> bool {
    let text = text.trim_start();
    !text.is_empty() && !text.starts_with('<') && !text.starts_with("[Request interrupted")
}

pub fn claude_row(v: &Value, line: u64, rows: &mut Vec<Row>) {
    let at = when(&v["timestamp"]);
    let content = &v["message"]["content"];
    let blocks = content.as_array().map(Vec::as_slice).unwrap_or_default();
    let id = |i: usize| format!("{line}-{i}");
    match v["type"].as_str() {
        Some("user") => {
            for b in blocks.iter().filter(|b| b["type"] == "tool_result") {
                let id = b["tool_use_id"].as_str().unwrap_or_default().to_owned();
                let (text, failed) = (words(&b["content"]), b["is_error"] == true);
                let part = result(&text, failed, changed(&v["toolUseResult"]));
                rows.push(Row { id, at, place: line, part });
            }
            let text = words(content);
            // After a summary its text is in the log like a request.
            let own = v["isMeta"] != true && v["isCompactSummary"] != true;
            if own && asked(&text) {
                rows.push(Row {
                    id: id(0),
                    at,
                    place: line,
                    part: Part::Ask { text: text.trim().to_owned() },
                });
            }
        }
        Some("assistant") => {
            for (i, b) in blocks.iter().enumerate() {
                match b["type"].as_str() {
                    Some("text") => {
                        let text = b["text"].as_str().unwrap_or_default().trim().to_owned();
                        if !text.is_empty() {
                            rows.push(Row { id: id(i), at, place: line, part: Part::Say { text } });
                        }
                    }
                    Some("tool_use") => {
                        let tool = b["name"].as_str().unwrap_or_default();
                        let id = b["id"].as_str().unwrap_or_default().to_owned();
                        rows.push(Row { id, at, place: line, part: step(tool, &b["input"]) });
                    }
                    _ => {}
                }
            }
        }
        Some("system") if v["subtype"] == "compact_boundary" => {
            rows.push(Row { id: id(0), at, place: line, part: Part::Compact });
        }
        _ => {}
    }
}
pub fn codex_row(v: &Value, line: u64, rows: &mut Vec<Row>) {
    let (at, p) = (when(&v["timestamp"]), &v["payload"]);
    if v["type"] == "compacted" {
        rows.push(Row { id: line.to_string(), at, place: line, part: Part::Compact });
    }
    if v["type"] != "response_item" {
        return;
    }
    let call = || p["call_id"].as_str().unwrap_or_default().to_owned();
    match p["type"].as_str() {
        Some("message") => {
            let text = words(&p["content"]);
            let part = match p["role"].as_str() {
                Some("user") if asked(&text) => Part::Ask { text: text.trim().to_owned() },
                Some("assistant") if !text.trim().is_empty() => {
                    Part::Say { text: text.trim().to_owned() }
                }
                _ => return,
            };
            rows.push(Row { id: line.to_string(), at, place: line, part });
        }
        Some("function_call" | "custom_tool_call") => {
            let name = p["name"].as_str().unwrap_or_default();
            let tool = match p["namespace"].as_str().filter(|n| n.starts_with("mcp__")) {
                Some(server) => format!("{server}__{name}"),
                None => name.to_owned(),
            };
            let given = p["arguments"].as_str().or(p["input"].as_str()).unwrap_or_default();
            let (act, label, _) = codex::call(&tool, given, "");
            let input = serde_json::from_str::<Value>(given).unwrap_or_default();
            let detail = command_detail(act, &input, &label);
            let text = input["input"].as_str().unwrap_or(given);
            let patch = if act == Act::Edit { diff(text) } else { vec![] };
            let part = Part::Step { act, label, detail, tool: cut(tool.trim(), 80), patch };
            rows.push(Row { id: call(), at, place: line, part });
        }
        Some("function_call_output" | "custom_tool_call_output") => {
            let out = &p["output"];
            let text = if out.is_object() { words(&out["content"]) } else { words(out) };
            let failed = out["success"] == false;
            rows.push(Row { id: call(), at, place: line, part: result(&text, failed, vec![]) });
        }
        _ => {}
    }
}

pub fn open_row(role: &str, id: &str, at: i64, place: u64, b: &Value, rows: &mut Vec<Row>) {
    let text = b["text"].as_str().unwrap_or_default();
    match (role, b["type"].as_str()) {
        ("user", Some("text")) if b["synthetic"] != true && asked(text) => {
            rows.push(Row {
                id: id.to_owned(),
                at,
                place,
                part: Part::Ask { text: text.trim().to_owned() },
            });
        }
        ("assistant", Some("text")) if !text.trim().is_empty() => {
            rows.push(Row {
                id: id.to_owned(),
                at,
                place,
                part: Part::Say { text: text.trim().to_owned() },
            });
        }
        (_, Some("tool")) => {
            let state = &b["state"];
            let tool = b["tool"].as_str().or(b["name"].as_str()).unwrap_or_default();
            let at =
                b["time"]["created"].as_i64().or(state["time"]["start"].as_i64()).unwrap_or(at);
            rows.push(Row { id: id.to_owned(), at, place, part: step(tool, &state["input"]) });
            let failed = state["status"] == "error";
            if failed || state["status"] == "completed" {
                let out = [&state["output"], &state["content"], &state["error"]];
                let text = out.iter().map(|v| words(v)).find(|s| !s.is_empty()).unwrap_or_default();
                let patch = diff(state["metadata"]["diff"].as_str().unwrap_or_default());
                rows.push(Row { id: id.to_owned(), at, place, part: result(&text, failed, patch) });
            }
        }
        _ => {}
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;
    pub fn said(rows: &[Row]) -> Vec<String> {
        let one = |r: &Row| match &r.part {
            Part::Ask { text } => format!("> {text}"),
            Part::Say { text } => text.clone(),
            Part::Compact => "compact".into(),
            Part::Step { act, label, detail, .. } => {
                format!("{act:?} {label} {}", detail.as_deref().unwrap_or("-"))
            }
            Part::Result { text, failed, .. } => format!("= {text} {failed}"),
        };
        rows.iter().map(one).collect()
    }
    fn shown(lines: &[Line]) -> Vec<String> {
        let one = |l: &Line| l.0.map(|n| n.to_string()).unwrap_or_default() + &l.1;
        lines.iter().map(one).collect()
    }
    #[test]
    fn shows_what_changed_in_a_file() {
        let edit = r#"{"structuredPatch":[{"oldStart":4,"newStart":6,"lines":[" a","-b","+c","+d"," e","\\ No newline"]}]}"#;
        let lines = changed(&serde_json::from_str(edit).unwrap());
        assert_eq!(shown(&lines), ["6 a", "5-b", "7+c", "8+d", "9 e"]);
        let made = r#"{"type":"create","content":"x\ny\n","structuredPatch":[]}"#;
        assert_eq!(shown(&changed(&serde_json::from_str(made).unwrap())), ["1+x", "2+y"]);
        assert!(changed(&Value::Null).is_empty());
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
    #[test]
    fn reads_multiline_codex_commands() {
        let mut rows = vec![];
        let input = serde_json::json!({"cmd": "ls\n  pwd"});
        let call = serde_json::json!({
            "type": "response_item",
            "payload": {"type": "function_call", "name": "exec_command", "arguments": input.to_string()}
        });
        codex_row(&call, 0, &mut rows);
        assert_eq!(said(&rows), ["Run ls pwd ls\n  pwd"]);
    }
    #[test]
    fn reads_codex() {
        let mut rows = Vec::new();
        for line in [
            r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>x"}]}}"#,
            r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Fix it"}]}}"#,
            r#"{"type":"response_item","payload":{"type":"function_call","name":"exec_command","arguments":"{\"cmd\":\"npm test\"}","call_id":"1"}}"#,
            r#"{"type":"response_item","payload":{"type":"function_call_output","call_id":"1","output":"ok"}}"#,
            r#"{"type":"response_item","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"Done"}]}}"#,
        ] {
            codex_row(&serde_json::from_str(line).unwrap(), 0, &mut rows);
        }
        assert_eq!(said(&rows), ["> Fix it", "Run npm test -", "= ok false", "Done"]);
    }
}
