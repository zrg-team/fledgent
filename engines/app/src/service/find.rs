//! The search of the app: names, and files by their name and by their text. `engines/find` does the
//! work and only knows the folders that it is given here, which are those of the projects.
use super::Service;
use crate::{
    fault::Res,
    helpers::{fields, Steady},
    home::World,
    project::folder_there,
};
use serde_json::{json, value::RawValue, Value};
use std::sync::Arc;

pub struct Finds(Steady);
impl Finds {
    pub fn new(world: &Arc<World>) -> Self {
        Finds(Steady::new(world, "find", &[], Some("data"), 30))
    }
    /// `q` is a checked `FindAsk`.
    pub fn ask(&self, app: &Service, q: Value) -> Res<Box<RawValue>> {
        let mut q = fields(q);
        let op = match q["op"].as_str() {
            Some("findNames") => return self.send(q, "names"),
            Some("findRunning") => return self.send(q, "running"),
            Some("findFiles") => "files",
            _ => "lines",
        };
        let only = q.remove("project");
        let only = only.as_ref().and_then(Value::as_str);
        let roots = app.pool.get()?.roots()?.into_iter();
        let roots = roots.filter(|(id, _)| only.is_none_or(|only| only == id));
        // One folder that is gone must not hold up the others.
        let roots = roots.filter(|(_, root)| folder_there(root));
        let roots: Vec<Value> = roots.map(|(id, root)| json!({ "id": id, "path": root })).collect();
        q.insert("roots".into(), roots.into());
        self.send(q, op)
    }
    fn send(&self, mut q: serde_json::Map<String, Value>, op: &str) -> Res<Box<RawValue>> {
        q.insert("op".into(), op.into());
        self.0.raw(&q)
    }
    pub fn close(&self) {
        self.0.close();
    }
}
