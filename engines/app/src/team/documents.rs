//! A Team agent lives in one private file and a chat in another. SQLite orders
//! writers across windows. It holds the next file only until the atomic rename
//! succeeds, so a crash between committing a turn and renaming it loses nothing.
use crate::{
    clients::members::{for_earlier, renewed},
    fault,
    fault::Res,
    home::{private, random},
    project::hash,
    service::work::MAIN,
    store::Store,
    types::Client,
};
use fledgent_js as js;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};

const AGENT: &str = "agent";
const CHAT: &str = "chat";

fn path(s: &Store, project: &str, kind: &str, id: &str) -> Res<PathBuf> {
    let safe =
        |key: &str| !key.is_empty() && key.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-');
    js::ensure(safe(project) && safe(id) && matches!(kind, AGENT | CHAT))?;
    let mut dir = PathBuf::from(&s.dir);
    for part in ["teams", project, if kind == AGENT { "agents" } else { "chats" }] {
        dir.push(part);
        match fs::symlink_metadata(&dir) {
            Ok(m) => js::ensure(m.is_dir() && !m.is_symlink())?,
            Err(e) if e.kind() == ErrorKind::NotFound => {
                fs::create_dir(&dir)?;
                private(dir.to_str().ok_or(js::Wrong)?, 0o700)?;
            }
            Err(e) => return Err(e.into()),
        }
    }
    Ok(dir.join(format!("{kind}-{id}.json")))
}

fn publish(file: &Path, body: &str) -> Res<()> {
    if body.is_empty() {
        return match fs::remove_file(file) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.into()),
        };
    }
    let tmp = file.with_extension(format!("{}.tmp", random(8)));
    let mut out = fs::File::create_new(&tmp)?;
    let result = (|| {
        private(tmp.to_str().ok_or(js::Wrong)?, 0o600)?;
        out.write_all(body.as_bytes())?;
        out.sync_all()?;
        drop(out);
        fs::rename(&tmp, file)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(tmp);
    }
    result
}

fn stage(s: &Store, project: &str, kind: &str, id: &str, body: &str) -> Res<()> {
    s.db.execute(
        "INSERT INTO team_files(agent,kind,id,digest,pending) VALUES(?,?,?,?,?)
         ON CONFLICT(agent,kind,id) DO UPDATE SET digest=excluded.digest,pending=excluded.pending",
        params![project, kind, id, hash(body), body],
    )?;
    Ok(())
}

/// Pending bytes take precedence until publication. Never grant a permission
/// or resume a different client based on an externally replaced file.
fn load(s: &Store, project: &str, kind: &str, id: &str) -> Res<String> {
    let (digest, pending): (String, Option<String>) = s.db.query_row(
        "SELECT digest,pending FROM team_files WHERE agent=? AND kind=? AND id=?",
        [project, kind, id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let body = if let Some(text) = pending {
        text
    } else {
        let file = path(s, project, kind, id)?;
        js::ensure(fs::symlink_metadata(&file)?.is_file())?;
        fs::read_to_string(file)?
    };
    if body.is_empty() || hash(&body) != digest {
        return Err(fault!("dataChanged"));
    }
    Ok(body)
}

pub(super) fn flush(s: &Store) -> Res<()> {
    if !s.db.is_autocommit()
        || !s.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM team_files WHERE pending IS NOT NULL)",
            [],
            |r| r.get::<_, bool>(0),
        )?
    {
        return Ok(());
    }
    s.transaction(|| {
        let mut q = s.db.prepare_cached(
            "SELECT agent,kind,id,pending FROM team_files WHERE pending IS NOT NULL",
        )?;
        let mut rows = q.query([])?;
        while let Some(row) = rows.next()? {
            let (project, kind, id, body) = (
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
            );
            publish(&path(s, &project, &kind, &id)?, &body)?;
        }
        drop(rows);
        s.db.execute("DELETE FROM team_files WHERE pending=''", [])?;
        s.db.execute("UPDATE team_files SET pending=NULL WHERE pending IS NOT NULL", [])?;
        Ok(())
    })
}

/// A nested save must wait for the enclosing permission change to commit.
pub(crate) fn transaction<T>(s: &Store, work: impl FnOnce() -> Res<T>) -> Res<T> {
    let done = s.transaction(work)?;
    // A committed message must never be submitted twice after an I/O error.
    // The next full read retries publication and reports persistent errors.
    let _ = flush(s);
    Ok(done)
}

