//! Claude Code: a file per running program in ~/.claude/sessions, a log per session, and a
//! folder next to that log for its sub-agents and workflows.
mod talk;
mod work;

use super::{Homes, Mark, Of, Own};
use crate::{
    acts::{describe, Input},
    asks::{Asks, AsksKind},
    made::Said,
    model::{Act, Kind, Past, Phase, Schedule, Session, State, Task},
    procs::Proc,
    text::{between, short, LONG},
    track::{millis, modified, Asked, Job, JobKind, Tail, Track},
    trees,
    view::Talk,
    watch::{Found, Start, Watch, SETTLED, TRUST},
    work::Tally,
};
use aho_corasick::AhoCorasick;
use fledgent_clients::Client;
use fledgent_scan::lenient::{Content, Flag, Num, Obj, Str, When};
use memchr::memmem::Finder;
use regex::Regex;
use serde::Deserialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    rc::Rc,
    sync::LazyLock,
    thread,
    time::{Duration, Instant, SystemTime},
};

/// An agent that nothing else accounts for is running while its log grows.
const FRESH: i64 = 30_000;
/// Ended work shown at most for each session.
const PAST: usize = 60;

pub struct Claude;

/// Claude records a bracketed multiline paste with the same ID on both
/// tags. It is a real user turn, unlike the client's XML notifications.
fn prompt(text: &str) -> &str {
    let text = text.trim();
    let Some((id, body)) =
        text.strip_prefix("<pasted_content id=\"").and_then(|s| s.split_once("\">"))
    else {
        return text;
    };
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_')) {
        return text;
    }
    body.strip_suffix("\">")
        .and_then(|s| s.strip_suffix(id))
        .and_then(|s| s.strip_suffix("</pasted_content id=\""))
        .or_else(|| body.strip_suffix("</pasted_content>"))
        .map_or(text, str::trim)
}

#[derive(Deserialize)]
struct Home {
    claude: PathBuf,
    /// Where Fledgent keeps the sessions that it has compressed.
    #[serde(default)]
    archive: PathBuf,
}
impl Own for Claude {
    fn is(&self, p: &Proc) -> bool {
        let first = p.args.get(1).map_or("", String::as_str);
        let helper = p.has("--ant-") || p.has("--type=");
        let other = ["mcp", "daemon", "update", "doctor", "install", "plugin", "auth"];
        (p.name == "claude" || p.is_script("claude-code/cli."))
            && !helper
            && !other.contains(&first)
    }
    fn marks(&self) -> &'static [Mark] {
        &[
            Mark { name: "CLAUDE_CODE_SESSION_ID", key: true, tool: false },
            Mark { name: "CLAUDE_PID", key: false, tool: true },
        ]
    }
    fn is_helper(&self, p: &Proc) -> bool {
        p.has("--ant-")
    }
    fn sessions(&self, w: &mut Watch, at: &Homes, now: i64) -> Result<Vec<Found>, ()> {
        Ok(at.read::<Home>().map(|home| sessions(w, &home.claude, now)).unwrap_or_default())
    }
    /// Old versions do not write down that they run.
    fn unlisted(&self, w: &mut Watch, now: i64) -> Vec<Found> {
        let mine = |p: &Proc| p.client == Some(Client::Claude);
        let list: Vec<(u32, i64, PathBuf)> = w
            .procs
            .all
            .values()
            .filter(|p| mine(p) && !w.clients.contains(&p.pid))
            .filter(|p| w.procs.above(p, mine).is_none())
            .filter_map(|p| Some((p.pid, p.start, p.cwd.clone()?)))
            .collect();
        let mut out = Vec::new();
        for (pid, start, dir) in list {
            w.clients.insert(pid);
            // A new one needs a moment to register.
            if start < now - SETTLED && w.inside(&dir) {
                out.push(session(w, now, pid, start, &dir, None, None, |s| {
                    s.id = format!("claude-{pid}");
                    true
                }));
            }
        }
        out
    }
    fn talks(&self, at: &Homes, of: &[Of]) -> Vec<Vec<Talk>> {
        at.read().map_or(vec![], |home| talk::talks(&home, of))
    }
    fn helpers(&self, at: &Homes, key: &str) -> Vec<Talk> {
        at.read().map_or(vec![], |home| talk::helpers(&home, key))
    }
    fn compact_mark(&self) -> &'static [u8] {
        b"\"isCompactSummary\""
    }
    fn made(&self, said: &mut Said, at: &Homes, key: &str) {
        if let Some(home) = at.read() {
            talk::made(said, &home, key);
        }
    }
    fn work(&self, t: &mut Tally, at: &Homes, key: &str, until: Option<Instant>) -> bool {
        at.read().is_none_or(|home| work::read(t, &home, key, until))
    }
}
/// What is remembered from one look to the next.
#[derive(Default)]
struct Known {
    metas: HashMap<PathBuf, (SystemTime, Meta)>,
    flows: HashMap<PathBuf, Flow>,
}
/// What is the same for all folders: the logs, and the sessions as they were in this round.
#[derive(Default)]
struct Common {
    logs: HashMap<String, (Instant, PathBuf)>,
    round: u64,
    entries: Rc<Vec<Rc<Entry>>>,
    /// What each file said when it was read, and its time and size then.
    said: HashMap<PathBuf, ((SystemTime, u64), Rc<Entry>)>,
}
impl Common {
    /// Windows tells time and size of all files together with their names, so only those are opened
    /// that somebody has written to.
    fn entries(&mut self, home: &Path, round: u64) -> Rc<Vec<Rc<Entry>>> {
        if self.round == round {
            return self.entries.clone();
        }
        let mut before = std::mem::take(&mut self.said);
        let files = fs::read_dir(home.join("sessions")).into_iter().flatten().flatten();
        let list = files.filter_map(|file| {
            let path = file.path();
            path.extension().filter(|e| *e == "json")?;
            let about = file.metadata().ok()?;
            let stamp = (about.modified().ok()?, about.len());
            // Some disks count in steps, and another state can have as many letters.
            let settled = stamp.0.elapsed().is_ok_and(|age| age > Duration::from_secs(1));
            let old = before.remove(&path).filter(|(old, _)| settled && *old == stamp);
            let entry = old.map(|(_, entry)| entry).or_else(|| entry(&path).map(Rc::new))?;
            self.said.insert(path, (stamp, entry.clone()));
            Some(entry)
        });
        self.entries = Rc::new(list.collect());
        self.round = round;
        self.entries.clone()
    }
    /// The log of a session. Its folder is named after the place where it was started.
    fn log(&mut self, projects: &Path, session: &str) -> Option<PathBuf> {
        // The ID becomes a file name, so it must not lead anywhere else.
        if session.is_empty() || !session.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
            return None;
        }
        if let Some((at, path)) = self.logs.get(session) {
            if at.elapsed() < TRUST {
                return Some(path.clone());
            }
        }
        let name = format!("{session}.jsonl");
        let list = fs::read_dir(projects).ok()?.flatten().map(|d| d.path().join(&name));
        // A session that moved to a worktree can have a copy in each folder.
        let path = list.filter(|p| p.is_file()).max_by_key(|p| modified(p))?;
        self.logs.insert(session.to_owned(), (Instant::now(), path.clone()));
        Some(path)
    }
}
impl Known {
    fn meta(&mut self, log: &Path) -> Option<Meta> {
        let about = fs::metadata(log.with_extension("meta.json")).ok()?;
        self.meta_of(log, about.modified().ok()?)
    }
    /// The same when it is known when that file was written.
    fn meta_of(&mut self, log: &Path, at: SystemTime) -> Option<Meta> {
        let path = log.with_extension("meta.json");
        if let Some((known, meta)) = self.metas.get(&path) {
            if *known == at {
                return Some(meta.clone());
            }
        }
        let meta: Meta = serde_json::from_slice(&fs::read(&path).ok()?).ok()?;
        self.metas.insert(path, (at, meta.clone()));
        Some(meta)
    }
    fn flow(&mut self, dir: &Path, script: &Path, t: &mut Task) -> Vec<(String, Option<String>)> {
        let flow = self.flows.entry(dir.to_owned()).or_insert_with(|| Flow::open(script));
        flow.read(dir);
        flow.report(t)
    }
}
fn known(w: &mut Watch) -> &mut Known {
    w.kept.of()
}

