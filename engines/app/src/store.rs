//! The database with all agents. Several programs of this app have it open at the same time.
use crate::{
    agent::UNDO_LIMIT,
    fault,
    fault::{message, Res, Text},
    home::{private, there, World},
    paths::{basename, inside, join, real},
    project::{hash, member},
    schema,
    types::{now, Agent, Client, Skill},
};
use fledgent_js as js;
use parking_lot::Mutex;
use rusqlite::{ffi::ErrorCode, params, CachedStatement, Connection, OptionalExtension, Row};
use serde_json::{json, Map, Value};
use std::{
    cell::{Cell, RefCell},
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    fs,
    sync::Arc,
    time::Duration,
};

/// Work that was not heard of for this long has ended with its program.
const SILENT: f64 = 10000.0;

/// An older version of a skill comes back with its own counters, and another skill with the same
/// name has a history of its own. No text of a task is ever part of this.
pub fn skill_version(s: &Skill) -> String {
    let proof = s.proof.as_ref();
    hash(js::text(&json!([
        s.name,
        proof.and_then(|p| p.applied_rev),
        proof.and_then(|p| p.applied_at),
        s.body,
        s.source_trajectories,
    ])))
}
fn is_busy(e: &rusqlite::Error) -> bool {
    e.sqlite_error_code() == Some(ErrorCode::DatabaseBusy)
}
/// For the first program that opens a new database, SQLite does not wait here for the others.
fn keep_log(db: &Connection) -> rusqlite::Result<()> {
    for _ in 0..100 {
        match db.query_row("PRAGMA journal_mode=WAL", [], |_| Ok(())) {
            Err(e) if is_busy(&e) => std::thread::sleep(Duration::from_millis(50)),
            done => return done,
        }
    }
    db.query_row("PRAGMA journal_mode=WAL", [], |_| Ok(()))
}
fn agent(body: &str) -> Res<Agent> {
    Ok(schema::read("Agent", js::parse(body)?)?)
}
/// How often a skill was read or loaded.
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct SkillUse {
    pub name: String,
    pub action: String,
    pub client: String,
    pub count: f64,
    pub last: f64,
}
pub struct Worker {
    pub generation: String,
    pub pulse: f64,
}
/// What a program has read from one file of a client.
pub struct ReadLog {
    pub key: String,
    pub stamp: String,
    pub found: String,
}

/// The agents that were read, each with the text it was made from. Reading and checking that text is
/// most of the work of a project list, and it rarely changes.
type Read = Arc<Mutex<HashMap<String, (String, Arc<Agent>)>>>;

