//! What runs now, what a session says and what it has made. `engines/live` finds it.
use crate::{
    clients::dialog::Asks,
    fault,
    fault::{Fault, Res, Text},
    helpers::{ask_with, fields, Steady},
    home::World,
    paths::join,
    places::{asked, sessions, Places},
    types::Client,
};
use serde::Deserialize;
use serde_json::{json, value::RawValue, Map, Value};
use std::{sync::Arc, time::Duration};

fn place(world: &World) -> Map<String, Value> {
    let mut all = fields(json!({
        "home": world.home, "neutral": Places::of(world).neutral, "runs": asked(world),
        "own": std::process::id()
    }));
    all.extend(sessions(world));
    all
}
/// The program has said that there is no such log.
fn is_gone(e: &Fault) -> bool {
    matches!(&e.0, Text::Coded { params: Some(params), .. } if params.get("detail") == Some(&"gone".into()))
}

/// What a look found, as far as this program itself uses it.
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Live {
    pub sessions: Vec<Session>,
    pub trees: Vec<Tree>,
}
#[derive(Deserialize)]
pub struct Tree {
    pub id: String,
    pub branch: Option<String>,
}
#[derive(Deserialize)]
pub struct Session {
    pub client: Client,
    /// The client's own ID.
    pub key: Option<String>,
    /// The terminal of the app that shows it.
    pub terminal: Option<String>,
    pub name: Option<String>,
    pub title: Option<String>,
    pub prompt: Option<String>,
    pub state: String,
    pub since: f64,
    pub started: f64,
    pub model: Option<String>,
    pub context: f64,
    pub window: Option<f64>,
    pub tree: Option<String>,
    /// What it asks the user, and the whole command that it waits for.
    pub asks: Option<Asks>,
    pub command: Option<String>,
    pub doing: Box<RawValue>,
    pub steps: Vec<Box<RawValue>>,
    pub beat: Box<RawValue>,
    pub tasks: Vec<Map<String, Value>>,
    pub past: Vec<Map<String, Value>>,
    /// Only in a look at all folders: where it has to go on, and what shows it.
    pub dir: Option<String>,
    /// `terminal`, `app` or `agent`
    pub host: Option<String>,
    pub app: Option<String>,
}
impl Session {
    pub fn is(&self, client: Client, key: &str) -> bool {
        self.client == client && self.key.as_deref() == Some(key)
    }
}
/// A run of Fledgent itself, as far as this program uses it.
#[derive(Deserialize, Clone)]
pub struct Ran {
    pub id: String,
    pub op: String,
    pub agent: Option<String>,
    pub client: Client,
    pub since: f64,
    pub ended: Option<RanUntil>,
    /// Everything about it, for passing it on.
    #[serde(skip)]
    pub all: Box<RawValue>,
}
#[derive(Deserialize, Clone)]
pub struct RanUntil {
    pub at: f64,
    /// `done`, `failed`, `stopped` or `lost`
    pub how: String,
}

/// A look takes milliseconds. Only the first one reads whole logs.
pub struct Watcher {
    world: Arc<World>,
    program: Steady,
    /// Another one for the conversation on the page, which must not wait for a first look at others.
    reader: Steady,
}
impl Watcher {
    pub fn new(world: &Arc<World>) -> Self {
        let new = || Steady::new(world, "live", &[], Some("live"), 60);
        Watcher { world: world.clone(), program: new(), reader: new() }
    }
    /// What runs in a folder, or in any folder when none is given, without what it does.
    pub fn look(&self, root: Option<&str>) -> Res<Box<RawValue>> {
        let mut question = place(&self.world);
        if let Some(root) = root {
            question.insert("root".into(), root.into());
        }
        self.program.raw(&question)
    }
    /// What runs in each of these folders, in their order. None for one that cannot be looked at.
    pub fn looks(&self, roots: &[String]) -> Res<Vec<Option<Live>>> {
        let mut question = place(&self.world);
        question.insert("roots".into(), json!(roots));
        self.program.ask(&question)
    }
    /// The runs of Fledgent itself. `kept` is the folder with their files.
    pub fn runs(&self, kept: &str) -> Res<Vec<Ran>> {
        let all: Vec<Box<RawValue>> = self.program.ask(&json!({ "kept": kept }))?;
        let read =
            |all: Box<RawValue>| Ok(Ran { all: all.clone(), ..serde_json::from_str(all.get())? });
        all.into_iter().map(read).collect()
    }
    /// The sessions in any folder.
    pub fn everywhere(&self) -> Res<Vec<Session>> {
        Ok(serde_json::from_str::<Live>(self.look(None)?.get())?.sessions)
    }
    /// What a session or a sub-agent says, or what a command writes to `output`. That path has to
    /// come from an earlier look. `run` is the file of a run of Fledgent itself.
    pub fn view(&self, view: Value) -> Res<Box<RawValue>> {
        let mut question = sessions(&self.world);
        question.insert("view".into(), view);
        // The client has deleted its log, or it never wrote one.
        self.reader.raw(&question).map_err(|e| if is_gone(&e) { fault!("viewGone") } else { e })
    }
    pub fn close(&self) {
        self.program.close();
        self.reader.close();
    }
}