#[derive(Deserialize)]
struct Line<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(default)]
    timestamp: When,
    #[serde(default, rename = "isMeta")]
    meta: Flag,
    #[serde(borrow, default)]
    cwd: Str<'a>,
    #[serde(borrow, default, rename = "gitBranch")]
    branch: Str<'a>,
    #[serde(borrow, default)]
    effort: Str<'a>,
    #[serde(borrow, default)]
    message: Obj<Message<'a>>,
    #[serde(borrow, default, rename = "toolUseResult")]
    result: Obj<Outcome<'a>>,
    #[serde(borrow, default, rename = "lastPrompt")]
    prompt: Str<'a>,
    #[serde(borrow, default, rename = "aiTitle")]
    ai_title: Str<'a>,
    #[serde(borrow, default, rename = "customTitle")]
    title: Str<'a>,
    /// A queued message.
    #[serde(borrow, default)]
    content: Str<'a>,
    #[serde(borrow, default)]
    attachment: Obj<Attachment<'a>>,
    #[serde(borrow, default, rename = "toolUseId")]
    call: Str<'a>,
}
#[derive(Deserialize)]
struct Attachment<'a> {
    #[serde(borrow, default)]
    prompt: Str<'a>,
}
#[derive(Deserialize, Default)]
struct Message<'a> {
    #[serde(borrow, default)]
    model: Str<'a>,
    #[serde(borrow, default)]
    stop_reason: Str<'a>,
    #[serde(borrow, default)]
    content: Content<'a, Block<'a>>,
    #[serde(default)]
    usage: Obj<Use>,
}
#[derive(Deserialize)]
struct Use {
    #[serde(default)]
    input_tokens: Num,
    #[serde(default)]
    cache_read_input_tokens: Num,
    #[serde(default)]
    cache_creation_input_tokens: Num,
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
}
/// The fields of a result that tell about work which goes on.
#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Outcome<'a> {
    #[serde(borrow, default)]
    background_task_id: Str<'a>,
    #[serde(borrow, default)]
    background_output_path: Str<'a>,
    #[serde(borrow, default)]
    status: Str<'a>,
    #[serde(default)]
    is_async: Flag,
    #[serde(borrow, default)]
    agent_id: Str<'a>,
    #[serde(borrow, default)]
    task_id: Str<'a>,
    #[serde(borrow, default)]
    run_id: Str<'a>,
    #[serde(borrow, default)]
    workflow_name: Str<'a>,
    #[serde(borrow, default)]
    summary: Str<'a>,
    #[serde(borrow, default)]
    transcript_dir: Str<'a>,
    #[serde(borrow, default)]
    script_path: Str<'a>,
    #[serde(default)]
    timeout_ms: Num,
    #[serde(default)]
    persistent: Flag,
    #[serde(default)]
    scheduled_for: When,
    #[serde(borrow, default)]
    human_schedule: Str<'a>,
    #[serde(default)]
    next_fire_at: When,
    #[serde(default)]
    recurring: Flag,
    #[serde(default)]
    max_age_ms: Num,
    #[serde(borrow, default)]
    id: Str<'a>,
    /// Named this way by the tool that stops a task.
    #[serde(borrow, default, rename = "task_id")]
    stopped: Str<'a>,
}

