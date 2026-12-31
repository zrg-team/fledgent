//! What a session of OpenCode has said and done. All of it is in a database.
use crate::{
    clients::Of,
    made::Said,
    rows::{asked, diff, result, step, words, Part, Row},
    view::{Base, Talk},
};
use rusqlite::{Connection, OpenFlags};
use serde_json::Value;
use std::{
    ops::Range,
    path::{Path, PathBuf},
};

pub fn talks(files: &[PathBuf], of: &[Of]) -> Vec<Vec<Talk>> {
    let one = |s: &Of| {
        let id = s.task.unwrap_or(s.key);
        files.iter().map(|file| Talk::Base(file.clone(), id.to_owned(), open)).collect()
    };
    of.iter().map(one).collect()
}
struct Session {
    db: Connection,
    table: String,
    id: String,
}
fn open(path: &Path, id: &str) -> Option<Box<dyn Base>> {
    let (db, table) = opened(path, id).ok()??;
    Some(Box::new(Session { db, table, id: id.to_owned() }))
}
impl Base for Session {
    fn count(&self) -> Option<u64> {
        let sql = format!("SELECT count(*) {}", self.table);
        self.db.query_row(&sql, [&self.id], |r| r.get::<_, i64>(0)).ok().map(|n| n as u64)
    }
    fn rows(&self, since: u64, from: u64, to: u64, rows: &mut Vec<Row>) -> Option<u64> {
        stored(&self.db, &self.table, &self.id, since, Some(from..to), rows).ok()
    }
    fn compacts(&self, since: u64, rows: &mut Vec<Row>) -> Option<u64> {
        stored(&self.db, &self.table, &self.id, since, None, rows).ok()
    }
}
/// The database, if it has this session, and how its messages are found.
pub fn opened(path: &Path, id: &str) -> rusqlite::Result<Option<(Connection, String)>> {
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(path, flags)?;
    db.busy_timeout(std::time::Duration::from_millis(400))?;
    db.execute_batch("PRAGMA query_only=ON;PRAGMA trusted_schema=OFF")?;
    let has = |table: &str| {
        let sql = format!("SELECT 1 FROM {table} WHERE id=?");
        db.query_row(&sql, [id], |_| Ok(())).is_ok()
    };
    let table = if has("session_v2") {
        "FROM session_message m LEFT JOIN session_part p ON p.message_id=m.id WHERE m.session_id=?1"
    } else if has("session") {
        "FROM message m LEFT JOIN part p ON p.message_id=m.id WHERE m.session_id=?1"
    } else {
        return Ok(None);
    };
    Ok(Some((db, table.to_owned())))
}
/// A part of a message. Without `part` it is only the message.
pub struct OpenPart {
    pub role: String,
    pub message: String,
    pub data: String,
    /// The number or the ID of the part.
    number: String,
    pub part: String,
    pub at: i64,
    /// Its place in the conversation.
    place: u64,
}
/// Reads the parts from one place to another that were written after `since`, the oldest first.
/// Returns when the newest of them was written.
pub fn parts(
    db: &Connection,
    table: &str,
    id: &str,
    since: u64,
    from: u64,
    to: u64,
    each: impl FnMut(OpenPart),
) -> rusqlite::Result<u64> {
    query_parts(db, table, id, since, Some(from..to), each)
}
fn query_parts(
    db: &Connection,
    table: &str,
    id: &str,
    since: u64,
    range: Option<Range<u64>>,
    mut each: impl FnMut(OpenPart),
) -> rusqlite::Result<u64> {
    // The role, the message, its part, and when it was last written.
    let (role, part, order) = if table.contains("session_part") {
        ("m.type", "p.ordinal", "m.seq,p.ordinal")
    } else {
        ("json_extract(m.data,'$.role')", "p.id", "m.time_created,p.id")
    };
    // Keep the same positions as the viewer without loading tool output for handoffs.
    let compact_only = range.is_none();
    let bodies = if compact_only {
        let compact = format!(
            "({role}='compaction' OR ({role}='assistant' AND json_extract(m.data,'$.summary')=1))"
        );
        format!("CASE WHEN {compact} THEN m.data END,{part},CASE WHEN {compact} THEN p.data END")
    } else {
        format!("m.data,{part},p.data")
    };
    // When any part changes, reassemble the complete summary at its original position.
    let written = "max(m.time_updated,coalesce(p.time_updated,0))";
    let written = if compact_only {
        format!("max({written}) OVER (PARTITION BY m.id)")
    } else {
        written.to_owned()
    };
    let Range { start: from, end: to } = range.unwrap_or(0..i64::MAX as u64);
    let sql = format!(
        "SELECT {role},m.id,{bodies},{written},m.time_created
         {table} ORDER BY {order} LIMIT ?2 OFFSET ?3"
    );
    let mut query = db.prepare(&sql)?;
    let mut found = query.query((id, to.saturating_sub(from) as i64, from as i64))?;
    let (mut newest, mut at) = (0, from);
    while let Some(r) = found.next()? {
        let place = at;
        at += 1;
        let written = r.get::<_, i64>(5)?.max(0) as u64;
        newest = newest.max(written);
        if (written <= since && since > 0)
            || (compact_only && matches!(r.get_ref(2)?, rusqlite::types::ValueRef::Null))
        {
            continue;
        }
        let text =
            |i: usize| Ok::<_, rusqlite::Error>(r.get::<_, Option<String>>(i)?.unwrap_or_default());
        let number = match r.get_ref(3)? {
            rusqlite::types::ValueRef::Integer(n) => n.to_string(),
            rusqlite::types::ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned(),
            _ => String::new(),
        };
        each(OpenPart {
            role: text(0)?,
            message: text(1)?,
            data: text(2)?,
            number,
            part: text(4)?,
            at: r.get(6)?,
            place,
        });
    }
    Ok(newest)
}
/// Old sessions flag an assistant message as a summary. New ones give the
/// compaction its own role. Only finished text parts belong in the handoff.
struct Compact {
    id: String,
    at: i64,
    place: u64,
    text: Vec<String>,
}
impl Compact {
    fn new(id: String, at: i64, place: u64, role: &str, m: &Value) -> Option<Self> {
        let pending =
            role == "assistant" && m["time"]["completed"].is_null() && m["finish"].is_null();
        let status = m["status"].as_str().unwrap_or_default();
        if pending
            || !m["error"].is_null()
            || matches!(status, "failed" | "pending" | "running" | "cancelled")
        {
            return None;
        }
        let mut summary = Self { id, at, place, text: Vec::new() };
        if let Some(blocks) = m["content"].as_array() {
            for b in blocks {
                summary.add(b);
            }
        } else if let Some(s) = m["text"].as_str().or(m["summary"].as_str()) {
            summary.text.push(s.to_owned());
        }
        Some(summary)
    }
    fn add(&mut self, b: &Value) {
        if b["type"] == "text" && b["ignored"] != true && b["synthetic"] != true {
            if let Some(s) = b["text"].as_str() {
                self.text.push(s.to_owned());
            }
        }
    }
    fn row(self) -> Row {
        let Self { id, at, place, text } = self;
        Row { id, at, place, part: crate::rows::compact(&text.join("\n")) }
    }
}