pub(super) fn agent(s: &Store, project: &str, id: &str, old: String) -> Res<Value> {
    let body = if old.is_empty() { load(s, project, AGENT, id)? } else { old };
    let mut profile = js::parse(&body)?;
    js::ensure(profile["id"] == id)?;
    if let Some(memory) = profile.get_mut("memory") {
        renewed(memory);
    }
    Ok(profile)
}

pub(super) fn profile(s: &Store, project: &str, id: &str, profile: Option<&Value>) -> Res<()> {
    let text = match profile.cloned() {
        Some(mut profile) => {
            if let Some(memory) = profile.get_mut("memory") {
                for_earlier(memory);
            }
            serde_json::to_string_pretty(&profile)?
        }
        None => String::new(),
    };
    stage(s, project, AGENT, id, &text)
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Participant {
    pub agent_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    agent_file: Option<String>,
    pub client: Client,
    pub session_id: Option<String>,
}

#[derive(Serialize, Deserialize)]
pub(super) struct Chat {
    version: u8,
    project: String,
    id: String,
    pub participants: Vec<Participant>,
    pub messages: Vec<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub setup: Option<super::setup::Setup>,
}

impl Chat {
    pub fn new(project: &str, id: &str) -> Self {
        Self {
            version: 1,
            project: project.into(),
            id: id.into(),
            participants: vec![],
            messages: vec![],
            setup: None,
        }
    }
    pub fn read(s: &Store, project: &str, id: &str) -> Res<Self> {
        let mut chat: Self = serde_json::from_str(&load(s, project, CHAT, id)?)?;
        js::ensure(chat.version == 1 && chat.project == project && chat.id == id)?;
        // The drafts of members in it can be from an earlier version.
        for round in &mut chat.messages {
            if let Some(memory) = round.pointer_mut("/initial/memory") {
                renewed(memory);
            }
            for answer in round["answers"].as_array_mut().into_iter().flatten() {
                if let Some(memory) = answer.pointer_mut("/suggestion/memory") {
                    renewed(memory);
                }
            }
        }
        Ok(chat)
    }
    pub fn push(&mut self, round: Value) -> Res<()> {
        for a in round["answers"].as_array().ok_or(js::Wrong)? {
            let id = a["member"].as_str().ok_or(js::Wrong)?;
            if !self.participants.iter().any(|p| p.agent_id == id) {
                self.participants.push(Participant {
                    agent_id: id.into(),
                    agent_file: (self.setup.is_none() && id != MAIN)
                        .then(|| format!("../agents/agent-{id}.json")),
                    client: serde_json::from_value(a["client"].clone())?,
                    session_id: None,
                });
            }
        }
        self.messages.push(round);
        Ok(())
    }
    pub fn save(&self, s: &Store) -> Res<()> {
        if let Some(last) =
            self.messages.last().filter(|m| m["live"] == true && m["mode"] != "describe")
        {
            let mut answers =
                self.messages.iter().flat_map(|m| m["answers"].as_array().into_iter().flatten());
            let mood = if answers.clone().any(|a| a["waiting"] == true) {
                "waiting"
            } else if answers
                .any(|a| matches!(a["state"].as_str(), Some("sending" | "queued" | "working")))
            {
                "working"
            } else if last["answers"]
                .as_array()
                .is_some_and(|all| all.iter().any(|a| a["state"] == "failed"))
            {
                "failed"
            } else if last["answers"]
                .as_array()
                .is_some_and(|all| all.iter().any(|a| a["state"] == "done"))
            {
                "idle"
            } else {
                "stopped"
            };
            s.db.execute(
                "INSERT INTO team_activity(agent,question,turn,mood,changed) VALUES(?,?,?,?,?)
                 ON CONFLICT(agent,question) DO UPDATE SET turn=excluded.turn,mood=excluded.mood,changed=excluded.changed
                 WHERE turn!=excluded.turn OR mood!=excluded.mood",
                params![self.project, self.id, last["id"].as_str(), mood, crate::types::now() as i64],
            )?;
        }
        stage(s, &self.project, CHAT, &self.id, &serde_json::to_string_pretty(self)?)
    }
    pub fn delete(s: &Store, project: &str, id: &str) -> Res<()> {
        stage(s, project, CHAT, id, "")
    }
}

/// Only ordering, queue state and lookup keys remain in the SQL index.
/// Older one-off drafts have no chat file.
pub(super) fn index(round: &Value) -> Res<String> {
    if round["mode"] == "describe" && round["live"] != true {
        return Ok(js::text(round));
    }
    let mut entry = json!({
        "id":round["id"], "mode":round["mode"],
        "parent":round["parent"], "live":round["live"]
    });
    if let Some(editing) = round.get("editing") {
        entry["editing"] = editing.clone();
    }
    // Which work a chat belongs to is asked without its file. The selected text stays in there.
    if let Some(work) = round.get("work") {
        entry["work"] = work.clone();
        entry["work"].as_object_mut().ok_or(js::Wrong)?.remove("place");
    }
    entry["answers"] = Value::Array(
        round["answers"]
            .as_array()
            .ok_or(js::Wrong)?
            .iter()
            .map(|a| json!({"member":a["member"],"state":a["state"]}))
            .collect(),
    );
    Ok(js::text(&entry))
}

/// Move previous installations in a single transaction, including all children
/// of each root. Existing terminal cards are the only unambiguous source of
/// native IDs for chats written before they were recorded in the chat itself.
pub(super) fn migrate(s: &Store, project: &str, app: &crate::service::Service) -> Res<()> {
    flush(s)?;
    // Older builds kept just one in-flight message per terminal. Transfer
    // ownership without submitting the input again, even across app windows.
    if s.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM team_terminals WHERE agent=? AND pending IS NOT NULL)",
        [project],
        |row| row.get::<_, bool>(0),
    )? {
        s.transaction(|| {
            s.db.execute("INSERT OR IGNORE INTO team_deliveries(agent,message,member,terminal,offset)
                SELECT t.agent,t.pending,t.member,t.terminal,t.offset FROM team_terminals t
                JOIN team_questions q ON q.agent=t.agent AND q.id=t.pending WHERE t.agent=?", [project])?;
            s.db.execute("UPDATE team_terminals SET pending=NULL,offset=0 WHERE agent=? AND pending IS NOT NULL", [project])?;
            Ok(())
        })?;
    }
    let old = "SELECT body FROM team_questions WHERE agent=?
        AND json_extract(body,'$.mode')!='describe' AND json_type(body,'$.text') IS NOT NULL
        ORDER BY rowid";
    let profiles = "SELECT id,body FROM members WHERE agent=? AND body!=''";
    if s.db.query_row(profiles, [project], |_| Ok(())).optional()?.is_none()
        && s.db.query_row(old, [project], |_| Ok(())).optional()?.is_none()
    {
        return Ok(());
    }
    let terminals = app.terminals.agents()?;
    transaction(s, || {
        let mut q = s.db.prepare(profiles)?;
        let mut rows = q.query([project])?;
        while let Some(row) = rows.next()? {
            let id: String = row.get(0)?;
            profile(s, project, &id, Some(&js::parse(&row.get::<_, String>(1)?)?))?;
        }
        drop(rows);
        s.db.execute("UPDATE members SET body='' WHERE agent=? AND body!=''", [project])?;
        let mut q = s.db.prepare(old)?;
        let mut rows = q.query([project])?;
        let mut chats = HashMap::new();
        while let Some(row) = rows.next()? {
            let round = js::parse(&row.get::<_, String>(0)?)?;
            let root =
                round["parent"].as_str().or_else(|| round["id"].as_str()).ok_or(js::Wrong)?;
            let chat = chats.entry(root.to_owned()).or_insert_with(|| Chat::new(project, root));
            chat.push(round)?;
        }
        for mut chat in chats.into_values() {
            for p in &mut chat.participants {
                let terminal: Option<String> =
                    s.db.query_row(
                        "SELECT terminal FROM team_terminals
                     WHERE agent=? AND question=? AND member=? AND client=?",
                        params![project, chat.id, p.agent_id, p.client.name()],
                        |r| r.get(0),
                    )
                    .optional()?;
                if let Some(t) = terminals.iter().find(|t| {
                    Some(&t.id) == terminal.as_ref()
                        && t.agent == project
                        && t.client == p.client
                        && t.member.as_ref() == Some(&p.agent_id)
                }) {
                    p.session_id.clone_from(&t.resume);
                }
            }
            for round in &chat.messages {
                s.db.execute(
                    "UPDATE team_questions SET body=? WHERE agent=? AND id=?",
                    params![index(round)?, project, round["id"].as_str()],
                )?;
            }
            chat.save(s)?;
        }
        Ok(())
    })
}
