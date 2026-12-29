//! Codex: a log for each thread. Its sub-agents are threads as well.
use super::{
    files::{self, Edit, How, Hunk},
    Homes, Own, Step, Tally, Used,
};
use crate::codex;
use aho_corasick::AhoCorasick;
use fledgent_scan::{
    lenient::{Cmd, Num, Obj, Str, When},
    session::Tokens,
};
use serde::Deserialize;
use std::{borrow::Cow, collections::HashMap, path::Path, sync::LazyLock, time::Instant};

/// Sub-agents of sub-agents, and so on.
const DEEP: usize = 3;

pub struct Codex;
impl Own for Codex {
    fn read(&self, t: &mut Tally, homes: &Homes, key: &str, until: Option<Instant>) -> bool {
        let Some(log) = find(&homes.codex, key) else { return true };
        let mut whole = t.log(&log, false, until, line);
        let (mut all, mut next) = (vec![], vec![key.to_owned()]);
        for _ in 0..DEEP {
            next = next.iter().flat_map(|id| codex::children(&homes.codex, id)).collect();
            all.extend(next.iter().cloned());
        }
        t.helpers(all.len());
        for log in all.iter().filter_map(|id| find(&homes.codex, id)) {
            whole = t.log(&log, true, until, line) && whole;
        }
        whole
    }
}
/// It compresses a log after a while, and its database still has the old name.
fn find(home: &Path, id: &str) -> Option<std::path::PathBuf> {
    let log = codex::log(home, id)?;
    let packed = log.with_extension("jsonl.zst");
    [log, packed].into_iter().find(|p| p.is_file())
}

#[derive(Deserialize)]
struct Line<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(default)]
    timestamp: When,
    #[serde(borrow, default)]
    payload: Obj<Payload<'a>>,
}
#[derive(Deserialize)]
struct Payload<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    model: Str<'a>,
    #[serde(borrow, default)]
    call_id: Str<'a>,
    #[serde(default)]
    info: Obj<Info>,
    #[serde(borrow, default)]
    item: Obj<Item<'a>>,
    /// Of an older version, which has no items.
    #[serde(borrow, default)]
    changes: Obj<HashMap<Cow<'a, str>, Obj<Change<'a>>>>,
    #[serde(default)]
    exit_code: Num,
    #[serde(default)]
    command: Cmd,
}
#[derive(Deserialize)]
struct Info {
    #[serde(default)]
    total_token_usage: Obj<Use>,
    #[serde(default)]
    last_token_usage: Obj<Use>,
}
#[derive(Deserialize, Default)]
struct Use {
    #[serde(default)]
    input_tokens: Num,
    #[serde(default)]
    cached_input_tokens: Num,
    #[serde(default)]
    cache_write_input_tokens: Num,
    #[serde(default)]
    output_tokens: Num,
    #[serde(default)]
    reasoning_output_tokens: Num,
}
impl Use {
    fn tokens(&self) -> Tokens {
        let total = self.input_tokens.count();
        let read = total.min(self.cached_input_tokens.count());
        let write = (total - read).min(self.cache_write_input_tokens.count());
        let input = total - read - write;
        Tokens { input, output: self.output_tokens.count(), read, write, long: 0 }
    }
}
#[derive(Deserialize)]
struct Item<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    id: Str<'a>,
    #[serde(borrow, default)]
    status: Str<'a>,
    #[serde(default)]
    command: Cmd,
    #[serde(default)]
    exit_code: Num,
    #[serde(borrow, default)]
    changes: Obj<HashMap<Cow<'a, str>, Obj<Change<'a>>>>,
}
#[derive(Deserialize)]
struct Change<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    content: Str<'a>,
    #[serde(borrow, default)]
    unified_diff: Str<'a>,
    #[serde(borrow, default)]
    move_path: Str<'a>,
}

