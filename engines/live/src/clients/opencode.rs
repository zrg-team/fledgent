//! OpenCode: one database. Version 2 writes down when a session works and what it runs beside it.
mod talk;
mod work;

use super::{Homes, Of, Own};
use crate::{
    acts::{describe, Input},
    asks::Asks,
    made::Said,
    model::{Kind, Past, Session, State, Step, Task},
    procs::Proc,
    text::{short, LONG},
    view::Talk,
    watch::{Found, Watch},
    work::Tally,
};
use fledgent_clients::Client;
use fledgent_scan::lenient::{Obj, Str, When};
use rusqlite::{Connection, OpenFlags};
use serde::Deserialize;
use std::{
    path::{Path, PathBuf},
    time::Instant,
};

pub struct Opencode;
/// The databases that it can have. Each version has its own.
#[derive(Deserialize)]
struct Home {
    opencode: Vec<PathBuf>,
}
impl Own for Opencode {
    fn is(&self, p: &Proc) -> bool {
        p.name == "opencode" || p.is_script("opencode-ai/bin/")
    }
    fn sessions(&self, w: &mut Watch, at: &Homes, _: i64) -> Result<Vec<Found>, ()> {
        at.read().map_or(Ok(vec![]), |Home { opencode }| sessions(w, &opencode))
    }
    fn talks(&self, at: &Homes, of: &[Of]) -> Vec<Vec<Talk>> {
        at.read().map_or(vec![], |Home { opencode }| talk::talks(&opencode, of))
    }
    fn made(&self, said: &mut Said, at: &Homes, key: &str) {
        for file in at.read().map(|h: Home| h.opencode).into_iter().flatten() {
            talk::made(said, &file, key, 0);
        }
    }
    fn work(&self, t: &mut Tally, at: &Homes, key: &str, _: Option<Instant>) -> bool {
        at.read().is_none_or(|Home { opencode }| work::read(t, &opencode, key))
    }
}

#[derive(Deserialize)]
struct Part<'a> {
    #[serde(borrow, default)]
    id: Str<'a>,
    #[serde(borrow, default)]
    tool: Str<'a>,
    #[serde(borrow, default)]
    name: Str<'a>,
    #[serde(borrow, default)]
    state: Obj<Status<'a>>,
}
#[derive(Deserialize)]
struct Status<'a> {
    #[serde(borrow, default)]
    status: Str<'a>,
    #[serde(borrow, default)]
    input: Obj<Input<'a>>,
    #[serde(default)]
    time: Obj<Span>,
}
#[derive(Deserialize, Default)]
struct Span {
    #[serde(default)]
    start: When,
    #[serde(default)]
    end: When,
}
struct Row {
    id: String,
    terminal: Option<String>,
    dir: PathBuf,
    parent: Option<String>,
    title: Option<String>,
    model: Option<String>,
    created: i64,
    busy: bool,
    /// Its turn stands still: a tool runs or asks, or its program was closed in the middle of it.
    held: bool,
    since: i64,
    context: u64,
    steps: Vec<Step>,
    /// What it asks the user, and since when.
    asks: Option<(Asks, i64)>,
    /// The commands that run.
    commands: Vec<String>,
}
struct Job {
    id: String,
    session: String,
    child: Option<String>,
    title: String,
    created: i64,
}

