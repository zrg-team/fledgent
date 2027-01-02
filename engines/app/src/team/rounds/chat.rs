//! Team rooms point to real agent terminals. The client owns the conversation,
//! its tools and its log. The native session survives a terminal replacement.
use super::{documents, edit, finish, Job, Store};
use crate::{
    fault::Res,
    service::{work::MAIN, Service},
    terminal::About,
    types::Agent,
};
use fledgent_js as js;
use rusqlite::{params, OptionalExtension};
use serde_json::json;
use std::{
    sync::Arc,
    thread,
    time::{Duration, Instant},
};

#[derive(Default)]
struct Link {
    terminal: Option<String>,
    native: Option<String>,
}

fn load(s: &Store, job: &Job) -> Res<Option<Link>> {
    s.transaction(|| {
        let row =
            s.db.query_row(
                "SELECT client,terminal FROM team_terminals
             WHERE agent=? AND question=? AND member=?",
                params![job.key.0, job.parent, job.member],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
            )
            .optional()?;
        let Some((client, terminal)) = row else {
            return Ok(Some(Link::default()));
        };
        if client != job.client.name() {
            return Ok(None);
        }
        let chat = documents::Chat::read(s, &job.key.0, &job.parent)?;
        let person =
            chat.participants.into_iter().find(|p| p.agent_id == job.member).ok_or(js::Wrong)?;
        if person.session_id.is_some() && person.client != job.client {
            return Ok(None);
        }
        Ok(Some(Link { terminal: Some(terminal), native: person.session_id }))
    })
}

/// The client can announce its ID well before it finishes the first turn.
/// Persist it immediately, including when a permission prompt is still open.
fn remember(app: &Service, job: &Job, terminal: &str, key: &str) -> Res<()> {
    let s = app.pool.get()?;
    let previous = documents::transaction(&s, || {
        // A quiet turn can finish before the client publishes its ID. Only
        // the current terminal for this chat may update the session link.
        if !s.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM team_terminals
             WHERE agent=? AND question=? AND member=? AND terminal=? AND client=?)",
            params![job.key.0, job.parent, job.member, terminal, job.client.name()],
            |row| row.get::<_, bool>(0),
        )? {
            return Ok(None);
        }
        let mut chat = documents::Chat::read(&s, &job.key.0, &job.parent)?;
        let person =
            chat.participants.iter_mut().find(|p| p.agent_id == job.member).ok_or(js::Wrong)?;
        if let Some(expected) = &person.session_id {
            if expected != key || person.client != job.client {
                return Err(crate::fault!("wrongSession"));
            }
            // Only retire the previous terminal card after the client has
            // confirmed its identity. A running process is never closed here.
            let prior = chat
                .messages
                .iter()
                .rev()
                .filter(|r| r["id"] != job.key.1)
                .flat_map(|r| r["answers"].as_array().into_iter().flatten())
                .filter(|a| a["member"] == job.member)
                .find_map(|a| a["session"].as_str());
            return Ok(prior.filter(|p| *p != terminal).map(str::to_owned));
        }
        person.client = job.client;
        person.session_id = Some(key.to_owned());
        chat.save(&s)?;
        Ok(None)
    })?;
    if let Some(old) = previous {
        if app.terminals.agents()?.iter().any(|t| {
            t.id == old
                && t.ended.is_some()
                && t.agent == job.key.0
                && t.member.as_deref() == job.role()
                && t.client == job.client
                && t.resume.as_deref() == Some(key)
        }) {
            app.terminals.end(&old);
        }
    }
    Ok(())
}

fn attached(app: &Service, job: &Job, id: &str) -> Res<Option<About>> {
    Ok(app.terminals.agents()?.into_iter().find(|t| {
        t.id == id
            && t.agent == job.key.0
            && t.client == job.client
            && t.member.as_deref() == job.role()
            && t.ended.is_none()
    }))
}

/// If several messages are in flight, they share a transcript boundary.
/// Their ordinal also handles clients which log input only after accepting it.
#[derive(Clone, Copy, Default)]
pub(super) struct Position {
    from: u64,
    preceding: u32,
}

