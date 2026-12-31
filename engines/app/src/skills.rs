//! Reading, checking, downloading, installing and removing skills is the job of `engines/skills`.
//! This only prepares its requests and keeps the last answer.
use crate::{
    clients::{own, supply::Supply},
    contracts::ALL,
    fault::{from_code, Fault, Params, Res},
    helpers::{ask_with, fields, Follow, PATIENCE},
    home::World,
    places::Places,
    store::{Pool, SkillUse},
    types::{Agent, Client, Each, Origin},
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, value::RawValue, Map, Value};
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

/// Skills that Fledgent made are part of the agent, so the program is told about them.
fn owner(a: &Agent, usage: &[SkillUse]) -> Value {
    let learned: Vec<Value> = a
        .policy
        .skills()
        .iter()
        .map(|s| {
            let reads = || usage.iter().filter(|u| u.name == s.name);
            js::row([
                ("name", Some(json!(s.name))),
                ("description", Some(json!(s.description))),
                ("body", Some(json!(s.body))),
                ("at", Some(json!(s.proof.as_ref().and_then(|p| p.applied_at).unwrap_or(0.0)))),
                ("always", Some(json!(s.origin == Origin::Sleep))),
                ("count", Some(json!(reads().map(|u| u.count).sum::<f64>()))),
                ("last", Some(json!(reads().map(|u| u.last).fold(0.0, f64::max)))),
                ("before", s.baseline.map(|n| json!(n))),
                ("after", s.candidate.map(|n| json!(n))),
            ])
        })
        .collect();
    // The profile for a client without profiles sits among the skills and has the name of the agent.
    json!({ "id": a.id, "root": a.root, "own": [a.name], "learned": learned })
}
fn homes(world: &World) -> Value {
    let mut all = fields(Each::new(|c| own(c).home(world)));
    all.insert("home".into(), json!(world.home));
    all.into()
}
fn call<T: DeserializeOwned>(
    world: &World,
    op: &str,
    request: Value,
    report: Option<Follow>,
) -> Res<T> {
    #[derive(Deserialize)]
    struct Told {
        code: String,
        params: Option<Params>,
    }
    #[derive(Deserialize)]
    struct Reply {
        data: Option<Box<RawValue>>,
        fault: Option<Told>,
    }
    // One server can stand in for the registries, for tests and for mirrors.
    let sites = json!({ "base": world.var("FLEDGENT_SKILLS_URL") });
    let mut all =
        fields(json!({ "op": op, "dir": world.data, "homes": homes(world), "sites": sites }));
    all.extend(fields(request));
    let reply: Reply =
        serde_json::from_str(&ask_with(world, "skills", &[], all, report, PATIENCE)?)?;
    match reply.fault {
        Some(told) => Err(Fault(from_code(&told.code, told.params))),
        None => Ok(serde_json::from_str(reply.data.as_ref().map_or("null", |data| data.get()))?),
    }
}

