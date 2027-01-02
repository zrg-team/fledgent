//! What a thread of Codex has said and done. Its sub-agents are threads as well.
use super::{call, children, database_log, written};
use crate::{
    clients::Of,
    made::Said,
    model::Act,
    rows::{asked, command_detail, cut, diff, heard, result, when, words, Part, Row},
    view::Talk,
};
use fledgent_scan::{lenient::iso, text::mask};
use memchr::memmem;
use regex::Regex;
use serde_json::Value;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::LazyLock,
};

/// Sub-agents of sub-agents, and so on.
const DEEP: usize = 3;
/// How many messages of each kind a summary keeps, and how many characters of one of them. Together
/// they stay below the most that a summary may have, also with three bytes for each character.
const REQUESTS: (usize, usize) = (12, 1_200);
const RESULTS: (usize, usize) = (3, 2_000);
const NOTES: (usize, usize) = (5, 800);

pub fn talks(home: &Path, of: &[Of]) -> Vec<Vec<Talk>> {
    // As in the storage list, an archived rollout can outlive the thread index.
    // Only walk the folders if a requested thread is missing, once per batch.
    let mut files = None;
    let mut find = |s: &Of| {
        let id = s.task.unwrap_or(s.key);
        if let Some(path) = database_log(home, id) {
            if path.is_file() || path.with_extension("jsonl.zst").is_file() {
                return Some(unpacked_name(path));
            }
        }
        if id.len() != 36 {
            return None;
        }
        files.get_or_insert_with(|| rollouts(home)).get(id).cloned()
    };
    of.iter().map(|s| find(s).map(|path| Talk::Log(path, row)).into_iter().collect()).collect()
}
fn unpacked_name(path: PathBuf) -> PathBuf {
    if path.extension().is_some_and(|e| e == "zst") {
        path.with_extension("")
    } else {
        path
    }
}
fn rollouts(home: &Path) -> HashMap<String, PathBuf> {
    let mut files = vec![];
    for name in ["sessions", "archived_sessions"] {
        fledgent_scan::files::walk(&home.join(name), &mut files, &mut 0);
    }
    let mut known = HashMap::new();
    for path in files {
        let path = unpacked_name(path);
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else { continue };
        let Some(key) = stem.get(stem.len().saturating_sub(36)..) else { continue };
        if stem.starts_with("rollout-") && key.len() == 36 {
            known.entry(key.to_owned()).or_insert(path);
        }
    }
    known
}
/// What the user has written. Their pictures stand before it as tags, and Codex adds the
/// instructions of the project in their name.
fn request(text: &str) -> Option<String> {
    static PICTURES: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^(?:\s*<image\b[^>]*>\s*</image>)+").unwrap());
    let text = PICTURES.replace(text, "");
    let text = text.trim();
    (asked(text) && !text.starts_with("# AGENTS.md instructions")).then(|| text.to_owned())
}
/// A list of messages. The first one always stays, as it says what all of it is about.
fn section(name: &str, texts: &[String], (most, long): (usize, usize)) -> Option<String> {
    let one = |text: &String| {
        // Mask before cutting, so a key that crosses the limit is still recognized.
        let text = cut(mask(text).trim(), long);
        let lines: Vec<_> = text.lines().map(|l| format!("  {}", l.trim_end())).collect();
        format!("- {}", lines.join("\n").trim_start())
    };
    let mut list: Vec<_> = texts.iter().map(one).collect();
    if list.len() > most {
        let left = list.len() - most;
        list.splice(1..=left, [format!("- … ({left} more)")]);
    }
    (!list.is_empty()).then(|| format!("## {name}\n\n{}", list.join("\n")))
}
/// Codex encrypts the summary that it goes on with, but keeps what was said beside it. That is enough
/// to hand the work on: what was asked, what came out of it, and what it was doing at the end.
fn kept(context: &Value) -> String {
    let all = |name: &str| context[name].as_array().map(Vec::as_slice).unwrap_or_default();
    let text = |m: &Value| m["text"].as_str().filter(|s| !s.trim().is_empty()).map(str::to_owned);
    let last = |list: Vec<String>, most: usize| list[list.len().saturating_sub(most)..].to_vec();
    let said = all("assistant_messages");
    let done = |m: &Value| m["phase"] == "final_answer";
    let since = said.iter().rposition(done).map_or(0, |i| i + 1);
    let requests: Vec<_> =
        all("user_messages").iter().filter_map(|m| request(m["text"].as_str()?)).collect();
    let results = said.iter().filter(|m| done(m)).filter_map(text).collect();
    let notes = said[since..].iter().filter_map(text).collect();
    let parts = [
        section("Requests", &requests, REQUESTS),
        section("Results", &last(results, RESULTS.0), RESULTS),
        section("In progress", &last(notes, NOTES.0), NOTES),
    ];
    parts.into_iter().flatten().collect::<Vec<_>>().join("\n\n")
}
fn row(v: &Value, line: u64, rows: &mut Vec<Row>) {
    let (at, p) = (when(&v["timestamp"]), &v["payload"]);
    if v["type"] == "compacted" {
        let failed = !p["error"].is_null() || p["status"] == "failed";
        let summary = match p["message"].as_str().unwrap_or_default().trim() {
            _ if failed => String::new(),
            "" => kept(&p["retained_context"]),
            text => text.to_owned(),
        };
        rows.push(Row {
            id: line.to_string(),
            at,
            place: line,
            part: crate::rows::compact(&summary),
        });
    }
    if v["type"] != "response_item" {
        return;
    }
    let id = || p["call_id"].as_str().unwrap_or_default().to_owned();
    match p["type"].as_str() {
        Some("message") => {
            let text = words(&p["content"]);
            let part = match p["role"].as_str() {
                Some("user") => request(&text).map(|text| heard(&text)),
                Some("assistant") if !text.trim().is_empty() => {
                    let complete = match p["phase"].as_str() {
                        Some("commentary") => Some(false),
                        Some("final_answer") => Some(true),
                        _ => None,
                    };
                    Some(Part::Say { text: text.trim().to_owned(), complete })
                }
                _ => None,
            };
            rows.extend(part.map(|part| Row { id: line.to_string(), at, place: line, part }));
        }
        Some("function_call" | "custom_tool_call") => {
            let name = p["name"].as_str().unwrap_or_default();
            let tool = match p["namespace"].as_str().filter(|n| n.starts_with("mcp__")) {
                Some(server) => format!("{server}__{name}"),
                None => name.to_owned(),
            };
            let given = p["arguments"].as_str().or(p["input"].as_str()).unwrap_or_default();
            let (act, label, _) = call(&tool, given, "");
            let input = serde_json::from_str::<Value>(given).unwrap_or_default();
            let detail = command_detail(act, &input, &label);
            let text = input["input"].as_str().unwrap_or(given);
            let patch = if act == Act::Edit { diff(text) } else { vec![] };
            let part = Part::Step { act, label, detail, tool: cut(tool.trim(), 80), patch };
            rows.push(Row { id: id(), at, place: line, part });
        }
        Some("function_call_output" | "custom_tool_call_output") => {
            let out = &p["output"];
            let text = if out.is_object() { words(&out["content"]) } else { words(out) };
            let failed = out["success"] == false;
            rows.push(Row { id: id(), at, place: line, part: result(&text, failed, vec![]) });
        }
        _ => {}
    }
}