fn position(app: &Service, job: &Job, terminal: &str, key: &str) -> Res<Position> {
    let in_flight = app.pool.get()?.db.query_row(
        "SELECT offset,preceding FROM team_deliveries WHERE terminal=? ORDER BY rowid DESC LIMIT 1",
        [terminal],
        |r| Ok(Position {
            from: r.get::<_, i64>(0)? as u64,
            preceding: r.get::<_, u32>(1)? + 1,
        })
    ).optional()?;
    if let Some(pos) = in_flight {
        return Ok(pos);
    }
    let page = app.chat_page(job.client, key, 0)?;
    Ok(Position { from: page["to"].as_u64().ok_or(js::Wrong)?, preceding: 0 })
}

fn record(
    app: &Service,
    job: &Job,
    terminal: &str,
    pos: Position,
    seen: Option<&str>,
) -> Res<bool> {
    let mut recorded = false;
    edit(app, job, |s, answer| {
        s.db.execute(
            "INSERT INTO team_terminals(agent,question,member,client,terminal,seen)
             VALUES(?,?,?,?,?,?) ON CONFLICT(agent,question,member) DO UPDATE SET
             terminal=excluded.terminal,seen=COALESCE(excluded.seen,team_terminals.seen)",
            params![job.key.0, job.parent, job.member, job.client.name(), terminal, seen],
        )?;
        s.db.execute(
            "INSERT INTO team_deliveries(agent,message,member,terminal,offset,preceding)
             VALUES(?,?,?,?,?,?)",
            params![job.key.0, job.key.1, job.member, terminal, pos.from as i64, pos.preceding],
        )?;
        answer["session"] = json!(terminal);
        answer["state"] = json!("working");
        answer.as_object_mut().ok_or(js::Wrong)?.remove("waiting");
        recorded = true;
        Ok(())
    })?;
    Ok(recorded)
}

/// Reopen the designer, or the agent of a chat about a work, from this chat's own saved identity. There is
/// no new user turn, delivery or transcript entry until the user sends a message.
pub(super) fn open_setup(
    app: &Arc<Service>,
    s: &Store,
    a: &Agent,
    root: &str,
    turn: &str,
) -> Res<String> {
    use super::setup::DESIGNER;
    // Serialize with ask/leave so a late launch cannot escape chat cleanup.
    let state = app.team.0.lock();
    js::ensure(!state.closed)?;
    let (client, native, previous, busy, who) = s.transaction(|| {
        let chat = documents::Chat::read(s, &a.id, root)?;
        let [person] = chat.participants.as_slice() else { return Err(js::Wrong.into()) };
        let last = chat.messages.last().ok_or(js::Wrong)?;
        js::ensure(if person.agent_id == DESIGNER {
            chat.setup.is_some() && last["mode"] == "describe"
        } else {
            last.get("work").is_some()
        })?;
        if last["id"] != turn {
            return Err(crate::fault!("dataChanged"));
        }
        let previous = s.db.query_row(
            "SELECT terminal FROM team_terminals WHERE agent=? AND question=? AND member=? AND client=?",
            params![a.id, root, person.agent_id, person.client.name()],
            |r| r.get::<_, String>(0),
        ).optional()?.ok_or_else(|| crate::fault!("terminalGone"))?;
        let busy = matches!(last["answers"][0]["state"].as_str(), Some("sending" | "queued" | "working"));
        Ok((person.client, person.session_id.clone(), previous, busy, person.agent_id.clone()))
    })?;
    let role = Some(who.as_str()).filter(|id| *id != DESIGNER && *id != MAIN);
    let live = app.terminals.agents()?.into_iter().find(|t| {
        t.agent == a.id
            && t.client == client
            && t.member.as_deref() == role
            && t.ended.is_none()
            && (t.id == previous || (native.is_some() && t.resume == native))
    });
    let (id, started) = if let Some(live) = live {
        (live.id, false)
    } else {
        if busy {
            return Err(crate::fault!("terminalBusy"));
        }
        let key = native
            .filter(|id| !id.is_empty() && id != "last")
            .ok_or_else(|| crate::fault!("terminalGone"))?;
        (app.start_chat(a, client, role, room(&who, root), Some(key), None)?, true)
    };
    if id != previous {
        let attached = s.db.execute(
            "UPDATE team_terminals SET terminal=? WHERE agent=? AND question=? AND member=? AND terminal=?",
            params![id, a.id, root, who, previous],
        );
        if !matches!(attached, Ok(1)) {
            if started {
                app.terminals.end(&id);
            }
            return Err(crate::fault!("dataChanged"));
        }
    }
    Ok(id)
}

