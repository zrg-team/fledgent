//! Claude Code: a log per session in a folder per project, and more folders named after it.
use crate::{
    archive,
    folder::{self, millis, Size},
    model::{Item, Session, Where},
};
use fledgent_scan::{
    lenient::iso,
    text::{short, LONG},
};
use rayon::prelude::*;
use serde_json::Value;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

/// The start and the end of a log are enough for its title, its folder and its times.
const PART: u64 = 64 << 10;
/// Folders in which Claude Code keeps something for one session, under its ID.
const BESIDE: [&str; 4] = ["file-history", "session-env", "tasks", "todos"];

/// What the log itself says. It stays the same as long as the log does.
#[derive(Clone, Default)]
pub struct Facts {
    title: Option<String>,
    prompt: Option<String>,
    dirs: Vec<String>,
    branch: Option<String>,
    started: Option<i64>,
    used: Option<i64>,
    /// An older sub-agent log names the session that it worked for.
    parent: Option<String>,
}
pub type Known = HashMap<PathBuf, ((u64, i64), Facts)>;

pub fn list(at: &Where, known: &mut Known) -> Vec<Item> {
    let projects = at.claude.join("projects");
    let mut logs: Vec<PathBuf> = folder::folders(&projects)
        .par_iter()
        .flat_map_iter(|d| folder::list(d))
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == "jsonl"))
        .collect();
    logs.sort_unstable();
    let read = |path: &PathBuf| {
        // Asks the file itself. A listing on Windows shows an old size while a client writes.
        let m = fs::metadata(path).ok()?;
        let stamp = (m.len(), millis(&m));
        let facts = match known.get(path) {
            Some((s, facts)) if *s == stamp => facts.clone(),
            _ => facts(path, m.len()).unwrap_or_default(),
        };
        Some((path.clone(), (stamp, facts)))
    };
    let new: Known = logs.par_iter().filter_map(read).collect();
    *known = new;
    let mut beside = beside(&at.claude);
    let mut items: Vec<Item> = Vec::new();
    let mut late = Vec::new();
    for path in &logs {
        let Some((stamp, facts)) = known.get(path) else { continue };
        let Some((project, key)) = names(path) else { continue };
        let mut files = vec![path.clone()];
        if key.starts_with("agent-") {
            late.push((path, project, facts.parent.clone()));
            continue;
        }
        let own = path.with_extension("");
        files.extend(own.is_dir().then_some(own));
        files.extend(beside.remove(&key).unwrap_or_default());
        let session = Session {
            id: format!("claude/{project}/{key}"),
            client: "claude",
            title: facts.title.clone(),
            prompt: facts.prompt.clone(),
            dir: home(&facts.dirs, &project),
            branch: facts.branch.clone(),
            started: facts.started,
            used: facts.used.unwrap_or(stamp.1),
            bytes: stamp.0,
            packs: true,
            key,
            ..Default::default()
        };
        items.push(Item { session, files, written: stamp.1 });
    }
    // Before version 2.1 the logs of sub-agents were in the same folder.
    let place: HashMap<String, usize> =
        items.iter().enumerate().map(|(i, x)| (x.session.id.clone(), i)).collect();
    for (path, project, parent) in late {
        let owner = parent.and_then(|p| place.get(&format!("claude/{project}/{p}")));
        if let Some(item) = owner.map(|i| &mut items[*i]) {
            item.files.push(path.clone());
            item.session.agents += 1;
        }
    }
    items.par_iter_mut().for_each(|item| {
        let more = item.files[1..].iter().map(|p| folder::size(p));
        let more = more.fold(Size::default(), Size::add);
        item.session.bytes += more.bytes;
        item.session.full = item.session.bytes;
        item.written = item.written.max(more.newest);
        let agents = folder::list(&item.files[0].with_extension("").join("subagents"));
        let log = |e: &&fs::DirEntry| e.file_name().to_string_lossy().ends_with(".jsonl");
        item.session.agents += agents.iter().filter(log).count();
    });
    items.extend(archive::list(at));
    items
}
/// The project folder and the ID of a session, from the path of its log.
pub fn names(log: &Path) -> Option<(String, String)> {
    let project = log.parent()?.file_name()?.to_str()?;
    Some((project.to_owned(), log.file_stem()?.to_str()?.to_owned()))
}
/// What the other folders have, by the ID that starts the name.
pub fn beside(claude: &Path) -> HashMap<String, Vec<PathBuf>> {
    let mut out: HashMap<String, Vec<PathBuf>> = HashMap::new();
    for entry in BESIDE.iter().flat_map(|name| folder::list(&claude.join(name))) {
        if let Some(id) = entry.file_name().to_str().and_then(uuid) {
            out.entry(id.to_owned()).or_default().push(entry.path());
        }
    }
    out
}
/// The ID at the start of a name.
pub fn uuid(name: &str) -> Option<&str> {
    let id = name.get(..36)?;
    let ok = id.bytes().enumerate().all(|(i, b)| match i {
        8 | 13 | 18 | 23 => b == b'-',
        _ => b.is_ascii_hexdigit(),
    });
    let ends = matches!(name.as_bytes().get(36), None | Some(b'.' | b'-'));
    (ok && ends).then_some(id)
}
/// Claude Code only finds a session again from the folder that its project folder is named after.
fn home(dirs: &[String], project: &str) -> Option<String> {
    let plain = |c: char| if c.is_ascii_alphanumeric() { c } else { '-' };
    let name = |dir: &String| dir.chars().map(plain).collect::<String>();
    dirs.iter().find(|d| name(d) == project).or(dirs.first()).cloned()
}
fn facts(path: &Path, size: u64) -> Option<Facts> {
    let mut file = File::open(path).ok()?;
    let mut part = |from: u64| -> Option<String> {
        file.seek(SeekFrom::Start(from)).ok()?;
        let mut bytes = Vec::new();
        file.by_ref().take(PART).read_to_end(&mut bytes).ok()?;
        Some(String::from_utf8_lossy(&bytes).into_owned())
    };
    let head = part(0)?;
    let tail = if size > PART { part((size - PART).max(PART))? } else { String::new() };
    Some(read(&head, &tail))
}
fn read(head: &str, tail: &str) -> Facts {
    let mut f = Facts::default();
    let mut own = false;
    let mut first = None;
    for line in head.lines().chain(tail.lines()) {
        if !line.starts_with('{') {
            continue;
        }
        // A line that was cut in the middle still says where and when.
        for dir in all(line, "\"cwd\":") {
            if !f.dirs.contains(&dir) {
                f.dirs.push(dir);
            }
        }
        if let Some(at) = all(line, "\"timestamp\":").iter().find_map(|t| iso(t)) {
            f.started = f.started.or(Some(at));
            f.used = f.used.max(Some(at));
        }
        let Ok(v) = serde_json::from_str::<Value>(line) else { continue };
        let text = |key: &str| v[key].as_str().filter(|s| !s.trim().is_empty());
        match text("type").unwrap_or_default() {
            "custom-title" => {
                f.title = text("customTitle").map(|s| short(s, LONG)).or(f.title);
                own = true;
            }
            "ai-title" if !own => f.title = text("aiTitle").map(|s| short(s, LONG)).or(f.title),
            "summary" if f.title.is_none() => f.title = text("summary").map(|s| short(s, LONG)),
            "last-prompt" => f.prompt = text("lastPrompt").map(|s| short(s, LONG)).or(f.prompt),
            "user" if v["isMeta"] != true && first.is_none() => first = said(&v),
            _ => {}
        }
        f.branch = text("gitBranch").filter(|b| *b != "HEAD").map(str::to_owned).or(f.branch);
        f.parent = f.parent.or_else(|| text("sessionId").map(str::to_owned));
    }
    f.prompt = f.prompt.or(first);
    f
}
/// What the user typed, without what the client adds around it.
fn said(row: &Value) -> Option<String> {
    let content = &row["message"]["content"];
    let block = |b: &Value| (b["type"] == "text").then(|| b["text"].as_str())?.map(str::to_owned);
    let text = match content.as_array() {
        Some(list) => list.iter().find_map(block)?,
        None => content.as_str()?.to_owned(),
    };
    (!text.trim_start().starts_with('<')).then(|| short(&text, LONG)).filter(|s| !s.is_empty())
}
/// Every text after a name in a line, also in one that is not complete.
fn all(line: &str, name: &str) -> Vec<String> {
    let mut out = Vec::new();
    for (i, _) in line.match_indices(name) {
        let mut found =
            serde_json::Deserializer::from_str(&line[i + name.len()..]).into_iter::<Value>();
        if let Some(Ok(Value::String(s))) = found.next() {
            out.push(s);
        }
        // Tool results can hold whole logs. Only the start of the list is the row's own.
        if out.len() > 3 {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_the_start_and_the_end() {
        let head = r#"{"type":"user","isMeta":true,"message":{"content":"meta"},"cwd":"C:\\a","sessionId":"s"}
{"type":"user","message":{"content":[{"type":"text","text":"<ide>x"}]},"timestamp":"2026-01-01T00:00:00Z"}
{"type":"user","message":{"content":"Fix   the\nparser"},"cwd":"C:\\a b","timestamp":"2026-01-01T00:00:01Z","gitBranch":"main"}
{"type":"ai-title","aiTitle":"Old title"}
{"type":"user","message":{"content":"cut"#;
        let f = read(head, "");
        assert_eq!(f.prompt.as_deref(), Some("Fix the parser"));
        assert_eq!((f.dirs.len(), f.branch.as_deref()), (2, Some("main")));
        let tail = "torn\",\"cwd\":\"C:\\\\z\"}\n{\"type\":\"custom-title\",\"customTitle\":\"Mine\"}\n{\"type\":\"ai-title\",\"aiTitle\":\"New\"}\n{\"type\":\"last-prompt\",\"lastPrompt\":\"token=abcdefgh go\"}\n{\"timestamp\":\"2026-01-02T00:00:00Z\"}";
        let f = read(head, tail);
        assert_eq!(f.title.as_deref(), Some("Mine"));
        assert_eq!(f.prompt.as_deref(), Some("token=••• go"));
        assert_eq!(f.used.unwrap() - f.started.unwrap(), 86_400_000);
        assert_eq!(home(&f.dirs, "C--a-b").as_deref(), Some(r"C:\a b"));
        assert_eq!(home(&f.dirs, "C--gone").as_deref(), Some(r"C:\a"));
    }
    #[test]
    fn takes_only_ids() {
        let id = "043d2f56-6a67-42f7-a93e-994e4548f835";
        assert_eq!(uuid(id), Some(id));
        assert_eq!(uuid(&format!("{id}-agent-{id}.json")), Some(id));
        assert_eq!(uuid(&format!("{id}x")), None);
        assert_eq!(uuid("latest"), None);
        assert_eq!(uuid("ééééééééééééééééééé"), None);
    }
}
