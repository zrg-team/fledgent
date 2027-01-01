//! Profiles stay in the private application home. A checked-out folder cannot grant
//! a member new rights or redirect a chat to another member's session.
pub(crate) mod documents;
pub(crate) mod pass;
mod room;
mod rounds;
mod stream;
pub(crate) use room::live_replies;
pub(crate) use rounds::{resume_departures, Queue};
mod servers;
pub(crate) mod setup;
pub(crate) mod skills;
mod sources;

use crate::{
    clients::{approval, members},
    fault,
    fault::Res,
    home::World,
    service::Service,
    store::Store,
    types::Client,
};
use fledgent_js as js;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
};

pub fn member(world: &World, project: &str, id: &str) -> Res<Value> {
    let s = Store::open(world)?;
    s.transaction(|| {
        let body: Option<String> =
            s.db.query_row("SELECT body FROM members WHERE agent=? AND id=?", [project, id], |r| {
                r.get(0)
            })
            .optional()?;
        documents::agent(&s, project, id, body.ok_or_else(|| fault!("permissionChanged"))?)
    })
}

fn read(s: &Store, project: &str) -> Res<Vec<Value>> {
    s.transaction(|| {
        let mut statement =
            s.db.prepare_cached("SELECT id,body FROM members WHERE agent=? ORDER BY position")?;
        let mut rows = statement.query([project])?;
        let mut list = Vec::new();
        while let Some(row) = rows.next()? {
            list.push(documents::agent(s, project, &row.get::<_, String>(0)?, row.get(1)?)?);
        }
        Ok(list)
    })
}

pub fn roster(world: &World, project: &str) -> Res<Vec<Value>> {
    read(&Store::open(world)?, project)
}