/// The main agent has an ordinary session. It knows nothing of a chat, and the user can go on with it
/// like with any other.
fn room<'a>(who: &str, root: &'a str) -> Option<&'a str> {
    Some(root).filter(|_| who != MAIN)
}

/// Reopening a chat or submitting another message revokes its pending close,
/// including one requested by another app window.
pub(super) fn stay(s: &Store, agent: &str, root: &str) -> Res<()> {
    s.db.execute("DELETE FROM team_departures WHERE agent=? AND question=?", params![agent, root])?;
    Ok(())
}

/// Check on leave, at startup and when the last observer for a turn finishes.
/// Keep native session links and each member's read position for the next visit.
pub(super) fn close_if_left(app: &Arc<Service>, s: &Store, agent: &str, root: &str) -> Res<()> {
    let Some(turn) = departure(s, agent, root)? else { return Ok(()) };
    {
        let state = app.team.0.lock();
        if state.closed || departure(s, agent, root)?.as_ref() != Some(&turn) {
            return Ok(());
        }
        // Read the file and its index at the same revision while another
        // member can be publishing a reply in a different window.
        let chat = s.transaction(|| documents::Chat::read(s, agent, root))?;
        if !chat.messages.last().is_some_and(|r| r["id"] == turn) {
            return Ok(());
        }
        for round in &chat.messages {
            let id = round["id"].as_str().ok_or(js::Wrong)?;
            // An early pass can still be learning a native session ID.
            if state.open.contains_key(&(agent.to_owned(), id.to_owned())) {
                return Ok(());
            }
            // A different window may still be submitting input or recording
            // a reply. The newest turn alone does not cover earlier members.
            let pending = round["answers"]
                .as_array()
                .ok_or(js::Wrong)?
                .iter()
                .any(|a| matches!(a["state"].as_str(), Some("sending" | "queued" | "working")));
            if pending
                && (Dispatch::alive(s, agent, id)?
                    || s.db.query_row(
                        "SELECT EXISTS(SELECT 1 FROM team_deliveries WHERE agent=? AND message=?)",
                        params![agent, id],
                        |r| r.get::<_, bool>(0),
                    )?)
            {
                return Ok(());
            }
        }
    }
    // The last chat observer is gone. A user may still be running a command
    // in the side panel. Do not hold the team lock or a write transaction
    // while asking the client whether that work has finished.
    if !release_if_idle(app, s, agent, root, &turn)? {
        let weak = Arc::downgrade(app);
        let (agent, root) = (agent.to_owned(), root.to_owned());
        thread::spawn(move || loop {
            thread::sleep(Duration::from_secs(1));
            let Some(app) = weak.upgrade() else { break };
            if app.team.0.lock().closed {
                break;
            }
            let Ok(s) = app.pool.get() else { break };
            if release_if_idle(&app, &s, &agent, &root, &turn).unwrap_or(false) {
                break;
            }
        });
    }
    Ok(())
}

fn departure(s: &Store, agent: &str, root: &str) -> Res<Option<String>> {
    Ok(s.db
        .query_row(
            "SELECT turn FROM team_departures WHERE agent=? AND question=?",
            params![agent, root],
            |r| r.get(0),
        )
        .optional()?)
}

fn release_if_idle(app: &Service, s: &Store, agent: &str, root: &str, turn: &str) -> Res<bool> {
    if departure(s, agent, root)?.as_deref() != Some(turn) {
        return Ok(true);
    }
    let terminals = owned(s, agent, root)?;
    let all = app.terminals.agents()?;
    let active: Vec<_> = all
        .iter()
        .filter(|t| {
            t.agent == agent && t.ended.is_none() && terminals.iter().any(|(id, _, _)| t.id == *id)
        })
        .collect();
    if app.chat_busy(&s.get(agent)?.root, &active)? {
        return Ok(false);
    }
    // Shutdown detaches the terminals. Leave the departure for the next window
    // if shutdown began while we were checking the client.
    let state = app.team.0.lock();
    if state.closed {
        return Ok(true);
    }
    // A concurrent enter or send cancels this departure, even in another window.
    s.transaction(|| {
        if departure(s, agent, root)?.as_deref() == Some(turn) {
            release(app, agent, terminals)?;
            stay(s, agent, root)?;
        }
        Ok(true)
    })
}

