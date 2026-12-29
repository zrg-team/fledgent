//! Claude Code: a log for each session, and one for each of its sub-agents.
use super::{
    commands::{names, only_reads},
    files::{Edit, How, Hunk},
    Homes, Own, Step, Tally, Used,
};
use crate::{
    acts::{describe, Input},
    model::Act,
    view::{agent_logs, archived, claude_log},
};
use aho_corasick::AhoCorasick;
use fledgent_scan::{
    lenient::{Content, Flag, Num, Obj, Str, When},
    session::Tokens,
};
use serde::Deserialize;
use std::{borrow::Cow, sync::LazyLock, time::Instant};

pub struct Claude;
impl Own for Claude {
    fn read(&self, t: &mut Tally, homes: &Homes, key: &str, until: Option<Instant>) -> bool {
        let old = || Some(archived(&homes.archive, key)?.with_extension("jsonl.zst"));
        let Some(log) = claude_log(&homes.claude, key, None).or_else(old) else { return true };
        let agents = agent_logs(&homes.claude, key);
        t.helpers(agents.len());
        let whole = t.log(&log, false, until, line);
        agents.iter().fold(whole, |whole, log| t.log(log, true, until, line) && whole)
    }
}

#[derive(Deserialize)]
struct Line<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(default)]
    timestamp: When,
    #[serde(default, rename = "isMeta")]
    meta: Flag,
    #[serde(default, rename = "isSidechain")]
    side: Flag,
    #[serde(default, rename = "isCompactSummary")]
    summary: Flag,
    #[serde(borrow, default)]
    origin: Obj<Origin<'a>>,
    #[serde(borrow, default)]
    uuid: Str<'a>,
    #[serde(borrow, default)]
    message: Obj<Message<'a>>,
    #[serde(borrow, default, rename = "toolUseResult")]
    result: Obj<Outcome<'a>>,
    #[serde(borrow, default)]
    attachment: Obj<Attachment<'a>>,
}
/// Who has written a message, when it was not the user.
#[derive(Deserialize)]
struct Origin<'a> {
    #[serde(borrow, default)]
    kind: Str<'a>,
}
/// What the user writes while the client works.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Attachment<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    command_mode: Str<'a>,
    #[serde(borrow, default)]
    origin: Obj<Origin<'a>>,
    #[serde(default)]
    is_meta: Flag,
}
#[derive(Deserialize, Default)]
struct Message<'a> {
    #[serde(borrow, default)]
    id: Str<'a>,
    #[serde(borrow, default)]
    model: Str<'a>,
    #[serde(borrow, default)]
    stop_reason: Str<'a>,
    #[serde(borrow, default)]
    content: Content<'a, Block<'a>>,
    #[serde(borrow, default)]
    usage: Obj<Use<'a>>,
}
#[derive(Deserialize)]
struct Use<'a> {
    #[serde(default)]
    input_tokens: Num,
    #[serde(default)]
    output_tokens: Num,
    #[serde(default)]
    cache_read_input_tokens: Num,
    #[serde(default)]
    cache_creation_input_tokens: Num,
    #[serde(default)]
    cache_creation: Obj<Creation>,
    #[serde(default)]
    output_tokens_details: Obj<Parts>,
    #[serde(borrow, default)]
    speed: Str<'a>,
    #[serde(borrow, default)]
    inference_geo: Str<'a>,
}
#[derive(Deserialize)]
struct Creation {
    #[serde(default)]
    ephemeral_1h_input_tokens: Num,
}
#[derive(Deserialize)]
struct Parts {
    #[serde(default)]
    thinking_tokens: Num,
}
#[derive(Deserialize)]
struct Block<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    text: Str<'a>,
    #[serde(borrow, default)]
    id: Str<'a>,
    #[serde(borrow, default)]
    name: Str<'a>,
    #[serde(borrow, default)]
    input: Obj<Input<'a>>,
    #[serde(borrow, default)]
    tool_use_id: Str<'a>,
    #[serde(default)]
    is_error: Flag,
    /// Of a result.
    #[serde(borrow, default)]
    content: Content<'a, Said<'a>>,
}
#[derive(Deserialize)]
struct Said<'a> {
    #[serde(borrow, default)]
    text: Str<'a>,
}
/// What a tool has changed.
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Outcome<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    file_path: Str<'a>,
    #[serde(borrow, default)]
    structured_patch: Content<'a, Patch<'a>>,
    #[serde(borrow, default)]
    bash_edit_diff: Obj<Many<'a>>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Patch<'a> {
    #[serde(default)]
    new_start: Num,
    #[serde(borrow, default)]
    lines: Vec<Cow<'a, str>>,
}
/// The files that a command has changed. Only the first few come with their lines.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Many<'a> {
    #[serde(borrow, default)]
    files: Content<'a, One<'a>>,
    #[serde(borrow, default)]
    changed_files: Vec<Cow<'a, str>>,
    #[serde(borrow, default)]
    created_files: Vec<Cow<'a, str>>,
    #[serde(borrow, default)]
    deleted_files: Vec<Cow<'a, str>>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct One<'a> {
    #[serde(borrow, default)]
    file_path: Str<'a>,
    #[serde(borrow, default)]
    hunks: Content<'a, Patch<'a>>,
}
fn hunks(list: Content<Patch>) -> Vec<Hunk> {
    let Content::Blocks(list) = list else { return vec![] };
    list.into_iter()
        .map(|p| Hunk { at: p.new_start.count() as usize, text: p.lines.join("\n") })
        .collect()
}

