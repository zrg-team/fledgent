//! Which skills each session used, for every folder at once.
//! A use is a call of the skill tool, a slash command, reading the instructions of the
//! skill or running one of its scripts. Any other mention of its files is only "seen".
use crate::clients::own;
use aho_corasick::AhoCorasick;
use fledgent_clients::Client;
use fledgent_scan::{
    lenient,
    read::{lines, Blocks},
};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    io,
    path::Path,
    sync::{LazyLock, OnceLock},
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
    /// Where, by which session and when the skills that are added now were used.
    pub dir: String,
    pub session: String,
    pub at: i64,
}
impl Uses {
    pub fn add(&mut self, skill: &str, used: bool) {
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
pub fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or_default()
}

/// What every log can say about a skill: a path to its files, or a call of its tool.
const SKILL: &[&str] = &["skills/", "skills\\", "SKILL.md", "\"Skill\"", "freehand skill"];
/// The lines of a log that are read. Most of them say nothing about skills.
pub struct Lines {
    kinds: &'static [&'static str],
    signs: &'static [&'static str],
    find: OnceLock<[AhoCorasick; 2]>,
}
impl Lines {
    /// A line has one of `kinds`, and besides something about a skill or one of `signs`.
    pub const fn new(kinds: &'static [&'static str], signs: &'static [&'static str]) -> Self {
        Lines { kinds, signs, find: OnceLock::new() }
    }
    fn get(&self) -> &[AhoCorasick; 2] {
        self.find.get_or_init(|| {
            let about = SKILL.iter().chain(self.signs);
            [AhoCorasick::new(self.kinds).unwrap(), AhoCorasick::new(about).unwrap()]
        })
    }
}
pub fn read(client: Client, path: &Path, size: u64) -> io::Result<Vec<Use>> {
    let own = own(client);
    let mut uses = Uses::default();
    let Some([kinds, about]) = own.lines().map(Lines::get) else { return Ok(vec![]) };
    let mut blocks = Blocks::open(path, size)?;
    while let Some(block) = blocks.next(BLOCK)? {
        if !about.is_match(&block) {
            continue;
        }
        for line in lines(&block).filter(|l| about.is_match(l) && kinds.is_match(l)) {
            if let Ok(row) = serde_json::from_slice::<Value>(line) {
                own.row(&mut uses, &row);
            }
        }
    }
    Ok(uses.done())
}
pub fn when(row: &Value) -> i64 {
    row.get("timestamp").and_then(Value::as_str).and_then(lenient::iso).unwrap_or(0)
}
pub fn tool(uses: &mut Uses, name: &str, input: &Value) {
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
pub fn command(uses: &mut Uses, line: &str) {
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

/// When a log was last written. Clients delete old logs, so this shows how far back they go.
pub fn written(path: &Path) -> i64 {
    let time =
        std::fs::metadata(path).and_then(|m| m.modified()).unwrap_or_else(|_| SystemTime::now());
    time.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    /// The skills in these rows of a log, and whether they were used.
    pub fn found(client: Client, rows: &[Value]) -> Vec<(String, bool)> {
        let mut uses = Uses::default();
        rows.iter().for_each(|row| own(client).row(&mut uses, row));
        uses.done().into_iter().map(|u| (u.skill, u.used)).collect()
    }
    fn run(line: &str) -> Vec<(String, bool)> {
        let mut uses = Uses { session: "s".into(), ..Default::default() };
        command(&mut uses, line);
        uses.done().into_iter().map(|u| (u.skill, u.used)).collect()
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
    fn a_later_mention_does_not_refresh_a_use() {
        let mut uses = Uses { session: "s".into(), at: 5, ..Default::default() };
        uses.add("ui", true);
        uses.at = 9;
        uses.add("ui", false);
        assert_eq!(uses.done()[0].at, 5);
    }
}
