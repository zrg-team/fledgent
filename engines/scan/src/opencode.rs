//! OpenCode: one SQLite database. Version 2 renamed every table and split the parts.
use crate::{
    args::{parse, routed, Args, Exit},
    lenient::{Content, Flag, Num, Obj, Str, When},
    scope::Scope,
    session::{is_freehand, utterance, Digest, Metered, Sample, Session, Tokens, Trail},
};
use rusqlite::{Connection, OpenFlags, Result};
use serde::Deserialize;
use serde_json::value::RawValue;
use std::path::Path;

#[derive(Default)]
pub struct Database {
    pub sessions: Vec<Digest>,
    /// Filled instead of `sessions` when the scope accepts every folder.
    pub usage: Vec<Metered>,
    pub children: usize,
    pub skipped: usize,
}
#[derive(Deserialize, Default)]
struct Message<'a> {
    #[serde(borrow, default)]
    role: Str<'a>,
    #[serde(default)]
    time: Obj<Time>,
    #[serde(borrow, default, rename = "modelID")]
    model_id: Str<'a>,
    #[serde(borrow, default, rename = "providerID")]
    provider_id: Str<'a>,
    #[serde(borrow, default)]
    model: Obj<Model<'a>>,
    #[serde(default)]
    tokens: Obj<Use>,
    #[serde(default)]
    cost: Num,
    #[serde(borrow, default)]
    text: Str<'a>,
    #[serde(borrow, default)]
    content: Content<'a, Part<'a>>,
    #[serde(borrow, default)]
    path: Obj<Args<'a>>,
}
#[derive(Deserialize, Default)]
struct Time {
    #[serde(default)]
    created: When,
}
#[derive(Deserialize, Default)]
struct Model<'a> {
    #[serde(borrow, default)]
    id: Str<'a>,
    #[serde(borrow, default, rename = "providerID")]
    provider_id: Str<'a>,
}
#[derive(Deserialize, Default)]
struct Use {
    #[serde(default)]
    input: Num,
    #[serde(default)]
    output: Num,
    #[serde(default)]
    reasoning: Num,
    #[serde(default)]
    total: Num,
    #[serde(default)]
    cache: Obj<Cache>,
}
#[derive(Deserialize, Default)]
struct Cache {
    #[serde(default)]
    read: Num,
    #[serde(default)]
    write: Num,
}
#[derive(Deserialize, Default)]
struct Part<'a> {
    #[serde(borrow, default, rename = "type")]
    kind: Str<'a>,
    #[serde(borrow, default)]
    text: Str<'a>,
    #[serde(default)]
    synthetic: Flag,
    #[serde(borrow, default)]
    tool: Str<'a>,
    #[serde(borrow, default)]
    name: Str<'a>,
    #[serde(borrow, default)]
    state: Obj<State<'a>>,
}
#[derive(Deserialize, Default)]
struct State<'a> {
    #[serde(borrow, default)]
    status: Str<'a>,
    #[serde(borrow, default)]
    input: Obj<Args<'a>>,
    #[serde(borrow, default)]
    output: Option<&'a RawValue>,
    #[serde(borrow, default)]
    content: Option<&'a RawValue>,
    #[serde(default)]
    metadata: Obj<Exit>,
    #[serde(default)]
    exit: Num,
}