/// Finds words in conversations. It has a program of its own, so that no look waits for it.
pub struct Finder {
    world: Arc<World>,
    program: Steady,
}
impl Finder {
    pub fn new(world: &Arc<World>) -> Self {
        let program = Steady::new(world, "live", &["find"], Some("live"), 60);
        Finder { world: world.clone(), program }
    }
    /// Up to `most` rows of each session in the question, for those that have the words.
    pub fn find<T: serde::de::DeserializeOwned>(&self, find: Value) -> Res<T> {
        let mut question = sessions(&self.world);
        question.insert("find".into(), find);
        self.program.ask(&question)
    }
    pub fn compacts(&self, list: Value) -> Res<Box<RawValue>> {
        let mut question = sessions(&self.world);
        question.insert("compacts".into(), list);
        self.program.raw(&question)
    }
    pub fn close(&self) {
        self.program.close();
    }
}

/// Finds what sessions have made and how much work was in them. That reads whole projects and logs, so
/// it has its own program, too.
pub struct Maker {
    world: Arc<World>,
    program: Steady,
}
impl Maker {
    pub fn new(world: &Arc<World>) -> Self {
        Maker { world: world.clone(), program: Steady::new(world, "live", &["made"], None, 60) }
    }
    /// What it has made and changed in a project. Nothing when its client keeps no log of it.
    pub fn made<T: serde::de::DeserializeOwned>(&self, root: &str, session: Value) -> Res<T> {
        let mut question = sessions(&self.world);
        question.insert("root".into(), root.into());
        question.extend(fields(session));
        match self.program.ask(&question) {
            Err(e) if is_gone(&e) => {
                Ok(serde_json::from_value(json!({ "files": [], "more": 0, "site": null }))?)
            }
            done => done,
        }
    }
    /// The figures and the files of the sessions in `about`, by the prices of the user.
    pub fn work(&self, root: &str, rates: &[Value], about: Value) -> Res<Box<RawValue>> {
        let mut question = sessions(&self.world);
        question.insert("root".into(), root.into());
        question.insert("rates".into(), rates.into());
        question.extend(fields(about));
        self.program.raw(&question)
    }
    /// For each of the files the place of the session in `wrote` whose command has written it.
    pub fn wrote(&self, roots: &[&str], wrote: Value, files: Value) -> Res<Vec<Option<usize>>> {
        let mut question = sessions(&self.world);
        question.extend(fields(json!({ "roots": roots, "wrote": wrote, "files": files })));
        self.program.ask(&question)
    }
    pub fn close(&self) {
        self.program.close();
    }
}

