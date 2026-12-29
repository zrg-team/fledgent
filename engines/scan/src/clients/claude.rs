//! Claude Code: ~/.claude/projects/<folder>/<session>.jsonl
use super::Own;
use crate::{
    args::{parse, routed, Args, Exit, Reach},
    lenient::{Content, Flag, Num, Obj, Str, When},
    log::{rows, Log, Marks, Rows},
    session::{is_freehand, utterance, Outcome, Sample, Tokens},
};
use serde::Deserialize;
use serde_json::value::RawValue;

pub struct Claude;
impl Own for Claude {
    fn rows(&self, block: &[u8]) -> Rows {
        static MARKS: Marks = Marks::new(&[
            "\"cwd\"",
            "\"isSidechain\":true",
            "\"type\":\"user\"",
            "\"type\":\"assistant\"",
        ]);
        rows(block, &MARKS, row, fold)
    }
}

#[derive(Deserialize)]
struct Line<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    cwd: Str<'a>,
    #[serde(borrow, default, rename = "sessionId")]
    session: Str<'a>,
    #[serde(default)]
    timestamp: When,
    #[serde(default, rename = "isSidechain")]
    side: Flag,
    #[serde(default, rename = "isMeta")]
    meta: Flag,
    #[serde(borrow, default, rename = "requestId")]
    request: Str<'a>,
    #[serde(borrow, default)]
    uuid: Str<'a>,
    #[serde(default, rename = "costUSD")]
    cost: Num,
    #[serde(default)]
    cost_usd: Num,
    #[serde(borrow, default, rename = "requestedModel")]
    model: Str<'a>,
    #[serde(borrow, default)]
    message: Obj<Message<'a>>,
    #[serde(default, rename = "toolUseResult")]
    result: Obj<Exit>,
}
#[derive(Deserialize, Default)]
struct Message<'a> {
    #[serde(borrow, default)]
    id: Str<'a>,
    #[serde(borrow, default)]
    model: Str<'a>,
    #[serde(borrow, default)]
    content: Content<'a, Block<'a>>,
    #[serde(borrow, default)]
    usage: Obj<Use<'a>>,
    #[serde(default, rename = "costUSD")]
    cost: Num,
}
#[derive(Deserialize, Default)]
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
    #[serde(borrow, default)]
    speed: Str<'a>,
    #[serde(borrow, default)]
    inference_geo: Str<'a>,
}
#[derive(Deserialize, Default)]
struct Creation {
    #[serde(default)]
    ephemeral_1h_input_tokens: Num,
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
    input: Obj<Args<'a>>,
    #[serde(borrow, default)]
    tool_use_id: Str<'a>,
    #[serde(default)]
    is_error: Flag,
    #[serde(borrow, default)]
    content: Option<&'a RawValue>,
}

struct Row {
    talk: bool,
    side: bool,
    cwd: Option<String>,
    session: Option<String>,
    at: Option<i64>,
    texts: Vec<String>,
    calls: Vec<(Option<String>, bool, bool, Reach)>,
    results: Vec<(String, Outcome)>,
    usage: Option<(Option<String>, Sample)>,
}
fn row(line: &[u8]) -> Option<Row> {
    let r: Line = parse(line)?;
    let (user, assistant) = (r.kind.is("user"), r.kind.is("assistant"));
    let mut row = Row {
        talk: user || assistant,
        side: r.side.yes(),
        cwd: r.cwd.owned(),
        session: r.session.owned(),
        at: r.timestamp.0,
        texts: vec![],
        calls: vec![],
        results: vec![],
        usage: None,
    };
    if !row.talk {
        return Some(row);
    }
    let m = r.message.0.unwrap_or_default();
    if assistant {
        let u = m.usage.0.unwrap_or_default();
        let tokens = Tokens {
            input: u.input_tokens.count(),
            output: u.output_tokens.count(),
            read: u.cache_read_input_tokens.count(),
            write: u.cache_creation_input_tokens.count(),
            long: u.cache_creation.0.unwrap_or_default().ephemeral_1h_input_tokens.count(),
        };
        let fast = if u.speed.is("fast") { 2.0 } else { 1.0 };
        let factor = if u.inference_geo.is("us") { fast * 1.1 } else { fast };
        let id = m.id.owned().or(r.request.owned()).or(r.uuid.owned());
        let model = m.model.owned().or(r.model.owned()).unwrap_or_default();
        let usd = [r.cost, m.cost, r.cost_usd].iter().find_map(|n| n.dollars());
        let (at, side) = (row.at, row.side);
        row.usage =
            Some((id, Sample { at, model, tokens, usd, factor, side, ..Default::default() }));
    }
    let own = user && !r.meta.yes();
    let native = r.result.0.and_then(|e| e.ok());
    match m.content {
        Content::Text(s) if own => row.texts.extend(utterance(&s)),
        Content::Blocks(list) => {
            for b in list {
                if own && b.kind.is("text") {
                    row.texts.extend(b.text.get().and_then(utterance));
                } else if assistant && b.kind.is("tool_use") {
                    let name = b.name.get().unwrap_or_default();
                    let freehand = is_freehand("", name);
                    let shell = freehand || matches!(name, "Bash" | "PowerShell");
                    let reach = b.input.0.unwrap_or_default().reach(!name.starts_with("mcp__"));
                    row.calls.push((b.id.owned(), shell, freehand, reach));
                } else if user && b.kind.is("tool_result") {
                    let failed = b.is_error.yes().then_some(false);
                    let passed = (b.is_error.0 == Some(false)).then_some(true);
                    row.results.extend(b.tool_use_id.owned().map(|id| {
                        let native = failed.or(native).or(passed);
                        (id, Outcome { native, routed: failed.or_else(|| routed(b.content)) })
                    }));
                }
            }
        }
        _ => {}
    }
    Some(row)
}
fn fold(log: &mut Log, mut r: Row) {
    if let Some(dir) = &r.cwd {
        log.trail.at(dir);
    }
    if r.side {
        // A file that starts with sub-agent rows is a sub-session. Older versions
        // mixed those rows into the main log, which then is not safe to learn from.
        if r.talk && !log.talked {
            log.child = true;
        }
        log.trail.crossed = true;
        // The cost report still counts what the sub-agent used.
        if let (true, Some((Some(id), sample))) = (log.usage, r.usage) {
            log.talked = true;
            log.session(r.session).meter(&id, sample);
        }
        return;
    }
    if !r.talk {
        return;
    }
    log.talked = true;
    r.calls.iter_mut().for_each(|c| c.3.follow(&mut log.trail));
    log.rows += 1;
    let n = log.rows;
    let s = log.session(r.session);
    s.at = s.at.or(r.at);
    if let Some((id, sample)) = r.usage {
        s.meter(&id.unwrap_or_else(|| format!("{}/{n}", s.id)), sample);
    }
    r.texts.into_iter().for_each(|t| s.say(t));
    for (id, shell, freehand, reach) in r.calls {
        if let (Some(id), true, Some(command)) = (id, shell, reach.command) {
            s.call(id, command, freehand);
        }
    }
    r.results.iter().for_each(|(id, outcome)| s.finish(id, *outcome));
}