pub fn made(said: &mut Said, home: &Path, id: &str, depth: usize) {
    if let Some(log) = written(home, id) {
        said.log(&log, line);
    }
    if depth < DEEP {
        children(home, id).iter().for_each(|child| made(said, home, child, depth + 1));
    }
}
fn line(said: &mut Said, line: &[u8]) {
    let head = &line[..line.len().min(400)];
    let has = |text: &str| memmem::find(head, text.as_bytes()).is_some();
    if said.has_begun() && !has("response_item") && !has("FileChange") && !has("patch_apply_end") {
        return;
    }
    let Ok(v) = serde_json::from_slice::<Value>(line) else { return };
    let at = v["timestamp"].as_str().and_then(iso);
    said.began(at);
    let (at, p) = (at.unwrap_or(0), &v["payload"]);
    let text = |name: &str| p[name].as_str().unwrap_or_default();
    match text("type") {
        "patch_apply_end" | "item_completed" => {
            let item = if text("type") == "patch_apply_end" {
                p
            } else if p["item"]["type"] == "FileChange" {
                &p["item"]
            } else {
                return;
            };
            if item["success"] == false || item["status"] == "failed" {
                return;
            }
            for (name, change) in item["changes"].as_object().into_iter().flatten() {
                if change["type"] != "delete" {
                    said.edits(change["move_path"].as_str().unwrap_or(name));
                }
            }
        }
        _ if v["type"] != "response_item" => {}
        "message" if p["role"] == "assistant" => said.says_all(&p["content"]),
        "function_call" | "custom_tool_call" => {
            let given = p["arguments"].as_str().or(p["input"].as_str()).unwrap_or_default();
            let input = serde_json::from_str::<Value>(given)
                .ok()
                .filter(Value::is_object)
                .unwrap_or_else(|| Value::from(given));
            let patch = input["input"].as_str().unwrap_or(given);
            if text("name") == "apply_patch"
                || patch.contains("*** Begin Patch\n")
                || patch.contains("*** Begin Patch\\n")
            {
                for mark in ["*** Add File: ", "*** Update File: ", "*** Move to: "] {
                    for part in patch.split(mark).skip(1) {
                        // In a small program the end of a line is written as `\n`.
                        let path = part.split(['\n', '\r']).next().unwrap_or("");
                        let path = path.split("\\n").next().unwrap_or("");
                        said.edits(path);
                    }
                }
                return;
            }
            if input.is_object() {
                said.tool(text("name"), text("call_id"), at, &input);
            } else {
                said.runs(text("call_id"), at, &input);
            }
        }
        "function_call_output" | "custom_tool_call_output" => {
            said.answered(text("call_id"), at);
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rows::tests::said;
    #[test]
    fn reads_multiline_codex_commands() {
        let mut rows = vec![];
        let input = serde_json::json!({"cmd": "ls\n  pwd"});
        let call = serde_json::json!({
            "type": "response_item",
            "payload": {"type": "function_call", "name": "exec_command", "arguments": input.to_string()}
        });
        row(&call, 0, &mut rows);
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
            row(&serde_json::from_str(line).unwrap(), 0, &mut rows);
        }
        assert_eq!(said(&rows), ["> Fix it", "Run npm test -", "= ok false", "Done"]);
    }
    #[test]
    fn keeps_a_request_with_pictures() {
        let first = r#"<image name=[Image #1] path="C:\a b\one.png">"#;
        let text = format!("{first}\n</image>\n<image>\n</image>\n[Image #1] Why is it gray?");
        assert_eq!(request(&text).unwrap(), "[Image #1] Why is it gray?");
        assert_eq!(request("Draw <image></image>").unwrap(), "Draw <image></image>");
        for own in
            ["<image>\n</image>", "<turn_aborted>x", "# AGENTS.md instructions for /shop\n\nx"]
        {
            assert_eq!(request(own), None);
        }
    }
    fn summary(payload: Value) -> Option<String> {
        let mut rows = vec![];
        row(&serde_json::json!({"type": "compacted", "payload": payload}), 7, &mut rows);
        assert_eq!((rows.len(), rows[0].place), (1, 7));
        match rows.remove(0).part {
            Part::Compact { summary } => summary,
            _ => panic!(),
        }
    }
    #[test]
    fn hands_on_what_was_said_when_the_summary_is_encrypted() {
        let said = |phase: &str, text: &str| serde_json::json!({"phase": phase, "text": text});
        let context = serde_json::json!({
            "user_messages": [
                {"text": "# AGENTS.md instructions for /shop\n\nx"},
                {"text": "Add a cart.\n\nKeep it small."},
                {"text": "<image name=[Image #1]>\n</image>\n[Image #1] Too wide"},
            ],
            "assistant_messages": [
                said("commentary", "I look at the shop."),
                said("final_answer", "The cart is there.\n- 3 tests pass"),
                said("commentary", "  "),
                said("commentary", "I make it narrower."),
            ],
        });
        let encrypted = [serde_json::json!({"type": "compaction", "encrypted_content": "x y"})];
        let payload = serde_json::json!({
            "message": "", "replacement_history": encrypted, "retained_context": context,
        });
        let text = "## Requests\n\n- Add a cart.\n\n  Keep it small.\n- [Image #1] Too wide\n\n\
                    ## Results\n\n- The cart is there.\n  - 3 tests pass\n\n\
                    ## In progress\n\n- I make it narrower.";
        assert_eq!(summary(payload.clone()).unwrap().replace("\n  \n", "\n\n"), text);

        let with = |name: &str, value: Value| {
            let mut other = payload.clone();
            other[name] = value;
            summary(other)
        };
        assert_eq!(with("message", "Its own words.".into()).unwrap(), "Its own words.");
        assert_eq!(with("status", "failed".into()), None);
        assert_eq!(with("retained_context", Value::Null), None);
        assert_eq!(with("retained_context", serde_json::json!({"user_messages": []})), None);
    }
    #[test]
    fn a_summary_of_a_long_session_stays_readable() {
        let many = |n: usize, text: &str, phase: &str| -> Vec<Value> {
            (0..n)
                .map(|i| serde_json::json!({"text": format!("{i} {text}"), "phase": phase}))
                .collect()
        };
        let long = "ế ".repeat(2_000);
        let mut said = many(20, &long, "final_answer");
        said.extend(many(30, &long, "commentary"));
        let context = serde_json::json!({
            "user_messages": many(50, &long, ""), "assistant_messages": said,
        });
        let text = summary(serde_json::json!({"retained_context": context})).unwrap();
        let starts = |mark: &str| text.lines().filter(|l| l.starts_with(mark)).count();
        assert_eq!(starts("- "), REQUESTS.0 + 1 + RESULTS.0 + NOTES.0);
        assert!(text.contains("- 0 ế") && text.contains("- … (38 more)\n- 39 ế"));
        assert!(!text.contains("- 38 ế") && text.contains("- 49 ế"));
    }
    #[test]
    fn a_key_at_the_limit_is_masked() {
        let text =
            "x ".repeat(NOTES.1 / 2 - 6) + "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
        let list = section("In progress", &[text], NOTES).unwrap();
        assert!(!list.contains("sk-ant-api03-a"), "{list}");
    }
}
