//! OpenCode: one database for everything.
use super::{Look, Own};
use crate::{
    common::{open, tree},
    folder::{self, size},
    model::{Done, Item, Session, Where},
    parts::{logs, split, whole, Names, Part, Spare},
    remove::{count, PATIENCE},
};
use fledgent_clients::Client;
use fledgent_scan::{
    run::{command, end, listen},
    text::{short, LONG},
};
use rusqlite::Result;
use serde::Deserialize;
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

/// The names in its folder, by what they are for.
const NAMES: Names = &[("undo", &["snapshot"]), ("cache", &["log", "bin"])];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Folders {
    #[serde(rename = "opencode")]
    databases: Vec<PathBuf>,
    /// Its other folders: downloads and state.
    #[serde(rename = "opencodeCache")]
    cache: Vec<PathBuf>,
}
pub struct Opencode;
impl Own for Opencode {
    fn look(&self) -> Box<dyn Look> {
        Box::new(Known::default())
    }
    fn parts(&self, at: &Where) -> Vec<Part> {
        let Some(own) = at.read::<Folders>() else { return vec![] };
        let database = |name: &str| {
            name.contains(".sqlite") || name.starts_with("opencode") && name.contains(".db")
        };
        let homes = homes(&own.databases).into_iter();
        let mut parts: Vec<Part> =
            homes.flat_map(|d| split(Client::Opencode, d, NAMES, database)).collect();
        let alone = |p: &&PathBuf| !p.parent().is_some_and(is_home);
        let other: Vec<PathBuf> =
            own.databases.iter().filter(alone).flat_map(|p| files(p)).collect();
        parts.push(whole(Client::Opencode, "database", &other));
        parts.push(whole(Client::Opencode, "cache", &own.cache));
        // The sessions are in this database too, and they are counted on their own.
        let mut sessions: u64 =
            Known::default().list(at).iter().map(|item| item.session.bytes).sum();
        for part in parts.iter_mut().filter(|p| p.id == "database") {
            let less = sessions.min(part.bytes);
            part.bytes -= less;
            sessions -= less;
        }
        parts
    }
    fn spare(&self, at: &Where, part: &str, _busy: &HashSet<String>) -> Vec<Spare> {
        let Some(own) = at.read::<Folders>().filter(|_| part == "cache") else { return vec![] };
        // The download of a new version stays here when it was not finished.
        let old = |p: &PathBuf| {
            let name = p.file_name().unwrap_or_default().to_string_lossy();
            name.starts_with("opencode-upgrade-")
        };
        let list = own.cache.iter().flat_map(|d| {
            let files = folder::list(d).into_iter().map(|e| e.path()).filter(old);
            files.map(|p| Spare::new(d, p)).collect::<Vec<_>>()
        });
        let mut list: Vec<Spare> = list.filter(|s| s.quiet(1)).collect();
        let kept: Vec<PathBuf> = homes(&own.databases).into_iter().map(|d| d.join("log")).collect();
        list.extend(logs(&kept));
        list
    }
    /// It deletes them itself.
    fn remove(&self, at: &Where, run: Option<&[String]>, items: &[&Item], done: &mut Done) {
        match (run, at.read::<Folders>()) {
            (Some(run), Some(own)) => remove(at, &own.databases, run, items, done),
            _ => done.failed += items.len(),
        }
    }
}

/// The sessions of each database, with its size when they were read.
#[derive(Default)]
struct Known(HashMap<PathBuf, ((u64, i64), Vec<Session>)>);
impl Look for Known {
    fn list(&mut self, at: &Where) -> Vec<Item> {
        let own = at.read::<Folders>();
        let list = own.map_or(vec![], |own| list(&own.databases, self));
        list.into_iter().map(Item::alone).collect()
    }
}

