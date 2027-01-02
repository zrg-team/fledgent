//! What the window, the browser and the command line ask for. Every request comes in here as a JSON
//! text and gets one back.
mod answers;
mod apps;
pub mod asks;
mod attachments;
mod builds;
mod changes;
mod chat_news;
pub mod files;
pub(crate) use files::task_folder;
mod find;
pub mod learn;
mod memory;
mod moves;
mod open;
pub mod preview;
mod progress;
mod project_files;
mod requests;
mod running;
mod search;
mod sessions;
pub mod setup;
mod source;
pub(crate) mod storage;
pub mod sync;
#[cfg(test)]
mod tests;
mod tidy;
mod watch;
pub(crate) mod work;

use crate::{
    clients::{
        choice::{present, suggested},
        get::{sign_in_line, signed_in},
        guides::guides,
        profile::{freehand, guide, status, uninstall, Freehand, Status},
        routes::{servers, Route, Seen},
        shelf,
        start::executable,
        vault::{Vault, VaultState},
    },
    fault,
    fault::{Fault, Res, Text},
    helpers::fields,
    history::{live::Watcher, usage, Limits, Programs},
    home::World,
    learning::{documents::places::nearby, rules::against, runs::Runs},
    messages::ask::MessageAsk,
    paths::inside,
    project::{folder_there, hash, short},
    skills::{market, Kits},
    store::{Pool, SkillUse, Store, Unreadable},
    terminal::{State, Terminals},
    types::{now, Agent, Client, OnDemand},
};
pub use storage::with as joined;

use asks::{LiveAsk, PreviewAsk, TerminalAsk};
use changes::Changes;
use fledgent_js as js;
use indexmap::IndexMap;
use moves::Moves;
use parking_lot::Mutex;
use preview::Previews;
use progress::Works;
use running::Running;
use search::Search;
use serde::{Deserialize, Serialize};
use serde_json::{
    json,
    value::{to_raw_value, RawValue},
    Map, Value,
};
use serde_with::skip_serializing_none;
use sessions::Sessions;
use std::{
    collections::{BTreeMap, HashMap},
    sync::{
        mpsc::{channel, Receiver},
        Arc,
    },
    thread,
    time::{Duration, Instant},
};
use storage::Storage;

/// How long the app relies on what it found around an agent, such as programs and settings files.
const FOUND_FOR: Duration = Duration::from_secs(20);
/// Skills can change outside the app, so it looks again this often.
const SKILLS_FOR: Duration = Duration::from_secs(60);
/// The background process of an agent says this often that it is there.
const AWAKE: f64 = 15_000.0;

