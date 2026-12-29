//! The database of this program. It holds names, folders, times and test results, and the
//! public lists of the skill market. No text of a session is ever kept.
use crate::{fault::Result, uses::Use};
use fledgent_clients::Client;
use fledgent_scan::shared::share;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub fn now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}
/// What each client still has, so that "never used" can say how far back that is.
#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Kept {
    pub count: usize,
    /// When the oldest log was written.
    pub oldest: i64,
}
#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Scan {
    pub at: i64,
    pub logs: BTreeMap<String, Kept>,
}
pub struct Log {
    pub client: Client,
    pub key: String,
    pub stamp: String,
    pub uses: Vec<Use>,
}
pub struct Store {
    db: Connection,
    pub dir: PathBuf,
}
impl Store {
    pub fn open(dir: &Path) -> Result<Self> {
        let db = Connection::open(dir.join("skills.db"))?;
        Self::with(db, dir)
    }
    #[cfg(test)]
    pub fn memory(dir: &Path) -> Self {
        Self::with(Connection::open_in_memory().unwrap(), dir).unwrap()
    }
    fn with(db: Connection, dir: &Path) -> Result<Self> {
        share(&db)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS log(key TEXT PRIMARY KEY, client TEXT NOT NULL,
                stamp TEXT NOT NULL, uses TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS fact(name TEXT PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS test(hash TEXT PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS origin(path TEXT PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS folder(path TEXT PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS keep(id TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS web(key TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL);",
        )?;
        Ok(Store { db, dir: dir.to_owned() })
    }
    pub fn stamps(&self) -> Result<HashMap<String, String>> {
        let mut q = self.db.prepare("SELECT key,stamp FROM log")?;
        let rows = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
    /// Clients delete old logs. What was used in them stays known.
    pub fn save(&mut self, logs: &[Log], scan: &Scan) -> Result<()> {
        let t = self.db.transaction()?;
        for l in logs {
            t.prepare_cached("INSERT OR REPLACE INTO log(key,client,stamp,uses) VALUES(?,?,?,?)")?
                .execute(params![l.key, l.client.name(), l.stamp, json(&l.uses)])?;
        }
        t.execute("INSERT OR REPLACE INTO fact(name,body) VALUES('scan',?)", [json(scan)])?;
        Ok(t.commit()?)
    }
    pub fn scan(&self) -> Result<Scan> {
        let q = "SELECT body FROM fact WHERE name='scan'";
        let body: Option<String> = self.db.query_row(q, [], |r| r.get(0)).optional()?;
        Ok(body.and_then(|b| serde_json::from_str(&b).ok()).unwrap_or_default())
    }
    /// Every use by the name of the skill.
    pub fn uses(&self) -> Result<HashMap<String, Vec<(String, Use)>>> {
        let mut q = self.db.prepare("SELECT client,uses FROM log WHERE uses<>'[]'")?;
        let rows = q.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        let mut out: HashMap<String, Vec<_>> = HashMap::new();
        for row in rows {
            let (client, uses) = row?;
            for u in serde_json::from_str::<Vec<Use>>(&uses).unwrap_or_default() {
                out.entry(u.skill.clone()).or_default().push((client.clone(), u));
            }
        }
        Ok(out)
    }
    fn get<T: DeserializeOwned>(&self, table: &str, by: &str, key: &str) -> Option<T> {
        let q = format!("SELECT body FROM {table} WHERE {by}=?");
        let body: String = self.db.query_row(&q, [key], |r| r.get(0)).ok()?;
        serde_json::from_str(&body).ok()
    }
    pub fn test(&self, hash: &str) -> Option<serde_json::Value> {
        self.get("test", "hash", hash)
    }
    pub fn save_test(&self, hash: &str, body: &serde_json::Value) -> Result<()> {
        let q = "INSERT OR REPLACE INTO test(hash,body) VALUES(?,?)";
        self.db.execute(q, params![hash, body.to_string()])?;
        Ok(())
    }
    pub fn origin(&self, path: &Path) -> Option<serde_json::Value> {
        self.get("origin", "path", &path.to_string_lossy())
    }
    pub fn save_origin(&self, path: &Path, body: &serde_json::Value) -> Result<()> {
        let q = "INSERT OR REPLACE INTO origin(path,body) VALUES(?,?)";
        self.db.execute(q, params![path.to_string_lossy(), body.to_string()])?;
        Ok(())
    }
    pub fn folders(&self) -> Result<HashMap<String, String>> {
        let mut q = self.db.prepare("SELECT path,body FROM folder")?;
        let rows = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
    pub fn save_folders(&self, list: &[(String, String)]) -> Result<()> {
        if list.is_empty() {
            return Ok(());
        }
        let t = self.db.unchecked_transaction()?;
        for (path, body) in list {
            t.execute("INSERT OR REPLACE INTO folder(path,body) VALUES(?,?)", params![path, body])?;
        }
        Ok(t.commit()?)
    }
    pub fn kept(&self, id: &str) -> bool {
        self.db.query_row("SELECT 1 FROM keep WHERE id=?", [id], |_| Ok(())).is_ok()
    }
    pub fn keep(&self, id: &str, on: bool) -> Result<()> {
        let q = if on {
            "INSERT OR IGNORE INTO keep(id) VALUES(?)"
        } else {
            "DELETE FROM keep WHERE id=?"
        };
        self.db.execute(q, [id])?;
        Ok(())
    }
    /// What was downloaded before, with the time of that.
    pub fn web(&self, key: &str) -> Option<(i64, String)> {
        let q = "SELECT at,body FROM web WHERE key=?";
        self.db.query_row(q, [key], |r| Ok((r.get(0)?, r.get(1)?))).ok()
    }
    pub fn save_web(&self, key: &str, body: &str) -> Result<()> {
        // Searches and details would pile up otherwise.
        self.db.execute("DELETE FROM web WHERE at<?", [now() - 30 * 86_400_000])?;
        let q = "INSERT OR REPLACE INTO web(key,at,body) VALUES(?,?,?)";
        self.db.execute(q, params![key, now(), body])?;
        Ok(())
    }
}
fn json<T: Serialize>(v: &T) -> String {
    serde_json::to_string(v).unwrap_or_default()
}