fn line(t: &mut Tally, side: bool, line: &[u8]) {
    static MARKS: LazyLock<AhoCorasick> = LazyLock::new(|| {
        AhoCorasick::new([
            "\"task_started\"",
            "\"task_complete\"",
            "\"turn_aborted\"",
            "\"turn_context\"",
            "\"token_count\"",
            "\"user_message\"",
            "\"UserMessage\"",
            "\"reasoning\"",
            "tool_call",
            "\"function_call",
            "\"exec_command_end\"",
            "\"patch_apply_end\"",
            "\"CommandExecution\"",
            "\"FileChange\"",
        ])
        .unwrap()
    });
    // The kind is at the start. Only some lines name it later, inside a long text.
    if !MARKS.is_match(&line[..line.len().min(400)]) {
        return;
    }
    let Ok(Obj(Some(r))) = serde_json::from_slice::<Obj<Line>>(line) else { return };
    let (Some(at), Some(p)) = (r.timestamp.0, r.payload.0) else { return };
    if r.kind.is("turn_context") {
        if let Some(model) = p.model.owned() {
            t.remember(model);
        }
        return;
    }
    let id = p.call_id.get().unwrap_or_default();
    match p.kind.get().unwrap_or_default() {
        "task_started" if !side => t.works(at),
        "task_complete" | "turn_aborted" if !side => t.rests(at),
        "user_message" => t.asked(at, side),
        "reasoning" if r.kind.is("response_item") => t.thinks(),
        "token_count" => {
            let Some(info) = p.info.0 else { return };
            // The same counters are written again when only the limits are new.
            let total = info.total_token_usage.0.unwrap_or_default().tokens();
            let last = info.last_token_usage.0.unwrap_or_default();
            let (tokens, thought) = (last.tokens(), Some(last.reasoning_output_tokens.count()));
            let model = t.noted().to_owned();
            let id = (t.place().to_owned(), total.key());
            t.used(id, side, &model, Used { tokens, thought, usd: None, factor: 1.0 });
        }
        "function_call" | "custom_tool_call" => {
            if !side {
                t.tick(at);
            }
            t.begins(id, Step { at, side, ..Default::default() });
        }
        "function_call_output" | "custom_tool_call_output" => {
            if !side {
                t.tick(at);
            }
            t.ends(id, at, false);
        }
        "exec_command_end" => {
            let failed = p.exit_code.0.is_some_and(|n| n != 0.0);
            t.ran(&p.command.0.unwrap_or_default(), at, failed);
        }
        "patch_apply_end" => changes(t, at, p.changes.0),
        "item_completed" => {
            let Some(item) = p.item.0 else { return };
            let failed = item.status.is("failed") || item.exit_code.0.is_some_and(|n| n != 0.0);
            match item.kind.get().unwrap_or_default() {
                "UserMessage" => t.asked(at, side),
                "CommandExecution" => t.ran(&item.command.0.unwrap_or_default(), at, failed),
                "FileChange" if failed => t.ran("", at, true),
                "FileChange" if t.first(item.id.get()) => changes(t, at, item.changes.0),
                _ => {}
            }
        }
        _ => {}
    }
}
fn changes(t: &mut Tally, at: i64, all: Option<HashMap<Cow<str>, Obj<Change>>>) {
    for (path, change) in all.into_iter().flatten() {
        let Some(change) = change.0 else { continue };
        let edit = |how, hunks| Edit { at, from: None, named: true, how, hunks };
        let whole = |sign: char| {
            let text = change.content.get().unwrap_or_default();
            let text = text.lines().map(|l| format!("{sign}{l}")).collect::<Vec<_>>().join("\n");
            Some(vec![Hunk { at: 1, text }])
        };
        match change.kind.get().unwrap_or_default() {
            "add" => t.changed(&path, edit(How::New, None)),
            "delete" => t.changed(&path, edit(How::Gone, whole('-'))),
            _ => {
                let hunks = files::hunks(change.unified_diff.get().unwrap_or_default());
                if let Some(to) = change.move_path.get() {
                    // The new place has all of it, and the old one nothing.
                    t.changed(to, edit(How::New, None));
                    t.changed(&path, edit(How::Gone, None));
                } else {
                    t.changed(&path, edit(How::Changed, Some(hunks)));
                }
            }
        }
    }
}