/// What was found around an agent, outside the database.
#[derive(Clone)]
struct Around {
    guidance: String,
    available: Map<String, Value>,
    profiles: Arc<IndexMap<&'static str, Status>>,
    freehand: Arc<Freehand>,
}
struct Found {
    at: Instant,
    version: f64,
    gone: bool,
    around: Around,
}
#[skip_serializing_none]
#[derive(Serialize)]
struct ShownRoute<'a> {
    #[serde(flatten)]
    route: &'a Route,
    tools: Option<&'a Vec<Value>>,
}
#[skip_serializing_none]
#[derive(Serialize)]
struct ShownFreehand<'a> {
    ready: bool,
    issue: Option<&'a Text>,
    routes: Vec<ShownRoute<'a>>,
    commands: &'a [&'static str],
    runners: &'a [&'static str],
    warnings: Vec<Text>,
    refusing: Option<Vec<Client>>,
    #[serde(rename = "ownSkills")]
    own_skills: Option<BTreeMap<Client, Vec<String>>>,
}
#[skip_serializing_none]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct View<'a> {
    guidance: &'a str,
    available: &'a Map<String, Value>,
    profiles: &'a IndexMap<&'static str, Status>,
    usage: Vec<SkillUse>,
    kit: Option<Box<RawValue>>,
    report: Option<Value>,
    freehand: ShownFreehand<'a>,
    can_undo: bool,
    /// What a proposal goes against, by its ID.
    against: IndexMap<&'a str, &'a str>,
    /// The folder of the project is missing, so nothing can be started or saved in it.
    folder_gone: Option<bool>,
    /// The background process of this agent is alive.
    awake: bool,
    /// Its memories get better without a question.
    memory_auto: Option<bool>,
    evaluation: Map<String, Value>,
    terminal: Option<State>,
    running: bool,
}
#[skip_serializing_none]
#[derive(Serialize)]
struct Snapshot<'a> {
    cli: &'a str,
    rates: Vec<Value>,
    vault: VaultState,
    tidied: Option<tidy::Tidied>,
    agents: Vec<Box<RawValue>>,
    unreadable: Option<Vec<Unreadable>>,
}
impl Snapshot<'_> {
    /// Each live view is an object. Only add the much larger project fields when a new
    /// answer is needed, and never send private profile state or undo to the window.
    fn complete(mut self, shown: &[&Agent]) -> Res<String> {
        for (live, a) in self.agents.iter_mut().zip(shown) {
            let mut agent = fields(a);
            agent.retain(|name, _| name != "profiles" && name != "undo");
            let mut text = js::text(&agent);
            text.pop();
            text.push(',');
            text.push_str(&live.get()[1..]);
            *live = RawValue::from_string(text)?;
        }
        Ok(js::text(&self))
    }
}
/// The projects as the page shows them.
struct Listing {
    begun: Instant,
    text: String,
    mark: String,
    // Exact inputs to the last rendering. The store shares a project only for identical JSON.
    saved: Vec<Arc<Agent>>,
    live: String,
}
/// Only a change of the storage, of a memory or of a mismatch has a result of its own.
pub enum Own {
    Storage(Value),
    Memory(memory::Done),
    Sync(sync::Done),
}

pub struct Service {
    pub world: Arc<World>,
    pub pool: Pool,
    pub vault: Arc<Mutex<Vault>>,
    kits: Kits,
    works: Works,
    sums: work::Sums,
    watcher: Watcher,
    /// Whatever this program asks a client goes through here.
    pub runs: Runs,
    pub(crate) team: crate::team::Queue,
    pub terminals: Terminals,
    sessions: Sessions,
    pub(crate) storage: Storage,
    pub memory: memory::Memory,
    pub search: Search,
    finds: find::Finds,
    moves: Moves,
    previews: Previews,
    files: files::Files,
    running: Running,
    answers: answers::Answers,
    /// When the page last looked whether somebody brings the messages that wait.
    pub(crate) posted: Mutex<Option<Instant>>,
    listed: Changes,
    others: Changes,
    /// Tool lists the user asked for. A changed server gets another key, so none goes stale.
    tools: Mutex<HashMap<String, Vec<Value>>>,
    /// Which sessions with a request were read in full, so that happens once per change.
    looked: Mutex<HashMap<String, String>>,
    found: Mutex<HashMap<String, Found>>,
    /// The last answer with all projects.
    listing: Mutex<Option<Arc<Listing>>>,
    /// The skills of all agents at the last answer. Other processes also add some.
    grown: Mutex<Option<String>>,
    screen: project_files::Screen,
}
impl Service {
    pub fn new(world: World) -> Res<Arc<Self>> {
        Self::with(world, Terminals::new)
    }
    /// For a command or a process in the background. It sees the sessions, but is no window of them.
    pub fn guest(world: World) -> Res<Arc<Self>> {
        Self::with(world, Terminals::guest)
    }
    fn with(world: World, terminals: fn(&Arc<World>) -> Terminals) -> Res<Arc<Self>> {
        let world = Arc::new(world);
        Ok(Arc::new(Service {
            pool: Pool::open(&world)?,
            vault: Arc::default(),
            kits: Kits::default(),
            works: Works::default(),
            sums: Default::default(),
            watcher: Watcher::new(&world),
            runs: Runs::new(&world),
            team: Default::default(),
            terminals: terminals(&world),
            sessions: Sessions::default(),
            storage: Storage::new(&world),
            memory: memory::Memory::new(&world),
            search: Search::new(&world),
            finds: find::Finds::new(&world),
            moves: Moves::default(),
            previews: Previews::new(&world),
            files: files::Files::default(),
            running: Running::new(&world),
            answers: Default::default(),
            posted: Mutex::default(),
            listed: Changes::default(),
            others: Changes::default(),
            tools: Mutex::default(),
            looked: Mutex::default(),
            found: Mutex::default(),
            listing: Mutex::default(),
            grown: Mutex::default(),
            screen: Default::default(),
            world,
        }))
    }
    /// Nobody waits for the answers of clients any more. Everything else can still end by itself.
    pub fn hush(&self) {
        self.memory.tidy.close();
        self.team.close();
        self.runs.close();
    }
    pub fn close(&self) {
        self.hush();
        self.vault.lock().lock();
        self.moves.close();
        self.search.close();
        self.finds.close();
        self.storage.disk.close();
        self.memory.close();
        self.watcher.close();
        self.previews.close(self);
        self.running.close();
        self.terminals.close();
    }