fn read(path: &Path, since: i64, root: &str) -> rusqlite::Result<(Vec<Row>, Vec<Job>)> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(std::time::Duration::from_millis(400))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF")?;
    let has = |name: &str| {
        let sql = "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?";
        db.query_row(sql, [name], |_| Ok(())).is_ok()
    };
    let mut out = Vec::new();
    for (table, two) in [("session", false), ("session_v2", true)] {
        if !has(table) {
            continue;
        }
        // The first version has no such note, but an answer that is being written has no end.
        let (busy, held, from) = if two {
            (
                "coalesce(time_busy,0)>coalesce(time_idle,0)",
                "time_suspended IS NOT NULL",
                "CASE WHEN coalesce(time_busy,0)>coalesce(time_idle,0) THEN time_busy ELSE time_idle END",
            )
        } else {
            (
                "coalesce((SELECT json_extract(data,'$.role')='user' OR (json_extract(data,'$.time.completed') IS NULL AND json_extract(data,'$.error') IS NULL)
                  FROM message WHERE session_id=s.id ORDER BY time_created DESC LIMIT 1),0)",
                "0",
                "time_updated",
            )
        };
        let model = if two { "json_extract(model,'$.id')" } else { "NULL" };
        let sql = format!(
            "SELECT id,directory,parent_id,title,{model},time_created,{busy},coalesce({from},time_updated),{held}
             FROM {table} s WHERE time_updated>=? AND time_archived IS NULL ORDER BY time_updated DESC LIMIT 200"
        );
        let mut rows = db.prepare(&sql)?;
        let list = rows.query_map([since], |r| {
            Ok(Row {
                id: r.get(0)?,
                terminal: None,
                dir: r.get::<_, String>(1)?.into(),
                parent: r.get(2)?,
                title: r.get::<_, Option<String>>(3)?.map(|s| short(&s, LONG)),
                model: r.get(4)?,
                created: r.get(5)?,
                busy: r.get(6)?,
                since: r.get(7)?,
                held: r.get(8)?,
                context: 0,
                steps: vec![],
                asks: None,
                commands: vec![],
            })
        })?;
        let (part, message) =
            if two { ("session_part", "session_message") } else { ("part", "message") };
        for row in list {
            let mut row = row?;
            steps(&db, part, &mut row, root)?;
            context(&db, message, &mut row)?;
            if row.parent.is_none() {
                row.terminal = team_terminal(&db, message, &row.id);
            }
            out.push(row);
        }
    }
    let mut jobs = Vec::new();
    if has("job") {
        let mut rows = db.prepare(
            "SELECT id,session_id,child_session_id,coalesce(title,kind),time_created FROM job WHERE status='running' AND time_updated>=?",
        )?;
        let list = rows.query_map([since], |r| {
            Ok(Job {
                id: r.get(0)?,
                session: r.get(1)?,
                child: r.get(2)?,
                title: short(&r.get::<_, String>(3)?, LONG),
                created: r.get(4)?,
            })
        })?;
        jobs = list.collect::<rusqlite::Result<_>>()?;
    }
    Ok((out, jobs))
}
/// A primary agent configured for a Team session carries its terminal ID in
/// native message metadata. Folder matching alone can swap two teammates.
fn team_terminal(db: &Connection, table: &str, id: &str) -> Option<String> {
    let mut query=db.prepare_cached(&format!(
        "SELECT coalesce(json_extract(data,'$.agent.name'),json_extract(data,'$.agent')) AS name
         FROM {table} WHERE session_id=? AND name LIKE 'fledgent-chat-%' ORDER BY time_created LIMIT 1"
    )).ok()?;
    let name = query.query_row([id], |r| r.get::<_, String>(0)).ok()?;
    let tag = name.strip_prefix("fledgent-chat-")?;
    (tag.len() == 16 && tag.bytes().all(|b| b.is_ascii_hexdigit())).then(|| tag.to_owned())
}
fn steps(db: &Connection, table: &str, row: &mut Row, root: &str) -> rusqlite::Result<()> {
    let mut parts = db.prepare_cached(&format!(
        "SELECT data,time_created FROM {table} WHERE session_id=? AND json_extract(data,'$.type')='tool' ORDER BY time_created DESC LIMIT 14"
    ))?;
    let list = parts.query_map([&row.id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))?;
    for item in list {
        let (data, at) = item?;
        let Ok(Obj(Some(p))) = serde_json::from_str::<Obj<Part>>(&data) else { continue };
        let Some(state) = p.state.0 else { continue };
        let name = p.tool.get().or(p.name.get()).unwrap_or_default();
        let input = state.input.0.unwrap_or_default();
        let (act, label, asked) = describe(name, &input, root);
        let span = state.time.0.unwrap_or_default();
        let at = span.start.0.unwrap_or(at);
        let failed = state.status.is("error");
        let over = failed || state.status.is("completed") || !row.busy;
        let took = over.then(|| span.end.0.map_or(0, |end| (end - at).max(0)));
        if !over {
            row.commands.push(asked.script);
        }
        if let (false, Some(asks)) = (over, asked.asks) {
            let id = p.id.owned().unwrap_or_else(|| at.to_string());
            row.asks = Some((Asks { id, ..asks }, at));
        }
        row.steps.push(Step { act, label, at, took, failed });
    }
    Ok(())
}
fn context(db: &Connection, table: &str, row: &mut Row) -> rusqlite::Result<()> {
    let mut last = db.prepare_cached(&format!(
        "SELECT coalesce(json_extract(data,'$.tokens.input'),0)+coalesce(json_extract(data,'$.tokens.cache.read'),0)+coalesce(json_extract(data,'$.tokens.cache.write'),0),json_extract(data,'$.modelID')
         FROM {table} WHERE session_id=? AND json_extract(data,'$.tokens.input')>0 ORDER BY time_created DESC LIMIT 1"
    ))?;
    let found =
        last.query_row([&row.id], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Option<String>>(1)?)));
    if let Ok((n, model)) = found {
        row.context = n.max(0) as u64;
        row.model = row.model.take().or(model);
    }
    Ok(())
}

