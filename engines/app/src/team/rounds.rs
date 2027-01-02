//! Dispatch Team messages to persistent interactive project terminals.
//! Member setup uses the project client and its own preview tools.
mod chat;
mod recovery;
use super::{
    documents::{self, Chat},
    member, read, setup,
};
use crate::{
    fault,
    fault::Res,
    programs::Stop,
    service::{
        files,
        work::{self as works, MAIN},
        Service,
    },
    store::Store,
    types::{now, Agent, Client},
};
pub(super) use chat::reconnect;
use fledgent_js as js;
use parking_lot::Mutex;
use rusqlite::params;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
    thread,
};

#[derive(Default)]
pub(crate) struct Queue(Mutex<State>);
#[derive(Default)]
struct State {
    open: HashMap<(String, String), Submission>,
    closed: bool,
}
#[derive(Default)]
struct Submission {
    stop: Stop,
    remaining: usize,
    partial: HashMap<usize, PartialReply>,
    // Only the submitting window owns the unsent work. Observers never take it over.
    _dispatch: Option<chat::Dispatch>,
}
impl Queue {
    pub(crate) fn watching(&self, project: &str, turn: &str) -> bool {
        self.0.lock().open.contains_key(&(project.to_owned(), turn.to_owned()))
    }

    pub fn close(&self) {
        let mut state = self.0.lock();
        state.closed = true;
        for submission in state.open.values() {
            submission.stop.now()
        }
    }
}
struct Job {
    key: (String, String),
    member: String,
    client: Client,
    index: usize,
    stop: Stop,
    reconnect: Option<(String, chat::Position)>,
    instruction: Arc<String>,
    group: bool,
    parent: String,
    mode: String,
    /// The message is about a work, so its answer says what came of it.
    work: bool,
}
impl Job {
    fn role(&self) -> Option<&str> {
        (self.mode != "describe" && self.member != MAIN).then_some(self.member.as_str())
    }
}
#[cfg(test)]
pub(super) fn active(app: &Service, project: &str) -> bool {
    app.team.0.lock().open.keys().any(|(id, _)| id == project)
}
#[derive(Clone)]
pub(super) struct PartialReply {
    at: i64,
    text: Arc<str>,
}

// The same recipient index as the final answer. Replacing the content of a
// reply should not move it on the timeline while other members are speaking.
fn progress(app: &Service, job: &Job, text: Option<String>) {
    let mut state = app.team.0.lock();
    let Some(work) = state.open.get_mut(&job.key) else { return };
    if let Some(text) = text {
        let at = work.partial.get(&job.index).map_or_else(|| now() as i64, |p| p.at);
        work.partial.insert(job.index, PartialReply { at, text: text.into() });
    } else {
        work.partial.remove(&job.index);
    }
}

pub(super) type Open = HashMap<String, HashMap<usize, PartialReply>>;

/// Snapshot before reading the answers. A worker that finishes during the read
/// still gets a last poll. Never hold the worker lock while reading the store.
pub(super) fn open(app: &Service, project: &str) -> Open {
    app.team
        .0
        .lock()
        .open
        .iter()
        .filter(|((p, _), _)| p == project)
        .map(|((_, k), work)| (k.clone(), work.partial.clone()))
        .collect()
}

/// A draft reply is for the live view only. It never rewrites the chat file
/// or enters the other members' context. A completed answer always wins.
pub(super) fn show_partial(open: &Open, questions: &mut [Value]) {
    for round in questions {
        let Some(parts) = round["id"].as_str().and_then(|id| open.get(id)) else { continue };
        for (&index, reply) in parts {
            let answer = &mut round["answers"][index];
            if answer["state"] == "working" {
                answer["partial"] = json!(reply.text.as_ref());
                answer["at"] = json!(reply.at);
            }
        }
    }
}
pub(super) fn changed(
    s: &Store,
    project: &str,
    open: &Open,
    previous: &[Value],
) -> Res<Vec<Value>> {
    let mut ids: HashSet<_> = open.keys().cloned().collect();
    ids.extend(previous.iter().filter_map(|v| v.as_str().map(str::to_owned)));
    let mut statement =
        s.db.prepare_cached("SELECT body FROM team_questions WHERE agent=? AND id=?")?;
    let mut rows = Vec::new();
    for key in ids {
        let mut found = statement.query([project, &key])?;
        if let Some(row) = found.next()? {
            let entry = js::parse(&row.get::<_, String>(0)?)?;
            rows.push(hydrate(s, project, entry)?);
        }
    }
    rows.sort_by_key(|r| std::cmp::Reverse(r["at"].as_i64()));
    Ok(rows)
}

