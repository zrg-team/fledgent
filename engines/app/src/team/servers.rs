//! Member-only MCP grants never modify a project's route keys. Existing definitions
//! keep their exact fingerprint. New definitions have no public catalog name.
use crate::{
    clients::{
        calls, members,
        routes::{member_entry, registry},
        vault,
    },
    fault,
    fault::Res,
    home::World,
    paths::inside,
    schema,
    service::Service,
    store::Store,
    types::Agent,
};
use fledgent_js as js;
use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};
use std::sync::Arc;

pub(super) struct Pending {
    world: Arc<World>,
    agent: String,
    member: String,
    key: String,
    local: Option<String>,
}

impl Pending {
    /// This and the profile update run in a single transaction. The separate
    /// binding means duplicating a profile cannot duplicate authority.
    pub(super) fn record(&self, store: &Store) -> Res<()> {
        store.db.execute(
            "INSERT OR IGNORE INTO member_servers(agent,member,route,local) VALUES(?,?,?,?)",
            params![self.agent, self.member, self.key, self.local],
        )?;
        Ok(())
    }

    pub(super) fn commit(mut self) {
        self.local = None;
    }
}

impl Drop for Pending {
    fn drop(&mut self) {
        // A validation failure or a concurrent edit must not leave a saved secret.
        if let Some(id) = &self.local {
            let _ = vault::discard_member(&self.world, id);
        }
    }
}

/// Revoke an explicitly removed server together with the profile edit. Keep
/// grants for deleted members so Undo can restore that same member.
pub(super) fn save(world: &World, store: &Store, project: &str, q: &Value) -> Res<Vec<Value>> {
    let mut retired = Vec::new();
    let previous = store.transaction(|| {
        let previous = super::save(store, project, q)?;
        let list = q["members"].as_array().ok_or(js::Wrong)?;
        let mut revoke = store.db.prepare_cached(
            "DELETE FROM member_servers WHERE agent=? AND member=? AND route=? RETURNING local",
        )?;
        for old in &previous {
            let Some(keys) = old["servers"]["keys"].as_object() else { continue };
            let Some(member) = list.iter().find(|m| m["id"] == old["id"]) else { continue };
            let id = old["id"].as_str().ok_or(js::Wrong)?;
            for (name, key) in keys {
                if member["servers"]["keys"].get(name) == Some(key) {
                    continue;
                }
                if world.var("FLEDGENT_SESSION_AGENT").is_some() {
                    return Err(fault!("catalogOutsideSession"));
                }
                let key = key.as_str().ok_or(js::Wrong)?;
                if let Some(Some(local)) = revoke
                    .query_row([project, id, key], |r| r.get::<_, Option<String>>(0))
                    .optional()?
                {
                    retired.push(local);
                }
            }
        }
        Ok(previous)
    })?;
    // This database is separate. A failed or conflicting save must never delete
    // credentials, and cleanup cannot roll back an already committed revocation.
    for id in retired {
        let _ = vault::discard_member(world, &id);
    }
    Ok(previous)
}

pub(super) fn install(app: &Service, a: &Agent, member: &mut Value, q: &Value) -> Res<Pending> {
    let world = &app.world;
    if world.var("FLEDGENT_SESSION_AGENT").is_some() {
        return Err(fault!("catalogOutsideSession"));
    }
    let mut grant = Pending {
        world: world.clone(),
        agent: a.id.clone(),
        member: member["id"].as_str().ok_or(js::Wrong)?.to_owned(),
        key: String::new(),
        local: None,
    };
    let routes = registry(world, a).routes;
    let servers = &mut member["servers"];
    let view = if let Some(key) = q["key"].as_str() {
        let view = routes
            .into_iter()
            .map(|r| r.view)
            .find(|r| r.key == key && r.issue.is_none())
            .ok_or_else(|| fault!("routeUnavailable"))?;
        if servers["keys"].get(&view.name).is_some_and(|other| other != key) {
            return Err(fault!("nameTaken"));
        }
        if view.project_file.is_some() && !view.enabled && q["confirmed"] != true {
            return Err(fault!("permissionChanged"));
        }
        view
    } else {
        let spec = schema::check("LocalSpec", q["spec"].clone())?;
        let name = spec["name"].as_str().ok_or(js::Wrong)?;
        if routes.iter().any(|r| r.view.enabled && r.view.name == name)
            || servers["keys"].get(name).is_some()
        {
            return Err(fault!("nameTaken"));
        }
        if inside(&a.root, &vault::location(world)) {
            return Err(fault!("personalInRepo"));
        }
        let id = vault::write_member(world, &spec, q.get("protect"), &mut app.vault.lock())?;
        grant.local = Some(id.clone());
        let own = vault::Own { id, spec, locked: q.get("protect").is_some() };
        let entry = member_entry(a, own);
        if entry.view.issue.is_some() {
            return Err(fault!("routeUnavailable"));
        }
        entry.view
    };
    let name = &view.name;
    let own = servers["own"].as_array_mut().ok_or(js::Wrong)?;
    if !own.iter().any(|x| x == name) {
        own.push(name.clone().into());
    }
    servers["off"].as_array_mut().ok_or(js::Wrong)?.retain(|x| x != name);
    servers["keys"][name] = view.key.clone().into();
    grant.key = view.key;
    Ok(grant)
}

