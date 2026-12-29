//! What this program is doing now. The interface shows it, and so do other programs of this app.
use super::Service;
use crate::{
    fault::Res,
    helpers::{fields, Follow},
    home::random,
    types::now,
};
use parking_lot::Mutex;
use serde_json::{json, Map, Value};
use std::{
    sync::{
        mpsc::{channel, RecvTimeoutError},
        Arc,
    },
    thread,
    time::Duration,
};

/// Counts and names only, and gone when it ends.
pub type Work = Map<String, Value>;
/// A request and a scan by the app itself can overlap.
#[derive(Default)]
pub struct Works(Mutex<Vec<Arc<Mutex<Work>>>>);
impl Works {
    fn all(&self) -> Vec<Work> {
        self.0.lock().iter().map(|work| work.lock().clone()).collect()
    }
    /// Something is done for this agent now.
    pub fn is_busy(&self, id: &str) -> bool {
        self.all().iter().any(|w| w.get("id").is_some_and(|x| x == id))
    }
}
impl Service {
    /// Tells the interface what a long request is doing until it ends. `auto` means that nobody
    /// asked for it just now.
    pub fn follow<T>(
        &self,
        op: &str,
        id: Option<&str>,
        auto: bool,
        then: impl FnOnce(Follow) -> Res<T>,
    ) -> Res<T> {
        // A test saves its answers as one of its own steps.
        let drives = |w: &Work| w["op"] == "drive" && w.get("id").and_then(Value::as_str) == id;
        if self.works.all().iter().any(drives) {
            return then(&|_| {});
        }
        let key = random(8);
        let mut work = fields(json!({ "key": key, "op": op }));
        if let Some(id) = id {
            work.insert("id".into(), id.into());
        }
        work.extend(fields(json!({
            "auto": auto, "phase": "finding", "since": now(), "files": 0, "of": 0, "bytes": 0,
            "total": 0, "sessions": 0
        })));
        let work = Arc::new(Mutex::new(work));
        self.works.0.lock().push(work.clone());
        // It goes away again also when the work panics.
        let _gone = Gone { app: self, work: work.clone() };
        let report = |now: Work| work.lock().extend(now);
        let (end, ended) = channel::<()>();
        thread::scope(|scope| {
            // Short work never gets shared. A busy database only means that others see it later.
            let (work, key) = (&work, &key);
            scope.spawn(move || {
                let mut shared = false;
                while ended.recv_timeout(Duration::from_secs(1)) == Err(RecvTimeoutError::Timeout) {
                    let now = Value::Object(work.lock().clone());
                    shared |= self.pool.get().and_then(|store| store.share(&now)).is_ok();
                }
                if shared {
                    let _ = self.pool.get().and_then(|store| store.unshare(key));
                }
            });
            let _end = end;
            then(&report)
        })
    }
    /// All work of this app: here, in the background and in a terminal.
    pub fn progress(&self) -> Res<Vec<Value>> {
        let mut all: Vec<Value> = self.works.all().into_iter().map(Value::Object).collect();
        let others = self.pool.get()?.shared()?;
        let own: Vec<Value> = all.iter().map(|w| w["key"].clone()).collect();
        all.extend(others.into_iter().filter(|x| !own.contains(&x["key"])));
        Ok(all)
    }
}
struct Gone<'a> {
    app: &'a Service,
    work: Arc<Mutex<Work>>,
}
impl Drop for Gone<'_> {
    fn drop(&mut self) {
        self.app.works.0.lock().retain(|w| !Arc::ptr_eq(w, &self.work));
    }
}
