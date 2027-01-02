//! What is saved about an agent. The fields are in the order of `packages/contracts`, because the
//! saved text is compared with what other programs of this app have read.
use crate::fault::Text;
pub use fledgent_clients::{Client, Each};
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use serde_with::skip_serializing_none;
use std::collections::BTreeMap;

/// A choice between a few words.
macro_rules! words {
    ($(#[$note:meta])* $name:ident { $($item:ident = $word:literal),+ $(,)? }) => {
        $(#[$note])*
        #[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash)]
        pub enum $name { $(#[serde(rename = $word)] $item),+ }
        impl $name {
            pub const ALL: &'static [$name] = &[$($name::$item),+];
            pub const fn name(self) -> &'static str {
                match self { $($name::$item => $word),+ }
            }
            pub fn of(word: &str) -> Option<Self> {
                Self::ALL.iter().copied().find(|x| x.name() == word)
            }
        }
        impl std::fmt::Display for $name {
            fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
                f.write_str(self.name())
            }
        }
    };
}

words!(
    /// Where a convention came from.
    NoteSource { History = "history", Agent = "agent", Resource = "resource", Import = "import" }
);
words!(
    /// `Sleep` skills are learned from sessions, and `Resource` skills from a document.
    Origin { Sleep = "sleep", Resource = "resource" }
);
words!(TrialState { Waiting = "waiting", Review = "review", Rejected = "rejected" });

pub fn now() -> f64 {
    let since = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH);
    since.map_or(0.0, |t| t.as_millis() as f64)
}

#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Note {
    pub id: String,
    pub text: String,
    pub source: NoteSource,
    pub sessions: Vec<String>,
    pub resource: Option<String>,
    /// When the user last said it, or when it was noted.
    pub at: Option<f64>,
    /// The agent added it by itself, so it may also replace it.
    pub auto: Option<bool>,
    /// Since when every session starts with it.
    pub since: Option<f64>,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Check {
    pub id: String,
    pub command: String,
    pub passes: f64,
    pub fails: f64,
    pub sessions: Vec<String>,
}
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct CheckCount {
    pub passes: u32,
    pub fails: u32,
}
/// Sessions with recognized checks or cross-folder work, grouped without keeping session IDs.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Verification {
    pub client: Client,
    pub day: String,
    pub clean: u32,
    pub mixed: u32,
    pub failed: u32,
    pub limited: u32,
    /// Passing and failing sessions for each recognized command.
    pub commands: IndexMap<String, CheckCount>,
}
/// How many sessions of each client.
pub type Totals = Each<f64>;
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Gaps {
    pub quiet: f64,
    pub unproven: f64,
    pub unmatched: f64,
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Scan {
    pub totals: Totals,
    pub daily: IndexMap<String, Totals>,
    pub at: f64,
    pub missing: Vec<Client>,
    pub skipped: f64,
    /// Sessions that also worked in another folder. Counted, but never learned from.
    pub limited: f64,
    /// Logs of sub-agents, which are not sessions of their own.
    pub children: f64,
    /// Sessions that can teach a skill. Missing until a scan has counted them.
    pub examples: Option<f64>,
    /// Why the other sessions of this folder cannot.
    pub gaps: Option<Gaps>,
    pub candidates: Vec<Check>,
    /// Absent until a new scan has retained the client behind each result.
    pub verification: Option<Vec<Verification>>,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Reference {
    pub id: String,
    pub line: String,
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ProofExample {
    pub id: String,
    pub client: Client,
    pub expected: String,
    pub before: Option<f64>,
    pub after: Option<f64>,
}
/// How a version of a skill came about.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Proof {
    pub at: f64,
    pub input_rev: f64,
    pub applied_at: Option<f64>,
    pub applied_rev: Option<f64>,
    pub processed: Option<f64>,
    pub rounds: Option<f64>,
    pub file_hash: Option<String>,
    pub omitted: Option<Vec<String>>,
    pub refs: Option<Vec<Reference>>,
    pub examples: Option<Vec<ProofExample>>,
    pub gate: Option<String>,
    pub changed: Option<f64>,
    pub rejected: Option<f64>,
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Skill {
    pub proof: Option<Proof>,
    pub name: String,
    pub description: String,
    pub body: String,
    pub source_trajectories: Vec<String>,
    pub origin: Origin,
    /// The agent wrote it by itself, so it may also update and delete it.
    pub auto: Option<bool>,
    pub file: Option<String>,
    pub baseline: Option<f64>,
    pub candidate: Option<f64>,
    pub validation: Option<Vec<String>>,
}
/// The result of a test that ran on the subscription of a client.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct SkillTest {
    pub at: f64,
    pub client: Client,
    pub tasks: f64,
    pub with: f64,
    pub without: f64,
    pub trigger: Option<f64>,
}
/// A skill from a document that the agent does not use yet.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Draft {
    #[serde(flatten)]
    pub skill: Skill,
    /// Only a draft that did not help is still a draft after its test.
    pub test: Option<SkillTest>,
    /// Why its last test did not finish, and when that was.
    pub problem: Option<Text>,
    pub tried: Option<f64>,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Question {
    pub id: String,
    pub prompt: String,
    pub max_tokens: f64,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct TrialExample {
    pub client: Client,
    pub id: String,
    pub intent: String,
    pub expected: String,
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Trial {
    pub proof: Option<Proof>,
    pub state: TrialState,
    pub mode: Origin,
    /// The agent tests and applies it by itself.
    pub auto: Option<bool>,
    pub rev: f64,
    pub round: f64,
    pub baseline: Option<f64>,
    pub candidate: Option<f64>,
    pub gate: Option<String>,
    pub skill: Option<Skill>,
    pub train: Vec<String>,
    pub validation: Vec<String>,
    pub requests: Vec<Question>,
    pub examples: Vec<TrialExample>,
    pub answers: IndexMap<String, String>,
    pub file_hash: Option<String>,
}
/// A skill or tool of an app. `own`: it was not there before the app.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AppPart {
    pub id: String,
    pub name: String,
    pub own: bool,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Missed {
    /// `skill`, `tool` or `profile`
    pub kind: String,
    pub id: String,
    pub why: Text,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AppUse {
    pub id: String,
    pub at: f64,
    pub brief: String,
    pub skills: Vec<AppPart>,
    pub tools: Vec<AppPart>,
    pub missed: Vec<Missed>,
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Policy {
    /// Apps this project uses, the latest first.
    pub apps: Option<Vec<AppUse>>,
    pub skills: Option<Vec<Skill>>,
    pub rules: Vec<Note>,
    pub checks: Vec<Check>,
    pub automatic: Vec<Check>,
    pub blocked: Vec<String>,
    /// What the user tells this agent, for every session of every client.
    pub instructions: Option<String>,
}
impl Policy {
    pub fn skills(&self) -> &[Skill] {
        self.skills.as_deref().unwrap_or_default()
    }
    pub fn apps(&self) -> &[AppUse] {
        self.apps.as_deref().unwrap_or_default()
    }
}
/// How the MCP servers and skills of a project get into its sessions.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum OnDemand {
    /// When a session needs them. What one client has stays with that client.
    All,
    /// As before version 0.17.0: only what was turned on in Fledgent, for all clients.
    Chosen,
    /// The clients load everything themselves.
    Off,
}
impl OnDemand {
    const ALL: [(&'static str, Self); 3] =
        [("all", Self::All), ("chosen", Self::Chosen), ("off", Self::Off)];
    pub fn name(self) -> &'static str {
        Self::ALL.iter().find(|(_, set)| *set == self).expect("all are listed").0
    }
    pub fn of(name: &str) -> Option<Self> {
        Self::ALL.iter().find(|(own, _)| *own == name).map(|(_, set)| *set)
    }
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub enabled: bool,
    /// A client, or `all`.
    pub source: String,
    pub interval: f64,
    pub poll: f64,
    pub error: Text,
    /// Off: new sessions keep the tools of the client. Missing means on.
    pub freehand: Option<bool>,
    /// Missing means as before these were two features, see `Agent::on_demand`.
    pub on_demand: Option<OnDemand>,
    /// Also refresh installed profiles when the app opens, even without a policy change.
    pub auto_profiles: Option<bool>,
    /// Off: the Running page never asks GitHub for the CI runs. Missing means on.
    pub builds: Option<bool>,
    /// Its sessions can send each other messages. Missing means off.
    pub messages: Option<bool>,
    /// After so many a session waits for the user. Missing means that nobody counts them.
    pub message_limit: Option<f64>,
    pub allow_more_skills: Option<bool>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub run_defaults: BTreeMap<Client, RunOptions>,
}
/// A complete selection for one client. Omitted fields are left to that client.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct RunOptions {
    pub model: Option<String>,
    pub effort: Option<String>,
}
/// The hash of the profile that was written for each client.
pub type Profiles = BTreeMap<Client, String>;
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Tests {
    pub at: f64,
    pub count: f64,
}
/// What an agent may write, update and delete by itself.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Grow {
    pub sessions: Option<bool>,
    pub documents: Option<bool>,
    /// When the agent last started a skill test.
    pub tested: Option<f64>,
    /// The sessions of that test. The next one needs other sessions.
    pub seen: Option<Vec<String>>,
    pub tests: Option<Tests>,
    /// When a test of a skill did not finish, by the hash of its text.
    pub tried: Option<IndexMap<String, f64>>,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct DocumentPlace {
    pub path: String,
    pub folder: bool,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ReadFile {
    pub hash: String,
    pub lines: f64,
}
/// What the last reading did, so that an empty result can be explained.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Reading {
    pub files: f64,
    pub changed: f64,
    pub drafts: f64,
    pub plain: f64,
    pub skipped: f64,
    pub left: f64,
    pub removed: Option<f64>,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Queue {
    pub names: Vec<String>,
    pub client: Client,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Halted {
    pub at: f64,
    pub problem: Text,
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Documents {
    pub sources: Vec<DocumentPlace>,
    /// How often they are read, in seconds. 0 means only when asked.
    pub every: f64,
    pub at: f64,
    pub files: IndexMap<String, ReadFile>,
    /// The names, sizes and times of all files at the last reading.
    pub mark: Option<String>,
    /// Drafts the user turned down. They come back only when their text changes.
    pub dropped: Vec<String>,
    pub last: Option<Reading>,
    pub drafts: Vec<Draft>,
    /// Drafts the user sent to a test, and who answers.
    pub queue: Option<Queue>,
    /// Why the last tests were given up.
    pub halted: Option<Halted>,
    pub error: Option<Text>,
}
/// A memory that Fledgent tells the sessions itself, because their client has no place for it.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ToldMemory {
    pub id: String,
    pub title: Option<String>,
    pub text: String,
    pub kind: String,
    pub clients: Vec<Client>,
    pub at: f64,
}
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Event {
    pub at: f64,
    pub rev: f64,
    pub kind: String,
    pub detail: String,
}
/// What keeps the clients of a project alike.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct SyncState {
    /// All clients use one memory. Missing means that nobody has decided, so they do not.
    pub share: Option<bool>,
    /// What Fledgent tells the clients that do not have it, or have another version of it.
    pub solved: Option<Vec<Solved>>,
    /// The mismatches that the user leaves as they are.
    pub left: Option<Vec<String>>,
    /// The clients that were on this computer when something was solved.
    pub among: Option<Vec<Client>>,
    /// Guide sync follows this folder's recorded sessions.
    pub project_guides: Option<bool>,
    /// What differs later is settled by this rule when a session starts. Without one it waits.
    pub rule: Option<Rule>,
}
/// Which side counts where nothing shows the right one. It is one answer for all of them, because
/// nobody wants to decide a hundred of them one by one.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Rule {
    /// The one that was changed last, or has the higher version.
    Newer,
    /// The one that most clients have.
    Most,
    /// The one of this client, as far as it has one.
    #[serde(untagged)]
    One(Client),
}
impl Rule {
    pub fn all() -> impl Iterator<Item = Rule> {
        [Rule::Newer, Rule::Most].into_iter().chain(Client::ALL.iter().map(|c| Rule::One(*c)))
    }
    pub fn name(self) -> &'static str {
        match self {
            Rule::Newer => "newer",
            Rule::Most => "most",
            Rule::One(client) => client.name(),
        }
    }
}
/// A mismatch that is solved. Its ID changes with its texts, so nobody is told something that has
/// changed since.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Solved {
    pub id: String,
    pub area: Area,
    /// The key of the side that counts. For a server it is the one of its route.
    pub side: String,
}
/// What clients can have different versions of.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Area {
    Instructions,
    Skills,
    Servers,
}
/// A file that the user has approved, and what was in it. Another computer finds the same by that.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ApprovedWork {
    pub file: String,
    pub sha256: String,
    /// Its time and size on this computer. While the file still has them, it is not read again.
    pub stamp: Option<String>,
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Agent {
    pub id: String,
    pub root: String,
    pub name: String,
    pub client: Client,
    /// Only the interface draws it.
    pub icon: Option<Value>,
    /// What kind of project it is. Only the interface knows what that means, and it can be from a newer one.
    pub mode: Option<String>,
    /// The versions of its pictures, videos and texts that the user has approved, in the order of their paths.
    pub approved: Option<Vec<ApprovedWork>>,
    pub rev: f64,
    pub version: f64,
    /// The MCP servers that are turned on.
    pub route_keys: Option<Vec<String>>,
    /// Servers in the settings of a client that the sessions of this project do without, such as
    /// `claude/docs`. The client itself still has them, and a new version of one stays off.
    pub unused: Option<Vec<String>>,
    /// The same for skills, by their names. It counts for every client that has one of them.
    pub unused_skills: Option<Vec<String>>,
    pub settings: Settings,
    pub profiles: Profiles,
    pub grow: Option<Grow>,
    pub sleep_auto: Option<bool>,
    pub sleep_fingerprint: Option<String>,
    pub sleep_error: Option<Text>,
    pub trial: Option<Trial>,
    pub documents: Option<Documents>,
    pub pending: Vec<Note>,
    pub memories: Option<Vec<ToldMemory>>,
    pub sync: Option<SyncState>,
    pub policy: Policy,
    pub undo: Vec<Policy>,
    pub scan: Scan,
    pub events: Vec<Event>,
}
impl Agent {
    /// Its sessions get Freehand Bash until the user turns that off.
    pub fn uses_freehand(&self) -> bool {
        self.settings.freehand != Some(false)
    }
    /// A project from before these were two features goes on as it did: with Freehand it had only the
    /// servers that were turned on, and without it only those of the client.
    pub fn on_demand(&self) -> OnDemand {
        let before = if self.uses_freehand() { OnDemand::Chosen } else { OnDemand::Off };
        self.settings.on_demand.unwrap_or(before)
    }
    /// Its sessions can send each other messages.
    pub fn messages(&self) -> bool {
        self.settings.messages == Some(true)
    }
    /// All clients read and write the same notes about its project.
    pub fn shares_memory(&self) -> bool {
        self.sync.as_ref().is_some_and(|s| s.share == Some(true))
    }
}
