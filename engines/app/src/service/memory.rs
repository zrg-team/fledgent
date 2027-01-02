//! What all agents remember, everywhere and in each project.
mod team;
use super::{
    asks::{OneOrMany, Request},
    storage::{key_of, with},
    tidy::Tidy,
    Service,
};
use crate::{
    clients::{memory::setup, own},
    fault,
    fault::Res,
    history::memories::{Memories, ToTell},
    home::World,
    paths::join,
    places::Places,
    programs::{run, Job},
    types::{Agent, Client, ToldMemory},
};
use fledgent_js as js;
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::{
    json,
    value::{to_raw_value, RawValue},
    Value,
};
use serde_with::skip_serializing_none;
use std::{collections::HashSet, sync::Arc, time::Duration};

/// `token` takes the change back.
#[skip_serializing_none]
#[derive(Serialize, Default)]
pub struct Done {
    #[serialize_always]
    pub id: Option<String>,
    #[serialize_always]
    pub token: Option<String>,
    /// The same for several changes at once, in the order in which they were made.
    pub tokens: Option<Vec<String>>,
    /// How many memories a change was about, when there were many.
    #[serde(skip)]
    pub count: Option<usize>,
    /// How much a look has found for the user, how much of it was made at once where that is turned
    /// on, or that the user has ended it.
    pub found: Option<usize>,
    pub made: Option<usize>,
    /// So many memories were not compared, because their question had no answer.
    pub missed: Option<usize>,
    pub stopped: Option<bool>,
}
pub struct Memory {
    memories: Memories,
    pub tidy: Tidy,
}
impl Memory {
    pub fn new(world: &Arc<World>) -> Self {
        Memory { memories: Memories::new(world), tidy: Tidy::default() }
    }
    /// The folders of the clients, and what Fledgent tells itself.
    fn at(&self, app: &Service) -> Res<Value> {
        self.at_for(app, None)
    }
    /// A single session never needs to load the other projects' profiles, rules or notes.
    /// Keep their roots so a nested project still owns its client-native notes.
    fn at_for(&self, app: &Service, project: Option<&str>) -> Res<Value> {
        let (agents, roots) = {
            let s = app.pool.get()?;
            match project {
                Some(id) => (vec![s.get(id)?], s.roots()?),
                None => (s.list()?, vec![]),
            }
        };
        let told = agents.iter().flat_map(|a| {
            let own = a.memories.iter().flatten();
            own.map(|m| with(m, json!({ "agent": a.id }))).collect::<Vec<_>>()
        });
        let told: Vec<Value> = told.collect();
        let world = &app.world;
        let setup = setup(
            world,
            agents.into_iter().map(|a| {
                let share = a.shares_memory();
                (a.id, a.root, share)
            }),
        );
        let more = json!({
            "home": world.home, "neutral": Places::of(world).neutral,
            "kept": join(&[&app.pool.dir, "memory"]), "told": told, "roots": roots
        });
        Ok(with(setup, more))
    }
    /// `q` is a checked `MemoryAsk`.
    pub fn ask(&self, app: &Service, mut q: Value) -> Res<Box<RawValue>> {
        let op = match q["op"].as_str() {
            Some("memoryHome") => "home",
            Some("memoryPlace") => "place",
            Some("memoryFind") => "find",
            Some("memoryRead") => "read",
            Some("memoryUses") => {
                // Sessions that the app has compressed still say what they have used.
                q["logs"] = serde_json::to_value(Places::with_packed(&app.world).logs)?;
                "uses"
            }
            Some("memoryTidy") => {
                let rev = q["rev"].as_str().unwrap_or_default();
                return Ok(to_raw_value(&self.tidy.ask(app, q["place"].as_str(), rev)?)?);
            }
            _ => {
                let client = q["client"].as_str().and_then(Client::of).ok_or(js::Wrong)?;
                let keys = [key_of(client, q["key"].as_str().unwrap_or_default())];
                let found = app.storage.named(app, &keys, 1)?.into_iter().next();
                return Ok(to_raw_value(&found)?);
            }
        };
        q["op"] = op.into();
        rename(&mut q, if op == "place" { "place" } else { "item" });
        self.memories.ask(q, self.at(app)?)
    }
    /// Something that no page asks for as it is.
    pub fn question(&self, app: &Service, q: Value) -> Res<Value> {
        let project = match q["op"].as_str() {
            Some("known" | "note" | "search" | "team") => q["place"].as_str(),
            _ => None,
        };
        let at = self.at_for(app, project)?;
        Ok(serde_json::from_str(self.memories.ask(q, at)?.get())?)
    }
    /// `r` is the same request in its checked form.
    pub fn change(&self, app: &Arc<Service>, request: &Request, mut r: Value) -> Res<Done> {
        r["op"] = match request {
            Request::MemorySwitch { client, on } => return switch(app, *client, *on),
            Request::MemoryRestore { token } => return self.restore(app, token),
            Request::MemorySave => "save",
            Request::MemoryRemove => "remove",
            _ => return self.tidy.change(app, request),
        }
        .into();
        rename(&mut r, "item");
        self.make(app, r)
    }
    /// Takes changes back, beginning with the last one. One that is not as it was any more does not
    /// stop the others.
    fn restore(&self, app: &Service, token: &OneOrMany) -> Res<Done> {
        let back = |token: &String| self.make(app, json!({ "op": "restore", "token": token }));
        match token {
            OneOrMany::One(token) => back(token),
            OneOrMany::Many(all) => {
                let (mut last, mut problem) = (Done::default(), None);
                for token in all.iter().rev() {
                    match back(token) {
                        Ok(done) => last = done,
                        Err(e) => _ = problem.get_or_insert(e),
                    }
                }
                match problem {
                    Some(problem) => Err(problem),
                    None if all.len() > 1 => Ok(Done::default()),
                    None => Ok(last),
                }
            }
        }
    }
    /// Changes the files of the clients, and what Fledgent tells itself.
    pub fn make(&self, app: &Service, question: Value) -> Res<Done> {
        #[derive(Deserialize)]
        struct Changed {
            id: Option<String>,
            token: Option<String>,
            count: Option<usize>,
            #[serde(flatten)]
            news: ToTell,
        }
        // Only session changes carry a client. The Memory page can move notes
        // between places, so those changes still need the full project list.
        let project = question["place"].as_str().filter(|_| question["by"].is_string());
        let at = self.at_for(app, project)?;
        let done = self.memories.change(question, at)?;
        let Changed { id, token, count, news } = serde_json::from_value(done)?;
        if let Err(e) = tell(app, &news) {
            // Half of a change would tell the clients different things.
            if let Some(token) = token {
                let back = json!({ "op": "restore", "token": token });
                self.memories.change(back, self.at(app)?)?;
            }
            return Err(e);
        }
        Ok(Done { id, token, count, ..Done::default() })
    }
    pub fn close(&self) {
        self.tidy.close();
        self.memories.close();
    }
}
/// The program calls a memory and a place by its `id`.
fn rename(q: &mut Value, name: &str) {
    if let Some(id) = q.as_object_mut().and_then(|q| q.shift_remove(name)) {
        q["id"] = id;
    }
}
/// Fledgent keeps those itself that a client has no place for.
fn tell(app: &Service, news: &ToTell) -> Res<()> {
    let agents = news.tell.iter().map(|t| &t.agent).chain(news.untell.iter().map(|(id, _)| id));
    let mut seen = HashSet::new();
    for id in agents.filter(|id| seen.insert(*id)) {
        app.pool.get()?.commit(id, |x| {
            change_told(x, news);
            crate::clients::profile::refresh(&app.world, x)?;
            x.event("memory", if news.tell.is_empty() { "cleared" } else { "set" });
            Ok(())
        })?;
    }
    Ok(())
}
fn change_told(x: &mut Agent, news: &ToTell) {
    let gone = |m: &ToldMemory| news.untell.iter().any(|(id, key)| *id == x.id && *key == m.id);
    let old = x.memories.iter().flatten().filter(|m| !gone(m));
    let mut all: IndexMap<String, ToldMemory> = old.map(|m| (m.id.clone(), m.clone())).collect();
    for told in news.tell.iter().filter(|told| told.agent == x.id) {
        all.insert(told.memory.id.clone(), told.memory.clone());
    }
    x.memories = Some(all.into_values().collect()).filter(|all: &Vec<_>| !all.is_empty());
}
/// The client changes its own settings, so nothing else in them can get lost.
fn switch(app: &Service, client: Client, on: bool) -> Res<Done> {
    let programs = app.programs()?;
    let gone = || fault!("clientNotFound", client = client.name());
    let failed = |detail: &str| fault!("memorySwitch", detail = js::cut(js::trim(detail), 300));
    let act = own(client).remember(on).ok_or_else(|| failed(""))?;
    let line = programs.get(client.name()).ok_or_else(gone)?;
    let args: Vec<_> = line[1..].iter().cloned().chain(act.map(str::to_owned)).collect();
    let mut job = Job::new(&line[0], &args, Duration::from_secs(30));
    job.most = 1 << 20;
    let said = run(job).map_err(|e| failed(&e.to_string()))?;
    if !said.ok() {
        return Err(failed(&said.errors));
    }
    Ok(Done::default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::history::memories::Told;
    fn told(agent: &str, id: &str, text: &str) -> Told {
        let memory = ToldMemory {
            id: id.into(),
            title: None,
            text: text.into(),
            kind: "project".into(),
            clients: vec![Client::Opencode],
            at: 1.0,
        };
        Told { memory, agent: agent.into() }
    }
    #[test]
    fn an_agent_keeps_what_no_client_can() {
        let desk = crate::testing::Desk::new("told");
        let mut a = crate::agent::create(&desk.0, "one", Client::Claude).unwrap();
        let id = a.id.clone();
        let tell = vec![told(&id, "1", "a"), told("other", "2", "b"), told(&id, "3", "c")];
        change_told(&mut a, &ToTell { tell, untell: vec![] });
        let ids = |a: &Agent| -> Vec<String> {
            a.memories.iter().flatten().map(|m| format!("{}{}", m.id, m.text)).collect()
        };
        assert_eq!(ids(&a), ["1a", "3c"]);
        let untell = vec![(id.clone(), "3".to_owned()), ("other".into(), "1".into())];
        change_told(&mut a, &ToTell { tell: vec![told(&id, "1", "new")], untell });
        assert_eq!(ids(&a), ["1new"]);
        change_told(&mut a, &ToTell { tell: vec![], untell: vec![(id, "1".into())] });
        assert_eq!(a.memories, None);
    }
}
