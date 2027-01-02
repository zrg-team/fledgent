//! Codex: one memory for all projects, which it writes itself, and notes that it works in.
use super::{Found, Guide, Look, Own};
use crate::{
    files::{folders, markdown, Files},
    model::{How, Item, Kind, Place, Way, Where},
    note::Note,
    places::{Map, ALL},
    state::Index,
    text::{cut, lead, slug, title_of, words},
    uses::{text, when, Trail},
};
use chrono::{DateTime, Utc};
use fledgent_clients::Client;
use regex::Regex;
use serde::Deserialize;
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    sync::LazyLock,
};

const APPLIES: &str = "Applies to: ";

#[derive(Deserialize)]
struct Set {
    /// `~/.codex`.
    #[serde(rename = "codex")]
    home: PathBuf,
    /// The folder in it with the memory.
    #[serde(rename = "codexDir")]
    dir: PathBuf,
    #[serde(rename = "codexOn")]
    on: bool,
}
impl Set {
    fn summary(&self) -> PathBuf {
        self.dir.join("memory_summary.md")
    }
    /// Notes that it will work in.
    fn later(&self) -> PathBuf {
        self.dir.join("extensions").join("ad_hoc").join("notes")
    }
}
pub struct Codex;
impl Own for Codex {
    fn look(&self) -> Box<dyn Look> {
        Box::new(Known)
    }
    fn keeps(&self, at: &Where) -> Option<(PathBuf, bool)> {
        let own = at.read::<Set>()?;
        Some((own.dir, own.on))
    }
    fn way(&self, index: &Index, place: &Place) -> Option<(Way, PathBuf)> {
        let own = index.at.read::<Set>().filter(|own| own.on && place.folder.is_some())?;
        Some((Way::Later, own.later()))
    }
    /// The first file that says something counts.
    fn guide(&self, at: &Where, files: &Files) -> Option<Guide> {
        let own = at.read::<Set>()?;
        let first = own.home.join("AGENTS.override.md");
        let says = !files.text(&first).trim().is_empty();
        Some(Guide { path: if says { first } else { own.home.join("AGENTS.md") }, lent: false })
    }
    fn later(
        &self,
        folder: Option<&str>,
        kind: Kind,
        title: &str,
        text: &str,
    ) -> Option<(String, String)> {
        Some((name(title, Utc::now()), compose(folder, kind, title, text)))
    }
    fn signs(&self) -> [&'static [&'static str]; 2] {
        [&["_call\""], &["\"session_meta\"", "\"turn_context\""]]
    }
    fn row(&self, trail: &mut Trail, row: &Value) {
        let p = &row["payload"];
        let dir = text(p, "cwd");
        match (text(row, "type"), text(p, "type")) {
            // A log that was forked repeats the header of the session that it came from.
            ("session_meta", _) if trail.session.is_empty() => {
                (trail.session, trail.dir) = (text(p, "id").to_owned(), dir.to_owned());
            }
            ("turn_context", _) if !dir.is_empty() => trail.dir = dir.to_owned(),
            ("response_item", "custom_tool_call") => {
                trail.calls(text(p, "call_id"), when(row), text(p, "name"), &p["input"]);
            }
            ("response_item", "function_call") => {
                let given = text(p, "arguments");
                let input = serde_json::from_str(given).unwrap_or_else(|_| given.into());
                trail.calls(text(p, "call_id"), when(row), text(p, "name"), &input);
            }
            ("response_item", "local_shell_call") => {
                trail.calls(text(p, "call_id"), when(row), "shell", &p["action"]);
            }
            _ => {}
        }
    }
}
struct Known;
impl Look for Known {
    fn find(&mut self, at: &Where, _places: &mut Map) -> Found {
        let Some(own) = at.read::<Set>() else { return Found::default() };
        let one = |path: PathBuf| (path, None);
        let mut files = vec![
            one(own.home.join("AGENTS.override.md")),
            one(own.home.join("AGENTS.md")),
            one(own.summary()),
            one(own.dir.join("MEMORY.md")),
        ];
        files.extend(markdown(&own.dir.join("rollout_summaries"), false, 0));
        files.extend(markdown(&own.later(), false, 0));
        files.extend(
            folders(&own.dir.join("skills"), false).iter().map(|d| one(d.join("SKILL.md"))),
        );
        Found { files, ..Default::default() }
    }
    fn list(&self, at: &Where, _found: &Found, files: &Files, places: &mut Map) -> Vec<Item> {
        at.read::<Set>().map_or(vec![], |own| list(&own, files, |dir| places.of(dir)))
    }
}
fn millis(text: &str) -> Option<i64> {
    DateTime::parse_from_rfc3339(text.trim()).ok().map(|t| t.timestamp_millis())
}
/// `place` finds the project of a folder.
fn list(own: &Set, files: &Files, mut place: impl FnMut(Option<&str>) -> String) -> Vec<Item> {
    let new = |how: How, path: PathBuf, place: &str| Item::new(how, &[Client::Codex], path, place);
    let mut out = Vec::new();
    let head = own.summary();
    if let Some(file) = files.get(&head) {
        for (kind, title, text) in profile(&file.text) {
            let mut item = new(How::Profile, head.clone(), ALL);
            (item.kind, item.title, item.text, item.at) = (kind, title, Some(text), file.at);
            out.push(item);
        }
    }
    let book = own.dir.join("MEMORY.md");
    if let Some(file) = files.get(&book) {
        for g in handbook(&file.text) {
            let mut item = new(How::Handbook, book.clone(), &place(g.cwd.as_deref()));
            (item.title, item.about, item.text) = (g.title, g.scope, Some(g.text));
            item.at = g.at.unwrap_or(file.at);
            out.push(item);
        }
    }
    for (path, _) in markdown(&own.dir.join("rollout_summaries"), false, 0) {
        let Some(file) = files.get(&path) else { continue };
        let r = recap(&file.text);
        let mut item = new(How::Recap, path, &place(r.cwd.as_deref()));
        item.kind = Kind::Session;
        (item.title, item.text, item.session) = (r.title, Some(r.text), r.thread);
        item.at = r.at.unwrap_or(file.at);
        out.push(item);
    }
    for dir in folders(&own.dir.join("skills"), false) {
        let path = dir.join("SKILL.md");
        let Some(file) = files.get(&path) else { continue };
        let note = Note::read(&file.text);
        let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        let mut item = new(How::Skill, path, ALL);
        item.kind = Kind::Reference;
        item.title = title_of(&note.get("name").unwrap_or(name));
        item.about = note.get("description");
        (item.text, item.at) = (Some(note.body), file.at);
        out.push(item);
    }
    let worked = files.get(&head).map_or(0, |f| f.at);
    for (path, _) in markdown(&own.later(), false, 0) {
        let Some(file) = files.get(&path) else { continue };
        let n = later(&file.text);
        if n.text.is_empty() {
            continue;
        }
        let mut item = new(How::Later, path, &place(n.folder.as_deref()));
        (item.title, item.text, item.kind) = (n.title, Some(n.text), n.kind);
        (item.at, item.mine, item.waits) = (file.at, true, file.at > worked);
        out.push(item);
    }
    out
}
/// The parts of the summary that are about the user and not about one project.
fn profile(text: &str) -> Vec<(Kind, String, String)> {
    let mut out: Vec<(Kind, String, String)> = Vec::new();
    let mut part: Option<Kind> = None;
    let mut about = String::new();
    for line in text.lines() {
        if let Some(head) = line.strip_prefix("## ") {
            part = match head.trim() {
                "User Profile" => Some(Kind::User),
                "User preferences" => Some(Kind::Feedback),
                "General Tips" => Some(Kind::Reference),
                _ => None,
            };
            continue;
        }
        let Some(kind) = part else { continue };
        if kind == Kind::User {
            about += line;
            about.push('\n');
        } else if let Some(first) = line.strip_prefix("- ").or(line.strip_prefix("* ")) {
            out.push((kind, String::new(), first.trim().to_owned()));
        } else if let (true, Some(last)) =
            (line.starts_with(' ') && !line.trim().is_empty(), out.last_mut())
        {
            last.2 += "\n";
            last.2 += line.strip_prefix("  ").unwrap_or(line.trim_start());
        }
    }
    let about = about.trim();
    if !about.is_empty() {
        out.insert(0, (Kind::User, String::new(), about.to_owned()));
    }
    for item in &mut out {
        item.1 = lead(&item.2, 90);
    }
    out
}
struct Group {
    title: String,
    scope: Option<String>,
    cwd: Option<String>,
    text: String,
    at: Option<i64>,
}
/// The handbook has one part for each kind of work, with the folder that it was about.
fn handbook(text: &str) -> Vec<Group> {
    static WHEN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"updated_at=([^,)\s]+)").unwrap());
    let text = format!("\n{text}");
    let group = |part: &str| {
        let (title, rest) = part.split_once('\n').unwrap_or((part, ""));
        let value = |line: &str, key: &str| {
            line.strip_prefix(key).map(|v| v.trim().to_owned()).filter(|v| !v.is_empty())
        };
        let scope = rest.lines().find_map(|l| value(l, "scope:"));
        let applies = rest.lines().find_map(|l| value(l, "applies_to:"));
        let cwd = applies.and_then(|a| {
            let cwd =
                a.split_once("cwd=")?.1.split(';').next()?.trim().trim_matches('`').to_owned();
            Path::new(&cwd).is_absolute().then_some(cwd)
        });
        let body: Vec<&str> = rest
            .lines()
            .filter(|l| !l.starts_with("scope:") && !l.starts_with("applies_to:"))
            .collect();
        Group {
            title: title.trim().to_owned(),
            scope,
            cwd,
            at: WHEN.captures_iter(rest).filter_map(|c| millis(&c[1])).max(),
            text: body.join("\n").trim().to_owned(),
        }
    };
    text.split("\n# Task Group:").skip(1).map(group).collect()
}
struct Recap {
    title: String,
    text: String,
    cwd: Option<String>,
    thread: Option<String>,
    at: Option<i64>,
}
/// What Codex wrote about one session: a few lines about it, an empty one, and the text.
fn recap(text: &str) -> Recap {
    let text = text.replace('\r', "");
    let named = |l: &str| {
        l.split_once(':').is_some_and(|(k, _)| {
            !k.is_empty() && k.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
        })
    };
    let (head, body) = match text.split_once("\n\n") {
        Some((head, body)) if head.lines().all(named) => (head, body),
        _ => ("", &*text),
    };
    let get = |key: &str| {
        let own = |l: &str| Some(l.strip_prefix(key)?.strip_prefix(':')?.trim().to_owned());
        head.lines().find_map(own).filter(|v| !v.is_empty())
    };
    let body = body.trim();
    let first = body.lines().find_map(|l| l.strip_prefix("# "));
    Recap {
        title: first.map(|t| cut(&words(t), 120)).unwrap_or_else(|| lead(body, 90)),
        text: body.to_owned(),
        cwd: get("cwd"),
        thread: get("thread_id"),
        at: get("updated_at").and_then(|t| millis(&t)),
    }
}
struct Later {
    title: String,
    text: String,
    kind: Kind,
    folder: Option<String>,
}
fn later(text: &str) -> Later {
    let text = text.replace('\r', "");
    let mut rest = text.trim();
    let mut title = None;
    let line = |t: &str| {
        t.split_once('\n').map_or((t.to_owned(), 0), |(a, _)| (a.to_owned(), a.len() + 1))
    };
    if let Some(head) = rest.strip_prefix("# ") {
        title = Some(line(head).0.trim().to_owned());
        rest = head[line(head).0.len()..].trim_start();
    }
    let mut folder = None;
    let mut kind = Kind::Project;
    if let Some(own) = rest.strip_prefix(APPLIES) {
        folder = Some(line(own).0.trim().to_owned());
        rest = own[line(own).0.len()..].trim_start();
    }
    if let Some(own) = rest.strip_prefix("Kind: ") {
        kind = Kind::of(&line(own).0);
        rest = own[line(own).0.len()..].trim_start();
    }
    let text = rest.trim().to_owned();
    Later { title: title.unwrap_or_else(|| lead(&text, 90)), text, kind, folder }
}
/// A note that Codex takes into its memory. The name has to look like this, or it is not read.
fn compose(folder: Option<&str>, kind: Kind, title: &str, text: &str) -> String {
    let folder = folder.map(|f| format!("{APPLIES}{f}\n")).unwrap_or_default();
    format!("# {}\n\n{folder}Kind: {}\n\n{}\n", title.trim(), kind.name(), text.trim())
}
fn name(title: &str, now: DateTime<Utc>) -> String {
    format!("{}-{}.md", now.format("%Y-%m-%dT%H-%M-%S"), slug(title))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_summary_has_facts_about_the_user() {
        let text = "v1\n\n## User Profile\n\nWorks on games.\n\n## User preferences\n\n- Answers in Vietnamese. [Task 1]\n- Uses pnpm\n  and never npm\n\n## General Tips\n- Tests run with `x`\n\n## What's in Memory\n\n### C:\\app\n- no\n";
        let all = profile(text);
        let short: Vec<_> = all.iter().map(|(k, t, _)| (*k, &**t)).collect();
        assert_eq!(
            short,
            [
                (Kind::User, "Works on games"),
                (Kind::Feedback, "Answers in Vietnamese"),
                (Kind::Feedback, "Uses pnpm and never npm"),
                (Kind::Reference, "Tests run with x"),
            ]
        );
        assert_eq!(all[2].2, "Uses pnpm\nand never npm");
    }
    #[test]
    fn the_handbook_is_split_by_its_groups() {
        let dir = if cfg!(windows) { r"C:\app" } else { "/app" };
        let text = format!("# Task Group: Fix the build\nscope: builds of the app\napplies_to: cwd={dir}; reuse_rule=safe\n\n## Task 1: x\n\n### rollout_summary_files\n- a.md (cwd={dir}, updated_at=2026-03-01T10:00:00+00:00, thread_id=1)\n- b.md (cwd={dir}, updated_at=2026-04-01T10:00:00+00:00, thread_id=2)\n\n# Task Group: Writing\nscope: texts\napplies_to: cwd=any; reuse_rule=x\n\nText\n");
        let all = handbook(&text);
        assert_eq!(all.len(), 2);
        assert_eq!(
            (&*all[0].title, all[0].scope.as_deref()),
            ("Fix the build", Some("builds of the app"))
        );
        assert_eq!(all[0].cwd.as_deref(), Some(dir));
        assert_eq!(all[0].at, millis("2026-04-01T10:00:00Z"));
        assert!(all[0].text.starts_with("## Task 1: x"));
        assert_eq!((all[1].cwd.as_deref(), &*all[1].text), (None, "Text"));
    }
    #[test]
    fn a_recap_says_where_and_when() {
        let text = "thread_id: 019c\nupdated_at: 2026-03-01T10:00:00+00:00\nrollout_path: /x/y.jsonl\ncwd: /app\n\n# Moved the page\n\nIt went well.\n";
        let r = recap(text);
        assert_eq!(
            (&*r.title, r.cwd.as_deref(), r.thread.as_deref()),
            ("Moved the page", Some("/app"), Some("019c"))
        );
        assert!(r.at.is_some() && r.text.ends_with("It went well."));
        assert_eq!(recap("Only a text: with a colon.\n\nMore").title, "Only a text: with a colon");
    }
    #[test]
    fn a_note_for_codex_comes_back_as_it_was() {
        let text = compose(Some("/app"), Kind::Feedback, "No npm", "Use pnpm.\n\nAlways.");
        let n = later(&text);
        assert_eq!(
            (&*n.title, &*n.text, n.kind),
            ("No npm", "Use pnpm.\n\nAlways.", Kind::Feedback)
        );
        assert_eq!(n.folder.as_deref(), Some("/app"));
        let n = later("Remember that I like tea.\n");
        assert_eq!((&*n.title, n.folder), ("Remember that I like tea", None));
        let when = DateTime::parse_from_rfc3339("2026-12-29T01:02:03Z").unwrap().to_utc();
        assert_eq!(name("Không dùng npm!", when), "2026-12-29T01-02-03-khong-dung-npm.md");
    }
}
