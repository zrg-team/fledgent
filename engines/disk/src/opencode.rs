//! OpenCode: one database for everything.
use crate::{
    codex::{open, tree},
    folder::size,
    model::{Session, Where},
};
use fledgent_scan::text::{short, LONG};
use rusqlite::Result;
use std::{collections::HashMap, path::Path};

/// The sessions of each database, with its size when they were read.
pub type Known = HashMap<std::path::PathBuf, ((u64, i64), Vec<Session>)>;

/// A database keeps new rows in a file beside it for a while.
pub fn stamp(path: &Path) -> (u64, i64) {
    let wal = path.with_extension("db-wal");
    let all = size(path).add(size(&wal));
    (all.bytes, all.newest)
}
pub fn list(at: &Where, known: &mut Known) -> Vec<Session> {
    for path in at.opencode.iter().filter(|p| p.is_file()) {
        let stamp = stamp(path);
        if known.get(path).is_some_and(|(s, _)| *s == stamp) {
            continue;
        }
        // While it is locked, the last answer is still nearly right.
        if let Ok(list) = read(path) {
            known.insert(path.clone(), (stamp, list));
        }
    }
    known.retain(|path, _| at.opencode.contains(path) && path.is_file());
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
                id: format!("opencode/{key}"),
                client: "opencode",
                title: r.get::<_, Option<String>>(2)?.map(|s| short(&s, LONG)),
                dir: r.get(3)?,
                started: r.get(4)?,
                used: r.get(5)?,
                bytes: sizes.get(&key).copied().unwrap_or(0),
                key,
                ..Default::default()
            };
            Ok((session, r.get(1)?))
        })?;
        out.extend(tree(list.collect::<Result<Vec<_>>>()?.into_iter()));
    }
    Ok(out)
}
