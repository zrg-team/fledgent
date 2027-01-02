//! What is asked and what is answered.
use crate::{clients::own, text::hash};
use fledgent_clients::Client;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::Arc,
};

/// A text that a memory and its card share, because there can be many thousands of both.
pub type Str = Arc<str>;

/// What a memory is about. The notes of a client know the first four.
#[derive(
    Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Debug, Default, Serialize, Deserialize,
)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// The user: who they are and what they like.
    User,
    /// How the work has to be done.
    Feedback,
    #[default]
    Project,
    /// Where something is found.
    Reference,
    /// What happened in a session.
    Session,
}
impl Kind {
    pub fn of(name: &str) -> Self {
        match name.trim().to_ascii_lowercase().as_str() {
            "user" => Kind::User,
            "feedback" => Kind::Feedback,
            "reference" => Kind::Reference,
            "session" => Kind::Session,
            _ => Kind::Project,
        }
    }
    pub fn name(self) -> &'static str {
        match self {
            Kind::User => "user",
            Kind::Feedback => "feedback",
            Kind::Project => "project",
            Kind::Reference => "reference",
            Kind::Session => "session",
        }
    }
}

/// How a memory is stored.
#[derive(Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum How {
    /// A file in the notes that a client keeps about a project.
    Note,
    /// The list of those notes, which every session starts with.
    Index,
    /// A file that a client reads in every project.
    Rule,
    /// The notes of a sub-agent.
    Helper,
    /// An entry in the part of an AGENTS.md or CLAUDE.md that Fledgent writes.
    Entry,
    /// A whole AGENTS.md or CLAUDE.md for all projects.
    File,
    /// Fledgent tells it to the sessions that it starts.
    Told,
    /// A note for a client that works it into its own memory.
    Later,
    /// What a client wrote about the user, about a kind of work and about a session.
    Profile,
    Handbook,
    Recap,
    /// Steps that a client has learned.
    Skill,
}
impl How {
    /// Whether the user may change it where it is. The rest is written again by its client.
    pub fn edits(self) -> bool {
        !matches!(self, How::Profile | How::Handbook | How::Recap | How::Skill)
    }
}

#[derive(Clone, Default, PartialEq, Deserialize)]
pub struct Project {
    pub id: String,
    pub root: String,
    /// The repo around it. A client can have one memory for all of it.
    pub base: String,
    /// All clients use one memory: notes that each of them reads and adds to.
    #[serde(default)]
    pub share: bool,
    /// What only the file of a client has to know about it.
    #[serde(flatten)]
    pub own: Map<String, Value>,
}
/// What Fledgent tells the sessions of one project.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Told {
    pub agent: String,
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    pub text: String,
    pub kind: Kind,
    pub clients: Vec<Client>,
    pub at: i64,
}
/// Where the clients keep their memory on this computer, and whether they do.
#[derive(Clone, Default, PartialEq, Deserialize)]
#[serde(default)]
pub struct Where {
    pub home: String,
    pub neutral: Vec<String>,
    pub projects: Vec<Project>,
    /// A one-project request keeps these lightweight boundaries for nested projects.
    pub roots: Vec<(String, String)>,
    /// Where earlier versions are kept for a while.
    pub kept: PathBuf,
    pub told: Vec<Told>,
    /// What only the files of the clients need. Those with the same names in engines/app send it.
    #[serde(flatten)]
    pub clients: Map<String, Value>,
}
impl Where {
    pub fn focused(&self) -> bool {
        !self.roots.is_empty() && self.projects.len() == 1
    }
    /// What the file of a client needs. `None` when something of it is missing. Then the client is not
    /// looked at, because a folder that nobody named must not be read.
    pub fn read<T: DeserializeOwned>(&self) -> Option<T> {
        serde_json::from_value(Value::Object(self.clients.clone())).ok()
    }
}

