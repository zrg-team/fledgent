//! Codex: a database of threads, and a log per thread. It compresses old logs by itself.
use super::{Look, Own};
use crate::{
    common::{open, tree, uuid},
    folder::{self, millis},
    model::{Done, Item, Session, Where},
    now,
    parts::{logs, split, Names, Part, Spare, DAY},
    remove::PATIENCE,
};
use fledgent_clients::Client;
use fledgent_scan::{
    clients::codex::Server,
    progress,
    read::{lines, Blocks},
    text::{short, LONG},
};
use rayon::prelude::*;
use serde::Deserialize;
use serde_json::json;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::atomic::Ordering::Relaxed,
};

/// The names in its folder, by what they are for.
const NAMES: Names = &[
    ("programs", &["packages", ".sandbox-bin", "bin"]),
    ("plugins", &["plugins", "vendor_imports", ".tmp"]),
    ("pictures", &["generated_images", "visualizations"]),
    ("database", &["sqlite"]),
    ("cache", &["cache", "tmp", "log", ".sandbox"]),
    ("", &["sessions", "archived_sessions"]),
];

#[derive(Deserialize)]
struct Folders {
    #[serde(rename = "codex")]
    home: PathBuf,
}
pub struct Codex;
impl Own for Codex {
    fn look(&self) -> Box<dyn Look> {
        Box::new(Known::default())
    }
    fn parts(&self, at: &Where) -> Vec<Part> {
        let Some(own) = at.read::<Folders>() else { return vec![] };
        split(Client::Codex, &own.home, NAMES, |name| name.contains(".sqlite"))
    }
    fn spare(&self, at: &Where, part: &str, _busy: &HashSet<String>) -> Vec<Spare> {
        let Some(own) = at.read::<Folders>() else { return vec![] };
        match part {
            "programs" => {
                let kinds = folder::folders(&own.home.join("packages"));
                let old: Vec<PathBuf> = kinds.iter().flat_map(|d| releases(d)).collect();
                if old.is_empty() {
                    return vec![];
                }
                let Some(used) = running() else { return vec![] };
                let free = |p: &PathBuf| {
                    let real = fs::canonicalize(p).unwrap_or(p.clone());
                    !used.iter().any(|exe| exe.starts_with(&real))
                };
                old.into_iter().filter(free).map(Spare::at).collect()
            }
            "cache" => {
                let mut list = logs(&[own.home.join("log")]);
                let more = logs(&[own.home.join(".sandbox")]).into_iter();
                list.extend(more.filter(|s| s.path.extension().is_some_and(|e| e == "log")));
                list
            }
            _ => vec![],
        }
    }
    /// It deletes them itself, over its app server.
    fn remove(&self, at: &Where, run: Option<&[String]>, items: &[&Item], done: &mut Done) {
        match run {
            Some(run) => remove(at, run, items, done),
            None => done.failed += items.len(),
        }
    }
}

/// What a log without a row in the database says about itself.
type Head = (Option<String>, Option<String>);
#[derive(Default)]
struct Known(HashMap<PathBuf, Head>);
impl Look for Known {
    fn list(&mut self, at: &Where) -> Vec<Item> {
        let own = at.read::<Folders>();
        let list = own.map_or(vec![], |own| list(&own.home, self));
        list.into_iter().map(Item::alone).collect()
    }
}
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
    uuid(name.get(name.len().checked_sub(36)?..)?).map(str::to_owned)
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

fn list(home: &Path, Known(known): &mut Known) -> Vec<Session> {
    let mut files = Vec::new();
    for name in ["sessions", "archived_sessions"] {
        fledgent_scan::files::walk(&home.join(name), &mut files, &mut 0);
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
    let mut rows = threads(home).unwrap_or_default();
    let new: Vec<&PathBuf> =
        logs.iter().filter(|(k, _)| !rows.contains_key(*k)).map(|(_, l)| &l[0].path).collect();
    let heads = new.par_iter().map(|p| {
        let head = known.get(*p).cloned().unwrap_or_else(|| head(p));
        ((*p).clone(), head)
    });
    let heads = heads.collect();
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
            title: row.title,
            prompt: row.prompt,
            dir: row.dir,
            branch: row.branch,
            started: row.started,
            used: list.iter().map(|l| l.used).max()?,
            bytes: list.iter().map(|l| l.bytes).sum(),
            helper: row.helper,
            ..Session::new(Client::Codex, format!("codex/{key}"), key)
        };
        Some((session, row.parent))
    }))
}
/// The versions that are not in use any more. It never removes them itself.
fn releases(kind: &Path) -> Vec<PathBuf> {
    let all = kind.join("releases");
    let real = |p: &Path| fs::canonicalize(p).ok();
    let (Some(current), Some(home)) = (real(&kind.join("current")), real(&all)) else {
        return vec![];
    };
    // Right after an update the old version may have to come back.
    let settled = fs::metadata(&current).is_ok_and(|m| now() - folder::millis(&m) > DAY);
    if current.parent() != Some(&home) || !settled {
        return vec![];
    }
    let old = |p: &PathBuf| real(p).is_some_and(|p| p != current && p.parent() == Some(&home));
    folder::folders(&all).into_iter().filter(old).collect()
}
/// The files of all programs that run now. None when the system does not say.
fn running() -> Option<Vec<PathBuf>> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let mut system = System::new().ok()?;
    let kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::Always);
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    let real = |p: &Path| fs::canonicalize(p).unwrap_or(p.to_owned());
    Some(system.processes().values().filter_map(|p| p.exe()).map(real).collect())
}

fn remove(at: &Where, run: &[String], items: &[&Item], done: &mut Done) {
    // Only what is gone afterwards counts, whatever the answers were.
    let sizes = || {
        let list = Known::default().list(at).into_iter().map(|i| i.session);
        list.map(|s| (s.key, s.bytes)).collect::<HashMap<_, _>>()
    };
    let talked = Server::talk(run, &at.own, |server| {
        for (i, item) in items.iter().enumerate() {
            let id = i as u64 + 1;
            server.ask(id, "thread/delete", json!({ "threadId": item.session.key }))?;
            server.reply(id, PATIENCE)?;
            progress::FILES.fetch_add(1, Relaxed);
            progress::BYTES.fetch_add(item.session.bytes, Relaxed);
        }
        Some(())
    });
    let left = if talked.is_none() && progress::FILES.load(Relaxed) == 0 {
        items.iter().map(|i| (i.session.key.clone(), i.session.bytes)).collect()
    } else {
        sizes()
    };
    for item in items {
        if left.contains_key(&item.session.key) {
            done.failed += 1;
        } else {
            done.done += 1;
            done.freed += item.session.bytes as i64;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[cfg(unix)]
    fn keeps_the_current_version() {
        let base = crate::archive::tests::folder("versions");
        for v in ["1.0", "2.0"] {
            fs::create_dir_all(base.join("releases").join(v)).unwrap();
        }
        std::os::unix::fs::symlink(base.join("releases/2.0"), base.join("current")).unwrap();
        assert!(releases(&base).is_empty(), "just updated");
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 86400);
        fs::File::open(base.join("releases/2.0")).unwrap().set_modified(old).unwrap();
        assert_eq!(releases(&base), [base.join("releases/1.0")]);
        fs::remove_dir_all(base).unwrap();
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