fn fold(t: &mut Track, line: &[u8], root: &str) {
    static MARKS: LazyLock<AhoCorasick> = LazyLock::new(|| {
        AhoCorasick::new([
            "\"type\":\"assistant\"",
            "\"type\":\"user\"",
            "\"type\":\"last-prompt\"",
            "\"type\":\"ai-title\"",
            "\"type\":\"custom-title\"",
            "\"type\":\"call-started\"",
            "<task-notification>",
        ])
        .unwrap()
    });
    // Copies of whole requests are most of a log and repeat what the other lines say.
    if line.starts_with(b"{\"type\":\"api-request") || !MARKS.is_match(line) {
        return;
    }
    let Ok(Obj(Some(r))) = serde_json::from_slice::<Obj<Line>>(line) else { return };
    let at = r.timestamp.0;
    match r.kind.get().unwrap_or_default() {
        "assistant" => assistant(t, r, root),
        "user" => user(t, r),
        "last-prompt" => t.ask(r.prompt.get().unwrap_or_default()),
        "custom-title" => {
            t.title = r.title.get().map(|s| short(s, LONG)).or(t.title.take());
            t.named = true;
        }
        "ai-title" if !t.named => {
            t.title = r.ai_title.get().map(|s| short(s, LONG)).or(t.title.take());
        }
        // A call can wait for permission before it starts.
        "call-started" => {
            let id = r.call.get().unwrap_or_default();
            if let (Some(at), Some(call)) = (at, t.calls.iter_mut().find(|c| c.id == id)) {
                call.step.at = at;
            }
        }
        "queue-operation" => notices(t, r.content.get().unwrap_or_default(), at.unwrap_or(t.last)),
        "attachment" => {
            let said = r.attachment.0.as_ref().and_then(|a| a.prompt.get()).unwrap_or_default();
            notices(t, said, at.unwrap_or(t.last))
        }
        _ => {}
    }
}
fn place(t: &mut Track, r: &Line) {
    t.cwd = r.cwd.owned().or(t.cwd.take());
    // Outside a repository it writes HEAD.
    t.branch = r.branch.owned().filter(|b| b != "HEAD").or(t.branch.take());
}
fn assistant(t: &mut Track, r: Line, root: &str) {
    place(t, &r);
    let at = r.timestamp.0.unwrap_or(t.last);
    t.beat(r.timestamp.0);
    let m = r.message.0.unwrap_or_default();
    // Messages that the client writes itself have a model in angle brackets.
    t.model = m.model.owned().filter(|m| !m.starts_with('<')).or(t.model.take());
    t.effort = r.effort.owned().or(t.effort.take());
    if let Some(u) = m.usage.0 {
        let used = [u.input_tokens, u.cache_read_input_tokens, u.cache_creation_input_tokens];
        let used = used.iter().map(|n| n.count()).sum();
        t.context = if used > 0 { used } else { t.context };
    }
    if t.turn.is_none_or(|(on, _)| !on) {
        t.turn = Some((true, at));
    }
    if let Content::Blocks(list) = m.content {
        for b in list.iter().filter(|b| b.kind.is("tool_use")) {
            let name = b.name.get().unwrap_or_default();
            let input = b.input.0.as_ref();
            let (act, label, asked) = describe(name, input.unwrap_or(&Input::default()), root);
            t.begin(b.id.owned().unwrap_or_default(), act, label, at, asked);
        }
    }
    if m.stop_reason.is("end_turn") {
        t.settle(at);
        t.turn = Some((false, at));
    }
}
fn user(t: &mut Track, r: Line) {
    place(t, &r);
    let at = r.timestamp.0.unwrap_or(t.last);
    let mut said = String::new();
    let mut answered = false;
    match r.message.0.unwrap_or_default().content {
        Content::Text(s) => said = s.into_owned(),
        Content::Blocks(list) => {
            let mut result = r.result.0;
            for b in &list {
                if let Some(id) = b.tool_use_id.get() {
                    answered = true;
                    let call = t.finish(id, at, b.is_error.yes());
                    if let (Some(call), Some(result)) = (call, result.take()) {
                        keep_going(t, id, at.min(call.step.at), call.what, result);
                    }
                } else if let Some(s) = b.text.get() {
                    said += s;
                }
            }
        }
        Content::None => {}
    }
    if said.contains("<task-notification>") {
        notices(t, &said, at);
    }
    if answered {
        t.beat(r.timestamp.0);
    } else if !said.is_empty() && !r.meta.yes() {
        t.beat(r.timestamp.0);
        t.settle(at);
        let said = prompt(&said);
        let stopped = said.starts_with("[Request interrupted");
        t.turn = Some((!stopped, at));
        t.ask(said);
    }
}
/// Remembers work that outlives its call.
fn keep_going(t: &mut Track, call: &str, at: i64, asked: Asked, r: Outcome) {
    let text = |s: &Str| s.get().map(|s| short(s, LONG));
    let title = asked.title.clone().or(asked.command.clone()).unwrap_or_default();
    let mut job = Job {
        id: String::new(),
        what: JobKind::Command,
        title,
        detail: asked.title.as_ref().and(asked.command.clone()),
        at,
        until: None,
        output: r.background_output_path.owned(),
        call: call.to_owned(),
        script: asked.script,
    };
    if let Some(id) = r.stopped.get() {
        return t.end(id, at, false);
    } else if asked.tool == "CronDelete" {
        return t.end(asked.id.as_deref().unwrap_or_default(), at, false);
    } else if let Some(id) = r.background_task_id.get() {
        job.id = id.to_owned();
    } else if let (Some(id), Some(run)) = (r.task_id.get(), r.run_id.get()) {
        job.id = id.to_owned();
        job.title = text(&r.workflow_name).unwrap_or(job.title);
        job.detail = text(&r.summary);
        let owned = |s: &Str| s.owned().unwrap_or_default();
        let (dir, script) = (owned(&r.transcript_dir), owned(&r.script_path));
        job.what = JobKind::Workflow { run: run.to_owned(), dir, script };
    } else if let (Some(id), true) = (r.task_id.get(), asked.tool == "Monitor") {
        job.id = id.to_owned();
        job.what = JobKind::Monitor;
        let limit = r.timeout_ms.count() as i64;
        job.until = (!r.persistent.yes() && limit > 0).then_some(at + limit);
    } else if let (Some(id), true) =
        (r.agent_id.get(), r.is_async.yes() || r.status.is("async_launched"))
    {
        job.id = id.to_owned();
        job.what = JobKind::Agent;
    } else if let Some(due) = r.scheduled_for.0 {
        // Only the newest wake-up counts.
        job.id = "wakeup".to_owned();
        t.renew("wakeup");
        job.what = JobKind::Timer;
        job.until = Some(due);
    } else if let (Some(id), Some(when)) = (r.id.get(), r.human_schedule.get()) {
        job.id = id.to_owned();
        let recurring = r.recurring.0.unwrap_or(true);
        let first = r.next_fire_at.0;
        let age = r.max_age_ms.count() as i64;
        let expires = (age > 0).then(|| at.saturating_add(age));
        job.until = if recurring { expires } else { first.or(expires) };
        job.what = JobKind::Schedule(Schedule { cron: asked.cron, recurring, first, expires });
        job.detail = Some(short(when, LONG));
    } else {
        return;
    }
    t.renew(&job.id);
    t.jobs.push(job);
}
/// A background task that ended is announced in the log, sometimes more than once.
fn notices(t: &mut Track, text: &str, at: i64) {
    for part in text.split("<task-notification>").skip(1) {
        let part = part.split("</task-notification>").next().unwrap_or(part);
        // Monitors also report events. Only an end has a status.
        let status = between(part, "<status>", "</status>").filter(|s| *s != "running");
        if let (Some(s), Some(id)) = (status, between(part, "<task-id>", "</task-id>")) {
            t.end(id, at, s == "failed");
        }
    }
}