/// Whether the list of notes leads to one.
#[derive(Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub enum Listed {
    #[default]
    No,
    /// Only below the part that a session reads.
    Later,
    Start,
}
/// What the text of a memory is needed for all the time.
#[derive(Clone, Default, Debug)]
pub struct Gist {
    /// The same number for the same text, see `text::same_sum`.
    pub same: u64,
    /// The start of it, as a list shows it.
    pub part: Str,
    pub letters: usize,
    /// The bytes of the file of a note.
    pub bytes: u64,
    /// The notes that it names.
    pub names: Vec<String>,
    pub listed: Listed,
    /// When a note says itself that it was changed.
    pub changed: Option<i64>,
    /// How it starts, for the lists of notes and of a session. Only when it does not say what it is about.
    pub start: String,
    pub hook: String,
    /// The mark of a card that is only this one.
    pub mark: Str,
}
/// One place where a memory is stored.
#[derive(Clone, Debug)]
pub struct Item {
    pub id: String,
    pub how: How,
    pub clients: Vec<Client>,
    pub path: PathBuf,
    /// A Team note is visible only to the member whose folder contains it.
    pub member: Option<String>,
    /// The names of the places that it counts for.
    pub places: Vec<String>,
    pub kind: Kind,
    /// Other notes name it so.
    pub name: String,
    pub title: String,
    /// What it is about, in one line, when it says so itself.
    pub about: Option<String>,
    /// What a session sees of it first, as far as it can be changed alone.
    pub head: Head,
    /// Missing for a note, because there can be many thousands. Its file says it, see `Index::said`.
    pub text: Option<String>,
    /// What has to be known about the text without it.
    pub gist: Gist,
    /// Words that somebody may look for, and that the text does not have. None for a memory without a
    /// place for them.
    pub search: Option<Str>,
    pub at: i64,
    /// The session that it comes from.
    pub session: Option<String>,
    /// The client that wrote it, when it is a note.
    pub from: Option<Client>,
    /// It only counts for files like these.
    pub paths: Vec<String>,
    /// The sub-agent that it belongs to.
    pub by: Option<String>,
    /// The user has added it here.
    pub mine: bool,
    /// Its client has not worked it in yet.
    pub waits: bool,
}
impl Item {
    pub fn new(how: How, clients: &[Client], path: PathBuf, place: &str) -> Self {
        Item {
            id: String::new(),
            how,
            clients: clients.to_vec(),
            path,
            member: None,
            places: vec![place.to_owned()],
            kind: Kind::Project,
            name: String::new(),
            title: String::new(),
            about: None,
            head: Head::default(),
            text: None,
            gist: Gist::default(),
            search: None,
            at: 0,
            session: None,
            from: None,
            paths: vec![],
            by: None,
            mine: false,
            waits: false,
        }
    }
    /// The folder of the notes that this one belongs to. It can be some levels up.
    pub fn dir(&self) -> Option<&Path> {
        let depth = self.name.matches('/').count() + 1;
        matches!(self.how, How::Note | How::Helper).then(|| self.path.ancestors().nth(depth))?
    }
    /// The client that wrote it. None is the user, or nobody knows it.
    pub fn writer(&self) -> Option<Client> {
        let first = || self.clients.first().copied().filter(|_| self.how != How::Note);
        self.from.or_else(first).filter(|_| !self.mine)
    }
    /// The same for the page. A note that nobody has signed is from a client that writes these files
    /// itself, and a rule for all projects is from the user.
    pub fn author(&self) -> Option<Client> {
        let unsigned = || self.clients.iter().copied().find(|c| own(*c).notes());
        let found = self.writer().or_else(unsigned);
        found.filter(|_| !self.mine && self.how != How::Rule)
    }
    /// It stands in the list of notes itself.
    pub fn in_list(&self) -> bool {
        matches!(self.how, How::Note | How::Helper) && self.name == "MEMORY"
    }
    /// Whether it can be changed alone. What stands in the list is changed with the list.
    pub fn edits(&self) -> bool {
        self.how.edits() && !self.in_list()
    }
}

