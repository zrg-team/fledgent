//! Adding a project: the folders in which clients have worked, a look at one before it is a project,
//! and one request with everything that the user has chosen for it.
use super::{
    asks::{Alone, Request},
    learn::unaffected,
    sync::{settle, Done, Look, Pick},
    Service,
};
use crate::{
    clients::{
        guides::{guides, Scope},
        profile::{connect, refresh},
    },
    control, fault,
    fault::Res,
    learning::{grow::allow, rules::take_over},
    paths::{basename, inside, real_or},
    places::Places,
    project::{folder_there, name_of, repo_of},
    types::{Agent, Client, OnDemand, Rule},
};
use fledgent_files as files;
use fledgent_js as js;
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use serde_with::skip_serializing_none;
use std::{collections::HashMap, path::Path, sync::Arc, thread};

/// The ID of a folder that is no project yet.
const NEW: &str = "ra-new";
/// More folders than anybody looks through.
const MOST: usize = 300;
/// So much of a text is shown before it counts.
const LONGEST: usize = 6000;

/// A folder in which clients have worked.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Folder {
    pub path: String,
    pub name: String,
    /// Whoever has worked there most comes first.
    pub clients: Vec<Client>,
    pub sessions: usize,
    /// When it was used last.
    pub used: f64,
    pub memories: usize,
    #[serde(skip)]
    kept: Kept,
    #[serde(skip)]
    by: IndexMap<Client, usize>,
}
/// The place with the memories of a folder.
#[derive(Clone, Debug, Default, PartialEq)]
struct Kept {
    place: String,
    clients: IndexMap<Client, usize>,
}
#[derive(Serialize)]
struct Guide {
    label: String,
    clients: Vec<Client>,
    scope: Scope,
}
/// What is known about a folder before it is a project.
#[skip_serializing_none]
#[derive(Serialize)]
pub struct FolderLook {
    root: String,
    name: String,
    agent: Option<String>,
    found: Folder,
    place: Option<String>,
    memories: IndexMap<Client, usize>,
    guides: Vec<Guide>,
    sync: Look,
}
/// What counts before the files of a project get their place.
#[skip_serializing_none]
#[derive(Serialize)]
pub struct FilesLook {
    controls: Vec<control::Seen>,
    brings: Option<Brings>,
}
/// The files that somebody else has shared with the folder.
#[derive(Serialize)]
struct Brings {
    files: Vec<Brought>,
    rules: usize,
    skills: usize,
}
#[derive(Serialize)]
struct Brought {
    file: String,
    text: String,
}
#[derive(Deserialize)]
pub struct Tidy {
    client: Option<Client>,
    language: String,
}
/// What is not named stays as it is.
#[derive(Deserialize)]
pub struct SetUp {
    clients: Vec<Client>,
    #[serde(default)]
    picks: Vec<Pick>,
    #[serde(default)]
    left: Vec<String>,
    rest: Option<Rule>,
    alike: Option<bool>,
    tidy: Option<Tidy>,
    sessions: Option<bool>,
    freehand: Option<bool>,
    #[serde(rename = "onDemand")]
    on_demand: Option<bool>,
    messages: Option<bool>,
    instructions: Option<String>,
}

