//! What a thread of Codex has said and done. Its sub-agents are threads as well.
use super::{call, children, database_log, written};
use crate::{
    clients::Of,
    made::Said,
    model::Act,
    rows::{asked, command_detail, cut, diff, result, when, words, Part, Row},
    view::Talk,
};
use fledgent_scan::lenient::iso;
use memchr::memmem;
use serde_json::Value;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

/// Sub-agents of sub-agents, and so on.
const DEEP: usize = 3;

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
fn row(v: &Value, line: u64, rows: &mut Vec<Row>) {
    let (at, p) = (when(&v["timestamp"]), &v["payload"]);
    if v["type"] == "compacted" {
        let summary =
            p["message"].as_str().filter(|_| p["error"].is_null() && p["status"] != "failed");
        rows.push(Row {
            id: line.to_string(),
            at,
            place: line,
            part: crate::rows::compact(summary.unwrap_or_default()),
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
}