/// Navigation lets Team replies finish. Member setup has its own explicit
/// cancellation policy because its draft tools belong to the open editor.
pub(super) fn leave(app: &Arc<Service>, s: &Store, agent: &str, root: &str, turn: &str) -> Res<()> {
    let state = app.team.0.lock();
    let terminals = documents::transaction(s, || {
        let exists = s.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM team_questions WHERE agent=? AND id=?)",
            [agent, root],
            |r| r.get::<_, bool>(0),
        )?;
        if !exists {
            return Ok(Vec::new());
        }
        let mut chat = documents::Chat::read(s, agent, root)?;
        if !chat.messages.last().is_some_and(|r| r["id"] == turn) {
            return Ok(Vec::new());
        }
        // The sessions of a chat about a work are ordinary ones and stay open like them.
        if chat.messages[0].get("work").is_some() {
            return Ok(Vec::new());
        }
        if chat.setup.is_none() && chat.messages[0]["mode"] != "describe" {
            s.db.execute(
                "INSERT INTO team_departures(agent,question,turn) VALUES(?,?,?)
                 ON CONFLICT(agent,question) DO UPDATE SET turn=excluded.turn",
                params![agent, root, turn],
            )?;
            return Ok(Vec::new());
        }
        let mut changed = false;
        for round in &mut chat.messages {
            let id = round["id"].as_str().ok_or(js::Wrong)?.to_owned();
            let mut stopped = false;
            for answer in round["answers"].as_array_mut().ok_or(js::Wrong)? {
                if !matches!(answer["state"].as_str(), Some("sending" | "queued" | "working")) {
                    continue;
                }
                answer["state"] = json!("stopped");
                answer["at"] = json!(crate::types::now() as i64);
                answer.as_object_mut().ok_or(js::Wrong)?.remove("waiting");
                stopped = true;
            }
            if !stopped {
                continue;
            }
            if let Some(submission) = state.open.get(&(agent.to_owned(), id.clone())) {
                submission.stop.now();
            }
            s.db.execute("DELETE FROM team_deliveries WHERE agent=? AND message=?", [agent, &id])?;
            s.db.execute(
                "UPDATE team_questions SET body=? WHERE agent=? AND id=?",
                params![documents::index(round)?, agent, id],
            )?;
            changed = true;
        }
        if changed {
            chat.save(s)?;
        }
        owned(s, agent, root)
    })?;
    drop(state);
    release(app, agent, terminals)?;
    close_if_left(app, s, agent, root)
}

type ChatTerminal = (String, String, Option<String>);

/// Includes idle members and terminals reopened without submitting a new turn.
pub(super) fn owned(s: &Store, agent: &str, root: &str) -> Res<Vec<ChatTerminal>> {
    let mut query = s.db.prepare_cached(
        "SELECT terminal,client,member FROM team_terminals WHERE agent=? AND question=?",
    )?;
    let mut rows = query.query([agent, root])?;
    let mut owned = Vec::new();
    while let Some(row) = rows.next()? {
        let member: String = row.get(2)?;
        let role = (member != super::setup::DESIGNER && member != MAIN).then_some(member);
        owned.push((row.get::<_, String>(0)?, row.get::<_, String>(1)?, role));
    }
    Ok(owned)
}

pub(super) fn release(app: &Service, agent: &str, terminals: Vec<ChatTerminal>) -> Res<()> {
    if !terminals.is_empty() {
        for t in app.terminals.agents()? {
            if t.agent == agent
                && terminals.iter().any(|(id, client, member)| {
                    t.id == *id && t.member == *member && t.client.name() == *client
                })
            {
                app.terminals.end(&t.id);
            }
        }
    }
    Ok(())
}

