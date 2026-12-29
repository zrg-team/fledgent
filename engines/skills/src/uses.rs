//! Which skills each session used, for every folder at once.
//! A use is a call of the skill tool, a slash command, reading the instructions of the
//! skill or running one of its scripts. Any other mention of its files is only "seen".
use aho_corasick::AhoCorasick;
use fledgent_scan::{
    lenient,
    log::Client,
    read::{lines, Blocks},
};
use regex::Regex;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    io,
    path::Path,
    sync::LazyLock,
    time::{SystemTime, UNIX_EPOCH},
};

const BLOCK: usize = 1 << 20;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Use {
    pub skill: String,
    /// The folder the session worked in.
    pub dir: String,
    pub session: String,
    /// The latest time, in milliseconds since 1970. 0 when the log has none.
    pub at: i64,
    /// False when the files of the skill were only mentioned or changed.
    pub used: bool,
}

/// One entry for each skill, session and folder.
#[derive(Default)]
pub struct Uses {
    list: BTreeMap<(String, String, String), (i64, bool)>,
    dir: String,
    session: String,
    at: i64,
}
impl Uses {
    fn add(&mut self, skill: &str, used: bool) {
        if !named(skill) || self.session.is_empty() {
            return;
        }
        let key = (skill.to_owned(), self.dir.clone(), self.session.clone());
        let entry = self.list.entry(key).or_insert((0, false));
        // A later mention must not make a real use look newer than it was.
        if used && !entry.1 {
            *entry = (self.at, true);
        } else if used == entry.1 {
            entry.0 = entry.0.max(self.at);
        }
    }
    pub fn done(self) -> Vec<Use> {
        let use_of = |((skill, dir, session), (at, used))| Use { skill, dir, session, at, used };
        self.list.into_iter().map(use_of).collect()
    }
}
/// Names can have the plugin or the folder in front, such as `docs:write`.
fn named(name: &str) -> bool {
    let ok = |c: char| c.is_alphanumeric() || matches!(c, '-' | '_' | '.' | ':' | '/');
    (1..=128).contains(&name.len()) && name.chars().all(ok)
}
fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or_default()
}

