//! What one session has made. Several sessions can work in one project at the same time, so the
//! time of a file is not enough: the log has to name it. What a session only read is not its own.
use crate::{
    acts::{describe, Input},
    clients::{own, Homes},
    model::Act,
    track::Tail,
    work::{
        commands::only_reads,
        files::{start_of, Roots},
    },
};
use fledgent_clients::Client;
use fledgent_scan::{
    read::{lines, Blocks},
    results::{self, folder, Item, Results},
};
use regex::Regex;
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    sync::LazyLock,
};

/// A file can be written a moment before or after the log says so.
const LOOSE: i64 = 1500;
const BLOCK: usize = 1 << 20;
/// So many sessions are remembered.
const KEPT: usize = 3;
/// And so many that can have written a file.
const WRITERS: usize = 24;
/// A command without an end was interrupted, or it runs in the background. Then it is not known what
/// it still writes after this time.
const OPEN: i64 = 30 * 60 * 1000;
/// Longer ones are no paths.
const LONGEST: usize = 1000;

#[derive(Deserialize)]
pub struct Made {
    /// The project. Only files below it are found.
    root: PathBuf,
    client: Client,
    key: String,
    #[serde(flatten)]
    homes: Homes,
}

/// Which of these sessions has written each file with a command. A client only writes down what its own
/// tool has changed, and not what a script did.
#[derive(Deserialize)]
pub struct Wrote {
    /// The project and its worktrees.
    roots: Vec<PathBuf>,
    wrote: Vec<Writer>,
    files: Vec<Written>,
    #[serde(flatten)]
    homes: Homes,
}
#[derive(Deserialize)]
struct Writer {
    client: Client,
    key: String,
    /// The folder that it works in.
    dir: PathBuf,
}
#[derive(Deserialize)]
struct Written {
    /// The whole path.
    path: PathBuf,
    at: i64,
}
/// The sessions of the last questions of this kind.
#[derive(Default)]
pub struct Writers(Vec<(String, Said)>);
impl Writers {
    /// For each file the place of its session in the question, or nothing when no command names it.
    pub fn wrote(&mut self, q: &Wrote) -> Vec<Option<usize>> {
        let roots: Vec<_> = q.roots.iter().map(|r| r.to_string_lossy()).collect();
        let roots = roots.join("\n");
        for s in &q.wrote {
            let name = format!("{} {} {}\n{roots}", s.client, s.key, s.dir.display());
            let old = self.0.iter().position(|(n, _)| *n == name).map(|i| self.0.remove(i).1);
            let new = || Said::of(Roots::within(q.roots.iter().map(PathBuf::as_path), &s.dir));
            let read = |said: &mut Said| {
                own(s.client).made(said, &q.homes, &s.key);
                !said.replaced
            };
            let old = old.filter(|said| !said.tails.is_empty());
            let said = old.and_then(|mut said| read(&mut said).then_some(said));
            let said = said.unwrap_or_else(|| {
                let mut said = new();
                read(&mut said);
                said
            });
            self.0.push((name, said));
        }
        // They are at the end now, in the order of the question.
        self.0.drain(..self.0.len().saturating_sub(q.wrote.len().max(WRITERS)));
        let said = &self.0[self.0.len() - q.wrote.len()..];
        let of = |file: &Written| {
            let name = hash(start_of(&file.path).trim_end_matches('/'));
            let found = said.iter().enumerate();
            let found = found.filter_map(|(i, (_, said))| Some((said.wrote(name, file.at)?, i)));
            found.max().map(|(_, i)| i)
        };
        q.files.iter().map(of).collect()
    }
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
        // What is not in a log is read anew each time, and so is a log that was replaced.
        let old = old.filter(|said| !said.tails.is_empty());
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
    /// A destination can still belong to the session after someone edits it again.
    outputs: Names,
}
/// Project-relative paths in the same form as the scanner. A tail such as "ui/index.html"
/// is not an identity: several builds can each have one. A long script has thousands of words, so only
/// a number is kept for each.
#[derive(Default)]
struct Names(HashSet<u64>);