pub(super) fn history(s: &Store, project: &str) -> Res<Vec<Value>> {
    s.transaction(|| {
        let mut st = s.db.prepare_cached(
            "SELECT body FROM team_questions WHERE agent=? ORDER BY at DESC,rowid DESC",
        )?;
        let mut rows = st.query([project])?;
        // Load each file once, retaining the original interleaving of different chats.
        let mut messages = HashMap::new();
        let mut result = Vec::new();
        while let Some(row) = rows.next()? {
            let entry = js::parse(&row.get::<_, String>(0)?)?;
            if entry.get("text").is_some() {
                result.push(entry);
                continue;
            }
            let id = entry["id"].as_str().ok_or(js::Wrong)?;
            if !messages.contains_key(id) {
                let root = entry["parent"].as_str().unwrap_or(id);
                for round in Chat::read(s, project, root)?.messages {
                    messages.insert(round["id"].as_str().ok_or(js::Wrong)?.to_owned(), round);
                }
            }
            result.push(messages.remove(id).ok_or(js::Wrong)?);
        }
        Ok(result)
    })
}
fn hydrate(s: &Store, project: &str, entry: Value) -> Res<Value> {
    if entry.get("text").is_some() {
        return Ok(entry);
    }
    let id = entry["id"].as_str().ok_or(js::Wrong)?;
    let root = entry["parent"].as_str().unwrap_or(id);
    Chat::read(s, project, root)?
        .messages
        .into_iter()
        .find(|r| r["id"] == id)
        .ok_or_else(|| js::Wrong.into())
}

fn one(s: &Store, project: &str, key: &str) -> Res<Value> {
    s.transaction(|| {
        let text: String = s.db.query_row(
            "SELECT body FROM team_questions WHERE agent=? AND id=?",
            [project, key],
            |r| r.get(0),
        )?;
        hydrate(s, project, js::parse(&text)?)
    })
}
/// All member updates are read-modify-write transactions. Two observers (two
/// windows) may see the same completion. A finished answer is immutable.
fn edit(app: &Service, job: &Job, f: impl FnOnce(&Store, &mut Value) -> Res<()>) -> Res<()> {
    let s = app.pool.get()?;
    let (id, key) = &job.key;
    documents::transaction(&s, || {
        let mut chat = Chat::read(&s, id, &job.parent)?;
        let round = chat.messages.iter_mut().find(|r| r["id"] == *key).ok_or(js::Wrong)?;
        let answer = &mut round["answers"][job.index];
        if !matches!(answer["state"].as_str(), Some("working" | "sending" | "queued")) {
            return Ok(());
        }
        f(&s, answer)?;
        s.db.execute(
            "UPDATE team_questions SET body=? WHERE agent=? AND id=?",
            params![documents::index(round)?, id, key],
        )?;
        chat.save(&s)
    })
}
fn finish(app: &Service, job: &Job, state: &str, text: Option<&str>) -> Res<()> {
    // Keep a live bubble in its original place when a different member finishes first.
    let first = if state == "done" {
        app.team
            .0
            .lock()
            .open
            .get(&job.key)
            .and_then(|work| work.partial.get(&job.index))
            .map(|reply| reply.at)
    } else {
        None
    };
    let came = if job.work { came_of(app, job, state) } else { None };
    edit(app, job, |s, answer| {
        if let Some((made, changed)) = came {
            if !made.is_empty() {
                answer["made"] = json!(made);
            }
            if changed {
                answer["changed"] = json!(true);
            }
        }
        answer["state"] = json!(state);
        answer["at"] = json!(first.unwrap_or_else(|| now() as i64));
        answer.as_object_mut().ok_or(js::Wrong)?.remove("waiting");
        if let Some(text) = text {
            answer["text"] = json!(text)
        }
        s.db.execute(
            "DELETE FROM team_deliveries WHERE agent=? AND message=? AND member=?",
            params![job.key.0, job.key.1, job.member],
        )?;
        Ok(())
    })
}
/// The versions that are there now and were not before. The user can be in another project by then, so
/// they belong to the message and not to what is on the screen.
fn came_of(app: &Service, job: &Job, state: &str) -> Option<(Vec<Value>, bool)> {
    if state == "skipped" {
        return None;
    }
    let (a, round, session) = {
        let s = app.pool.get().ok()?;
        let a = s.get(&job.key.0).ok()?;
        let chat = s.transaction(|| Chat::read(&s, &a.id, &job.parent)).ok()?;
        let person = chat.participants.into_iter().find(|p| p.agent_id == job.member);
        let session = person.and_then(|p| Some(json!({"client":p.client,"key":p.session_id?})));
        (a, chat.messages.into_iter().find(|r| r["id"] == job.key.1)?, session)
    };
    let about: works::About = serde_json::from_value(round["work"].clone()).ok()?;
    // The client can go on with the next message in the same turn. Then only the agreed name is certain.
    let session = session.filter(|_| state != "continued");
    Some(works::made(app, &a, &about, round["at"].as_i64()?, session))
}
fn work(app: &Arc<Service>, job: &Job) -> Res<()> {
    if job.stop.is_set() && job.reconnect.is_none() {
        return finish(app, job, "stopped", None);
    }
    let a = app.pool.get()?.get(&job.key.0)?;
    if job.reconnect.is_none() {
        if let Some(id) = job.role() {
            member(&app.world, &a.id, id)?;
        }
        if crate::clients::start::executable(&app.world, &a.root, job.client, &a.root).is_err() {
            return finish(app, job, "skipped", Some("unavailable"));
        }
    }
    chat::deliver(app, &a, job)
}
fn complete(state: &mut State, key: &(String, String)) {
    if let Some(submission) = state.open.get_mut(key) {
        submission.remaining -= 1;
        if submission.remaining == 0 {
            state.open.remove(key);
        }
    }
}
fn run(app: &Arc<Service>, job: &Job) {
    if work(app, job).is_err() && !app.team.0.lock().closed {
        let _ = finish(app, job, "failed", None);
    }
    let last = {
        let mut state = app.team.0.lock();
        complete(&mut state, &job.key);
        !state.closed && !state.open.contains_key(&job.key)
    };
    if last && job.role().is_some() {
        if let Ok(s) = app.pool.get() {
            let _ = chat::close_if_left(app, &s, &job.key.0, &job.parent);
        }
    }
}