    /// Looks for clients and programs. That means thousands of questions to the file system, and the
    /// app asks every few seconds, so an answer is used for a while. What an agent may use is not
    /// part of it: `snapshot` reads that each time, so a withdrawn permission never looks valid.
    fn around(&self, a: &Agent) -> Around {
        let world = &self.world;
        let here = |c: &Client| executable(world, &a.root, *c, &a.root).is_ok();
        let available = Client::ALL.iter().map(|c| (c.name().to_owned(), here(c).into()));
        let profiles = Client::ALL.iter().map(|c| (c.name(), status(world, a, *c)));
        Around {
            guidance: guide(world, a, false, None, None),
            freehand: Arc::new(freehand(world, a, &mut Seen::default())),
            available: available.collect(),
            profiles: Arc::new(profiles.collect()),
        }
    }
    fn look(self: &Arc<Self>, a: &Agent, gone: bool) -> Around {
        let known = {
            let found = self.found.lock();
            found.get(&a.id).map(|x| {
                let same = x.version == a.version && x.gone == gone && x.at.elapsed() < FOUND_FOR;
                (x.gone, same.then(|| x.around.clone()))
            })
        };
        if let Some((_, Some(around))) = known {
            return around;
        }
        // The skills in the folder went away or came back with it.
        if known.is_some_and(|(before, _)| before != gone) {
            self.refresh_skills(Duration::ZERO);
        }
        let around = self.around(a);
        let found = Found { at: Instant::now(), version: a.version, gone, around: around.clone() };
        self.found.lock().insert(a.id.clone(), found);
        around
    }
    fn view(
        self: &Arc<Self>,
        a: &Agent,
        store: &Store,
        seen: &mut Seen,
        tidies: &tidy::Chosen,
    ) -> Res<Box<RawValue>> {
        let pulse = store.worker(&a.id)?.map_or(0.0, |worker| worker.pulse);
        let (gone, awake) = (!folder_there(&a.root), now() - pulse < AWAKE);
        let around = self.look(a, gone);
        let shown = servers(&self.world, a, seen);
        let tools = self.tools.lock();
        let view = View {
            guidance: &around.guidance,
            available: &around.available,
            profiles: &around.profiles,
            usage: store.usage(a)?,
            kit: self.kits.get(&a.id),
            report: store.report(&a.id)?,
            freehand: ShownFreehand {
                ready: around.freehand.ready,
                issue: around.freehand.issue.as_ref(),
                routes: shown
                    .routes
                    .iter()
                    .map(|r| ShownRoute {
                        route: r,
                        tools: tools.get(&r.key).filter(|_| r.enabled || r.used == Some(true)),
                    })
                    .collect(),
                commands: &around.freehand.routing.commands,
                runners: &around.freehand.routing.runners,
                warnings: shown.warnings,
                refusing: Some(shown.refusing).filter(|all| !all.is_empty()),
                own_skills: Some(shown.own_skills).filter(|all| !all.is_empty()),
            },
            can_undo: store.can_undo(a)?,
            against: against(a),
            folder_gone: gone.then_some(true),
            awake,
            memory_auto: tidies.is_on(&a.id).then_some(true),
            evaluation: store.evaluation(&a.id)?,
            terminal: self.terminals.check(&a.id),
            running: a.settings.enabled && awake,
        };
        Ok(RawValue::from_string(js::text(&view))?)
    }
    /// Everything that the interface shows about the agents, as a JSON text.
    pub fn projects(self: &Arc<Self>) -> Res<String> {
        let (agents, unreadable) = self.pool.get()?.projects()?;
        let (live, shown) = self.shown(agents.iter().map(Arc::as_ref), Some(unreadable))?;
        live.complete(&shown)
    }
    pub fn snapshot(self: &Arc<Self>, agents: &[Agent]) -> Res<String> {
        let (live, shown) = self.shown(agents.iter(), None)?;
        live.complete(&shown)
    }
    /// Everything that can change independently of the project row, including permissions.
    fn shown<'a, 'b>(
        self: &'a Arc<Self>,
        agents: impl ExactSizeIterator<Item = &'b Agent>,
        mut unreadable: Option<Vec<Unreadable>>,
    ) -> Res<(Snapshot<'a>, Vec<&'b Agent>)> {
        let mut seen = Seen::default();
        // Read counters, undo flags and reports in one WAL snapshot. In autocommit mode
        // each of these small queries would acquire its own read lock.
        let store = self.pool.get()?;
        let read = store.db.unchecked_transaction()?;
        let rates = store.rates()?;
        let vault = self.vault.lock().status(&self.world);
        let tidies = self.memory.tidy.chosen(self);
        let mut views = Vec::with_capacity(agents.len());
        let mut shown = Vec::with_capacity(agents.len());
        for a in agents {
            match self.view(a, &store, &mut seen, &tidies) {
                Ok(view) => {
                    views.push(view);
                    shown.push(a);
                }
                Err(e) => {
                    let Some(issues) = &mut unreadable else { return Err(e) };
                    issues.push(Unreadable {
                        name: a.name.clone(),
                        root: a.root.clone(),
                        problem: e.0,
                    });
                }
            }
        }
        read.commit()?;
        Ok((
            Snapshot {
                cli: &self.world.app,
                rates,
                vault,
                tidied: self.memory.tidy.tidied(),
                agents: views,
                unreadable: unreadable.filter(|issues| !issues.is_empty()),
            },
            shown,
        ))
    }

