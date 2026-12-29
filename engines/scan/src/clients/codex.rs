//! Codex: ~/.codex/sessions/<date>/rollout-*.jsonl, compressed to .jsonl.zst after a while.
mod server;

use super::Own;
use crate::{
    args::{parse, routed, Args, Exit, Reach, Text},
    lenient::{Cmd, Content, Num, Obj, Str, When},
    log::{rows, Log, Marks, Rows},
    session::{is_freehand, utterance, Outcome, Sample, Tokens},
};
use serde::{de::IgnoredAny, Deserialize};
use serde_json::value::RawValue;
pub use server::Server;
use std::{borrow::Cow, collections::HashMap};

pub struct Codex;
impl Own for Codex {
    fn rows(&self, block: &[u8]) -> Rows {
        static MARKS: Marks = Marks::new(&[
            "\"session_meta\"",
            "\"turn_context\"",
            "\"token_count\"",
            "\"role\":\"user\"",
            "\"function_call",
            "\"exec_command_end\"",
            "\"CommandExecution\"",
            "\"FileChange\"",
        ]);
        rows(block, &MARKS, row, fold)
    }
    /// What tools answered and shortened histories: most of a large log.
    fn unused(&self) -> &'static [&'static str] {
        &[
            "\"type\":\"compacted\"",
            "\"type\":\"function_call_output\"",
            "\"type\":\"custom_tool_call_output\"",
        ]
    }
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
    #[serde(default)]
    timestamp: When,
    #[serde(borrow, default)]
    id: Str<'a>,
    #[serde(borrow, default)]
    cwd: Str<'a>,
    #[serde(default)]
    source: Obj<Source>,
    #[serde(borrow, default)]
    thread_source: Str<'a>,
    #[serde(borrow, default)]
    model: Str<'a>,
    #[serde(borrow, default)]
    role: Str<'a>,
    #[serde(borrow, default)]
    content: Content<'a, Text<'a>>,
    #[serde(borrow, default)]
    name: Str<'a>,
    #[serde(borrow, default)]
    namespace: Str<'a>,
    #[serde(borrow, default)]
    arguments: Str<'a>,
    #[serde(borrow, default)]
    call_id: Str<'a>,
    #[serde(borrow, default)]
    output: Option<&'a RawValue>,
    #[serde(default)]
    exit_code: Num,
    #[serde(borrow, default)]
    info: Obj<Info<'a>>,
    #[serde(borrow, default)]
    item: Obj<Item<'a>>,
}
#[derive(Deserialize)]
struct Source {
    #[serde(default)]
    subagent: Option<IgnoredAny>,
}
#[derive(Deserialize)]
struct Info<'a> {
    #[serde(default)]
    total_token_usage: Obj<Use>,
    #[serde(default)]
    last_token_usage: Obj<Use>,
    #[serde(borrow, default)]
    model: Str<'a>,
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
    cost_usd: Num,
}
impl Use {
    fn known(&self) -> bool {
        self.input_tokens.0.is_some() || self.output_tokens.0.is_some()
    }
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
    #[serde(default)]
    command: Cmd,
    #[serde(borrow, default)]
    cwd: Str<'a>,
    #[serde(default)]
    exit_code: Num,
    #[serde(borrow, default)]
    changes: Obj<HashMap<Cow<'a, str>, IgnoredAny>>,
}