/// Fails only when the database itself can not be read.
pub fn read(scope: &Scope, path: &Path) -> Result<Database> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(std::time::Duration::from_millis(1500))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF;BEGIN")?;
    let has = |name: &str| {
        db.query_row(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
            [name],
            |_| Ok(()),
        )
        .is_ok()
    };
    let mut out = Database::default();
    let (one, two) = (has("session"), has("session_v2"));
    if one {
        let rows = "SELECT m.id,NULL,m.data,p.data FROM message m LEFT JOIN part p
            ON p.session_id=m.session_id AND p.message_id=m.id WHERE m.session_id=? ORDER BY m.rowid";
        sessions(scope, &db, "session", rows, &mut out)?;
    }
    if two {
        let rows =
            "SELECT m.id,m.type,m.data,p.data FROM session_message m LEFT JOIN session_part p
            ON p.message_id=m.id WHERE m.session_id=? ORDER BY m.seq,p.ordinal";
        sessions(scope, &db, "session_v2", rows, &mut out)?;
    }
    if one || two {
        Ok(out)
    } else {
        Err(rusqlite::Error::QueryReturnedNoRows)
    }
}
fn sessions(
    scope: &Scope,
    db: &Connection,
    table: &str,
    rows: &str,
    out: &mut Database,
) -> Result<()> {
    let mut list = db.prepare(&format!("SELECT id,directory,parent_id FROM {table}"))?;
    let mut rows = db.prepare(rows)?;
    let all = list.query_map([], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?))
    })?;
    for item in all {
        let Ok((id, dir, parent)) = item else {
            out.skipped += 1;
            continue;
        };
        let mut trail = Trail::new(scope);
        trail.at(&dir);
        if trail.ours != Some(true) {
            continue;
        }
        let side = parent.is_some();
        if side && !scope.any {
            out.children += 1;
            continue;
        }
        let mut s = Session::new(id.clone());
        // One damaged session must not hide the others.
        match fill(&mut s, &mut trail, &mut rows, &id, side) {
            Ok(()) if scope.any => out.usage.push(s.usage(Some(dir), None)),
            Ok(()) => out.sessions.push(s.digest("opencode", trail.crossed)),
            Err(_) => out.skipped += 1,
        }
    }
    Ok(())
}
fn fill(
    s: &mut Session,
    trail: &mut Trail,
    rows: &mut rusqlite::Statement,
    id: &str,
    side: bool,
) -> Result<()> {
    let mut rows = rows.query([id])?;
    while let Some(r) = rows.next()? {
        let mid: String = r.get(0)?;
        let kind: Option<String> = r.get(1)?;
        let (data, part): (Option<String>, Option<String>) = (r.get(2)?, r.get(3)?);
        let Some(m) = data.as_deref().and_then(|d| parse::<Message>(d.as_bytes())) else {
            continue;
        };
        let role = kind.as_deref().or(m.role.get()).unwrap_or_default().to_owned();
        let at = m.time.0.and_then(|t| t.created.0);
        s.at = s.at.or(at);
        if let Some(path) = m.path.0 {
            path.reach(true).follow(trail);
        }
        if role == "assistant" || role == "compaction" {
            let model = m.model.0.unwrap_or_default();
            let name = m.model_id.owned().or(model.id.owned());
            let provider = m.provider_id.owned().or(model.provider_id.owned());
            let name = match (provider, name) {
                (Some(p), Some(n)) => format!("{p}/{n}"),
                (_, n) => n.unwrap_or_default(),
            };
            let u = m.tokens.0.unwrap_or_default();
            let cache = u.cache.0.unwrap_or_default();
            let mut t = Tokens {
                input: u.input.count(),
                output: u.output.count(),
                read: cache.read.count(),
                write: cache.write.count(),
                long: 0,
            };
            // Some providers already include reasoning in the output.
            if u.total.count() != t.input + t.read + t.write + t.output {
                t.output += u.reasoning.count();
            }
            let usd = m.cost.dollars();
            let sample =
                Sample { at, model: name, tokens: t, usd, factor: 1.0, side, ..Default::default() };
            s.meter(&mid, sample);
        }
        if role == "user" {
            m.text.get().and_then(utterance).into_iter().for_each(|t| s.say(t));
        }
        if let Content::Blocks(list) = m.content {
            list.into_iter().for_each(|p| add(s, trail, &role, p));
        }
        if let Some(p) = part.as_deref().and_then(|p| parse::<Part>(p.as_bytes())) {
            add(s, trail, &role, p);
        }
    }
    Ok(())
}
fn add(s: &mut Session, trail: &mut Trail, role: &str, p: Part) {
    if role == "user" && p.kind.is("text") && !p.synthetic.yes() {
        p.text.get().and_then(utterance).into_iter().for_each(|t| s.say(t));
    }
    if role != "assistant" || !p.kind.is("tool") {
        return;
    }
    let Some(state) = p.state.0 else { return };
    let name = p.tool.get().or(p.name.get()).unwrap_or_default();
    let freehand = is_freehand("", name);
    let shell = matches!(name, "bash" | "shell");
    let mut reach = state.input.0.unwrap_or_default().reach(true);
    reach.follow(trail);
    let ok = match state.status.get() {
        Some("error") => Some(false),
        Some("completed") if freehand => routed(state.output.or(state.content)),
        Some("completed") => {
            let exit = state.metadata.0.and_then(|e| e.ok());
            exit.or(state.exit.0.map(|n| n == 0.0))
        }
        _ => None,
    };
    if freehand {
        s.route();
    }
    if let (true, Some(command)) = (freehand || shell, reach.command) {
        s.ran(command, ok);
    }
}