    /// All projects as they are now or later than `since`. Questions at the same time share one answer,
    /// because making it takes much more memory than the answer itself.
    fn listing(self: &Arc<Self>, since: Instant) -> Res<Arc<Listing>> {
        self.list_with_skills(since, false)
    }
    fn list_with_skills(self: &Arc<Self>, since: Instant, poll: bool) -> Res<Arc<Listing>> {
        let mut last = self.listing.lock();
        if let Some(last) = last.as_ref().filter(|last| last.begun >= since) {
            return Ok(last.clone());
        }
        let begun = Instant::now();
        let (saved, unreadable) = self.pool.get()?.projects()?;
        if poll {
            self.look_at_skills(&saved, false);
        }
        let (snapshot, shown) = self.shown(saved.iter().map(Arc::as_ref), Some(unreadable))?;
        let live = js::text(&snapshot);
        // A failed view can change which rows were included. Rebuild when one is missing.
        if shown.len() == saved.len() {
            if let Some(previous) = last.as_ref().filter(|old| {
                old.live == live
                    && old.saved.len() == saved.len()
                    && old.saved.iter().zip(&saved).all(|(a, b)| Arc::ptr_eq(a, b))
            }) {
                return Ok(previous.clone());
            }
        }
        let text = snapshot.complete(&shown)?;
        let made = Arc::new(Listing { begun, mark: short(&text), text, saved, live });
        *last = Some(made.clone());
        Ok(made)
    }

