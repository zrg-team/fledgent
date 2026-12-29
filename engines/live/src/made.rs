//! What one session has made. Several sessions can work in one project at the same time, so the
//! time of a file is not enough: the log has to name it. What a session only read is not its own.
use crate::{
    acts::{describe, Input},
    codex,
    model::Act,
    track::Tail,
    view::{agent_logs, archived, claude_log, opened, parts, OpenPart},
};
use fledgent_scan::{
    lenient::iso,
    read::{lines, Blocks},
    results::{self, folder, Item, Results},
};
use memchr::memmem;
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
};

/// A file can be written a moment before or after the log says so.
const LOOSE: i64 = 1500;
const BLOCK: usize = 1 << 20;
/// So many sessions are remembered.
const KEPT: usize = 3;
/// Longer ones are no paths.
const LONGEST: usize = 400;

#[derive(Deserialize)]
pub struct Made {
    /// The project. Only files below it are found.
    root: PathBuf,
    client: String,
    key: String,
    claude: PathBuf,
    archive: PathBuf,
    codex: PathBuf,
    opencode: Vec<PathBuf>,
}

/// The sessions that were asked about last, and what their logs have said so far. A page asks again
/// every few seconds, and a log can be very long.
#[derive(Default)]
pub struct Makers(Vec<(String, Said)>);
impl Makers {
    /// Fails with "gone" when the client has no log of the session.
    pub fn made(&mut self, q: &Made) -> Result<Results, String> {
        let name = format!("{} {} {}", q.client, q.key, q.root.display());
        let old = self.0.iter().position(|(n, _)| *n == name).map(|i| self.0.remove(i).1);
        // The database of OpenCode is read anew each time, and so is a log that was replaced.
        let old = old.filter(|_| q.client != "opencode");
        let old = old.and_then(|mut said| said.read(q).then_some(said));
        let said = old.unwrap_or_else(|| {
            let mut said = Said::new(&q.root);
            said.read(q);
            said
        });
        let start = said.start.ok_or("gone")?;
        let since = (start - LOOSE).max(0) as u64;
        let found = results::changed(&q.root, since, |x| said.owns(x));
        self.0.push((name, said));
        if self.0.len() > KEPT {
            self.0.remove(0);
        }
        Ok(found)
    }
}

/// A command while it ran, and what it names.
#[derive(Default)]
struct Run {
    from: i64,
    to: Option<i64>,
    names: Names,
}
/// Paths in small letters, with `/` on every system.
#[derive(Default)]
struct Names {
    /// As they were written, below the project.
    whole: HashSet<String>,
    /// The same with every shorter ending, because a command can run in a folder below.
    ends: HashSet<String>,
}
impl Names {
    /// `bare` also takes single words. In a command they can be files, in a sentence they are not.
    fn add(&mut self, text: &str, root: &str, bare: bool) {
        for word in text.split(between) {
            // The last sign can be the only one that shows a folder, as in `art/`.
            let placed = word.contains(['/', '\\']);
            let word = word.trim_end_matches(['.', '/', '\\']);
            if word.len() < 2 || word.len() > LONGEST || !(bare || placed || word.contains('.')) {
                continue;
            }
            let plain = word.replace('\\', "/").to_lowercase();
            let plain = match plain.find(root) {
                Some(at) => &plain[at + root.len()..],
                None => plain.trim_start_matches("./"),
            };
            if plain.is_empty() || !self.whole.insert(plain.to_owned()) {
                continue;
            }
            let ends = plain.match_indices('/').map(|(i, _)| &plain[i + 1..]);
            for end in ends.chain([plain]).filter(|e| !e.is_empty()) {
                self.ends.insert(end.to_owned());
            }
        }
    }
    /// Whether it names this file. The name alone is enough only where nothing else can be meant.
    fn file(&self, path: &str) -> bool {
        let parts = path.matches('/').count();
        let far =
            path.match_indices('/').take(parts.saturating_sub(1)).map(|(i, _)| &path[i + 1..]);
        if self.ends.contains(path) || far.into_iter().any(|end| self.ends.contains(end)) {
            return true;
        }
        let name = path.rsplit('/').next().unwrap_or(path);
        // A name with spaces was taken apart above.
        let last = name.rsplit(between).next().unwrap_or(name);
        let place = folder(path).rsplit('/').next().unwrap_or("");
        self.ends.contains(last) && (last != name || self.ends.contains(place))
    }
    fn folder(&self, path: &str) -> bool {
        !folder(path).is_empty() && self.whole.contains(folder(path))
    }
}
/// What stands between two paths. A drive such as `C:` is no part of a path here.
fn between(c: char) -> bool {
    c.is_whitespace() || "\"'`()[]{}<>|;,=*&$!?:".contains(c)
}

