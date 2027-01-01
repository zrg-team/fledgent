//! What a tool call does, in the few kinds the screen knows.
use crate::{
    asks::Asks,
    model::Act,
    text::{file, short, LONG},
    track::Asked,
};
use fledgent_scan::lenient::Str;
use serde::Deserialize;
use serde_json::Value;

#[derive(Deserialize, Default)]
pub struct Input<'a> {
    #[serde(borrow, default)]
    pub command: Str<'a>,
    #[serde(borrow, default)]
    pub cmd: Str<'a>,
    #[serde(borrow, default)]
    pub description: Str<'a>,
    #[serde(borrow, default)]
    pub file_path: Str<'a>,
    #[serde(borrow, default, rename = "filePath")]
    pub file_path_camel: Str<'a>,
    #[serde(borrow, default)]
    pub notebook_path: Str<'a>,
    #[serde(borrow, default)]
    pub path: Str<'a>,
    #[serde(borrow, default)]
    pub pattern: Str<'a>,
    #[serde(borrow, default)]
    pub query: Str<'a>,
    #[serde(borrow, default)]
    pub url: Str<'a>,
    #[serde(borrow, default)]
    pub skill: Str<'a>,
    #[serde(borrow, default)]
    pub name: Str<'a>,
    #[serde(borrow, default)]
    pub prompt: Str<'a>,
    #[serde(borrow, default)]
    pub reason: Str<'a>,
    #[serde(borrow, default)]
    pub cron: Str<'a>,
    #[serde(borrow, default)]
    pub id: Str<'a>,
    /// What a tool that asks the user wants to know. Each client has other names in it.
    #[serde(default)]
    pub questions: Value,
    #[serde(borrow, default)]
    pub plan: Str<'a>,
}

/// Enough of a command to find the names of its programs in it.
pub const SCRIPT: usize = 20_000;

/// The kind of a call, a label without secrets, and what its result will not repeat.
pub fn describe(tool: &str, input: &Input, root: &str) -> (Act, String, Asked) {
    let text = |s: &Str| s.get().map(|s| short(s, LONG));
    let command = text(&input.command).or(text(&input.cmd));
    let title = text(&input.description);
    let path = [&input.file_path, &input.file_path_camel, &input.notebook_path, &input.path];
    let path = path.iter().find_map(|s| s.get()).map(|p| short(&file(p, root), LONG));
    let name = tool.rsplit("__").next().unwrap_or(tool);
    let or = |a: Option<String>, b: Option<String>| a.or(b).unwrap_or_default();
    let low = name.to_lowercase();
    let asks = match &*low {
        "askuserquestion" | "question" | "request_user_input" => Asks::questions(&input.questions),
        "exitplanmode" => Some(Asks::plan(input.plan.get())),
        _ => None,
    };
    let (act, label) = match &*low {
        _ if command.is_some() => (Act::Run, or(title.clone(), command.clone())),
        "read" | "notebookread" | "view" | "view_image" => (Act::Read, or(path, None)),
        "edit" | "write" | "multiedit" | "notebookedit" | "patch" => (Act::Edit, or(path, None)),
        "grep" | "glob" | "ls" | "list" | "toolsearch" | "codesearch" => {
            (Act::Search, or(text(&input.pattern).or(text(&input.query)), path))
        }
        "webfetch" | "fetch" => (Act::Web, or(text(&input.url), None)),
        "websearch" => (Act::Web, or(text(&input.query), None)),
        "agent" | "task" | "spawn_agent" => (Act::Agent, or(title.clone(), text(&input.prompt))),
        "workflow" => (Act::Agent, or(text(&input.name), title.clone())),
        "skill" => (Act::Skill, or(text(&input.skill), text(&input.name))),
        "todowrite" | "taskcreate" | "taskupdate" | "update_plan" | "enterplanmode" => {
            (Act::Plan, String::new())
        }
        "askuserquestion"
        | "exitplanmode"
        | "question"
        | "request_user_input"
        | "request_user_input_async" => {
            let first = asks.as_ref().and_then(Asks::first);
            (Act::Ask, first.map(|s| short(s, LONG)).unwrap_or_default())
        }
        "schedulewakeup" | "croncreate" | "wait" | "write_stdin" | "taskoutput" | "sleep" => {
            (Act::Wait, or(text(&input.reason), None))
        }
        _ => match tool.strip_prefix("mcp__").and_then(|t| t.split_once("__")) {
            Some((server, tool)) => (Act::Mcp, short(&format!("{server} · {tool}"), LONG)),
            None => (Act::Other, short(tool, 60)),
        },
    };
    let title = title.or(text(&input.reason)).or(text(&input.prompt));
    let whole = input.command.get().or(input.cmd.get());
    let script = whole.map(|s| s.chars().take(SCRIPT).collect()).unwrap_or_default();
    let (tool, id) = (name.to_owned(), input.id.owned());
    let cron = text(&input.cron);
    (act, label, Asked { tool, title, command, script, id, asks, cron })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn describes_calls() {
        let says = |tool: &str, json: &str| {
            let (act, label, _) = describe(tool, &serde_json::from_str(json).unwrap(), "/repo");
            (act, label)
        };
        let run = r#"{"command":"npm  test","description":"Run tests"}"#;
        assert_eq!(says("Bash", run), (Act::Run, "Run tests".into()));
        assert_eq!(says("mcp__freehand__bash", r#"{"command":"ls"}"#), (Act::Run, "ls".into()));
        assert_eq!(says("Edit", r#"{"file_path":"/repo/a/b.ts"}"#), (Act::Edit, "a/b.ts".into()));
        assert_eq!(says("Grep", r#"{"pattern":"x","path":"/repo"}"#), (Act::Search, "x".into()));
        assert_eq!(
            says("mcp__github__list_issues", "{}"),
            (Act::Mcp, "github · list_issues".into())
        );
        assert_eq!(says("New", r#"{"command":7}"#), (Act::Other, "New".into()));
        let ask = r#"{"questions":[{"question":"Which\ncolor?","options":[{"label":"Red"}]}]}"#;
        assert_eq!(says("AskUserQuestion", ask), (Act::Ask, "Which color?".into()));
        assert_eq!(says("question", r#"{"questions":"?"}"#), (Act::Ask, String::new()));
        let (.., plan) = describe("ExitPlanMode", &serde_json::from_str("{}").unwrap(), "/repo");
        assert!(plan.asks.is_some_and(|asks| asks.text.is_none()));
    }
}