/// A folder with what is remembered about it, or everything that counts for all of them.
#[derive(Clone, Default, Debug, Serialize)]
pub struct Place {
    pub id: String,
    pub agent: Option<String>,
    /// None when nobody knows any more which folder it was.
    pub folder: Option<String>,
    /// Then the folder that it was in.
    pub near: Option<String>,
    pub name: String,
    /// The folder is still there.
    pub there: bool,
    pub count: usize,
    pub kinds: BTreeMap<Kind, usize>,
    pub clients: BTreeMap<Client, usize>,
    pub at: i64,
    /// How many are new or changed in the last seven days.
    pub week: usize,
    /// The most connected ones and their connections, for a small picture.
    pub dots: Vec<Kind>,
    pub wires: Vec<(usize, usize)>,
}
/// How much of the list of notes a session starts with.
#[derive(Clone, Debug, Serialize)]
pub struct Start {
    pub id: String,
    pub client: Client,
    pub file: String,
    pub lines: usize,
    pub bytes: usize,
    #[serde(rename = "maxLines")]
    pub max_lines: usize,
    #[serde(rename = "maxBytes")]
    pub max_bytes: usize,
}
/// How easily a session finds a note.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Reach {
    /// Every session starts with its title.
    Start,
    /// Another note leads to it.
    Linked,
    /// Nothing leads to it.
    Lost,
}
/// One memory. The same text in several places is one.
#[derive(Clone, Debug, Serialize)]
pub struct Card {
    pub id: String,
    pub place: String,
    pub kind: Kind,
    pub title: String,
    pub text: Str,
    pub at: i64,
    pub clients: Vec<Client>,
    /// The client that wrote it. None is the user.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<Client>,
    pub hows: Vec<How>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub member: Option<String>,
    pub edits: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reach: Option<Reach>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub paths: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub by: Option<String>,
    #[serde(skip_serializing_if = "is_false")]
    pub mine: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub waits: bool,
    #[serde(skip)]
    pub items: Vec<usize>,
    #[serde(skip)]
    pub head: Head,
    /// Another one for everything that it says and that is said about it.
    #[serde(skip)]
    pub mark: Str,
}
impl Card {
    /// The mark for this text and everything that is said about it.
    pub fn marked(&self, text: &str) -> String {
        let part = |t: &Option<String>| t.clone().unwrap_or_default();
        let (line, about) = (part(&self.head.line), part(&self.head.about));
        hash(&[self.kind.name(), &self.title, text, &line, &about])
    }
}
fn is_false(b: &bool) -> bool {
    !b
}
/// An AGENTS.md or CLAUDE.md for all projects.
#[derive(Clone, Debug, Serialize)]
pub struct Whole {
    pub id: String,
    pub file: String,
    pub clients: Vec<Client>,
    pub bytes: usize,
    pub there: bool,
    pub text: String,
}
#[derive(Clone, Debug, Serialize)]
pub struct Keeper {
    pub client: Client,
    pub on: bool,
    pub dir: String,
    pub there: bool,
    pub count: usize,
    pub places: usize,
    pub bytes: u64,
    pub at: i64,
    pub waits: usize,
}
#[derive(Serialize)]
pub struct Home<'a> {
    pub rev: &'a str,
    pub total: usize,
    pub clients: Vec<Keeper>,
    pub all: &'a Place,
    pub places: Vec<&'a Place>,
    pub latest: Vec<&'a Card>,
}
/// How a new memory in this place reaches a client.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Way {
    Note,
    Rule,
    Entry,
    /// The same, but in a file of another client.
    Shared,
    Later,
    Told,
    /// There is no way.
    None,
}
#[derive(Serialize)]
pub struct Page<'a> {
    pub rev: &'a str,
    pub place: Place,
    pub list: Vec<&'a Card>,
    pub links: Vec<(usize, usize)>,
    pub ways: BTreeMap<Client, WayTo>,
    pub start: Option<Start>,
    pub files: Vec<Whole>,
    pub gone: Vec<Gone>,
    /// How many count for all projects.
    pub all: usize,
}
#[derive(Serialize)]
pub struct WayTo {
    pub how: Way,
    pub file: String,
    /// Whose file that is. This client then knows it too.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub with: Option<Client>,
}
#[derive(Clone, Debug, Serialize)]
pub struct Gone {
    pub token: String,
    pub place: String,
    pub kind: Kind,
    pub title: String,
    pub text: String,
    pub clients: Vec<Client>,
    pub at: i64,
}
#[derive(Serialize)]
pub struct Copy {
    pub how: How,
    pub clients: Vec<Client>,
    pub file: String,
    pub at: i64,
    pub waits: bool,
}
#[derive(Serialize)]
pub struct Near {
    pub id: String,
    /// Other notes name it so.
    pub name: String,
    pub title: String,
    pub kind: Kind,
}
/// Everything about one memory or one file.
#[derive(Serialize)]
pub struct Full {
    pub card: Option<Card>,
    /// The place it belongs to, and how others there would get it.
    pub place: Option<Place>,
    pub ways: BTreeMap<Client, WayTo>,
    /// Where a whole file is.
    pub file: Option<String>,
    /// How much of it a session starts with, for a list of notes.
    pub start: Option<Start>,
    /// The file in which the text stands among others, so it is changed as a whole.
    pub whole: Option<String>,
    pub text: String,
    /// The words that a search finds it by, too. None where there is no place for them.
    pub search: Option<Str>,
    /// Names this version. Saving needs it, so that nothing newer gets lost.
    pub seen: String,
    pub copies: Vec<Copy>,
    pub links: Vec<Near>,
    pub back: Vec<Near>,
    /// Names in the text that no note has.
    pub missing: Vec<String>,
    pub session: Option<(Client, String)>,
}
#[derive(Serialize)]
pub struct Hits<'a> {
    /// So many have all of the words.
    pub total: usize,
    pub list: Vec<Hit<'a>>,
}
#[derive(Serialize)]
pub struct Hit<'a> {
    #[serde(flatten)]
    pub card: &'a Card,
    /// The part of it that says most about the words.
    pub part: String,
    /// Where the words are in its title and in this part.
    pub marks: Vec<(usize, usize)>,
    #[serde(rename = "partMarks")]
    pub part_marks: Vec<(usize, usize)>,
    /// It has only some of the words, or other forms of them.
    #[serde(skip_serializing_if = "is_false")]
    pub near: bool,
}

