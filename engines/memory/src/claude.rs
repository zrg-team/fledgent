//! Claude Code: a folder of notes for each project, rules for all of them, and notes of sub-agents.
use crate::{
    files::{folders, markdown, Files, Stamp},
    index,
    model::{Client, How, Item, Kind, Where},
    note::{quoted, Note},
    text::{alike, below, folder_name, headed, lead, same, title_of},
};
use std::path::{Path, PathBuf};

/// Longer names of folders are cut, and get an ending that only the client knows.
const NAME: usize = 200;
/// The rules that the user adds here are in a folder of their own.
pub const RULES: &str = "memory";

/// A folder with notes, and its name in `~/.claude/projects`.
pub struct Notes {
    pub dir: PathBuf,
    pub name: String,
}
pub fn notes(at: &Where) -> Vec<Notes> {
    let all = folders(&at.claude.join("projects"), true).into_iter().filter_map(|d| {
        let name = d.file_name()?.to_string_lossy().into_owned();
        Some(Notes { dir: d.join("memory"), name })
    });
    all.filter(|n| n.dir.is_dir()).collect()
}
/// Where the notes about a project are or will be. None when only the client can tell.
pub fn dir_of(at: &Where, base: &str) -> Option<PathBuf> {
    let name = folder_name(base);
    let projects = at.claude.join("projects");
    if name.len() <= NAME {
        return Some(projects.join(name).join("memory"));
    }
    let long = |d: &PathBuf| {
        let own = d.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        own.get(..NAME).is_some_and(|head| alike(head, &name[..NAME]))
    };
    folders(&projects, true).into_iter().find(long).map(|d| d.join("memory"))
}
pub fn rules(at: &Where) -> Vec<(PathBuf, Stamp)> {
    markdown(&at.claude.join("rules"), true, 4)
}
/// The notes of sub-agents in a `.claude` folder, with their names.
pub fn helpers(dir: &Path, links: bool) -> Vec<(String, PathBuf)> {
    let all = ["agent-memory", "agent-memory-local"].into_iter();
    let all = all.flat_map(|name| folders(&dir.join(name), links));
    all.filter_map(|d| Some((d.file_name()?.to_string_lossy().into_owned(), d))).collect()
}
fn stem(path: &Path, dir: &Path) -> String {
    let below = path.strip_prefix(dir).unwrap_or(path).with_extension("");
    below.to_string_lossy().replace('\\', "/")
}
/// One note as a file says it. The list of the folder knows a better title.
fn read(files: &Files, path: &Path, dir: &Path, how: How, place: &str) -> Option<(Item, Note)> {
    let file = files.get(path)?;
    let note = Note::read(&file.text);
    let mut item = Item::new(how, Client::Claude, path.to_owned(), place);
    item.name = stem(path, dir);
    item.at = file.at;
    item.about = note.get("description");
    item.session = note.get("originSessionId");
    item.mine = note.get("by").as_deref() == Some("user");
    item.text = if note.body.is_empty() { item.about.clone()? } else { note.body.clone() };
    item.head.about = item.about.clone().filter(|a| *a != item.text);
    item.head.title = note.get("title");
    item.kind = note.kind().unwrap_or_default();
    item.title = note.get("title").unwrap_or_else(|| {
        // A text that was only written here starts with its title.
        if item.mine || !note.has_head() {
            lead(&item.text, 90)
        } else {
            title_of(&item.name)
        }
    });
    Some((item, note))
}
/// The notes of one folder. `by` is the sub-agent that keeps them.
pub fn list(
    files: &Files,
    dir: &Path,
    paths: &[(PathBuf, Stamp)],
    place: &str,
    by: Option<&str>,
) -> Vec<Item> {
    let head = dir.join("MEMORY.md");
    let how = if by.is_some() { How::Helper } else { How::Note };
    let pointers = index::pointers(files.text(&head));
    let mut out = Vec::new();
    for path in paths.iter().map(|(p, _)| p).filter(|p| **p != head) {
        let Some((mut item, note)) = read(files, path, dir, how, place) else { continue };
        let own = note.get("name");
        let named = |p: &&index::Pointer| {
            alike(&p.name, &item.name) || own.as_deref().is_some_and(|n| alike(&p.name, n))
        };
        if let Some(title) = pointers.iter().filter(named).find_map(|p| p.title.clone()) {
            item.title = title;
        }
        if let Some(own) = pointers.iter().filter(named).find(|p| p.alone) {
            // A line that only repeats what the note is about goes on doing so.
            let twice = item.head.about.as_ref().is_some_and(|a| same(a) == same(&own.hook));
            item.head.line = Some(own.hook.clone()).filter(|h| !h.is_empty() && !twice);
            item.head.title = own.title.clone().or(item.head.title.take());
        }
        item.by = by.map(str::to_owned);
        out.push(item);
    }
    // Before there were single notes, everything was written into the list itself.
    let facts = index::facts(files.text(&head));
    if let (false, Some(file)) = (facts.is_empty(), files.get(&head)) {
        let mut item = Item::new(how, Client::Claude, head, place);
        item.name = "MEMORY".into();
        // A heading that only says that these are memories is no title.
        let head = headed(&facts).map(|(head, _)| head);
        let dull = head.filter(|h| {
            let h = h.to_lowercase();
            ["memory", "memories", "notes"].iter().any(|w| h.trim_end_matches(".md").ends_with(w))
        });
        item.title = lead(dull.as_deref().map_or(&facts, |h| below(&facts, h)), 90);
        item.at = file.at;
        item.text = facts;
        item.by = by.map(str::to_owned);
        out.push(item);
    }
    out
}
pub fn rule(files: &Files, path: &Path, dir: &Path, place: &str) -> Option<Item> {
    let (mut item, note) = read(files, path, dir, How::Rule, place)?;
    if note.get("type").is_none() {
        item.kind = Kind::Feedback;
    }
    // The first heading of a rule says what it is about.
    let head = item.text.lines().find_map(|l| l.strip_prefix("# "));
    if let (false, Some(head)) = (item.mine, head) {
        item.title = head.trim().to_owned();
    }
    item.paths = note.list("paths");
    Some(item)
}
/// A new note, in the form that Claude Code writes itself.
pub fn compose(name: &str, kind: Kind, title: Option<&str>, text: &str, when: &str) -> String {
    let title = title.map(|t| format!("title: {}\n", quoted(t))).unwrap_or_default();
    format!(
        "---\nname: {name}\ndescription: {}\n{title}metadata:\n  node_type: memory\n  type: {}\n  by: user\n  modified: {when}\n---\n\n{}\n",
        quoted(&lead(text, 150)),
        kind.name(),
        text.trim(),
    )
}
/// The same note, better. Only what is given changes.
pub fn better(
    old: &str,
    about: Option<&str>,
    title: Option<&str>,
    text: &str,
    when: &str,
) -> String {
    let mut note = Note::read(old);
    let new = |key: &str, value: Option<&str>| {
        value.filter(|v| note.get(key).is_some_and(|o| o != *v)).map(str::to_owned)
    };
    let (about, title) = (new("description", about), new("title", title));
    if about.is_none() && title.is_none() && note.body == text.trim() {
        return old.to_owned();
    }
    if let Some(about) = about {
        note.set("description", &quoted(&about), None);
    }
    if let Some(title) = title {
        note.set("title", &quoted(&title), None);
    }
    if note.has_head() {
        note.set("modified", when, Some("metadata"));
    }
    note.body = text.trim().to_owned();
    note.write()
}
/// The same note with another text. What it says about itself follows, when its start changed.
pub fn change(old: &str, kind: Kind, title: Option<&str>, text: &str, when: &str) -> String {
    let mut note = Note::read(old);
    if !note.has_head() {
        note.body = text.trim().to_owned();
        return note.write();
    }
    let first = |t: &str| t.trim().split("\n\n").next().unwrap_or_default().trim().to_owned();
    if first(&note.body) != first(text) || note.get("description").is_none() {
        note.set("description", &quoted(&lead(text, 150)), None);
    }
    if note.kind() != Some(kind) {
        note.set("type", kind.name(), Some("metadata"));
    }
    if let Some(title) = title {
        note.set("title", &quoted(title), None);
    }
    note.set("modified", when, Some("metadata"));
    note.body = text.trim().to_owned();
    note.write()
}
