//! What a session or a sub-agent of Claude Code has said and done, and where that is written down: a log
//! for each session, below it one for each sub-agent, and what Fledgent has compressed of them.
use super::Home;
use crate::{
    clients::Of,
    made::Said,
    rows::{asked, cut_line, heard, numbered, result, step, when, words, Line, Part, Row, PATCH},
    track::modified,
    view::Talk,
};
use fledgent_scan::lenient::iso;
use memchr::memmem;
use serde_json::Value;
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

pub fn talks(home: &Home, of: &[Of]) -> Vec<Vec<Talk>> {
    let logs =
        || [index(&home.claude.join("projects"), ".jsonl"), index(&home.archive, ".jsonl.zst")];
    let all = (of.len() > 2).then(logs);
    let find = |s: &Of| match (&all, s.task) {
        (Some([logs, packed]), None) => {
            let kept = || packed.get(s.key).map(|p| p.with_extension(""));
            logs.get(s.key).cloned().or_else(kept)
        }
        (_, task) => {
            let kept = || archived(&home.archive, s.key).filter(|_| task.is_none());
            log(&home.claude, s.key, task).or_else(kept)
        }
    };
    of.iter().map(|s| find(s).map(|path| Talk::Log(path, row)).into_iter().collect()).collect()
}
/// The log of a session, also when it is compressed, and those of its sub-agents.
pub fn logs(home: &Home, key: &str) -> (Option<PathBuf>, Vec<PathBuf>) {
    let kept = || Some(archived(&home.archive, key)?.with_extension("jsonl.zst"));
    (log(&home.claude, key, None).or_else(kept), agent_logs(&home.claude, key))
}
pub fn helpers(home: &Home, key: &str) -> Vec<Talk> {
    agent_logs(&home.claude, key).into_iter().map(|path| Talk::Log(path, row)).collect()
}
/// The logs by the ID of their session. One look at the folders is enough for all.
fn index(home: &Path, end: &str) -> HashMap<String, PathBuf> {
    let mut all: HashMap<String, PathBuf> = HashMap::new();
    let dirs = fs::read_dir(home).into_iter().flatten().flatten();
    for file in dirs.filter_map(|d| fs::read_dir(d.path()).ok()).flatten().flatten() {
        let name = file.file_name();
        let Some(key) = name.to_str().and_then(|n| n.strip_suffix(end)) else { continue };
        let path = file.path();
        let newer = |old: &PathBuf| modified(old) < modified(&path);
        if all.get(key).is_none_or(newer) {
            all.insert(key.to_owned(), path);
        }
    }
    all
}
/// Whether an ID can be the name of a file, and nothing else.
fn plain(id: &str) -> bool {
    !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
pub fn log(home: &Path, key: &str, task: Option<&str>) -> Option<PathBuf> {
    if !plain(key) || !task.is_none_or(plain) {
        return None;
    }
    let dirs = || fs::read_dir(home.join("projects")).into_iter().flatten().flatten();
    let newest = |list: &mut dyn Iterator<Item = PathBuf>| {
        list.filter(|p| p.is_file()).max_by_key(|p| modified(p))
    };
    let Some(task) = task else {
        return newest(&mut dirs().map(|d| d.path().join(format!("{key}.jsonl"))));
    };
    let name = format!("agent-{task}.jsonl");
    let agents: Vec<PathBuf> = dirs().map(|d| d.path().join(key).join("subagents")).collect();
    newest(&mut agents.iter().map(|d| d.join(&name))).or_else(|| {
        let runs = agents.iter().filter_map(|d| fs::read_dir(d.join("workflows")).ok());
        newest(&mut runs.flatten().flatten().map(|d| d.path().join(&name)))
    })
}
/// The logs of all sub-agents of a session.
fn agent_logs(home: &Path, key: &str) -> Vec<PathBuf> {
    let below = |dir: PathBuf| fs::read_dir(dir).into_iter().flatten().flatten().map(|f| f.path());
    let agents = below(home.join("projects")).filter(|_| plain(key));
    let agents = agents.flat_map(|d| below(d.join(key).join("subagents")));
    let runs = |dir: PathBuf| below(dir).flat_map(below).collect::<Vec<_>>();
    let all = agents.flat_map(|p| if p.ends_with("workflows") { runs(p) } else { vec![p] });
    all.filter(|p| p.extension().is_some_and(|e| e == "jsonl")).collect()
}
/// The name that a compressed log had before.
fn archived(home: &Path, key: &str) -> Option<PathBuf> {
    let dirs = fs::read_dir(home).into_iter().flatten().flatten();
    let mut logs = dirs.filter(|_| plain(key)).map(|d| d.path().join(format!("{key}.jsonl")));
    logs.find(|p| p.with_extension("jsonl.zst").is_file())
}

/// What the client writes down about a file that it changed or made.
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
fn row(v: &Value, line: u64, rows: &mut Vec<Row>) {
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
            if v["isCompactSummary"] == true {
                if v["isSidechain"] == true {
                    return;
                }
                let text = content.as_str().map(str::to_owned).unwrap_or_else(|| {
                    blocks
                        .iter()
                        .filter(|b| b["type"] == "text")
                        .filter_map(|b| b["text"].as_str())
                        .collect::<Vec<_>>()
                        .join("\n")
                });
                let part = crate::rows::compact(&text);
                if let Some(row) =
                    rows.last_mut().filter(|r| matches!(r.part, Part::Compact { summary: None }))
                {
                    row.part = part;
                    row.place = line;
                    row.at = at;
                } else {
                    rows.push(Row { id: id(0), at, place: line, part });
                }
                return;
            }
            // After a summary its text is in the log like a request.
            let text = words(content);
            let text = super::prompt(&text);
            // One that came through its inbox stands below a line of its own.
            let passed = text.split_once('\n').map(|(_, rest)| heard(rest));
            let passed = passed.filter(|p| matches!(p, Part::Message { .. }));
            if let Some(part) = passed {
                rows.push(Row { id: id(0), at, place: line, part });
            } else if v["isMeta"] != true && asked(text) {
                rows.push(Row { id: id(0), at, place: line, part: heard(text) });
            }
        }
        Some("assistant") => {
            // Text and tools from one response can be on separate lines.
            // Keep the stop reason even if the tool row has not arrived yet.
            let complete = match v["message"]["stop_reason"].as_str() {
                Some("tool_use" | "pause_turn") => Some(false),
                Some("end_turn" | "stop_sequence" | "max_tokens" | "refusal") => Some(true),
                _ => None,
            };
            for (i, b) in blocks.iter().enumerate() {
                match b["type"].as_str() {
                    Some("text") => {
                        let text = b["text"].as_str().unwrap_or_default().trim().to_owned();
                        if !text.is_empty() {
                            rows.push(Row {
                                id: id(i),
                                at,
                                place: line,
                                part: Part::Say { text, complete },
                            });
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
            rows.push(Row { id: id(0), at, place: line, part: crate::rows::compact("") });
        }
        _ => {}
    }
}

pub fn made(said: &mut Said, home: &Home, key: &str) {
    let (own, agents) = logs(home, key);
    own.iter().chain(&agents).for_each(|log| said.log(log, line));
}
fn line(said: &mut Said, line: &[u8]) {
    let has = |text: &str| memmem::find(line, text.as_bytes()).is_some();
    let answer = has("\"tool_use_id\"");
    if said.has_begun() && !answer && !has("\"assistant\"") {
        return;
    }
    let Ok(v) = serde_json::from_slice::<Value>(line) else { return };
    let at = v["timestamp"].as_str().and_then(iso);
    said.began(at);
    let at = at.unwrap_or(0);
    for b in v["message"]["content"].as_array().into_iter().flatten() {
        let text = |name: &str| b[name].as_str().unwrap_or_default();
        match (v["type"].as_str(), b["type"].as_str()) {
            (Some("user"), Some("tool_result")) => said.answered(text("tool_use_id"), at),
            (Some("assistant"), Some("text")) => said.says(text("text")),
            (Some("assistant"), Some("tool_use")) => {
                said.tool(text("name"), text("id"), at, &b["input"]);
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rows::tests::shown;
    use serde_json::json;

    #[test]
    fn text_can_announce_more_tools_before_their_rows_arrive() {
        let mut rows = Vec::new();
        for (n, reason) in ["tool_use", "end_turn"].into_iter().enumerate() {
            row(
                &json!({"type":"assistant","message":{"stop_reason":reason,
                "content":[{"type":"text","text":"A message"}]}}),
                n as u64,
                &mut rows,
            );
        }
        let view = json!(rows);
        assert_eq!(view[0]["complete"], false);
        assert_eq!(view[1]["complete"], true);
    }

    #[test]
    fn a_message_of_another_session_is_not_one_of_the_user() {
        let text = fledgent_clients::message::write("m-1", "A (Codex), session 3f9a", "Hello\nyou", "x");
        let line = |content: String, meta: bool| {
            serde_json::json!({
                "type": "user", "uuid": "1", "isMeta": meta, "timestamp": "2027-01-02T00:00:00Z",
                "message": {"role": "user", "content": content}
            })
        };
        let passed = format!("Another Claude session sent a message:\n{text}\n\nThis came from another…");
        for v in [line(passed, true), line(text, false)] {
            let mut rows = vec![];
            row(&v, 0, &mut rows);
            assert_eq!(crate::rows::tests::said(&rows), ["m-1 A (Codex), session 3f9a: Hello\nyou"]);
        }
    }
    #[test]
    fn pasted_group_follow_up_is_one_real_prompt_before_the_tool_and_reply() {
        let text = "[Teammate replies · context only]\n> A\n> 1 2 3\n[Team] rồi ai thắng";
        let paste =
            format!("\n\n<pasted_content id=\"ec76\">\n{text}\n</pasted_content id=\"ec76\">\n");
        for content in [json!(paste), json!([{"type":"text","text":paste}])] {
            let mut rows = Vec::new();
            row(&json!({"type":"user","message":{"content":content}}), 1, &mut rows);
            row(
                &json!({"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read","id":"a"}]}}),
                2,
                &mut rows,
            );
            row(
                &json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"a","content":paste}]}}),
                3,
                &mut rows,
            );
            row(
                &json!({"type":"assistant","message":{"content":[{"type":"text","text":"Both finished."}]}}),
                4,
                &mut rows,
            );
            assert_eq!(rows.len(), 4);
            assert_eq!(rows[0].part, Part::Ask { text: text.into() });
            assert_eq!(rows[3].part, Part::Say { text: "Both finished.".into(), complete: None });
        }
        let mut rows = Vec::new();
        row(&json!({"type":"user","isMeta":true,"message":{"content":paste}}), 1, &mut rows);
        for text in [
            "<task-notification>status</task-notification>",
            "<pasted_content id=\"a\">no</pasted_content id=\"b\">",
            "<pasted_content id=\"a\">incomplete",
        ] {
            row(&json!({"type":"user","message":{"content":text}}), 2, &mut rows);
        }
        assert!(rows.is_empty());
    }

    #[test]
    fn shows_what_changed_in_a_file() {
        let edit = r#"{"structuredPatch":[{"oldStart":4,"newStart":6,"lines":[" a","-b","+c","+d"," e","\\ No newline"]}]}"#;
        let lines = changed(&serde_json::from_str(edit).unwrap());
        assert_eq!(shown(&lines), ["6 a", "5-b", "7+c", "8+d", "9 e"]);
        let made = r#"{"type":"create","content":"x\ny\n","structuredPatch":[]}"#;
        assert_eq!(shown(&changed(&serde_json::from_str(made).unwrap())), ["1+x", "2+y"]);
        assert!(changed(&Value::Null).is_empty());
    }
}