/// The terminal and its native session outlive an app window. Reconnect only
/// the observer, never replay the task or type anything on window startup.
pub(in crate::team) fn reconnect(
    app: &Arc<Service>,
    s: &Store,
    agent: &str,
    root: Option<&str>,
) -> Res<()> {
    let mut q = s.db.prepare_cached(
        "SELECT t.question,t.member,t.client,d.terminal,d.offset,q.body,d.preceding FROM team_deliveries d
         JOIN team_terminals t ON t.agent=d.agent AND t.member=d.member AND t.terminal=d.terminal
         JOIN team_questions q ON q.agent=d.agent AND q.id=d.message
         WHERE d.agent=?1 AND (?2 IS NULL OR t.question=?2)",
    )?;
    let mut rows = q.query(params![agent, root])?;
    let mut observers = Vec::new();
    while let Some(row) = rows.next()? {
        let round = js::parse(&row.get::<_, String>(5)?)?;
        let key = (agent.to_owned(), round["id"].as_str().ok_or(js::Wrong)?.to_owned());
        let member: String = row.get(1)?;
        let answers = round["answers"].as_array().ok_or(js::Wrong)?;
        let Some(index) =
            answers.iter().position(|a| a["member"] == member && a["state"] == "working")
        else {
            continue;
        };
        observers.push(Job {
            key,
            member,
            client: serde_json::from_value(json!(row.get::<_, String>(2)?))?,
            index,
            stop: Default::default(),
            parent: row.get(0)?,
            mode: round["mode"].as_str().unwrap_or("ask").to_owned(),
            group: answers.len() > 1,
            work: round.get("work").is_some(),
            instruction: Default::default(),
            reconnect: Some((
                row.get(3)?,
                Position { from: row.get::<_, i64>(4)? as u64, preceding: row.get(6)? },
            )),
        });
    }
    if observers.is_empty() {
        return Ok(());
    }
    let mut state = app.team.0.lock();
    if state.closed {
        return Ok(());
    }
    let existing: std::collections::HashSet<_> = state.open.keys().cloned().collect();
    for mut job in observers {
        if existing.contains(&job.key) {
            continue;
        }
        let submission = state.open.entry(job.key.clone()).or_default();
        job.stop = submission.stop.clone();
        submission.remaining += 1;
        super::dispatch(app, &mut state, job);
    }
    Ok(())
}

