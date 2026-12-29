//! More about what runs in a project than one look shows: the work in its sessions, what is usual
//! there, and how something is ended.
use super::{asks::LiveAsk, nothing, storage::word, Service};
use crate::{
    fault::Res,
    history::live::{end_programs, end_session, Maker},
    home::World,
    programs::hand_over,
    types::Agent,
};
use parking_lot::Mutex;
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

pub struct Running {
    maker: Maker,
    usual: Mutex<HashMap<String, (Instant, Box<RawValue>)>>,
}
impl Running {
    pub fn new(world: &Arc<World>) -> Self {
        Running { maker: Maker::new(world), usual: Mutex::default() }
    }
    pub fn ask(&self, app: &Arc<Service>, a: &Agent, q: LiveAsk) -> Res<Box<RawValue>> {
        let world = &app.world;
        match q {
            LiveAsk::LiveWork { sessions } => {
                return self.work(app, a, json!({ "work": sessions }));
            }
            LiveAsk::LiveFile { sessions, path } => {
                return self.work(app, a, json!({ "work": sessions, "file": path }));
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
            LiveAsk::LiveShow { port } => hand_over(&format!("http://localhost:{port}/"))?,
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
        let query = json!({ "agent": a.id, "sort": "new", "count": LAST, "own": true });
        let last = app.storage.sessions(app, query)?.list;
        let last: Vec<Value> = last
            .iter()
            .map(|s| json!({ "client": word(s, "client"), "key": word(s, "key") }))
            .collect();
        let found = self.work(app, a, json!({ "work": last, "whole": true }))?;
        self.usual.lock().insert(a.id.clone(), (Instant::now(), found.clone()));
        Ok(found)
    }
    pub fn close(&self) {
        self.maker.close();
    }
}