fn line(t: &mut Tally, side: bool, line: &[u8]) {
    static MARKS: LazyLock<AhoCorasick> = LazyLock::new(|| {
        AhoCorasick::new(["\"type\":\"assistant\"", "\"type\":\"user\"", "\"queued_command\""])
            .unwrap()
    });
    // Copies of whole requests are most of a log and repeat what the other lines say.
    if line.starts_with(b"{\"type\":\"api-request") || !MARKS.is_match(line) {
        return;
    }
    let Ok(Obj(Some(r))) = serde_json::from_slice::<Obj<Line>>(line) else { return };
    let Some(at) = r.timestamp.0 else { return };
    // Older versions have the sub-agents in the log of the session.
    let side = side || r.side.yes();
    match r.kind.get().unwrap_or_default() {
        "assistant" => assistant(t, side, at, r),
        "user" => user(t, side, at, r),
        "attachment" => {
            let mine = |a: &Attachment| {
                let others = a.origin.0.is_some() || a.is_meta.yes();
                a.kind.is("queued_command") && a.command_mode.is("prompt") && !others
            };
            if r.attachment.0.as_ref().is_some_and(mine) {
                t.asked(at, side);
            }
        }
        _ => {}
    }
}
fn assistant(t: &mut Tally, side: bool, at: i64, r: Line) {
    if !side {
        t.works(at);
    }
    let m = r.message.0.unwrap_or_default();
    if let Some(u) = m.usage.0 {
        let long = u.cache_creation.0.map_or(0, |c| c.ephemeral_1h_input_tokens.count());
        let tokens = Tokens {
            input: u.input_tokens.count(),
            output: u.output_tokens.count(),
            read: u.cache_read_input_tokens.count(),
            write: u.cache_creation_input_tokens.count(),
            long,
        };
        let fast = if u.speed.is("fast") { 2.0 } else { 1.0 };
        let factor = if u.inference_geo.is("us") { fast * 1.1 } else { fast };
        let thought = u.output_tokens_details.0.map(|d| d.thinking_tokens.count());
        let id = m.id.get().or(r.uuid.get()).unwrap_or_default().to_owned();
        let model = m.model.get().unwrap_or_default();
        t.used(id, side, model, Used { tokens, thought, usd: None, factor });
    }
    if let Content::Blocks(list) = m.content {
        for b in list {
            match b.kind.get().unwrap_or_default() {
                "thinking" | "redacted_thinking" => t.thinks(),
                "tool_use" => {
                    let input = b.input.0.unwrap_or_default();
                    let (act, _, asked) = describe(b.name.get().unwrap_or_default(), &input, "");
                    let path = [&input.file_path, &input.notebook_path];
                    let path = path.iter().find_map(|p| p.get()).filter(|_| act == Act::Edit);
                    let id = b.id.get().unwrap_or_default();
                    let (path, asks) = (path.map(str::to_owned), act == Act::Ask);
                    t.begins(id, Step { at, script: asked.script, path, asks, side });
                }
                _ => {}
            }
        }
    }
    if m.stop_reason.is("end_turn") && !side {
        t.rests(at);
    }
}
fn user(t: &mut Tally, side: bool, at: i64, r: Line) {
    let mut said = String::new();
    let mut answered = false;
    match r.message.0.unwrap_or_default().content {
        Content::Text(text) => said = text.into_owned(),
        Content::Blocks(list) => {
            let mut result = r.result.0;
            for b in list {
                if let Some(id) = b.tool_use_id.get() {
                    answered = true;
                    let failed = b.is_error.yes() && !refused(&b.content);
                    if !side {
                        t.tick(at);
                    }
                    let step = t.ends(id, at, failed);
                    if let (Some(step), Some(result), false) = (step, result.take(), failed) {
changes(t, at, step, result);
                    }
                } else if let Some(text) = b.text.get() {
                    said += text;
                }
            }
        }
        Content::None => {}
    }
    let said = said.trim_start();
    if answered || said.is_empty() || side {
        return;
    }
    if said.starts_with("[Request interrupted") {
        return t.rests(at);
    }
    let others = r.origin.0.is_some_and(|o| !o.kind.is("human"));
    // Notices and summaries that the client writes in the name of the user.
    if r.meta.yes() || r.summary.yes() || others || said.starts_with('<') {
        t.works(at);
    } else {
        t.asked(at, side);
    }
}
/// The user said no. That is no failure of the step.
fn refused(content: &Content<Said>) -> bool {
    let no = |text: &str| text.starts_with("The user doesn't want to");
    match content {
        Content::Text(text) => no(text),
        Content::Blocks(list) => list.first().and_then(|b| b.text.get()).is_some_and(no),
        Content::None => false,
    }
}
fn changes(t: &mut Tally, at: i64, step: Step, r: Outcome) {
    let Step { at: from, script, path, .. } = step;
    if let Some(many) = r.bash_edit_diff.0 {
        // What changed while it only looked is the work of others.
        if only_reads(&script) {
            return;
        }
        let mut how = |path: &str, hunks: Option<Vec<Hunk>>| {
            let has = |list: &[Cow<str>]| list.iter().any(|p| p == path);
            let how = match () {
                _ if has(&many.created_files) => How::New,
                _ if has(&many.deleted_files) => How::Gone,
                _ => How::Changed,
            };
            let named = names(&script, path);
t.changed(path, Edit { at, from: Some(from), named, how, hunks });
        };
        let mut told: Vec<String> = Vec::new();
        if let Content::Blocks(list) = many.files {
            for one in list {
                let Some(path) = one.file_path.owned() else { continue };
                how(&path, Some(hunks(one.hunks)));
                told.push(path);
            }
        }
        let rest = many.changed_files.iter().chain(&many.created_files).chain(&many.deleted_files);
        for path in rest {
            if !told.iter().any(|p| p == path) {
                how(path, None);
                told.push(path.to_string());
            }
        }
        return;
    }
    let Some(path) = r.file_path.owned().or(path.clone()).filter(|_| path.is_some()) else { return };
    let how = if r.kind.is("create") { How::New } else { How::Changed };
    let hunks = match r.structured_patch {
        Content::None => None,
        list => Some(hunks(list)),
    };
    t.changed(&path, Edit { at, from: None, named: true, how, hunks });
}
