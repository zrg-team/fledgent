//! Every client of a project knows the same. See docs/plans/CLIENT-SYNC.md.
use super::super::{memory::Done, Service};
use crate::{
    clients::profile::{refresh, Known, NOTES},
    fault::Res,
    types::{Agent, Client},
};
use serde_json::json;
use std::sync::Arc;

impl Service {
    /// What this client does not know of the memory that all clients of the project share. None when
    /// they do not share one. A session also starts when it cannot be read: then it is told how to
    /// ask for the list.
    pub fn known(&self, a: &Agent, client: Option<Client>) -> Option<Known> {
        if !a.shares_memory() {
            return None;
        }
        let q = json!({ "op": "known", "place": a.id, "client": client, "room": NOTES });
        serde_json::from_value(self.memory.question(self, q).ok()?).ok()?
    }
    /// One memory for all clients, or each its own again. What Fledgent has told them so far becomes
    /// notes, and the answer can take that back.
    pub fn share_memory(self: &Arc<Self>, a: &Agent, on: bool) -> Res<Done> {
        self.pool.get()?.change(&a.id, a.version, |x| {
            x.sync.get_or_insert_default().share = Some(on);
            refresh(&self.world, x)?;
            x.event("syncShare", if on { "on" } else { "off" });
            Ok(())
        })?;
        if !on {
            return Ok(Done::default());
        }
        self.memory.make(self, json!({ "op": "adopt", "place": a.id }))
    }
}