/// A restart loses the threads waiting for replies and terminal commands.
/// Resume those checks for chats the user left, even if Team is never opened.
pub(crate) fn resume_departures(app: &Arc<Service>) -> Res<()> {
    let pending = {
        let s = app.pool.get()?;
        let mut query = s.db.prepare("SELECT agent,question FROM team_departures")?;
        let rows = query.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };
    if pending.is_empty() {
        return Ok(());
    }
    // The first look at a project's live sessions can read long logs.
    let app = app.clone();
    thread::Builder::new().name("team-departures".into()).spawn(move || {
        let Ok(s) = app.pool.get() else { return };
        for (agent, root) in pending {
            if app.team.0.lock().closed {
                break;
            }
            let _ = chat::reconnect(&app, &s, &agent, Some(&root));
            let _ = chat::close_if_left(&app, &s, &agent, &root);
        }
    })?;
    Ok(())
}

/// A slow tool or a permission dialog in one session must never occupy
/// another member's slot. Each observer stops when its own message resolves.
fn dispatch(app: &Arc<Service>, state: &mut State, job: Job) {
    let job = Arc::new(job);
    let (own, task) = (app.clone(), job.clone());
    if thread::Builder::new().name("team-message".into()).spawn(move || run(&own, &task)).is_err() {
        let _ = finish(app, &job, "failed", None);
        complete(state, &job.key);
    }
}
pub(super) fn handle(app: &Arc<Service>, s: &Store, a: &Agent, q: &Value) -> Res<Value> {
    let key = q["key"].as_str().ok_or(js::Wrong)?;
    let round_key = (a.id.clone(), key.to_owned());
    let ok = json!({"ok":true});
    match q["op"].as_str().ok_or(js::Wrong)? {
        "teamEnter" => {
            chat::stay(s, &a.id, key)?;
            let repaired = recovery::repair(app, s, &a.id, key)?;
            return Ok(json!({"ok":true,"repaired":repaired}));
        }
        "teamOpenSetup" => {
            let terminal = chat::open_setup(app, s, a, key, q["turn"].as_str().ok_or(js::Wrong)?)?;
            return Ok(json!({"terminal":terminal}));
        }
        "teamLeave" => {
            chat::leave(app, s, &a.id, key, q["turn"].as_str().ok_or(js::Wrong)?)?;
            return Ok(ok);
        }
        "teamStop" => {
            if let Some(submission) = app.team.0.lock().open.get(&round_key) {
                submission.stop.now();
            }
            return Ok(ok);
        }
        "teamForget" => {
            let history = history(s, &a.id)?;
            let rows: Vec<_> =
                history.iter().filter(|r| r["id"] == key || r["parent"] == key).collect();
            if rows.iter().any(|r| {
                app.team
                    .0
                    .lock()
                    .open
                    .contains_key(&(a.id.clone(), r["id"].as_str().unwrap_or("").into()))
            }) {
                return Err(fault!("dataChanged"));
            }
            js::ensure(rows.iter().all(|r| r["id"] != key || r.get("parent").is_none()))?;
            let owned = documents::transaction(s, || {
                let owned = chat::owned(s, &a.id, key)?;
                for row in &rows {
                    s.db.execute(
                        "DELETE FROM team_questions WHERE agent=? AND id=?",
                        params![a.id, row["id"].as_str()],
                    )?;
                }
                if rows.iter().any(|row| row["live"] == true || row["mode"] != "describe") {
                    Chat::delete(s, &a.id, key)?;
                }
                Ok(owned)
            })?;
            let _ = works::tidy(s, &a.id);
            // Deleting a chat explicitly closes only the agent terminals it owns.
            chat::release(app, &a.id, owned)?;
            let terminals = app.terminals.agents()?;
            let mut forgotten = HashSet::new();
            for row in rows {
                for ans in row["answers"].as_array().ok_or(js::Wrong)? {
                    if let Some(id) = ans["session"].as_str().filter(|id| forgotten.insert(*id)) {
                        if terminals.iter().any(|t| {
                            t.id == id
                                && t.agent == a.id
                                && t.member.as_deref()
                                    == ans["member"]
                                        .as_str()
                                        .filter(|id| row["mode"] != "describe" && *id != MAIN)
                        }) {
                            app.terminals.end(id);
                        }
                    }
                    if let Some(id) = ans["run"].as_str().filter(|id| forgotten.insert(*id)) {
                        app.runs.forget(id)?;
                    }
                }
            }
            return Ok(ok);
        }
        "teamAsk" => {}
        _ => return Err(js::Wrong.into()),
    }
    let mode = q["mode"].as_str().ok_or(js::Wrong)?;
    let parent = q["parent"].as_str();
    let text = q["text"].as_str().ok_or(js::Wrong)?;
    let selected = q["members"].as_array().ok_or(js::Wrong)?;
    let creating = mode == "describe";
    let about = q.get("work").map(|work| works::about(s, a, work)).transpose()?;
    // One agent works on it at a time, and it is asked by name or is the main one.
    js::ensure(match &about {
        Some(_) => mode == "ask" && selected.len() <= 1 && q.get("skipped").is_none(),
        None => q.get("client").is_none(),
    })?;
    js::ensure(creating == q.get("draft").is_some())?;
    js::ensure(match mode {
        "describe" => selected.is_empty() && q.get("skipped").is_none(),
        "summary" => selected.len() == 1 && parent.is_some(),
        "discuss" => !selected.is_empty() && parent.is_some(),
        _ => !selected.is_empty() || about.is_some(),
    })?;
    let only = [json!(if creating { setup::DESIGNER } else { MAIN })];
    let main = about.is_some() && selected.is_empty();
    let selected = if creating || main { only.as_slice() } else { selected.as_slice() };
    let wanted: Option<Client> =
        q.get("client").map(|c| serde_json::from_value(c.clone())).transpose()?;
    let chosen: Vec<&str> =
        q["files"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
    let mut designer = a.client;
    if let Some(previous) = parent {
        let root = one(s, &a.id, previous)?;
        js::ensure(root.get("parent").is_none())?;
        if creating {
            js::ensure(root["mode"] == "describe" && root["live"] == true)?;
            designer = serde_json::from_value(root["answers"][0]["client"].clone())?;
        } else {
            js::ensure(root["mode"] == "ask")?;
            // A chat beside a work is one session about that work. Anything else begins a new one.
            js::ensure(match &about {
                Some(about) => {
                    root["work"]["item"] == about.item
                        && root["answers"][0]["member"] == selected[0]
                }
                None => root.get("work").is_none(),
            })?;
        }
    }
    // The session runs inside the project and can open files using its tools.
    // Validate selected paths without injecting file contents into the chat.
    for file in &chosen {
        if mode == "ask" || creating {
            files::start_of(&a.root, file, 1)?;
        }
    }
    let mut message = match mode {
        "summary" => concat!(
            "Summarize our discussion, disagreements and evidence. ",
            "List tasks as individual • bullet lines. End with one decision for me."
        )
        .to_owned(),
        "discuss" => concat!(
            "Respond to the other teammates. ",
            "What would you change after reading their replies?"
        )
        .to_owned(),
        _ => text.to_owned(),
    };
    if !chosen.is_empty() && (mode == "ask" || creating) {
        message += &format!("\nProject files: {}", js::text(&chosen));
    }
    if let Some(about) = &about {
        message += "\n\n";
        message += &works::told(&a.root, about)?;
    }
    let group = selected.len() > 1;
    let instruction = Arc::new(message);
    let roster = if creating {
        vec![json!({"id":setup::DESIGNER,"name":designer.title(),"client":designer})]
    } else if main {
        let client = wanted.unwrap_or(a.client);
        vec![json!({"id":MAIN,"name":client.title(),"client":client})]
    } else {
        read(s, &a.id)?
    };
    let stop = Stop::default();
    let mut answers = Vec::new();
    let mut jobs = Vec::new();
    let mut ids = HashSet::new();
    for (index, id) in selected.iter().enumerate() {
        let m = roster.iter().find(|m| m["id"] == *id).ok_or(js::Wrong)?;
        let member = id.as_str().ok_or(js::Wrong)?;
        js::ensure(ids.insert(member))?;
        let client = match (wanted, m.get("client")) {
            (Some(client), _) => client,
            (None, Some(c)) => serde_json::from_value(c.clone())?,
            (None, None) => a.client,
        };
        if q["skipped"].as_array().is_some_and(|list| list.contains(id)) {
            answers.push(json!({"member":member,"name":m["name"],"client":client,"state":"skipped","text":"unavailable"}));
            continue;
        }
        answers.push(json!({"member":member,"name":m["name"],"client":client,"state":"sending"}));
        jobs.push(Job {
            key: round_key.clone(),
            client,
            member: member.into(),
            index,
            mode: mode.into(),
            stop: stop.clone(),
            reconnect: None,
            instruction: instruction.clone(),
            group,
            parent: parent.unwrap_or(key).into(),
            work: about.is_some(),
        });
    }
    if parent.is_some() {
        chat::reconnect(app, s, &a.id, None)?;
    }
    let mut state = app.team.0.lock();
    if state.closed {
        return Err(fault!("runStopped"));
    }
    let ownership = (!jobs.is_empty()).then(|| chat::Dispatch::new(s, &a.id, key)).transpose()?;
    let at = now() as i64;
    let mut round = json!({"id":key,"at":at,"mode":mode,"text":text,"answers":answers});
    round["live"] = json!(true);
    if let Some(current) = q["draft"].get("current") {
        round["initial"] = current.clone();
    }
    if let Some(editing) = q["draft"].get("editing") {
        js::ensure(round.get("initial").is_some())?;
        round["editing"] = editing.clone();
    }
    if let Some(p) = parent {
        round["parent"] = json!(p)
    }
    if !chosen.is_empty() {
        round["files"] = json!(chosen)
    }
    if let Some(about) = &about {
        round["work"] = json!(about);
    }
    documents::transaction(s, || {
        s.db.execute(
            "INSERT INTO team_questions(agent,id,at,body) VALUES(?,?,?,?)",
            params![a.id, key, at, documents::index(&round)?],
        )?;
        let mut chat = match parent {
            Some(id) => {
                chat::stay(s, &a.id, id)?;
                Chat::read(s, &a.id, id)?
            }
            None => Chat::new(&a.id, key),
        };
        if creating {
            js::ensure(setup::uncommitted(s, &a.id, parent.unwrap_or(key))?)?;
            setup::prepare(&mut chat, q, designer)?;
        }
        chat.push(round)?;
        chat.save(s)
    })?;
    if jobs.is_empty() {
        return Ok(ok);
    }
    state.open.insert(
        round_key,
        Submission { stop, remaining: jobs.len(), _dispatch: ownership, ..Default::default() },
    );
    for job in jobs {
        dispatch(app, &mut state, job);
    }
    Ok(ok)
}
#[cfg(test)]
mod tests;
