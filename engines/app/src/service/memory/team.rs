//! Apply a live member's memory settings to all session requests.
use super::{Memory, Service};
use crate::{
    clients::profile::{Known, NOTES},
    fault,
    fault::Res,
    types::Client,
};
use fledgent_js as js;
use serde_json::{json, Value};

impl Memory {
    pub fn member_scope(&self, app: &Service, project: &str, member: &str) -> Res<Value> {
        let current = crate::team::member(&app.world, project, member)?;
        js::ensure(current["id"] == member)?;
        let share =
            current["memory"]["project"] == true && app.pool.get()?.get(project)?.shares_memory();
        Ok(json!({"member": member,"project":share}))
    }
    pub fn known_for_member(
        &self,
        app: &Service,
        project: &str,
        member: &str,
        client: Client,
    ) -> Res<Known> {
        let scope = self.member_scope(app, project, member)?;
        let q = json!({"op":"known","place":project,"client":client,"room":NOTES,"scope":scope});
        Ok(serde_json::from_value(self.question(app, q)?)?)
    }
    /// CLI mutations return just the note ID. Only the window can list, share or undo.
    pub fn write_member(
        &self,
        app: &Service,
        project: &str,
        member: &str,
        request: Value,
    ) -> Res<Value> {
        let q = json!({"op":"team","place":project,"member":member,"request":request});
        self.memories.change(q, self.at_for(app, Some(project))?)
    }
    /// The Team panel. Private notes remain usable when project sharing is disabled.
    pub fn team(&self, app: &Service, project: &str, member: &str, request: &Value) -> Res<Value> {
        if request["op"] == "share" && !app.pool.get()?.get(project)?.shares_memory() {
            return Err(fault!("memoryNotShared"));
        }
        let q = json!({"op":"team","place":project,"member":member,"request":request,"panel":true});
        if request["op"] == "list" {
            return self.question(app, q);
        }
        self.memories.change(q, self.at_for(app, Some(project))?)
    }
}