/// A database keeps new rows in a file beside it for a while.
fn stamp(path: &Path) -> (u64, i64) {
    let wal = path.with_extension("db-wal");
    let all = size(path).add(size(&wal));
    (all.bytes, all.newest)
}
fn list(databases: &[PathBuf], Known(known): &mut Known) -> Vec<Session> {
    for path in databases.iter().filter(|p| p.is_file()) {
        let stamp = stamp(path);
        if known.get(path).is_some_and(|(s, _)| *s == stamp) {
            continue;
        }
        // While it is locked, the last answer is still nearly right.
        if let Ok(list) = read(path) {
            known.insert(path.clone(), (stamp, list));
        }
    }
    known.retain(|path, _| databases.contains(path) && path.is_file());
    known.values().flat_map(|(_, list)| list.iter().cloned()).collect()
}
fn read(path: &Path) -> Result<Vec<Session>> {
    let db = open(path)?;
    let has = |name: &str| {
        let sql = "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?";
        db.query_row(sql, [name], |_| Ok(())).is_ok()
    };
    let mut out = Vec::new();
    let layouts =
        [("session", "message", "part"), ("session_v2", "session_message", "session_part")];
    for (table, message, part) in layouts.into_iter().filter(|(t, ..)| has(t)) {
        let mut sizes: HashMap<String, u64> = HashMap::new();
        for rows in [message, part].into_iter().filter(|t| has(t)) {
            let sql = format!("SELECT session_id,sum(octet_length(data)) FROM {rows} GROUP BY 1");
            let mut rows = db.prepare(&sql)?;
            let list = rows.query_map([], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, Option<i64>>(1)?.unwrap_or(0) as u64))
            })?;
            for (id, bytes) in list.flatten() {
                *sizes.entry(id).or_default() += bytes;
            }
        }
        let mut rows = db.prepare(&format!(
            "SELECT id,parent_id,title,directory,time_created,time_updated FROM {table}"
        ))?;
        let list = rows.query_map([], |r| {
            let key: String = r.get(0)?;
            let session = Session {
                title: r.get::<_, Option<String>>(2)?.map(|s| short(&s, LONG)),
                dir: r.get(3)?,
                started: r.get(4)?,
                used: r.get(5)?,
                bytes: sizes.get(&key).copied().unwrap_or(0),
                ..Session::new(Client::Opencode, format!("opencode/{key}"), key)
            };
            Ok((session, r.get(1)?))
        })?;
        out.extend(tree(list.collect::<Result<Vec<_>>>()?.into_iter()));
    }
    Ok(out)
}
/// The user can put the database anywhere, and then the files around it are not its own.
fn is_home(dir: &Path) -> bool {
    dir.file_name().is_some_and(|n| n == "opencode")
}
fn homes(databases: &[PathBuf]) -> HashSet<&Path> {
    databases.iter().filter_map(|p| p.parent()).filter(|d| is_home(d)).collect()
}
/// A database and what SQLite keeps beside it.
fn files(database: &Path) -> Vec<PathBuf> {
    let name = |end: &str| PathBuf::from(database.to_string_lossy().into_owned() + end);
    ["", "-wal", "-shm"].into_iter().map(name).collect()
}
/// Version 1 says only its number, and version 2 "opencode v2.6.7".
fn major(version: &str) -> Option<u32> {
    let number = version.split_whitespace().next_back()?;
    number.trim_start_matches('v').split('.').next()?.parse().ok()
}
/// Whether it has to bring its own server for a command. Version 2 would otherwise start one
/// that stays. One that runs already is asked, because it knows the sessions that it has open.
fn alone(at: &Where, run: &[String]) -> bool {
    let says = |args: &[&str]| {
        let mut child = command(run, args, &at.own)?.stdin(Stdio::null()).spawn().ok()?;
        let lines = listen(&mut child);
        end(child, Duration::from_secs(10)).then(|| lines.recv().ok()).flatten()
    };
    let version = says(&["--version"]);
    version.as_deref().and_then(major).is_some_and(|n| n > 1)
        && !says(&["service", "status"]).is_some_and(|s| s.starts_with("http"))
}
fn remove(at: &Where, databases: &[PathBuf], run: &[String], items: &[&Item], done: &mut Done) {
    let size = || databases.iter().map(|p| stamp(p).0).sum::<u64>() as i64;
    let before = size();
    let own: &[&str] = if alone(at, run) { &["--standalone"] } else { &[] };
    for item in items {
        let args = [&["session", "delete", &item.session.key], own].concat();
        let ended = command(run, &args, &at.own)
            .and_then(|mut c| c.stdin(Stdio::null()).spawn().ok())
            .map(|mut child| {
                // Its output is not needed, but a full pipe would stop it.
                let _out = listen(&mut child);
                end(child, PATIENCE)
            });
        count(done, item, (ended == Some(true)).then_some(0));
    }
    // The database keeps the room for new sessions. It only counts when the file got smaller.
    done.freed += (before - size()).max(0);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_the_version() {
        let all = ["opencode v2.6.7", "1.1.53", "v2.0.0-beta.1", "", "unknown"];
        assert_eq!(all.map(major), [Some(2), Some(1), Some(2), None, None]);
    }
}
