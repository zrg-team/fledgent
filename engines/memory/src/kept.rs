//! Earlier versions of what was changed here, so that a change can be taken back.
use crate::{
    block::Entry,
    files,
    model::{Kind, Told},
    text::hash,
};
use fledgent_clients::Client;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs, io,
    path::{Path, PathBuf},
};

const DAYS: i64 = 30;
const MOST: usize = 300;

/// One thing that was changed, as it was before.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "what", rename_all = "lowercase")]
pub enum Back {
    /// A file of its own. `after` names the text that it got, so that nothing newer is lost.
    File {
        path: PathBuf,
        before: Option<String>,
        after: Option<String>,
    },
    /// The same for a file in which only the name of another one was changed. It stays as it is when
    /// it is newer, because that name is right with and without the rest of the change.
    Near {
        path: PathBuf,
        before: String,
        after: String,
    },
    /// The words that a search finds a note by. What the note says can change meanwhile.
    Words {
        path: PathBuf,
        before: String,
        after: String,
    },
    /// The line of a list that leads to a note.
    Line {
        path: PathBuf,
        name: String,
        before: Option<(usize, String)>,
    },
    /// An entry in the part of a file that Fledgent writes.
    Entry {
        path: PathBuf,
        before: Option<Entry>,
        after: Option<Entry>,
    },
    Told {
        before: Option<Told>,
        after: Option<(String, String)>,
    },
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Kept {
    #[serde(skip)]
    pub token: String,
    pub at: i64,
    pub removed: bool,
    pub place: String,
    pub kind: Kind,
    pub title: String,
    pub text: String,
    pub clients: Vec<Client>,
    pub back: Vec<Back>,
}
fn named(token: &str) -> bool {
    !token.is_empty() && token.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-')
}
/// The names of all earlier versions. One never changes, so the same names are the same versions.
pub fn names(dir: &Path) -> Vec<String> {
    let name = |e: fs::DirEntry| {
        let path = e.path();
        path.file_stem()?.to_str().filter(|t| named(t) && t.contains('-')).map(str::to_owned)
    };
    let mut all: Vec<String> =
        fs::read_dir(dir).into_iter().flatten().flatten().filter_map(name).collect();
    all.sort_unstable();
    all
}
pub fn list(dir: &Path) -> Vec<Kept> {
    let read = |token: String| {
        let file = fs::read(dir.join(format!("{token}.json"))).ok()?;
        let mut kept: Kept = serde_json::from_slice(&file).ok()?;
        kept.token = token;
        Some(kept)
    };
    let mut all: Vec<Kept> = names(dir).into_iter().filter_map(read).collect();
    all.sort_by(|a, b| (b.at, &b.token).cmp(&(a.at, &a.token)));
    all
}
/// Keeps one more and forgets the old ones. Its name takes the change back.
pub fn add(dir: &Path, kept: &Kept, all: &[Kept]) -> io::Result<String> {
    let text = serde_json::to_string(kept)?;
    let token = format!("{:x}-{}", kept.at, &hash(&[&text])[..8]);
    files::write(&dir.join(format!("{token}.json")), &text)?;
    let since = kept.at - DAYS * 86_400_000;
    for old in all.iter().skip(MOST).chain(all.iter().filter(|k| k.at < since)) {
        drop(dir, &old.token);
    }
    Ok(token)
}
pub fn drop(dir: &Path, token: &str) {
    if named(token) {
        let _ = fs::remove_file(dir.join(format!("{token}.json")));
    }
}
fn clock(dir: &Path) -> PathBuf {
    dir.join("times.json")
}
/// When an entry was written. Its file has many of them, and only one time.
pub fn times(dir: &Path) -> HashMap<String, i64> {
    let bytes = fs::read(clock(dir)).unwrap_or_default();
    serde_json::from_slice(&bytes).unwrap_or_default()
}
/// Notes the time of an entry. `there` are all that still exist.
pub fn note(dir: &Path, entry: &str, at: i64, there: &[String]) {
    let mut all = times(dir);
    all.retain(|k, _| there.contains(k));
    all.insert(entry.to_owned(), at);
    let _ = files::write(&clock(dir), &serde_json::to_string(&all).unwrap_or_default());
}
