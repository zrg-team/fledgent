//! The meter's own database. It holds counts, model names and folder names, never text.
use crate::{plans::Plan, receipt::Call};
use fledgent_scan::{
    session::{Metered, Tokens},
    shared::share,
};
use rusqlite::{params, Connection, Result};
use std::{collections::HashMap, path::Path};

/// What one log file or database used. A client can delete its old logs, so this stays.
pub struct Log {
    pub client: String,
    pub path: String,
    pub stamp: String,
    pub sessions: Vec<Metered>,
}
/// A model call that Fledgent made itself.
pub struct Own {
    pub at: i64,
    pub agent: String,
    pub client: String,
    /// Empty when the client did not say. It then used its default model.
    pub model: String,
    pub tokens: Tokens,
    pub usd: Option<f64>,
}

pub struct Store(Connection);
impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        share(&db)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS log(path TEXT PRIMARY KEY, client TEXT NOT NULL,
                stamp TEXT NOT NULL, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS call(at INTEGER NOT NULL, agent TEXT NOT NULL,
                client TEXT NOT NULL, model TEXT NOT NULL, tokens TEXT NOT NULL, usd REAL);
            CREATE TABLE IF NOT EXISTS plan(client TEXT PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS scan(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);",
        )?;
        Ok(Store(db))
    }
    pub fn stamps(&self) -> Result<HashMap<String, String>> {
        let mut q = self.0.prepare("SELECT path,stamp FROM log")?;
        let rows = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        rows.collect()
    }
    /// In path order, so that the same logs always give the same answer.
    pub fn logs(&self) -> Result<Vec<Log>> {
        let mut q = self.0.prepare("SELECT client,path,stamp,body FROM log ORDER BY path")?;
        let rows =
            q.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get::<_, String>(3)?)))?;
        let mut out = Vec::new();
        for row in rows {
            let (client, path, stamp, body) = row?;
            // A row of another version is read again by the next scan.
            let Ok(sessions) = serde_json::from_str(&body) else { continue };
            out.push(Log { client, path, stamp, sessions });
        }
        Ok(out)
    }
    /// Saves the logs that were read together with what the scan as a whole found.
    pub fn save<T: serde::Serialize>(&mut self, logs: &[Log], scan: &T) -> Result<()> {
        let json = |e: serde_json::Error| rusqlite::Error::ToSqlConversionFailure(e.into());
        let t = self.0.transaction()?;
        for l in logs {
            let body = serde_json::to_string(&l.sessions).map_err(json)?;
            t.prepare_cached("INSERT OR REPLACE INTO log(client,path,stamp,body) VALUES(?,?,?,?)")?
                .execute(params![l.client, l.path, l.stamp, body])?;
        }
        let body = serde_json::to_string(scan).map_err(json)?;
        t.execute("INSERT OR REPLACE INTO scan(id,body) VALUES(1,?)", [body])?;
        t.commit()
    }
    pub fn scan<T: serde::de::DeserializeOwned>(&self) -> Option<T> {
        let body: String = self.0.query_row("SELECT body FROM scan", [], |r| r.get(0)).ok()?;
        serde_json::from_str(&body).ok()
    }
    pub fn plan(&self, client: &str) -> Option<Plan> {
        let q = "SELECT body FROM plan WHERE client=?";
        let body: String = self.0.query_row(q, [client], |r| r.get(0)).ok()?;
        serde_json::from_str(&body).ok()
    }
    /// Asking a client takes seconds. What another program has found out meanwhile stays.
    pub fn save_plan(&self, plan: &Plan) -> Result<()> {
        let body = serde_json::to_string(plan).unwrap_or_default();
        let last = |row| format!("max(ifnull({row}.body->>'at',0),ifnull({row}.body->>'tried',0))");
        let q = format!(
            "INSERT INTO plan(client,body) VALUES(?,?)
            ON CONFLICT(client) DO UPDATE SET body=excluded.body WHERE {}>={}",
            last("excluded"),
            last("plan")
        );
        self.0.execute(&q, params![plan.client, body]).map(drop)
    }
    pub fn add(&mut self, at: i64, agent: &str, client: &str, calls: &[Call]) -> Result<()> {
        let t = self.0.transaction()?;
        for c in calls {
            let tokens = serde_json::to_string(&c.tokens).unwrap_or_default();
            let model = c.model.as_deref().unwrap_or_default();
            t.execute(
                "INSERT INTO call(at,agent,client,model,tokens,usd) VALUES(?,?,?,?,?,?)",
                params![at, agent, client, model, tokens, c.usd],
            )?;
        }
        t.commit()
    }
    /// Fills in the default model of a client for the calls that did not name one.
    pub fn name(&self, client: &str, model: &str) -> Result<()> {
        let q = "UPDATE call SET model=? WHERE client=? AND model=''";
        self.0.execute(q, [model, client]).map(drop)
    }
    pub fn calls(&self) -> Result<Vec<Own>> {
        let q = "SELECT at,agent,client,model,tokens,usd FROM call ORDER BY rowid";
        let mut q = self.0.prepare(q)?;
        let rows = q.query_map([], |r| {
            let tokens = serde_json::from_str(&r.get::<_, String>(4)?).unwrap_or_default();
            let (at, agent, client) = (r.get(0)?, r.get(1)?, r.get(2)?);
            Ok(Own { at, agent, client, model: r.get(3)?, tokens, usd: r.get(5)? })
        })?;
        rows.collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_slow_check_does_not_bring_back_older_figures() {
        let store = Store::open(Path::new(":memory:")).unwrap();
        let save = |at, tried| {
            let plan = Plan { client: "claude".into(), at, tried, ..Default::default() };
            store.save_plan(&plan).unwrap();
            store.plan("claude").map(|p| (p.at, p.tried)).unwrap()
        };
        assert_eq!(save(None, Some(5)), (None, Some(5)));
        assert_eq!(save(Some(20), Some(15)), (Some(20), Some(15)));
        assert_eq!(save(Some(10), Some(18)), (Some(20), Some(15)));
        // It was asked again and did not answer.
        assert_eq!(save(Some(20), Some(30)), (Some(20), Some(30)));
        // Another account is in use now, and it did not answer for that one either.
        assert_eq!(save(None, Some(40)), (None, Some(40)));
    }
}