    /// Long work leaves other requests free to change the agent, so it saves on its present version.
    fn commit<T>(&self, id: &str, change: impl FnOnce(&mut Agent) -> Res<T>) -> Res<(Agent, T)> {
        self.pool.get()?.commit(id, change)
    }
    fn agent(&self, id: &str) -> Res<Agent> {
        self.pool.get()?.get(id)
    }
    /// The client of a project for which nobody has chosen one.
    fn suggested(&self) -> Res<Client> {
        let (world, store) = (&self.world, self.pool.get()?);
        let found = suggested(world, &present(world, &self.pool.dir), &store.list()?);
        found.ok_or_else(|| fault!("noClient"))
    }
    fn add(&self, root: &str, name: &str, client: Client, icon: Option<Value>) -> Res<Agent> {
        let mut a = crate::agent::create(root, name, client)?;
        a.icon = icon;
        // Bash instead of the tools of a client waits until somebody wants it. A project from before
        // that has no values here and goes on as it did, see `uses_freehand` and `on_demand`.
        a.settings.freehand = Some(false);
        a.settings.on_demand = Some(OnDemand::All);
        a.event("create", client.name());
        self.pool.get()?.add(&a)?;
        Ok(a)
    }
    /// Takes a project out of the app, with what runs for it here. Its folder is never deleted.
    fn remove(&self, a: &Agent) -> Res<()> {
        // It would save its result for a project that is gone.
        if self.works.is_busy(&a.id) {
            return Err(fault!("projectBusy"));
        }
        self.pool.get()?.remove(&a.id)?;
        self.previews.drop_all(self, &a.id);
        self.terminals.drop_all(&a.id)?;
        self.runs.forget_all(&a.id);
        uninstall(&self.world, a);
        sync::forget(&self.world, a);
        shelf::forget(&self.world, &a.id);
        self.looked.lock().remove(&a.id);
        self.kits.expire();
        Ok(())
    }
    /// How each client starts, for a question that no agent asks.
    fn programs(&self) -> Res<Programs> {
        let roots = self.pool.get()?.roots()?;
        let dir = &self.pool.dir;
        let mut programs = Programs::new();
        for c in Client::ALL {
            let Ok(run) = executable(&self.world, dir, *c, dir) else { continue };
            // A program that a repo brings along is never started from here.
            if !run.iter().any(|file| roots.iter().any(|(_, root)| inside(root, file))) {
                programs.insert(c.name(), run);
            }
        }
        Ok(programs)
    }
    /// What every local agent used, and what its plan still allows.
    pub fn usage(
        &self,
        scan: bool,
        live: Limits,
        report: Option<crate::helpers::Follow>,
    ) -> Res<Value> {
        let programs = self.programs()?;
        usage(&self.world, &*self.pool.get()?, &programs, scan, live, report)
    }
    fn kit_of(&self, a: &Agent) -> Res<apps::Kit> {
        if self.kits.get(&a.id).is_none() {
            self.kits.load(&self.world, &self.pool, false, None)?;
        }
        Ok(apps::Kit::of(self.kits.get(&a.id).as_deref()))
    }
    /// The skills of one agent as the page shows them. `scan` also counts how often they were used.
    pub fn read_kit(&self, a: &Agent, scan: bool) -> Res<Value> {
        self.kits.load(&self.world, &self.pool, scan, None)?;
        let kit = self.kits.get(&a.id);
        Ok(kit.map_or(Ok(Value::Null), |kit| js::parse(kit.get()))?)
    }
    /// Reads the skills again when that is due. Whoever wants can wait for the end. A problem here
    /// must not hide the rest of the app, and the next minute tries again.
    fn refresh_skills(self: &Arc<Self>, after: Duration) -> Option<Receiver<()>> {
        let due = self.kits.is_due(after);
        if !due && self.kits.is_ready() {
            return None;
        }
        let (app, (done, all)) = (self.clone(), channel());
        thread::spawn(move || {
            if due {
                let _ = app.kits.load(&app.world, &app.pool, false, None);
            } else {
                // Somebody else reads them at this moment.
                let start = Instant::now();
                while !app.kits.is_ready() && start.elapsed() < Duration::from_secs(5) {
                    thread::sleep(Duration::from_millis(20));
                }
            }
            let _ = done.send(());
        });
        Some(all)
    }

