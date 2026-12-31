//! Claude Code names the skill that an answer follows, and it writes a typed command as a message.
use super::Own;
use crate::{
    places::Homes,
    uses::{text, tool, when, Lines, Uses},
};
use fledgent_clients::Client;
use serde_json::Value;
use std::path::PathBuf;

pub struct Claude;
impl Own for Claude {
    fn marks(&self) -> &'static [&'static str] {
        &["${CLAUDE_"]
    }
    fn in_project(&self) -> &'static [&'static str] {
        &[".claude/skills"]
    }
    fn of_user(&self, homes: &Homes) -> Vec<PathBuf> {
        vec![homes.of(Client::Claude).join("skills")]
    }
    fn adds_server(&self) -> Option<&'static str> {
        Some("reads `.mcp.json` by itself, and asks once whether it may use a server from it.")
    }
    fn lines(&self) -> Option<&'static Lines> {
        static LINES: Lines = Lines::new(
            &["\"attributionSkill\"", "<command-name>", "\"tool_use\""],
            &["\"attributionSkill\"", "<command-name>"],
        );
        Some(&LINES)
    }
    fn row(&self, uses: &mut Uses, row: &Value) {
        note(uses, row)
    }
}
fn note(uses: &mut Uses, row: &Value) {
    uses.at = when(row);
    uses.dir = text(row, "cwd").to_owned();
    uses.session = text(row, "sessionId").to_owned();
    uses.add(text(row, "attributionSkill"), true);
    let Some(content) = row.get("message").and_then(|m| m.get("content")) else { return };
    let user = text(row, "type") == "user";
    if let (true, Some(said)) = (user, content.as_str()) {
        slash(uses, said);
    }
    for part in content.as_array().into_iter().flatten() {
        match text(part, "type") {
            "text" if user => slash(uses, text(part, "text")),
            "tool_use" if !user => {
                if let Some(input) = part.get("input") {
                    tool(uses, text(part, "name"), input);
                }
            }
            _ => {}
        }
    }
}
/// The client writes typed commands at the start of a message. Quoted ones come later.
fn slash(uses: &mut Uses, said: &str) {
    if !said.trim_start().starts_with("<command-") {
        return;
    }
    let name = said.split_once("<command-name>").and_then(|(_, rest)| rest.split_once('<'));
    if let Some((name, _)) = name {
        uses.add(name.trim().trim_start_matches('/'), true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::uses::tests::found;
    use serde_json::json;
    fn row(kind: &str, content: Value) -> Value {
        json!({"type":kind,"cwd":"/r","sessionId":"s","timestamp":"2026-01-02T03:04:05Z",
            "message":{"role":kind,"content":content}})
    }
    #[test]
    fn rows_say_what_was_used() {
        let rows = [
            row("assistant", json!([{"type":"tool_use","name":"Skill","input":{"skill":"pdf"}}])),
            row(
                "assistant",
                json!([{"type":"tool_use","name":"Edit","input":{"file_path":"C:\\r\\.claude\\skills\\edited\\SKILL.md"}}]),
            ),
            row(
                "assistant",
                json!([{"type":"tool_use","name":"Read","input":{"file_path":"/r/.claude/skills/read/notes/a.md"}}]),
            ),
            row(
                "user",
                json!("<command-message>x</command-message>\n<command-name>/typed</command-name>"),
            ),
            row("user", json!("I saw <command-name>/quoted</command-name>")),
            row(
                "user",
                json!([{"type":"tool_result","content":"cat .claude/skills/output/SKILL.md"}]),
            ),
        ];
        let want = [("edited", false), ("pdf", true), ("read", true), ("typed", true)];
        assert_eq!(found(Client::Claude, &rows), want.map(|(n, u)| (n.to_owned(), u)));
        let mut last = row("assistant", json!([]));
        last["attributionSkill"] = "docs:write".into();
        assert_eq!(found(Client::Claude, &[last]), [("docs:write".to_owned(), true)]);
    }
}