fn sessions(w: &mut Watch, files: &[PathBuf]) -> Result<Vec<Found>, ()> {
    let mine = |p: &Proc| p.client == Some(Client::Opencode);
    let programs: Vec<(u32, i64, Option<PathBuf>)> = w
        .procs
        .all
        .values()
        .filter(|p| mine(p) && w.procs.above(p, |a| mine(a) && a.terminal == p.terminal).is_none())
        .map(|p| (p.pid, p.start, p.cwd.clone()))
        .collect();
    w.clients.extend(programs.iter().map(|p| p.0));
    let Some(oldest) = programs.iter().map(|p| p.1).min() else { return Ok(vec![]) };
    let (mut rows, mut jobs, mut failed) = (Vec::new(), Vec::new(), false);
    for file in files.iter().filter(|f| f.is_file()) {
        match read(file, oldest, &w.root_text) {
            Ok((a, b)) => {
                rows.extend(a);
                jobs.extend(b);
            }
            Err(_) => failed = true,
        }
    }
    rows.retain(|r| w.inside(&r.dir));
    let mut out: Vec<Found> = Vec::new();
    let tagged: std::collections::HashSet<_> =
        rows.iter().filter_map(|row| row.terminal.as_deref()).collect();
    let ordinary = |pid| w.procs.all[&pid].terminal.as_deref().is_none_or(|t| !tagged.contains(t));
    for r in rows.iter().filter(|r| r.parent.is_none()) {
        let here = if let Some(tag) = &r.terminal {
            let exact = programs.iter().find(|p| w.procs.all[&p.0].terminal.as_ref() == Some(tag));
            // When a user resumes the session in a new terminal, the explicit
            // session argument can replace the old agent's terminal identity.
            let resumed = || {
                programs.iter().find(|p| {
                    w.procs.all[&p.0].args.windows(2).any(|a| a[0] == "--session" && a[1] == r.id)
                })
            };
            let Some(owner) = exact.or_else(resumed) else { continue };
            Some(owner)
        } else {
            programs
                .iter()
                .find(|p| ordinary(p.0) && p.2.as_ref().is_some_and(|c| w.same(c, &r.dir)))
        };
        // One program shows one session at a time. Others that rest are only history.
        let shown = out.iter().any(|f| f.session.pid == here.map(|p| p.0));
        let has_job = jobs.iter().any(|j| j.session == r.id);
        // One that stands still and that no program shows is left from a program that was closed.
        let busy = r.busy && (!r.held || (here.is_some() && !shown));
        if !busy && !has_job && (here.is_none() || shown) {
            continue;
        }
        let mut s = w.at(Client::Opencode, &r.dir);
        s.id = format!("opencode-{}", r.id);
        s.key = Some(r.id.clone());
        s.pid = here.or_else(|| programs.iter().find(|p| ordinary(p.0))).map(|p| p.0);
        s.title = r.title.clone();
        s.state = if busy { State::Working } else { State::Idle };
        s.since = r.since;
        s.started = r.created;
        s.model = r.model.clone();
        s.context = r.context;
        s.steps = r.steps.clone();
        if let (true, Some((asks, at))) = (busy, &r.asks) {
            (s.state, s.since, s.asks) = (State::Waiting, *at, Some(asks.clone()));
        }
        if let (true, [command]) = (busy && r.held, &r.commands[..]) {
            // Its screen can shorten what it asks for.
            s.command = Some(command.clone()).filter(|text| !text.is_empty());
        }
        if !busy {
            s.steps.iter_mut().for_each(|s| _ = s.took.get_or_insert(0));
        }
        s.doing = s.steps.iter().find(|s| s.took.is_none()).cloned();
        for j in jobs.iter().filter(|j| j.session == r.id && j.child.is_none()) {
            s.tasks.push(Task::new(&j.id, Kind::Command, &j.title, j.created));
        }
        out.push(Found { session: s, jobs: vec![] });
    }
    // Children of children come after their parent, because they were created later.
    rows.sort_by_key(|r| r.created);
    for r in rows.iter().filter(|r| r.busy) {
        let Some(parent) = &r.parent else { continue };
        let own = |f: &Found| {
            f.session.key.as_ref() == Some(parent)
                || f.session.tasks.iter().any(|t| t.id == *parent)
        };
        // While the session rests, a sub-agent that stands still was left behind as well.
        let rests = |f: &Found| r.held && f.session.state == State::Idle;
        let Some(found) = out.iter_mut().find(|f| own(f) && !rests(f)) else { continue };
        let title = r.title.clone().unwrap_or_default();
        let mut task = Task::new(&r.id, Kind::Agent, title, r.created);
        task.parent = Some(parent.clone()).filter(|p| found.session.key.as_ref() != Some(p));
        task.model = r.model.clone();
        task.context = r.context;
        task.doing = r.steps.iter().find(|s| s.took.is_none()).cloned();
        task.steps = r.steps.clone();
        found.session.tasks.push(task);
    }
    for r in rows.iter().filter(|r| !r.busy && r.parent.is_some()) {
        let own = |f: &&mut Found| f.session.key == r.parent;
        if let Some(found) = out.iter_mut().find(own) {
            let title = r.title.clone().unwrap_or_default();
            found.session.past.push(Past::new(
                r.id.clone(),
                Kind::Agent,
                title,
                r.created,
                r.since,
            ));
        }
    }
    for (pid, start, dir) in programs {
        let Some(dir) = dir else { continue };
        let serves = w.procs.all.get(&pid).is_some_and(|p| p.args.iter().any(|a| a == "serve"));
        if !serves && w.inside(&dir) && out.iter().all(|f| f.session.pid != Some(pid)) {
            let mut s = Session { pid: Some(pid), ..w.at(Client::Opencode, &dir) };
            s.id = format!("opencode-{pid}");
            (s.started, s.since) = (start, start);
            out.push(Found { session: s, jobs: vec![] });
        }
    }
    if failed && out.is_empty() {
        return Err(());
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_both_versions() {
        let dir = std::env::temp_dir().join(format!("fl-open-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("opencode.db");
        let db = Connection::open(&file).unwrap();
        db.execute_batch(r#"
            CREATE TABLE session(id TEXT,directory TEXT,parent_id TEXT,title TEXT,time_created INT,time_updated INT,time_archived INT);
            CREATE TABLE message(id TEXT,session_id TEXT,time_created INT,data TEXT);
            CREATE TABLE part(id TEXT,session_id TEXT,time_created INT,data TEXT);
            INSERT INTO session VALUES('a','/repo',NULL,'One',1,9,NULL),('b','/repo',NULL,'Two',1,9,NULL);
            INSERT INTO message VALUES('a0','a',1,'{"role":"user","agent":"fledgent-chat-0123456789abcdef"}');
            INSERT INTO message VALUES('m','a',2,'{"role":"assistant","modelID":"m1","tokens":{"input":5,"cache":{"read":7}},"time":{"created":2}}'),
              ('n','b',2,'{"role":"assistant","time":{"created":2,"completed":3}}');
            INSERT INTO part VALUES('p','a',3,'{"type":"tool","tool":"bash","state":{"status":"running","input":{"command":"npm test"},"time":{"start":1798420000000}}}');
            CREATE TABLE session_v2(id TEXT,directory TEXT,parent_id TEXT,title TEXT,model TEXT,time_created INT,time_updated INT,time_archived INT,time_busy INT,time_idle INT,time_suspended INT);
            CREATE TABLE session_message(id TEXT,session_id TEXT,time_created INT,data TEXT);
            INSERT INTO session_message VALUES('c0','c',1,'{"agent":{"name":"fledgent-chat-fedcba9876543210"}}');
            CREATE TABLE session_part(message_id TEXT,session_id TEXT,time_created INT,data TEXT);
            INSERT INTO session_v2 VALUES('c','/repo',NULL,'Three','{"id":"big"}',1,9,NULL,8,7,NULL),('d','/repo','c','Four',NULL,1,9,NULL,5,6,NULL),('e','/repo',NULL,'Old',NULL,1,2,NULL,5,6,NULL);
            INSERT INTO session_v2 VALUES('f','/repo',NULL,'Asks',NULL,1,9,NULL,8,7,8),('g','/repo',NULL,'Runs',NULL,1,9,NULL,8,7,8);
            INSERT INTO session_part VALUES
              ('x','f',3,'{"type":"tool","id":"call_1","name":"question","state":{"status":"running","input":{"questions":[{"question":"Which sizes?","header":"Sizes","multiple":true,"options":[{"label":"S","description":"Small"}]}]},"time":{"start":1798420000000}}}'),
              ('y','g',3,'{"type":"tool","id":"call_2","name":"shell","state":{"status":"running","input":{"command":"mkdir made"},"time":{"start":1798420000000}}}');
            CREATE TABLE job(id TEXT,session_id TEXT,child_session_id TEXT,kind TEXT,title TEXT,status TEXT,time_created INT,time_updated INT);
            INSERT INTO job VALUES('j','c',NULL,'shell','dev server','running',4,9),('k','c',NULL,'shell','x','done',4,9);
        "#).unwrap();
        drop(db);
        let (rows, jobs) = read(&file, 5, "/repo").unwrap();
        let busy: Vec<_> = rows.iter().map(|r| (r.id.as_str(), r.busy)).collect();
        let all = [("a", true), ("b", false), ("c", true), ("d", false), ("f", true), ("g", true)];
        assert_eq!(busy, all);
        // While a tool runs or asks, its turn is suspended.
        let held: Vec<_> = rows.iter().filter(|r| r.held).map(|r| r.id.as_str()).collect();
        assert_eq!(held, ["f", "g"]);
        let (asks, since) = rows[4].asks.as_ref().unwrap();
        assert_eq!((asks.questions[0].many, *since), (true, 1798420000000));
        assert_eq!((rows[5].asks.is_none(), rows[5].commands.as_slice()), (true, &["mkdir made".into()][..]));
        assert_eq!((rows[0].context, rows[0].model.as_deref()), (12, Some("m1")));
        assert_eq!((rows[0].steps[0].label.as_str(), rows[0].steps[0].took), ("npm test", None));
        assert_eq!(jobs.len(), 1);
        assert_eq!(rows[0].terminal.as_deref(), Some("0123456789abcdef"));
        assert_eq!(rows[2].terminal.as_deref(), Some("fedcba9876543210"));
        assert_eq!(rows[1].terminal, None);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
