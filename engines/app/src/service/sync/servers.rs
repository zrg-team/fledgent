//! The MCP servers that not all clients have, or not with the same settings. The settings can have
//! keys in them, so they are compared here, and only names go out.
use super::{guides::is_about, How, Mismatch, Side, Spot};
use crate::{
    clients::routes::{registry, Entry},
    home::World,
    note,
    types::{Agent, Area, Client},
};
use fledgent_sync::{
    pair::State,
    servers::{compare, Part, Server, What},
};

/// These, and how many servers all clients have or reach.
pub fn gaps(world: &World, a: &Agent, clients: &[Client]) -> (Vec<Mismatch>, usize) {
    let free = a.uses_freehand();
    let routes = registry(world, a).routes;
    // Whatever Fledgent brings along or has saved is for all clients, so nobody can miss it.
    let rows = routes.iter().filter_map(|e| {
        let client = Client::of(&e.view.origin);
        // One that has the folder of its client in its settings is a part of that client.
        let own = client.is_some_and(|c| is_about(c, &fledgent_js::text(&e.spec)));
        (!own && (client.is_some() || e.view.enabled)).then_some((client, e))
    });
    let rows: Vec<(Option<Client>, &Entry)> = rows.collect();
    let off = |e: &Entry| e.view.issue.as_ref().and_then(|i| i.code()) == Some("sourceDisabled");
    let servers: Vec<Server> = rows
        .iter()
        .map(|(client, e)| Server {
            client: *client,
            name: &e.raw,
            preset: e.view.preset.as_deref(),
            key: &e.view.key,
            on: !off(e),
            shared: free && e.view.enabled,
            spec: &e.spec,
        })
        .collect();
    let of = |i: &usize| rows[*i].1;
    let gap = |g: fledgent_sync::servers::Gap| {
        let mut out = Mismatch::new(g.id, Area::Servers, g.state, g.name);
        // The entry that every session would get.
        let best = |list: &[usize]| list.iter().map(of).find(|e| e.view.issue.is_none());
        let from_repo = |e: &Entry| e.view.scope == "repo";
        let mut usable = false;
        let mut chosen_by_others = false;
        for s in g.sides {
            let entry = best(&s.servers);
            usable |= entry.is_some();
            let entry = entry.unwrap_or_else(|| of(&s.servers[0]));
            chosen_by_others |= from_repo(entry);
            let files = s.servers.iter().filter_map(|i| of(i).view.project_file.clone());
            out.sides.push(Side {
                key: entry.view.key.clone(),
                clients: s.clients,
                places: files.map(|file| Spot { file, line: None }).collect(),
                text: None,
                above: None,
                version: s.version,
                at: None,
            });
            if out.why.is_none() {
                out.why.clone_from(&entry.view.issue);
            }
        }
        out.scope = if chosen_by_others { "project" } else { "user" };
        (out.without, out.parts) = (g.without, g.parts);
        if usable {
            out.how = free.then_some(How::Route);
            out.why = match (free, chosen_by_others) {
                (false, _) => Some(note!("syncNeedsFreehand")),
                (true, true) => Some(note!("syncFromProject")),
                _ => None,
            };
        } else if out.state == State::Missing {
            out.state = State::Unread;
        }
        let fine = out.how.is_some() && !chosen_by_others;
        out.safe = fine && out.state == State::Missing;
        // Another key, one that is off and two that only share their name are there on purpose.
        let meant = |p: &Part| matches!(p.what, What::Values | What::Off | What::Another);
        out.choice = fine && out.state == State::Differs && !out.parts.iter().any(meant);
        out
    };
    let found = compare(&servers, clients);
    (found.gaps.into_iter().map(gap).collect(), found.same)
}
