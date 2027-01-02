//! Setting up an app in a project: its instructions, skills and servers. And what an app can count
//! on here.
use super::asks::{Drop, Order};
use crate::{
    clients::{
        choice::{present, suggested},
        profile::{connect, refresh, status},
        routes::{routing, runners, switch, Route, Seen},
        vault,
    },
    contracts::{app_of, limit, App, Picked, ALL},
    fault,
    fault::{Fault, Res},
    helpers::{fields, Follow},
    home::{there, World},
    paths::{dirname, inside, is_absolute, join, resolve, WINDOWS},
    programs::{look_again, run, Job},
    skills::{install as install_skill, surroundings},
    types::{now, Agent, AppPart, AppUse, Client, Missed},
};
use fledgent_files::Place;
use fledgent_js as js;
use indexmap::IndexMap;
use parking_lot::Mutex;
use serde::Deserialize;
use serde_json::{json, value::RawValue, Map, Value};
use std::{collections::HashSet, fs, thread, time::Duration};

/// What a new project and the apps can count on here. The page asks when an installer has just ended.
pub fn machine(world: &World, dir: &str, agents: &[Agent]) -> Res<Value> {
    look_again();
    let here = present(world, dir);
    let roots: Vec<String> = agents.iter().map(|a| a.root.clone()).collect();
    let mut found = surroundings(world, &roots)?;
    let mut take = |name: &str| found.remove(name).unwrap_or_default();
    let clients = Client::ALL.iter().map(|c| (c.name().to_owned(), here.contains(c).into()));
    let clients: Map<String, Value> = clients.collect();
    let platform = if WINDOWS {
        "windows"
    } else if cfg!(target_os = "macos") {
        "mac"
    } else {
        "linux"
    };
    Ok(js::row([
        ("platform", Some(platform.into())),
        ("places", Some(take("places"))),
        ("clients", Some(clients.into())),
        ("client", suggested(world, &here, agents).map(|c| c.name().into())),
        ("runners", Some(json!(runners(world, dir)))),
        ("programs", Some(take("programs"))),
    ]))
}

/// Makes an empty folder for a new project and hands it to `then`. When that fails, only what was
/// made here goes away again. A folder that holds anything is never touched.
pub fn in_new_folder(
    world: &World,
    root: &str,
    git: Option<&str>,
    then: impl FnOnce(&str) -> Res<()>,
) -> Res<()> {
    if !is_absolute(root) {
        return Err(fault!("absolutePathRequired"));
    }
    let root = &*resolve(&[root]);
    if let Ok(old) = fs::symlink_metadata(root) {
        if !old.is_dir() || fs::read_dir(root)?.next().is_some() {
            return Err(fault!("folderNotEmpty"));
        }
    }
    // The highest folder that is missing now.
    let (mut made, mut dir) = (None, root.to_owned());
    while !there(&dir) && dir != dirname(&dir) {
        let up = dirname(&dir);
        made = Some(std::mem::replace(&mut dir, up));
    }
    fs::create_dir_all(root).map_err(|e| fault!("folderNotMade", detail = code_of(&e)))?;
    let done = start_git(world, root, git).and_then(|()| then(root));
    if done.is_err() {
        let _ = fs::remove_dir_all(join(&[root, ".git"]));
        // This stops at the first folder that holds something.
        let mut dir = root.to_owned();
        while made.as_ref().is_some_and(|made| inside(made, &dir)) && fs::remove_dir(&dir).is_ok() {
            dir = dirname(&dir);
        }
    }
    done
}
/// The name of a problem as Node has it, for the common ones.
fn code_of(e: &std::io::Error) -> String {
    use std::io::ErrorKind::*;
    match e.kind() {
        PermissionDenied => "EACCES".into(),
        NotFound => "ENOENT".into(),
        AlreadyExists => "EEXIST".into(),
        NotADirectory => "ENOTDIR".into(),
        ReadOnlyFilesystem => "EROFS".into(),
        StorageFull => "ENOSPC".into(),
        _ => e.to_string(),
    }
}
fn start_git(world: &World, root: &str, git: Option<&str>) -> Res<()> {
    let Some(git) = git else { return Ok(()) };
    // A session of git around this program must not point to another repository.
    let env = world.vars().filter(|(name, _)| !js::pattern!(r"(?i)^GIT_").is_match(name));
    let args = ["init".to_owned(), "--quiet".into()];
    let mut job = Job::new(git, &args, Duration::from_secs(20));
    job.env = Some(env.map(|(k, v)| (k.to_owned(), v.to_owned())).collect());
    (job.dir, job.most) = (Some(root), 1 << 20);
    let failed = |detail: &str| fault!("gitFailed", detail = js::cut(js::trim(detail), 300));
    let said = run(job).map_err(|e| failed(&e.to_string()))?;
    said.ok().then_some(()).ok_or_else(|| failed(&said.errors))
}

