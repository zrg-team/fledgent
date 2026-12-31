//! Notes as files: one for each, with a head that says what it is about, and a list of all of them.
use crate::{
    change::Want,
    files::File,
    index,
    model::{How, Item, Kind, Listed},
    note::{quoted, simple, Note},
    places::ALL,
    state::id_of,
    text::{alike, below, headed, lead, plain, same, title_of},
};
use chrono::DateTime;
use fledgent_clients::Client;
use rayon::prelude::*;
use std::{collections::HashSet, path::Path};

/// The list of the notes in a folder.
pub const LIST: &str = "MEMORY.md";
/// The line in the head of a note with the words that somebody may look for.
const SEARCH: &str = "search";
/// More of them would be another text.
const WORDS: usize = 600;

fn stem(name: &Path) -> String {
    name.with_extension("").to_string_lossy().replace('\\', "/")
}
/// When a note says that its text was changed. The time of its file also changes when it is copied.
fn changed(note: &Note) -> Option<i64> {
    let text = note.get("modified")?;
    // Some only name the day.
    let all = [text.clone(), text + "T00:00:00Z"];
    let at = all.iter().find_map(|t| DateTime::parse_from_rfc3339(t).ok())?;
    Some(at.timestamp_millis())
}
/// What a note says.
fn body(note: &Note) -> Option<String> {
    if note.body.is_empty() {
        note.get("description")
    } else {
        Some(note.body.clone())
    }
}
/// One note as its file says it. The list of the folder knows a better title.
fn read(text: &str, at: i64, name: String, mut item: Item) -> Option<(Item, Note, String)> {
    let note = Note::read(text);
    item.name = name;
    item.at = at;
    item.about = note.get("description");
    item.search = note.has_head().then(|| note.list(SEARCH).join(", ").into());
    item.session = note.get("originSessionId");
    let by = note.get("by");
    item.mine = by.as_deref() == Some("user");
    item.from = by.as_deref().and_then(Client::of);
    let own = body(&note)?;
    item.head.about = item.about.clone().filter(|a| *a != own);
    item.head.title = note.get("title");
    item.kind = note.kind().unwrap_or_default();
    item.title = note.get("title").unwrap_or_else(|| {
        // A text that was only written here starts with its title.
        if item.mine || !note.has_head() {
            lead(&own, 90)
        } else {
            title_of(&item.name)
        }
    });
    item.gist.changed = changed(&note);
    item.gist.bytes = text.len() as u64;
    Some((item, note, own))
}
/// Whose notes these are, and for whom.
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct Whose {
    /// The client that keeps them. None when Fledgent does.
    pub client: Option<Client>,
    /// The sub-agent that keeps them.
    pub by: Option<String>,
    pub place: String,
    /// Every client of the project reads them.
    pub all: bool,
    /// All member folders in a project share one text cache.
    pub team: bool,
}
/// The notes in one folder, without their texts, and the list of them. `texts` are those of the files.
pub fn list(
    dir: &Path,
    files: &[File],
    texts: Vec<Option<String>>,
    own: &Whose,
) -> (Vec<Item>, String) {
    let how = if own.by.is_some() { How::Helper } else { How::Note };
    let first = own.client.unwrap_or(Client::ALL[0]);
    let is_note = how == How::Note;
    let clients = if own.all && is_note { Client::ALL } else { &[first] };
    let blank = |name: &Path| {
        let mut item = Item::new(how, clients, dir.join(name), &own.place);
        item.by = own.by.clone();
        item
    };
    let done = |mut item: Item, text: &str| {
        if is_note {
            item.from = item.from.or(own.client);
        }
        item.id = id_of(how, &item.path, "");
        item.grasp(text);
        item
    };
    let mut list = String::new();
    let mut notes = Vec::with_capacity(files.len());
    let mut at = 0;
    for (file, text) in files.iter().zip(texts) {
        match text {
            Some(text) if file.name == Path::new(LIST) => (list, at) = (text, file.at),
            Some(text) => notes.push((file, text)),
            None => {}
        }
    }
    let pointers = index::pointers(&list);
    let note = |(file, text): (&File, String)| {
        let (mut item, note, body) = read(&text, file.at, stem(&file.name), blank(&file.name))?;
        if own.team {
            let (id, file) = item.name.split_once('/')?;
            if !crate::team::valid_id(id)
                || file.contains('/')
                || file.eq_ignore_ascii_case("MEMORY")
            {
                return None;
            }
            item.member = Some(id.to_owned());
            item.name = file.to_owned();
            item.gist.listed = Listed::Start;
            return Some(done(item, &body));
        }
        let own = body;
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
        item.gist.listed = listed(&pointers, &item.name);
        Some(done(item, &own))
    };
    let mut out: Vec<Item> = notes.into_par_iter().filter_map(note).collect();
    // Before there were single notes, everything was written into the list itself.
    let facts = index::facts(&list);
    if !facts.is_empty() {
        let mut item = blank(Path::new(LIST));
        item.name = "MEMORY".into();
        // A heading that only says that these are memories is no title.
        let head = headed(&facts).map(|(head, _)| head);
        let dull = head.filter(|h| {
            let h = h.to_lowercase();
            ["memory", "memories", "notes"].iter().any(|w| h.trim_end_matches(".md").ends_with(w))
        });
        item.title = lead(dull.as_deref().map_or(&facts, |h| below(&facts, h)), 90);
        item.at = at;
        item.gist.changed = changed(&Note::read(&list));
        item.gist.bytes = list.len() as u64;
        item.gist.listed = listed(&pointers, &item.name);
        out.push(done(item, &facts));
    }
    (out, list)
}
/// Whether a list leads to the note with this name.
pub fn listed(pointers: &[index::Pointer], name: &str) -> Listed {
    let own = pointers.iter().filter(|p| alike(name, &p.name));
    own.map(|p| if p.read { Listed::Start } else { Listed::Later }).max().unwrap_or_default()
}
/// The text of a note, or of what stands in the list itself, from what its file says.
pub fn said(item: &Item, file: &str) -> String {
    if item.in_list() && item.path.ends_with(LIST) {
        index::facts(file)
    } else {
        body(&Note::read(file)).unwrap_or_default()
    }
}
/// A rule for all projects, in a file of its own somewhere below this folder.
pub fn rule(text: &str, at: i64, client: Client, path: &Path, dir: &Path) -> Option<Item> {
    let blank = Item::new(How::Rule, &[client], path.to_owned(), ALL);
    let name = stem(path.strip_prefix(dir).unwrap_or(path));
    let (mut item, note, own) = read(text, at, name, blank)?;
    if note.get("type").is_none() {
        item.kind = Kind::Feedback;
    }
    // The first heading of a rule says what it is about.
    let head = own.lines().find_map(|l| l.strip_prefix("# "));
    if let (false, Some(head)) = (item.mine, head) {
        item.title = head.trim().to_owned();
    }
    item.paths = note.list("paths");
    item.text = Some(own);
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
/// Search words as they are kept: each one once, with commas between them.
pub fn searched(words: &str) -> String {
    let mut seen = HashSet::new();
    let mut out = String::new();
    for word in words.split([',', ';', '\n']) {
        let word = word.split_whitespace().collect::<Vec<_>>().join(" ");
        let long = out.chars().count() + word.chars().count() + 2 > WORDS;
        if word.is_empty() || long || !seen.insert(plain(&word)) {
            continue;
        }
        if !out.is_empty() {
            out += ", ";
        }
        out += &word;
    }
    out
}
/// A new note, in the form that its client writes itself.
pub fn compose(name: &str, want: &Want, by: &Writer, when: &str) -> String {
    let title = want.title.map(|t| format!("title: {}\n", quoted(t))).unwrap_or_default();
    let search = want.search.filter(|words| !words.is_empty());
    let search = search.map(|words| format!("{SEARCH}: {}\n", simple(words))).unwrap_or_default();
    format!(
        "---\nname: {name}\ndescription: {}\n{title}{search}metadata:\n  node_type: memory\n  type: {}\n{}\n  modified: {when}\n---\n\n{}\n",
        quoted(&lead(want.text, 150)),
        want.kind.name(),
        by.lines(),
        want.text.trim(),
    )
}
/// The words that a search finds this note by, too.
pub fn words_of(text: &str) -> String {
    Note::read(text).list(SEARCH).join(", ")
}
/// The same note with other search words. One without a head has no place for them.
pub fn found_by(old: &str, words: &str) -> String {
    let note = Note::read(old);
    if !note.has_head() || note.list(SEARCH).join(", ") == words {
        return old.to_owned();
    }
    let new = Some(simple(words)).filter(|_| !words.is_empty());
    note.only(old, SEARCH, new.as_deref())
}
fn set_search(note: &mut Note, words: &str) {
    match words.is_empty() {
        true => note.drop(SEARCH),
        false => note.set(SEARCH, &simple(words), None),
    }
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
pub fn change(old: &str, want: &Want, title: Option<&str>, when: &str) -> String {
    let (kind, text) = (want.kind, want.text);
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
    if let Some(words) = want.search {
        set_search(&mut note, words);
    }
    note.set("modified", when, Some("metadata"));
    note.body = text.trim().to_owned();
    note.write()
}
