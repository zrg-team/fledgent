//! What one session or sub-agent says and does, and what a command writes, so that a person can
//! follow it without its terminal. Each question gets what is new since the last one.
use crate::{
    codex,
    rows::{claude_row, codex_row, open_row, Row},
    runs::{is_of, run_row},
};
use fledgent_scan::read::Blocks;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::VecDeque,
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

/// How much of a log one answer covers. The first one starts this far from the end.
const PART: u64 = 3 << 20;
/// Pictures and notes of the client can fill that alone. Then the answer goes back further, until
/// it has this many rows or has read this much.
const ENOUGH: usize = 400;
const FAR: u64 = 48 << 20;
/// What is before a place that was asked for, so that it does not stand at the edge.
const ROUND: u64 = 512 << 10;
const OUTPUT: u64 = 256 << 10;
/// Rows of a database in one answer.
const ROWS: u64 = 400;

#[derive(Deserialize)]
pub struct View {
    client: String,
    /// The client's own ID of the session.
    key: String,
    /// A sub-agent of it, or a question of a run. Without one it is about all of it.
    #[serde(default)]
    task: Option<String>,
    /// Where Fledgent wrote down a run of its own. No client knows that one.
    #[serde(default)]
    run: Option<PathBuf>,
    /// The file that a command writes to. It comes from an earlier answer of this program.
    #[serde(default)]
    output: Option<PathBuf>,
    /// Where the last answer ended.
    #[serde(default)]
    from: u64,
    /// Another part than the end.
    #[serde(default)]
    at: Option<At>,
}
#[derive(Deserialize, Clone, Copy)]
struct At {
    place: u64,
    side: Side,
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Side {
    Before,
    After,
    Near,
}
/// Which part of a conversation.
#[derive(Clone, Copy)]
enum Want {
    End,
    /// What is new since an answer.
    New(u64),
    Side(Side, u64),
}
impl View {
    fn want(&self) -> Want {
        match self.at {
            Some(at) => Want::Side(at.side, at.place),
            None if self.from == 0 => Want::End,
            None => Want::New(self.from),
        }
    }
}
#[derive(Deserialize)]
pub struct Ask {
    view: View,
    claude: PathBuf,
    /// Where Fledgent keeps sessions that it compressed.
    #[serde(default)]
    archive: PathBuf,
    codex: PathBuf,
    opencode: Vec<PathBuf>,
}
#[derive(Serialize, Default, Debug)]
pub struct Page {
    /// Later than asked when the start is left out.
    from: u64,
    to: u64,
    /// There is more already.
    more: bool,
    /// The first and the last place that it covers.
    start: u64,
    end: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
    rows: Vec<Row>,
}
/// Reads one line of a log.
pub type Fold = fn(&Value, u64, &mut Vec<Row>);

/// Fails with "gone" when there is nothing to read.
pub fn view(q: &Ask) -> Result<Page, String> {
    let v = &q.view;
    let gone = || "gone".to_owned();
    if let Some(file) = &v.output {
        return output(file, v.from).ok_or_else(gone);
    }
    if let Some(file) = &v.run {
        let mut page = log(file, v.want(), run_row).ok_or_else(gone)?;
        page.rows.retain(|r| v.task.as_ref().is_none_or(|id| is_of(r, id)));
        page.rows.iter_mut().for_each(Row::shorten);
        return Ok(page);
    }
    if v.client == "opencode" {
        let id = v.task.as_ref().unwrap_or(&v.key);
        return q.opencode.iter().find_map(|f| database(f, id, v.want()).ok()?).ok_or_else(gone);
    }
    let (file, read): (_, Fold) = if v.client == "codex" {
        (codex::log(&q.codex, v.task.as_ref().unwrap_or(&v.key)), codex_row)
    } else {
        let kept = || archived(&q.archive, &v.key).filter(|_| v.task.is_none());
        (claude_log(&q.claude, &v.key, v.task.as_deref()).or_else(kept), claude_row)
    };
    let mut page = log(&file.ok_or_else(gone)?, v.want(), read).ok_or_else(gone)?;
    page.rows.iter_mut().for_each(Row::shorten);
    Ok(page)
}
/// Whether an ID can be the name of a file, and nothing else.
fn plain(id: &str) -> bool {
    !id.is_empty() && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
pub fn claude_log(home: &Path, key: &str, task: Option<&str>) -> Option<PathBuf> {
    if !plain(key) || !task.is_none_or(plain) {
        return None;
    }
    let dirs = || fs::read_dir(home.join("projects")).into_iter().flatten().flatten();
    let newest = |list: &mut dyn Iterator<Item = PathBuf>| {
        list.filter(|p| p.is_file()).max_by_key(|p| crate::claude::modified(p))
    };
    let Some(task) = task else {
        return newest(&mut dirs().map(|d| d.path().join(format!("{key}.jsonl"))));
    };
    let name = format!("agent-{task}.jsonl");
    let agents: Vec<PathBuf> = dirs().map(|d| d.path().join(key).join("subagents")).collect();
    newest(&mut agents.iter().map(|d| d.join(&name))).or_else(|| {
        let runs = agents.iter().filter_map(|d| fs::read_dir(d.join("workflows")).ok());
        newest(&mut runs.flatten().flatten().map(|d| d.path().join(&name)))
    })
}
/// The logs of all sub-agents of a session.
pub fn agent_logs(home: &Path, key: &str) -> Vec<PathBuf> {
    let below = |dir: PathBuf| fs::read_dir(dir).into_iter().flatten().flatten().map(|f| f.path());
    let agents = below(home.join("projects")).filter(|_| plain(key));
    let agents = agents.flat_map(|d| below(d.join(key).join("subagents")));
    let runs = |dir: PathBuf| below(dir).flat_map(below).collect::<Vec<_>>();
    let all = agents.flat_map(|p| if p.ends_with("workflows") { runs(p) } else { vec![p] });
    all.filter(|p| p.extension().is_some_and(|e| e == "jsonl")).collect()
}
/// The name that a compressed log had before.
pub fn archived(home: &Path, key: &str) -> Option<PathBuf> {
    let dirs = fs::read_dir(home).into_iter().flatten().flatten();
    let mut logs = dirs.filter(|_| plain(key)).map(|d| d.path().join(format!("{key}.jsonl")));
    logs.find(|p| p.with_extension("jsonl.zst").is_file())
}

/// A part of a file, and how long the file is.
fn part(path: &Path, from: u64, most: u64) -> Option<(u64, Vec<u8>, u64)> {
    let mut file = fs::File::open(path).ok()?;
    let size = file.metadata().ok()?.len();
    // The first answer is about the end. A shorter file is another one than before.
    let start = if from == 0 || from > size { size.saturating_sub(most) } else { from };
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut bytes = Vec::new();
    file.take(most).read_to_end(&mut bytes).ok()?;
    if start > 0 && start != from {
        // It starts in the middle of a line.
        let cut = bytes.iter().position(|b| *b == b'\n').map_or(bytes.len(), |i| i + 1);
        bytes.drain(..cut);
        return Some((start + cut as u64, bytes, size));
    }
    Some((start, bytes, size))
}
fn output(path: &Path, from: u64) -> Option<Page> {
    let (start, mut bytes, size) = part(path, from, OUTPUT)?;
    // The end can be in the middle of a letter that is still being written.
    if let Err(e) = std::str::from_utf8(&bytes) {
        if e.error_len().is_none() {
            bytes.truncate(e.valid_up_to());
        }
    }
    let to = start + bytes.len() as u64;
    let more = to < size && !bytes.is_empty();
    let text = Some(String::from_utf8_lossy(&bytes).into_owned());
    Some(Page { from: start, to, more, text, ..Default::default() })
}
/// Whether a log is only there in its compressed form. Nobody writes to that any more.
pub fn is_packed(path: &Path) -> Option<PathBuf> {
    let packed = path.with_extension("jsonl.zst");
    (!path.is_file() && packed.is_file()).then_some(packed)
}
fn log(path: &Path, want: Want, read: Fold) -> Option<Page> {
    if let Some(packed) = is_packed(path) {
        return unpacked(&packed, want, read);
    }
    let size = fs::metadata(path).ok()?.len();
    // A shorter file is another one than before.
    let want = match want {
        Want::New(from) if from > size => Want::End,
        w => w,
    };
    let mut most = PART;
    loop {
        // Without `whole` it can start in the middle of a line.
        let (from, to, whole) = match want {
            Want::End => (size.saturating_sub(most), size, false),
            Want::New(from) => (from, from + most, true),
            Want::Side(Side::After, place) => (place, place + most, true),
            Want::Side(Side::Before, place) => {
                (place.min(size).saturating_sub(most), place.min(size), false)
            }
            Want::Side(Side::Near, place) => (place.saturating_sub(ROUND), place + most, false),
        };
        let (mut bytes, size) = piece(path, from, to)?;
        let mut start = from;
        if from > 0 && !whole {
            let cut = bytes.iter().position(|b| *b == b'\n').map_or(bytes.len(), |i| i + 1);
            bytes.drain(..cut);
            start += cut as u64;
        }
        let full = from + most <= size;
        // A line without an end is still being written. One that fills everything is not worth it.
        let end = match bytes.iter().rposition(|b| *b == b'\n') {
            Some(i) => i + 1,
            None if full => bytes.len(),
            None => 0,
        };
        let to = start + end as u64;
        let mut rows = Vec::new();
        lines(&bytes[..end], start, read, &mut rows);
        let back = matches!(want, Want::End | Want::Side(Side::Before, _));
        if back && from > 0 && rows.len() < ENOUGH && most < FAR {
            most *= 4;
            continue;
        }
        return Some(Page {
            from: start,
            to,
            more: match want {
                Want::Side(..) => to < size && full,
                _ => end > 0 && to < size && full,
            },
            start: if end == 0 && back { from } else { start },
            end: to,
            text: None,
            rows,
        });
    }
}
/// What stands from one place to another, and how long the file is.
fn piece(path: &Path, from: u64, to: u64) -> Option<(Vec<u8>, u64)> {
    let mut file = fs::File::open(path).ok()?;
    let size = file.metadata().ok()?.len();
    file.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    file.take(to.saturating_sub(from)).read_to_end(&mut bytes).ok()?;
    Some((bytes, size))
}
/// The same for a compressed log. It has to be read from its start.
fn unpacked(path: &Path, want: Want, read: Fold) -> Option<Page> {
    let (from, to) = match want {
        Want::End => (0, u64::MAX),
        // The first answer had everything that will ever be there.
        Want::New(from) => {
            return Some(Page { from, to: from, start: from, end: from, ..Default::default() })
        }
        Want::Side(Side::Before, place) => (0, place),
        Want::Side(Side::After, place) => (place, place + PART),
        Want::Side(Side::Near, place) => (place.saturating_sub(ROUND), place + PART),
    };
    let last = matches!(want, Want::End | Want::Side(Side::Before, _));
    let mut blocks = Blocks::open(path, 0).ok()?;
    let mut kept: VecDeque<(u64, Vec<u8>)> = VecDeque::new();
    let (mut at, mut more) = (0, false);
    while let Ok(Some(mut block)) = blocks.next(1 << 20) {
        let (start, size) = (at, block.len() as u64);
        at += size;
        if start >= to {
            more = true;
            break;
        }
        if at <= from {
            continue;
        }
        // A place is always the start of a line.
        if last && at > to {
            block.truncate((to - start) as usize);
            more = true;
        }
        let whole = matches!(want, Want::Side(Side::After, _));
        let skip = if whole { from.saturating_sub(start) } else { 0 };
        block.drain(..skip as usize);
        kept.push_back((start + skip, block));
        let bytes =
            |list: &VecDeque<(u64, Vec<u8>)>| list.iter().map(|b| b.1.len() as u64).sum::<u64>();
        while last && kept.len() > 1 && bytes(&kept) > PART + (1 << 20) {
            kept.pop_front();
        }
    }
    let start = kept.front().map_or(at.min(from), |b| b.0);
    let end = kept.back().map_or(start, |b| b.0 + b.1.len() as u64);
    let mut page = Page { from: start, to: end.max(1), start, end, more, ..Default::default() };
    for (at, block) in kept {
        lines(&block, at, read, &mut page.rows);
    }
    Some(page)
}
pub fn lines(bytes: &[u8], start: u64, read: Fold, rows: &mut Vec<Row>) {
    let mut at = start;
    for line in bytes.split_inclusive(|b| *b == b'\n') {
        if let Ok(v) = serde_json::from_slice::<Value>(line) {
            read(&v, at, rows);
        }
        at += line.len() as u64;
    }
}

/// Reads one session of OpenCode. None when this database does not have it.
fn database(path: &Path, id: &str, want: Want) -> rusqlite::Result<Option<Page>> {
    let Some((db, table)) = opened(path, id)? else { return Ok(None) };
    let total: u64 = db.query_row(&format!("SELECT count(*) {table}"), [id], |r| {
        r.get::<_, i64>(0).map(|n| n as u64)
    })?;
    let since = if let Want::New(from) = want { from } else { 0 };
    let (from, to) = match want {
        Want::End | Want::New(_) => (total.saturating_sub(ROWS), total),
        Want::Side(Side::Before, place) => {
            (place.min(total).saturating_sub(ROWS), place.min(total))
        }
        Want::Side(Side::After, place) => (place, place + ROWS),
        Want::Side(Side::Near, place) => (place.saturating_sub(ROWS / 4), place + ROWS),
    };
    let mut page = Page { from: since, to: since, start: from, ..Default::default() };
    page.end = to.min(total).max(from);
    page.more = matches!(want, Want::Side(..)) && page.end < total;
    page.to = page.to.max(stored(&db, &table, id, since, from, to, &mut page.rows)?);
    page.rows.iter_mut().for_each(Row::shorten);
    Ok(Some(page))
}
/// The database that has a session of OpenCode, and how its messages are found.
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
/// A part of a message of OpenCode. Without `part` it is only the message.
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
    mut each: impl FnMut(OpenPart),
) -> rusqlite::Result<u64> {
    // The role, the message, its part, and when it was last written.
    let (role, part, order) = if table.contains("session_part") {
        ("m.type", "p.ordinal", "m.seq,p.ordinal")
    } else {
        ("json_extract(m.data,'$.role')", "p.id", "m.time_created,p.id")
    };
    let sql = format!(
        "SELECT {role},m.id,m.data,{part},p.data,
           max(m.time_updated,coalesce(p.time_updated,0)) AS written,m.time_created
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
        if written <= since && since > 0 {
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
/// The same as rows.
pub fn stored(
    db: &Connection,
    table: &str,
    id: &str,
    since: u64,
    from: u64,
    to: u64,
    rows: &mut Vec<Row>,
) -> rusqlite::Result<u64> {
    let mut before = String::new();
    parts(db, table, id, since, from, to, |x| {
        let OpenPart { role, message, data, number, part, at, place } = x;
        let json = |s: &str| serde_json::from_str::<Value>(s).unwrap_or_default();
        if message != before {
            // Version 2 can keep everything in the message itself.
            let m = json(&data);
            let own = if m["content"].is_array() {
                m["content"].clone()
            } else {
                serde_json::json!([{ "type": "text", "text": m["text"] }])
            };
            for (i, b) in own.as_array().into_iter().flatten().enumerate() {
                open_row(&role, &format!("{message}-m{i}"), at, place, b, rows);
            }
            before = message.clone();
        }
        if !part.is_empty() {
            open_row(&role, &format!("{message}-{number}"), at, place, &json(&part), rows);
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rows::tests::said;
    use rusqlite::Connection;
    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("fl-view-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }
    fn ask(home: &Path, client: &str, task: Option<&str>, from: u64) -> Ask {
        let view = View {
            client: client.into(),
            key: "s-1".into(),
            task: task.map(str::to_owned),
            run: None,
            output: None,
            from,
            at: None,
        };
        Ask {
            view,
            claude: home.into(),
            archive: home.join("archive"),
            codex: home.into(),
            opencode: vec![home.join("o.db")],
        }
    }
    #[test]
    fn follows_a_sub_agent() {
        let home = folder("claude");
        let dir = home.join("projects/-x/s-1/subagents/workflows/run");
        fs::create_dir_all(&dir).unwrap();
        let log = dir.join("agent-a1.jsonl");
        let first = r#"{"type":"user","timestamp":"2026-01-01T00:00:00Z","message":{"content":"Find the bug"}}
{"type":"user","isMeta":true,"message":{"content":"hidden"}}
{"type":"system","subtype":"compact_boundary","content":"Conversation compacted"}
{"type":"user","isCompactSummary":true,"message":{"content":"This session is being continued"}}
{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"x"},{"type":"text","text":"I look."},{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"npm test","description":"Run tests"}}]}}
"#;
        fs::write(&log, first.to_owned() + "{\"type\":\"user\",\"mess").unwrap();
        let page = view(&ask(&home, "claude", Some("a1"), 0)).unwrap();
        assert_eq!(
            said(&page.rows),
            ["> Find the bug", "compact", "I look.", "Run Run tests npm test"]
        );
        assert_eq!((page.from, page.to, page.more), (0, first.len() as u64, false));
        let more = r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","is_error":true,"content":[{"type":"text","text":"1 failed"}]}]}}
"#;
        fs::write(&log, first.to_owned() + more).unwrap();
        let next = view(&ask(&home, "claude", Some("a1"), page.to)).unwrap();
        assert_eq!(said(&next.rows), ["= 1 failed true"]);
        assert_eq!(next.rows[0].id, page.rows[3].id);
        assert!(view(&ask(&home, "claude", Some("../a1"), 0)).is_err());
        assert!(view(&ask(&home, "claude", None, 0)).is_err());
        fs::remove_dir_all(home).unwrap();
    }
    #[test]
    fn starts_near_the_end_of_a_long_log() {
        let home = folder("long");
        fs::create_dir_all(home.join("projects/-x")).unwrap();
        let row = |i: usize| {
            format!("{{\"type\":\"assistant\",\"message\":{{\"content\":[{{\"type\":\"text\",\"text\":\"{i} {}\"}}]}}}}\n", "x".repeat(900))
        };
        fs::write(home.join("projects/-x/s-1.jsonl"), (0..5000).map(row).collect::<String>())
            .unwrap();
        let page = view(&ask(&home, "claude", None, 0)).unwrap();
        assert!(page.from > 0 && page.rows.len() > 1000 && !page.more);
        assert!(said(&page.rows).last().unwrap().starts_with("4999 "));
        assert!(view(&ask(&home, "claude", None, page.to)).unwrap().rows.is_empty());
        // Large lines that nobody sees do not hide what was said before them.
        let picture = format!("{{\"type\":\"note\",\"data\":\"{}\"}}\n", "x".repeat(1 << 20));
        let text = (0..50).map(row).collect::<String>() + &picture.repeat(5);
        fs::write(home.join("projects/-x/s-1.jsonl"), &text).unwrap();
        let page = view(&ask(&home, "claude", None, 0)).unwrap();
        assert_eq!((page.from, page.rows.len(), page.to), (0, 50, text.len() as u64));
        fs::remove_dir_all(home).unwrap();
    }
    #[test]
    fn reads_a_compressed_session() {
        let home = folder("packed");
        let dir = home.join("archive/-x");
        fs::create_dir_all(&dir).unwrap();
        let text = r#"{"type":"user","message":{"content":"Old one"}}"#.to_owned() + "\n";
        // The smallest frame of zstd: its text is in one block that is not compressed.
        let n = text.len();
        let head = (n << 3 | 1).to_le_bytes();
        let frame =
            [&[0x28, 0xb5, 0x2f, 0xfd, 0x20, n as u8], &head[..3], text.as_bytes()].concat();
        fs::write(dir.join("s-1.jsonl.zst"), frame).unwrap();
        let page = view(&ask(&home, "claude", None, 0)).unwrap();
        assert_eq!((said(&page.rows), page.from), (vec!["> Old one".to_owned()], 0));
        let next = view(&ask(&home, "claude", None, page.to)).unwrap();
        assert_eq!((next.rows.len(), next.from), (0, page.to));
        fs::remove_dir_all(home).unwrap();
    }
    #[test]
    fn reads_any_part_of_a_conversation() {
        let home = folder("parts");
        fs::create_dir_all(home.join("projects/-x")).unwrap();
        fs::create_dir_all(home.join("archive/-x")).unwrap();
        let row = |i: usize| {
            format!("{{\"type\":\"assistant\",\"message\":{{\"content\":[{{\"type\":\"text\",\"text\":\"{i} {}\"}}]}}}}\n", "x".repeat(900))
        };
        let text = (0..9000).map(row).collect::<String>();
        let number = |r: &Row| {
            said(std::slice::from_ref(r))[0].split(' ').next().unwrap().parse::<usize>().unwrap()
        };
        for packed in [false, true] {
            let file = home.join("projects/-x/s-1.jsonl");
            if packed {
                fs::remove_file(&file).unwrap();
                fs::write(home.join("archive/-x/s-1.jsonl.zst"), frame(text.as_bytes())).unwrap();
            } else {
                fs::write(&file, &text).unwrap();
            }
            let part = |place: u64, side: Side| {
                let mut q = ask(&home, "claude", None, 0);
                q.view.at = Some(At { place, side });
                view(&q).unwrap()
            };
            // From the end to the start, every row comes once.
            let mut page = view(&ask(&home, "claude", None, 0)).unwrap();
            assert_eq!((page.end, page.more), (text.len() as u64, false));
            let mut next = 9000;
            loop {
                for r in page.rows.iter().rev() {
                    next -= 1;
                    assert_eq!(number(r), next, "{packed}");
                }
                if page.start == 0 {
                    break;
                }
                let end = page.start;
                page = part(end, Side::Before);
                assert_eq!((page.end, page.more), (end, true));
            }
            assert_eq!(next, 0);
            // And back to the end.
            let mut place = 0;
            loop {
                let page = part(place, Side::After);
                assert_eq!(page.start, place);
                for r in &page.rows {
                    assert_eq!(number(r), next, "{packed}");
                    next += 1;
                }
                place = page.end;
                if !page.more {
                    break;
                }
            }
            assert_eq!((next, place), (9000, text.len() as u64));
            let middle = part(4_000_000, Side::Near);
            assert!(
                middle.start < 4_000_000 - (400 << 10) && middle.end > 6_000_000 && middle.more
            );
            assert!(middle.rows.iter().any(|r| r.place > 3_999_000 && r.place < 4_001_000));
        }
        fs::remove_dir_all(home).unwrap();
    }
    /// A text as zstd keeps it: blocks that are not compressed.
    fn frame(text: &[u8]) -> Vec<u8> {
        let mut out = vec![0x28, 0xb5, 0x2f, 0xfd, 0, 0x50];
        let blocks: Vec<&[u8]> = text.chunks(100_000).collect();
        for (i, b) in blocks.iter().enumerate() {
            let head = (b.len() << 3 | usize::from(i + 1 == blocks.len())).to_le_bytes();
            out.extend_from_slice(&head[..3]);
            out.extend_from_slice(b);
        }
        out
    }
    #[test]
    fn follows_a_run_of_fledgent() {
        let home = folder("run");
        let file = home.join("0123456789abcdef.jsonl");
        let first = r#"{"kind":"run","at":1,"id":"0123456789abcdef","op":"tidy","client":"opencode","pid":1}
{"kind":"ask","at":2,"id":"1","text":"Compare"}
{"kind":"ask","at":3,"id":"2","text":"Check"}
"#;
        fs::write(&file, first).unwrap();
        let look = |task: Option<&str>, from: u64| {
            let mut q = ask(&home, "opencode", task, from);
            q.view.run = Some(file.clone());
            view(&q)
        };
        let page = look(None, 0).unwrap();
        assert_eq!(said(&page.rows), ["> Compare", "> Check"]);
        let more = "{\"kind\":\"say\",\"at\":4,\"id\":\"2\",\"text\":\"Fine\"}\n";
        fs::write(&file, first.to_owned() + more).unwrap();
        assert_eq!(said(&look(None, page.to).unwrap().rows), ["Fine"]);
        assert_eq!(said(&look(Some("2"), 0).unwrap().rows), ["> Check", "Fine"]);
        assert!(look(Some("1"), page.to).unwrap().rows.is_empty());
        fs::remove_dir_all(&home).unwrap();
        assert_eq!(look(None, 0).unwrap_err(), "gone");
    }
    #[test]
    fn follows_the_output_of_a_command() {
        let home = folder("output");
        let file = home.join("x.output");
        let bytes = "một\nhai ế".as_bytes();
        fs::write(&file, &bytes[..bytes.len() - 1]).unwrap();
        let page = output(&file, 0).unwrap();
        assert_eq!(page.text.as_deref(), Some("một\nhai "));
        fs::write(&file, bytes).unwrap();
        let next = output(&file, page.to).unwrap();
        assert_eq!((next.text.as_deref(), next.more), (Some("ế"), false));
        // Another command can use the same file again.
        fs::write(&file, "new").unwrap();
        assert_eq!(output(&file, next.to).unwrap().text.as_deref(), Some("new"));
        fs::remove_dir_all(home).unwrap();
    }
    #[test]
    fn reads_both_layouts_of_opencode() {
        let home = folder("open");
        let db = Connection::open(home.join("o.db")).unwrap();
        db.execute_batch(r#"
            CREATE TABLE session(id TEXT); INSERT INTO session VALUES('old');
            CREATE TABLE message(id TEXT,session_id TEXT,time_created INT,time_updated INT,data TEXT);
            CREATE TABLE part(id TEXT,message_id TEXT,session_id TEXT,time_updated INT,data TEXT);
            INSERT INTO message VALUES('m','old',1,1,'{"role":"user"}'),('n','old',2,2,'{"role":"assistant"}');
            INSERT INTO part VALUES('p','m','old',1,'{"type":"text","text":"Go"}'),
              ('q','n','old',3,'{"type":"tool","tool":"bash","state":{"status":"completed","input":{"command":"ls"},"output":"a"}}');
            CREATE TABLE session_v2(id TEXT); INSERT INTO session_v2 VALUES('s-1');
            CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INT,time_created INT,time_updated INT,data TEXT);
            CREATE TABLE session_part(message_id TEXT,session_id TEXT,ordinal INT,time_updated INT,data TEXT);
            INSERT INTO session_message VALUES('a','s-1','user',1,1,1,'{"text":"Hello"}'),('b','s-1','assistant',2,2,2,'{"content":[{"type":"text","text":"Hi"}]}'),('c','s-1','idle',3,3,3,'{}');
            INSERT INTO session_part VALUES('b','s-1',0,5,'{"type":"tool","name":"read","state":{"status":"running","input":{"path":"/a/b.ts"}}}');
        "#).unwrap();
        drop(db);
        let page = view(&ask(&home, "opencode", None, 0)).unwrap();
        assert_eq!(said(&page.rows), ["> Hello", "Hi", "Read a/b.ts -"]);
        assert_eq!(page.to, 5);
        assert!(view(&ask(&home, "opencode", None, 5)).unwrap().rows.is_empty());
        assert_eq!((page.start, page.end, page.more), (0, 3, false));
        let mut before = ask(&home, "opencode", None, 0);
        before.view.at = Some(At { place: 1, side: Side::Before });
        let first = view(&before).unwrap();
        assert_eq!((said(&first.rows), first.more), (vec!["> Hello".to_owned()], true));
        let old = view(&ask(&home, "opencode", Some("old"), 0)).unwrap();
        assert_eq!(said(&old.rows), ["> Go", "Run ls -", "= a false"]);
        fs::remove_dir_all(home).unwrap();
    }
}
