//! OpenCode: a database. It is read anew when somebody has written to it.
use super::talk::{opened, parts, OpenPart};
use crate::{
    acts::{describe, Input},
    model::Act,
    work::{
        files::{self, Edit, How},
        Step, Tally, Used,
    },
};
use fledgent_clients::message::is_in;
use fledgent_scan::session::Tokens;
use rusqlite::Connection;
use serde_json::Value;
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

const DEEP: usize = 3;

/// All of it is read at once, so there is no part that could be missing.
pub fn read(t: &mut Tally, files: &[PathBuf], key: &str) -> bool {
    for file in files.iter().filter(|f| f.is_file()) {
        let Ok(Some((db, table))) = opened(file, key) else { continue };
        // The newest entries are in a file beside the database.
        let beside = PathBuf::from(format!("{}-wal", file.display()));
        let state = format!("{} {}", stamp(file), stamp(&beside));
        if t.noted() == state {
            return true;
        }
        t.restart();
        t.remember(state);
        let mut children = vec![];
        let mut next = vec![key.to_owned()];
        for _ in 0..DEEP {
            next = next.iter().flat_map(|id| below(&db, id)).collect();
            children.extend(next.iter().cloned());
        }
        t.helpers(children.len());
        session(t, &db, &table, key, false);
        children.iter().for_each(|id| session(t, &db, &table, id, true));
        break;
    }
    true
}
fn stamp(file: &Path) -> String {
    let Ok(meta) = fs::metadata(file) else { return String::new() };
    let at = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok());
    format!("{}/{}", meta.len(), at.map_or(0, |d| d.as_millis()))
}
fn below(db: &Connection, id: &str) -> Vec<String> {
    let mut out = vec![];
    for table in ["session", "session_v2"] {
        let Ok(mut rows) = db.prepare(&format!("SELECT id FROM {table} WHERE parent_id=?")) else {
            continue;
        };
        let list = rows.query_map([id], |r| r.get::<_, String>(0));
        out.extend(list.into_iter().flatten().flatten());
    }
    out
}
fn session(t: &mut Tally, db: &Connection, table: &str, id: &str, side: bool) {
    let mut seen: HashSet<String> = HashSet::new();
    let _ = parts(db, table, id, 0, 0, i64::MAX as u64, |x| {
        let OpenPart { role, message, data, part, at, .. } = x;
        let json = |s: &str| serde_json::from_str::<Value>(s).unwrap_or_default();
        if seen.insert(message.clone()) {
            let m = json(&data);
            match role.as_str() {
                "user" if [&data, &part].into_iter().any(|text| is_in(text)) => t.works(at),
                "user" => t.asked(at, side),
                "assistant" | "compaction" => answer(t, &message, side, at, &m),
                _ => {}
            }
            m["content"].as_array().into_iter().flatten().for_each(|b| step(t, side, at, b));
        }
        if role == "assistant" && !part.is_empty() {
            step(t, side, at, &json(&part));
        }
    });
}
fn answer(t: &mut Tally, id: &str, side: bool, at: i64, m: &Value) {
    let count = |v: &Value| v.as_f64().unwrap_or(0.0).max(0.0) as u64;
    let u = &m["tokens"];
    let (cache, thought) = (&u["cache"], count(&u["reasoning"]));
    let mut tokens = Tokens {
        input: count(&u["input"]),
        output: count(&u["output"]),
        read: count(&cache["read"]),
        write: count(&cache["write"]),
        long: 0,
    };
    // Some providers already include the thinking in the output.
    if count(&u["total"]) != tokens.prompt() + tokens.output {
        tokens.output += thought;
    }
    let text = |v: &Value| v.as_str().map(str::to_owned);
    let name = text(&m["modelID"]).or(text(&m["model"]["id"])).unwrap_or_default();
    let provider = text(&m["providerID"]).or(text(&m["model"]["providerID"]));
    let model = provider.map_or(name.clone(), |p| format!("{p}/{name}"));
    let usd = m["cost"].as_f64().filter(|n| *n > 0.0);
    t.used(id, side, &model, Used { tokens, thought: Some(thought), usd, factor: 1.0 });
    if !side {
        t.answers(at, m["time"]["completed"].as_i64());
    }
}
fn step(t: &mut Tally, side: bool, at: i64, b: &Value) {
    if b["type"] == "reasoning" {
        return t.thinks();
    }
    if b["type"] != "tool" {
        return;
    }
    let state = &b["state"];
    let (over, failed) = (state["status"] == "completed", state["status"] == "error");
    if !over && !failed {
        return t.begins(&at.to_string(), Step { at, side, ..Default::default() });
    }
    let text = |v: &Value| v.as_str().map(str::to_owned);
    let tool = text(&b["tool"]).or(text(&b["name"])).unwrap_or_default();
    let input = state["input"].to_string();
    let input: Input = serde_json::from_str(&input).unwrap_or_default();
    let (act, _, asked) = describe(&tool, &input, "");
    let at = state["time"]["end"].as_i64().unwrap_or(at);
    // A command that ends with an error has still completed as a tool.
    let code = &state["metadata"]["exit"];
    t.ran(&asked.script, at, failed || code.as_i64().is_some_and(|n| n != 0));
    let meta = &state["metadata"];
    if failed || act != Act::Edit && meta["files"].is_null() {
        return;
    }
    let edit = |how, diff: Option<&str>| Edit {
        at,
        from: None,
        named: true,
        how,
        hunks: diff.map(files::hunks),
    };
    if let Some(list) = meta["files"].as_array() {
        for f in list {
            let path = text(&f["filePath"]).or(text(&f["file"])).or(text(&f["relativePath"]));
            let Some(path) = path else { continue };
            let kind = f["type"].as_str().or(f["status"].as_str()).unwrap_or_default();
            let how = match kind {
                "add" | "added" => How::New,
                "delete" | "deleted" => How::Gone,
                _ => How::Changed,
            };
            t.changed(&path, edit(how, f["diff"].as_str().or(f["patch"].as_str())));
            if let Some(to) = f["movePath"].as_str() {
                t.changed(to, edit(How::New, None));
            }
        }
        return;
    }
    let one = &meta["filediff"];
    let given = [&input.file_path, &input.file_path_camel, &input.path];
    let given = given.iter().find_map(|p| p.owned());
    let Some(path) = text(&one["file"]).or(text(&meta["filepath"])).or(given) else { return };
    let new = one["before"] == "" || meta["exists"] == false;
    let diff = meta["diff"].as_str().or(one["patch"].as_str());
    t.changed(&path, edit(if new { How::New } else { How::Changed }, diff));
}
