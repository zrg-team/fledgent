//! Resolve a member only inside its own project. The name is a label, never authority.
use super::{
    profile::{Known, Told},
    routes::{member_entry, registry, Entry},
    start::{instructions, Going},
    vault,
};
use crate::{
    fault,
    fault::Res,
    home::World,
    service::Service,
    store::Store,
    team,
    types::{Agent, Client},
};
use fledgent_js as js;
use serde::Deserialize;
use std::collections::{BTreeMap, HashSet};

pub const SESSION_MEMBER: &str = "FLEDGENT_SESSION_MEMBER";

#[derive(Debug, Deserialize, PartialEq)]
pub struct Selection {
    pub project: bool,
    pub own: Vec<String>,
    pub off: Vec<String>,
}
impl Selection {
    pub fn includes(&self, name: &str) -> bool {
        (self.project || self.own.iter().any(|s| s == name)) && !self.off.iter().any(|s| s == name)
    }
}

#[derive(Debug, Deserialize, PartialEq)]
pub struct Skills {
    #[serde(flatten)]
    pub selection: Selection,
    pub texts: BTreeMap<String, String>,
    #[serde(default)]
    pub packages: BTreeMap<String, String>,
}
impl Skills {
    pub fn own(&self) -> impl Iterator<Item = (&str, &str)> {
        self.texts
            .iter()
            .filter(|(name, _)| self.selection.own.contains(name) && self.selection.includes(name))
            .map(|(name, text)| (&**name, &**text))
    }
    pub fn from_project(&self, name: &str) -> bool {
        self.selection.includes(name)
            && !((self.texts.contains_key(name) || self.packages.contains_key(name))
                && self.selection.own.iter().any(|n| n == name))
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Right {
    Look,
    Ask,
    All,
}
#[derive(Debug, Deserialize, PartialEq)]
pub struct Servers {
    #[serde(flatten)]
    pub selection: Selection,
    /// Exact, separately authorized routes. A display name alone is never a grant.
    #[serde(default)]
    pub keys: BTreeMap<String, String>,
    pub right: Right,
    pub rights: BTreeMap<String, Right>,
    pub tools: BTreeMap<String, BTreeMap<String, bool>>,
}
impl Servers {
    pub fn right(&self, server: &str) -> Right {
        self.rights.get(server).copied().unwrap_or(self.right)
    }
    pub fn locked(&self, server: &str) -> Vec<&str> {
        self.tools
            .get(server)
            .into_iter()
            .flatten()
            .filter_map(|(tool, enabled)| (!enabled).then_some(tool.as_str()))
            .collect()
    }
}

/// Where a member keeps what it learns. It writes to one place at most.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// It remembers nothing, and knows no notes.
    Off,
    /// It has notes of its own, and knows nothing of those of the project.
    Private,
    /// It has notes of its own, and reads those of the project.
    Reads,
    /// It reads and writes the notes of the project, like a session without a member.
    Project,
}
impl Mode {
    /// It has notes of its own.
    pub fn own(self) -> bool {
        matches!(self, Mode::Private | Mode::Reads)
    }
    /// It knows the notes of the project.
    pub fn project(self) -> bool {
        matches!(self, Mode::Reads | Mode::Project)
    }
}
#[derive(Debug, Deserialize)]
pub struct Memory {
    pub mode: Mode,
}
/// Before version 0.22.0 a member always had its own notes, and a switch for those of the project.
pub fn renewed(memory: &mut serde_json::Value) {
    let Some(memory) = memory.as_object_mut() else { return };
    if let Some(project) = memory.remove("project") {
        let mode = if project == false { "private" } else { "reads" };
        memory.entry("mode").or_insert_with(|| mode.into());
    }
}
/// The switch of before is saved along with the mode. Without it an earlier version, which can be open
/// on the same computer, could not start a session of this member.
pub fn for_earlier(memory: &mut serde_json::Value) {
    let mode =
        memory.get("mode").and_then(|mode| serde_json::from_value::<Mode>(mode.clone()).ok());
    if let Some(mode) = mode {
        memory["project"] = mode.project().into();
    }
}

#[derive(Debug, Deserialize)]
pub struct Member {
    pub id: String,
    pub name: String,
    pub title: String,
    pub role: String,
    pub prompt: String,
    pub always: Vec<String>,
    pub skills: Skills,
    pub servers: Servers,
    pub memory: Memory,
}

pub fn load(world: &World, agent: &str, id: &str) -> Res<Member> {
    let member: Member = serde_json::from_value(team::member(world, agent, id)?)?;
    if member.id != id {
        return Err(fault!("wrongSession"));
    }
    Ok(member)
}
impl Member {
    /// A grant is tied to the project, member and exact configuration. Copying a
    /// name or even the whole visible profile cannot grant another member access.
    pub fn routes(&self, world: &World, a: &Agent) -> Res<Vec<Entry>> {
        let mut routes = registry(world, a).routes;
        let selection = &self.servers.selection;
        let keys = &self.servers.keys;
        let mut granted = HashSet::new();
        if !keys.is_empty() {
            let store = Store::open(world)?;
            let mut ask = store.db.prepare_cached(
                "SELECT local FROM member_servers WHERE agent=? AND member=? AND route=?",
            )?;
            let mut local = vec![];
            for (name, key) in keys {
                if !selection.own.contains(name) || !selection.includes(name) {
                    continue;
                }
                let mut rows = ask.query([&a.id, &self.id, key])?;
                if let Some(row) = rows.next()? {
                    granted.insert(key);
                    if let Some(id) = row.get::<_, Option<String>>(0)? {
                        local.push(id);
                    }
                }
            }
            for own in vault::member_catalog(world, &local)? {
                routes.push(member_entry(a, own));
            }
        }
        routes.retain_mut(|entry| {
            let r = &mut entry.view;
            if let Some(key) = keys.get(&r.name) {
                // A changed or disabled source cannot inherit a previous approval.
                r.enabled = r.issue.is_none() && key == &r.key && granted.contains(key);
            }
            r.enabled && selection.includes(&r.name)
        });
        Ok(routes)
    }

