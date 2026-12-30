//! Codex loads a skill as a message, and reads the files of a skill with its shell.
use super::Own;
use crate::{
    places::Homes,
    uses::{command, text, tool, when, Lines, Uses},
};
use fledgent_clients::Client;
use regex::Regex;
use serde_json::Value;
use std::{path::PathBuf, sync::LazyLock};

pub struct Codex;
impl Own for Codex {
    fn in_project(&self) -> &'static [&'static str] {
        &[".agents/skills"]
    }
    fn of_user(&self, homes: &Homes) -> Vec<PathBuf> {
        vec![homes.shared(), homes.of(Client::Codex).join("skills")]
    }
    fn adds_server(&self) -> Option<&'static str> {
        Some("`codex mcp add notes -- node C:/full/path/servers/notes/server.mjs C:/full/path/notes`")
    }
    fn takes_profile(&self) -> bool {
        true
    }
    fn lines(&self) -> Option<&'static Lines> {
        static LINES: Lines = Lines::new(
            &["\"session_meta\"", "\"turn_context\"", "_call\"", "<skill>", "\"message\""],
            &["<skill>", "\"session_meta\"", "\"turn_context\""],
        );
        Some(&LINES)
    }
    fn row(&self, uses: &mut Uses, row: &Value) {
        note(uses, row)
    }
}
fn note(uses: &mut Uses, row: &Value) {
    static LOADED: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\s*<skill>\s*<name>([^<]{1,128})</name>").unwrap());
    let Some(p) = row.get("payload") else { return };
    uses.at = when(row);
    match (text(row, "type"), text(p, "type")) {
        ("session_meta", _) => {
            // A forked log repeats the header of the session it came from.
            if uses.session.is_empty() {
                uses.session = text(p, "id").to_owned();
                uses.dir = text(p, "cwd").to_owned();
            }
        }
        ("turn_context", _) => {
            if !text(p, "cwd").is_empty() {
                uses.dir = text(p, "cwd").to_owned();
            }
        }
        ("response_item", "message") if text(p, "role") == "user" => {
            for part in p.get("content").and_then(Value::as_array).into_iter().flatten() {
                if let Some(found) = LOADED.captures(text(part, "text")) {
                    uses.add(found[1].trim(), true);
                }
            }
        }
        ("response_item", "custom_tool_call") => command(uses, text(p, "input")),
        ("response_item", "function_call") => {
            match serde_json::from_str::<Value>(text(p, "arguments")) {
                Ok(input) => tool(uses, text(p, "name"), &input),
                Err(_) => command(uses, text(p, "arguments")),
            }
        }
        ("response_item", "local_shell_call") => {
            if let Some(action) = p.get("action") {
                tool(uses, "shell", action);
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::uses::tests::found;
    use serde_json::json;
    #[test]
    fn rows_say_what_was_used() {
        let row = |kind: &str, payload: Value| json!({"type":kind,"timestamp":"2026-01-02T03:04:05Z","payload":payload});
        let rows = [
            row("session_meta", json!({"id":"one","cwd":"/r"})),
            row("session_meta", json!({"id":"parent","cwd":"/other"})),
            row(
                "response_item",
                json!({"type":"message","role":"developer","content":[{"type":"input_text","text":"<skill>\n<name>listed</name>"}]}),
            ),
            row(
                "response_item",
                json!({"type":"message","role":"user","content":[{"type":"input_text","text":"<skill>\n<name>loaded</name>\n<path>x</path>"}]}),
            ),
            row(
                "response_item",
                json!({"type":"function_call","name":"shell","arguments":"{\"command\":[\"bash\",\"-lc\",\"cat .agents/skills/called/SKILL.md\"]}"}),
            ),
            row(
                "response_item",
                json!({"type":"custom_tool_call_output","output":"cat .agents/skills/output/SKILL.md"}),
            ),
        ];
        assert_eq!(
            found(Client::Codex, &rows),
            [("called".to_owned(), true), ("loaded".to_owned(), true)]
        );
        let mut uses = Uses::default();
        rows.iter().for_each(|r| Codex.row(&mut uses, r));
        assert!(uses.done().iter().all(|u| u.session == "one" && u.dir == "/r" && u.at > 0));
    }
}