/// Enough to identify a broken project, without giving the interface a writable agent.
#[derive(serde::Serialize)]
pub struct Unreadable {
    pub name: String,
    pub root: String,
    pub problem: Text,
}
impl Unreadable {
    fn from_body(root: String, body: &str) -> Self {
        let parsed = js::parse(body).ok();
        let name = parsed.as_ref().and_then(|v| v["name"].as_str());
        let problem = match &parsed {
            None => message("projectJson"),
            Some(_) if !name.is_some_and(|s| schema::fits("slug", s)) => message("projectName"),
            Some(v)
                if v["policy"]["skills"]
                    .as_array()
                    .is_some_and(|s| s.len() > crate::contracts::limit("maxSkills")) =>
            {
                fault!("skillLimit", most = crate::contracts::limit("maxSkills")).0
            }
            _ => message("projectData"),
        };
        // In a truncated body the top-level name may still be intact before the policy.
        let name = name
            .filter(|s| !s.trim().is_empty())
            .map(str::to_owned)
            .or_else(|| {
                let head = body.split_once("\"settings\"").map_or(body, |(head, _)| head);
                js::pattern!(r#""name"\s*:\s*"([a-z][a-z0-9-]{0,47})""#)
                    .captures(head)
                    .map(|found| found[1].to_owned())
            })
            .unwrap_or_else(|| basename(&root).to_owned());
        Self { name, root, problem }
    }
}

pub struct Store {
    pub dir: String,
    pub(crate) db: Connection,
    /// All connections of a program share it.
    read: Read,
    /// A transaction in a transaction is part of the outer one.
    within: Cell<bool>,
    /// The projects whose files have another text now, until the transaction is over.
    pub(crate) staged: RefCell<BTreeSet<String>>,
}
impl Store {
    pub fn open(world: &World) -> Res<Self> {
        if !there(&world.data) {
            fs::create_dir_all(&world.data)?;
            private(&world.data, 0o700)?;
        }
        Self::open_in(&real(&world.data)?)
    }
    pub fn open_in(dir: &str) -> Res<Self> {
        let file = join(&[dir, "agents.db"]);
        if fs::symlink_metadata(&file).is_ok_and(|found| found.is_symlink()) {
            return Err(fault!("databaseLinked"));
        }
        if !there(&file) {
            fs::OpenOptions::new().append(true).create(true).open(&file)?;
            private(&file, 0o600)?;
        }
        let db = Connection::open(&file)?;
        db.set_prepared_statement_cache_capacity(64);
        db.busy_timeout(Duration::from_secs(5))?;
        db.execute_batch("PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF")?;
        keep_log(&db)?;
        let store = Store {
            dir: dir.to_owned(),
            db,
            read: Read::default(),
            within: Cell::new(false),
            staged: RefCell::default(),
        };
        if store.format()? == 0 {
            store.transaction(|| {
                Ok(store.db.execute_batch(
                    "CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY,root TEXT UNIQUE NOT NULL,body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS workers(agent TEXT PRIMARY KEY REFERENCES agents(id), generation TEXT NOT NULL, pulse INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS cache(agent TEXT REFERENCES agents(id),file TEXT,stamp TEXT,facts TEXT,PRIMARY KEY(agent,file));
 PRAGMA user_version=1",
                )?)
            })?;
        }
        if store.format()? != 1 {
            return Err(fault!("databaseNewer"));
        }
        // Some of it changes with every answer of a client, so it is not part of the agent itself.
        store.db.execute_batch(
            "CREATE TABLE IF NOT EXISTS skill_usage(
      agent TEXT NOT NULL REFERENCES agents(id), digest TEXT NOT NULL, kind TEXT NOT NULL,
      client TEXT NOT NULL, count INTEGER NOT NULL, last INTEGER NOT NULL,
      PRIMARY KEY(agent,digest,kind,client));
 CREATE TABLE IF NOT EXISTS undo(step INTEGER PRIMARY KEY,agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,body TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS by_undo_agent ON undo(agent,step);
 CREATE TABLE IF NOT EXISTS cost_report(agent TEXT PRIMARY KEY REFERENCES agents(id),body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS rates(client TEXT,model TEXT,body TEXT NOT NULL,PRIMARY KEY(client,model));
 CREATE TABLE IF NOT EXISTS works(key TEXT PRIMARY KEY,body TEXT NOT NULL,pulse INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS team_files(agent TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
   digest TEXT NOT NULL, pending TEXT, PRIMARY KEY(agent,kind,id));
 CREATE INDEX IF NOT EXISTS team_publication ON team_files(agent) WHERE pending IS NOT NULL;
 CREATE TABLE IF NOT EXISTS team_versions(agent TEXT PRIMARY KEY REFERENCES agents(id) ON DELETE CASCADE,revision INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS members(agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,id TEXT NOT NULL,position INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(agent,id));
 CREATE TABLE IF NOT EXISTS team_questions(agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,id TEXT NOT NULL,at INTEGER NOT NULL,body TEXT NOT NULL,PRIMARY KEY(agent,id));
 CREATE INDEX IF NOT EXISTS by_question_date ON team_questions(agent,at);
 CREATE TABLE IF NOT EXISTS team_activity(
   agent TEXT NOT NULL,question TEXT NOT NULL,turn TEXT NOT NULL,mood TEXT NOT NULL,changed INTEGER NOT NULL,
   PRIMARY KEY(agent,question),
   FOREIGN KEY(agent,question) REFERENCES team_questions(agent,id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS by_team_activity ON team_activity(changed);
 CREATE TABLE IF NOT EXISTS team_terminals(
   agent TEXT NOT NULL,question TEXT NOT NULL,member TEXT NOT NULL,client TEXT NOT NULL,
   terminal TEXT NOT NULL UNIQUE,seen TEXT,pending TEXT,offset INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY(agent,question,member),
   FOREIGN KEY(agent,question) REFERENCES team_questions(agent,id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS team_deliveries(
   agent TEXT NOT NULL, message TEXT NOT NULL, member TEXT NOT NULL, terminal TEXT NOT NULL,
   offset INTEGER NOT NULL, preceding INTEGER NOT NULL DEFAULT 0,
   PRIMARY KEY(agent,message,member),
   FOREIGN KEY(agent,message) REFERENCES team_questions(agent,id) ON DELETE CASCADE);
 CREATE INDEX IF NOT EXISTS by_delivery_terminal ON team_deliveries(terminal);
 CREATE TABLE IF NOT EXISTS team_departures(
   agent TEXT NOT NULL,question TEXT NOT NULL,turn TEXT NOT NULL,
   PRIMARY KEY(agent,question),
   FOREIGN KEY(agent,question) REFERENCES team_questions(agent,id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS member_servers(agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,member TEXT NOT NULL,route TEXT NOT NULL,local TEXT,PRIMARY KEY(agent,member,route));
 CREATE TABLE IF NOT EXISTS member_badges(token TEXT PRIMARY KEY,agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,client TEXT NOT NULL,member TEXT NOT NULL,terminal TEXT,at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS member_sessions(agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,client TEXT NOT NULL,session TEXT NOT NULL,member TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(agent,client,session));
 CREATE UNIQUE INDEX IF NOT EXISTS by_member_session ON member_sessions(client,session);
 CREATE TABLE IF NOT EXISTS project_files(agent TEXT NOT NULL,path TEXT NOT NULL,digest TEXT NOT NULL,seen TEXT,pending TEXT,PRIMARY KEY(agent,path));
 CREATE INDEX IF NOT EXISTS by_waiting_file ON project_files(agent) WHERE pending IS NOT NULL;
 CREATE TABLE IF NOT EXISTS place_files(agent TEXT NOT NULL,path TEXT NOT NULL,digest TEXT NOT NULL,seen TEXT,pending TEXT,at INTEGER,PRIMARY KEY(agent,path));
 CREATE INDEX IF NOT EXISTS by_waiting_place ON place_files(agent) WHERE pending IS NOT NULL;
 CREATE TABLE IF NOT EXISTS project_places(agent TEXT PRIMARY KEY,files TEXT NOT NULL,more TEXT);
 CREATE TABLE IF NOT EXISTS project_problems(agent TEXT NOT NULL,file TEXT NOT NULL,line INTEGER NOT NULL,why TEXT NOT NULL,PRIMARY KEY(agent,file));
 CREATE TABLE IF NOT EXISTS project_clashes(agent TEXT NOT NULL,file TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(agent,file));
 CREATE TABLE IF NOT EXISTS project_edits(agent TEXT NOT NULL,file TEXT NOT NULL,at REAL NOT NULL,before TEXT,now TEXT,PRIMARY KEY(agent,file));
 CREATE TABLE IF NOT EXISTS evaluation(agent TEXT NOT NULL REFERENCES agents(id),source TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(agent,source))",
        )?;
        store.db.execute_batch(crate::messages::TABLES)?;
        store.date_files()?;
        // Take the write lock before reading. Incrementing version invalidates any draft
        // of this row still held by 0.21.0, which must reload before it can save again.
        store.once("separate-undo", |a| !a.undo.is_empty())?;
        Ok(store)
    }
    fn format(&self) -> Res<i64> {
        Ok(self.db.query_row("PRAGMA user_version", [], |r| r.get(0))?)
    }
    /// Each question is prepared once. The project list alone asks forty of them.
    pub(crate) fn sql(&self, text: &str) -> Res<CachedStatement<'_>> {
        Ok(self.db.prepare_cached(text)?)
    }
    fn body(&self, sql: &str, key: impl rusqlite::Params) -> Res<Option<String>> {
        Ok(self.sql(sql)?.query_row(key, |r| r.get(0)).optional()?)
    }
    pub(crate) fn rows<T>(
        &self,
        sql: &str,
        key: impl rusqlite::Params,
        row: impl FnMut(&Row) -> rusqlite::Result<T>,
    ) -> Res<Vec<T>> {
        let rows: Result<Vec<T>, _> = self.sql(sql)?.query_map(key, row)?.collect();
        Ok(rows?)
    }
    pub fn transaction<T>(&self, work: impl FnOnce() -> Res<T>) -> Res<T> {
        if self.within.get() {
            return work();
        }
        self.db.execute_batch("BEGIN IMMEDIATE")?;
        self.within.set(true);
        let done = work().and_then(|v| {
            self.db.execute_batch("COMMIT")?;
            Ok(v)
        });
        self.within.set(false);
        let staged = self.staged.take();
        if done.is_err() && !self.db.is_autocommit() {
            self.db.execute_batch("ROLLBACK")?;
        }
        if done.is_ok() {
            self.publish(staged);
        }
        done
    }
    /// Brings agents of an older version up to date, one time only. `change` tells which changed.
    pub fn once(&self, name: &str, mut change: impl FnMut(&mut Agent) -> bool) -> Res<()> {
        self.db.execute_batch("CREATE TABLE IF NOT EXISTS upgrade(name TEXT PRIMARY KEY)")?;
        // Pool connections opened during another write must not wait on a completed upgrade.
        if self.body("SELECT name FROM upgrade WHERE name=?", [name])?.is_some() {
            return Ok(());
        }
        self.transaction(|| {
            if self.sql("INSERT OR IGNORE INTO upgrade VALUES(?)")?.execute([name])? == 0 {
                return Ok(());
            }
            for mut a in self.list()? {
                if change(&mut a) {
                    self.write(&mut a)?;
                }
            }
            Ok(())
        })
    }
    /// Shows other programs of this app what this one is doing, such as learning.
    pub fn share(&self, work: &Value) -> Res<()> {
        let key = work["key"].as_str().unwrap_or_default();
        let mut add = self.sql("INSERT OR REPLACE INTO works VALUES(?,?,?)")?;
        add.execute(params![key, js::text(work), now() as i64])?;
        Ok(())
    }
    pub fn unshare(&self, key: &str) -> Res<()> {
        let mut drop = self.sql("DELETE FROM works WHERE key=? OR pulse<?")?;
        drop.execute(params![key, (now() - SILENT) as i64])?;
        Ok(())
    }
    pub fn shared(&self) -> Res<Vec<Value>> {
        let since = (now() - SILENT) as i64;
        let sql = "SELECT body FROM works WHERE pulse>=? ORDER BY rowid";
        let rows = self.rows(sql, [since], |r| r.get::<_, String>(0))?;
        Ok(rows.iter().map(|body| js::parse(body)).collect::<Result<_, _>>()?)
    }
    pub fn report(&self, id: &str) -> Res<Option<Value>> {
        let body = self.body("SELECT body FROM cost_report WHERE agent=?", [id])?;
        Ok(body.map(|body| schema::check("Report", js::parse(&body)?)).transpose()?)
    }
    pub fn save_report(&self, id: &str, report: Value) -> Res<()> {
        let body = js::text(&schema::check("Report", report)?);
        self.sql("INSERT OR REPLACE INTO cost_report(agent,body) VALUES(?,?)")?
            .execute([id, &body])?;
        Ok(())
    }
    /// The latest skill test of an agent from each source.
    pub fn evaluation(&self, id: &str) -> Res<Map<String, Value>> {
        let sql = "SELECT source,body FROM evaluation WHERE agent=?";
        let rows = self.rows(sql, [id], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?;
        rows.into_iter().map(|(from, body)| Ok((from, js::parse(&body)?))).collect()
    }
    pub fn save_evaluation(&self, id: &str, run: &Value) -> Res<()> {
        self.sql("INSERT OR REPLACE INTO evaluation(agent,source,body) VALUES(?,?,?)")?
            .execute([id, run["from"].as_str().unwrap_or_default(), &js::text(run)])?;
        Ok(())
    }
    pub fn rates(&self) -> Res<Vec<Value>> {
        let rows = self.rows("SELECT body FROM rates", [], |r| r.get::<_, String>(0))?;
        let read = |body: &String| schema::check("Price", js::parse(body)?);
        Ok(rows.iter().map(read).collect::<Result<_, _>>()?)
    }
    pub fn set_rate(&self, rate: Value, remove: bool) -> Res<()> {
        let rate = schema::check("Price", rate)?;
        let part = |key: &str| rate[key].as_str().unwrap_or_default();
        if remove {
            self.sql("DELETE FROM rates WHERE client=? AND model=?")?
                .execute([part("client"), part("model")])?;
        } else {
            self.sql("INSERT OR REPLACE INTO rates(client,model,body) VALUES(?,?,?)")?
                .execute([part("client"), part("model"), &js::text(&rate)])?;
        }
        Ok(())
    }
    pub fn list(&self) -> Res<Vec<Agent>> {
        Ok(self.projects()?.0.into_iter().map(Arc::unwrap_or_clone).collect())
    }
    /// Only a failure of the query itself prevents a list. A bad row stays in the database.
    pub fn projects(&self) -> Res<(Vec<Arc<Agent>>, Vec<Unreadable>)> {
        let mut sql = self.sql("SELECT id,root,body FROM agents ORDER BY rowid")?;
        let mut rows = sql.query([])?;
        let (mut agents, mut unreadable) = (vec![], vec![]);
        while let Some(row) = rows.next()? {
            let id = row.get_ref(0)?.as_str().unwrap_or_default();
            let root = row.get_ref(1)?.as_str().unwrap_or_default();
            let body = row.get_ref(2)?.as_str().unwrap_or_default();
            match self.made(id, root, body) {
                Ok(a) => agents.push(a),
                Err(_) => unreadable.push(Unreadable::from_body(root.into(), body)),
            }
        }
        self.read.lock().retain(|id, _| agents.iter().any(|a| &a.id == id));
        Ok((agents, unreadable))
    }
    /// The agent that is saved as this text.
    fn made(&self, id: &str, root: &str, body: &str) -> Res<Arc<Agent>> {
        if let Some((_, a)) =
            self.read.lock().get(id).filter(|(known, a)| known == body && a.root == root)
        {
            return Ok(a.clone());
        }
        let a = Arc::new(agent(body)?);
        if a.id != id || a.root != root {
            return Err(fault!("projectData"));
        }
        self.read.lock().insert(id.to_owned(), (body.to_owned(), a.clone()));
        Ok(a)
    }
    /// The ID and folder of each agent. It does not read the agents, so it can be asked often.
    pub fn roots(&self) -> Res<Vec<(String, String)>> {
        self.rows("SELECT id,root FROM agents ORDER BY rowid", [], |r| Ok((r.get(0)?, r.get(1)?)))
    }
    pub fn get(&self, id: &str) -> Res<Agent> {
        Ok(self.look(id)?.0)
    }
    /// The agent and the hash of its text, which `fledgent-wait` compares with the saved one.
    pub fn look(&self, id: &str) -> Res<(Agent, String)> {
        let mut sql = self.sql("SELECT root,body FROM agents WHERE id=?")?;
        let mut rows = sql.query([id])?;
        let row = rows.next()?.ok_or_else(|| fault!("agentMissing"))?;
        let root: String = row.get(0)?;
        let body: String = row.get(1)?;
        Ok((Arc::unwrap_or_clone(self.made(id, &root, &body)?), hash(&body)))
    }
    /// The agent of the project that a folder belongs to.
    pub fn find(&self, dir: &str) -> Res<Agent> {
        let found = self.roots()?.into_iter().find(|(_, root)| member(root, dir));
        let (id, _) = found.ok_or_else(|| fault!("initRequired"))?;
        self.get(&id)
    }
    fn check_location(&self, root: &str, except: Option<&str>) -> Res<()> {
        let known = self.roots()?.into_iter().filter(|(id, _)| Some(id.as_str()) != except);
        if std::iter::once(self.dir.clone())
            .chain(known.map(|(_, path)| path))
            .any(|r| inside(&r, root) || inside(root, &r))
        {
            return Err(fault!("folderOverlap"));
        }
        Ok(())
    }
    /// Keep the indexed root, serialized agent and staged project in the same transaction.
    pub fn relocate(&self, a: &Agent, root: &str) -> Res<Agent> {
        let root = crate::agent::project_root(root)?;
        self.change(&a.id, a.version, |x| {
            if crate::project::folder_there(&x.root) || x.root != a.root {
                return Err(fault!("folderChanged"));
            }
            self.check_location(&root, Some(&x.id))?;
            self.sql("UPDATE agents SET root=? WHERE id=?")?.execute([&root, &x.id])?;
            self.sql("DELETE FROM workers WHERE agent=?")?.execute([&x.id])?;
            self.sql("DELETE FROM cache WHERE agent=?")?.execute([&x.id])?;
            x.root = root;
            x.scan = Default::default();
            x.settings.poll = 0.0;
            Ok(())
        })
        .and_then(|(agent, ())| self.note_place(&agent.id).map(|()| agent))
    }
    pub fn add(&self, a: &Agent) -> Res<()> {
        self.transaction(|| {
            self.check_location(&a.root, None)?;
            let (body, undo) = self.text(a)?;
            self.sql("INSERT INTO agents VALUES (?,?,?)")?.execute([&a.id, &a.root, &body])?;
            self.push_undo(&a.id, &undo)?;
            self.let_files_count(&a.id)?;
            self.stage(a)
        })
    }
    /// Its background process ends, because it finds no lease any more.
    pub fn remove(&self, id: &str) -> Res<()> {
        crate::team::documents::transaction(self, || {
            self.sql("UPDATE team_files SET pending='' WHERE agent=?")?.execute([id])?;
            self.forget_project(id)?;
            self.stage_removal(id)
        })
    }
    pub(crate) fn forget_project(&self, id: &str) -> Res<()> {
        for table in ["workers", "cache", "skill_usage", "cost_report", "evaluation"] {
            self.sql(&format!("DELETE FROM {table} WHERE agent=?"))?.execute([id])?;
        }
        self.sql("DELETE FROM agents WHERE id=?")?.execute([id])?;
        Ok(())
    }
    /// Changes an agent if it is still at this version, and saves it with the next one.
    pub fn change<T>(
        &self,
        id: &str,
        version: f64,
        change: impl FnOnce(&mut Agent) -> Res<T>,
    ) -> Res<(Agent, T)> {
        self.commit(id, |a| match version == a.version {
            true => change(a),
            false => Err(fault!("dataChanged")),
        })
    }
    /// Changes an agent as it is now. Long work leaves other requests free to change it, so it saves
    /// its result this way.
    pub fn commit<T>(
        &self,
        id: &str,
        change: impl FnOnce(&mut Agent) -> Res<T>,
    ) -> Res<(Agent, T)> {
        self.transaction(|| {
            let mut a = self.get(id)?;
            let old_limit = crate::contracts::limit("maxSkills021");
            let large = a.policy.skills().len() > old_limit;
            let said = change(&mut a)?;
            // Once compatible again, the next crossing needs a fresh choice, including Undo.
            if large && a.policy.skills().len() <= old_limit {
                a.settings.allow_more_skills = Some(false);
            }
            self.write(&mut a)?;
            Ok((a, said))
        })
    }
    /// Nothing is saved that could not be read again.
    fn text(&self, a: &Agent) -> Res<(String, Vec<Value>)> {
        let mut checked = schema::check("Agent", serde_json::to_value(a)?)?;
        let undo = std::mem::take(checked["undo"].as_array_mut().expect("checked array"));
        Ok((js::text(&checked), undo))
    }
    /// Inline steps (also those from an older program) are newest first, above the stored ones.
    fn push_undo(&self, id: &str, steps: &[Value]) -> Res<()> {
        if steps.is_empty() {
            return Ok(());
        }
        let mut insert = self.sql("INSERT INTO undo(agent,body) VALUES(?,?)")?;
        for policy in steps.iter().take(UNDO_LIMIT).rev() {
            insert.execute([id, &js::text(policy)])?;
        }
        self.sql(
            "DELETE FROM undo WHERE agent=?1 AND step IN
            (SELECT step FROM undo WHERE agent=?1 ORDER BY step DESC LIMIT -1 OFFSET ?2)",
        )?
        .execute(params![id, UNDO_LIMIT as i64])?;
        Ok(())
    }
    /// Restore only the authored Markdown. Policy checkpoints also contain unrelated skills and rules.
    pub fn instruction_history(&self, a: &Agent) -> Res<Vec<String>> {
        let mut seen = HashSet::from([a.policy.instructions.clone().unwrap_or_default()]);
        let mut query=self.sql("SELECT coalesce(json_extract(body,'$.instructions'),'') FROM undo WHERE agent=? ORDER BY step DESC")?;
        let mut rows = query.query([&a.id])?;
        let mut history = vec![];
        while let Some(row) = rows.next()? {
            let text: String = row.get(0)?;
            if seen.insert(text.clone()) {
                history.push(text);
            }
        }
        Ok(history)
    }
    pub fn can_undo(&self, a: &Agent) -> Res<bool> {
        Ok(!a.undo.is_empty()
            || self
                .sql("SELECT EXISTS(SELECT 1 FROM undo WHERE agent=?)")?
                .query_row([&a.id], |r| r.get(0))?)
    }
    /// Called inside change, so a failed save also puts the step back.
    pub fn rollback(&self, a: &mut Agent) -> Res<()> {
        assert!(self.within.get(), "rollback must be part of a project change");
        if !a.undo.is_empty() {
            let steps: Vec<_> =
                a.undo.iter().map(serde_json::to_value).collect::<Result<_, _>>()?;
            self.push_undo(&a.id, &steps)?;
            a.undo.clear();
        }
        let sql =
            "DELETE FROM undo WHERE step=(SELECT max(step) FROM undo WHERE agent=?) RETURNING body";
        if let Some(body) = self.body(sql, [&a.id])? {
            a.undo.push(serde_json::from_str(&body)?);
        }
        let before = a.policy.skills().len();
        a.rollback()?;
        let old = crate::contracts::limit("maxSkills021");
        if before <= old
            && a.policy.skills().len() > old
            && a.settings.allow_more_skills != Some(true)
        {
            return Err(fault!("skillCompatibility"));
        }
        Ok(())
    }
    fn write(&self, a: &mut Agent) -> Res<()> {
        a.version += 1.0;
        self.refill(a)?;
        let (body, undo) = self.text(a)?;
        self.push_undo(&a.id, &undo)?;
        a.undo.clear();
        self.sql("UPDATE agents SET body=? WHERE id=?")?.execute([&body, &a.id])?;
        self.stage(a)
    }
    /// Counts a use of these versions, which come from `skill_version`.
    pub fn count(&self, agent: &str, versions: &[String], kind: &str, client: &str) -> Res<()> {
        if versions.is_empty() {
            return Ok(());
        }
        self.transaction(|| {
            let mut add = self.sql(
                "INSERT INTO skill_usage VALUES(?,?,?,?,1,?)
      ON CONFLICT(agent,digest,kind,client) DO UPDATE SET count=count+1,last=excluded.last",
            )?;
            for version in versions {
                add.execute(params![agent, version, kind, client, now() as i64])?;
            }
            Ok(())
        })
    }
    pub fn usage(&self, a: &Agent) -> Res<Vec<SkillUse>> {
        // Most projects have no counters. Avoid hashing every skill body and probing the
        // index once per skill until at least one counter exists.
        if a.policy.skills().is_empty()
            || !self
                .sql("SELECT EXISTS(SELECT 1 FROM skill_usage WHERE agent=?)")?
                .query_row([&a.id], |row| row.get::<_, bool>(0))?
        {
            return Ok(vec![]);
        }
        let sql = "SELECT kind,client,count,last FROM skill_usage WHERE agent=? AND digest=?";
        let mut all = vec![];
        for skill in a.policy.skills() {
            all.extend(self.rows(sql, [&a.id, &skill_version(skill)], |r| {
                Ok(SkillUse {
                    name: skill.name.clone(),
                    action: r.get(0)?,
                    client: r.get(1)?,
                    count: r.get::<_, i64>(2)? as f64,
                    last: r.get::<_, i64>(3)? as f64,
                })
            })?);
        }
        all.sort_by(|x, y| y.last.total_cmp(&x.last));
        Ok(all)
    }
    pub fn worker(&self, id: &str) -> Res<Option<Worker>> {
        let mut ask = self.sql("SELECT generation,pulse FROM workers WHERE agent=?")?;
        let row = |r: &Row| Ok(Worker { generation: r.get(0)?, pulse: r.get::<_, i64>(1)? as f64 });
        Ok(ask.query_row([id], row).optional()?)
    }
    /// A new process counts as awake, because it needs a moment to start.
    pub fn lease(&self, id: &str, generation: &str) -> Res<()> {
        let pulse = if generation.is_empty() { 0 } else { now() as i64 };
        self.sql("INSERT OR REPLACE INTO workers VALUES(?,?,?)")?
            .execute(params![id, generation, pulse])?;
        Ok(())
    }
    /// Whether this process is still the one that works for the agent.
    pub fn beat(&self, id: &str, generation: &str) -> Res<bool> {
        let mut beat = self.sql("UPDATE workers SET pulse=? WHERE agent=? AND generation=?")?;
        Ok(beat.execute(params![now() as i64, id, generation])? == 1)
    }
    /// The files that were read, with their stamp. A session with a request is read again when
    /// the caller needs that text, because the text is not kept.
    pub fn known(&self, id: &str, capture: bool) -> Res<BTreeMap<String, String>> {
        let but = if capture { r#" AND facts NOT LIKE '%"asked":true%'"# } else { "" };
        let sql = format!("SELECT file,stamp FROM cache WHERE agent=?{but}");
        Ok(self.rows(&sql, [id], |r| Ok((r.get(0)?, r.get(1)?)))?.into_iter().collect())
    }
    pub fn read(&self, id: &str, file: &str, stamp: &str) -> Res<Option<Value>> {
        let sql = "SELECT facts FROM cache WHERE agent=? AND file=? AND stamp=?";
        Ok(self.body(sql, [id, file, stamp])?.map(|body| js::parse(&body)).transpose()?)
    }
    /// One transaction. Hundreds of separate ones would stall every other request.
    pub fn save(&self, id: &str, files: &[ReadLog], seen: &HashSet<String>) -> Res<()> {
        self.transaction(|| {
            let mut add = self.sql("INSERT OR REPLACE INTO cache VALUES(?,?,?,?)")?;
            for f in files {
                add.execute([id, &f.key, &f.stamp, &f.found])?;
            }
            let sql = "SELECT file FROM cache WHERE agent=?";
            for file in self.rows(sql, [id], |r| r.get::<_, String>(0))? {
                if !seen.contains(&file) {
                    self.sql("DELETE FROM cache WHERE agent=? AND file=?")?.execute([id, &file])?;
                }
            }
            Ok(())
        })
    }
}
/// Requests run side by side, and a long one must not hold up the others. So each one gets a
/// connection of its own, and gives it back afterwards.
pub struct Pool {
    pub dir: String,
    idle: Mutex<Vec<Store>>,
    read: Read,
}
pub struct Held<'a> {
    store: Option<Store>,
    pool: &'a Pool,
}
impl Pool {
    pub fn open(world: &World) -> Res<Self> {
        let first = Store::open(world)?;
        let (dir, read) = (first.dir.clone(), first.read.clone());
        Ok(Pool { dir, idle: Mutex::new(vec![first]), read })
    }
    pub fn get(&self) -> Res<Held<'_>> {
        let idle = self.idle.lock().pop();
        let store = match idle {
            Some(store) => store,
            None => Store { read: self.read.clone(), ..Store::open_in(&self.dir)? },
        };
        Ok(Held { store: Some(store), pool: self })
    }
}
impl std::ops::Deref for Held<'_> {
    type Target = Store;
    fn deref(&self) -> &Store {
        self.store.as_ref().expect("it is given back only at the end")
    }
}
impl Drop for Held<'_> {
    fn drop(&mut self) {
        let mut idle = self.pool.idle.lock();
        // More are needed only for a moment, and each one takes memory.
        if idle.len() < 2 && !std::thread::panicking() {
            idle.extend(self.store.take());
        }
    }
}
/// Who read a skill: a client, Freehand or the command line.
pub fn reader(client: Option<Client>) -> &'static str {
    client.map_or("cli", Client::name)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn two_requests_have_their_own_connection() {
        let desk = crate::testing::Desk::new("pool");
        let w = World::new(desk.0.clone(), []).unwrap();
        let pool = Pool::open(&w).unwrap();
        let (one, two, three) = (pool.get().unwrap(), pool.get().unwrap(), pool.get().unwrap());
        one.transaction(|| Ok(assert_eq!(two.list()?.len(), 0))).unwrap();
        drop((one, two, three));
        assert_eq!(pool.idle.lock().len(), 2);
    }
    use crate::{agent::create, testing::Desk, types::Origin};
    struct Home {
        desk: Desk,
        store: Store,
    }
    fn home(name: &str) -> Home {
        let desk = Desk::new(name);
        fs::create_dir(desk.at("data")).unwrap();
        let store = Store::open_in(&desk.at("data")).unwrap();
        Home { desk, store }
    }
    impl Home {
        fn agent(&self, name: &str) -> Agent {
            fs::create_dir_all(self.desk.at(name)).unwrap();
            let a = create(&self.desk.at(name), name, Client::Claude).unwrap();
            self.store.add(&a).unwrap();
            a
        }
    }
    #[test]
    fn opening_an_old_home_moves_undo_once_without_overwriting_another_writer() {
        let h = home("opening");
        let a = h.agent("normal");
        let bad = h.agent("bad");
        let mut before = a.clone();
        before.checkpoint();
        before.policy.instructions = Some("first".into());
        let db = &h.store.db;
        db.execute_batch("DROP TABLE IF EXISTS upgrade").unwrap();
        db.execute("UPDATE agents SET body='{' WHERE id=?", [&bad.id]).unwrap();
        db.execute("UPDATE agents SET body=? WHERE id=?", [&js::text(&before), &a.id]).unwrap();
        let open = || Store::open_in(&h.store.dir).unwrap();
        let upgraded = open();
        let now = upgraded.get(&a.id).unwrap();
        assert!(now.undo.is_empty() && upgraded.can_undo(&now).unwrap());
        assert!(h.store.change(&a.id, before.version, |_| Ok(())).unwrap_err().is("dataChanged"));
        assert_eq!(upgraded.projects().unwrap().1.len(), 1);
        // A 0.21.0 window reloads, then writes again. A second open must not redo the upgrade.
        let mut old = now.clone();
        old.checkpoint();
        old.policy.instructions = Some("second".into());
        old.version += 1.0;
        db.execute("UPDATE agents SET body=? WHERE id=?", [&js::text(&old), &a.id]).unwrap();
        assert_eq!(open().get(&a.id).unwrap(), old);
        for expected in [Some("first"), None] {
            let (back, _) = upgraded.commit(&a.id, |x| upgraded.rollback(x)).unwrap();
            assert_eq!(back.policy.instructions.as_deref(), expected);
        }
        assert!(!upgraded.can_undo(&upgraded.get(&a.id).unwrap()).unwrap());
    }

    #[test]
    fn an_agent_is_read_again_only_after_a_change() {
        let mut home = home("read-once");
        home.agent("one");
        let two = home.agent("two");
        let dir = home.store.dir.clone();
        let read = Read::default();
        home.store.read = read.clone();
        let same = Store { read: read.clone(), ..Store::open_in(&dir).unwrap() };
        assert_eq!(home.store.list().unwrap().len(), 2);
        // What is kept is used, also by another connection of this program.
        Arc::make_mut(&mut read.lock().get_mut(&two.id).unwrap().1).name = "kept".into();
        assert_eq!(same.get(&two.id).unwrap().name, "kept");
        assert_eq!(same.list().unwrap()[1].name, "kept");
        // Another program changes it.
        let other = Store::open_in(&dir).unwrap();
        other.commit(&two.id, |a| Ok(a.name = "new".into())).unwrap();
        let list = home.store.list().unwrap();
        assert_eq!((&*list[0].name, &*list[1].name), ("one", "new"));
        other.remove(&two.id).unwrap();
        assert_eq!((home.store.list().unwrap().len(), read.lock().len()), (1, 1));
        assert!(same.get(&two.id).is_err());
    }
    fn skill(name: &str, body: &str) -> Skill {
        Skill {
            proof: None,
            name: name.into(),
            description: String::new(),
            body: body.into(),
            source_trajectories: vec![],
            origin: Origin::Sleep,
            auto: None,
            file: None,
            baseline: None,
            candidate: None,
            validation: None,
        }
    }
    #[test]
    fn an_agent_is_saved_and_found_again() {
        let h = home("store");
        let (a, b) = (h.agent("one"), h.agent("two"));
        fs::create_dir(h.desk.at("one/src")).unwrap();
        assert_eq!(h.store.get(&a.id).unwrap(), a);
        assert_eq!(h.store.find(&h.desk.at("one/src")).unwrap().id, a.id);
        assert!(h.store.find(&h.desk.0).unwrap_err().is("initRequired"));
        assert_eq!(h.store.roots().unwrap().len(), 2);
        let inner = create(&h.desk.at("one/src"), "in", Client::Codex).unwrap();
        assert!(h.store.add(&inner).unwrap_err().is("folderOverlap"));
        let own = create(&h.desk.at("data"), "in", Client::Codex).unwrap();
        assert!(h.store.add(&own).unwrap_err().is("folderOverlap"));
        h.store.lease(&b.id, "x").unwrap();
        h.store.remove(&b.id).unwrap();
        assert!(h.store.get(&b.id).unwrap_err().is("agentMissing"));
        assert!(h.store.worker(&b.id).unwrap().is_none());
    }
    #[test]
    fn a_change_needs_the_present_version() {
        let h = home("change");
        let a = h.agent("one");
        let rename = |a: &mut Agent| {
            a.name = "new".into();
            Ok(7)
        };
        let (changed, said) = h.store.change(&a.id, 0.0, rename).unwrap();
        assert_eq!((changed.version, said), (1.0, 7));
        assert!(h.store.change(&a.id, 0.0, rename).unwrap_err().is("dataChanged"));
        let bad = |a: &mut Agent| {
            a.name = "Not Good".into();
            Ok(())
        };
        assert!(h.store.change(&a.id, 1.0, bad).unwrap_err().is("invalidInput"));
        let (kept, digest) = h.store.look(&a.id).unwrap();
        assert_eq!((&*kept.name, kept.version), ("new", 1.0));
        assert_eq!(digest, hash(js::text(&kept)));
    }
    #[test]
    fn an_upgrade_happens_once() {
        let h = home("once");
        let a = h.agent("one");
        h.agent("two");
        for _ in 0..2 {
            let up = |a: &mut Agent| {
                a.rev += 1.0;
                a.name == "one"
            };
            h.store.once("first", up).unwrap();
        }
        let revs: Vec<f64> = h.store.list().unwrap().iter().map(|a| a.rev).collect();
        assert_eq!((revs, h.store.get(&a.id).unwrap().version), (vec![1.0, 0.0], 1.0));
    }
    #[test]
    fn uses_belong_to_one_version_of_a_skill() {
        let h = home("uses");
        let mut a = h.agent("one");
        a.policy.skills = Some(vec![skill("a", "first"), skill("b", "other")]);
        let old = skill_version(&a.policy.skills()[0]);
        h.store.count(&a.id, &[old.clone(), old], "read", "codex").unwrap();
        h.store.count(&a.id, &[], "read", "codex").unwrap();
        let used = h.store.usage(&a).unwrap();
        assert_eq!((used.len(), &*used[0].name, used[0].count), (1, "a", 2.0));
        a.policy.skills = Some(vec![skill("a", "second")]);
        assert!(h.store.usage(&a).unwrap().is_empty());
    }
    #[test]
    fn a_process_works_until_another_takes_over() {
        let h = home("worker");
        let a = h.agent("one");
        h.store.lease(&a.id, "first").unwrap();
        assert!(h.store.beat(&a.id, "first").unwrap());
        h.store.lease(&a.id, "second").unwrap();
        assert!(!h.store.beat(&a.id, "first").unwrap());
        assert_eq!(h.store.worker(&a.id).unwrap().unwrap().generation, "second");
        h.store.lease(&a.id, "").unwrap();
        assert_eq!(h.store.worker(&a.id).unwrap().unwrap().pulse, 0.0);
    }
    #[test]
    fn other_programs_see_the_work() {
        let h = home("works");
        h.store.share(&json!({ "key": "a", "files": 1 })).unwrap();
        h.store.share(&json!({ "key": "b" })).unwrap();
        h.store.share(&json!({ "key": "a", "files": 2 })).unwrap();
        let other = Store::open_in(&h.store.dir).unwrap();
        assert_eq!(other.shared().unwrap().len(), 2);
        other.unshare("b").unwrap();
        assert_eq!(h.store.shared().unwrap(), [json!({ "key": "a", "files": 2 })]);
    }
    #[test]
    fn a_file_is_read_again_when_it_changed() {
        let h = home("cache");
        let a = h.agent("one");
        let log = |key: &str, found: &str| ReadLog {
            key: key.into(),
            stamp: "1".into(),
            found: found.into(),
        };
        let seen = |names: &[&str]| names.iter().map(|n| n.to_string()).collect::<HashSet<_>>();
        let files = [log("a", r#"{"facts":[{"asked":true}]}"#), log("b", r#"{"facts":[]}"#)];
        h.store.save(&a.id, &files, &seen(&["a", "b"])).unwrap();
        assert_eq!(h.store.known(&a.id, false).unwrap().len(), 2);
        assert_eq!(h.store.known(&a.id, true).unwrap().into_keys().collect::<Vec<_>>(), ["b"]);
        assert!(h.store.read(&a.id, "a", "1").unwrap().is_some());
        assert!(h.store.read(&a.id, "a", "2").unwrap().is_none());
        h.store.save(&a.id, &[], &seen(&["b"])).unwrap();
        assert_eq!(h.store.known(&a.id, false).unwrap().len(), 1);
    }
    #[test]
    fn many_programs_can_open_a_new_database() {
        let desk = Desk::new("many");
        let all: Vec<_> = (0..8)
            .map(|_| {
                let dir = desk.0.clone();
                std::thread::spawn(move || Store::open_in(&dir).map(|s| s.format()))
            })
            .collect();
        for one in all {
            assert_eq!(one.join().unwrap().unwrap(), Ok(1));
        }
    }
    #[test]
    fn a_failed_transaction_changes_nothing() {
        let h = home("failed");
        let a = h.agent("one");
        let failed: Res<()> = h.store.transaction(|| {
            h.store.remove(&a.id)?;
            Err(fault!("serverMissing"))
        });
        assert!(failed.unwrap_err().is("serverMissing") && h.store.get(&a.id).is_ok());
    }

    #[test]
    fn a_full_project_round_trips_as_json() {
        let h = home("full-project");
        let a = h.agent("full");
        let mut value = json!(a);
        let check = json!({"id":"0123456789abcdef","command":"npm test","passes":3,"fails":0,"sessions":["one"]});
        let note = json!({"id":"abcdef0123456789","text":"Always use tabs","source":"history","sessions":["one"]});
        let learned = json!(skill("tea", "Bring water to a boil."));
        value["icon"] = json!({"shape":"owl","motion":"blink","color":"#112233","speed":"normal"});
        value["routeKeys"] = json!(["0".repeat(32)]);
        value["unused"] = json!(["claude/docs"]);
        value["unusedSkills"] = json!(["coffee"]);
        value["grow"] = json!({"sessions":true,"documents":false});
        value["profiles"] = json!({"codex":"installed"});
        value["sleepAuto"] = json!(true);
        value["sleepFingerprint"] = json!("seen");
        value["sleepError"] = json!("paused");
        value["sync"] = json!({"share":true,"rule":"newer"});
        value["memories"] = json!([{"id":"0123456789ab","text":"Use tabs","kind":"project","clients":["codex"],"at":1}]);
        value["documents"] = json!({"sources":[{"path":"docs","folder":true}],"at":1,"every":0,"files":{},"dropped":[],"drafts":[learned]});
        value["trial"] = json!({"state":"review","mode":"sleep","rev":0,"round":1,"skill":learned});
        value["pending"] = json!([note]);
        value["scan"]["candidates"] = json!([check]);
        value["policy"] = json!({"skills":[learned],"rules":[note],"checks":[check],"automatic":[check],"blocked":["1111111111111111"],"instructions":"Build first."});
        value["events"] = json!([{"at":1,"rev":0,"kind":"create","detail":"claude"}]);
        let mut expected: Agent = schema::read("Agent", value).unwrap();
        h.store.commit(&a.id, |x| Ok(*x = expected.clone())).unwrap();
        expected.version += 1.0;
        let reopened = Store::open_in(&h.store.dir).unwrap();
        assert_eq!(js::text(&reopened.get(&a.id).unwrap()), js::text(&expected));
        assert_eq!(json!(reopened.list().unwrap()), json!([expected]));
    }

    #[test]
    #[ignore = "time the warm list in a release build"]
    fn warm_project_list() {
        let h = home("warm-list");
        for i in 0..12 {
            let a = h.agent(&format!("project-{i}"));
            h.store
                .commit(&a.id, |x| {
                    x.policy.skills = Some(
                        (0..12).map(|j| skill(&format!("skill-{j}"), &"x".repeat(2050))).collect(),
                    );
                    for j in 0..10 {
                        x.policy.instructions = Some(format!("Step {j}"));
                        x.checkpoint();
                    }
                    for _ in 0..120 {
                        x.event("scan", &"y".repeat(130));
                    }
                    Ok(())
                })
                .unwrap();
        }
        let bytes: i64 = h
            .store
            .db
            .query_row("SELECT avg(length(body)) FROM agents", [], |r| r.get::<_, f64>(0))
            .unwrap() as i64;
        assert_eq!(h.store.list().unwrap().len(), 12);
        let start = std::time::Instant::now();
        for _ in 0..100 {
            std::hint::black_box(h.store.list().unwrap());
        }
        println!("bytes={bytes} ms={:.4}", start.elapsed().as_secs_f64() * 10.0);
    }

    #[test]
    fn release_one_undo_is_atomic_and_removed_with_the_project() {
        let h = home("undo-write");
        let a = h.agent("one");
        let change = |x: &mut Agent| {
            x.checkpoint();
            x.policy.instructions = Some("Build first".into());
            Ok(())
        };
        h.store.db.execute_batch("CREATE TRIGGER fail_save BEFORE UPDATE ON agents BEGIN SELECT RAISE(ABORT,'failed'); END").unwrap();
        assert!(h.store.commit(&a.id, change).is_err());
        assert_eq!(h.store.get(&a.id).unwrap(), a);
        let count = || {
            h.store.db.query_row("SELECT count(*) FROM undo", [], |r| r.get::<_, i64>(0)).unwrap()
        };
        assert_eq!(count(), 0);
        h.store.db.execute_batch("DROP TRIGGER fail_save").unwrap();
        h.store.commit(&a.id, change).unwrap();
        let body = h.store.body("SELECT body FROM agents WHERE id=?", [&a.id]).unwrap().unwrap();
        assert_eq!(js::parse(&body).unwrap()["undo"], json!([]));
        assert_eq!(count(), 1);
        // If the save after a rollback fails, the step is still available.
        h.store.db.execute_batch("CREATE TRIGGER fail_undo BEFORE UPDATE ON agents BEGIN SELECT RAISE(ABORT,'failed'); END").unwrap();
        assert!(h.store.commit(&a.id, |x| h.store.rollback(x)).is_err());
        assert_eq!(count(), 1);
        assert_eq!(h.store.get(&a.id).unwrap().policy.instructions.as_deref(), Some("Build first"));
        h.store.remove(&a.id).unwrap();
        assert_eq!(count(), 0);
    }
}
