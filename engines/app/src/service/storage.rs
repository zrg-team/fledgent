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
    team,
    types::Client,
};
use serde::{Deserialize, Serialize};
use serde_json::{
    json,
    value::{to_raw_value, RawValue},
    Map, Value,
};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    sync::Arc,
    thread,
};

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

/// Asks for the sessions that no member of a team has. The page calls them those of the main agent.
const NOBODY: &str = "main";
/// The sessions of a team, named as `engines/disk` finds them.
fn keys_of(links: &team::Links) -> HashSet<String> {
    links.keys().map(|(_, client, key)| format!("{client}:{key}")).collect()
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
    pub fn sessions(&self, app: &Service, mut query: Value) -> Res<Page> {
        let member = query.as_object_mut().and_then(|q| q.remove("member"));
        if let Some(member) = member.as_ref().and_then(Value::as_str) {
            let project = query["agent"].as_str().unwrap_or_default();
            let mut links = team::bindings_for(&app.world, project)?;
            if member == NOBODY {
                query["without"] = json!(keys_of(&links));
            } else {
                links.retain(|_, (id, _)| id == member);
                query["keys"] = json!(keys_of(&links));
            }
        }
        if query["keys"].as_array().is_some_and(Vec::is_empty) {
            return Ok(Page { total: 0., bytes: 0., list: vec![] });
        }
        let roots = app.pool.get()?.roots()?;
        let mut page: Page = serde_json::from_str(self.disk.ask(&roots, "sessions", query)?.get())?;
        if !page.list.is_empty() {
            // One lookup for the page, including conversations whose terminals have closed.
            let links = team::bindings(&app.world)?;
            if !links.is_empty() {
                for row in &mut page.list {
                    let (Some(agent), Some(client), Some(key)) =
                        (word(row, "agent"), word(row, "client"), word(row, "key"))
                    else {
                        continue;
                    };
                    let key = (agent.to_owned(), client.to_owned(), key.to_owned());
                    if let Some((member, name)) = links.get(&key) {
                        row.insert("member".into(), member.clone().into());
                        row.insert("memberName".into(), name.clone().into());
                    }
                }
            }
        }
        Ok(page)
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
            Some("storageTeam") => {
                let each = q["each"].as_u64().unwrap_or_default() as usize;
                let project = q["agent"].as_str().unwrap_or_default();
                Ok(to_raw_value(&self.team(app, project, each)?)?)
            }
            _ => Ok(to_raw_value(&self.marked(app, q)?)?),
        }
    }
    /// The same as `sessions`, and each of them says whether it runs now.
    fn marked(&self, app: &Service, q: Value) -> Res<Page> {
        thread::scope(|scope| {
            // No list fails only because it is not known what runs.
            let running = scope.spawn(|| self.running(app).unwrap_or_default());
            let mut page = self.sessions(app, q)?;
            let running = running.join().unwrap_or_default();
            for s in &mut page.list {
                mark(&running, s);
            }
            Ok(page)
        })
    }
    fn team(&self, app: &Service, project: &str, each: usize) -> Res<BTreeMap<String, Few>> {
        let mut keys = keys_of(&team::bindings_for(&app.world, project)?);
        for x in app.terminals.agents()? {
            if let Some(key) = &x.resume {
                keys.remove(&key_of(x.client, key));
            }
        }
        let query = json!({
            "agent": project, "count": keys.len(), "keys": keys, "own": true, "sort": "new"
        });
        Ok(few(self.marked(app, query)?.list, each))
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
    /// What is on the disk about one session. The list in memory can be a moment old, and then it does
    /// not have one that has just begun.
    pub fn one(&self, app: &Service, client: Client, key: &str) -> Res<Option<Stored>> {
        let keys = [key_of(client, key)];
        let found = self.named(app, &keys, 1)?.pop();
        if found.is_some() {
            return Ok(found);
        }
        self.disk.look_again();
        Ok(self.named(app, &keys, 1)?.pop())
    }
}

/// The newest sessions of a member, and how many there are.
#[derive(Default, Serialize)]
struct Few {
    total: usize,
    list: Vec<Stored>,
}
/// One member can have hundreds of them, and most pages only show the first few.
fn few(newest_first: Vec<Stored>, each: usize) -> BTreeMap<String, Few> {
    let mut all: BTreeMap<String, Few> = BTreeMap::new();
    for s in newest_first {
        let Some(member) = word(&s, "member") else { continue };
        let of = all.entry(member.to_owned()).or_default();
        of.total += 1;
        if of.list.len() < each {
            of.list.push(s);
        }
    }
    all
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
    #[test]
    fn sessions_of_a_team_are_found_by_their_keys() {
        let names = ["p", "claude", "a"].map(str::to_owned);
        let [project, client, key] = names;
        let links = team::Links::from([((project, client, key), ("m-1".into(), "Rivet".into()))]);
        assert_eq!(keys_of(&links), HashSet::from([key_of(Client::Claude, "a")]));
    }
    #[test]
    fn each_member_has_its_newest_sessions_and_their_number() {
        let of = |key: usize, member: Option<&str>| fields(json!({ "key": key, "member": member }));
        let mut list: Vec<Stored> = (0..300).map(|n| of(n, Some("m-1"))).collect();
        list.insert(7, of(900, Some("m-2")));
        list.insert(3, of(901, None));
        let all = few(list, 4);
        let keys = |id: &str| all[id].list.iter().map(|s| s["key"].clone()).collect::<Vec<_>>();
        assert_eq!(
            (all["m-1"].total, keys("m-1")),
            (300, vec![0.into(), 1.into(), 2.into(), 3.into()])
        );
        assert_eq!((all["m-2"].total, keys("m-2")), (1, vec![900.into()]));
        assert_eq!(all.len(), 2);
    }
}