struct Said {
    /// The project without its drive and with `/` at the end, as paths are compared.
    root: String,
    start: Option<i64>,
    /// Files that a tool for this has changed.
    edits: Names,
    /// What the agent wrote to the user, to other agents and into files.
    words: Names,
    runs: Vec<Run>,
    /// Commands that have not answered yet, by the ID of their call.
    open: HashMap<String, usize>,
    /// How far each log was read.
    tails: HashMap<PathBuf, Tail>,
    /// Another log took the place of one that was read.
    replaced: bool,
}
impl Said {
    fn new(root: &Path) -> Self {
        let root = root.to_string_lossy().replace('\\', "/").to_lowercase();
        let root = root.trim_start_matches("//?/");
        let root = root.split_once(':').map_or(root, |x| x.1).trim_end_matches('/');
        Said {
            root: root.to_owned() + "/",
            start: None,
            edits: Names::default(),
            words: Names::default(),
            runs: vec![],
            open: HashMap::new(),
            tails: HashMap::new(),
            replaced: false,
        }
    }
    /// Reads what is new. False when what was known before is wrong.
    fn read(&mut self, q: &Made) -> bool {
        match q.client.as_str() {
            "opencode" => q.opencode.iter().for_each(|f| self.opencode(f, &q.key, 0)),
            "codex" => self.codex(&q.codex, &q.key, 0),
            _ => {
                let own = claude_log(&q.claude, &q.key, None)
                    .or_else(|| Some(archived(&q.archive, &q.key)?.with_extension("jsonl.zst")));
                for log in own.into_iter().chain(agent_logs(&q.claude, &q.key)) {
                    self.log(&log, Said::claude_line);
                }
            }
        }
        !self.replaced
    }
    fn owns(&self, x: &Item) -> bool {
        let path = x.path.to_lowercase();
        if self.edits.file(&path) {
            return true;
        }
        let at = x.at as i64;
        let during = |r: &&Run| at >= r.from - LOOSE && r.to.is_none_or(|to| at <= to + LOOSE);
        let mut runs = self.runs.iter().filter(during);
        match x.kind {
            // Other sessions change code and texts too, so it has to be this very command.
            "code" => runs.any(|r| r.names.file(&path)),
            "text" => {
                // An agent also names texts that it only read. Those are not in a folder of its own.
                (self.words.file(&path) && self.words.folder(&path))
                    || runs.any(|r| r.names.file(&path) || r.names.folder(&path))
            }
            // A film is often ready long after the command that started it.
            _ => {
                self.words.file(&path)
                    || self.words.folder(&path)
                    || self.runs.iter().any(|r| r.names.file(&path))
                    || runs.any(|r| r.names.folder(&path))
            }
        }
    }