/// The skills of one agent, as `engines/skills` describes them.
#[derive(Deserialize, Default)]
pub struct Kit {
    pub skills: Vec<Known>,
}
#[derive(Deserialize)]
pub struct Known {
    pub id: String,
    pub name: String,
    /// `repo`, `user` or `learned`
    pub scope: String,
    clients: Vec<Client>,
    origin: Option<Source>,
    pub test: Option<serde::de::IgnoredAny>,
}
#[derive(Deserialize)]
struct Source {
    id: Option<String>,
}
impl Kit {
    pub fn of(raw: Option<&RawValue>) -> Self {
        raw.and_then(|raw| serde_json::from_str(raw.get()).ok()).unwrap_or_default()
    }
}
fn named_as(pick: &Picked) -> &str {
    pick.id.rsplit('/').next().unwrap_or_default()
}
/// The installed copy of a skill, also when the user installed it in another way.
fn copy_of<'a>(kit: &'a Kit, pick: &Picked) -> Option<&'a Known> {
    let all = || kit.skills.iter().filter(|s| s.scope != "learned");
    let from = |s: &&Known| s.origin.as_ref().is_some_and(|o| o.id.as_ref() == Some(&pick.id));
    all().find(from).or_else(|| all().find(|s| s.name == named_as(pick)))
}
fn route_of<'a>(routes: &'a [Route], id: &str) -> Option<&'a Route> {
    let tool = ALL.builtins.iter().find(|b| b.name == id).map(|b| &*b.tool);
    let fits = |r: &&Route| {
        r.issue.is_none()
            && match tool {
                Some(tool) => r.origin == "builtin" && r.tool.as_deref() == Some(tool),
                None => r.preset.as_deref() == Some(id),
            }
    };
    let all = || routes.iter().filter(fits);
    all().find(|r| r.enabled).or_else(|| all().next())
}
fn routes(world: &World, a: &Agent) -> Vec<Route> {
    routing(world, a, &mut Seen::default()).shown.routes
}
/// A server from the list has to be saved on this computer before an agent can use it.
fn provide(world: &World, a: &Agent, id: &str) -> Res<()> {
    let found = routing(world, a, &mut Seen::default());
    if route_of(&found.shown.routes, id).is_some() {
        return Ok(());
    }
    let preset = ALL.presets.iter().find(|p| p.id == id);
    let preset = preset.ok_or_else(|| fault!("routeUnavailable"))?;
    if let Some(command) = preset.command.as_deref().filter(|c| !found.runners.contains(c)) {
        return Err(fault!("runnerMissing", name = command));
    }
    vault::write(world, Some(&preset.spec()), None, None, None).map(|_| ())
}