pub fn read(client: Client, path: &Path, size: u64) -> io::Result<Vec<Use>> {
    static CLAUDE: LazyLock<AhoCorasick> = LazyLock::new(|| {
        AhoCorasick::new(["\"attributionSkill\"", "<command-name>", "\"tool_use\""]).unwrap()
    });
    static CODEX: LazyLock<AhoCorasick> = LazyLock::new(|| {
        AhoCorasick::new([
            "\"session_meta\"",
            "\"turn_context\"",
            "_call\"",
            "<skill>",
            "\"message\"",
        ])
        .unwrap()
    });
    static FILES: LazyLock<AhoCorasick> = LazyLock::new(|| {
        AhoCorasick::new([
            "skills/",
            "skills\\",
            "SKILL.md",
            "\"Skill\"",
            "freehand skill",
            "\"attributionSkill\"",
            "<command-name>",
            "<skill>",
            "\"session_meta\"",
            "\"turn_context\"",
        ])
        .unwrap()
    });
    let marks = match client {
        Client::Claude => &*CLAUDE,
        Client::Codex => &*CODEX,
    };
    let mut uses = Uses::default();
    let mut blocks = Blocks::open(path, size)?;
    while let Some(block) = blocks.next(BLOCK)? {
        if !FILES.is_match(&block) {
            continue;
        }
        for line in lines(&block).filter(|l| FILES.is_match(l) && marks.is_match(l)) {
            let Ok(row) = serde_json::from_slice::<Value>(line) else { continue };
            match client {
                Client::Claude => claude(&mut uses, &row),
                Client::Codex => codex(&mut uses, &row),
            }
        }
    }
    Ok(uses.done())
}
fn when(row: &Value) -> i64 {
    row.get("timestamp").and_then(Value::as_str).and_then(lenient::iso).unwrap_or(0)
}
fn claude(uses: &mut Uses, row: &Value) {
    uses.at = when(row);
    uses.dir = text(row, "cwd").to_owned();
    uses.session = text(row, "sessionId").to_owned();
    uses.add(text(row, "attributionSkill"), true);
    let Some(content) = row.get("message").and_then(|m| m.get("content")) else { return };
    let user = text(row, "type") == "user";
    if let (true, Some(said)) = (user, content.as_str()) {
        slash(uses, said);
    }
    for part in content.as_array().into_iter().flatten() {
        match text(part, "type") {
            "text" if user => slash(uses, text(part, "text")),
            "tool_use" if !user => {
                if let Some(input) = part.get("input") {
                    tool(uses, text(part, "name"), input);
                }
            }
            _ => {}
        }
    }
}
/// The client writes typed commands at the start of a message. Quoted ones come later.
fn slash(uses: &mut Uses, said: &str) {
    if !said.trim_start().starts_with("<command-") {
        return;
    }
    let name = said.split_once("<command-name>").and_then(|(_, rest)| rest.split_once('<'));
    if let Some((name, _)) = name {
        uses.add(name.trim().trim_start_matches('/'), true);
    }
}
fn codex(uses: &mut Uses, row: &Value) {
    static LOADED: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^\s*<skill>\s*<name>([^<]{1,128})</name>").unwrap());
    let Some(p) = row.get("payload") else { return };
    uses.at = when(row);
    match (text(row, "type"), text(p, "type")) {
        ("session_meta", _) => {
            // A forked log repeats the header of the session it came from.
            if uses.session.is_empty() {
                uses.session = text(p, "id").to_owned();
                uses.dir = text(p, "cwd").to_owned();
            }
        }
        ("turn_context", _) => {
            if !text(p, "cwd").is_empty() {
                uses.dir = text(p, "cwd").to_owned();
            }
        }
        ("response_item", "message") if text(p, "role") == "user" => {
            for part in p.get("content").and_then(Value::as_array).into_iter().flatten() {
                if let Some(found) = LOADED.captures(text(part, "text")) {
                    uses.add(found[1].trim(), true);
                }
            }
        }
        ("response_item", "custom_tool_call") => command(uses, text(p, "input")),
        ("response_item", "function_call") => {
            match serde_json::from_str::<Value>(text(p, "arguments")) {
                Ok(input) => tool(uses, text(p, "name"), &input),
                Err(_) => command(uses, text(p, "arguments")),
            }
        }
        ("response_item", "local_shell_call") => {
            if let Some(action) = p.get("action") {
                tool(uses, "shell", action);
            }
        }
        _ => {}
    }
}
fn tool(uses: &mut Uses, name: &str, input: &Value) {
    if name.eq_ignore_ascii_case("skill") {
        let keys = ["skill", "name", "command"];
        let name = keys.iter().map(|k| text(input, k)).find(|v| !v.is_empty());
        return uses.add(name.unwrap_or_default().trim_start_matches('/'), true);
    }
    for key in ["command", "cmd", "script"] {
        match input.get(key) {
            Some(Value::String(line)) => command(uses, line),
            Some(Value::Array(words)) => {
                let words: Vec<_> = words.iter().filter_map(Value::as_str).collect();
                command(uses, &words.join(" "));
            }
            _ => {}
        }
    }
    let reads = name.eq_ignore_ascii_case("read");
    for key in ["file_path", "filePath", "path"] {
        for (skill, _, _) in files(text(input, key)) {
            uses.add(&skill, reads);
        }
    }
}
/// Every path into a skill folder: its name, where the path starts, and the file in it.
fn files(line: &str) -> Vec<(String, usize, String)> {
    static PATH: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r#"(?:^|[\\/])skills?[\\/]+(?:synced[\\/]+[\w-]+[\\/]+|\.system[\\/]+)?([\w.:-]{1,64})[\\/]+([^\s'"`,;|&<>()]*)"#,
        )
        .unwrap()
    });
    static BARE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?:^|[\\/\s'\x22])([\w.:-]{1,64})[\\/]+(SKILL\.md)").unwrap()
    });
    let mut out: Vec<(String, usize, String)> = Vec::new();
    for find in [&*PATH, &*BARE] {
        for m in find.captures_iter(line) {
            let (name, file) = (m[1].to_owned(), m[2].to_owned());
            let start = m.get(0).map_or(0, |m| m.start());
            // The second pattern also finds what the first one did.
            let end = m.get(2).map_or(0, |m| m.end());
            if !out.iter().any(|(n, at, _)| *n == name && *at <= start && end - at < 512) {
                out.push((name, start, file));
            }
        }
    }
    out
}
fn command(uses: &mut Uses, line: &str) {
    static READS: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?i)(?:^|[\s\x22'`(/\\])(?:cat|head|tail|sed|awk|less|more|bat|nl|gc|get-content|(?:python3?|node|bash|sh|zsh|pwsh|powershell|bun|deno|tsx|npx|uv|uvx|ruby|perl|php)(?:\.exe)?)\s|(?:^|[\s\x22'`(])type\s+[^\s:]",
        )
        .unwrap()
    });
    static CHANGES: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(
            r"(?i)>|(?:^|[\s\x22'`(])(?:rm|mv|cp|git|touch|mkdir|chmod|ln|tee|del|copy|move|rsync|npx\s+skills|(?:set|add|clear)-content|(?:remove|copy|move|new|rename)-item|prettier)\s|\ssed?\s+-i|\s-i(?:nplace)?\s",
        )
        .unwrap()
    });
    static RUNS: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)\.(?:py|js|mjs|cjs|ts|sh|bash|ps1|rb|pl|php)$").unwrap());
    static FREEHAND: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?:^|[\s;&|(\x22'`])freehand\s+skill\s+[\x22']?([\w.:-]{1,64})").unwrap()
    });
    let line = plain(line);
    for m in FREEHAND.captures_iter(&line) {
        uses.add(&m[1], true);
    }
    for (skill, at, file) in files(&line) {
        let start = line[..at].rfind([';', '|', '&', '\n']).map_or(0, |i| i + 1);
        let before = format!("{} ", &line[start..at]);
        // The program itself can be the script of the skill.
        let direct = RUNS.is_match(&file) && !before.trim().contains(char::is_whitespace);
        let used = !CHANGES.is_match(&before) && (direct || READS.is_match(&before));
        uses.add(&skill, used);
    }
}
/// Scripts sent as code hold escaped line breaks. A path keeps its backslashes.
fn plain(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        match (c, chars.peek()) {
            ('\\', Some('\\')) => {
                chars.next();
                out.push('\\');
            }
            ('\\', Some('n')) if !out.ends_with(|c: char| c.is_alphanumeric()) => {
                chars.next();
                out.push('\n');
            }
            _ => out.push(c),
        }
    }
    out
}