/// The editor may inspect all tools to set locks. Session calls still apply those locks.
pub(super) fn tools(app: &Service, a: &Agent, id: &str, key: &str) -> Res<Value> {
    if app.world.var("FLEDGENT_SESSION_AGENT").is_some() {
        return Err(fault!("catalogOutsideSession"));
    }
    let member = members::load(&app.world, &a.id, id)?;
    let row = member
        .routes(&app.world, a)?
        .into_iter()
        .find(|r| r.view.key == key)
        .ok_or_else(|| fault!("mcpNotEnabled"))?;
    let tools = calls::outline(&app.world, a, &row, &app.vault)?;
    Ok(json!({"tools":tools}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        clients::{broker, start::from_app},
        testing::{agent, world, Desk},
        types::Client,
    };

    fn person() -> Value {
        json!({
            "id":"m-lens","name":"Lens","role":"reviewer","title":"","prompt":"","always":[],
            "memory":{"mode":"reads"},"look":{},"defaults":"v1",
            "skills":{"project":true,"own":[],"off":[],"texts":{}},
            "servers":{"project":false,"own":[],"off":["test"],"right":"ask",
                "rights":{"test":"look"},"tools":{"test":{"locked":false}}}
        })
    }

    #[test]
    fn only_the_member_can_use_the_reviewed_route_and_changes_drop_approval() {
        let desk = Desk::new("private-existing-route");
        let a = agent(&desk);
        let app = Service::new(world(&desk, &[])).unwrap();
        let store = app.pool.get().unwrap();
        store.add(&a).unwrap();
        desk.write("project/.mcp.json", r#"{"mcpServers":{"test":{"command":"x"}}}"#);
        let row =
            registry(&app.world, &a).routes.into_iter().find(|r| r.view.name == "test").unwrap();
        let mut person = person();
        let mut q = json!({"key":row.view.key});
        assert!(install(&app, &a, &mut person, &q).is_err());
        q["confirmed"] = true.into();
        let grant = install(&app, &a, &mut person, &q).unwrap();
        let member: members::Member = serde_json::from_value(person.clone()).unwrap();
        assert!(member.routes(&app.world, &a).unwrap().is_empty());
        grant.record(&store).unwrap();
        grant.commit();
        let routes = member.routes(&app.world, &a).unwrap();
        assert_eq!(routes.len(), 1);
        assert_eq!(routes[0].view.key, row.view.key);
        assert_eq!(member.servers.right("test"), members::Right::Look);
        assert_eq!(member.servers.locked("test"), ["locked"]);
        assert!(!member.servers.selection.project && member.servers.selection.off.is_empty());
        assert_eq!(
            calls::execute(
                &app.world,
                &a,
                &[],
                None,
                (Client::Claude, crate::types::OnDemand::Chosen)
            )
            .unwrap()
            .text,
            "[]\n"
        );
        person["id"] = "m-copy".into();
        let copied: members::Member = serde_json::from_value(person).unwrap();
        assert!(copied.routes(&app.world, &a).unwrap().is_empty());
        desk.write("project/.mcp.json", r#"{"mcpServers":{"test":{"command":"y"}}}"#);
        assert!(member.routes(&app.world, &a).unwrap().is_empty());
    }

    #[test]
    fn member_only_credentials_follow_the_vault_and_never_appear_as_project_servers() {
        let desk = Desk::new("private-secret-route");
        let a = agent(&desk);
        let app = Service::new(world(&desk, &[])).unwrap();
        let store = app.pool.get().unwrap();
        store.add(&a).unwrap();
        let mut person = person();
        let q = json!({
            "spec":{"name":"secret","transport":"stdio","command":"x","env":["TOKEN"]},
            "protect":{"consent":true,"variable":"TOKEN","secret":"example","passphrase":"a passcode"}
        });
        let grant = install(&app, &a, &mut person, &q).unwrap();
        let local = grant.local.clone().unwrap();
        grant.record(&store).unwrap();
        grant.commit();
        assert!(!js::text(&person).contains("example"));
        assert!(vault::catalog(&app.world).unwrap().is_empty());
        assert!(vault::write(&app.world, None, Some(&local), None, None).is_err());
        assert!(!registry(&app.world, &a).routes.iter().any(|r| r.view.name == "secret"));
        crate::team::save(&store, &a.id, &json!({"revision":0,"members":[person]})).unwrap();
        let m = members::load(&app.world, &a.id, "m-lens").unwrap();
        let routes = m.routes(&app.world, &a).unwrap();
        assert_eq!(routes[0].view.sealed(), Some(local.as_str()));
        let current = a.clone();
        let ticket = from_app(
            &app.world,
            &a,
            Client::Claude,
            Box::new(move || Ok(current.clone())),
            &app.vault,
            (false, Some(&m)),
            |t| Ok(t.unwrap().to_owned()),
        )
        .unwrap();
        let session = broker::claim(&ticket, &a.id, "claude", Some("m-lens")).unwrap();
        let mut w = (*app.world).clone();
        w.set("FLEDGENT_SESSION_AGENT", a.id.clone());
        w.set("FLEDGENT_SESSION_CLIENT", "claude".into());
        w.set("FLEDGENT_MCP_PIPE", session.capability.clone());
        w.set(members::SESSION_MEMBER, "m-lens".into());
        assert_eq!(broker::ask_session(&w, &[]).unwrap().text, "[\"secret\"]\n");
        app.vault.lock().lock();
        assert!(broker::ask_session(&w, &[]).is_err());
    }

    #[test]
    fn a_private_install_does_not_rename_or_replace_a_shared_route() {
        let desk = Desk::new("private-name-clash");
        let a = agent(&desk);
        let app = Service::new(world(&desk, &[])).unwrap();
        let spec = json!({"name":"custom","transport":"stdio","command":"x"});
        vault::write(&app.world, Some(&spec), None, None, None).unwrap();
        let project = || {
            crate::clients::routes::servers(
                &app.world,
                &a,
                &mut crate::clients::routes::Seen::default(),
            )
        };
        let before = project();
        let key = &before.routes.iter().find(|r| r.name == "custom").unwrap().key;
        let mut person = person();
        let pending = install(&app, &a, &mut person, &json!({"spec":spec})).unwrap();
        assert_eq!(before, project());
        let collision = install(&app, &a, &mut person, &json!({"key":key}));
        assert!(collision.is_err_and(|e| e.is("nameTaken")));
        assert_eq!(person["servers"]["keys"]["custom"], pending.key);
    }

    #[test]
    fn removing_a_server_revokes_its_grant_but_member_undo_preserves_it() {
        let desk = Desk::new("private-server-removal");
        let a = agent(&desk);
        let app = Service::new(world(&desk, &[])).unwrap();
        let store = app.pool.get().unwrap();
        store.add(&a).unwrap();
        let mut profile = person();
        let q = json!({
            "spec":{"name":"private","transport":"stdio","command":"x","env":["TOKEN"]},
            "protect":{"consent":true,"variable":"TOKEN","secret":"example","passphrase":"a passcode"}
        });
        let grant = install(&app, &a, &mut profile, &q).unwrap();
        let ids = [grant.local.clone().unwrap()];
        grant.record(&store).unwrap();
        grant.commit();
        let member: members::Member = serde_json::from_value(profile.clone()).unwrap();
        let edit = |revision: i64, members: Value| {
            save(&app.world, &store, &a.id, &json!({"revision":revision,"members":members}))
        };
        edit(0, json!([profile])).unwrap();
        let before = edit(1, json!([])).unwrap();
        assert_eq!(before, [profile.clone()]);
        edit(2, json!(before)).unwrap();
        assert!(edit(2, json!([person()])).unwrap_err().is("dataChanged"));
        assert_eq!(member.routes(&app.world, &a).unwrap().len(), 1);
        assert_eq!(app.vault.lock().status(&app.world).count, 1);
        edit(3, json!([person()])).unwrap();
        assert!(vault::member_catalog(&app.world, &ids).unwrap().is_empty());
        assert_eq!(app.vault.lock().status(&app.world).count, 0);
        assert!(member.routes(&app.world, &a).unwrap().is_empty());
        assert_eq!(
            store
                .db
                .query_row("SELECT COUNT(*) FROM member_servers", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
    }

    #[test]
    fn a_failed_member_save_discards_the_private_config() {
        let desk = Desk::new("private-rollback");
        let a = agent(&desk);
        let app = Service::new(world(&desk, &[])).unwrap();
        let q = json!({"spec":{"name":"custom","transport":"stdio","command":"x"}});
        let pending = install(&app, &a, &mut person(), &q).unwrap();
        let ids = [pending.local.clone().unwrap()];
        assert_eq!(vault::member_catalog(&app.world, &ids).unwrap().len(), 1);
        drop(pending);
        assert!(vault::member_catalog(&app.world, &ids).unwrap().is_empty());
    }
}
