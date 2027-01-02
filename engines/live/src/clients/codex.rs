//! Codex: a database of threads, and a log per thread that says when each turn starts and ends.
//! One program, such as the one behind an editor, can hold many threads.
mod talk;
mod work;

use super::{Homes, Mark, Of, Own};
use crate::{
    acts::{describe, Input, SCRIPT},
    asks::Asks,
    made::Said,
    model::{Act, Kind, Past, Session, State, Task},
    procs::Proc,
    text::{file, short, LONG},
    track::{modified, Asked, Tail, Track},
    view::Talk,
    watch::{Found, Watch},
    work::Tally,
};
use aho_corasick::AhoCorasick;
use fledgent_clients::Client;
use fledgent_scan::lenient::{Num, Obj, Str, When};
use regex::Regex;
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use memchr::memmem::find;
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::BTreeSet,
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    rc::Rc,
    sync::LazyLock,
    time::{Instant, SystemTime},
};

/// The start of the current turn is nearly always in the last part of a log.
const NEAR: u64 = 4 << 20;
const FAR: u64 = 128 << 20;
/// Threads shown at most. An editor can keep hundreds of old ones.
const MOST: usize = 40;

pub struct Codex;
#[derive(Deserialize)]
struct Home {
    codex: PathBuf,
}
impl Own for Codex {
    fn is(&self, p: &Proc) -> bool {
        p.name == "codex" || p.is_script("codex/bin/codex.js")
    }
    fn marks(&self) -> &'static [Mark] {
        &[Mark { name: "CODEX_THREAD_ID", key: true, tool: true }]
    }
    fn holds_many(&self) -> bool {
        true
    }
    fn serves(&self, p: &Proc) -> bool {
        p.has("app-server")
    }
    fn is_part(&self, name: &str) -> bool {
        name == "node_repl" || name.starts_with("codex")
    }
    fn sessions(&self, w: &mut Watch, at: &Homes, now: i64) -> Result<Vec<Found>, ()> {
        at.read().map_or(Ok(vec![]), |Home { codex }| sessions(w, &codex, now))
    }
    fn talks(&self, at: &Homes, of: &[Of]) -> Vec<Vec<Talk>> {
        at.read().map_or(vec![], |Home { codex }| talk::talks(&codex, of))
    }
    fn compact_mark(&self) -> &'static [u8] {
        b"\"compacted\""
    }
    fn made(&self, said: &mut Said, at: &Homes, key: &str) {
        if let Some(Home { codex }) = at.read() {
            talk::made(said, &codex, key, 0);
        }
    }
    fn work(&self, t: &mut Tally, at: &Homes, key: &str, until: Option<Instant>) -> bool {
        at.read().is_none_or(|Home { codex }| work::read(t, &codex, key, until))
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
    #[serde(borrow, default)]
    cwd: Str<'a>,
    #[serde(borrow, default)]
    model: Str<'a>,
    #[serde(borrow, default)]
    effort: Str<'a>,
    #[serde(borrow, default)]
    name: Str<'a>,
    #[serde(borrow, default)]
    namespace: Str<'a>,
    #[serde(borrow, default)]
    arguments: Str<'a>,
    #[serde(borrow, default)]
    input: Str<'a>,
    #[serde(borrow, default)]
    call_id: Str<'a>,
    #[serde(default)]
    model_context_window: Num,
    #[serde(default)]
    info: Obj<Info>,
    #[serde(borrow, default)]
    item: Obj<Item<'a>>,
}
/// Something in the conversation.
#[derive(Deserialize)]
struct Item<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    id: Str<'a>,
    /// Asked beside the work, so the thread goes on without an answer.
    #[serde(default)]
    questions: Value,
}
#[derive(Deserialize)]
struct Info {
    #[serde(default)]
    last_token_usage: Obj<Use>,
    #[serde(default)]
    model_context_window: Num,
}
#[derive(Deserialize)]
struct Use {
    #[serde(default)]
    total_tokens: Num,
}
fn fold(t: &mut Track, line: &[u8], root: &str) {
    static MARKS: LazyLock<AhoCorasick> = LazyLock::new(|| {
        AhoCorasick::new([
            "\"task_started\"",
            "\"task_complete\"",
            "\"turn_aborted\"",
            "\"turn_context\"",
            "\"token_count\"",
            "\"item_completed\"",
            "\"user_message\"",
            "tool_call",
            "\"function_call",
        ])
        .unwrap()
    });
    // The kind is at the start. Only some lines name it later, inside a long text.
    let head = &line[..line.len().min(400)];
    if !MARKS.is_match(head) {
        return;
    }
    // Most items repeat what other lines say. Only questions and what the user says are new.
    let item = find(head, b"\"item_completed\"").is_some();
    if item && find(head, b"\"UserMessage\"").is_none() && find(line, b"\"questions\":[").is_none() {
        return;
    }
    let Ok(Obj(Some(r))) = serde_json::from_slice::<Obj<Line>>(line) else { return };
    let (at, Some(p)) = (r.timestamp.0, r.payload.0) else { return };
    let now = at.unwrap_or(t.last);
    if r.kind.is("turn_context") {
        t.cwd = p.cwd.owned().or(t.cwd.take());
        t.model = p.model.owned().or(t.model.take());
        t.effort = p.effort.owned().or(t.effort.take());
        return;
    }
    let window = |n: Num| Some(n.count()).filter(|n| *n > 0);
    match p.kind.get().unwrap_or_default() {
        "user_message" => t.left = None,
        "item_completed" => {
            let Some(item) = p.item.0 else { return };
            if item.kind.is("UserMessage") {
                t.left = None;
            } else if let Some(asks) = Asks::questions(&item.questions) {
                let id = item.id.owned().unwrap_or_default();
                t.left = Some((Asks { id, message: true, ..asks }, now));
            }
        }
        "task_started" => {
            t.settle(now);
            t.left = None;
            t.turn = Some((true, now));
            t.window = window(p.model_context_window).or(t.window);
        }
        "task_complete" | "turn_aborted" => {
            t.settle(now);
            t.turn = Some((false, now));
        }
        "token_count" => {
            if let Some(i) = p.info.0 {
                let used = i.last_token_usage.0.map_or(0, |u| u.total_tokens.count());
                t.context = if used > 0 { used } else { t.context };
                t.window = window(i.model_context_window).or(t.window);
            }
        }
        "function_call" | "custom_tool_call" => {
            t.beat(at);
            let name = p.name.get().unwrap_or_default();
            let text = p.arguments.get().or(p.input.get()).unwrap_or_default();
            let tool = match p.namespace.get().filter(|n| n.starts_with("mcp__")) {
                Some(server) => format!("{server}__{name}"),
                None => name.to_owned(),
            };
            let (act, label, asked) = call(&tool, text, root);
            t.begin(p.call_id.owned().unwrap_or_default(), act, label, now, asked);
        }
        "function_call_output" | "custom_tool_call_output" => {
            t.beat(at);
            t.finish(p.call_id.get().unwrap_or_default(), now, false);
        }
        _ => {}
    }
}
fn call(tool: &str, text: &str, root: &str) -> (Act, String, Asked) {
    static CMD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"\bcmd["']?\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`)"#)
            .unwrap()
    });
    static FILE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"\*\*\* (?:Update|Add|Delete) File: ([^\r\n\\]+)").unwrap());
    let asked = Asked { tool: tool.to_owned(), ..Default::default() };
    if let Some(m) = FILE.captures(text).and_then(|c| c.get(1)) {
        return (Act::Edit, short(&file(m.as_str(), root), LONG), asked);
    }
    // Newer versions write a small program that calls the tools.
    if let Some(m) = CMD.captures(text).and_then(|c| c.get(1).or(c.get(2)).or(c.get(3))) {
        let plain = m.as_str().replace("\\n", "\n").replace("\\\"", "\"").replace("\\\\", "\\");
        // The quotes in the text of a call can be those of JSON itself.
        let whole = serde_json::from_str::<Obj<Input>>(text).ok().and_then(|input| input.0);
        let whole = whole.and_then(|input| input.cmd.owned());
        let script: String = whole.as_ref().unwrap_or(&plain).chars().take(SCRIPT).collect();
        return (Act::Run, short(&plain, LONG), Asked { script, ..asked });
    }
    match serde_json::from_str::<Obj<Input>>(text) {
        Ok(Obj(Some(input))) => describe(tool, &input, root),
        _ => (Act::Other, short(tool, 60), asked),
    }
}