struct Row {
    at: Option<i64>,
    cwd: Option<String>,
    what: What,
}
enum What {
    Meta { id: Option<String>, child: bool, model: Option<String> },
    Model(Option<String>),
    Say(Vec<String>),
    Call { id: Option<String>, shell: bool, freehand: bool, reach: Reach },
    Done(String, Outcome),
    Ran(Reach, Option<bool>),
    Wrote(Vec<Reach>),
    Tokens { total: Option<Tokens>, last: Tokens, model: Option<String>, usd: Option<f64> },
}
fn row(line: &[u8]) -> Option<Row> {
    let r: Line = parse(line)?;
    let p = r.payload.0?;
    let at = r.timestamp.0.or(p.timestamp.0);
    let mut cwd = None;
    let what = match (r.kind.get()?, p.kind.get().unwrap_or_default()) {
        ("session_meta", _) => {
            cwd = p.cwd.owned();
            let child =
                p.source.0.is_some_and(|s| s.subagent.is_some()) || p.thread_source.is("subagent");
            What::Meta { id: p.id.owned(), child, model: p.model.owned() }
        }
        ("turn_context", _) => {
            cwd = p.cwd.owned();
            What::Model(p.model.owned())
        }
        ("response_item", "message") if p.role.is("user") => {
            let Content::Blocks(list) = p.content else { return None };
            let own = |b: &Text| b.kind.is("input_text") || b.kind.is("text");
            What::Say(
                list.iter().filter(|b| own(b)).filter_map(|b| utterance(b.text.get()?)).collect(),
            )
        }
        ("response_item", "function_call") => {
            let name = p.name.get().unwrap_or_default();
            let space = p.namespace.get().unwrap_or_default();
            let freehand = is_freehand("", name) || is_freehand(space, name);
            let args = parse::<Args>(p.arguments.get()?.as_bytes()).unwrap_or_default();
            What::Call {
                id: p.call_id.owned(),
                shell: freehand || matches!(name, "exec_command" | "shell_command" | "shell"),
                freehand,
                reach: args.reach(space.is_empty() && !name.starts_with("mcp__")),
            }
        }
        ("response_item", "function_call_output") => {
            let outcome = Outcome { native: p.output.and_then(native), routed: routed(p.output) };
            What::Done(p.call_id.owned()?, outcome)
        }
        ("event_msg", "exec_command_end") => {
            let ok = p.exit_code.0.map(|n| n == 0.0);
            What::Done(p.call_id.owned()?, Outcome { native: ok, routed: ok })
        }
        ("event_msg", "item_completed") => {
            let item = p.item.0?;
            match item.kind.get()? {
                "CommandExecution" => {
                    let ok = item.exit_code.0.map(|n| n == 0.0);
                    What::Ran(Reach::ran(item.command.0, item.cwd.owned()), ok)
                }
                "FileChange" => {
                    let files = item.changes.0?.into_keys();
                    What::Wrote(files.map(|f| Reach::file(f.into_owned())).collect())
                }
                _ => return None,
            }
        }
        ("event_msg", "token_count") => {
            let info = p.info.0?;
            let last = info.last_token_usage.0.unwrap_or_default();
            What::Tokens {
                total: info.total_token_usage.0.filter(Use::known).map(|t| t.tokens()),
                usd: last.cost_usd.dollars(),
                last: last.tokens(),
                model: info.model.owned().or(p.model.owned()),
            }
        }
        _ => return None,
    };
    Some(Row { at, cwd, what })
}
/// Shell tools report the exit code in the text that is sent to the model.
fn native(raw: &RawValue) -> Option<bool> {
    let raw = raw.get();
    let head: String = raw.chars().take(700).collect();
    if raw.starts_with("\"{") {
        #[derive(Deserialize)]
        struct Out {
            #[serde(default)]
            metadata: Obj<Exit>,
        }
        let text: String = serde_json::from_str(raw).ok()?;
        return parse::<Out>(text.as_bytes())?.metadata.0?.ok();
    }
    if !raw.starts_with('"') || !head.contains("Process exited with code ") {
        return None;
    }
    let text: String = serde_json::from_str(raw).ok()?;
    let head: String = text.chars().take(500).collect();
    let code = head.split("Output:").next()?.lines().find_map(|l| {
        l.strip_prefix("Process exited with code ")?.trim_end().parse::<i64>().ok()
    })?;
    Some(code == 0)
}
fn fold(log: &mut Log, mut r: Row) {
    if let What::Meta { id, child, model } = r.what {
        let Some(id) = id else { return };
        if log.talked {
            // A fork starts with a copy of its parent, which can include counters. The
            // cost report leaves out those that the parent's own log also has.
            if log.parent.is_none() && log.session(None).id != id {
                log.parent = Some(id);
            }
            return;
        }
        log.talked = true;
        log.child = child;
        if let Some(dir) = &r.cwd {
            log.trail.at(dir);
        }
        log.model = model.unwrap_or_default();
        log.session(Some(id)).at = r.at;
        return;
    }
    if !log.talked {
        log.orphan = true;
        return;
    }
    if let Some(dir) = &r.cwd {
        log.trail.at(dir);
    }
    log.rows += 1;
    let n = log.rows;
    match &mut r.what {
        What::Call { reach, .. } | What::Ran(reach, _) => reach.follow(&mut log.trail),
        What::Wrote(files) => files.iter_mut().for_each(|f| f.follow(&mut log.trail)),
        What::Model(Some(m)) => log.model = m.clone(),
        _ => {}
    }
    let (model, before, side) = (log.model.clone(), log.running, log.child);
    let s = log.session(None);
    s.at = s.at.or(r.at);
    match r.what {
        What::Say(texts) => texts.into_iter().for_each(|t| s.say(t)),
        What::Call { id: Some(id), shell: true, freehand, reach } => {
            if let Some(command) = reach.command {
                s.call(id, command, freehand);
            }
        }
        What::Done(id, outcome) => s.finish(&id, outcome),
        What::Ran(reach, ok) => {
            if let Some(command) = reach.command {
                s.ran(command, ok);
            }
        }
        What::Tokens { total, last, model: named, usd } => {
            let model = named.unwrap_or(model);
            let step = |a: u64, b: u64| a.saturating_sub(b);
            let sample = |tokens| Sample {
                at: r.at,
                model,
                tokens,
                usd,
                factor: 1.0,
                side,
                ..Default::default()
            };
            if let Some(end) = total {
                // Totals only grow, and the same snapshot is often written twice.
                let t = Tokens {
                    input: step(end.input, before.input),
                    output: step(end.output, before.output),
                    read: step(end.read, before.read),
                    write: step(end.write, before.write),
                    long: 0,
                };
                if t.any() {
                    let now = add(before, t);
                    s.meter(&now.key(), sample(t));
                    log.running = now;
                }
            } else {
                let id = format!("{}/{}", r.at.unwrap_or(n as i64), last.key());
                if !s.metered(&id) {
                    s.meter(&id, sample(last));
                    log.running = add(before, last);
                }
            }
        }
        _ => {}
    }
}
fn add(a: Tokens, b: Tokens) -> Tokens {
    Tokens {
        input: a.input + b.input,
        output: a.output + b.output,
        read: a.read + b.read,
        write: a.write + b.write,
        long: 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_command_items() {
        let line = br#"{"timestamp":"2026-12-01T00:00:00Z","ordinal":9,"type":"event_msg","payload":{"type":"item_completed","thread_id":"t","turn_id":"u","item":{"type":"CommandExecution","id":"i","process_id":"1","command":["C:\\Program Files\\PowerShell\\7\\pwsh.exe","-Command","pnpm test"],"cwd":"C:\\repo","parsed_cmd":[{"type":"unknown","cmd":"pnpm test"}],"source":"unified_exec_startup","status":"completed","aggregated_output":"ok","exit_code":0,"duration":{"secs":1,"nanos":2}},"started_at_ms":1,"completed_at_ms":2}}"#;
        let Some(Row { what: What::Ran(reach, ok), .. }) = row(line) else { panic!("not read") };
        assert_eq!((reach.command.as_deref(), ok), (Some("pnpm test"), Some(true)));
    }
}