/// The containers of a project. The program that runs them can take its time to answer, so no look waits
/// for this one either.
pub struct Docks {
    world: Arc<World>,
    program: Steady,
}
impl Docks {
    pub fn new(world: &Arc<World>) -> Self {
        let program = Steady::new(world, "live", &["docker"], Some("live"), 60);
        Docks { world: world.clone(), program }
    }
    /// The same settings that `docker` itself reads.
    fn question(&self, root: &str, more: Value) -> Map<String, Value> {
        let w = &self.world;
        let folder =
            w.var("DOCKER_CONFIG").map_or_else(|| join(&[&w.home, ".docker"]), str::to_owned);
        let mut all = place(w);
        all.insert("root".into(), root.into());
        all.insert("docker".into(), json!({ "folder": folder, "host": w.var("DOCKER_HOST") }));
        all.extend(fields(more));
        all
    }
    /// With `sessions` it also finds those that one of them has started.
    pub fn look(&self, root: &str, sessions: Option<Vec<Value>>) -> Res<Box<RawValue>> {
        self.program.raw(&self.question(root, json!({ "sessions": sessions })))
    }
    /// What it has written after `from`.
    pub fn log(&self, root: &str, container: &str, from: i64) -> Res<Box<RawValue>> {
        let question = json!({ "log": { "container": container, "from": from } });
        let said = self.program.raw(&self.question(root, question));
        said.map_err(|e| if is_gone(&e) { fault!("viewGone") } else { e })
    }
    /// Stops or starts one, if it belongs to the project. It can take a while until one has ended, so
    /// this has a program for itself.
    pub fn act(&self, root: &str, container: &str, how: &str, sessions: Vec<Value>) -> Res<()> {
        #[derive(Deserialize)]
        struct Done {
            done: bool,
            why: Option<String>,
            says: Option<String>,
        }
        let act = json!({ "sessions": sessions, "act": { "container": container, "how": how } });
        let question = self.question(root, act);
        let wait = Duration::from_secs(90);
        let said = ask_with(&self.world, "live", &["docker"], question, None, wait)?;
        let Said { live } = serde_json::from_str::<Said<Done>>(&said)?;
        match live {
            Some(Done { done: true, .. }) => Ok(()),
            Some(Done { says: Some(says), .. }) => Err(fault!("containerSays", detail = says)),
            Some(Done { why: Some(_), .. }) => Err(fault!("containerGone")),
            _ => Err(fault!("containerStays")),
        }
    }
    pub fn close(&self) {
        self.program.close();
    }
}
#[derive(Deserialize)]
struct Said<T> {
    live: Option<T>,
}

/// Null when it has ended, or else a word that says why not.
fn end(world: &World, what: Value) -> Res<Option<String>> {
    #[derive(Deserialize)]
    struct Ended {
        ended: bool,
        why: Option<String>,
    }
    let mut question = place(world);
    question.extend(fields(what));
    // It lists all programs, which takes long while agents use the whole computer.
    let said = ask_with(world, "live", &["end"], question, None, Duration::from_secs(90))?;
    let Ended { ended, why } = serde_json::from_str(&said)?;
    Ok(why.filter(|why| !ended && why != "gone"))
}
/// Closes the client that shows a session in a terminal outside the app.
pub fn end_session(world: &World, client: Client, key: &str) -> Res<()> {
    match end(world, json!({ "client": client.name(), "key": key }))?.as_deref() {
        None => Ok(()),
        Some("own") => Err(fault!("moveOwn")),
        _ => Err(fault!("moveStays")),
    }
}
/// Ends programs in a project: `session` with its `task`, or `program` and when that began.
pub fn end_programs(world: &World, root: &str, what: Value) -> Res<()> {
    let mut what = fields(what);
    what.insert("root".into(), root.into());
    match end(world, what.into())?.as_deref() {
        None => Ok(()),
        Some("own") => Err(fault!("endOwn")),
        _ => Err(fault!("endStays")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_question_about_one_session_says_only_where_the_logs_are() {
        let vars = [("FLEDGENT_HOME".to_owned(), "data".to_owned())];
        let w = World::new("/me".into(), vars).unwrap();
        let keys: Vec<String> = sessions(&w).keys().cloned().collect();
        assert_eq!(keys, ["claude", "archive", "codex", "opencode"]);
        assert!(place(&w).contains_key("neutral"));
        assert!(is_gone(&fault!("scannerFailed", detail = "gone")));
        assert!(
            !is_gone(&fault!("scannerFailed", detail = "other")) && !is_gone(&fault!("viewGone"))
        );
    }
}