/// The same as rows.
fn stored(
    db: &Connection,
    table: &str,
    id: &str,
    since: u64,
    range: Option<Range<u64>>,
    rows: &mut Vec<Row>,
) -> rusqlite::Result<u64> {
    let mut before = String::new();
    let mut compact = false;
    let mut summary: Option<Compact> = None;
    let newest = query_parts(db, table, id, since, range, |x| {
        let OpenPart { role, message, data, number, part, at, place } = x;
        let json = |s: &str| serde_json::from_str::<Value>(s).unwrap_or_default();
        if message != before {
            rows.extend(summary.take().map(Compact::row));
            before = message.clone();
            // Version 2 can keep everything in the message itself.
            let m = json(&data);
            compact = role == "compaction" || (role == "assistant" && m["summary"] == true);
            if compact {
                summary = Compact::new(message.clone(), at, place, &role, &m);
            } else {
                let own = if m["content"].is_array() {
                    m["content"].clone()
                } else {
                    serde_json::json!([{ "type": "text", "text": m["text"] }])
                };
                for (i, b) in own.as_array().into_iter().flatten().enumerate() {
                    row(&role, &format!("{message}-m{i}"), at, place, b, rows);
                }
            }
        }
        if let Some(summary) = &mut summary {
            summary.add(&json(&part));
        } else if !compact && !part.is_empty() {
            row(&role, &format!("{message}-{number}"), at, place, &json(&part), rows);
        }
    })?;
    rows.extend(summary.map(Compact::row));
    Ok(newest)
}
fn row(role: &str, id: &str, at: i64, place: u64, b: &Value, rows: &mut Vec<Row>) {
    let text = b["text"].as_str().unwrap_or_default();
    match (role, b["type"].as_str()) {
        ("user", Some("text")) if b["synthetic"] != true && asked(text) => {
            rows.push(Row {
                id: id.to_owned(),
                at,
                place,
                part: Part::Ask { text: text.trim().to_owned() },
            });
        }
        ("assistant", Some("text")) if !text.trim().is_empty() => {
            rows.push(Row {
                id: id.to_owned(),
                at,
                place,
                part: Part::Say { text: text.trim().to_owned(), complete: None },
            });
        }
        (_, Some("tool")) => {
            let state = &b["state"];
            let tool = b["tool"].as_str().or(b["name"].as_str()).unwrap_or_default();
            let at =
                b["time"]["created"].as_i64().or(state["time"]["start"].as_i64()).unwrap_or(at);
            rows.push(Row { id: id.to_owned(), at, place, part: step(tool, &state["input"]) });
            let failed = state["status"] == "error";
            if failed || state["status"] == "completed" {
                let out = [&state["output"], &state["content"], &state["error"]];
                let text = out.iter().map(|v| words(v)).find(|s| !s.is_empty()).unwrap_or_default();
                let patch = diff(state["metadata"]["diff"].as_str().unwrap_or_default());
                rows.push(Row { id: id.to_owned(), at, place, part: result(&text, failed, patch) });
            }
        }
        _ => {}
    }
}

