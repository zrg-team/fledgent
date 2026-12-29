//! Codex: a database of threads, and a log per thread. It compresses old logs by itself.
use crate::{
    folder::{self, millis},
    model::{Session, Where},
};
use fledgent_scan::{
    read::{lines, Blocks},
    text::{short, LONG},
};
use rayon::prelude::*;
use rusqlite::{Connection, OpenFlags};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

/// What a log without a row in the database says about itself.
type Head = (Option<String>, Option<String>);
pub type Known = HashMap<PathBuf, Head>;
#[derive(Default)]
struct Row {
    title: Option<String>,
    prompt: Option<String>,
    dir: Option<String>,
    branch: Option<String>,
    started: Option<i64>,
    parent: Option<String>,
    /// The part of Codex that started it, when no person did.
    helper: bool,
}
struct Log {
    path: PathBuf,
    bytes: u64,
    used: i64,
}

/// Opens a database only for reading, also while the client writes.
pub fn open(path: &Path) -> rusqlite::Result<Connection> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(std::time::Duration::from_millis(1500))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF")?;
    Ok(db)
}
/// The database gets a new number when its layout changes.
fn database(home: &Path) -> Option<PathBuf> {
    let files = [home.to_owned(), home.join("sqlite")];
    let number = |f: &fs::DirEntry| {
        let name = f.file_name();
        name.to_str()?.strip_prefix("state_")?.strip_suffix(".sqlite")?.parse::<u32>().ok()
    };
    let list = files.iter().flat_map(|d| folder::list(d));
    list.filter_map(|f| Some((number(&f)?, f.path()))).max().map(|(_, path)| path)
}
fn threads(home: &Path) -> rusqlite::Result<HashMap<String, Row>> {
    let Some(path) = database(home) else { return Ok(HashMap::new()) };
    let db = open(&path)?;
    let names = |table: &str| -> rusqlite::Result<Vec<String>> {
        let mut rows = db.prepare(&format!("PRAGMA table_info({table})"))?;
        let list = rows.query_map([], |r| r.get(1))?;
        list.collect()
    };
    let known = names("threads")?;
    // Columns come and go between versions.
    let col = |name: &'static str| if known.iter().any(|k| k == name) { name } else { "NULL" };
    let sql = format!(
        "SELECT id,{},{},{},{},{},{},{},{} FROM threads",
        col("name"),
        col("title"),
        col("preview"),
        col("first_user_message"),
        col("cwd"),
        col("git_branch"),
        col("created_at"),
        col("source")
    );
    let mut rows = db.prepare(&sql)?;
    let text = |r: &rusqlite::Row, i: usize| -> Option<String> {
        r.get::<_, Option<String>>(i).ok().flatten().filter(|s| !s.trim().is_empty())
    };
    let list = rows.query_map([], |r| {
        let said = text(r, 3).or(text(r, 4)).map(|s| short(&s, LONG));
        let title = text(r, 1).or(text(r, 2)).map(|s| short(&s, LONG)).or(said.clone());
        let source = text(r, 8).unwrap_or_default();
        let row = Row {
            prompt: said.filter(|s| Some(s) != title.as_ref()),
            title,
            dir: text(r, 5).map(|d| d.trim_start_matches(r"\\?\").to_owned()),
            branch: text(r, 6),
            started: r.get::<_, Option<i64>>(7).ok().flatten().map(|s| s * 1000),
            parent: None,
            helper: source.contains("\"subagent\""),
        };
        Ok((r.get::<_, String>(0)?, row))
    })?;
    let mut out: HashMap<String, Row> = list.collect::<rusqlite::Result<_>>()?;
    if !names("thread_spawn_edges")?.is_empty() {
        let mut rows =
            db.prepare("SELECT child_thread_id,parent_thread_id FROM thread_spawn_edges")?;
        let list = rows.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        for (child, parent) in list.flatten() {
            if let Some(row) = out.get_mut(&child) {
                row.parent = Some(parent);
            }
        }
    }
    Ok(out)
}
/// The ID at the end of `rollout-<time>-<id>.jsonl`.
fn key(path: &Path) -> Option<String> {
    let name = path.file_name()?.to_str()?;
    let name = name.strip_suffix(".zst").unwrap_or(name).strip_suffix(".jsonl")?;
    super::claude::uuid(name.get(name.len().checked_sub(36)?..)?).map(str::to_owned)
}
fn head(path: &Path) -> Head {
    let first = || {
        let block = Blocks::open(path, 0).ok()?.next(256 << 10).ok()??;
        let mut rows = lines(&block).filter_map(|l| serde_json::from_slice(l).ok());
        rows.find(|v: &serde_json::Value| v["type"] == "session_meta")
    };
    let Some(v) = first() else { return Head::default() };
    let text = |v: &serde_json::Value| v.as_str().map(str::to_owned);
    (
        text(&v["payload"]["cwd"]),
        text(&v["payload"]["source"]["subagent"]["thread_spawn"]["parent_thread_id"]),
    )
}

pub fn list(at: &Where, known: &mut Known) -> Vec<Session> {
    let mut files = Vec::new();
    for name in ["sessions", "archived_sessions"] {
        fledgent_scan::files::walk(&at.codex.join(name), &mut files, &mut 0);
    }
    let read = |path: &PathBuf| {
        let m = fs::metadata(path).ok()?;
        let log = Log { path: path.clone(), bytes: m.len(), used: millis(&m) };
        Some((key(path)?, log))
    };
    let mut logs: HashMap<String, Vec<Log>> = HashMap::new();
    for (key, log) in files.par_iter().filter_map(read).collect::<Vec<_>>() {
        logs.entry(key).or_default().push(log);
    }
    // While the database is locked, the logs still say how much room they take.
    let mut rows = threads(&at.codex).unwrap_or_default();
    let new: Vec<&PathBuf> =
        logs.iter().filter(|(k, _)| !rows.contains_key(*k)).map(|(_, l)| &l[0].path).collect();
    let heads = new.par_iter().map(|p| {
        let head = known.get(*p).cloned().unwrap_or_else(|| head(p));
        ((*p).clone(), head)
    });
    let heads: Known = heads.collect();
    *known = heads;
    for (key, list) in &logs {
        if let Some((dir, parent)) = known.get(&list[0].path) {
            let row = Row { dir: dir.clone(), parent: parent.clone(), ..Default::default() };
            rows.entry(key.clone()).or_insert(row);
        }
    }
    tree(rows.into_iter().filter_map(|(key, row)| {
        let list = logs.get(&key)?;
        let session = Session {
            id: format!("codex/{key}"),
            client: "codex",
            key,
            title: row.title,
            prompt: row.prompt,
            dir: row.dir,
            branch: row.branch,
            started: row.started,
            used: list.iter().map(|l| l.used).max()?,
            bytes: list.iter().map(|l| l.bytes).sum(),
            helper: row.helper,
            ..Default::default()
        };
        Some((session, row.parent))
    }))
}
/// Adds each sub-agent to the session that it worked for. One without such a session is on its own.
pub fn tree(list: impl Iterator<Item = (Session, Option<String>)>) -> Vec<Session> {
    let mut all: HashMap<String, (Session, Option<String>)> =
        list.map(|(s, parent)| (s.key.clone(), (s, parent))).collect();
    let root = |key: &str| {
        let mut at = key;
        // A loop in broken data ends here too.
        for _ in 0..64 {
            match all.get(at).and_then(|(_, p)| p.as_deref()).filter(|p| all.contains_key(*p)) {
                Some(parent) => at = parent,
                None => return Some(at.to_owned()).filter(|r| r != key),
            }
        }
        None
    };
    let moves: Vec<(String, String)> =
        all.keys().filter_map(|k| Some((k.clone(), root(k)?))).collect();
    for (child, parent) in moves {
        let Some((c, _)) = all.remove(&child) else { continue };
        if let Some((p, _)) = all.get_mut(&parent) {
            p.bytes += c.bytes;
            p.agents += 1;
            p.used = p.used.max(c.used);
        }
    }
    let mut out: Vec<Session> = all.into_values().map(|(s, _)| s).collect();
    out.iter_mut().for_each(|s| s.full = s.bytes);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sub_agents_count_with_their_session() {
        let one = |key: &str, bytes| Session { key: key.into(), bytes, ..Default::default() };
        let list = vec![
            (one("a", 1), None),
            (one("b", 10), Some("a".to_owned())),
            (one("c", 100), Some("b".to_owned())),
            (one("d", 1000), Some("gone".to_owned())),
            (one("x", 5), Some("y".to_owned())),
            (one("y", 5), Some("x".to_owned())),
        ];
        let mut list = tree(list.into_iter());
        list.sort_by(|a, b| a.key.cmp(&b.key));
        let list: Vec<_> = list.iter().map(|s| (s.key.as_str(), s.full, s.agents)).collect();
        assert_eq!(list, [("a", 111, 2), ("d", 1000, 0), ("x", 5, 0), ("y", 5, 0)]);
    }
    #[test]
    fn finds_the_id_of_a_log() {
        let id = "019a0b1c-0000-7000-8000-000000000001";
        let name = |end: &str| PathBuf::from(format!("/x/rollout-2026-01-01T00-00-00-{id}{end}"));
        assert_eq!(key(&name(".jsonl")).as_deref(), Some(id));
        assert_eq!(key(&name(".jsonl.zst")).as_deref(), Some(id));
        assert_eq!(key(Path::new("/x/other.jsonl")), None);
    }
}