fn part_key(kind: &str, id: &str) -> String {
    format!("{kind} {id}")
}
/// Tells how each part of an app is doing.
struct Steps<'a> {
    app: &'static App,
    steps: usize,
    parts: Mutex<IndexMap<String, &'static str>>,
    missed: Mutex<Vec<Missed>>,
    report: Follow<'a>,
}
impl Steps<'_> {
    fn say(&self, key: String, state: &'static str) {
        let mut parts = self.parts.lock();
        parts.insert(key, state);
        let step = parts.values().filter(|s| **s != "doing").count();
        (self.report)(fields(json!({
            "phase": "setup", "agent": self.app.id, "step": step, "steps": self.steps,
            "parts": &*parts
        })));
    }
    fn miss(&self, kind: &str, id: &str, e: Fault) {
        self.missed.lock().push(missed(kind, id, e));
        self.say(part_key(kind, id), "missed");
    }
}
fn missed(kind: &str, id: &str, e: Fault) -> Missed {
    Missed { kind: kind.into(), id: id.into(), why: e.0 }
}
/// What setting up an app led to. Parts that failed do not hold up the others.
pub struct Prepared {
    app: &'static App,
    skills: Vec<AppPart>,
    tools: Vec<String>,
    missed: Vec<Missed>,
}
fn used<'a>(a: &'a Agent, id: &str) -> Option<&'a AppUse> {
    a.policy.apps().iter().find(|x| x.id == id)
}
/// Downloads the skills and saves the servers. The agent itself is not changed yet.
pub fn prepare(world: &World, a: &Agent, r: &Order, kit: &Kit, report: Follow) -> Res<Prepared> {
    let app = app_of(&r.app).ok_or_else(|| fault!("appMissing"))?;
    let most = limit("maxApps");
    if a.policy.apps().iter().filter(|x| x.id != app.id).count() >= most {
        return Err(fault!("appsFull", count = most));
    }
    let before = used(a, &app.id);
    let wanted_skill =
        |s: &&Picked| r.skills.as_ref().is_none_or(|x| x.iter().any(|x| x.id == s.id));
    let picks: Vec<&Picked> = app.skills.iter().filter(wanted_skill).collect();
    let wanted_tool = |id: &&String| r.tools.as_ref().is_none_or(|x| x.contains(id));
    let tools: Vec<&String> = app.tools.iter().filter(wanted_tool).collect();
    let steps = Steps {
        app,
        steps: picks.len() + tools.len() + 1,
        parts: Mutex::default(),
        missed: Mutex::default(),
        report,
    };
    let mut wanted = vec![r.client];
    wanted.extend(present(world, &a.root).into_iter().filter(|c| *c != r.client));
    let skill = |pick: &Picked| -> Option<AppPart> {
        let key = part_key("skill", &pick.id);
        let own = before.is_some_and(|b| b.skills.iter().any(|s| s.id == pick.id && s.own));
        let copy = copy_of(kit, pick);
        let has = |c: &Client| copy.is_some_and(|copy| copy.clients.contains(c));
        if let Some(copy) = copy.filter(|_| has(&r.client)) {
            steps.say(key, "there");
            return Some(AppPart { id: pick.id.clone(), name: copy.name.clone(), own });
        }
        steps.say(key.clone(), "doing");
        let lacking: Vec<Client> = wanted.iter().copied().filter(|c| !has(c)).collect();
        let risk = r.risks.as_ref().is_some_and(|risks| risks.contains(&pick.id));
        let from = json!({ "registry": pick.registry, "id": pick.id });
        match install_skill(world, a, &from, &lacking, false, risk) {
            Ok(done) => {
                steps.say(key, "done");
                Some(AppPart { id: pick.id.clone(), name: done.name, own: true })
            }
            Err(e) => {
                steps.miss("skill", &pick.id, e);
                None
            }
        }
    };
    let skills = thread::scope(|scope| {
        let all: Vec<_> = picks.iter().map(|pick| scope.spawn(|| skill(pick))).collect();
        all.into_iter().filter_map(|one| one.join().ok().flatten()).collect()
    });
    let mut ready = vec![];
    for id in tools {
        match provide(world, a, id) {
            Ok(()) => ready.push(id.clone()),
            Err(e) => steps.miss("tool", id, e),
        }
    }
    let missed = steps.missed.into_inner();
    Ok(Prepared { app, skills, tools: ready, missed })
}
/// Writes the app into the agent: instructions, tools and the profile of the chosen client.
pub fn adopt(
    world: &World,
    x: &mut Agent,
    r: &Order,
    (found, shared): (&Prepared, Option<&Place>),
    report: Follow,
) -> Res<()> {
    let Prepared { app, skills, .. } = found;
    let mut lacks = found.missed.clone();
    let before = used(x, &app.id).cloned();
    let brief = r.brief.clone().or_else(|| before.as_ref().map(|b| b.brief.clone()));
    let brief = brief.unwrap_or_else(|| app.brief.clone());
    // Setting up missing parts again changes no instructions, so there is nothing to undo.
    if before.as_ref().map(|b| &b.brief) != Some(&brief) {
        x.checkpoint();
    }
    let mut tools: Vec<AppPart> = vec![];
    for id in &found.tools {
        let mut take = || -> Res<AppPart> {
            let all = routes(world, x);
            let route = route_of(&all, id).ok_or_else(|| fault!("routeUnavailable"))?;
            let had = before.as_ref().is_some_and(|b| b.tools.iter().any(|t| t.id == *id && t.own));
            if !route.enabled {
                switch(world, x, &route.key, true)?;
            }
            Ok(AppPart { id: id.clone(), name: route.name.clone(), own: !route.enabled || had })
        };
        match take() {
            Ok(part) => tools.push(part),
            Err(e) => lacks.push(missed("tool", id, e)),
        }
    }
    let place = AppUse {
        id: app.id.clone(),
        at: before.as_ref().map_or_else(now, |b| b.at),
        brief,
        skills: skills.clone(),
        tools: tools.clone(),
        missed: lacks.clone(),
    };
    // An app keeps its place. A new one comes first.
    let all = x.policy.apps.get_or_insert_with(Vec::new);
    match all.iter_mut().find(|u| u.id == app.id) {
        Some(old) => *old = place,
        None => all.insert(0, place),
    }
    if status(world, x, r.client).state != "ready" {
        if let Err(e) = connect(world, x, r.client, shared) {
            lacks.push(missed("profile", r.client.name(), e));
            let all = x.policy.apps.iter_mut().flatten();
            all.filter(|u| u.id == app.id).for_each(|u| u.missed.clone_from(&lacks));
        }
    }
    // A profile that was edited by hand is kept. The agent's own page says so.
    let _ = refresh(world, x);
    let mut parts: IndexMap<String, &str> = IndexMap::new();
    parts.extend(skills.iter().map(|s| (part_key("skill", &s.id), "done")));
    parts.extend(tools.iter().map(|t| (part_key("tool", &t.id), "done")));
    parts.insert(part_key("profile", r.client.name()), "done");
    parts.extend(lacks.iter().map(|m| (part_key(&m.kind, &m.id), "missed")));
    let steps = parts.len();
    report(fields(json!({
        "phase": "setup", "agent": app.id, "step": steps, "steps": steps, "parts": parts
    })));
    x.event("useApp", &app.id);
    Ok(())
}
/// The skill folders that only this app brought along.
pub fn own_skills(a: &Agent, id: &str, kit: &Kit) -> Vec<String> {
    let kept: HashSet<&String> = a
        .policy
        .apps()
        .iter()
        .filter(|u| u.id != id)
        .flat_map(|u| u.skills.iter().map(|s| &s.name))
        .collect();
    let mine = used(a, id).map(|u| &*u.skills).unwrap_or_default();
    let names: Vec<&String> =
        mine.iter().filter(|s| s.own && !kept.contains(&s.name)).map(|s| &s.name).collect();
    let own = kit.skills.iter().filter(|s| s.scope == "repo" && names.contains(&&s.name));
    own.map(|s| s.id.clone()).collect()
}
/// Takes an app out of a project. Files that the agent made with it always stay.
pub fn release(world: &World, x: &mut Agent, r: &Drop) -> Res<()> {
    let gone = used(x, &r.app).cloned().ok_or_else(|| fault!("appNotUsed"))?;
    x.checkpoint();
    if let Some(all) = &mut x.policy.apps {
        all.retain(|u| u.id != gone.id);
    }
    for part in gone.tools.iter().filter(|t| r.tools && t.own) {
        if x.policy.apps().iter().any(|u| u.tools.iter().any(|t| t.id == part.id)) {
            continue;
        }
        let all = routes(world, x);
        if let Some(route) = route_of(&all, &part.id).filter(|route| route.enabled) {
            switch(world, x, &route.key, false)?;
        }
    }
    // As above: a profile that was edited by hand is kept.
    let _ = refresh(world, x);
    x.event("dropApp", &gone.id);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};
    fn picked(id: &str) -> &'static Picked {
        let all = || ALL.apps.iter().flat_map(|app| &app.skills);
        all().find(|s| s.id == id).unwrap()
    }
    fn kit(rows: Value) -> Kit {
        serde_json::from_value(json!({ "skills": rows })).unwrap()
    }
    fn part(id: &str, own: bool) -> AppPart {
        let name = id.rsplit('/').next().unwrap().to_owned();
        AppPart { id: id.into(), name, own }
    }
    fn using(id: &str, skills: Vec<AppPart>, tools: Vec<AppPart>) -> AppUse {
        AppUse { id: id.into(), at: 1.0, brief: "b".into(), skills, tools, missed: vec![] }
    }
    #[test]
    fn a_folder_that_was_made_for_nothing_goes_away_again() {
        let desk = Desk::new("new-folder");
        let w = world(&desk, &[]);
        let make = |name: &str, git, then: &dyn Fn(&str) -> Res<()>| {
            in_new_folder(&w, &desk.at(name), git, then)
        };
        let fails = |_: &str| Err(fault!("invalidInput"));
        make("a/b", None, &|_| Ok(())).unwrap();
        assert!(there(&desk.at("a/b")));
        assert!(make("a/c/d", None, &fails).unwrap_err().is("invalidInput"));
        assert!(there(&desk.at("a")) && !there(&desk.at("a/c")));
        // What somebody else has put there meanwhile stays, and with it the folder.
        let used = |root: &str| {
            fs::write(join(&[root, "own.txt"]), "").unwrap();
            fails(root)
        };
        assert!(make("x/y", None, &used).is_err() && there(&desk.at("x/y/own.txt")));
        assert!(make("x/y", None, &|_| Ok(())).unwrap_err().is("folderNotEmpty"));
        assert!(make("x/y/own.txt", None, &|_| Ok(())).unwrap_err().is("folderNotEmpty"));
        let e = make("g", Some("no such git"), &|_| panic!("it has no repository")).unwrap_err();
        assert!(e.is("gitFailed") && !there(&desk.at("g")));
        // An empty folder of the user can be used, and stays when something fails.
        assert!(make("a/b", None, &fails).is_err() && there(&desk.at("a/b")));
        let e = in_new_folder(&w, "relative", None, |_| Ok(())).unwrap_err();
        assert!(e.is("absolutePathRequired"));
    }
    #[test]
    fn a_skill_is_known_by_where_it_came_from_or_by_its_name() {
        let row = |id: &str, name: &str, scope: &str, from: Option<&str>| json!({ "id": id, "name": name, "scope": scope, "clients": ["claude"], "origin": from.map(|id| json!({ "id": id })) });
        let pick = picked("fledgent/sprite-stack");
        let all = kit(json!([
            row("1", "sprite-stack", "learned", None),
            row("2", "sprite-stack", "repo", None),
            row("3", "renamed", "user", Some("fledgent/sprite-stack"))
        ]));
        assert_eq!(copy_of(&all, pick).unwrap().id, "3");
        let by_name = kit(json!([
            row("1", "sprite-stack", "learned", None),
            row("2", "sprite-stack", "repo", None)
        ]));
        assert_eq!(copy_of(&by_name, pick).unwrap().id, "2");
        assert!(copy_of(&Kit::of(None), pick).is_none());
    }
    #[test]
    fn a_skill_stays_while_another_app_needs_it() {
        let desk = Desk::new("own-skills");
        let mut a = agent(&desk);
        a.policy.apps = Some(vec![
            using("one", vec![part("r/a", true), part("r/b", true), part("r/c", false)], vec![]),
            using("two", vec![part("r/b", true)], vec![]),
        ]);
        let row = |id: &str, name: &str, scope: &str| json!({ "id": id, "name": name, "scope": scope, "clients": [] });
        let all = kit(json!([
            row("1", "a", "repo"),
            row("2", "a", "user"),
            row("3", "b", "repo"),
            row("4", "c", "repo")
        ]));
        assert_eq!(own_skills(&a, "one", &all), ["1"]);
        assert!(own_skills(&a, "two", &all).is_empty() && own_skills(&a, "x", &all).is_empty());
    }
    #[test]
    fn an_app_that_goes_takes_only_its_own_servers_along() {
        let desk = Desk::new("release");
        let (w, mut a) = (world(&desk, &[]), agent(&desk));
        let key = |a: &Agent, id: &str| route_of(&routes(&w, a), id).unwrap().key.clone();
        for id in ["repo-images", "repo-color", "repo-outline"] {
            let key = key(&a, id);
            switch(&w, &mut a, &key, true).unwrap();
        }
        let tools =
            vec![part("repo-images", true), part("repo-color", true), part("repo-outline", false)];
        a.policy.apps = Some(vec![
            using("one", vec![], tools),
            using("two", vec![], vec![part("repo-color", false)]),
        ]);
        let on = |a: &Agent| {
            let on = routes(&w, a).into_iter().filter(|r| r.enabled);
            let mut names: Vec<_> = on.map(|r| r.name).collect();
            names.sort();
            names
        };
        assert_eq!(on(&a).len(), 3);
        let gone = |app: &str, tools| Drop { app: app.into(), skills: false, tools };
        assert!(release(&w, &mut a, &gone("x", true)).unwrap_err().is("appNotUsed"));
        let mut kept = a.clone();
        release(&w, &mut kept, &gone("one", false)).unwrap();
        assert_eq!((on(&kept).len(), kept.policy.apps().len()), (3, 1));
        release(&w, &mut a, &gone("one", true)).unwrap();
        assert_eq!(on(&a), ["repo-color", "repo-outline"]);
        assert_eq!((&*a.events[0].kind, a.rev, a.undo.len()), ("dropApp", 1.0, 1));
    }
}