/// ~/.claude/sessions/<pid>.json
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    pid: u32,
    session_id: String,
    cwd: PathBuf,
    #[serde(default)]
    started_at: i64,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    status: Option<String>,
    /// What for, when it waits.
    #[serde(default)]
    waiting_for: Option<String>,
    #[serde(default)]
    status_updated_at: Option<i64>,
    #[serde(default)]
    entrypoint: Option<String>,
}
/// The client writes this file anew whenever its state changes, and for a moment it is empty or
/// locked. Without another try its session would be gone from the list just then.
fn entry(file: &Path) -> Option<Entry> {
    entry_after(file, || thread::sleep(Duration::from_millis(3)))
}
fn entry_after(file: &Path, mut wait: impl FnMut()) -> Option<Entry> {
    for n in 0..8 {
        if let Some(e) = fs::read(file).ok().and_then(|b| serde_json::from_slice(&b).ok()) {
            return Some(e);
        }
        // One that stays broken is from a client that crashed.
        let age = fs::metadata(file).ok()?.modified().ok()?.elapsed().unwrap_or_default();
        if n > 1 && age > Duration::from_secs(5) {
            break;
        }
        wait();
    }
    None
}
/// Next to the log of a sub-agent.
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
struct Meta {
    agent_type: Option<String>,
    description: Option<String>,
    tool_use_id: Option<String>,
    model: Option<String>,
    finished: bool,
}

/// The folder that a line of a log was written in.
fn dir(line: &[u8]) -> Option<PathBuf> {
    #[derive(Deserialize)]
    struct At<'a> {
        #[serde(borrow, default)]
        cwd: Str<'a>,
    }
    static CWD: LazyLock<Finder> = LazyLock::new(|| Finder::new(b"\"cwd\""));
    CWD.find(line)?;
    serde_json::from_slice::<Obj<At>>(line).ok()?.0?.cwd.owned().map(PathBuf::from)
}
fn sessions(w: &mut Watch, home: &Path, now: i64) -> Vec<Found> {
    let mut list = Vec::new();
    let round = w.round;
    let entries = w.shared.of::<Common>().entries(home, round);
    for entry in entries.iter() {
        // The file of a program that crashed stays behind, and its number can be used again.
        let started = |p: &Proc| p.start <= entry.started_at + 5000;
        let Some(start) = w.procs.all.get(&entry.pid).filter(|p| started(p)).map(|p| p.start)
        else {
            continue;
        };
        let log = match w.everywhere {
            true => None,
            false => w.shared.of::<Common>().log(&home.join("projects"), &entry.session_id),
        };
        // A session can move to a worktree after it started.
        let dirs = [log.as_ref().and_then(|p| w.dirs.of(p, round, dir)), Some(entry.cwd.clone())];
        let Some(dir) = dirs.into_iter().flatten().find(|d| w.inside(d)) else {
            // Its programs are not strays of this folder.
            w.clients.insert(entry.pid);
            continue;
        };
        list.push((entry, start, log, dir));
    }
    w.ahead(list.iter().filter_map(|(_, _, log, _)| log.as_ref()).collect(), fold);
    let mut out = Vec::new();
    for (entry, start, log, dir) in list {
        let track = log.as_ref().and_then(|p| w.follow(p, None, fold));
        out.push(session(w, now, entry.pid, start, &dir, log, track, |s| {
            s.id = format!("claude-{}", entry.pid);
            s.key = Some(entry.session_id.clone());
            s.name = entry.name.clone();
            s.started = if entry.started_at > 0 { entry.started_at } else { start };
            s.state = match entry.status.as_deref() {
                Some("busy" | "running") => State::Working,
                Some("idle") => State::Idle,
                Some("waiting" | "blocked") => State::Waiting,
                _ => s.state,
            };
            s.since = entry.status_updated_at.unwrap_or(s.since);
            // Of several calls at once another one can be first. It names a plan like a permission.
            let permit = entry.waiting_for.as_deref().is_some_and(|what| what != "input needed");
            s.asks.take_if(|asks| permit && asks.kind == AsksKind::Question);
            // Older versions do not say how they were started.
            s.closes = entry.entrypoint.as_deref().is_none_or(|e| e == "cli");
            // A dialog of its own is not about a call.
            entry.waiting_for.as_deref() != Some("dialog open")
        }));
    }
    out
}
#[allow(clippy::too_many_arguments)]
fn session(
    w: &mut Watch,
    now: i64,
    pid: u32,
    start: i64,
    dir: &Path,
    log: Option<PathBuf>,
    track: Option<Track>,
    known: impl FnOnce(&mut Session) -> bool,
) -> Found {
    let mut s = Session { pid: Some(pid), ..w.at(Client::Claude, dir) };
    s.started = start;
    s.since = start;
    let mut jobs = Vec::new();
    let mut commands = None;
    if let (Some(log), Some(t)) = (log, track) {
        commands = Some(t.calls.iter().map(|c| c.what.script.clone()).collect::<Vec<_>>());
        w.describe(&mut s, &t, now);
        s.prompt = t.prompt.clone();
        s.title = t.title.clone();
        let folder = log.with_extension("");
        jobs = running(w, &t, &folder, start, now, &mut s.tasks);
        s.past = past(w, &t, &folder, &s.tasks);
        w.keep(log, t);
    }
    let of_call = known(&mut s);
    // Older versions do not say that they wait, but an open question does.
    let asks = s.doing.as_ref().is_some_and(|d| d.act == Act::Ask);
    if asks && s.state == State::Working {
        s.state = State::Waiting;
    }
    if s.state != State::Waiting {
        s.asks = None;
    } else if s.asks.is_none() {
        // Of several calls nobody can tell here which one it is about.
        let one = commands.filter(|list| list.len() == 1).and_then(|mut list| list.pop());
        let text = one.filter(|command| of_call && !command.is_empty());
        let id = s.since.to_string();
        s.asks = Some(Asks { id, text, ..Asks::new(AsksKind::Approval) });
    }
    Found { session: s, jobs }
}