/// Windows does not tell small and capital letters apart.
fn key(path: &str) -> String {
    let path = path.trim_end_matches(['/', '\\']);
    if cfg!(windows) {
        path.to_lowercase()
    } else {
        path.to_owned()
    }
}
/// The two features, each only when it was asked for.
fn chosen(a: &mut Agent, all: &SetUp) {
    let set = &mut a.settings;
    set.freehand = all.freehand.or(set.freehand);
    let on = |on| if on { OnDemand::All } else { OnDemand::Off };
    set.on_demand = all.on_demand.map(on).or(set.on_demand);
    set.messages = all.messages.or(set.messages);
}
impl Service {
    /// Every folder that is still there, whatever it is, with who has worked in it.
    fn worked_in(&self) -> Res<HashMap<String, Folder>> {
        #[derive(Deserialize)]
        struct Row {
            client: Client,
            agent: Option<String>,
            folder: Option<String>,
            helper: bool,
            sessions: usize,
            used: f64,
        }
        #[derive(Deserialize)]
        struct Totals {
            rows: Vec<Row>,
        }
        #[derive(Deserialize)]
        struct Place {
            id: String,
            agent: Option<String>,
            folder: Option<String>,
            count: usize,
            clients: IndexMap<Client, usize>,
            at: f64,
        }
        #[derive(Deserialize)]
        struct Home {
            places: Vec<Place>,
        }
        // Two programs answer this, and nobody waits for one after the other.
        let (rows, places) = thread::scope(|s| {
            let kept = s.spawn(|| self.memory.question(self, json!({ "op": "home" })));
            let rows = self.storage.ask(self, json!({ "op": "storageTotals" }));
            (rows, kept.join().expect("nothing in it can panic"))
        });
        let totals: Totals = serde_json::from_str(rows?.get())?;
        // Without them the list is still of use.
        let home = places.ok().and_then(|home| serde_json::from_value::<Home>(home).ok());
        let mut all: HashMap<String, Folder> = HashMap::new();
        // Many sessions are in the same folder, and each question goes to the disk.
        let mut known: HashMap<String, Option<String>> = HashMap::new();
        let mut main = |folder: &str| {
            let find = || {
                folder_there(folder).then(|| repo_of(folder).unwrap_or_else(|_| folder.to_owned()))
            };
            known.entry(folder.to_owned()).or_insert_with(find).clone()
        };
        let rows = totals.rows.into_iter().filter(|r| r.agent.is_none() && !r.helper);
        for r in rows {
            let Some(path) = r.folder.as_deref().and_then(&mut main) else { continue };
            let f = all.entry(key(&path)).or_default();
            f.path = path;
            f.sessions += r.sessions;
            f.used = f.used.max(r.used);
            *f.by.entry(r.client).or_default() += r.sessions;
        }
        for p in home.into_iter().flat_map(|h| h.places).filter(|p| p.agent.is_none()) {
            let Some(path) = p.folder.as_deref().and_then(&mut main) else { continue };
            let f = all.entry(key(&path)).or_default();
            f.path = path;
            f.used = f.used.max(p.at);
            f.memories += p.count;
            // A worktree has a place of its own. Most of it is in the folder itself.
            if p.count >= f.kept.clients.values().sum() {
                f.kept = Kept { place: p.id, clients: p.clients.clone() };
            }
            for client in p.clients.into_keys() {
                f.by.entry(client).or_default();
            }
        }
        for f in all.values_mut() {
            f.name = basename(&f.path).to_owned();
            f.by.sort_by(|_, a, _, b| b.cmp(a));
            f.clients = f.by.keys().copied().collect();
        }
        Ok(all)
    }
    /// The project that has this folder, is in it, or has it inside. Only one of them can be one.
    fn overlapping(&self, root: &str) -> Res<Option<String>> {
        let roots = self.pool.get()?.roots()?;
        let same = roots.iter().find(|(_, r)| r == root);
        let near = || roots.iter().find(|(_, r)| inside(r, root) || inside(root, r));
        Ok(same.or_else(near).map(|(id, _)| id.clone()))
    }
    /// Folders in which clients have worked and that could be a project, the last one first.
    pub fn setup_found(&self) -> Res<Vec<Folder>> {
        let world = &self.world;
        let neutral = Places::of(world).neutral;
        let is_project = |f: &Folder| {
            let root = real_or(&f.path);
            let own = [&*self.pool.dir, &*world.home].iter().any(|dir| inside(&root, dir));
            !own && !inside(&self.pool.dir, &root)
                && !neutral.iter().any(|dir| inside(dir, &root))
                && self.overlapping(&root).is_ok_and(|project| project.is_none())
        };
        let mut all: Vec<Folder> = self.worked_in()?.into_values().filter(is_project).collect();
        all.sort_by(|a, b| b.used.total_cmp(&a.used).then_with(|| a.path.cmp(&b.path)));
        all.truncate(MOST);
        Ok(all)
    }
    /// What the clients know about a folder, and what they do not have in common there. Nothing of it
    /// is saved.
    pub fn setup_look(&self, root: &str) -> Res<FolderLook> {
        // The same rules as for a project.
        let mut a = crate::agent::create(root, &name_of(root), Client::ALL[0])?;
        a.id = NEW.into();
        let root = a.root.clone();
        if inside(&root, &self.pool.dir) || inside(&self.pool.dir, &root) {
            return Err(fault!("folderOverlap"));
        }
        let none =
            Folder { name: basename(&root).to_owned(), path: root.clone(), ..Folder::default() };
        let mut out = FolderLook {
            agent: self.overlapping(&root)?,
            name: a.name.clone(),
            found: none,
            place: None,
            memories: IndexMap::new(),
            guides: vec![],
            sync: Look::default(),
            root,
        };
        if out.agent.is_some() {
            return Ok(out);
        }
        let (found, sync) = thread::scope(|s| {
            let found = s.spawn(|| self.worked_in());
            let sync = self.look_before(&a);
            (found.join().expect("nothing in it can panic"), sync)
        });
        out.sync = sync?;
        // Who has worked here is only of interest, so a problem with it stops nobody.
        if let Some(mut found) = found.ok().and_then(|mut all| all.remove(&key(&out.root))) {
            let kept = std::mem::take(&mut found.kept);
            out.place = Some(kept.place).filter(|place| !place.is_empty());
            out.memories = kept.clients;
            out.found = found;
        }
        let read = guides(&self.world, &out.root).files.into_iter();
        out.guides =
            read.map(|f| Guide { label: f.label, clients: f.clients, scope: f.scope }).collect();
        Ok(out)
    }
    /// The folder of a project, or one that could be a project.
    pub(super) fn folder_of(&self, id: &str, raw: &Value) -> Res<String> {
        let root = if id.is_empty() {
            let path = raw["root"].as_str().ok_or_else(|| fault!("invalidInput"))?;
            let root = crate::agent::create(path, &name_of(path), Client::ALL[0])?.root;
            if inside(&root, &self.pool.dir) || inside(&self.pool.dir, &root) {
                return Err(fault!("folderOverlap"));
            }
            root
        } else {
            self.agent(id)?.root
        };
        crate::project::check_root(&root)?;
        Ok(root)
    }
    /// Which source controls have the folder, and whose files are in it already. Nobody has to read
    /// these files before they count, but everybody can.
    pub(super) fn files_before(&self, root: &str) -> FilesLook {
        let place = files::Place::in_project(Path::new(&self.pool.dir), NEW, Path::new(root));
        let texts = files::read(&place).texts;
        let (own, _) = files::Project::read(&texts);
        let brought = |(file, text): (String, String)| Brought {
            file,
            text: js::cut(&text, LONGEST).to_owned(),
        };
        let brings = (own.instructions.is_some()
            || !own.rules.is_empty()
            || !own.skills.is_empty())
        .then(|| Brings {
            rules: own.rules.len(),
            skills: own.skills.len(),
            files: texts.into_iter().take(MOST).map(brought).collect(),
        });
        FilesLook { controls: control::look(&self.world, root, files::FOLDER), brings }
    }
    /// Everything that the user has chosen while the project was added. It is one change, so there is
    /// never half of it.
    pub fn set_up(self: &Arc<Self>, a: &Agent, mut all: SetUp) -> Res<Done> {
        let world = &*self.world;
        let mut then = a.clone();
        // With the second one, more servers reach every client.
        chosen(&mut then, &all);
        let look = self.sync_look(&then)?;
        // The user has chosen before this was a project, and its ID is a part of those of its servers.
        let names = look.since(world, &Agent { id: NEW.into(), ..then });
        let now = |id: &mut String| {
            if let Some(name) = names.get(id) {
                id.clone_from(name);
            }
        };
        for p in &mut all.picks {
            now(&mut p.gap);
            p.side.as_mut().map(now);
        }
        all.left.iter_mut().for_each(now);
        let all = all;
        // A file can have changed since the user has seen it, and some servers only work on
        // demand. What cannot be solved now is shown as open.
        let there = |id: &String| look.gaps.iter().any(|g| g.id == *id && g.how.is_some());
        let picks = all.picks.iter().filter(|p| there(&p.gap));
        let mut solved = picks.map(|p| look.picked(p)).collect::<Res<Vec<_>>>()?;
        if all.rest.is_some() {
            let chosen: Vec<String> = solved.iter().map(|s| s.id.clone()).collect();
            let free = |id: &String| !chosen.contains(id) && !all.left.contains(id);
            solved.extend(look.rest(all.rest, |g| free(&g.id))?);
        }
        let place = self.shared_place(&a.id)?;
        self.commit(&a.id, |x| {
            if let Some(text) = all.instructions.clone().filter(|text| !text.is_empty()) {
                unaffected(x, |x| {
                    x.checkpoint();
                    x.policy.instructions = Some(text);
                    Ok(())
                })?;
            }
            settle(world, x, &look, &solved, &all.left)?;
            chosen(x, &all);
            if let Some(on) = all.alike {
                let sync = x.sync.get_or_insert_default();
                (sync.share, sync.rule) = (Some(on), all.rest.filter(|_| on));
            }
            if let Some(on) = all.sessions {
                unaffected(x, |x| {
                    allow(x, Some(on), None);
                    take_over(x);
                    Ok(())
                })?;
            }
            for client in &all.clients {
                // Its old profile can be there, and changed by hand. The project says so later.
                let _ = connect(world, x, *client, place.as_ref());
            }
            refresh(world, x)?;
            x.event("setUp", &solved.len().to_string());
            Ok(())
        })?;
        if all.alike == Some(true) && !a.shares_memory() {
            self.memory.make(self, json!({ "op": "adopt", "place": a.id }))?;
        }
        if let Some(Tidy { client, language }) = all.tidy {
            let place = Some(a.id.clone());
            let auto = Alone { place, on: true, client: Some(client), language };
            self.memory.tidy.change(self, &Request::MemoryAuto(auto))?;
        }
        if all.sessions.is_some() {
            self.wake(&self.agent(&a.id)?)?;
        }
        Ok(Done { gaps: solved.into_iter().map(|s| s.id).collect() })
    }
}
