//! What the Running screen receives.
use crate::asks::Asks;
use fledgent_clients::Client;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Live {
    pub at: i64,
    pub branch: Option<String>,
    pub sessions: Vec<Session>,
    /// What Fledgent itself asks a client for this project.
    pub runs: Vec<Run>,
    /// Running in this folder, but not started by a session above.
    pub programs: Vec<Program>,
    /// What the programs above have called on this computer or on another one.
    pub services: Vec<Service>,
    pub trees: Vec<Tree>,
    /// The memory of the whole computer.
    pub room: u64,
    /// Clients whose sessions could not be read. Their programs are still listed.
    pub unread: Vec<Client>,
}
#[derive(Serialize, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Default, Debug)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// Needs an answer from the user.
    Waiting,
    Working,
    Idle,
    /// The program runs, but it left no record of what it does.
    #[default]
    Unknown,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub client: Client,
    /// The client's own ID, which its resume command takes.
    pub key: Option<String>,
    pub pid: Option<u32>,
    /// The terminal of the app that shows it.
    pub terminal: Option<String>,
    pub name: Option<String>,
    pub title: Option<String>,
    pub prompt: Option<String>,
    pub state: State,
    /// When this state began.
    pub since: i64,
    pub started: i64,
    pub model: Option<String>,
    pub effort: Option<String>,
    /// Tokens in the context now, and how many fit when the client says so.
    pub context: u64,
    pub window: Option<u64>,
    pub branch: Option<String>,
    /// Below the project folder. Absent when it is the folder itself.
    pub folder: Option<String>,
    pub tree: Option<String>,
    /// What it wants to know from the user.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub asks: Option<Asks>,
    /// The whole command that it waits for, when the label of `doing` is only a part of it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    pub doing: Option<Step>,
    pub steps: Vec<Step>,
    pub beat: Vec<u16>,
    pub load: Load,
    /// The client itself and all that it has started. Their sum is what the session takes.
    pub processes: Vec<Process>,
    /// It runs in a terminal of its own, so it can be closed there.
    pub closes: bool,
    pub tasks: Vec<Task>,
    /// Sub-agents and background work that ended, newest first.
    pub past: Vec<Past>,
    /// The host when the program showing the session is known.
    #[serde(flatten, skip_serializing_if = "Option::is_none")]
    pub place: Option<Where>,
}
impl Session {
    /// One of which nothing else is known yet.
    pub fn new(client: Client) -> Self {
        Session {
            id: String::new(),
            client,
            key: None,
            pid: None,
            terminal: None,
            name: None,
            title: None,
            prompt: None,
            state: State::Unknown,
            since: 0,
            started: 0,
            model: None,
            effort: None,
            context: 0,
            window: None,
            branch: None,
            folder: None,
            tree: None,
            asks: None,
            command: None,
            doing: None,
            steps: vec![],
            beat: vec![],
            load: Load::default(),
            processes: vec![],
            closes: false,
            tasks: vec![],
            past: vec![],
            place: None,
        }
    }
}
/// Where a session runs, whatever its folder is.
#[derive(Serialize, Clone, Default, Debug)]
pub struct Where {
    /// Only the all-folder view needs the absolute folder for moving or ending a session.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub dir: String,
    pub host: Host,
    /// The program that shows it, such as an editor. Lower case, as its file is called.
    pub app: Option<String>,
}
impl Where {
    pub fn own(&self) -> bool {
        !self.dir.is_empty() && self.host == Host::Terminal
    }
}
#[derive(Serialize, Clone, Copy, PartialEq, Default, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Host {
    /// A person sees the client itself, so it can be stopped there and go on somewhere else.
    Terminal,
    /// Another program talks to the client. It would start it again, or miss it.
    #[default]
    App,
    /// Another session or Fledgent itself started it for a task.
    Agent,
}
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Act {
    Read,
    Edit,
    Run,
    Search,
    Web,
    Agent,
    Skill,
    Plan,
    Ask,
    Mcp,
    Wait,
    Other,
}
#[derive(Serialize, Clone, Debug)]
pub struct Step {
    pub act: Act,
    pub label: String,
    pub at: i64,
    /// Absent while it runs.
    pub took: Option<i64>,
    pub failed: bool,
}
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Agent,
    Workflow,
    Command,
    Monitor,
    Timer,
    Server,
    /// Still running although the command that started it has ended.
    Program,
}
#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub schedule: Option<Schedule>,
    pub id: String,
    pub kind: Kind,
    /// The sub-agent or workflow it belongs to.
    pub parent: Option<String>,
    pub title: String,
    pub detail: Option<String>,
    pub since: i64,
    /// When a timer fires.
    pub until: Option<i64>,
    pub model: Option<String>,
    pub context: u64,
    pub tree: Option<String>,
    pub doing: Option<Step>,
    pub steps: Vec<Step>,
    pub beat: Vec<u16>,
    pub phases: Vec<Phase>,
    /// Finished and started agents of a workflow.
    pub done: usize,
    pub of: usize,
    pub load: Option<Load>,
    /// Where a command writes, and the last line it wrote.
    pub output: Option<String>,
    pub line: Option<String>,
    /// Where it answers on this computer, when a browser can open it.
    pub port: Option<u16>,
}
/// The client reports the first call separately. It may be offset from the cron rule.
#[derive(Serialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub cron: Option<String>,
    pub recurring: bool,
    pub first: Option<i64>,
    pub expires: Option<i64>,
}
impl Task {
    pub fn new(id: impl Into<String>, kind: Kind, title: impl Into<String>, since: i64) -> Self {
        Task {
            id: id.into(),
            kind,
            title: title.into(),
            since,
            parent: None,
            detail: None,
            until: None,
            schedule: None,
            model: None,
            context: 0,
            tree: None,
            doing: None,
            steps: vec![],
            beat: vec![],
            phases: vec![],
            done: 0,
            of: 0,
            load: None,
            output: None,
            line: None,
            port: None,
        }
    }
}
/// One program. Its memory is what it has for itself, so nothing is counted twice in a sum.
#[derive(Serialize, Clone, Debug)]
pub struct Process {
    pub pid: u32,
    /// Only when that one is in the same list.
    pub parent: Option<u32>,
    pub name: String,
    pub command: String,
    /// The task it belongs to, or [`NOW`]. Absent for the client and what is part of it.
    pub task: Option<String>,
    pub threads: u32,
    pub cpu: f32,
    pub memory: u64,
}
/// Stands for the command that the agent waits for. It is a step and no task.
pub const NOW: &str = "now";
/// Work of a session that has ended. What it said or wrote can still be read.
#[derive(Serialize, Clone, Debug)]
pub struct Past {
    pub id: String,
    pub kind: Kind,
    /// The workflow it belonged to.
    pub parent: Option<String>,
    pub title: String,
    pub detail: Option<String>,
    pub since: i64,
    pub ended: i64,
    pub failed: bool,
    pub output: Option<String>,
}
impl Past {
    pub fn new(id: String, kind: Kind, title: String, since: i64, ended: i64) -> Self {
        let (parent, detail, output) = (None, None, None);
        Past { id, kind, parent, title, detail, since, ended, failed: false, output }
    }
}
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Phase {
    pub title: String,
    pub state: &'static str,
}
#[derive(Serialize, Clone, Copy, Default, Debug)]
pub struct Load {
    /// Share of the whole computer, in percent.
    pub cpu: f32,
    pub memory: u64,
    pub count: usize,
    pub threads: u32,
}
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TeamRun {
    // A prompt draft can be the very first run in a project with no members.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub member: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub member_name: String,
    pub question: String,
    pub round: String,
    pub title: String,
}
/// Work that Fledgent gives to a client itself, one question after the other.
#[derive(Serialize, Clone, Default)]
pub struct Run {
    #[serde(skip_serializing_if = "Option::is_none", flatten)]
    pub team: Option<TeamRun>,
    pub id: String,
    /// What it is for: the name of the request that began it.
    pub op: String,
    /// The project. Absent for what belongs to the whole computer.
    pub agent: Option<String>,
    pub client: String,
    /// It began without a click, because the user allows that.
    pub auto: bool,
    pub since: i64,
    pub ended: Option<Ended>,
    /// How many questions there will probably be.
    pub of: usize,
    /// In the order in which they were asked.
    pub asked: Vec<Question>,
    pub load: Load,
}
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
pub struct Ended {
    pub at: i64,
    pub how: How,
}
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum How {
    Done,
    Failed,
    /// The user ended it.
    Stopped,
    /// Its program was closed before the run could end.
    Lost,
}
#[derive(Serialize, Clone, Default)]
pub struct Question {
    pub id: String,
    /// What it is about, in a few words.
    pub about: Option<String>,
    pub since: i64,
    /// When the answer came. Absent as well when the run ended before.
    pub ended: Option<i64>,
    /// The client gave no answer.
    pub failed: bool,
    /// Only while the client works on it.
    pub load: Option<Load>,
}
#[derive(Serialize)]
pub struct Program {
    pub pid: u32,
    pub label: String,
    /// The servers an editor starts for its own use.
    pub editor: bool,
    /// Started by a session that has ended.
    pub left: bool,
    pub since: i64,
    pub port: Option<u16>,
    pub load: Load,
    /// All programs in it.
    #[serde(skip)]
    pub pids: Vec<u32>,
}
/// Something that the project uses, and that other projects can use as well.
#[derive(Serialize, Clone, Debug)]
pub struct Service {
    /// Its address.
    pub id: String,
    /// What it is, when its program or its port says so.
    pub name: Option<String>,
    /// The program that answers, when the system says which one.
    pub program: Option<String>,
    /// Absent for this computer.
    pub host: Option<String>,
    pub port: u16,
    pub by: Vec<User>,
}
/// Who uses a service.
#[derive(Serialize, Clone, Default, Debug, PartialEq)]
pub struct User {
    pub session: Option<String>,
    /// The task in that session, or [`NOW`].
    pub task: Option<String>,
    /// The main one of the programs that no session has started.
    pub program: Option<u32>,
    /// Empty for the client itself.
    pub label: String,
    /// When it was last connected, and whether it is at this moment.
    pub at: i64,
    pub open: bool,
}
#[derive(Serialize, Clone, Debug)]
pub struct Tree {
    pub id: String,
    pub path: String,
    pub branch: Option<String>,
}
