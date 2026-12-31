//! OpenCode also reads the skills of the others. It keeps all sessions in one database.
use super::Own;
use crate::{
    places::Homes,
    store::Kept,
    uses::{text, tool, Use, Uses},
};
use fledgent_clients::Client;
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use std::path::{Path, PathBuf};

pub struct Opencode;
impl Own for Opencode {
    fn in_project(&self) -> &'static [&'static str] {
        &[".opencode/skills", ".claude/skills", ".agents/skills"]
    }
    fn of_user(&self, homes: &Homes) -> Vec<PathBuf> {
        // It looks in the usual folder of Claude Code, also when Claude Code itself uses another one.
        let claude = Path::new(&homes.home).join(".claude").join("skills");
        vec![homes.of(Client::Opencode).join("skills"), claude, homes.shared()]
    }
    fn adds_server(&self) -> Option<&'static str> {
        Some("`opencode mcp add notes -- node servers/notes/server.mjs notes`, in the folder of the project")
    }
    fn database(&self, file: &Path) -> Option<(Vec<Use>, Kept)> {
        read(file).ok()
    }
}
fn read(path: &Path) -> rusqlite::Result<(Vec<Use>, Kept)> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(std::time::Duration::from_millis(1500))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF;BEGIN")?;
    let has = |name: &str| {
        let sql = "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?";
        db.query_row(sql, [name], |_| Ok(())).is_ok()
    };
    let mut uses = Uses::default();
    let (mut count, mut oldest) = (0, i64::MAX);
    for (sessions, message, part) in
        [("session", "message", "part"), ("session_v2", "session_message", "session_part")]
    {
        if !has(sessions) {
            continue;
        }
        let n: i64 = db.query_row(&format!("SELECT count(*) FROM {sessions}"), [], |r| r.get(0))?;
        count += n as usize;
        for table in [message, part] {
            if !has(table) {
                continue;
            }
            // Version 2 keeps the session on the message only.
            let sql = if table == "session_part" {
                "SELECT m.session_id,s.directory,p.data FROM session_part p
                 JOIN session_message m ON m.id=p.message_id
                 JOIN session_v2 s ON s.id=m.session_id WHERE p.data LIKE '%skill%'"
                    .to_owned()
            } else {
                format!(
                    "SELECT s.id,s.directory,d.data FROM {table} d
                     JOIN {sessions} s ON s.id=d.session_id WHERE d.data LIKE '%skill%'"
                )
            };
            let mut rows = db.prepare(&sql)?;
            let mut rows = rows.query([])?;
            while let Some(r) = rows.next()? {
                let Ok(data) = serde_json::from_str::<Value>(&r.get::<_, String>(2)?) else {
                    continue;
                };
                uses.session = r.get(0)?;
                uses.dir = r.get(1)?;
                note(&mut uses, &data);
                for p in data.get("content").and_then(Value::as_array).into_iter().flatten() {
                    note(&mut uses, p);
                }
            }
        }
        let created = format!("SELECT min(time_created) FROM {sessions}");
        let first = db.query_row(&created, [], |r| r.get::<_, Option<i64>>(0)).ok().flatten();
        oldest = oldest.min(first.unwrap_or(i64::MAX));
    }
    let oldest = if oldest == i64::MAX { 0 } else { oldest };
    Ok((uses.done(), Kept { count, oldest }))
}
fn note(uses: &mut Uses, p: &Value) {
    if text(p, "type") != "tool" {
        return;
    }
    let name = if text(p, "tool").is_empty() { text(p, "name") } else { text(p, "tool") };
    let Some(state) = p.get("state") else { return };
    let time = |v: Option<&Value>| {
        let t = v.and_then(|v| v.get("time"))?;
        ["start", "ran", "created"].iter().find_map(|k| t.get(k)?.as_i64())
    };
    uses.at = time(Some(state)).or_else(|| time(Some(p))).unwrap_or(0);
    if let Some(input) = state.get("input") {
        tool(uses, name, input);
    }
}