/// Everything a session started that has not ended: background tasks, workflows and sub-agents.
fn running(
    w: &mut Watch,
    main: &Track,
    folder: &Path,
    start: i64,
    now: i64,
    out: &mut Vec<Task>,
) -> Vec<Start> {
    // Jobs of an earlier program with the same log ended together with it.
    let live = |j: &&Job| j.at >= start - 5000 && j.until.is_none_or(|u| u > now);
    let mut jobs: Vec<Start> = Vec::new();
    let mut flows: Vec<(Job, Option<String>)> = Vec::new();
    // Who waits for which call, and which agents run in the background.
    let mut calls: HashMap<String, Option<String>> = HashMap::new();
    let mut agents: HashMap<String, Option<String>> = HashMap::new();
    let mut note = |t: &Track, owner: Option<String>, w: &mut Watch, out: &mut Vec<Task>| {
        for c in &t.calls {
            calls.insert(c.id.clone(), owner.clone());
            if c.what.script.is_empty() {
                continue;
            }
            jobs.push(Start { task: None, at: c.step.at, script: c.what.script.clone() });
        }
        for j in t.jobs.iter().filter(live) {
            let kind = match j.what {
                JobKind::Agent => {
                    agents.insert(j.id.clone(), owner.clone());
                    calls.insert(j.call.clone(), owner.clone());
                    continue;
                }
                JobKind::Workflow { .. } => {
                    flows.push((j.clone(), owner.clone()));
                    continue;
                }
                JobKind::Command => Kind::Command,
                JobKind::Monitor => Kind::Monitor,
                JobKind::Timer | JobKind::Schedule(_) => Kind::Timer,
            };
            let mut task = Task::new(&j.id, kind, &j.title, j.at);
            task.parent = owner.clone();
            task.detail = j.detail.clone();
            match &j.what {
                JobKind::Timer => task.until = j.until,
                JobKind::Schedule(schedule) => {
                    if !schedule.recurring {
                        task.until = schedule.first;
                    }
                    task.schedule = Some(schedule.clone());
                }
                _ => {}
            }
            task.line = j.output.as_ref().and_then(|p| w.last_line(Path::new(p)));
            task.output = j.output.clone();
            jobs.push(Start { task: Some(j.id.clone()), at: j.at, script: j.script.clone() });
            out.push(task);
        }
        (calls.clone(), agents.clone(), std::mem::take(&mut flows))
    };
    let (mut waits, mut free, mut runs) = note(main, None, w, out);

    let mut rest: Vec<Agent> = candidates(w, &folder.join("subagents"), start);
    loop {
        let mut found = false;
        for (job, owner) in std::mem::take(&mut runs) {
            let JobKind::Workflow { run, dir, script } = &job.what else { continue };
            let dir = if dir.is_empty() {
                folder.join("subagents").join("workflows").join(run)
            } else {
                PathBuf::from(dir)
            };
            let mut task = Task::new(&job.id, Kind::Workflow, &job.title, job.at);
            task.parent = owner;
            task.detail = job.detail.clone();
            let live = known(w).flow(&dir, Path::new(script), &mut task);
            out.push(task);
            for (id, label) in live {
                let path = dir.join(format!("agent-{id}.jsonl"));
                let meta = known(w).meta(&path).unwrap_or_default();
                let mut agent = Agent { id, path, meta, resumed: false };
                agent.meta.description = label.or(agent.meta.description);
                if let Some((task, track)) = agent.task(w, now) {
                    let (id, path) = (task.id.clone(), agent.path);
                    out.push(Task { parent: Some(job.id.clone()), ..task });
                    let (a, b, c) = note(&track, Some(id), w, out);
                    (waits, free) = (a, b);
                    runs.extend(c);
                    w.keep(path, track);
                    found = true;
                }
            }
        }
        let mut later = Vec::new();
        for agent in rest {
            let call = agent.meta.tool_use_id.as_ref().and_then(|c| waits.get(c));
            let owner = call.or_else(|| free.get(&agent.id)).cloned();
            if owner.is_none() && !agent.fresh(now) {
                later.push(agent);
                continue;
            }
            let Some((task, track)) = agent.task(w, now) else { continue };
            let id = task.id.clone();
            out.push(Task { parent: owner.flatten(), ..task });
            let (a, b, c) = note(&track, Some(id), w, out);
            (waits, free) = (a, b);
            runs.extend(c);
            w.keep(agent.path, track);
            found = true;
        }
        rest = later;
        if !found {
            break;
        }
    }
    jobs
}
/// Sub-agents and background work of a session that have ended, newest first.
fn past(w: &mut Watch, main: &Track, folder: &Path, tasks: &[Task]) -> Vec<Past> {
    let mut out = Vec::new();
    let mut dirs = vec![(None, folder.join("subagents"))];
    let ended = main.over.iter().map(|(job, at, failed)| (job, Some((*at, *failed))));
    for (job, end) in main.jobs.iter().map(|j| (j, None)).chain(ended) {
        let kind = match &job.what {
            JobKind::Command => Kind::Command,
            JobKind::Monitor => Kind::Monitor,
            JobKind::Workflow { run, dir, .. } => {
                let usual = folder.join("subagents").join("workflows").join(run);
                let dir = if dir.is_empty() { usual } else { dir.into() };
                dirs.push((Some(job.id.clone()), dir));
                Kind::Workflow
            }
            // Sub-agents have a log, and a timer leaves nothing to read.
            JobKind::Agent | JobKind::Timer | JobKind::Schedule(_) => continue,
        };
        let Some((at, failed)) = end else { continue };
        let mut one = Past::new(job.id.clone(), kind, job.title.clone(), job.at, at);
        one.detail = job.detail.clone();
        one.failed = failed;
        one.output = job.output.clone().filter(|p| Path::new(p).is_file());
        out.push(one);
    }
    for (parent, dir) in dirs {
        for log in logs(&dir) {
            if tasks.iter().any(|t| t.id == log.id) {
                continue;
            }
            let at = log.written;
            let since = log.made.map_or(at, |made| made.min(at));
            let meta = log.meta(w);
            let title = meta.description.map(|d| short(&d, LONG)).unwrap_or_default();
            let mut one = Past::new(log.id, Kind::Agent, title, since, at);
            one.detail = meta.agent_type.filter(|k| k != "workflow-subagent");
            one.parent = parent.clone();
            out.push(one);
        }
    }
    out.sort_by(|a, b| (b.ended, &a.id).cmp(&(a.ended, &b.id)));
    out.truncate(PAST);
    out
}
struct Agent {
    id: String,
    path: PathBuf,
    meta: Meta,
    /// Finished once, but its log went on after that.
    resumed: bool,
}
impl Agent {
    fn fresh(&self, now: i64) -> bool {
        (self.resumed || !self.meta.finished) && now - modified(&self.path) < FRESH
    }
    fn task(&self, w: &mut Watch, now: i64) -> Option<(Task, Track)> {
        let t = w.follow(&self.path, None, fold)?;
        let title = self.meta.description.as_deref().map(|d| short(d, LONG));
        let title = title.or(t.prompt.clone()).unwrap_or_default();
        let mut task = Task::new(&self.id, Kind::Agent, title, t.first.unwrap_or(now));
        task.detail = self.meta.agent_type.clone().filter(|k| k != "workflow-subagent");
        task.model = t.model.clone().or(self.meta.model.clone());
        task.context = t.context;
        task.doing = t.doing();
        task.steps = t.steps();
        task.beat = t.pulse(now);
        task.tree = t.cwd.as_ref().and_then(|d| trees::holds(&w.trees, Path::new(d), &w.real));
        Some((task, t))
    }
}
/// The log of a sub-agent as its folder lists it. A session can have hundreds of them, and to open
/// each one only for its times takes longer than all the rest.
struct Log {
    id: String,
    path: PathBuf,
    /// Milliseconds since 1970. For a log that a program has open it can be an older time.
    written: i64,
    made: Option<i64>,
    /// When the file about it was written.
    about: Option<SystemTime>,
}
impl Log {
    fn meta(&self, w: &mut Watch) -> Meta {
        self.about.and_then(|at| known(w).meta_of(&self.path, at)).unwrap_or_default()
    }
}
fn logs(dir: &Path) -> Vec<Log> {
    let mut abouts: HashMap<String, SystemTime> = HashMap::new();
    let mut out = Vec::new();
    for file in fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = file.file_name();
        let Some(name) = name.to_str().and_then(|n| n.strip_prefix("agent-")) else { continue };
        let of = || file.metadata().ok();
        if let Some(id) = name.strip_suffix(".meta.json") {
            abouts.extend(of().and_then(|m| Some((id.to_owned(), m.modified().ok()?))));
        } else if let Some(id) = name.strip_suffix(".jsonl") {
            let Some(m) = of() else { continue };
            let written = m.modified().map_or(0, millis);
            let made = m.created().ok().map(millis);
            out.push(Log { id: id.to_owned(), path: file.path(), written, made, about: None });
        }
    }
    for log in &mut out {
        log.about = abouts.remove(&log.id);
    }
    out
}
/// Sub-agents that can still be running: not marked as finished, and written to by this program.
fn candidates(w: &mut Watch, dir: &Path, start: i64) -> Vec<Agent> {
    let mut out = Vec::new();
    for log in logs(dir) {
        let meta = log.meta(w);
        // One that works can have its log open, and then only the file itself tells the time.
        let written = if meta.finished { log.written } else { modified(&log.path) };
        let resumed = meta.finished && log.about.is_some_and(|at| written > millis(at) + 3000);
        if written >= start && (!meta.finished || resumed) {
            out.push(Agent { id: log.id, path: log.path, meta, resumed });
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

/// The journal of a workflow run.
#[derive(Default)]
struct Flow {
    tail: Tail,
    titles: Vec<String>,
    agents: Vec<Started>,
    done: HashSet<String>,
}
struct Started {
    key: String,
    id: String,
    label: Option<String>,
    phase: Option<String>,
}
#[derive(Deserialize)]
struct Note<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    key: Str<'a>,
    #[serde(borrow, default, rename = "agentId")]
    id: Str<'a>,
    #[serde(borrow, default)]
    label: Str<'a>,
    #[serde(borrow, default)]
    phase: Str<'a>,
}
impl Flow {
    fn open(script: &Path) -> Self {
        let text = fs::read_to_string(script).unwrap_or_default();
        Flow { titles: titles(&text), ..Default::default() }
    }
    fn read(&mut self, dir: &Path) {
        let Flow { tail, agents, done, .. } = self;
        let _ = tail.read(&dir.join("journal.jsonl"), |line| {
            let Ok(Obj(Some(n))) = serde_json::from_slice::<Obj<Note>>(line) else { return };
            let Some(id) = n.id.owned() else { return };
            if n.kind.is("started") {
                let key = n.key.owned().unwrap_or_else(|| id.clone());
                // A second attempt replaces the first.
                agents.retain(|a| a.key != key);
                agents.push(Started { key, id, label: n.label.owned(), phase: n.phase.owned() });
            } else {
                done.insert(id);
            }
        });
    }
    /// Fills in the progress and returns the agents that still work.
    fn report(&self, task: &mut Task) -> Vec<(String, Option<String>)> {
        let live: Vec<_> = self.agents.iter().filter(|a| !self.done.contains(&a.id)).collect();
        task.of = self.agents.len();
        task.done = task.of - live.len();
        let reached =
            self.agents.iter().filter_map(|a| a.phase.as_ref()).filter_map(|p| self.at(p)).max();
        task.phases = (0..self.titles.len())
            .map(|i| {
                let busy =
                    live.iter().any(|a| a.phase.as_ref().and_then(|p| self.at(p)) == Some(i));
                let state = match reached {
                    _ if busy => "now",
                    Some(r) if i < r => "done",
                    // Between two agents a workflow runs its own code.
                    Some(r) if i == r => "now",
                    _ => "next",
                };
                Phase { title: self.titles[i].clone(), state }
            })
            .collect();
        live.into_iter().map(|a| (a.id.clone(), a.label.clone())).collect()
    }
    fn at(&self, phase: &str) -> Option<usize> {
        self.titles.iter().position(|t| t == phase)
    }
}
/// The phases in the header of a workflow script, which is always written out in full.
fn titles(script: &str) -> Vec<String> {
    static TITLE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"\btitle["']?\s*:\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")"#).unwrap()
    });
    let head = script.split("\n}").next().unwrap_or_default();
    let Some(from) = head.find("phases") else { return vec![] };
    TITLE
        .captures_iter(&head[from..])
        .filter_map(|c| c.get(1).or(c.get(2)))
        .map(|m| short(&m.as_str().replace("\\'", "'"), 60))
        .take(12)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn waits_for_a_state_that_is_being_written() {
        let dir = std::env::temp_dir().join(format!("fl-entry-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("7.json");
        fs::write(&file, "").unwrap();
        // The client is ready with it after the second look.
        let mut looks = 0;
        let found = entry_after(&file, || {
            looks += 1;
            if looks == 2 {
                fs::write(&file, r#"{"pid":7,"sessionId":"s","cwd":"/repo"}"#).unwrap();
            }
        });
        assert_eq!((found.map(|e| e.pid), looks), (Some(7), 2));
        fs::write(&file, "{").unwrap();
        assert!(entry(&file).is_none(), "it does not wait forever");
        fs::remove_dir_all(dir).unwrap();
    }
    fn at(second: u32) -> String {
        format!("2026-12-28T00:00:{second:02}.000Z")
    }
    fn call(id: &str, tool: &str, input: &str, second: u32) -> String {
        format!(
            r#"{{"type":"assistant","timestamp":"{}","cwd":"/repo","gitBranch":"main","effort":"high","message":{{"model":"claude-opus-5-6","stop_reason":"tool_use","usage":{{"input_tokens":2,"cache_read_input_tokens":40}},"content":[{{"type":"tool_use","id":"{id}","name":"{tool}","input":{input}}}]}}}}"#,
            at(second)
        )
    }
    fn result(id: &str, result: &str, second: u32) -> String {
        format!(
            r#"{{"type":"user","timestamp":"{}","message":{{"content":[{{"type":"tool_result","tool_use_id":"{id}","content":"x"}}]}},"toolUseResult":{result}}}"#,
            at(second)
        )
    }
    fn read(lines: &[String]) -> Track {
        let mut t = Track::default();
        lines.iter().for_each(|l| fold(&mut t, l.as_bytes(), "/repo"));
        t
    }
    #[test]
    fn follows_calls_and_background_tasks() {
        let run = r#"{"command":"npm run dev","description":"Start the server"}"#;
        let mut log = vec![
            r#"{"type":"user","timestamp":"2026-12-28T00:00:01Z","message":{"content":"Fix it"}}"#
                .into(),
            call("a", "Bash", run, 2),
            result("a", r#"{"backgroundTaskId":"b1","backgroundOutputPath":"/t/b1.output"}"#, 3),
            call("b", "Read", r#"{"file_path":"/repo/src/a.ts"}"#, 4),
        ];
        let t = read(&log);
        assert_eq!(t.prompt.as_deref(), Some("Fix it"));
        assert_eq!((t.context, t.model.as_deref()), (42, Some("claude-opus-5-6")));
        assert_eq!(t.jobs[0].title, "Start the server");
        assert_eq!(t.jobs[0].detail.as_deref(), Some("npm run dev"));
        let doing = t.doing().unwrap();
        assert_eq!((doing.act, doing.label.as_str()), (Act::Read, "src/a.ts"));
        assert_eq!(t.steps().len(), 2);
        assert_eq!(t.steps()[1].took, Some(1000));
        // The end of the task, first as an event of a monitor that means nothing.
        log.push(r#"{"type":"queue-operation","content":"<task-notification><task-id>b1</task-id><event>line</event></task-notification>"}"#.into());
        assert_eq!(read(&log).jobs.len(), 1);
        log.push(r#"{"type":"queue-operation","content":"<task-notification>\n<task-id>b1</task-id>\n<status>completed</status></task-notification>"}"#.into());
        let t = read(&log);
        assert!(t.jobs.is_empty());
        assert_eq!(t.prompt.as_deref(), Some("Fix it"));
        assert_eq!(t.turn.map(|t| t.0), Some(true));
        log.push(r#"{"type":"assistant","timestamp":"2026-12-28T00:00:09Z","message":{"stop_reason":"end_turn","content":[{"type":"text","text":"Done"}]}}"#.into());
        let t = read(&log);
        assert!(t.doing().is_none());
        assert_eq!(t.turn.map(|t| t.0), Some(false));
    }
    #[test]
    fn knows_every_kind_of_background_work() {
        let t = read(&[
            call("a", "Monitor", r#"{"command":"tail -f x","description":"Watch CI"}"#, 1),
            result("a", r#"{"taskId":"m1","timeoutMs":60000,"persistent":false}"#, 2),
            call("b", "Agent", r#"{"description":"Look around","prompt":"p"}"#, 3),
            result("b", r#"{"isAsync":true,"status":"async_launched","agentId":"a1"}"#, 4),
            call("c", "Workflow", r#"{"script":"x"}"#, 5),
            result(
                "c",
                r#"{"status":"async_launched","taskId":"w1","runId":"wf_1","workflowName":"ship"}"#,
                6,
            ),
            call("d", "ScheduleWakeup", r#"{"delaySeconds":600,"reason":"check CI"}"#, 7),
            result("d", r#"{"scheduledFor":1798420000000}"#, 8),
            call("e", "Bash", r#"{"command":"sleep 99"}"#, 9),
            result("e", r#"{"backgroundTaskId":"b2"}"#, 10),
            call("f", "TaskStop", r#"{"task_id":"b2"}"#, 11),
            result("f", r#"{"message":"ok","task_id":"b2"}"#, 12),
        ]);
        let ids: Vec<_> = t.jobs.iter().map(|j| (j.id.as_str(), j.title.as_str())).collect();
        assert_eq!(
            ids,
            [("m1", "Watch CI"), ("a1", "Look around"), ("w1", "ship"), ("wakeup", "check CI")]
        );
        assert_eq!(t.jobs[3].until, Some(1798420000000));
    }
    #[test]
    fn distinguishes_a_first_call_from_the_end_of_a_schedule() {
        let t = read(&[
            call("a", "CronCreate", r#"{"cron":"*/15 * * * *","prompt":"Check CI"}"#, 1),
            result("a", r#"{"id":"c","humanSchedule":"Every 15 minutes","recurring":true,"nextFireAt":1798834483726.8894,"maxAgeMs":2592000000}"#, 2),
            call("b", "CronCreate", r#"{"cron":"0 9 * * *"}"#, 3),
            result("b", r#"{"id":"once","humanSchedule":"At nine","recurring":false,"nextFireAt":1798834500000}"#, 4),
        ]);
        let JobKind::Schedule(s) = &t.jobs[0].what else { panic!() };
        assert_eq!(s.cron.as_deref(), Some("*/15 * * * *"));
        assert_eq!(s.first, Some(1798834483726));
        assert!(s.recurring);
        assert_eq!(t.jobs[0].until, Some(t.jobs[0].at + 2592000000));
        assert_eq!(t.jobs[1].until, Some(1798834500000));
    }
    #[test]
    fn reads_workflow_progress() {
        let script = "export const meta = {\n  name: 'x',\n  description: 'title: no',\n  phases: [\n    { title: 'Build', detail: 'a: b' },\n    { \"title\": \"Check\" },\n    { title: 'Fix' },\n  ],\n}\nconst y = { title: 'Later' }";
        assert_eq!(titles(script), ["Build", "Check", "Fix"]);
        let dir = std::env::temp_dir().join(format!("fl-flow-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let journal = [
            r#"{"type":"launched"}"#,
            r#"{"type":"started","key":"1","agentId":"a","label":"build:ui","phase":"Build"}"#,
            r#"{"type":"result","key":"1","agentId":"a","result":{"x":1}}"#,
            r#"{"type":"started","key":"2","agentId":"b","label":"check","phase":"Check"}"#,
            r#"{"type":"started","key":"2","agentId":"c","label":"check","phase":"Check"}"#,
        ];
        fs::write(dir.join("journal.jsonl"), journal.join("\n") + "\n").unwrap();
        let mut flow = Flow { titles: titles(script), ..Default::default() };
        flow.read(&dir);
        let mut task = Task::new("w", Kind::Workflow, "x", 0);
        assert_eq!(flow.report(&mut task), [("c".to_owned(), Some("check".to_owned()))]);
        assert_eq!((task.done, task.of), (1, 2));
        let states: Vec<_> = task.phases.iter().map(|p| p.state).collect();
        assert_eq!(states, ["done", "now", "next"]);
        fs::remove_dir_all(dir).unwrap();
    }
}