#[derive(Clone, Default)]
struct Thread {
    id: String,
    log: PathBuf,
    cwd: PathBuf,
    title: Option<String>,
    prompt: Option<String>,
    model: Option<String>,
    effort: Option<String>,
    branch: Option<String>,
    nick: Option<String>,
    role: Option<String>,
    created: i64,
    cli: bool,
    child: bool,
    parent: Option<String>,
}
/// The database gets a new number when its layout changes.
fn database(home: &Path) -> Option<PathBuf> {
    let list = [home.to_owned(), home.join("sqlite")];
    let files = list.iter().filter_map(|d| fs::read_dir(d).ok()).flatten().flatten();
    files
        .filter_map(|f| {
            let name = f.file_name();
            let name = name.to_string_lossy();
            let n = name.strip_prefix("state_")?.strip_suffix(".sqlite")?.parse::<u32>().ok()?;
            Some((n, f.path()))
        })
        .max()
        .map(|(_, path)| path)
}
/// The log of one thread, as the database names it.
fn database_log(home: &Path, id: &str) -> Option<PathBuf> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(database(home)?, flags).ok()?;
    db.busy_timeout(std::time::Duration::from_millis(400)).ok()?;
    let sql = "SELECT rollout_path FROM threads WHERE id=?";
    db.query_row(sql, [id], |r| r.get::<_, String>(0)).ok().map(PathBuf::from)
}
/// The same as it is on the disk. The client compresses a log after a while, and its database still
/// has the old name.
fn written(home: &Path, id: &str) -> Option<PathBuf> {
    let log = database_log(home, id)?;
    let packed = log.with_extension("jsonl.zst");
    [log, packed].into_iter().find(|p| p.is_file())
}
/// The threads that a thread has started as its sub-agents.
fn children(home: &Path, id: &str) -> Vec<String> {
    let read = || {
        let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        let db = Connection::open_with_flags(database(home)?, flags).ok()?;
        db.busy_timeout(std::time::Duration::from_millis(400)).ok()?;
        let sql = "SELECT child_thread_id FROM thread_spawn_edges WHERE parent_thread_id=?";
        let mut rows = db.prepare(sql).ok()?;
        let list = rows.query_map([id], |r| r.get(0)).ok()?;
        Some(list.flatten().collect())
    };
    // Older versions have no such table.
    read().unwrap_or_default()
}
/// What the database looked like. It is different after everything that is written to it.
#[derive(PartialEq)]
struct Look {
    path: PathBuf,
    size: u64,
    at: Option<SystemTime>,
    /// How often it was changed. While a program has it open, what is new is in a log beside it, and
    /// a third file starts with what is in that log.
    counts: [Option<Vec<u8>>; 2],
}
impl Look {
    fn at(path: &Path) -> Option<Self> {
        let part = |file: &Path, from: u64, size: usize| {
            let mut bytes = vec![0; size];
            let mut file = fs::File::open(file).ok()?;
            file.seek(SeekFrom::Start(from)).ok()?;
            file.read_exact(&mut bytes).ok()?;
            Some(bytes)
        };
        let mut index = path.as_os_str().to_owned();
        index.push("-shm");
        let about = fs::metadata(path).ok()?;
        let counts = [part(path, 24, 4), part(index.as_ref(), 0, 48)];
        Some(Look { path: path.to_owned(), size: about.len(), at: about.modified().ok(), counts })
    }
}
/// The threads as they were read last, for all folders.
#[derive(Default)]
struct Last {
    look: Option<Look>,
    since: i64,
    resumed: BTreeSet<String>,
    list: Rc<Vec<Thread>>,
}
impl Last {
    /// Reads the database when its contents or the active process filter changes. Do not keep it
    /// open because Codex may replace it.
    fn threads(
        &mut self,
        path: &Path,
        since: i64,
        resumed: &BTreeSet<String>,
    ) -> rusqlite::Result<Rc<Vec<Thread>>> {
        // Looked at first, so that a change while it is read is seen the next time.
        let look = Look::at(path);
        if look.is_none() || look != self.look || since != self.since || resumed != &self.resumed {
            self.look = None;
            self.list = Rc::new(threads(path, since, resumed)?);
            (self.look, self.since) = (look, since);
            self.resumed.clone_from(resumed);
        }
        Ok(self.list.clone())
    }
}
fn threads(path: &Path, since: i64, resumed: &BTreeSet<String>) -> rusqlite::Result<Vec<Thread>> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(std::time::Duration::from_millis(400))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF")?;
    let names = |table: &str| -> rusqlite::Result<Vec<String>> {
        let mut rows = db.prepare(&format!("PRAGMA table_info({table})"))?;
        let list = rows.query_map([], |r| r.get(1))?;
        list.collect()
    };
    let known = names("threads")?;
    // Columns come and go between versions.
    let col = |name: &'static str| if known.iter().any(|k| k == name) { name } else { "NULL" };
    let edges = !names("thread_spawn_edges")?.is_empty();
    let parent = if edges {
        "(SELECT parent_thread_id FROM thread_spawn_edges WHERE child_thread_id=threads.id)"
    } else {
        "NULL"
    };
    // With the plus sign it looks for the time or thread ID before checking whether it is archived.
    let select = format!(
        "SELECT id,rollout_path,cwd,{},title,{},{},{},{},{},{},created_at,source,{parent}
         FROM threads WHERE +archived=0",
        col("name"),
        col("first_user_message"),
        col("model"),
        col("reasoning_effort"),
        col("git_branch"),
        col("agent_nickname"),
        col("agent_role"),
    );
    let read = |r: &rusqlite::Row<'_>| {
        let text = |i: usize| -> rusqlite::Result<Option<String>> {
            Ok(r.get::<_, Option<String>>(i)?.filter(|s| !s.trim().is_empty()))
        };
        let source = text(12)?.unwrap_or_default();
        let named = text(3)?;
        // A session that another one has woken up is not called after that message.
        let own = |s: &String| !fledgent_clients::message::is(s);
        Ok(Thread {
            id: r.get(0)?,
            log: r.get::<_, String>(1)?.into(),
            cwd: r.get::<_, String>(2)?.into(),
            title: named.or(text(4)?.filter(own)).map(|s| short(&s, LONG)),
            prompt: text(5)?.filter(own).map(|s| short(&s, LONG)),
            model: text(6)?,
            effort: text(7)?,
            branch: text(8)?,
            nick: text(9)?,
            role: text(10)?,
            created: r.get::<_, i64>(11)? * 1000,
            cli: source.is_empty() || source == "cli",
            child: source.contains("subagent"),
            parent: text(13)?.or_else(|| {
                let from = source.split("\"parent_thread_id\":\"").nth(1)?;
                from.split('"').next().map(str::to_owned)
            }),
        })
    };

    // The log can already be in use when an explicitly resumed thread still has an old timestamp.
    let mut list = Vec::new();
    if !resumed.is_empty() {
        let mut exact = db.prepare(&format!("{select} AND id=?"))?;
        for id in resumed {
            if let Some(thread) = exact.query_row([id], read).optional()? {
                list.push(thread);
            }
        }
    }
    let mut recent =
        db.prepare(&format!("{select} AND updated_at>=? ORDER BY updated_at DESC LIMIT 400"))?;
    for thread in recent.query_map([since / 1000], read)? {
        let thread = thread?;
        if !resumed.contains(&thread.id) {
            list.push(thread);
        }
    }
    Ok(list)
}
fn follow(w: &mut Watch, path: &Path) -> Option<Track> {
    let size = fs::metadata(path).ok()?.len();
    let start = |t: &Track| t.turn.is_some();
    let near = w.follow(path, Some(Tail::near_end(size, NEAR)), fold)?;
    if start(&near) || size <= NEAR {
        return Some(near);
    }
    let (mut far, mut tail) = (Track::default(), Tail::near_end(size, FAR));
    let root = w.root_text.clone();
    let _ = tail.read(path, |line| fold(&mut far, line, &root));
    far.tail = tail;
    // Reading this much again every time would be a waste, so settle for what is known.
    far.turn = far.turn.or(Some((true, far.last)));
    Some(far)
}