/// A skill with its text, for reading it.
#[derive(Deserialize, Serialize, Debug, PartialEq)]
pub struct Opened {
    pub id: String,
    pub name: String,
    pub description: String,
    pub text: String,
    /// The folder with its other files.
    pub dir: String,
    pub hash: String,
    pub files: f64,
}
#[derive(Deserialize, Serialize, Debug, PartialEq)]
pub struct Installed {
    pub name: String,
    pub places: Vec<String>,
}
#[derive(Deserialize, Default)]
pub struct Named {
    pub name: String,
    pub description: String,
    /// What its client calls it, when that is not the name of its folder.
    #[serde(default)]
    pub called: String,
    /// It says nothing that only its client knows how to do, so its text can be read anywhere.
    #[serde(default)]
    pub plain: bool,
}
pub fn open(world: &World, a: &Agent, name: &str) -> Res<Opened> {
    call(world, "open", json!({ "agent": owner(a, &[]), "name": name }), None)
}
/// The skills that a client would list in this project by itself.
pub fn names(world: &World, a: &Agent, client: Client) -> Res<Vec<Named>> {
    call(world, "names", json!({ "agent": owner(a, &[]), "client": client }), None)
}
/// The skills that not all of these clients have, or not in the same version.
pub fn compare<T: DeserializeOwned>(world: &World, a: &Agent, clients: &[Client]) -> Res<T> {
    call(world, "compare", json!({ "agent": owner(a, &[]), "clients": clients }), None)
}
pub fn keep(world: &World, id: &str, on: bool) -> Res<()> {
    call::<Value>(world, "keep", json!({ "id": id, "on": on }), None).map(|_| ())
}
pub fn save_test(world: &World, hash: &str, body: &crate::types::SkillTest) -> Res<()> {
    call::<Value>(world, "test", json!({ "hash": hash, "body": body }), None).map(|_| ())
}
pub fn remove(world: &World, a: &Agent, ids: &[String]) -> Res<Vec<String>> {
    call(world, "remove", json!({ "agent": owner(a, &[]), "ids": ids }), None)
}
pub fn restore(world: &World, a: &Agent, id: &str) -> Res<String> {
    call(world, "restore", json!({ "agent": owner(a, &[]), "id": id }), None)
}
/// `from` is a name in a registry or a link. `risk`: the user has read the warnings about it.
pub fn install(
    world: &World,
    a: &Agent,
    from: &Value,
    clients: &[Client],
    user: bool,
    risk: bool,
) -> Res<Installed> {
    let agent = owner(a, &[]);
    let request = json!({
        "agent": agent, "from": from, "clients": clients, "user": user, "risk": risk
    });
    call(world, "install", request, None)
}
/// The same download and risk checks, with a reserved member directory instead of clients.
pub(crate) fn install_member(
    world: &World,
    from: &Value,
    key: &str,
    risk: bool,
) -> Res<crate::team::skills::Info> {
    call(world, "installMember", json!({"from":from, "key":key, "risk":risk}), None)
}
/// Questions about the market. Only search words and names of skills leave this computer.
pub fn market(world: &World, question: &Value, agent: Option<&Agent>) -> Res<Box<RawValue>> {
    let about = agent.map(|a| owner(a, &[]));
    let part = |key: &str| question.get(key).cloned();
    match question["op"].as_str() {
        Some("marketNotes") => call(world, "notes", json!({ "picks": part("picks") }), None),
        Some("marketSkill") => {
            call(world, "detail", json!({ "agent": about, "from": part("from") }), None)
        }
        _ => {
            let ask = json!({
                "view": part("view"),
                "topic": part("topic"),
                "query": part("query").unwrap_or("".into()),
                "count": part("count").unwrap_or(24.into()),
                "fresh": js::truthy(question.get("fresh")),
                "first": js::truthy(question.get("first")),
            });
            call(world, "market", json!({ "agent": about, "ask": ask }), None)
        }
    }
}
/// The skills of one agent, without how often they were used.
pub fn kit(world: &World, a: &Agent) -> Res<Option<Box<RawValue>>> {
    let request = json!({ "agents": [owner(a, &[])], "logs": null });
    Ok(call::<HashMap<String, Box<RawValue>>>(world, "kit", request, None)?.remove(&a.id))
}
/// Tells a session which skills it can read, because its client does not list them.
pub fn notes(supply: &Supply) -> String {
    let names = &supply.skills;
    if names.is_empty() {
        return String::new();
    }
    // The first sentences say when a skill fits. Its text has the rest.
    let long = if supply.strict { 240 } else { 160 };
    let short = |text: &str| {
        let line = js::pattern!(r"\s+").replace_all(text, " ").into_owned();
        js::cut(&line, long).to_owned()
    };
    let told = |(i, s): (usize, &Named)| match i < 40 {
        true => Some(format!("- {} — {}", s.name, short(&s.description))),
        // The client does not list these either, so at least their names are here.
        false => (!supply.strict).then(|| format!("- {}", s.name)),
    };
    let how = supply.ways.skill("NAME");
    let head = format!("\nInstalled skills. Read one only when it fits the task, with {how}:");
    let list = names.iter().enumerate().filter_map(told);
    [head].into_iter().chain(list).collect::<Vec<_>>().join("\n")
}

/// Where a program is, and what it said about its version.
#[serde_with::skip_serializing_none]
#[derive(Deserialize, Serialize, Clone, Debug, PartialEq)]
pub struct Program {
    pub path: String,
    pub version: Option<String>,
    /// A terminal finds it by its name.
    pub listed: bool,
}
pub type Programs = indexmap::IndexMap<String, Program>;
fn wanted(ids: Option<&[&str]>) -> Vec<Value> {
    let own = |p: &&Value| ids.is_none_or(|ids| ids.iter().any(|id| p["id"] == *id));
    let part = |p: &Value| {
        let places = p.get("places").cloned().unwrap_or(json!([]));
        json!({ "id": p["id"], "names": p["names"], "args": p["args"], "places": places })
    };
    ALL.programs.iter().filter(own).map(part).collect()
}
/// Which of these programs are on this computer. None that comes with a project counts, so `roots`
/// holds the folders of the projects. Nothing is started, so the versions stay unknown.
pub fn find_programs(world: &World, ids: &[&str], roots: &[String]) -> Res<Programs> {
    call(world, "programs", json!({ "wants": wanted(Some(ids)), "avoid": roots }), None)
}
/// The known programs with their versions, and where a new project can go. The project that was
/// added last is the last one in `roots`.
pub fn surroundings(world: &World, roots: &[String]) -> Res<Map<String, Value>> {
    call(world, "machine", json!({ "wants": wanted(None), "roots": roots }), None)
}

