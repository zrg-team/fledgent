//! What the sessions of all agents take on the disk, and what can go.
use super::{asks::Request, Service};
use crate::{
    fault::Res,
    helpers::{fields, Follow},
    history::{
        disk::{storage_parts, Disk},
        Programs,
    },
    home::World,
    types::Client,
};
use serde::{Deserialize, Serialize};
use serde_json::{
    json,
    value::{to_raw_value, RawValue},
    Map, Value,
};
use std::{collections::HashMap, sync::Arc, thread};

pub fn key_of(client: Client, key: &str) -> String {
    format!("{client}:{key}")
}
/// The sessions that run now, in any window, with the terminal of the app that shows them.
pub type Running = HashMap<String, Option<String>>;
/// A session on the disk, as `engines/disk` describes it.
pub type Stored = Map<String, Value>;
#[derive(Deserialize, Serialize)]
pub struct Page {
    pub total: f64,
    pub bytes: f64,
    pub list: Vec<Stored>,
}
pub fn word<'a>(s: &'a Stored, name: &str) -> Option<&'a str> {
    s.get(name).and_then(Value::as_str)
}
pub fn stored_key(s: &Stored) -> String {
    format!("{}:{}", word(s, "client").unwrap_or_default(), word(s, "key").unwrap_or_default())
}
/// Tells whether a session runs now.
pub fn mark(running: &Running, s: &mut Stored) {
    if let Some(terminal) = running.get(&stored_key(s)) {
        let shown = terminal.as_ref().map(|id| json!({ "terminal": id }));
        s.insert("runs".into(), shown.unwrap_or_else(|| json!({})));
    }
}

pub struct Storage {
    pub disk: Disk,
}
impl Storage {
    pub fn new(world: &Arc<World>) -> Self {
        Storage { disk: Disk::new(world) }
    }
    pub fn running(&self, app: &Service) -> Res<Running> {
        let mut found = Running::new();
        for s in app.watcher.everywhere()? {
            if let Some(key) = s.key {
                found.insert(key_of(s.client, &key), s.terminal);
            }
        }
        // One that has just started may not have written anything that tells its session.
        for x in app.terminals.agents()? {
            if let (None, Some(key)) = (&x.ended, &x.resume) {
                found.insert(key_of(x.client, key), Some(x.id));
            }
        }
        Ok(found)
    }
    pub fn sessions(&self, app: &Service, query: Value) -> Res<Page> {
        let roots = app.pool.get()?.roots()?;
        Ok(serde_json::from_str(self.disk.ask(&roots, "sessions", query)?.get())?)
    }
    /// `q` is a checked `StorageAsk`.
    pub fn ask(&self, app: &Service, mut q: Value) -> Res<Box<RawValue>> {
        let op = q.as_object_mut().and_then(|q| q.remove("op")).unwrap_or_default();
        let roots = app.pool.get()?.roots()?;
        match op.as_str() {
            Some("storageTotals") => self.disk.ask(&roots, "totals", json!({})),
            Some("storageIds") => self.disk.ask(&roots, "ids", q),
            Some("storageParts") => {
                let busy: Vec<String> = self.running(app)?.into_keys().collect();
                storage_parts(&app.world, &roots, &busy)
            }
            _ => thread::scope(|scope| {
                // No list fails only because it is not known what runs.
                let running = scope.spawn(|| self.running(app).unwrap_or_default());
                let mut page = self.sessions(app, q)?;
                let running = running.join().unwrap_or_default();
                for s in &mut page.list {
                    mark(&running, s);
                }
                Ok(to_raw_value(&page)?)
            }),
        }
    }
    /// Nothing is changed when it is not known what runs.
    pub fn change(&self, app: &Service, r: &Request, run: &Programs, report: Follow) -> Res<Value> {
        let roots = app.pool.get()?.roots()?;
        let busy: Vec<String> = self.running(app)?.into_keys().collect();
        match r {
            Request::StorageClean { parts, pack } => {
                self.disk.clean(&roots, parts, pack.as_ref(), &busy, Some(report))
            }
            Request::StorageChange { act, ids } => {
                self.disk.change(&roots, act, ids, &busy, run, Some(report))
            }
            _ => unreachable!("only a change of the storage gets here"),
        }
    }
    /// Puts one session back that was compressed, so that its client can go on with it.
    pub fn unpack(&self, app: &Service, id: &str) -> Res<()> {
        let roots = app.pool.get()?.roots()?;
        self.disk.change(&roots, "unpack", &json!([id]), &[], &Programs::new(), None).map(|_| ())
    }
    /// What is on the disk about these sessions.
    pub fn named(&self, app: &Service, keys: &[String], count: usize) -> Res<Vec<Stored>> {
        Ok(self.sessions(app, json!({ "keys": keys, "count": count }))?.list)
    }
}

/// The fields of an answer that something is added to.
pub fn with(about: impl Serialize, more: Value) -> Value {
    let mut all = fields(about);
    all.extend(fields(more));
    all.into()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_session_that_runs_says_so() {
        let running = Running::from([
            ("claude:a".to_owned(), Some("t1".to_owned())),
            ("codex:b".to_owned(), None),
        ]);
        let of = |client: &str, key: &str| {
            let mut s = fields(json!({ "client": client, "key": key }));
            mark(&running, &mut s);
            s.get("runs").cloned()
        };
        assert_eq!(of("claude", "a"), Some(json!({ "terminal": "t1" })));
        assert_eq!(of("codex", "b"), Some(json!({})));
        assert_eq!(of("codex", "a"), None);
    }
}
