//! The sessions of all clients on this computer, and the room that they take. `engines/disk` keeps
//! the list in memory while somebody looks at it, so that thousands of sessions are no problem.
use super::Programs;
use crate::{
    fault,
    fault::{Res, Text},
    helpers::{ask_with, fields, Follow, Steady, PATIENCE},
    home::World,
    paths::join,
    places::Places,
};
use serde_json::{json, value::RawValue, Value};
use std::{
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::Duration,
};

/// The folders of the projects, each with the ID of its agent.
pub type Repos = Vec<(String, String)>;

fn place(world: &World, repos: &Repos) -> Value {
    let places = Places::of(world);
    let cache = [("XDG_CACHE_HOME", ".cache"), ("XDG_STATE_HOME", ".local/state")];
    let cache = cache.map(|(name, usual)| {
        let dir = world.var(name).map_or_else(|| join(&[&world.home, usual]), str::to_owned);
        join(&[&dir, "opencode"])
    });
    let repos: Vec<Value> =
        repos.iter().map(|(id, root)| json!({ "id": id, "root": root })).collect();
    json!({
        "home": world.home, "neutral": places.neutral, "claude": world.claude(),
        "codex": world.codex(), "repos": repos, "opencode": places.opencode,
        "opencodeCache": cache, "temp": places.scratch, "own": world.data
    })
}
pub struct Disk {
    world: Arc<World>,
    program: Steady,
    /// The program looks again after each change, even when it has just looked.
    changes: AtomicU64,
}
impl Disk {
    pub fn new(world: &Arc<World>) -> Self {
        let program = Steady::new(world, "disk", &["serve"], Some("data"), 60);
        Disk { world: world.clone(), program, changes: AtomicU64::new(0) }
    }
    /// `op` is `totals`, `sessions` or `ids`, and `about` says which of them.
    pub fn ask(&self, repos: &Repos, op: &str, about: Value) -> Res<Box<RawValue>> {
        let mut question = fields(about);
        question.insert("op".into(), op.into());
        question.insert("at".into(), place(&self.world, repos));
        question.insert("changes".into(), self.changes.load(Ordering::Relaxed).into());
        self.program.raw(&question)
    }
    /// Compresses, restores or deletes sessions. Codex and OpenCode delete their own.
    pub fn change(
        &self,
        repos: &Repos,
        act: &str,
        ids: &Value,
        busy: &[String],
        run: &Programs,
        report: Option<Follow>,
    ) -> Res<Value> {
        let more = json!({ "op": "change", "act": act, "ids": ids, "busy": busy, "run": run });
        self.alter(repos, more, report)
    }
    /// Removes what nobody needs any more.
    pub fn clean(
        &self,
        repos: &Repos,
        parts: &Value,
        pack: Option<&Value>,
        busy: &[String],
        report: Option<Follow>,
    ) -> Res<Value> {
        let mut more = json!({ "op": "clean", "parts": parts, "busy": busy });
        if let Some(pack) = pack {
            more["pack"] = pack.clone();
        }
        self.alter(repos, more, report)
    }
    fn alter(&self, repos: &Repos, more: Value, report: Option<Follow>) -> Res<Value> {
        let mut request = fields(more);
        request.insert("at".into(), place(&self.world, repos));
        // Compressing many gigabytes takes minutes.
        let done = ask_with(&self.world, "disk", &[], request, report, Duration::from_secs(3600));
        self.changes.fetch_add(1, Ordering::Relaxed);
        let done = done.map_err(|e| match &e.0 {
            Text::Coded { params: Some(params), .. }
                if params.get("detail") == Some(&"space".into()) =>
            {
                fault!("diskFull")
            }
            _ => e,
        })?;
        Ok(serde_json::from_str(&done)?)
    }
    pub fn close(&self) {
        self.program.close();
    }
}
/// What the clients keep besides their sessions. `busy` names the sessions that run.
pub fn storage_parts(world: &World, repos: &Repos, busy: &[String]) -> Res<Box<RawValue>> {
    let request = json!({ "op": "parts", "at": place(world, repos), "busy": busy });
    let said = ask_with(world, "disk", &[], fields(request), None, PATIENCE)?;
    Ok(serde_json::from_str(&said)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn variables_move_what_opencode_keeps() {
        let make = |all: &[(&str, &str)]| {
            let own = all.iter().map(|(k, v)| (k.to_string(), v.to_string()));
            let base = [("FLEDGENT_HOME".to_owned(), "data".to_owned())];
            World::new("/me".into(), base.into_iter().chain(own)).unwrap()
        };
        let repos = vec![("ra-1".to_owned(), "/p".to_owned())];
        let v = place(&make(&[("XDG_CACHE_HOME", "/c")]), &repos);
        assert_eq!(v["opencodeCache"][0], join(&["/c", "opencode"]));
        assert_eq!(v["opencodeCache"][1], join(&["/me", ".local", "state", "opencode"]));
        assert_eq!(v["repos"][0]["id"], "ra-1");
    }
}