/// The explicit thread ID follows the resume options, before any prompt.
fn resumed_thread(p: &Proc) -> Option<&str> {
    let mut args = p.args.iter().take_while(|a| *a != "--");
    args.find(|a| *a == "resume")?;
    args.last().filter(|a| !a.starts_with('-')).map(String::as_str)
}

/// The program that shows a thread, and whether it can be stopped for it. `by` are the programs that
/// have its log open. The desktop app of Codex has several programs of the same name, and they run
/// beside the one in a terminal. So the folder only counts when nobody says who has the log.
fn shows(w: &Watch, programs: &[u32], by: &[u32], thread: &Thread) -> (Option<u32>, bool) {
    let get = |pid: &u32| w.procs.all.get(pid);
    let own = |pid: &u32| get(pid).is_some_and(|p| !serves(&p.args));
    // With an npm install, it is a program below this one.
    let has = |pid: &u32| {
        // A script that only reads a log may itself have been started by a different agent.
        let below = |b: &Proc| {
            b.client == Some(Client::Codex)
                && w.procs.above(b, |a| a.pid == *pid && a.terminal == b.terminal).is_some()
        };
        by.iter().any(|b| b == pid || get(b).is_some_and(below))
    };
    let resumed = |pid: &u32| resumed_thread(get(pid)?);
    let possible = |pid: &u32| {
        if !by.is_empty() {
            return has(pid);
        }
        // When the system cannot tell, a thread of an editor must not take a nearby terminal.
        let Some(p) = get(pid) else { return false };
        if own(pid) {
            if let Some(id) = resumed(pid) {
                return id == &thread.id;
            }
            if !thread.cli {
                return false;
            }
        }
        // On Windows Codex writes the long form of a folder and the system says the short one.
        p.cwd.as_ref().is_some_and(|cwd| w.same(cwd, &thread.cwd))
    };
    let list: Vec<u32> = programs.iter().copied().filter(possible).collect();
    let mut terminals = list.iter().filter(|pid| own(pid));
    let first = terminals.next();
    if terminals.next().is_some() {
        // Several terminals in one folder are common. Their order says nothing about ownership.
        let mut exact =
            list.iter().filter(|pid| own(pid) && resumed(pid) == Some(thread.id.as_str()));
        let one = exact.next().copied().filter(|_| exact.next().is_none());
        return (one, false);
    }
    // An editor has threads in many folders. Never borrow an unrelated terminal as a fallback.
    let editor = || programs.iter().find(|pid| !own(pid) && by.is_empty());
    let known = first.or(list.first()).or_else(editor);
    (known.copied(), first.is_some() && list.len() == 1)
}