pub fn bind(
    world: &World,
    agent: &str,
    client: Client,
    key: &str,
    member: &str,
    name: &str,
) -> Res<()> {
    let s = Store::open(world)?;
    if binding(world, agent, client, key)?.is_some_and(|(id, _)| id != member) {
        return Err(fault!("permissionChanged"));
    }
    if s.db.execute("INSERT INTO member_sessions(agent,client,session,member,name) VALUES (?,?,?,?,?) ON CONFLICT(agent,client,session) DO UPDATE SET name=member_sessions.name WHERE member_sessions.member=excluded.member",
        params![agent,client.name(),key,member,name])?==0 {return Err(fault!("permissionChanged"))}
    Ok(())
}
pub fn binding(
    world: &World,
    agent: &str,
    client: Client,
    key: &str,
) -> Res<Option<(String, String)>> {
    let s = Store::open(world)?;
    let found: Option<(String, String, String)> =
        s.db.query_row(
            "SELECT agent,member,name FROM member_sessions WHERE client=? AND session=?",
            [client.name(), key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?;
    match found {
        Some((project, member, name)) if project == agent => Ok(Some((member, name))),
        Some(_) => Err(fault!("permissionChanged")),
        None => Ok(None),
    }
}
/// The member and its name for each session, which is the project, the client and its key.
pub type Links = HashMap<(String, String, String), (String, String)>;
pub fn bindings(world: &World) -> Res<Links> {
    bindings_for(world, "")
}
pub fn bindings_for(world: &World, project: &str) -> Res<Links> {
    let s = Store::open(world)?;
    let condition = if project.is_empty() { "WHERE ?=''" } else { "WHERE agent=?" };
    let mut query = s.db.prepare(&format!(
        "SELECT agent,client,session,member,name FROM member_sessions {condition}"
    ))?;
    let rows = query.query_map([project], |r| {
        Ok(((r.get(0)?, r.get(1)?, r.get(2)?), (r.get(3)?, r.get(4)?)))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}
fn revision(s: &Store, project: &str) -> Res<i64> {
    Ok(s.db
        .query_row("SELECT revision FROM team_versions WHERE agent=?", [project], |r| r.get(0))
        .optional()?
        .unwrap_or_default())
}
fn save(s: &Store, project: &str, q: &Value) -> Res<Vec<Value>> {
    let list = q["members"].as_array().ok_or(js::Wrong)?;
    // Task owners can also be clients. Reserve both the identifier and
    // the product name, even for clients added after this version.
    let mut used = ["you", "unassigned"]
        .into_iter()
        .chain(Client::ALL.iter().flat_map(|client| [client.name(), client.title()]))
        .map(str::to_lowercase)
        .collect::<HashSet<_>>();
    let mut ids = HashSet::new();
    for m in list {
        let name = m["name"].as_str().ok_or(js::Wrong)?;
        js::ensure(
            !name.chars().any(char::is_control)
                && used.insert(name.to_lowercase())
                && ids.insert(m["id"].as_str().ok_or(js::Wrong)?),
        )?;
    }
    documents::transaction(s, || {
        let v = revision(s, project)?;
        if q["revision"] != v {
            return Err(fault!("dataChanged"));
        }
        let previous = read(s, project)?;
        let mut delete = s.db.prepare_cached("DELETE FROM members WHERE agent=? AND id=?")?;
        for m in &previous {
            let id = m["id"].as_str().ok_or(js::Wrong)?;
            if !ids.contains(id) {
                delete.execute([project, id])?;
                documents::profile(s, project, id, None)?;
            }
        }
        let mut insert = s.db.prepare_cached(
            "INSERT INTO members(agent,id,position,body) VALUES(?,?,?,?)
             ON CONFLICT(agent,id) DO UPDATE SET position=excluded.position,body=excluded.body",
        )?;
        for (n, m) in list.iter().enumerate() {
            if previous.get(n) != Some(m) {
                let id = m["id"].as_str().ok_or(js::Wrong)?;
                insert.execute(params![project, id, n as i64, ""])?;
                documents::profile(s, project, id, Some(m))?;
            }
        }
        s.db.execute(
            "INSERT INTO team_versions(agent,revision) VALUES(?,?)
             ON CONFLICT(agent) DO UPDATE SET revision=excluded.revision",
            params![project, v + 1],
        )?;
        Ok(previous)
    })
}

/// Resolve the recipient before fetching a package or saving a configuration. The
/// second revision check in save also protects edits made while a download ran.
fn install(app: &Service, store: &Store, project: &str, q: &Value) -> Res<()> {
    if q["revision"] != revision(store, project)? {
        return Err(fault!("dataChanged"));
    }
    let mut list = read(store, project)?;
    let m = list
        .iter_mut()
        .find(|m| m["id"] == q["member"])
        .ok_or_else(|| fault!("permissionChanged"))?;
    let a = store.get(project)?;
    let (skill, server) = if q["op"] == "teamInstallSkill" {
        (Some(skills::install(app, &a, m, q)?), None)
    } else {
        let existing = q.get("key").is_some();
        js::ensure(existing != q.get("spec").is_some())?;
        js::ensure(if existing {
            q.get("protect").is_none()
        } else {
            q.get("confirmed").is_none()
        })?;
        (None, Some(servers::install(app, &a, m, q)?))
    };
    *m = crate::schema::check("TeamMember", m.take())?;
    store.transaction(|| {
        if let Some(pending) = &server {
            pending.record(store)?;
        }
        save(store, project, &json!({"revision":q["revision"], "members":list}))
    })?;
    if let Some(pending) = skill {
        pending.commit();
    }
    if let Some(pending) = server {
        pending.commit();
    }
    Ok(())
}

pub fn request(app: &Arc<Service>, q: &Value) -> Res<Value> {
    let op = q["op"].as_str().ok_or(js::Wrong)?;
    if op == "teamPending" {
        return Ok(json!(approval::pending()));
    }
    if op == "teamResolve" {
        approval::resolve(q["request"].as_str().ok_or(js::Wrong)?, q["allow"] == true)?;
        return Ok(json!({"ok":true}));
    }
    let project = q["id"].as_str().ok_or(js::Wrong)?;
    let store = app.pool.get()?;
    let agent = || store.get(project);
    let id = || q["member"].as_str().ok_or(js::Wrong);
    if matches!(
        op,
        "teamAsk" | "teamForget" | "teamSave" | "teamInstallSkill" | "teamInstallServer"
    ) || (op == "teamRead" && q.get("pending").is_none())
    {
        documents::migrate(&store, project, app)?;
    }
    match op {
        "teamRead" | "teamSave" | "teamInstallSkill" | "teamInstallServer" => {
            if !store.db.query_row(
                "SELECT EXISTS(SELECT 1 FROM agents WHERE id=?)",
                [project],
                |r| r.get::<_, bool>(0),
            )? {
                return Err(fault!("agentMissing"));
            }
            if op == "teamSave" {
                let after = q["members"].as_array().ok_or(js::Wrong)?;
                let before = servers::save(&app.world, &store, project, q)?;
                skills::cleanup(&app.world, project, &before, after);
            } else if op != "teamRead" {
                install(app, &store, project, q)?;
            }
            if op != "teamRead" {
                documents::flush(&store)?;
            }
            if q["history"] == true && q.get("pending").is_none() {
                rounds::reconnect(app, &store, project, None)?;
            }
            let open = rounds::open(app, project);
            let active = !open.is_empty();
            store.transaction(|| {
                let revision = revision(&store, project)?;
                let members = if op == "teamRead" && q["revision"] == revision {
                    vec![]
                } else {
                    read(&store, project)?
                };
                let mut questions = if let Some(previous) = q["pending"].as_array() {
                    rounds::changed(&store, project, &open, previous)?
                } else if q["history"] == true {
                    rounds::history(&store, project)?
                } else {
                    vec![]
                };
                if active {
                    rounds::show_partial(&open, &mut questions);
                }
                Ok(json!({
                    "members":members, "revision":revision,
                    "questions":questions, "active":active
                }))
            })
        }
        "teamCapabilities" => {
            let a = agent()?;
            drop(store);
            let mut available = serde_json::Map::new();
            for &client in Client::ALL.iter() {
                available.insert(
                    client.name().to_owned(),
                    json!(crate::clients::start::executable(&app.world, &a.root, client, &a.root)
                        .is_ok()),
                );
            }
            Ok(json!({"available":available}))
        }
        "teamServerTools" => {
            servers::tools(app, &agent()?, id()?, q["key"].as_str().ok_or(js::Wrong)?)
        }
        "teamPreview" => {
            let client = serde_json::from_value(q["client"].clone())?;
            Ok(json!({"instructions":members::preview(app,&agent()?,client,id()?)?}))
        }
        "teamMemory" => {
            let id = id()?;
            member(&app.world, project, id)?;
            app.memory.team(app, project, id, &q["request"])
        }
        "teamSources" => Ok(sources::agents(&app.world, &agent()?)),
        _ => rounds::handle(app, &store, &agent()?, q),
    }
}

#[cfg(test)]
mod tests;
