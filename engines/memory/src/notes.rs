//! Notes as files: one for each, with a head that says what it is about, and a list of all of them.
use crate::{
    clients::Notes,
    files::Files,
    index,
    model::{How, Item, Kind},
    note::{quoted, Note},
    places::ALL,
    text::{alike, below, headed, lead, same, title_of},
};
use fledgent_clients::Client;
use std::path::Path;

fn stem(path: &Path, dir: &Path) -> String {
    let below = path.strip_prefix(dir).unwrap_or(path).with_extension("");
    below.to_string_lossy().replace('\\', "/")
}
/// One note as a file says it. The list of the folder knows a better title.
fn read(files: &Files, dir: &Path, mut item: Item) -> Option<(Item, Note)> {
    let file = files.get(&item.path)?;
    let note = Note::read(&file.text);
    item.name = stem(&item.path, dir);
    item.at = file.at;
    item.about = note.get("description");
    item.session = note.get("originSessionId");
    let by = note.get("by");
    item.mine = by.as_deref() == Some("user");
    item.from = by.as_deref().and_then(Client::of);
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
/// The notes in one folder.
pub fn list(files: &Files, client: Client, own: &Notes) -> Vec<Item> {
    let dir = &own.dir;
    let head = dir.join("MEMORY.md");
    let how = if own.by.is_some() { How::Helper } else { How::Note };
    let blank = |path: &Path| Item::new(how, &[client], path.to_owned(), &own.place);
    let pointers = index::pointers(files.text(&head));
    let mut out = Vec::new();
    for path in own.files.iter().map(|(p, _)| p).filter(|p| **p != head) {
        let Some((mut item, note)) = read(files, dir, blank(path)) else { continue };
        let name = note.get("name");
        let named = |p: &&index::Pointer| {
            alike(&p.name, &item.name) || name.as_deref().is_some_and(|n| alike(&p.name, n))
        };
        if let Some(title) = pointers.iter().filter(named).find_map(|p| p.title.clone()) {
            item.title = title;
        }
        if let Some(line) = pointers.iter().filter(named).find(|p| p.alone) {
            // A line that only repeats what the note is about goes on doing so.
            let twice = item.head.about.as_ref().is_some_and(|a| same(a) == same(&line.hook));
            item.head.line = Some(line.hook.clone()).filter(|h| !h.is_empty() && !twice);
            item.head.title = line.title.clone().or(item.head.title.take());
        }
        item.by = own.by.clone();
        out.push(item);
    }
    // Before there were single notes, everything was written into the list itself.
    let facts = index::facts(files.text(&head));
    if let (false, Some(file)) = (facts.is_empty(), files.get(&head)) {
        let mut item = blank(&head);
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
        item.by = own.by.clone();
        out.push(item);
    }
    out
}
/// A rule for all projects, in a file of its own somewhere below this folder.
pub fn rule(files: &Files, client: Client, path: &Path, dir: &Path) -> Option<Item> {
    let blank = Item::new(How::Rule, &[client], path.to_owned(), ALL);
    let (mut item, note) = read(files, dir, blank)?;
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
/// Who writes a note. Without a client it is the user.
#[derive(Default)]
pub struct Writer {
    pub client: Option<Client>,
    pub session: Option<String>,
}
impl Writer {
    fn lines(&self) -> String {
        let by = self.client.map_or("user", Client::name);
        let fine = |s: &&String| {
            !s.is_empty() && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        };
        let session = self.session.as_ref().filter(fine);
        let session = session.map(|s| format!("\n  originSessionId: {s}")).unwrap_or_default();
        format!("  by: {by}{session}")
    }
}
/// A new note, in the form that its client writes itself.
pub fn compose(
    name: &str,
    kind: Kind,
    title: Option<&str>,
    text: &str,
    by: &Writer,
    when: &str,
) -> String {
    let title = title.map(|t| format!("title: {}\n", quoted(t))).unwrap_or_default();
    format!(
        "---\nname: {name}\ndescription: {}\n{title}metadata:\n  node_type: memory\n  type: {}\n{}\n  modified: {when}\n---\n\n{}\n",
        quoted(&lead(text, 150)),
        kind.name(),
        by.lines(),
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