    fn began(&mut self, at: Option<i64>) {
        if let Some(at) = at.filter(|at| *at > 0) {
            self.start = Some(self.start.map_or(at, |old| old.min(at)));
        }
    }
    fn says(&mut self, text: &str) {
        self.words.add(text, &self.root, false);
    }
    fn says_all(&mut self, v: &Value) {
        match v {
            Value::String(s) => self.says(s),
            Value::Array(list) => list.iter().for_each(|v| self.says_all(v)),
            Value::Object(map) => map.values().for_each(|v| self.says_all(v)),
            _ => {}
        }
    }
    fn runs(&mut self, id: &str, at: i64, input: &Value) -> usize {
        fn all(v: &Value, names: &mut Names, root: &str) {
            match v {
                Value::String(s) => names.add(s, root, true),
                Value::Array(list) => list.iter().for_each(|v| all(v, names, root)),
                Value::Object(map) => map.values().for_each(|v| all(v, names, root)),
                _ => {}
            }
        }
        let mut run = Run { from: at, ..Default::default() };
        all(input, &mut run.names, &self.root);
        self.runs.push(run);
        self.open.insert(id.to_owned(), self.runs.len() - 1);
        self.runs.len() - 1
    }
    fn answered(&mut self, id: &str, at: i64) {
        if let Some(i) = self.open.remove(id) {
            self.runs[i].to = Some(at);
        }
    }
    /// A tool of any client. The answer is the command, if it was one.
    fn tool(&mut self, tool: &str, id: &str, at: i64, input: &Value) -> Option<usize> {
        let text = input.to_string();
        let given: Input = serde_json::from_str(&text).unwrap_or_default();
        match describe(tool, &given, "").0 {
            Act::Read | Act::Search | Act::Web => {}
            Act::Edit => {
                let paths =
                    [&given.file_path, &given.file_path_camel, &given.notebook_path, &given.path];
                for path in paths.iter().filter_map(|p| p.get()) {
                    self.edits.add(path, &self.root, true);
                }
                self.says_all(input);
            }
            // A tool of a server can write files too.
            Act::Run | Act::Mcp | Act::Other => return Some(self.runs(id, at, input)),
            _ => self.says_all(input),
        }
        None
    }

    fn log(&mut self, path: &Path, read: fn(&mut Self, &[u8])) {
        let known = self.tails.remove(path);
        // Nobody writes to a compressed one any more.
        if known.is_none() && path.extension().is_some_and(|e| e == "zst") {
            let Ok(mut blocks) = Blocks::open(path, 0) else { return };
            while let Ok(Some(block)) = blocks.next(BLOCK) {
                lines(&block).for_each(|line| read(self, line));
            }
            self.tails.insert(path.to_owned(), Tail::default());
            return;
        }
        let mut tail = known.unwrap_or_default();
        if path.extension().is_none_or(|e| e != "zst") {
            self.replaced |= !tail.read(path, |line| read(self, line)).unwrap_or(true);
        }
        self.tails.insert(path.to_owned(), tail);
    }
    fn claude_line(&mut self, line: &[u8]) {
        let has = |text: &str| memmem::find(line, text.as_bytes()).is_some();
        let answer = has("\"tool_use_id\"");
        if self.start.is_some() && !answer && !has("\"assistant\"") {
            return;
        }
        let Ok(v) = serde_json::from_slice::<Value>(line) else { return };
        let at = v["timestamp"].as_str().and_then(iso);
        self.began(at);
        let at = at.unwrap_or(0);
        for b in v["message"]["content"].as_array().into_iter().flatten() {
            let text = |name: &str| b[name].as_str().unwrap_or_default();
            match (v["type"].as_str(), b["type"].as_str()) {
                (Some("user"), Some("tool_result")) => self.answered(text("tool_use_id"), at),
                (Some("assistant"), Some("text")) => self.says(text("text")),
                (Some("assistant"), Some("tool_use")) => {
                    self.tool(text("name"), text("id"), at, &b["input"]);
                }
                _ => {}
            }
        }
    }

    fn codex(&mut self, home: &Path, id: &str, depth: usize) {
        if let Some(log) = codex::log(home, id) {
            self.log(&log, Said::codex_line);
        }
        if depth < 3 {
            for child in codex::children(home, id) {
                self.codex(home, &child, depth + 1);
            }
        }
    }
    fn codex_line(&mut self, line: &[u8]) {
        let head = &line[..line.len().min(400)];
        let has = |text: &str| memmem::find(head, text.as_bytes()).is_some();
        if self.start.is_some() && !has("\"response_item\"") {
            return;
        }
        let Ok(v) = serde_json::from_slice::<Value>(line) else { return };
        let at = v["timestamp"].as_str().and_then(iso);
        self.began(at);
        let (at, p) = (at.unwrap_or(0), &v["payload"]);
        let text = |name: &str| p[name].as_str().unwrap_or_default();
        match text("type") {
            _ if v["type"] != "response_item" => {}
            "message" if p["role"] == "assistant" => self.says_all(&p["content"]),
            "function_call" | "custom_tool_call" => {
                let given = p["arguments"].as_str().or(p["input"].as_str()).unwrap_or_default();
                let mut patched = false;
                for mark in ["*** Add File: ", "*** Update File: ", "*** Move to: "] {
                    for part in given.split(mark).skip(1) {
                        // In a small program the end of a line is written as `\n`.
                        let path = part.split(['\n', '\r']).next().unwrap_or("");
                        let path = path.split("\\n").next().unwrap_or("");
                        self.edits.add(path, &self.root, true);
                        patched = true;
                    }
                }
                let input = serde_json::from_str::<Value>(given)
                    .ok()
                    .filter(Value::is_object)
                    .unwrap_or_else(|| Value::from(given));
                if patched {
                    self.says_all(&input);
                } else if input.is_object() {
                    self.tool(text("name"), text("call_id"), at, &input);
                } else {
                    self.runs(text("call_id"), at, &input);
                }
            }
            "function_call_output" | "custom_tool_call_output" => {
                self.answered(text("call_id"), at);
            }
            _ => {}
        }
    }

