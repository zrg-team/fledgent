//! What each client remembers, and how something new gets there. What is special about one of them is
//! in its own file, which says it with the trait `Own`. All other code asks there.
use crate::{
    files::{File, Files, Stamp},
    model::{Item, Kind, Place, Way, Where},
    places::Map,
    state::Index,
    uses::{Touch, Trail},
};
use fledgent_clients::Client;
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    sync::Arc,
};

/// Whatever the file of a client leaves out is something that it does not have or cannot do. It is then
/// told by Fledgent what the user adds.
pub trait Own: Sync {
    /// Finds its memories.
    fn look(&self) -> Box<dyn Look> {
        Box::new(Nothing)
    }
    /// Where it keeps what it writes down itself, and whether it does so now.
    fn keeps(&self, _at: &Where) -> Option<(PathBuf, bool)> {
        None
    }
    /// Whether these are notes that others may change: one file each, and a list of them.
    fn notes(&self) -> bool {
        false
    }
    /// A session of it can keep its notes in a folder that only this session names, and the user lets it
    /// keep notes in this place.
    fn moves(&self, _at: &Where, _place: &str) -> bool {
        false
    }
    /// How something new about one place becomes a part of what it keeps there.
    fn way(&self, _index: &Index, _place: &Place) -> Option<(Way, PathBuf)> {
        None
    }
    /// The folder in which a new rule for all projects gets a file of its own.
    fn rules(&self, _at: &Where) -> Option<PathBuf> {
        None
    }
    /// The file with instructions that it reads in all projects.
    fn guide(&self, _at: &Where, _files: &Files) -> Option<Guide> {
        None
    }
    /// The name and the text of a file that it will work into its memory by itself.
    fn later(
        &self,
        _folder: Option<&str>,
        _kind: Kind,
        _title: &str,
        _text: &str,
    ) -> Option<(String, String)> {
        None
    }
    /// The lines of its logs in which a session calls a tool have one of these signs, and those that say
    /// where it works.
    fn signs(&self) -> [&'static [&'static str]; 2] {
        [&[], &[]]
    }
    /// Notes what such a line says about notes.
    fn row(&self, _trail: &mut Trail, _row: &Value) {}
    /// The same for all sessions in its database. `None` when it cannot be read.
    fn database(&self, _file: &Path, _home: &str) -> Option<Vec<Touch>> {
        None
    }
}
fledgent_clients::files!(Own);

pub struct Guide {
    pub path: PathBuf,
    /// It is the file of another client, which this one reads as long as it has none itself.
    pub lent: bool,
}

/// It stays between two looks at the disk, and remembers what it has found out.
pub trait Look: Sync {
    /// Everything that can say something. Nobody has read it yet.
    fn find(&mut self, at: &Where, places: &mut Map) -> Found;
    /// What it says, apart from the notes. Those are read in the same way for every client.
    fn list(&self, _at: &Where, _found: &Found, _files: &Files, _places: &mut Map) -> Vec<Item> {
        vec![]
    }
}
#[derive(Default)]
pub struct Found {
    pub notes: Vec<Notes>,
    pub files: Vec<(PathBuf, Stamp)>,
}
/// A folder with notes and the list of them.
pub struct Notes {
    pub dir: PathBuf,
    pub files: Arc<[File]>,
    /// The place that they are about.
    pub place: String,
    /// The sub-agent that keeps them.
    pub by: Option<String>,
}
struct Nothing;
impl Look for Nothing {
    fn find(&mut self, _at: &Where, _places: &mut Map) -> Found {
        Found::default()
    }
}
/// One for each client, in the same order.
pub struct Looks(pub Vec<Box<dyn Look>>);
impl Default for Looks {
    fn default() -> Self {
        Looks(Client::ALL.iter().map(|c| own(*c).look()).collect())
    }
}

/// Whose file it is, when a client reads the one of another.
pub fn lender(at: &Where, files: &Files, path: &Path) -> Option<Client> {
    let has = |c: &Client| own(*c).guide(at, files).is_some_and(|g| !g.lent && g.path == path);
    Client::ALL.iter().copied().find(has)
}