fn key(path: &str) -> String {
    if cfg!(windows) {
        path.to_lowercase()
    } else {
        path.to_owned()
    }
}
fn hash(path: &str) -> u64 {
    let mut state = DefaultHasher::new();
    key(path).hash(&mut state);
    state.finish()
}
impl Names {
    fn insert(&mut self, path: &str, roots: &Roots, dir: &str) {
        let path = path.trim();
        if path.is_empty() || path.len() > LONGEST || path.contains("://") {
            return;
        }
        let absolute = path.starts_with('/') || path.as_bytes().get(1) == Some(&b':');
        let relative;
        let path = if dir.is_empty() || absolute {
            path
        } else {
            relative = format!("{dir}/{path}");
            &relative
        };
        if let Some((whole, shown)) = roots.place(path) {
            // The same path can be in each of several folders.
            self.0.insert(hash(if roots.has_base() { &whole } else { &shown }));
        }
    }
    fn add(&mut self, text: &str, roots: &Roots, dir: &str) {
        // Quoted paths can have spaces. Keep drive letters attached to Windows paths.
        static WORD: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(r#""([^"\r\n]+)"|'([^'\r\n]+)'|`([^`\r\n]+)`|[^\s"'·`()\[\]{}<>|;,=*&$!?]+"#)
                .unwrap()
        });
        for parts in WORD.captures_iter(text) {
            let word =
                parts.iter().skip(1).flatten().next().unwrap_or(parts.get(0).unwrap()).as_str();
            if word.len() > LONGEST
                || !word.contains(['.', '/', '\\']) && word != "Makefile" && word != "Dockerfile"
            {
                continue;
            }
            self.insert(word.trim_end_matches(['.', ':']), roots, dir);
        }
    }
    fn file(&self, path: &str) -> bool {
        self.0.contains(&hash(path))
    }
    fn folder(&self, path: &str) -> bool {
        !folder(path).is_empty() && self.file(folder(path))
    }
}
/// A script gives a path a name before it writes there: `p = 'src/a.ts'`. That alone says little about
/// who has made a file. Together with the time it was written it says enough.
fn is_named(part: &str) -> bool {
    let (name, value) = part.split_once('=').unwrap_or_default();
    let name = name.trim_end().rsplit(' ').next().unwrap_or_default();
    let word = |c: char| c.is_alphanumeric() || c == '_';
    !name.is_empty() && name.chars().all(word) && value.trim_start().starts_with(['"', '\'', '`'])
}
impl Run {
    fn command(&mut self, script: &str, roots: &Roots, cwd: &str) {
        if only_reads(script) {
            return;
        }
        // Clients can log a script that calls tools. Recover literal destinations even when
        // the last modification time belongs to a later edit of the same file.
        static OP: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(concat!(
                r#"\b(\w+)\s*=\s*(?:Path\(\s*)?["']([^"'\r\n]+)["']"#,
                r#"|\b(?:writeFile(?:Sync)?|appendFile(?:Sync)?|write)\(\s*(?:["']([^"'\r\n]+)["']|(\w+)\s*,)"#,
                r#"|\b(\w+)\.write_(?:text|bytes)\("#,
            )).unwrap()
        });
        let mut paths = HashMap::new();
        for op in OP.captures_iter(script) {
            if let (Some(name), Some(value)) = (op.get(1), op.get(2)) {
                paths.insert(name.as_str(), value.as_str());
            } else if let Some(path) = op.get(3) {
                self.outputs.insert(path.as_str(), roots, cwd);
            } else if let Some(name) = op.get(4).or(op.get(5)) {
                if let Some(path) = paths.get(name.as_str()) {
                    self.outputs.insert(path, roots, cwd);
                }
            }
        }
        let mut dir = cwd.to_owned();
        for part in script.split(['\n', ';', '&', '|']).map(str::trim) {
            if let Some(to) = part.strip_prefix("cd ") {
                let to = to.trim().trim_matches(['\'', '"']);
                dir = if dir.is_empty() || to.starts_with('/') || Path::new(to).is_absolute() {
                    to.to_owned()
                } else {
                    format!("{dir}/{to}")
                };
            } else if part.starts_with("freehand look ") {
                continue;
            } else if let Some((_, to)) =
                part.rsplit_once('>').filter(|(from, _)| !from.ends_with('='))
            {
                // The input of a redirect is not its output.
                self.names.add(to, roots, &dir);
            } else if part.starts_with("cp ") || part.starts_with("mv ") {
                let end = part.trim_end();
                let to = match end.chars().last() {
                    Some(quote @ ('\'' | '"')) => {
                        end[..end.len() - 1].rfind(quote).map(|i| &end[i..])
                    }
                    _ => end.split_whitespace().last(),
                };
                if let Some(to) = to {
                    self.names.add(to, roots, &dir);
                }
            } else if !only_reads(part) || roots.has_base() && is_named(part) {
                self.names.add(part, roots, &dir);
            }
        }
    }
}

