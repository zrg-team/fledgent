//! What is asked and what is answered.
use fledgent_clients::Client;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
};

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
    /// Where earlier versions are kept for a while.
    pub kept: PathBuf,
    pub told: Vec<Told>,
    /// What only the files of the clients need. Those with the same names in engines/app send it.
    #[serde(flatten)]
    pub clients: Map<String, Value>,
}
impl Where {
    /// What the file of a client needs. `None` when something of it is missing. Then the client is not
    /// looked at, because a folder that nobody named must not be read.
    pub fn read<T: DeserializeOwned>(&self) -> Option<T> {
        serde_json::from_value(Value::Object(self.clients.clone())).ok()
    }
}

/// One place where a memory is stored.
#[derive(Clone, Debug)]
pub struct Item {
    pub id: String,
    pub how: How,
    pub clients: Vec<Client>,
    pub path: PathBuf,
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
    pub text: String,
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
            places: vec![place.to_owned()],
            kind: Kind::Project,
            name: String::new(),
            title: String::new(),
            about: None,
            head: Head::default(),
            text: String::new(),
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
        let own = || self.clients.first().copied().filter(|_| self.how != How::Note);
        self.from.or_else(own).filter(|_| !self.mine)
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
    pub text: String,
    pub at: i64,
    pub clients: Vec<Client>,
    pub hows: Vec<How>,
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
    pub mark: String,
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
    pub total: usize,
    pub list: Vec<Hit<'a>>,
}
#[derive(Serialize)]
pub struct Hit<'a> {
    #[serde(flatten)]
    pub card: &'a Card,
    /// The part of the text around the first word that was found.
    pub part: String,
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
    pub tell: Vec<Told>,
    pub untell: Vec<(String, String)>,
}