    pub fn team(&self, world: &World, agent: &str) -> Res<String> {
        let all = team::roster(world, agent)?;
        let names = all
            .iter()
            .filter(|v| v["id"] != self.id)
            .filter_map(|v| {
                let name = v["name"].as_str()?;
                let role = v["title"].as_str().filter(|s| !s.is_empty()).or(v["role"].as_str())?;
                Some(format!("{name} ({role})"))
            })
            .collect::<Vec<_>>();
        Ok(if names.is_empty() {
            String::new()
        } else {
            format!("Teammates: {}", js::cut(&names.join(", "), 1600))
        })
    }

    /// Keep shared instructions even when a member opts out of shared skills.
    pub fn context(&self, app: &Service, a: &Agent, client: Client) -> Res<(Known, Told)> {
        let known = app.memory.known_for_member(app, &a.id, &self.id, client)?;
        Ok((known, app.told_for(a, client, Some(&self.skills))))
    }
}

/// No model calls during selection. The worker checks again before running.
pub fn can_answer(world: &World, a: &Agent, client: Client) -> bool {
    super::start::executable(world, &a.root, client, &a.root)
        .is_ok_and(|line| super::question::supported(client, &line, &world.data))
}

/// The preview and actual launch share the same composer and limits.
pub fn preview(app: &Service, a: &Agent, client: Client, id: &str) -> Res<String> {
    let member = load(&app.world, &a.id, id)?;
    let (known, told) = member.context(app, a, client)?;
    let going = Going { member: Some(id.to_owned()), known: Some(known), told, ..Going::default() };
    let supply = super::supply::supply(&app.world, a, client, false, Some(&member))?;
    instructions(&app.world, a, client, &going, Some(&member), &supply)
}

#[cfg(test)]
mod tests;
