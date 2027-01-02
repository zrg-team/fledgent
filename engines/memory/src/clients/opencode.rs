//! OpenCode: it has no memory of its own. It only reads a file with instructions for all projects, and
//! the notes that the clients of a project share.
use super::{Found, Guide, Look, Own};
use crate::{
    files::Files,
    model::Where,
    places::Map,
    uses::{text, Touch, Trail},
};
use fledgent_clients::Client;
use rusqlite::{Connection, OpenFlags};
use serde::Deserialize;
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Deserialize)]
struct Set {
    /// `~/.config/opencode`.
    #[serde(rename = "opencode")]
    home: PathBuf,
    /// The CLAUDE.md that it reads when it has no file there.
    #[serde(rename = "opencodeClaude")]
    other: Option<PathBuf>,
}
impl Set {
    fn mine(&self) -> PathBuf {
        self.home.join("AGENTS.md")
    }
}
pub struct Opencode;
impl Own for Opencode {
    fn look(&self) -> Box<dyn Look> {
        Box::new(Known)
    }
    fn guide(&self, at: &Where, files: &Files) -> Option<Guide> {
        let own = at.read::<Set>()?;
        let path = own.mine();
        // A new AGENTS.md would hide the other file.
        let says = |other: &PathBuf| !files.has(&path) && !files.text(other).trim().is_empty();
        Some(match own.other.filter(says) {
            Some(path) => Guide { path, lent: true },
            None => Guide { path, lent: false },
        })
    }
    fn database(&self, file: &Path, home: &str) -> Option<Vec<Touch>> {
        read(file, home).ok()
    }
}
/// It keeps all sessions in one database, and its second version has other tables for them.
fn read(file: &Path, home: &str) -> rusqlite::Result<Vec<Touch>> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(file, flags)?;
    db.busy_timeout(Duration::from_millis(1500))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF;BEGIN")?;
    let has = |name: &str| {
        let sql = "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?";
        db.query_row(sql, [name], |_| Ok(())).is_ok()
    };
    let mut trail = Trail::new(Client::Opencode, home);
    let of = |table: &str, sessions: &str| {
        format!(
            "SELECT s.id,s.directory,d.data FROM {table} d JOIN {sessions} s ON s.id=d.session_id
             WHERE d.data LIKE '%memor%'"
        )
    };
    // There, the part of a message only knows its message.
    let parts = "SELECT m.session_id,s.directory,p.data FROM session_part p
         JOIN session_message m ON m.id=p.message_id
         JOIN session_v2 s ON s.id=m.session_id WHERE p.data LIKE '%memor%'";
    for (table, sessions, sql) in [
        ("part", "session", of("part", "session")),
        ("session_message", "session_v2", of("session_message", "session_v2")),
        ("session_part", "session_v2", parts.to_owned()),
    ] {
        if !has(table) || !has(sessions) {
            continue;
        }
        let mut rows = db.prepare(&sql)?;
        let mut rows = rows.query([])?;
        while let Some(row) = rows.next()? {
            let data: String = row.get(2)?;
            let Ok(data) = serde_json::from_str::<Value>(&data) else { continue };
            (trail.session, trail.dir) = (row.get(0)?, row.get(1)?);
            let inner = data["content"].as_array();
            [&data].into_iter().chain(inner.into_iter().flatten()).for_each(|p| call(&mut trail, p));
        }
    }
    Ok(trail.touches)
}
fn call(trail: &mut Trail, part: &Value) {
    let state = &part["state"];
    if text(part, "type") != "tool" || !state["input"].is_object() {
        return;
    }
    let time = |of: &Value| {
        ["start", "ran", "created"].iter().find_map(|key| of["time"].get(key)?.as_i64())
    };
    let named = |keys: [&'static str; 2]| {
        keys.iter().map(|k| text(part, k)).find(|t| !t.is_empty()).unwrap_or_default()
    };
    let at = time(state).or_else(|| time(part)).unwrap_or(0);
    trail.calls(named(["callID", "id"]), at, named(["tool", "name"]), &state["input"]);
}
struct Known;
impl Look for Known {
    fn find(&mut self, at: &Where, _places: &mut Map) -> Found {
        let Some(own) = at.read::<Set>() else { return Found::default() };
        let files = [own.mine()].into_iter().chain(own.other).map(|path| (path, None)).collect();
        Found { files, ..Default::default() }
    }
}