    /// Looks around each agent before the first question, while the window is still being made. The
    /// first question meets the same problem and tells the user about it.
    pub fn warm(self: &Arc<Self>) {
        let _ = self.listing(Instant::now());
        self.refresh_skills(SKILLS_FOR);
    }
    /// The answer to a request, as a JSON text.
    pub fn rpc(self: &Arc<Self>, raw: Value) -> String {
        self.rpc_when(raw, &|| {})
    }
    /// As `apply_when`.
    pub fn rpc_when(self: &Arc<Self>, raw: Value, begun: &dyn Fn()) -> String {
        self.reply(raw, begun).unwrap_or_else(|e| failure(&e))
    }
    fn reply(self: &Arc<Self>, raw: Value, begun: &dyn Fn()) -> Res<String> {
        let op = raw["op"].as_str().unwrap_or_default().to_owned();
        let id = raw["id"].as_str().unwrap_or_default().to_owned();
        match &*op {
            // Asked several times a second, so it must not build a snapshot.
            "progress" => return told(&self.progress()?),
            "usage" => {
                let live = js::truthy(raw.get("live"));
                let live = if live { Limits::Due } else { Limits::Never };
                return told(&self.usage(false, live, None)?);
            }
            "evaluation" => return told(&self.pool.get()?.evaluation(&id)?),
            "machine" => {
                let agents = self.pool.get()?.list()?;
                return told(&apps::machine(&self.world, &self.pool.dir, &agents)?);
            }
            "signedIn" => {
                let client = Client::deserialize(&raw["client"]);
                let client = client.map_err(|_| fault!("invalidInput"))?;
                return told(&signed_in(&self.world, client)?);
            }
            "signInLine" => {
                let fault = |_| fault!("invalidInput");
                let client = Client::deserialize(&raw["client"]).map_err(fault)?;
                let service = String::deserialize(&raw["service"]).map_err(fault)?;
                return told(&sign_in_line(&self.world, client, &service)?);
            }
            "profileReview" => {
                let client =
                    Client::deserialize(&raw["client"]).map_err(|_| fault!("invalidInput"))?;
                let a = self.agent(&id)?;
                return told(&crate::clients::profile::review(&self.world, &a, client)?);
            }
            "guides" => {
                let a = self.agent(&id)?;
                if raw["project"] == true {
                    return told(&self.instruction_book(&a)?);
                }
                return told(&guides(&self.world, &a.root));
            }
            "syncLook" => {
                let a = self.agent(&id)?;
                // With a rule for them, what has come since is settled already when it is shown.
                return match self.keep_alike(&a) {
                    Ok(Some((_, look))) => told(&look),
                    _ => told(&self.sync_look(&a)?),
                };
            }
            "written" => {
                let ask = Deserialize::deserialize(&raw).map_err(|_| fault!("invalidInput"))?;
                return told(&self.project_files(&id, ask)?);
            }
            "setupFound" => return told(&self.setup_found()?),
            "setupTaskExclusion" => {
                // Only the open picker asks. Do not start source control programs when
                // preloading the recent folders or drawing the Tasks tab.
                let root = if id.is_empty() {
                    let path = raw["root"].as_str().ok_or_else(|| fault!("invalidInput"))?;
                    let root = crate::agent::create(path, "tasks", Client::ALL[0])?.root;
                    if inside(&root, &self.pool.dir) || inside(&self.pool.dir, &root) {
                        return Err(fault!("folderOverlap"));
                    }
                    root
                } else {
                    self.agent(&id)?.root
                };
                crate::project::check_root(&root)?;
                return told(&crate::control::look(&self.world, &root, ".tasks"));
            }
            "setupLook" => {
                let root = raw["root"].as_str().unwrap_or_default();
                return told(&self.setup_look(root)?);
            }
            "nearby" => return told(&nearby(&self.agent(&id)?)),
            "live" => {
                let root = self.agent(&id)?.root;
                let live = self.watcher.look(Some(&root))?;
                return told(&self.answers.add_to(&self.terminals, live)?);
            }
            _ => {}
        }
        if op.starts_with("team") {
            let q = crate::schema::check("TeamAsk", raw)?;
            return told(&crate::team::request(self, &q)?);
        }
        if op.starts_with("files") {
            let (q, _): (files::FilesAsk, _) = asks::read("FilesAsk", raw)?;
            let own = self.pool.get()?.choice_of(&id)?;
            return self.files.ask(&self.world, &id, &self.agent(&id)?.root, own, q);
        }
        if op.starts_with("preview") {
            let (q, _): (PreviewAsk, _) = asks::read("PreviewAsk", raw)?;
            let a = self.agent(&id)?;
            return told(&self.previews.ask(self, &a, q)?);
        }
        if matches!(&*op, "workLook" | "workApprove" | "workBack") {
            let (q, _): (work::WorkAsk, _) = asks::read("WorkAsk", raw)?;
            return told(&work::request(self, &self.agent(&id)?, q)?);
        }
        if op.starts_with("live") {
            let (q, _): (LiveAsk, _) = asks::read("LiveAsk", raw)?;
            let a = self.agent(&id)?;
            return told(&self.running.ask(self, &a, q)?);
        }
        if op.starts_with("terminal") {
            let (q, known): (TerminalAsk, _) = asks::read("TerminalAsk", raw)?;
            return told(&self.ask_terminal(q, &known)?);
        }
        if op.starts_with("message") && op != "messages" && op != "messageLimit" {
            let (q, _): (MessageAsk, _) = asks::read("MessageAsk", raw)?;
            return told(&self.ask_messages(q)?);
        }
        if op.starts_with("find") {
            return told(&self.finds.ask(self, crate::schema::check("FindAsk", raw)?)?);
        }
        if op.starts_with("market") {
            let q = crate::schema::check("MarketAsk", raw)?;
            let agent = q["agent"].as_str().filter(|_| op != "marketNotes");
            let agent = agent.map(|id| self.agent(id)).transpose()?;
            return told(&market(&self.world, &q, agent.as_ref())?);
        }
        if matches!(
            &*op,
            "storageTotals" | "storageIds" | "storageParts" | "storageSessions" | "storageTeam"
        ) {
            let q = crate::schema::check("StorageAsk", raw)?;
            return told(&self.storage.ask(self, q)?);
        }
        if matches!(
            &*op,
            "memoryHome"
                | "memoryPlace"
                | "memoryFind"
                | "memoryRead"
                | "memorySession"
                | "memoryTidy"
                | "memoryUses"
        ) {
            let q = crate::schema::check("MemoryAsk", raw)?;
            return told(&self.memory.ask(self, q)?);
        }
        let seen = raw["seen"].as_str().map(str::to_owned);
        if let Some(open) = raw["open"].as_str().filter(|_| op == "list") {
            self.screen.shows(open);
        }
        let auto = js::truthy(raw.get("auto"));
        let own = self.apply_when(raw, begun)?;
        let list = op == "list";
        // A request can change files and programs. The regular update only looks.
        if !list && !matches!(own, Some(Own::Memory(_))) {
            self.found.lock().clear();
        }
        if let Some(own) = own {
            let all = self.listing(Instant::now())?;
            let (name, done) = match own {
                Own::Storage(done) => ("storage", js::text(&done)),
                Own::Memory(done) => ("memory", js::text(&done)),
                Own::Sync(done) => ("sync", js::text(&done)),
            };
            return told(&with(&all.text, name, &done)?);
        }
        // A change can add an agent or a skill, so its answer waits for the new list. The regular
        // update and a reading that the app started do not wait. They get it the next time.
        if !list {
            // A refresh after a write may wait seconds for a client. Keep that wait outside
            // the listing lock and take a fresh snapshot after it finishes.
            let (agents, _) = self.pool.get()?.projects()?;
            self.look_at_skills(&agents, op != "setIcon" && !auto);
        }
        let all = self.list_with_skills(Instant::now(), list)?;
        if list && seen.as_ref() == Some(&all.mark) {
            return told(&json!({ "unchanged": true }));
        }
        // The snapshot is already valid JSON. Append its hexadecimal mark in the same
        // allocation as the RPC envelope instead of parsing and copying the entire reply.
        let body = &all.text[..all.text.len() - 1];
        Ok(format!(r#"{{"ok":true,"data":{body},"mark":"{}"}}}}"#, all.mark))
    }
    /// Starts to read the skills again when that is due, and waits for it when an answer needs it.
    fn look_at_skills(self: &Arc<Self>, agents: &[Arc<Agent>], changed: bool) {
        let of = |a: &Agent| {
            let skills = a.policy.skills().iter().map(|s| {
                let at = s.proof.as_ref().and_then(|p| p.applied_at);
                format!("{}{}{at:?}", a.id, s.name)
            });
            // A session or the command line can have changed the skill folders.
            let moved =
                |kind: &str| matches!(kind, "installSkill" | "removeSkill" | "restoreSkill");
            let last = a.events.iter().find(|e| moved(&e.kind)).map(|e| e.at);
            skills.chain([format!("{last:?}")]).collect::<Vec<_>>()
        };
        let grown = hash(agents.iter().flat_map(|a| of(a)).collect::<Vec<_>>().join(","));
        let before = self.grown.lock().replace(grown.clone());
        if changed || before.is_some_and(|before| before != grown) {
            self.kits.expire();
        }
        let look = self.refresh_skills(SKILLS_FOR);
        // The rest of the app does not wait long for it: a first start can be slow.
        if let Some(look) = look.filter(|_| changed || !self.kits.is_ready()) {
            let _ = look.recv_timeout(Duration::from_millis(if changed { 5000 } else { 1500 }));
        }
    }
}
/// Adds a field to the text of an object that has some.
fn with(text: &str, name: &str, value: &str) -> Res<Box<RawValue>> {
    let all = format!("{},\"{name}\":{value}}}", &text[..text.len() - 1]);
    Ok(RawValue::from_string(all)?)
}
/// `error` is the plain text. `message` lets the interface show it in the user's language.
pub fn failure(e: &Fault) -> String {
    #[skip_serializing_none]
    #[derive(Serialize)]
    struct Failed<'a> {
        ok: bool,
        error: &'a str,
        message: Option<&'a Text>,
    }
    let message = Some(&e.0).filter(|text| text.code().is_some());
    js::text(&Failed { ok: false, error: e.0.shown(), message })
}
fn told(data: &impl Serialize) -> Res<String> {
    Ok(format!("{{\"ok\":true,\"data\":{}}}", js::text(data)))
}
/// Null, as a text.
fn nothing() -> Res<Box<RawValue>> {
    Ok(to_raw_value(&Value::Null)?)
}