/// OpenCode keeps everything in one database, so its answer is never cached.
pub fn opencode(path: &Path) -> rusqlite::Result<(Vec<Use>, usize, i64)> {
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
                open_part(&mut uses, &data);
                for p in data.get("content").and_then(Value::as_array).into_iter().flatten() {
                    open_part(&mut uses, p);
                }
            }
        }
        let created = format!("SELECT min(time_created) FROM {sessions}");
        let first = db.query_row(&created, [], |r| r.get::<_, Option<i64>>(0)).ok().flatten();
        oldest = oldest.min(first.unwrap_or(i64::MAX));
    }
    Ok((uses.done(), count, if oldest == i64::MAX { 0 } else { oldest }))
}
fn open_part(uses: &mut Uses, p: &Value) {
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
/// When a log was last written. Clients delete old logs, so this shows how far back they go.
pub fn written(path: &Path) -> i64 {
    let time =
        std::fs::metadata(path).and_then(|m| m.modified()).unwrap_or_else(|_| SystemTime::now());
    time.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn found(lines: &[Value], client: Client) -> Vec<(String, bool)> {
        let mut uses = Uses::default();
        for l in lines {
            match client {
                Client::Claude => claude(&mut uses, l),
                Client::Codex => codex(&mut uses, l),
            }
        }
        uses.done().into_iter().map(|u| (u.skill, u.used)).collect()
    }
    fn run(line: &str) -> Vec<(String, bool)> {
        let mut uses = Uses { session: "s".into(), ..Default::default() };
        command(&mut uses, line);
        uses.done().into_iter().map(|u| (u.skill, u.used)).collect()
    }
    fn claude_row(kind: &str, content: Value) -> Value {
        serde_json::json!({"type":kind,"cwd":"/r","sessionId":"s","timestamp":"2026-01-02T03:04:05Z",
            "message":{"role":kind,"content":content}})
    }
    #[test]
    fn commands_that_read_or_run_a_skill_count_as_use() {
        for line in [
            "cat .claude/skills/ui/SKILL.md",
            "cd /r && sed -n 1,20p .claude/skills/ui/SKILL.md; ls",
            "Get-Content -Raw .agents\\skills\\ui\\SKILL.md",
            "python3 .claude/skills/ui/scripts/check.py --all",
            "./.claude/skills/ui/scripts/check.sh",
            "await run({cmd:\"Get-Content .agents\\\\skills\\\\ui\\\\SKILL.md\"})",
            "const r = `rg --files\\n Get-Content .agents/skills/ui/SKILL.md`",
            "type .claude\\skills\\ui\\SKILL.md",
            "cat ui/SKILL.md",
            "freehand skill ui",
        ] {
            assert_eq!(run(line), [("ui".to_owned(), true)], "{line}");
        }
    }
    #[test]
    fn mentions_and_changes_are_not_use() {
        for line in [
            "ls .claude/skills/ui/",
            "git add -- .claude/skills/ui/SKILL.md",
            "cat > .claude/skills/ui/SKILL.md <<EOF",
            "sed -i s/a/b/ .claude/skills/ui/SKILL.md",
            "rm -rf .claude/skills/ui/",
            "rg name .claude/skills/ui/SKILL.md",
        ] {
            assert_eq!(run(line), [("ui".to_owned(), false)], "{line}");
        }
        assert!(run("ls .claude/skills").is_empty());
    }
    #[test]
    fn several_skills_in_one_command_are_all_found() {
        let line = "Get-Content -Raw .agents/skills/a/SKILL.md, .agents/skills/b/SKILL.md";
        assert_eq!(run(line), [("a".to_owned(), true), ("b".to_owned(), true)]);
    }
    #[test]
    fn claude_rows() {
        let rows = [
            claude_row(
                "assistant",
                serde_json::json!([{"type":"tool_use","name":"Skill","input":{"skill":"pdf"}}]),
            ),
            claude_row(
                "assistant",
                serde_json::json!([{"type":"tool_use","name":"Edit","input":{"file_path":"C:\\r\\.claude\\skills\\edited\\SKILL.md"}}]),
            ),
            claude_row(
                "assistant",
                serde_json::json!([{"type":"tool_use","name":"Read","input":{"file_path":"/r/.claude/skills/read/notes/a.md"}}]),
            ),
            claude_row(
                "user",
                serde_json::json!(
                    "<command-message>x</command-message>\n<command-name>/typed</command-name>"
                ),
            ),
            claude_row("user", serde_json::json!("I saw <command-name>/quoted</command-name>")),
            claude_row(
                "user",
                serde_json::json!([{"type":"tool_result","content":"cat .claude/skills/output/SKILL.md"}]),
            ),
        ];
        let want = [("edited", false), ("pdf", true), ("read", true), ("typed", true)];
        assert_eq!(found(&rows, Client::Claude), want.map(|(n, u)| (n.to_owned(), u)));
        let mut row = claude_row("assistant", serde_json::json!([]));
        row["attributionSkill"] = "docs:write".into();
        assert_eq!(found(&[row], Client::Claude), [("docs:write".to_owned(), true)]);
    }
    #[test]
    fn codex_rows() {
        let row = |kind: &str, payload: Value| serde_json::json!({"type":kind,"timestamp":"2026-01-02T03:04:05Z","payload":payload});
        let rows = [
            row("session_meta", serde_json::json!({"id":"one","cwd":"/r"})),
            row("session_meta", serde_json::json!({"id":"parent","cwd":"/other"})),
            row(
                "response_item",
                serde_json::json!({"type":"message","role":"developer","content":[{"type":"input_text","text":"<skill>\n<name>listed</name>"}]}),
            ),
            row(
                "response_item",
                serde_json::json!({"type":"message","role":"user","content":[{"type":"input_text","text":"<skill>\n<name>loaded</name>\n<path>x</path>"}]}),
            ),
            row(
                "response_item",
                serde_json::json!({"type":"function_call","name":"shell","arguments":"{\"command\":[\"bash\",\"-lc\",\"cat .agents/skills/called/SKILL.md\"]}"}),
            ),
            row(
                "response_item",
                serde_json::json!({"type":"custom_tool_call_output","output":"cat .agents/skills/output/SKILL.md"}),
            ),
        ];
        assert_eq!(
            found(&rows, Client::Codex),
            [("called".to_owned(), true), ("loaded".to_owned(), true)]
        );
        let mut uses = Uses::default();
        rows.iter().for_each(|r| codex(&mut uses, r));
        assert!(uses.done().iter().all(|u| u.session == "one" && u.dir == "/r" && u.at > 0));
    }
    #[test]
    fn a_later_mention_does_not_refresh_a_use() {
        let mut uses = Uses { session: "s".into(), at: 5, ..Default::default() };
        uses.add("ui", true);
        uses.at = 9;
        uses.add("ui", false);
        assert_eq!(uses.done()[0].at, 5);
    }
}