/// What a session has said and done so far, as far as it can have made a file.
pub struct Said {
    roots: Roots,
    start: Option<i64>,
    /// Files that a tool for this has changed.
    edits: Names,
    /// What the agent told the user it made.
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
        Said::of(Roots::new(std::iter::once(root)))
    }
    fn of(roots: Roots) -> Self {
        Said {
            roots,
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
        own(q.client).made(self, &q.homes, &q.key);
        !self.replaced
    }
    /// When the command began that has written this file at this time. It has to name the file.
    fn wrote(&self, file: u64, at: i64) -> Option<i64> {
        let during =
            |r: &&Run| at >= r.from - LOOSE && at <= r.to.map_or(r.from + OPEN, |to| to + LOOSE);
        let names = |r: &&Run| r.names.0.contains(&file) || r.outputs.0.contains(&file);
        self.runs.iter().filter(during).filter(names).map(|r| r.from).max()
    }
    fn owns(&self, x: &Item) -> bool {
        let path = x.path.as_str();
        if self.edits.file(path) {
            return true;
        }
        let at = x.at as i64;
        let during = |r: &&Run| at >= r.from - LOOSE && r.to.is_none_or(|to| at <= to + LOOSE);
        if self.runs.iter().any(|r| at >= r.from - LOOSE && r.outputs.file(path)) {
            return true;
        }
        let mut runs = self.runs.iter().filter(during);
        match x.kind {
            // Other sessions change code and texts too, so it has to be this very command.
            "code" | "unknown" | "page" | "file" | "pdf" => runs.any(|r| r.names.file(path)),
            "text" => {
                // An agent also names texts that it only read. Those are not in a folder of its own.
                (self.words.folder(path) && self.words.file(path.rsplit('/').next().unwrap_or("")))
                    || runs.any(|r| r.names.file(path) || r.names.folder(path))
            }
            // A film can be ready long after its command. Keep the client's output-folder
            // convention for media, and support transcripts that have no tool records.
            _ => {
                (self.runs.is_empty() && self.words.file(path))
                    || self.words.folder(path)
                    || runs.any(|r| r.names.file(path) || r.names.folder(path))
            }
        }
    }

    pub fn began(&mut self, at: Option<i64>) {
        if let Some(at) = at.filter(|at| *at > 0) {
            self.start = Some(self.start.map_or(at, |old| old.min(at)));
        }
    }
    pub fn says(&mut self, text: &str) {
        // Words say what it made, but not when.
        if self.roots.has_base() {
            return;
        }
        self.words.add(text, &self.roots, "");
    }
    pub fn says_all(&mut self, v: &Value) {
        match v {
            Value::String(s) => self.says(s),
            Value::Array(list) => list.iter().for_each(|v| self.says_all(v)),
            Value::Object(map) => map.values().for_each(|v| self.says_all(v)),
            _ => {}
        }
    }
    pub fn runs(&mut self, id: &str, at: i64, input: &Value) -> usize {
        let mut run = Run { from: at, ..Default::default() };
        let text = |field: &str| input[field].as_str();
        let dir = text("cwd").or(text("workdir")).unwrap_or_default();
        if let Some(script) = text("command").or(text("cmd")).or(input.as_str()) {
            run.command(script, &self.roots, dir);
        } else {
            // Tools that produce media usually give the destination as an argument.
            for field in
                ["out", "output", "output_path", "outputPath", "path", "file_path", "filePath"]
            {
                if let Some(path) = text(field) {
                    run.outputs.insert(path, &self.roots, dir);
                }
            }
        }
        self.runs.push(run);
        self.open.insert(id.to_owned(), self.runs.len() - 1);
        self.runs.len() - 1
    }
    pub fn answered(&mut self, id: &str, at: i64) {
        if let Some(i) = self.open.remove(id) {
            self.runs[i].to = Some(at);
        }
    }
    /// A command that was written down with its end, or without one.
    pub fn ended(&mut self, run: usize, at: Option<i64>) {
        self.runs[run].to = at;
    }
    /// A file that a tool for this has changed.
    pub fn edits(&mut self, path: &str) {
        self.edits.insert(path, &self.roots, "");
    }
    /// Whether it is known when the session began.
    pub fn has_begun(&self) -> bool {
        self.start.is_some()
    }
    /// A tool of any client. The answer is the command, if it was one.
    pub fn tool(&mut self, tool: &str, id: &str, at: i64, input: &Value) -> Option<usize> {
        let text = input.to_string();
        let given: Input = serde_json::from_str(&text).unwrap_or_default();
        match describe(tool, &given, "").0 {
            Act::Read | Act::Search | Act::Web => {}
            Act::Edit => {
                let paths =
                    [&given.file_path, &given.file_path_camel, &given.notebook_path, &given.path];
                for path in paths.iter().filter_map(|p| p.get()) {
                    self.edits.insert(path, &self.roots, "");
                }
            }
            // A tool of a server can write files too.
            Act::Run | Act::Mcp | Act::Other => return Some(self.runs(id, at, input)),
            _ => {}
        }
        None
    }

    pub fn log(&mut self, path: &Path, read: fn(&mut Self, &[u8])) {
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
}

#[cfg(test)]
mod tests {
    use super::*;
    use fledgent_scan::lenient::iso;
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
        fn made(&self, client: Client) -> Result<Vec<String>, String> {
            self.made_again(client, &mut Makers::default())
        }
        fn made_again(&self, client: Client, makers: &mut Makers) -> Result<Vec<String>, String> {
            let q = serde_json::json!({
                "root": self.0.join("project"),
                "client": client,
                "key": "s-1",
                "claude": self.0.join("claude"),
                "archive": self.0.join("archive"),
                "codex": self.0.join("codex"),
                "opencode": [self.0.join("o.db")],
            });
            let q: Made = serde_json::from_value(q).unwrap();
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
        assert_eq!(p.made_again(Client::Claude, &mut makers), Err("gone".into()));
        p.log(log, &[one.clone()]);
        assert_eq!(p.made_again(Client::Claude, &mut makers).unwrap(), ["one/a.png"]);
        p.log(log, &[one, two]);
        assert_eq!(p.made_again(Client::Claude, &mut makers).unwrap(), ["one/a.png", "two/b.png"]);
        // Its sub-agents belong to it. Another log in the same place says other things.
        p.log("claude/projects/-x/s-1/subagents/agent-1.jsonl", &[says(31, "three/c.png")]);
        assert_eq!(p.made_again(Client::Claude, &mut makers).unwrap().len(), 3);
        p.log(log, &[says(10, "two/b.png")]);
        assert_eq!(
            p.made_again(Client::Claude, &mut makers).unwrap(),
            ["three/c.png", "two/b.png"]
        );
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
            p.made(Client::Claude).unwrap(),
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
        assert_eq!(p.made(Client::Codex), Err("gone".into()));
    }

    #[test]
    fn paths_are_resolved_in_the_project_and_reads_do_not_claim_output() {
        let p = Place::new("paths");
        for path in [
            "docs/mock ui/index.html",
            "other/mock ui/index.html",
            "index.html",
            "docs/same.ts",
            "other/same.ts",
            "src/lib/foo.rs",
            "lib/foo.rs",
            "docs/old.png",
            "docs/read.ts",
            "docs/ref.html",
            "docs/input.png",
            "docs/another.html",
            "docs/mine.png",
            "outside.txt",
            "notes/CUSTOM",
            "docs/theme.css",
        ] {
            p.put(path, 12);
        }
        let absolute = p.0.join("project/docs/mock ui/index.html");
        let outside = p.0.join("outside.txt");
        let tool = |id: &str, file: &Path| {
            calls(
                10,
                id,
                "Write",
                serde_json::json!({
                    "file_path": file, "content": "include docs/ref.html",
                }),
            )
        };
        let run = |id: &str, cmd: &str| calls(11, id, "Bash", serde_json::json!({"command": cmd}));
        p.log(
            "claude/projects/-x/s-1.jsonl",
            &[
                tool("a", &absolute),
                tool("b", &outside),
                tool("c", Path::new("./docs/sub/../same.ts")),
                tool("d", Path::new("notes/CUSTOM")),
                run("e", "cat docs/read.ts docs/ref.html; freehand look docs/old.png"),
                run("f", "cd src && sed -i s/x/y/ lib/foo.rs"),
                run("g", "cp docs/input.png docs/mine.png"),
                calls(
                    11,
                    "h",
                    "Bash",
                    serde_json::json!({"command": "echo body > theme.css", "cwd":"docs"}),
                ),
                run("i", "cat ../outside.txt"),
                says(14, "I checked docs/another.html and docs/ref.html."),
            ],
        );
        assert_eq!(
            p.made(Client::Claude).unwrap(),
            [
                "docs/mine.png",
                "docs/mock ui/index.html",
                "docs/same.ts",
                "docs/theme.css",
                "notes/CUSTOM",
                "src/lib/foo.rs",
            ]
        );
    }

    #[test]
    fn reads_what_codex_changed() {
        let p = Place::new("codex");
        for (path, s) in [("a/new.rs", 11), ("a/b.rs", 12), ("out/x.png", 25), ("a/theirs.rs", 12)]
        {
            p.put(path, s);
        }
        p.put("docs/header mock.html", 340);
        p.put("work/later.rs", 40);
        p.put("saved/actual.rs", 17);
        p.put("saved/failed.rs", 17);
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
                serde_json::json!({"timestamp": time(17), "type":"event_msg", "payload":{
                    "type":"item_completed","item":{"type":"FileChange","status":"completed",
                    "changes":{"a/old.rs":{"move_path":"saved/actual.rs"}}}
                }})
                .to_string(),
                serde_json::json!({"timestamp": time(17), "type":"event_msg", "payload":{
                    "type":"patch_apply_end","success":false,"changes":{"saved/failed.rs":{}}
                }})
                .to_string(),
                line(20, call("function_call", "exec_command", ("arguments", run), "2")),
                line(
                    22,
                    call(
                        "custom_tool_call",
                        "exec",
                        (
                            "input",
                            "const out = 'docs/header mock.html'; fs.writeFileSync(out, body)",
                        ),
                        "3",
                    ),
                ),
                line(23, call("custom_tool_call_output", "", ("output", "ok"), "3")),
                line(
                    24,
                    call(
                        "custom_tool_call",
                        "exec",
                        ("input", "p=Path('work/later.rs')\np.write_text('x')"),
                        "4",
                    ),
                ),
                line(25, call("custom_tool_call_output", "", ("output", "ok"), "4")),
                line(26, call("function_call_output", "", ("output", "ok"), "2")),
            ],
        );
        assert_eq!(
            p.made(Client::Codex).unwrap(),
            [
                "a/b.rs",
                "a/new.rs",
                "docs/header mock.html",
                "out/x.png",
                "saved/actual.rs",
                "work/later.rs"
            ]
        );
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
        assert_eq!(p.made(Client::Opencode).unwrap(), ["a/new.ts", "a/run.ts", "child/c.md"]);
    }

    #[test]
    fn finds_who_has_written_a_file_with_a_command() {
        let p = Place::new("wrote");
        let tree = p.0.join("other/tree");
        fs::create_dir_all(&tree).unwrap();
        let bash = |s, id: &str, text: &str| {
            let tool = "mcp__fledgent__Bash";
            [calls(s, id, tool, serde_json::json!({ "command": text })), answers(s + 5, id, "")]
        };
        let script = "cd ../other/tree && python - <<'EOF'\np = 'src/a.ts'\nsave(p)\nEOF";
        let one = [
            bash(10, "1", "sed -i s/a/b/ src/a.ts"),
            bash(30, "2", "cat src/read.ts"),
            bash(50, "3", script),
            bash(90, "4", "sed -i s/a/b/ src/both.ts"),
        ];
        let two = [
            bash(70, "1", "npm run fix -- src/a.ts"),
            bash(92, "2", "sed -i s/b/c/ src/both.ts"),
            bash(110, "3", "sed -i s/b/c/ src/in-tree.ts"),
        ];
        p.log("claude/projects/x/s-1.jsonl", &one.concat());
        p.log("claude/projects/x/s-2.jsonl", &two.concat());
        let (root, start) = (p.0.join("project"), iso(START).unwrap());
        let mut writers = Writers::default();
        let mut wrote = |dir: &Path, files: &[(&Path, &str, i64)]| {
            let of = |(at, path, s): &(&Path, &str, i64)| serde_json::json!({ "path": at.join(path), "at": start + s * 1000 });
            let q = serde_json::json!({
                "roots": [&root, &tree],
                "wrote": [
                    { "client": "claude", "key": "s-1", "dir": &root },
                    { "client": "claude", "key": "s-2", "dir": dir },
                ],
                "files": files.iter().map(of).collect::<Vec<_>>(),
                "claude": p.0.join("claude"),
                "archive": p.0.join("archive"),
            });
            writers.wrote(&serde_json::from_value(q).unwrap())
        };
        let files: [(&Path, &str, i64); 8] = [
            (&root, "src/a.ts", 12),
            (&root, "src/a.ts", 72),
            // The same path in another folder is another file.
            (&tree, "src/a.ts", 52),
            (&tree, "src/a.ts", 12),
            // It only read this one, and nobody named a file at that time here.
            (&root, "src/read.ts", 32),
            (&root, "src/a.ts", 40),
            // Both could have done it. The command that began last is more likely.
            (&root, "src/both.ts", 94),
            (&tree, "src/in-tree.ts", 112),
        ];
        let (first, second) = (Some(0), Some(1));
        let expected = [first, second, first, None, None, None, second, None];
        assert_eq!(wrote(&root, &files), expected);
        // Without a folder a path begins where the session works.
        assert_eq!(wrote(&tree, &files[7..]), [second]);
    }
}
