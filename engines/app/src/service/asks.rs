//! What the interface can ask and change. `packages/contracts` has the rules, and `schema` checks
//! them before anything gets here.
use super::{
    setup::SetUp,
    sync::{GuideDecisions, Pick},
};
use crate::{
    clients::dialog::Answer,
    schema,
    terminal::Size,
    types::{Client, Rule, RunOptions},
    written::Choice,
};
use fledgent_js as js;
use indexmap::IndexMap;
use serde::Deserialize;
use serde_json::{Map, Value};

/// A part of a conversation, or the end of it.
#[derive(Deserialize)]
pub struct Looked {
    pub client: Client,
    pub key: String,
    /// The project whose folder it runs in.
    pub agent: Option<String>,
    pub task: Option<String>,
    pub from: u64,
    pub at: Option<Value>,
}
#[derive(Deserialize)]
pub struct Find {
    pub client: Client,
    pub key: String,
    pub task: Option<String>,
    pub text: String,
    pub tools: Option<bool>,
    pub role: Option<String>,
}
/// Goes on with a session of any window or of an earlier day.
#[derive(Deserialize, Clone)]
pub struct Move {
    pub options: Option<RunOptions>,
    pub client: Client,
    pub key: String,
    /// The project that takes it. Without one it is the one of its folder.
    pub agent: Option<String>,
    /// A session that works right now is stopped, or comes over when it is done: `stop`, `wait`
    pub busy: Option<String>,
    pub size: Option<Size>,
}
#[derive(Deserialize)]
pub struct File {
    pub name: String,
    /// In Base64
    pub data: String,
}
#[derive(Deserialize)]
pub struct Start {
    pub options: Option<RunOptions>,
    pub member: Option<String>,
    pub agent: String,
    pub client: Client,
    pub task: Option<String>,
    pub files: Option<Vec<File>>,
    pub resume: Option<String>,
    pub size: Option<Size>,
    pub optimize: Option<bool>,
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum TerminalAsk {
    TerminalRead {
        id: String,
        from: u64,
        now: Option<bool>,
    },
    TerminalList {
        since: Option<u64>,
    },
    TerminalStart(Start),
    TerminalModels {
        client: Client,
    },
    /// The installer of a client, or with `service` its own sign in.
    TerminalGet {
        client: Client,
        service: Option<String>,
        size: Option<Size>,
    },
    /// The terminals of a project that somebody works in themselves.
    TerminalShells {
        agent: String,
    },
    /// The shells that are on this computer.
    TerminalShellKinds,
    TerminalShellStart {
        agent: String,
        folder: Option<String>,
        shell: String,
        size: Option<Size>,
    },
    TerminalElsewhere {
        since: Option<u64>,
    },
    TerminalView(Looked),
    TerminalCompacts {
        sessions: Value,
    },
    TerminalFind(Find),
    TerminalSearch {
        text: String,
        from: u64,
        /// Which sessions are looked through, in the words of `StorageAsk`.
        #[serde(flatten)]
        which: Map<String, Value>,
    },
    TerminalMove(Move),
    TerminalStay {
        client: Client,
        key: String,
    },
    /// Something for one terminal, which passes it on.
    #[serde(other)]
    Other,
}
/// A session of a client, by the ID that the client gave it.
#[derive(Deserialize, serde::Serialize)]
pub struct ResultSession {
    pub client: Client,
    pub key: String,
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum PreviewAsk {
    PreviewList {
        session: Option<ResultSession>,
    },
    PreviewRead {
        path: String,
    },
    PreviewOpen {
        path: String,
        locale: Option<String>,
        generated: Option<ResultSession>,
        work: Option<bool>,
    },
    PreviewStill {
        path: String,
    },
    PreviewRun {
        install: Option<bool>,
    },
    PreviewStop,
    PreviewShow {
        path: String,
        r#where: Where,
        locale: Option<String>,
        generated: Option<ResultSession>,
    },
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Where {
    Browser,
    Folder,
    Program,
}

/// More about what runs in the folder of an agent. The sessions are passed on as they came.
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum LiveAsk {
    LiveWork { sessions: Value },
    LiveFile { sessions: Value, path: String },
    LiveUsual,
    LiveEndTask { session: String, task: String },
    LiveEndProgram { pid: u32, since: i64 },
    LiveEndSession { client: Client, key: String },
    LivePage { port: u16 },
    LiveShow { port: u16 },
    LiveContainers { search: Option<bool> },
    LiveContainer { container: String, how: String },
    LiveContainerLog { container: String, from: i64 },
    LiveBuilds,
    LiveBuild { build: String },
    LiveSource { sessions: Option<Vec<Writer>> },
    LiveCommit { tree: String, commit: String },
    LiveDiff { tree: String, path: String, from: Option<String>, commit: Option<String> },
    LiveAnswer { terminal: String, ask: String, answers: Vec<Answer> },
}

/// A session that runs, with the worktree in which it works.
#[derive(Deserialize, Clone, PartialEq)]
pub struct Writer {
    pub client: Client,
    pub key: String,
    pub tree: Option<String>,
}
#[derive(Deserialize)]
pub struct Make {
    pub git: bool,
}
#[derive(Deserialize)]
pub struct New {
    pub name: String,
    pub root: String,
    /// Without one, the app takes the one that it suggests.
    pub client: Option<Client>,
    pub icon: Option<Value>,
    pub make: Option<Make>,
    /// Where the files of the project go. Without one, Fledgent keeps them.
    pub files: Option<Choice>,
    /// The source controls whose rule can count for more than this project.
    pub agreed: Option<Vec<String>>,
}
#[derive(Deserialize)]
pub struct Order {
    pub app: String,
    pub client: Client,
    pub brief: Option<String>,
    /// The parts that the user wants. Without them the app gets all of its parts.
    pub skills: Option<Vec<crate::contracts::Picked>>,
    pub tools: Option<Vec<String>>,
    /// Skills whose warnings the user has read and accepted.
    pub risks: Option<Vec<String>>,
}
#[derive(Deserialize)]
pub struct Drop {
    pub app: String,
    /// Also take away what only this app brought along.
    pub skills: bool,
    pub tools: bool,
}
#[derive(Deserialize)]
pub struct Spec {
    pub spec: Value,
    pub protect: Option<Value>,
    pub enable: Option<bool>,
    pub replace: Option<String>,
}
/// Whether memories get better without a question, in one place or in all of them.
#[derive(Deserialize)]
pub struct Alone {
    pub place: Option<String>,
    pub on: bool,
    /// Null is the client that has written most of them. Without it, that stays as it was.
    #[serde(default, with = "serde_with::rust::double_option")]
    pub client: Option<Option<Client>>,
    pub language: String,
}
#[derive(Deserialize)]
#[serde(untagged)]
pub enum OneOrMany {
    One(String),
    Many(Vec<String>),
}
/// A request that changes something. Most are for one agent, whose ID and version `Subject` has.
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Request {
    List,
    LockVault,
    Create(New),
    Price {
        rate: Value,
        remove: Option<bool>,
    },
    CostScan {
        all: bool,
        live: Option<bool>,
        auto: Option<bool>,
    },
    StorageChange {
        act: String,
        ids: Value,
    },
    StorageClean {
        parts: Value,
        pack: Option<Value>,
    },
    MemorySave,
    MemoryRemove,
    MemoryRestore {
        token: OneOrMany,
    },
    MemorySwitch {
        client: Client,
        on: bool,
    },
    MemoryLook {
        place: Option<String>,
        client: Option<Client>,
        language: String,
        missed: Option<bool>,
        words: Option<bool>,
    },
    MemoryStop,
    MemoryApply {
        place: String,
        change: Option<String>,
        right: Option<usize>,
    },
    MemoryLeave {
        place: String,
        change: String,
        back: Option<bool>,
    },
    MemoryAuto(Alone),
    RelocateProject {
        root: String,
    },
    RestoreProfile {
        client: Client,
        revision: String,
    },
    RemoveAgent,
    UnlockVault {
        passphrase: String,
    },
    ChangePasscode {
        current: String,
        next: String,
    },
    ForgetMcpKey {
        local_id: String,
    },
    SaveMcp(Spec),
    DeleteMcp {
        local_id: String,
    },
    RouteTools {
        key: String,
    },
    CheckSkills,
    TestSkills {
        client: Client,
        ids: Vec<String>,
    },
    KeepSkill {
        skill: String,
        keep: bool,
    },
    InstallSkill {
        from: Value,
        clients: Vec<Client>,
        scope: String,
        risk: Option<bool>,
    },
    RestoreSkill {
        removed: String,
    },
    RemoveSkills {
        ids: Vec<String>,
    },
    UseApp(Order),
    DropApp(Drop),
    SleepAuto {
        enabled: bool,
    },
    Sleep,
    Answers {
        answers: IndexMap<String, String>,
    },
    Distill {
        file: String,
        query: String,
    },
    ReadDocuments {
        add: Option<Vec<String>>,
        file: Option<String>,
        topic: Option<String>,
    },
    Documents {
        remove: Option<String>,
        every: Option<f64>,
    },
    Grow {
        sessions: Option<bool>,
        documents: Option<bool>,
        now: Option<bool>,
    },
    TestDrafts {
        names: Vec<String>,
        client: Client,
    },
    StopTests,
    Resolve {
        accept: bool,
    },
    RemoveSkill {
        name: String,
    },
    DocumentDraft {
        names: Vec<String>,
        accept: bool,
    },
    Drive {
        client: Client,
        limit: Option<u64>,
        locale: Option<String>,
        size: Option<Size>,
    },
    RunDefaults {
        client: Client,
        options: RunOptions,
        #[serde(default)]
        make_default: bool,
    },
    Launch {
        client: Client,
        options: Option<RunOptions>,
        task: Option<String>,
    },
    Scan {
        source: String,
        auto: Option<bool>,
    },
    QuickLearn,
    Route {
        key: String,
        enabled: bool,
    },
    Install {
        client: Client,
    },
    Auto {
        enabled: bool,
        interval: f64,
        source: String,
    },
    SetIcon {
        icon: Option<Value>,
    },
    SetMode {
        mode: String,
    },
    Instructions {
        text: String,
        previous: Option<String>,
        decisions: Option<GuideDecisions>,
    },
    OnDemand {
        enabled: bool,
    },
    AllowMoreSkills,
    Builds {
        enabled: bool,
    },
    ServerUse {
        key: String,
        used: bool,
    },
    SkillUse {
        skills: Vec<String>,
        used: bool,
    },
    InstallServer {
        key: String,
        client: Client,
    },
    Freehand {
        enabled: bool,
    },
    Messages {
        enabled: bool,
    },
    MessageLimit {
        /// Null lets them send as many as they want.
        most: Option<f64>,
    },
    AutoProfiles {
        enabled: bool,
    },
    SyncShare {
        on: bool,
    },
    SyncSolve {
        picks: Option<Vec<Pick>>,
        rest: Option<Rule>,
    },
    SyncUndo {
        gaps: Vec<String>,
    },
    SyncLeave {
        gap: String,
        back: Option<bool>,
    },
    SyncAuto {
        rule: Option<Rule>,
        project: Option<bool>,
    },
    SetUp(SetUp),
    Rollback,
    Review {
        action: String,
        key: String,
    },
}
/// What is the same in most requests.
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Subject {
    pub op: String,
    pub id: Option<String>,
    pub version: Option<f64>,
    /// The app does it by itself.
    pub auto: Option<bool>,
}
/// Checks a request, and gives it back in its checked form as well.
pub fn read<T: serde::de::DeserializeOwned>(
    name: &str,
    raw: Value,
) -> Result<(T, Value), js::Wrong> {
    let known = schema::check(name, raw)?;
    Ok((T::deserialize(&known)?, known))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::contracts::ALL;
    use serde_json::json;
    /// Every request of the contracts has its place here.
    #[test]
    fn every_request_is_known() {
        let names = |name: &str| -> Vec<String> {
            let row = &ALL.schemas[ALL.names[name]];
            row["of"].as_object().unwrap().keys().cloned().collect()
        };
        let mut seen = 0;
        for op in names("Request") {
            let e = serde_json::from_value::<Request>(json!({ "op": op })).err();
            let text = e.map(|e| e.to_string()).unwrap_or_default();
            assert!(!text.contains("unknown variant"), "{op}: {text}");
            seen += 1;
        }
        assert!(seen > 40);
        for op in names("PreviewAsk") {
            let e = serde_json::from_value::<PreviewAsk>(json!({ "op": op })).err();
            assert!(!e.map(|e| e.to_string()).unwrap_or_default().contains("unknown variant"));
        }
        for op in names("LiveAsk") {
            let e = serde_json::from_value::<LiveAsk>(json!({ "op": op })).err();
            assert!(!e.map(|e| e.to_string()).unwrap_or_default().contains("unknown variant"));
        }
    }
    #[test]
    fn requests_are_checked_and_read() {
        let raw = json!({ "op": "deleteMcp", "id": format!("ra-{}", "0".repeat(24)), "version": 2, "localId": "a".repeat(32) });
        let (r, known): (Request, Value) = read("Request", raw).unwrap();
        assert!(matches!(r, Request::DeleteMcp { local_id } if local_id.len() == 32));
        let subject = Subject::deserialize(&known).unwrap();
        assert!(
            subject.id.is_some_and(|id| id.starts_with("ra-0")) && subject.version == Some(2.0)
        );
        assert!(read::<Request>("Request", json!({ "op": "list", "more": 1 })).is_err());
        let q = json!({ "op": "terminalStop", "id": "0123456789abcdef" });
        assert!(matches!(read("TerminalAsk", q).unwrap().0, TerminalAsk::Other));
    }
}