/// A memory as the user wants it.
#[derive(Deserialize)]
pub struct Save {
    /// The one to change. Without it, it is new.
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub seen: Option<String>,
    pub place: String,
    #[serde(default)]
    pub kind: Kind,
    #[serde(default)]
    pub title: Option<String>,
    pub text: String,
    /// Words that a search finds it by, too. Without them, those of before stay.
    #[serde(default)]
    pub search: Option<String>,
    pub clients: Vec<Client>,
    /// The client whose session wants it, and that session. Without it, it is the user.
    #[serde(default)]
    pub by: Option<Client>,
    #[serde(default)]
    pub session: Option<String>,
}
/// What a session sees of a memory before it opens it. Each part can be missing.
#[derive(Clone, Default, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Head {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// The words behind the title in the list of notes.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<String>,
    /// What the note says that it is about.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub about: Option<String>,
}
impl Head {
    /// All three in this order, as far as they say something.
    pub fn parts(&self) -> [Option<&str>; 3] {
        [&self.title, &self.line, &self.about].map(|p| p.as_deref().filter(|t| !t.is_empty()))
    }
}
/// What a change has done, and what Fledgent has to do itself.
#[derive(Default, Debug, Serialize)]
pub struct Done {
    pub id: Option<String>,
    /// Takes the change back.
    pub token: Option<String>,
    /// How many memories it is about, when there are many.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub count: Option<usize>,
    pub tell: Vec<Told>,
    pub untell: Vec<(String, String)>,
}
