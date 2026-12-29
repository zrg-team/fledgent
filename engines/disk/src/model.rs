//! What is asked and what is answered.
use fledgent_scan::places::Repo;
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, path::PathBuf};

/// Where the clients keep their data on this computer.
#[derive(Clone, Default, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Where {
    pub home: String,
    pub neutral: Vec<String>,
    pub repos: Vec<Repo>,
    pub claude: PathBuf,
    pub codex: PathBuf,
    /// The databases of OpenCode.
    pub opencode: Vec<PathBuf>,
    /// Its other folders: downloads and state.
    pub opencode_cache: Vec<PathBuf>,
    /// Where Claude Code puts files that a session needs only for a while.
    pub temp: PathBuf,
    /// The data folder of Fledgent. Compressed sessions are in a folder of it.
    pub own: PathBuf,
}

/// One conversation with an agent, and the room that it takes.
#[derive(Clone, Default, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    /// Names it in a request. The parts of it are never used as a path.
    pub id: String,
    pub client: &'static str,
    /// The client's own ID, which its resume command takes.
    pub key: String,
    pub title: Option<String>,
    /// The last thing the user asked for.
    pub prompt: Option<String>,
    /// The folder where it has to go on.
    pub dir: Option<String>,
    /// The project of that folder, or else the folder that stands for it.
    pub agent: Option<String>,
    pub folder: Option<String>,
    pub branch: Option<String>,
    pub started: Option<i64>,
    pub used: i64,
    pub bytes: u64,
    /// The size before it was compressed.
    pub full: u64,
    /// Sub-agents that worked for it.
    pub agents: usize,
    /// A client made it for itself, for example to review another session.
    pub helper: bool,
    /// Fledgent has compressed it.
    pub packed: bool,
    /// Fledgent can compress it.
    pub packs: bool,
}

/// A session with the files that belong to it. The first one is its log.
pub struct Item {
    pub session: Session,
    /// Empty when its client keeps it in a database, or is asked to delete it.
    pub files: Vec<PathBuf>,
    /// When it was last written.
    pub written: i64,
}
impl Item {
    /// Whether it can be changed now. A session that was written just now may still run.
    pub fn rests(&self, busy: &HashSet<String>, now: i64) -> bool {
        now - self.written > SETTLED
            && !busy.contains(&name(self.session.client, &self.session.key))
    }
}
/// Nobody writes a session any more that was quiet for this long, in milliseconds.
const SETTLED: i64 = 5 * 60_000;

/// Which sessions, and which part of the list.
#[derive(Clone, Default, Deserialize)]
#[serde(default)]
pub struct Query {
    pub agent: Option<String>,
    pub folder: Option<String>,
    pub client: Option<String>,
    /// Last used before this moment.
    pub before: Option<i64>,
    pub text: Option<String>,
    pub packed: Option<bool>,
    /// Leaves out what a client made for itself.
    pub own: bool,
    /// `client:key` of single sessions.
    pub keys: Option<HashSet<String>>,
    pub sort: Sort,
    pub from: usize,
    pub count: usize,
}
#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sort {
    #[default]
    Size,
    New,
    Old,
}
#[derive(Serialize)]
pub struct Page<'a> {
    pub total: usize,
    pub bytes: u64,
    pub list: Vec<&'a Session>,
}
#[derive(Serialize)]
pub struct Ids {
    pub ids: Vec<String>,
    pub bytes: u64,
    /// How many of them can be compressed, and their size.
    pub packs: usize,
    #[serde(rename = "packBytes")]
    pub pack_bytes: u64,
    /// How many are compressed.
    pub packed: usize,
}

/// The sessions of one day in one project.
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize)]
pub struct Group {
    /// The local day when they were last used.
    pub day: String,
    pub client: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    pub helper: bool,
}
#[derive(Clone, Default, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sum {
    pub sessions: usize,
    pub agents: usize,
    pub bytes: u64,
    pub used: i64,
    pub packed: usize,
    /// What compressing has saved.
    pub saved: u64,
    pub packs: usize,
    pub pack_bytes: u64,
}
#[derive(Serialize)]
pub struct Row {
    #[serde(flatten)]
    pub group: Group,
    #[serde(flatten)]
    pub sum: Sum,
}
#[derive(Serialize)]
pub struct Totals {
    pub at: i64,
    pub rows: Vec<Row>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Act {
    Pack,
    Unpack,
    Remove,
}
#[derive(Deserialize)]
pub struct Change {
    pub act: Act,
    pub ids: Vec<String>,
    /// `client:key` of the sessions that run now. These are left alone.
    #[serde(default)]
    pub busy: HashSet<String>,
    /// How to start the clients that delete their own sessions.
    #[serde(default)]
    pub run: std::collections::HashMap<String, Vec<String>>,
}
#[derive(Deserialize)]
pub struct Clean {
    pub parts: Vec<Pick>,
    /// Compresses the sessions that were last used before this moment.
    #[serde(default)]
    pub pack: Option<i64>,
    #[serde(default)]
    pub busy: HashSet<String>,
}
#[derive(Deserialize)]
pub struct Pick {
    pub client: String,
    pub id: String,
}
/// How a change went. `freed` is negative when sessions were restored.
#[derive(Clone, Default, Debug, Serialize)]
pub struct Done {
    pub done: usize,
    pub freed: i64,
    /// Runs, was used just now, or is no longer there.
    pub skipped: usize,
    pub failed: usize,
}
impl Done {
    pub fn add(&mut self, other: Done) {
        self.done += other.done;
        self.freed += other.freed;
        self.skipped += other.skipped;
        self.failed += other.failed;
    }
}
/// The name of a session among those that run.
pub fn name(client: &str, key: &str) -> String {
    format!("{client}:{key}")
}
