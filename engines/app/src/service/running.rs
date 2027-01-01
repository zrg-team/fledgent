//! More about what runs in a project than one look shows: the work in its sessions, what is usual
//! there, and how something is ended.
use super::{
    asks::LiveAsk,
    builds::Builds,
    files, nothing,
    source::Sources,
    storage::{word, Stored},
    Service,
};
use crate::{
    fault::Res,
    history::live::{end_programs, end_session, Docks, Maker},
    home::World,
    programs::hand_over,
    types::Agent,
};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{
    json,
    value::{to_raw_value, RawValue},
    Value,
};
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

/// What is usual changes slowly, and finding it means reading many logs.
const USUAL_FOR: Duration = Duration::from_secs(600);
/// So many of the last sessions tell what is usual.
const LAST: usize = 40;
/// So many of them can have started a container that still is there.
const STARTERS: usize = 1000;

/// Keep the diff as raw JSON. A large patch can have thousands of rows.
#[derive(Deserialize)]
struct Change<'a> {
    #[serde(borrow)]
    file: Option<&'a RawValue>,
    project: bool,
}
#[derive(Serialize)]
struct Changed<'a> {
    file: Option<&'a RawValue>,
    #[serde(skip_serializing_if = "Option::is_none")]
    project: Option<files::Opened<'a>>,
}

/// The last sessions of a project, without what a client made for itself.
fn last(app: &Service, a: &Agent, count: usize) -> Res<Vec<Stored>> {
    let query = json!({ "agent": a.id, "sort": "new", "count": count, "own": true });
    Ok(app.storage.sessions(app, query)?.list)
}
/// The sessions that can have started a container.
fn starters(app: &Service, a: &Agent) -> Res<Vec<Value>> {
    let of = |s: &Stored| {
        let title = word(s, "title").or(word(s, "prompt"));
        let title = title.map(|t| t.chars().take(120).collect::<String>());
        json!({ "client": word(s, "client"), "key": word(s, "key"), "title": title })
    };
    Ok(last(app, a, STARTERS)?.iter().map(of).collect())
}

pub struct Running {
    maker: Maker,
    docks: Docks,
    builds: Builds,
    sources: Sources,
    usual: Mutex<HashMap<String, (Instant, Box<RawValue>)>>,
}
impl Running {
    pub fn new(world: &Arc<World>) -> Self {
        Running {
            maker: Maker::new(world),
            docks: Docks::new(world),
            builds: Builds::new(world),
            sources: Sources::new(world),
            usual: Mutex::default(),
        }
    }
    pub fn ask(&self, app: &Arc<Service>, a: &Agent, q: LiveAsk) -> Res<Box<RawValue>> {
        let world = &app.world;
        match q {
            LiveAsk::LiveWork { sessions } => {
                return self.work(app, a, json!({ "work": sessions }));
            }
            LiveAsk::LiveFile { sessions, path } => {
                let reply = self.work(app, a, json!({ "work": sessions, "file": path }))?;
                let Change { file, project } = serde_json::from_str(reply.get())?;
                // A deleted or hidden file can still have a useful patch.
                let project = if project {
                    files::changed(&a.root, &path, file.is_some()).ok()
                } else {
                    None
                };
                return Ok(to_raw_value(&Changed { file, project })?);
            }
            LiveAsk::LiveUsual => return self.usual(app, a),
            LiveAsk::LiveEndTask { session, task } => {
                end_programs(world, &a.root, json!({ "session": session, "task": task }))?
            }
            LiveAsk::LiveEndProgram { pid, since } => {
                end_programs(world, &a.root, json!({ "program": pid, "since": since }))?
            }
            LiveAsk::LiveEndSession { client, key } => end_session(world, client, &key)?,
            LiveAsk::LivePage { port } => {
                return Ok(to_raw_value(&app.previews.page(app, a, port)?)?);
            }
            LiveAsk::LiveAnswer { terminal, ask, answers } => {
                app.answers.give(app, a, &terminal, &ask, &answers)?
            }
            LiveAsk::LiveShow { port } => hand_over(&format!("http://localhost:{port}/"))?,
            LiveAsk::LiveContainers { search } => {
                let search = search.unwrap_or_default().then(|| starters(app, a)).transpose()?;
                return self.docks.look(&a.root, search);
            }
            LiveAsk::LiveContainerLog { container, from } => {
                return self.docks.log(&a.root, &container, from);
            }
            LiveAsk::LiveContainer { container, how } => {
                self.docks.act(&a.root, &container, &how, starters(app, a)?)?
            }
            LiveAsk::LiveBuilds => return self.builds.look(a),
            LiveAsk::LiveBuild { build } => return self.builds.jobs(a, &build),
            LiveAsk::LiveSource { sessions } => {
                return self.sources.look(a, sessions.unwrap_or_default(), &self.maker);
            }
            LiveAsk::LiveCommit { tree, commit } => return self.sources.commit(a, &tree, &commit),
            LiveAsk::LiveDiff { tree, path, from, commit } => {
                return self.sources.diff(a, &tree, &path, from.as_deref(), commit.as_deref());
            }
        }
        nothing()
    }
    fn work(&self, app: &Service, a: &Agent, about: Value) -> Res<Box<RawValue>> {
        self.maker.work(&a.root, &app.pool.get()?.rates()?, about)
    }
    /// The figures of the last sessions of a project.
    fn usual(&self, app: &Service, a: &Agent) -> Res<Box<RawValue>> {
        if let Some((_, known)) =
            self.usual.lock().get(&a.id).filter(|(at, _)| at.elapsed() < USUAL_FOR)
        {
            return Ok(known.clone());
        }
        let last: Vec<Value> = last(app, a, LAST)?
            .iter()
            .map(|s| json!({ "client": word(s, "client"), "key": word(s, "key") }))
            .collect();
        let found = self.work(app, a, json!({ "work": last, "whole": true }))?;
        self.usual.lock().insert(a.id.clone(), (Instant::now(), found.clone()));
        Ok(found)
    }
    pub fn close(&self) {
        self.maker.close();
        self.docks.close();
        self.builds.close();
    }
}