/// Marks the submitting window while its recipients start or accept input.
/// A crashed window cannot block a subsequent send.
pub(super) struct Dispatch {
    file: std::fs::File,
    path: std::path::PathBuf,
}
impl Dispatch {
    fn path(s: &Store, agent: &str, key: &str) -> std::path::PathBuf {
        let name = crate::project::hash(format!("{agent}\0{key}"));
        std::path::Path::new(&s.dir).join(format!("team-{name}.lock"))
    }
    pub(super) fn new(s: &Store, agent: &str, key: &str) -> Res<Self> {
        let path = Self::path(s, agent, key);
        let file = std::fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(&path)?;
        file.try_lock().map_err(std::io::Error::from)?;
        Ok(Self { file, path })
    }
    fn alive(s: &Store, agent: &str, key: &str) -> Res<bool> {
        let path = Self::path(s, agent, key);
        let file = match std::fs::File::open(&path) {
            Ok(file) => file,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(false),
            Err(e) => return Err(e.into()),
        };
        match file.try_lock() {
            Ok(()) => {
                drop(file);
                let _ = std::fs::remove_file(path);
                Ok(false)
            }
            Err(std::fs::TryLockError::WouldBlock) => Ok(true),
            Err(std::fs::TryLockError::Error(e)) => Err(e.into()),
        }
    }
}
impl Drop for Dispatch {
    fn drop(&mut self) {
        let _ = self.file.unlock();
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Keep one paste and Enter together across windows. Once a write lands,
/// the next message may enter that session while the agent is still working.
fn writing(app: &Service, job: &Job) -> Res<bool> {
    let s = app.pool.get()?;
    let mut query = s.db.prepare_cached(
        "SELECT r.id
        FROM team_questions r, json_each(r.body,'$.answers') a
        WHERE r.agent=?1 AND (r.id=?2 OR json_extract(r.body,'$.parent')=?2)
        AND r.rowid < (SELECT rowid FROM team_questions WHERE agent=?1 AND id=?3)
        AND json_extract(r.body,'$.live')=1 AND json_extract(a.value,'$.member')=?4
        AND json_extract(a.value,'$.state') IN ('sending','queued')",
    )?;
    let mut rows = query.query(params![job.key.0, job.parent, job.key.1, job.member])?;
    while let Some(row) = rows.next()? {
        let key = row.get::<_, String>(0)?;
        if Dispatch::alive(&s, &job.key.0, &key)? {
            return Ok(true);
        }
    }
    Ok(false)
}
const POLL: Duration = Duration::from_millis(180);
fn write(app: &Service, terminal: &str, text: &str) -> Res<()> {
    app.terminals.ask(&json!({"op":"terminalWrite","id":terminal,"text":text}))
}

fn needs_attention(app: &Service, job: &Job, terminal: &str, waiting: bool) -> Res<()> {
    edit(app, job, |_, a| {
        a["session"] = json!(terminal);
        a["waiting"] = json!(waiting);
        Ok(())
    })
}

/// Use the same bracketed paste and separate Enter as the interactive send box.
fn send(app: &Service, job: &Job, terminal: &str, text: &str) -> Res<()> {
    let clean = text.replace(|c: char| c.is_control() && c != '\n', " ");
    write(app, terminal, &format!("\x1b[200~{clean}\x1b[201~"))?;
    thread::sleep(Duration::from_millis(180));
    if job.stop.is_set() {
        write(app, terminal, "\x1b")?;
    } else {
        write(app, terminal, "\r")?;
    }
    Ok(())
}

pub(super) fn deliver(app: &Arc<Service>, a: &Agent, job: &Job) -> Res<()> {
    if let Some((terminal, pos)) = &job.reconnect {
        return observe(app, a, job, terminal, *pos);
    }
    while writing(app, job)? {
        if job.stop.is_set() {
            return finish(app, job, "stopped", None);
        }
        thread::sleep(Duration::from_millis(40));
    }
    let Some(mut chat) = load(&*app.pool.get()?, job)? else {
        return finish(app, job, "skipped", Some("clientChanged"));
    };
    let mut pos = Position::default();
    // Sessions can also be reopened on the Sessions page. Reuse that process
    // only when the client, project, member and native session all match.
    if let Some(key) = &chat.native {
        if let Some(live) = app.terminals.agents()?.into_iter().find(|t| {
            t.agent == job.key.0
                && t.client == job.client
                && t.member.as_deref() == job.role()
                && t.resume.as_ref() == Some(key)
                && t.ended.is_none()
        }) {
            chat.terminal = Some(live.id);
        }
    }
    if let Some(id) = chat.terminal.as_deref() {
        let mut attention = false;
        let started = Instant::now();
        loop {
            if job.stop.is_set() {
                return finish(app, job, "stopped", None);
            }
            let Some(about) = attached(app, job, id)? else {
                // Snapshot the saved transcript tail before resuming the client.
                chat.terminal = None;
                if let Some(key) = &chat.native {
                    let page = app.chat_page(job.client, key, 0)?;
                    pos.from = page["to"].as_u64().ok_or(js::Wrong)?;
                }
                break;
            };
            let activity = app.chat_activity(&a.root, &about)?;
            if let Some((key, state)) = &activity {
                if chat.native.as_ref().is_some_and(|expected| expected != key) {
                    return Err(crate::fault!("wrongSession"));
                }
                // Never type into an approval prompt, or into a client
                // which has not yet positively identified this session.
                if state == "idle" || state == "working" {
                    pos = position(app, job, id, key)?;
                    break;
                }
            }
            let waiting = activity.as_ref().is_some_and(|(_, state)| state == "waiting")
                || started.elapsed().as_secs() > 8;
            if waiting != attention {
                needs_attention(app, job, id, waiting)?;
                attention = waiting;
            }
            thread::sleep(POLL);
        }
    }
    if job.stop.is_set() {
        return finish(app, job, "stopped", None);
    }
    let recover = chat.terminal.is_none() && chat.native.is_none();
    let context = crate::team::room::context(
        &*app.pool.get()?,
        &job.key.0,
        &job.parent,
        &job.key.1,
        &job.member,
        &job.mode,
        recover,
        job.group,
    )?;
    let mut text = context.text;
    if job.group {
        text += &format!("[Team {}] ", crate::team::pass::tag(&job.key.1));
    }
    text += &job.instruction;
    let started = chat.terminal.is_none();
    let terminal = if let Some(id) = chat.terminal {
        send(app, job, &id, &text)?;
        id
    } else {
        let room = room(&job.member, &job.parent);
        app.start_chat(a, job.client, job.role(), room, chat.native, Some(text))?
    };
    // Startup can finish after leaving. A stopped answer cannot claim a new process.
    let saved = record(app, job, &terminal, pos, context.seen.as_deref());
    if started && !matches!(saved, Ok(true)) {
        app.terminals.end(&terminal);
    }
    if !saved? {
        return Ok(());
    }
    observe(app, a, job, &terminal, pos)
}

/// Only conversational text after this user turn enters the room. Tool inputs,
/// results and permission prompts remain in the member's own session.
fn observe(app: &Service, a: &Agent, job: &Job, id: &str, pos: Position) -> Res<()> {
    let mut from = pos.from;
    let mut turn = crate::team::stream::Turn::new(pos.preceding);
    let screen_reply = crate::clients::own(job.client).screen_reply();
    let mut preview = None;
    // Clear a stale waiting hint if an approval happened while the app was closed.
    let mut attention = if job.reconnect.is_some() { None } else { Some(false) };
    let mut last_key = None;
    let start = Instant::now();
    loop {
        if app.team.0.lock().closed {
            return Ok(());
        }
        // A second window may have completed or interrupted the same turn.
        let latest = app.pool.get()?.db.query_row(
            "SELECT NOT EXISTS(SELECT 1 FROM team_deliveries newer WHERE newer.terminal=d.terminal
                AND newer.rowid>d.rowid) FROM team_deliveries d
             WHERE d.terminal=? AND d.agent=? AND d.message=? AND d.member=?",
            params![id,job.key.0,job.key.1,job.member], |r| r.get::<_,bool>(0)
        ).optional()?;
        let Some(latest) = latest else {
            // A fast first-turn pass consumes the delivery before the native
            // ID is visible. Finish linking the session without sending input.
            if job.group
                && last_key.is_none()
                && !job.stop.is_set()
                && start.elapsed() < Duration::from_secs(8)
            {
                if let Some(about) = attached(app, job, id)? {
                    if let Some((key, _)) = app.chat_activity(&a.root, &about)? {
                        remember(app, job, id, &key)?;
                    } else {
                        thread::sleep(POLL);
                        continue;
                    }
                }
            }
            return Ok(());
        };
        if job.stop.is_set() {
            if latest && attached(app, job, id)?.is_some() {
                let _ = write(app, id, "\x1b");
            }
            return finish(app, job, "stopped", None);
        }
        let about = attached(app, job, id)?;
        let activity = if let Some(about) = &about {
            app.chat_activity(&a.root, about)?
        } else if job.reconnect.is_some() {
            // A client can save its reply and exit while the app is away.
            // Read only this pending delivery's saved session, without a launch.
            load(&*app.pool.get()?, job)?
                .filter(|link| link.terminal.as_deref() == Some(id))
                .and_then(|link| link.native)
                .map(|key| (key, "ended".to_owned()))
        } else {
            None
        };
        let mut waiting = start.elapsed().as_secs() > 8;
        if let Some((key, state)) = activity {
            if last_key.as_ref().is_some_and(|k| k != &key) {
                return Err(crate::fault!("wrongSession"));
            }
            if last_key.is_none() {
                remember(app, job, id, &key)?;
                last_key = Some(key.clone());
            }
            // A long-running tool or a slow transcript is not an approval request.
            waiting = state == "waiting";
            if let Ok(page) = app.chat_page(job.client, &key, from) {
                from = page["to"].as_u64().ok_or(js::Wrong)?;
                let changed = turn.push(&page)?;
                if turn.next && turn.empty() {
                    return finish(app, job, "continued", None);
                }
                let more = !turn.next && page["more"] == true;
                let done = !more && turn.finished(&state, about.is_none());
                if done && !turn.empty() {
                    return match turn.reply(job.group, true) {
                        Some(reply) => finish(app, job, "done", Some(&reply)),
                        None => finish(app, job, "quiet", None),
                    };
                }
                if changed {
                    preview = None;
                    super::progress(app, job, turn.reply(job.group, false));
                }
                if more {
                    continue;
                }
                if latest && !waiting && !turn.confirmed {
                    let text =
                        screen_reply.zip(turn.prompt.as_deref()).and_then(|(render, prompt)| {
                            let frame = app.terminals.tail(id, start)?;
                            render(&frame, prompt, turn.blocks())
                        });
                    if let Some(text) = text.filter(|text| preview.as_ref() != Some(text)) {
                        let combined = match turn.reply(job.group, false) {
                            Some(previous) => format!("{previous}\n\n{text}"),
                            None => text.clone(),
                        };
                        super::progress(app, job, Some(combined));
                        preview = Some(text);
                    }
                }
                if preview.is_some() && (waiting || !latest || turn.confirmed) {
                    preview = None;
                    super::progress(app, job, turn.reply(job.group, false));
                }
            }
        }
        if about.is_none() {
            return finish(app, job, "stopped", None);
        }
        if Some(waiting) != attention {
            needs_attention(app, job, id, waiting)?;
            attention = Some(waiting);
        }
        thread::sleep(POLL);
    }
}