fn sessions(w: &mut Watch, home: &Path, now: i64) -> Result<Vec<Found>, ()> {
    let programs: Vec<(u32, i64)> = {
        let of = |p: &&Proc| p.client == Some(Client::Codex);
        let list = w.procs.all.values().filter(of);
        // npm starts the binary from a script in the same terminal. A client that started
        // another terminal must never be mistaken for the launcher of the client inside it.
        let real = list.filter(|p| {
            let wrapper = |a: &Proc| a.client == Some(Client::Codex) && a.terminal == p.terminal;
            w.procs.above(p, wrapper).is_none()
        });
        let mut real: Vec<_> = real.map(|p| (p.pid, p.start)).collect();
        // Each look has to give the same answer.
        real.sort_by_key(|p| (p.1, p.0));
        real
    };
    let shown: Vec<u32> = programs.iter().map(|p| p.0).collect();
    w.clients.extend(&shown);
    let Some(oldest) = programs.iter().map(|p| p.1).min() else { return Ok(vec![]) };
    let pids: Vec<u32> =
        w.procs.all.values().filter(|p| p.client == Some(Client::Codex)).map(|p| p.pid).collect();
    let Some(base) = database(home) else {
        // Fine for one that only works elsewhere. One in this folder should have left a record.
        let dirs: Vec<PathBuf> = pids.iter().filter_map(|p| w.procs.all[p].cwd.clone()).collect();
        return if dirs.iter().any(|d| w.inside(d)) { Err(()) } else { Ok(vec![]) };
    };
    let resumed: BTreeSet<String> = shown
        .iter()
        .filter_map(|pid| resumed_thread(&w.procs.all[pid]).map(str::to_owned))
        .collect();
    let list = w.shared.of::<Last>().threads(&base, oldest, &resumed).map_err(|_| ())?;
    let list: Vec<Thread> = list.iter().filter(|t| w.inside(&t.cwd)).take(MOST).cloned().collect();
    let mut out: Vec<Found> = Vec::new();
    let mut children: Vec<(Option<String>, Task)> = Vec::new();
    let mut ended: Vec<(Option<String>, Past)> = Vec::new();
    for x in list {
        // Written before any running program started, so its program is gone.
        let written = modified(&x.log);
        let explicit = resumed.contains(&x.id);
        if written < oldest && !explicit {
            continue;
        }
        let Some(t) = follow(w, &x.log) else { continue };
        let busy = t.turn.is_some_and(|(on, _)| on);
        if x.child && !busy {
            let title = x.nick.or(x.title).or(x.prompt).unwrap_or_default();
            let mut past = Past::new(x.id, Kind::Agent, title, x.created, t.last);
            past.detail = x.role;
            ended.push((x.parent, past));
            w.keep(x.log, t);
            continue;
        }
        // The log of a loaded thread is open. If the system does not say, trust a recent one. Its last
        // call would not do: a thread that only talks has none.
        let by = w.holders(&x.log, &pids);
        // On Windows other programs can also be reading the log.
        let open = |by: &[u32]| by.iter().any(|pid| pids.contains(pid));
        if !by.as_deref().map_or(explicit || now - written < 1_800_000, open) {
            w.keep(x.log, t);
            continue;
        }
        if x.child {
            let title = x.nick.or(x.title).or(x.prompt).unwrap_or_default();
            let mut task = Task::new(x.id, Kind::Agent, title, x.created);
            task.detail = x.role;
            task.model = t.model.clone().or(x.model);
            task.context = t.context;
            task.doing = t.doing();
            task.steps = t.steps();
            task.beat = t.pulse(now);
            task.tree = w.at(Client::Codex, &x.cwd).tree;
            children.push((x.parent, task));
            w.keep(x.log, t);
            continue;
        }
        let mut s = w.at(Client::Codex, &x.cwd);
        w.describe(&mut s, &t, now);
        (s.pid, s.closes) = shows(w, &shown, by.as_deref().unwrap_or_default(), &x);
        s.id = format!("codex-{}", x.id);
        s.key = Some(x.id);
        s.title = x.title;
        s.prompt = x.prompt;
        s.started = x.created;
        // The thread can predate a branch switch in the same checkout.
        s.branch = s.branch.or(x.branch);
        s.model = s.model.or(x.model);
        s.effort = s.effort.or(x.effort);
        // It does not write down that it waits for a permission, and its screen can shorten this.
        s.command = t.command();
        out.push(Found { session: s, jobs: vec![] });
        w.keep(x.log, t);
    }
    for (parent, task) in children {
        // A review has no parent. It belongs to the thread that works at the same time.
        let mine = |f: &Found| f.session.key == parent && parent.is_some();
        let at = out.iter().position(mine).or_else(|| {
            out.iter().position(|f| f.session.state == State::Working).filter(|_| parent.is_none())
        });
        let nested = parent.clone().filter(|_| at.is_none());
        let at = at.or_else(|| {
            let has = |f: &Found| f.session.tasks.iter().any(|t| Some(&t.id) == parent.as_ref());
            out.iter().position(has)
        });
        if let Some(found) = at.and_then(|i| out.get_mut(i)) {
            found.session.tasks.push(Task { parent: nested, ..task });
        }
    }
    for (parent, past) in ended {
        if let Some(f) = out.iter_mut().find(|f| f.session.key == parent && parent.is_some()) {
            f.session.past.push(past);
        }
    }
    // A program that waits for its first question has no thread yet.
    for (pid, start) in programs {
        let Some(p) = w.procs.all.get(&pid) else { continue };
        let Some(dir) = p.cwd.clone().filter(|_| !serves(&p.args)) else { continue };
        if w.inside(&dir) && out.iter().all(|f| f.session.pid != Some(pid)) {
            let mut s = Session { pid: Some(pid), ..w.at(Client::Codex, &dir) };
            s.id = format!("codex-{pid}");
            (s.started, s.since) = (start, start);
            out.push(Found { session: s, jobs: vec![] });
        }
    }
    Ok(out)
}
/// Whether a program of Codex works for another program, and not for a person in a terminal.
fn serves(args: &[String]) -> bool {
    let list = ["app-server", "mcp", "mcp-server", "exec-server", "proto", "login"];
    args.iter().any(|a| list.contains(&a.as_str()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::procs::{proc, Procs};
    #[test]
    fn a_thread_belongs_to_the_program_with_its_log() {
        let repo = std::env::temp_dir().join(format!("fl-codex-shows-{}", std::process::id()));
        fs::create_dir_all(&repo).unwrap();
        // The form in which Codex writes it down.
        let long = fs::canonicalize(&repo).unwrap();
        let at = |pid, parent, args: &[&str], cwd: &Path| {
            let mut p = proc(pid, parent, 0, args);
            p.cwd = Some(cwd.to_owned());
            p
        };
        let other = std::env::temp_dir();
        let script = ["node", "/npm/@openai/codex/bin/codex.js"];
        let mut w = Watch::default();
        w.procs = Procs::of(vec![
            at(10, 1, &["codex", "exec-server"], &other),
            at(11, 1, &["codex", "app-server"], &repo),
            at(12, 1, &["codex", "resume"], &repo),
            at(13, 1, &script, &other),
            at(14, 13, &["codex"], &other),
        ]);
        let thread = |dir: &Path| Thread { cwd: dir.into(), cli: true, ..Thread::default() };
        let of = |by: &[u32], dir: &Path| shows(&w, &[10, 11, 12, 13], by, &thread(dir));
        assert_eq!(of(&[12], &long), (Some(12), true));
        // It can work in another folder than its thread, and the folder can have another program.
        assert_eq!(of(&[12], &other), (Some(12), true));
        assert_eq!(of(&[11], &long), (Some(11), false));
        assert_eq!(of(&[14], &long), (Some(13), true));
        // Nobody says who has it: the one in this folder, before the one that works for an app.
        assert_eq!(of(&[], &long), (Some(12), false));
        assert_eq!(shows(&w, &[10, 12], &[], &thread(&long)), (Some(12), true));
        assert_eq!(shows(&w, &[12, 10], &[], &thread(Path::new("/none"))), (Some(10), false));
        fs::remove_dir_all(repo).unwrap();
    }
    #[test]
    fn a_codex_in_a_new_terminal_is_not_part_of_the_outer_launcher() {
        let script = ["node", "/npm/@openai/codex/bin/codex.js"];
        let at = |pid, parent, terminal: Option<&str>, args: &[&str]| {
            let mut p = proc(pid, parent, 0, args);
            p.terminal = terminal.map(str::to_owned);
            p
        };
        let mut w = Watch::default();
        w.procs = Procs::of(vec![
            at(10, 1, Some("outer"), &["codex"]),
            at(11, 10, Some("outer"), &["bash"]),
            at(12, 11, Some("new"), &script),
            at(13, 12, Some("new"), &["codex"]),
            at(14, 11, None, &["codex", "app-server"]),
        ]);
        // The program list is known before any thread is read.
        let home = std::env::temp_dir().join(format!("fl-no-logs-{}", std::process::id()));
        assert!(sessions(&mut w, &home, 0).unwrap().is_empty());
        let shown: Vec<_> = w.clients.iter().copied().collect();
        let of = |pid| shows(&w, &shown, &[pid], &Thread::default());
        assert_eq!(of(10), (Some(10), true));
        assert_eq!(of(13), (Some(12), true));
        assert_eq!(of(14), (Some(14), false));
        assert_eq!(w.clients, [10, 12, 14].into());
    }
    #[test]
    fn two_terminals_in_one_folder_do_not_exchange_threads() {
        let dir = std::env::temp_dir();
        let at = |pid, parent, args: &[&str]| {
            let mut p = proc(pid, parent, 0, args);
            p.cwd = Some(dir.clone());
            p
        };
        let mut w = Watch::default();
        w.procs = Procs::of(vec![
            at(10, 1, &["codex"]),
            at(11, 1, &["codex"]),
            at(12, 1, &["codex", "resume", "-c", "option", "old", "--", "prompt"]),
            at(13, 10, &["node", "inspect.js"]),
            at(14, 1, &["codex", "app-server"]),
        ]);
        let thread = Thread { cwd: dir, id: "new".into(), cli: true, ..Thread::default() };
        let of = |by: &[u32]| shows(&w, &[10, 11, 12], by, &thread);
        assert_eq!(of(&[10]), (Some(10), true));
        assert_eq!(of(&[11, 13]), (Some(11), true));
        assert_eq!(of(&[13]), (None, false));
        assert_eq!(of(&[10, 11]), (None, false));
        assert_eq!(of(&[]), (None, false));
        assert_eq!(shows(&w, &[12], &[], &thread), (None, false));
        let resumed = Thread { id: "old".into(), ..thread.clone() };
        assert_eq!(shows(&w, &[10, 11, 12], &[], &resumed), (Some(12), false));
        let editor = Thread { cli: false, ..thread };
        assert_eq!(shows(&w, &[10, 14], &[], &editor), (Some(14), false));
    }
    #[test]
    fn follows_turns() {
        let mut t = Track::default();
        let mut add = |line: &str| {
            fold(&mut t, line.as_bytes(), "/repo");
            (t.turn.map(|t| t.0), t.doing().map(|d| (d.act, d.label)))
        };
        let open = r#"{"timestamp":"2026-12-28T00:00:01Z","type":"event_msg","payload":{"type":"task_started","model_context_window":258400}}"#;
        assert_eq!(add(open), (Some(true), None));
        let call = r#"{"timestamp":"2026-12-28T00:00:02Z","type":"response_item","payload":{"type":"function_call","name":"exec_command","arguments":"{\"cmd\":\"npm test\"}","call_id":"1"}}"#;
        assert_eq!(add(call), (Some(true), Some((Act::Run, "npm test".into()))));
        let done = r#"{"timestamp":"2026-12-28T00:00:03Z","type":"response_item","payload":{"type":"function_call_output","call_id":"1","output":"x"}}"#;
        assert_eq!(add(done), (Some(true), None));
        let script = r#"{"timestamp":"2026-12-28T00:00:04Z","type":"response_item","payload":{"type":"custom_tool_call","name":"exec","input":"text(await tools.exec_command({cmd:\"git status\",x:1}))","call_id":"2"}}"#;
        assert_eq!(add(script).1, Some((Act::Run, "git status".into())));
        let patch = r#"{"timestamp":"2026-12-28T00:00:05Z","type":"response_item","payload":{"type":"custom_tool_call","name":"apply_patch","input":"*** Begin Patch\n*** Update File: src/a.ts\n@@","call_id":"3"}}"#;
        assert_eq!(add(patch).1, Some((Act::Edit, "src/a.ts".into())));
        let end = r#"{"timestamp":"2026-12-28T00:00:06Z","type":"event_msg","payload":{"type":"task_complete"}}"#;
        assert_eq!(add(end), (Some(false), None));
        assert_eq!(t.window, Some(258400));
    }
    #[test]
    fn a_question_beside_the_work_stays_open_until_the_user_says_something() {
        let mut t = Track::default();
        let item = |item: &str| {
            format!(
                r#"{{"timestamp":"2026-12-28T10:00:00.000Z","type":"event_msg","payload":{{"type":"item_completed","item":{item}}}}}"#
            )
        };
        let asked = item(
            r#"{"type":"Question","id":"q7","questions":[{"title":"Which color?","options":["Red","Blue"]},{"title":"Which name?"}]}"#,
        );
        let said = item(r#"{"type":"UserMessage","id":"u1","content":[]}"#);
        let other = item(r#"{"type":"AgentMessage","id":"m1","text":"ok"}"#);
        fold(&mut t, asked.as_bytes(), "/repo");
        fold(&mut t, other.as_bytes(), "/repo");
        let (asks, _, holds) = t.asks().unwrap();
        assert_eq!((asks.id.as_str(), asks.questions.len(), holds), ("q7", 2, false));
        // Whoever answers has to know that no list is open for it.
        assert_eq!(serde_json::to_value(&asks).unwrap()["message"], true);
        assert_eq!(asks.questions[0].options[1].label, "Blue");
        assert!(asks.questions[1].options.is_empty() && asks.questions[1].own);
        fold(&mut t, said.as_bytes(), "/repo");
        assert!(t.asks().is_none());
    }
    #[test]
    fn keeps_the_whole_command() {
        let (_, label, asked) = call("exec", r#"{"cmd":"cat > a.txt <<'X'\none\nX"}"#, "/repo");
        assert!(!label.contains('\n'));
        assert_eq!(asked.script, "cat > a.txt <<'X'\none\nX");
    }
    #[test]
    fn reads_the_newest_database() {
        let dir = std::env::temp_dir().join(format!("fl-codex-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("state_4.sqlite"), "old").unwrap();
        let db = Connection::open(dir.join("state_12.sqlite")).unwrap();
        db.execute_batch(
            "CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT,agent_nickname TEXT);
             INSERT INTO threads VALUES('a','/l',1,9,'cli','/repo','Fix',0,NULL),('b','/l',1,9,'{\"subagent\":{\"thread_spawn\":{\"parent_thread_id\":\"a\"}}}','/repo','x',0,'Ada'),('c','/l',1,2,'cli','/repo','old',0,NULL);",
        )
        .unwrap();
        drop(db);
        let list = threads(&database(&dir).unwrap(), 5000, &BTreeSet::new()).unwrap();
        assert_eq!(list.len(), 2);
        let resumed = ["c".to_owned(), "a".to_owned()].into();
        let with_resumed = threads(&database(&dir).unwrap(), 5000, &resumed).unwrap();
        let ids: Vec<_> = with_resumed.iter().map(|t| t.id.as_str()).collect();
        assert_eq!(ids, ["a", "c", "b"]);
        let b = list.iter().find(|t| t.id == "b").unwrap();
        assert_eq!(
            (b.child, b.parent.as_deref(), b.nick.as_deref()),
            (true, Some("a"), Some("Ada"))
        );
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn reads_the_database_only_after_somebody_wrote_to_it() {
        let dir = std::env::temp_dir().join(format!("fl-codex-last-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        for mode in ["wal", "delete"] {
            let path = dir.join(format!("{mode}.sqlite"));
            let db = Connection::open(&path).unwrap();
            db.query_row(&format!("PRAGMA journal_mode={mode}"), [], |_| Ok(())).unwrap();
            db.execute_batch("CREATE TABLE threads(id TEXT,rollout_path TEXT,created_at INT,updated_at INT,source TEXT,cwd TEXT,title TEXT,archived INT)").unwrap();
            let add = |db: &Connection, id: &str| {
                let sql = "INSERT INTO threads VALUES(?1,'/l',1,9,'cli','/repo',?1,0)";
                db.execute(sql, [id]).unwrap();
            };
            let mut last = Last::default();
            let mut ids = |since| {
                let list = last.threads(&path, since, &BTreeSet::new()).unwrap();
                let ids: Vec<_> = list.iter().map(|t| t.id.clone()).collect();
                (Rc::as_ptr(&list), ids.join(" "))
            };
            assert_eq!(ids(0).1, "");
            add(&db, "a");
            let one = ids(0);
            assert_eq!((one.1.as_str(), ids(0).0), ("a", one.0), "{mode}");
            // The size of a file with a log beside it stays the same.
            add(&db, "b");
            assert_eq!(ids(0).1.len(), 3, "{mode}");
            db.execute("UPDATE threads SET archived=1 WHERE id='a'", []).unwrap();
            assert_eq!(ids(0).1, "b", "{mode}");
            // Another time is another question.
            assert_eq!((ids(20_000).1.as_str(), ids(0).1.as_str()), ("", "b"), "{mode}");
            // A program that came and went between two looks.
            drop(db);
            assert_eq!(ids(0).1, "b", "{mode}");
            add(&Connection::open(&path).unwrap(), "c");
            assert_eq!(ids(0).1.len(), 3, "{mode}");
            // And nobody else is kept from replacing it.
            fs::remove_file(&path).unwrap();
            assert!(last.threads(&path, 0, &BTreeSet::new()).is_err(), "{mode}");
        }
        fs::remove_dir_all(dir).unwrap();
    }
}