/// The skills of every agent. The interface asks often, so the last answer is kept.
#[derive(Default)]
pub struct Kits(Mutex<Known>);
#[derive(Default)]
struct Known {
    last: Arc<HashMap<String, Box<RawValue>>>,
    at: Option<Instant>,
    run: u64,
    /// The skills were read at least once.
    ready: bool,
}
impl Kits {
    pub fn get(&self, id: &str) -> Option<Box<RawValue>> {
        self.0.lock().last.get(id).cloned()
    }
    pub fn is_ready(&self) -> bool {
        self.0.lock().ready
    }
    /// Something changed, so the next refresh looks again.
    pub fn expire(&self) {
        self.0.lock().at = None;
    }
    /// Whether it is time to look again. Then the caller does it, and nobody else at the same time.
    /// Skills can also change outside the app, but not every few seconds.
    pub fn is_due(&self, after: Duration) -> bool {
        let mut known = self.0.lock();
        let due = known.at.is_none_or(|at| at.elapsed() >= after);
        if due {
            known.at = Some(Instant::now());
        }
        due
    }
    /// `scan` first reads the history that is new since the last time.
    pub fn load(&self, world: &World, store: &Pool, scan: bool, report: Option<Follow>) -> Res<()> {
        let agents = {
            let store = store.get()?;
            let all = store.list()?.into_iter().map(|a| Ok(owner(&a, &store.usage(&a)?)));
            all.collect::<Res<Vec<Value>>>()?
        };
        let mine = {
            let mut known = self.0.lock();
            known.at = Some(Instant::now());
            known.run += 1;
            known.run
        };
        let logs = scan.then(|| Places::with_packed(world).logs);
        let kits = call(world, "kit", json!({ "agents": agents, "logs": logs }), report)?;
        let mut known = self.0.lock();
        // Two can overlap. The one that started last saw the newest folders.
        if mine == known.run {
            known.last = Arc::new(kits);
        }
        known.ready = true;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        testing::{agent, Desk},
        types::{Proof, Skill},
    };
    #[test]
    fn the_program_is_told_what_the_agent_has_learned() {
        let desk = Desk::new("owner");
        let mut a = agent(&desk);
        let skill = |name: &str, origin| Skill {
            proof: Some(Proof { applied_at: Some(5.0), ..Proof::default() }),
            name: name.into(),
            description: "d".into(),
            body: "b".into(),
            source_trajectories: vec![],
            origin,
            auto: None,
            file: None,
            baseline: Some(1.0),
            candidate: None,
            validation: None,
        };
        a.policy.skills = Some(vec![skill("a", Origin::Sleep), skill("b", Origin::Resource)]);
        let usage = |name: &str, count, last| SkillUse {
            name: name.into(),
            action: "read".into(),
            client: "codex".into(),
            count,
            last,
        };
        let all = owner(&a, &[usage("a", 2.0, 9.0), usage("a", 1.0, 7.0), usage("x", 5.0, 5.0)]);
        assert_eq!((&all["id"], &all["own"]), (&json!(a.id), &json!(["demo"])));
        let row = r#"{"name":"a","description":"d","body":"b","at":5.0,"always":true,"count":3.0,"last":9.0,"before":1.0}"#;
        assert_eq!(serde_json::from_str::<Value>(row).unwrap(), all["learned"][0]);
        assert_eq!(
            (&all["learned"][1]["always"], &all["learned"][1]["count"]),
            (&json!(false), &json!(0.0))
        );
    }
    #[test]
    fn only_the_programs_that_are_wanted() {
        let some = wanted(Some(&["python", "nothing"]));
        assert_eq!((some.len(), &some[0]["id"]), (1, &json!("python")));
        assert!(some[0]["names"].is_array() && some[0]["places"].is_array());
        assert!(some[0].get("title").is_none() && wanted(None).len() == ALL.programs.len());
    }
    #[test]
    fn the_skills_are_looked_at_once_in_a_while() {
        let kits = Kits::default();
        assert!(!kits.is_ready() && kits.get("x").is_none());
        let while_ = Duration::from_secs(60);
        assert!(kits.is_due(while_));
        assert!(!kits.is_due(while_), "somebody does it already");
        assert!(kits.is_due(Duration::ZERO));
        kits.expire();
        assert!(kits.is_due(while_));
    }
}