    fn opencode(&mut self, file: &Path, id: &str, depth: usize) {
        let Ok(Some((db, table))) = opened(file, id) else { return };
        let read = parts(&db, &table, id, 0, 0, i64::MAX as u64, |x| {
            let OpenPart { role, data, part, at, .. } = x;
            self.began(Some(at));
            if role != "assistant" {
                return;
            }
            let json = |s: &str| serde_json::from_str::<Value>(s).unwrap_or_default();
            let message = json(&data);
            let own = message["content"].as_array().into_iter().flatten();
            for b in own.chain([&json(&part)]) {
                if b["type"] == "text" {
                    self.says(b["text"].as_str().unwrap_or_default());
                } else if b["type"] == "tool" {
                    let state = &b["state"];
                    let time = |name: &str| state["time"][name].as_i64();
                    let tool = b["tool"].as_str().or(b["name"].as_str()).unwrap_or_default();
                    let from = time("start").unwrap_or(at);
                    if let Some(i) = self.tool(tool, "", from, &state["input"]) {
                        self.runs[i].to = time("end");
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
                children.iter().for_each(|child| self.opencode(file, child, depth + 1));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;
    use std::fs;

    const START: &str = "2026-01-01T00:00:00.000Z";
    /// Seconds after the start.
    fn time(s: u64) -> String {
        format!("2026-01-01T00:{:02}:{:02}.000Z", s / 60, s % 60)
    }
    struct Place(PathBuf);
    impl Place {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("fl-made-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(dir.join("project")).unwrap();
            Place(dir)
        }
        /// A file that was last changed this many seconds after the start.
        fn put(&self, path: &str, s: i64) {
            let path = self.0.join("project").join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, "x").unwrap();
            let at = iso(START).unwrap() + s * 1000;
            let at = std::time::UNIX_EPOCH + std::time::Duration::from_millis(at as u64);
            fs::File::options().write(true).open(path).unwrap().set_modified(at).unwrap();
        }
        fn log(&self, path: &str, lines: &[String]) {
            let path = self.0.join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, lines.join("\n") + "\n").unwrap();
        }
        fn made(&self, client: &str) -> Result<Vec<String>, String> {
            self.made_again(client, &mut Makers::default())
        }
        fn made_again(&self, client: &str, makers: &mut Makers) -> Result<Vec<String>, String> {
            let q = Made {
                root: self.0.join("project"),
                client: client.into(),
                key: "s-1".into(),
                claude: self.0.join("claude"),
                archive: self.0.join("archive"),
                codex: self.0.join("codex"),
                opencode: vec![self.0.join("o.db")],
            };
            let mut list: Vec<_> = makers.made(&q)?.files.into_iter().map(|x| x.path).collect();
            list.sort();
            Ok(list)
        }
    }
    impl Drop for Place {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn says(s: u64, text: &str) -> String {
        let part = serde_json::json!([{ "type": "text", "text": text }]);
        serde_json::json!({ "type": "assistant", "timestamp": time(s), "message": { "content": part } })
            .to_string()
    }
    fn calls(s: u64, id: &str, tool: &str, input: Value) -> String {
        let part =
            serde_json::json!([{ "type": "tool_use", "id": id, "name": tool, "input": input }]);
        serde_json::json!({ "type": "assistant", "timestamp": time(s), "message": { "content": part } })
            .to_string()
    }
    fn answers(s: u64, id: &str, text: &str) -> String {
        let part =
            serde_json::json!([{ "type": "tool_result", "tool_use_id": id, "content": text }]);
        serde_json::json!({ "type": "user", "timestamp": time(s), "message": { "content": part } })
            .to_string()
    }

    #[test]
    fn a_log_that_goes_on_is_read_from_where_it_was() {
        let p = Place::new("again");
        for path in ["one/a.png", "two/b.png", "three/c.png"] {
            p.put(path, 20);
        }
        let log = "claude/projects/-x/s-1.jsonl";
        let long = "x".repeat(5000);
        let (one, two) = (says(10, &format!("{long} one/a.png")), says(30, "two/b.png"));
        let mut makers = Makers::default();
        assert_eq!(p.made_again("claude", &mut makers), Err("gone".into()));
        p.log(log, &[one.clone()]);
        assert_eq!(p.made_again("claude", &mut makers).unwrap(), ["one/a.png"]);
        p.log(log, &[one, two]);
        assert_eq!(p.made_again("claude", &mut makers).unwrap(), ["one/a.png", "two/b.png"]);
        // Its sub-agents belong to it. Another log in the same place says other things.
        p.log("claude/projects/-x/s-1/subagents/agent-1.jsonl", &[says(31, "three/c.png")]);
        assert_eq!(p.made_again("claude", &mut makers).unwrap().len(), 3);
        p.log(log, &[says(10, "two/b.png")]);
        assert_eq!(p.made_again("claude", &mut makers).unwrap(), ["three/c.png", "two/b.png"]);
    }
    #[test]
    fn a_session_has_only_what_it_made() {
        let p = Place::new("claude");
        for (path, s) in [
            // From a script. The agent names the folder at the end, and only some of the files.
            ("videos/tilda/tilda.mp4", 400),
            ("videos/tilda/tilda-cover.jpg", 401),
            ("videos/tilda/my story.txt", 12),
            ("videos/tilda/plot.txt", 300),
            ("src/app.ts", 21),
            ("src/fixed.ts", 31),
            ("art/hero.png", 500),
            // Another session works at the same time.
            ("videos/other/other.mp4", 400),
            ("src/read.ts", 45),
            ("src/theirs.ts", 21),
            ("docs/guide.md", 200),
            // It was there before.
            ("videos/tilda/old.png", -60),
        ] {
            p.put(path, s);
        }
        let root = p.0.join("project");
        let file = |path: &str| root.join(path).to_string_lossy().into_owned();
        let json = |text: &str| serde_json::from_str::<Value>(text).unwrap();
        let bash = |command: &str| serde_json::json!({ "command": command });
        p.log(
            "claude/projects/-x/s-1.jsonl",
            &[
                format!(r#"{{"type":"user","timestamp":"{START}","message":{{"content":"Go"}}}}"#),
                calls(
                    10,
                    "a",
                    "mcp__fledgent__Bash",
                    bash("cat > 'videos/tilda/my story.txt' <<X"),
                ),
                answers(14, "a", ""),
                calls(20, "b", "Write", serde_json::json!({ "file_path": file("src/app.ts") })),
                answers(21, "b", "ok"),
                calls(30, "c", "Bash", bash("cd src && sed -i s/a/b/ fixed.ts")),
                answers(32, "c", ""),
                calls(40, "d", "Read", serde_json::json!({ "file_path": file("src/read.ts") })),
                answers(50, "d", "x"),
                calls(60, "e", "Bash", bash("ls videos/other; cat docs/guide.md src/theirs.ts")),
                answers(61, "e", "other.mp4"),
                says(600, "The film is ready. Files are in `videos/tilda`:\n- tilda.mp4\n- plot.txt\nI followed docs/guide.md."),
            ],
        );
        p.log(
            "claude/projects/-x/s-1/subagents/agent-a1.jsonl",
            &[calls(490, "z", "mcp__draw__image", json(r#"{"out":"art/hero.png"}"#))],
        );
        assert_eq!(
            p.made("claude").unwrap(),
            [
                "art/hero.png",
                "src/app.ts",
                "src/fixed.ts",
                "videos/tilda/my story.txt",
                "videos/tilda/plot.txt",
                "videos/tilda/tilda-cover.jpg",
                "videos/tilda/tilda.mp4",
            ]
        );
        assert_eq!(p.made("codex"), Err("gone".into()));
    }

    #[test]
    fn reads_what_codex_changed() {
        let p = Place::new("codex");
        for (path, s) in [("a/new.rs", 11), ("a/b.rs", 12), ("out/x.png", 25), ("a/theirs.rs", 12)]
        {
            p.put(path, s);
        }
        let log = p.0.join("codex/s-1.jsonl");
        fs::create_dir_all(p.0.join("codex")).unwrap();
        let db = Connection::open(p.0.join("codex/state_5.sqlite")).unwrap();
        db.execute_batch("CREATE TABLE threads(id TEXT,rollout_path TEXT)").unwrap();
        db.execute("INSERT INTO threads VALUES('s-1',?)", [log.to_string_lossy()]).unwrap();
        drop(db);
        let line = |s: u64, payload: Value| {
            serde_json::json!({ "timestamp": time(s), "type": "response_item", "payload": payload })
                .to_string()
        };
        let patch = "*** Begin Patch\n*** Add File: a/new.rs\n+x\n*** Update File: a/b.rs\n+y";
        let run = r#"{"cmd":"python draw.py --out out/x.png"}"#;
        let json = |v| serde_json::to_value::<serde_json::Map<String, Value>>(v).unwrap();
        let call = |kind: &str, name: &str, given: (&str, &str), id: &str| {
            let list = [("type", kind), ("name", name), given, ("call_id", id)];
            json(list.iter().map(|(k, v)| (k.to_string(), Value::from(*v))).collect())
        };
        p.log(
            "codex/s-1.jsonl",
            &[
                line(0, serde_json::json!({ "type": "message", "role": "user", "content": [] })),
                line(10, call("custom_tool_call", "apply_patch", ("input", patch), "1")),
                line(20, call("function_call", "exec_command", ("arguments", run), "2")),
                line(26, call("function_call_output", "", ("output", "ok"), "2")),
            ],
        );
        assert_eq!(p.made("codex").unwrap(), ["a/b.rs", "a/new.rs", "out/x.png"]);
    }

    #[test]
    fn reads_what_opencode_changed() {
        let p = Place::new("open");
        for (path, s) in [("a/new.ts", 11), ("a/run.ts", 21), ("a/late.ts", 60), ("child/c.md", 31)]
        {
            p.put(path, s);
        }
        let at = |s: i64| iso(START).unwrap() + s * 1000;
        let part = |tool: &str, s: i64, input: Value| {
            let time = serde_json::json!({ "start": at(s), "end": at(s + 3) });
            let state = serde_json::json!({ "status": "completed", "input": input, "time": time });
            serde_json::json!({ "type": "tool", "tool": tool, "state": state }).to_string()
        };
        let db = Connection::open(p.0.join("o.db")).unwrap();
        db.execute_batch(
            "CREATE TABLE session(id TEXT,parent_id TEXT);
             INSERT INTO session VALUES('s-1',NULL),('s-2','s-1');
             CREATE TABLE message(id TEXT,session_id TEXT,time_created INT,time_updated INT,data TEXT);
             CREATE TABLE part(id TEXT,message_id TEXT,session_id TEXT,time_updated INT,data TEXT);",
        )
        .unwrap();
        for (id, session) in [("m", "s-1"), ("n", "s-2")] {
            let role = r#"{"role":"assistant"}"#;
            db.execute("INSERT INTO message VALUES(?,?,?,1,?)", (id, session, at(0), role))
                .unwrap();
        }
        for (id, message, data) in [
            ("1", "m", part("write", 10, serde_json::json!({ "filePath": "a/new.ts" }))),
            (
                "2",
                "m",
                part("bash", 20, serde_json::json!({ "command": "gen a/run.ts a/late.ts" })),
            ),
            ("3", "n", part("bash", 30, serde_json::json!({ "command": "echo x > child/c.md" }))),
        ] {
            db.execute("INSERT INTO part VALUES(?,?,'',1,?)", (id, message, data)).unwrap();
        }
        drop(db);
        assert_eq!(p.made("opencode").unwrap(), ["a/new.ts", "a/run.ts", "child/c.md"]);
    }
}