pub fn made(said: &mut Said, file: &Path, id: &str, depth: usize) {
    let Ok(Some((db, table))) = opened(file, id) else { return };
    let read = parts(&db, &table, id, 0, 0, i64::MAX as u64, |x| {
        let OpenPart { role, data, part, at, .. } = x;
        said.began(Some(at));
        if role != "assistant" {
            return;
        }
        let json = |s: &str| serde_json::from_str::<Value>(s).unwrap_or_default();
        let message = json(&data);
        let own = message["content"].as_array().into_iter().flatten();
        for b in own.chain([&json(&part)]) {
            if b["type"] == "text" {
                said.says(b["text"].as_str().unwrap_or_default());
            } else if b["type"] == "tool" {
                let state = &b["state"];
                let time = |name: &str| state["time"][name].as_i64();
                let tool = b["tool"].as_str().or(b["name"].as_str()).unwrap_or_default();
                let from = time("start").unwrap_or(at);
                if let Some(i) = said.tool(tool, "", from, &state["input"]) {
                    said.ended(i, time("end"));
                }
            }
        }
    });
    if read.is_ok() && depth < 3 {
        for table in ["session", "session_v2"] {
            let sql = format!("SELECT id FROM {table} WHERE parent_id=?");
            let Ok(mut rows) = db.prepare(&sql) else { continue };
            let list = rows.query_map([id], |r| r.get::<_, String>(0));
            let children: Vec<_> = list.into_iter().flatten().flatten().collect();
            children.iter().for_each(|child| made(said, file, child, depth + 1));
        }
    }
}
