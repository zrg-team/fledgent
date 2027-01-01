//! What is remembered between two looks, and how the parts of the picture fit together.
use crate::{
    clients::{own, Homes},
    held::holders,
    model::{Act, Host, Kind, Live, Program, Run, Session, State, Task, Tree, User, Where, NOW},
    procs::{Group, Proc, Procs},
    runs::{self, Runs},
    servers::{script_name, server_name},
    services::{Caller, Services},
    text::{mask, short},
    track::{modified, Tail, Track},
    trees,
};
use fledgent_clients::Client;
use fledgent_scan::scope::{Place, Scope};
use rayon::prelude::*;
use regex::Regex;
use serde::Deserialize;
use std::{
    any::{Any, TypeId},
    collections::{HashMap, HashSet},
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::LazyLock,
    time::{Duration, Instant},
};

/// How long answers about folders and open files are believed.
pub const TRUST: Duration = Duration::from_secs(20);
/// A folder that nobody asked about for this long starts over.
const FORGET: Duration = Duration::from_secs(120);
/// So much of the end of a log is read to find the folder of its session.
const END: u64 = 256 << 10;
/// Commands shorter than this come and go too fast to be shown on their own.
pub const SETTLED: i64 = 4000;
/// A client can start the shell while its model still writes the command, and only then is there a
/// record of it. A long command took 8 seconds.
const EARLY: i64 = 30_000;

#[derive(Deserialize)]
pub struct Ask {
    /// Absent for the sessions in all folders.
    #[serde(default)]
    pub root: PathBuf,
    /// Several folders at once. The answer has one look for each, in this order.
    #[serde(default)]
    pub roots: Vec<PathBuf>,
    pub home: String,
    pub neutral: Vec<String>,
    /// Where Fledgent writes down what it asks a client itself.
    #[serde(default)]
    pub runs: PathBuf,
    /// The program that asks. It and its helpers are not work in the folder.
    pub own: u32,
    #[serde(flatten)]
    pub homes: Homes,
}
/// A session with what is needed to match programs to it.
pub struct Found {
    pub session: Session,
    pub jobs: Vec<Start>,
}
/// A call or background command, to find the programs it started.
pub struct Start {
    /// The task it became, unless the agent waits for it.
    pub task: Option<String>,
    pub at: i64,
    pub script: String,
}
/// What the file of a client wants to find again at the next look, by its type.
#[derive(Default)]
pub struct Kept(HashMap<TypeId, Box<dyn Any>>);
impl Kept {
    pub fn of<T: Default + 'static>(&mut self) -> &mut T {
        let kept = self.0.entry(TypeId::of::<T>()).or_insert_with(|| Box::<T>::default());
        kept.downcast_mut().expect("it is kept by its type")
    }
}
/// When it was asked, about which state of the log and which programs, and the answer.
type Held = (Instant, (i64, Vec<u32>), Option<Vec<u32>>);
/// One project folder.
#[derive(Default)]
pub struct Watch {
    pub procs: Procs,
    pub trees: Vec<Tree>,
    /// Like the linked worktrees, the project checkout is read once per look.
    branch: Option<String>,
    /// Programs that are clients themselves, in this folder or elsewhere.
    pub clients: HashSet<u32>,
    pub root_text: String,
    pub dirs: Dirs,
    runs: Runs,
    /// All folders count. Then only the sessions themselves are looked for.
    pub everywhere: bool,
    root: PathBuf,
    scope: Option<(Instant, Scope)>,
    places: HashMap<PathBuf, bool>,
    pub real: trees::Real,
    tracks: HashMap<PathBuf, Track>,
    used: HashSet<PathBuf>,
    pub kept: Kept,
    /// The same for all folders, such as what a client writes down for all of them in one place.
    pub shared: Kept,
    /// The question that is answered now. What is true for all folders is read once for each.
    pub round: u64,
    held: HashMap<PathBuf, Held>,
    services: Services,
}
/// Several folders are watched in turn when agents of several projects run. Each keeps its place
/// in the logs, and all share the list of programs, where the sessions work, the runs and what the
/// clients have in one place.
#[derive(Default)]
pub struct Watches {
    folders: HashMap<PathBuf, (Instant, Watch)>,
    procs: Procs,
    dirs: Dirs,
    runs: Runs,
    shared: Kept,
    round: u64,
}
impl Watches {
    pub fn look(&mut self, q: &Ask, now: i64) -> std::io::Result<Live> {
        self.round += 1;
        self.look_at(q, &q.root, now)
    }
    /// Nothing stands for a folder that cannot be read. The others have an answer all the same.
    pub fn looks(&mut self, q: &Ask, now: i64) -> Vec<Option<Live>> {
        self.round += 1;
        q.roots.iter().map(|root| self.look_at(q, root, now).ok()).collect()
    }
    fn look_at(&mut self, q: &Ask, root: &Path, now: i64) -> std::io::Result<Live> {
        self.folders.retain(|_, (at, _)| at.elapsed() < FORGET);
        let known = self.folders.remove(root);
        let mut watch = known.map_or_else(Watch::default, |(_, watch)| watch);
        watch.round = self.round;
        self.lend(&mut watch);
        let live = watch.look(q, root, now);
        self.lend(&mut watch);
        self.folders.insert(root.to_owned(), (Instant::now(), watch));
        live
    }
    /// Gives a folder what all of them share, and takes it back.
    fn lend(&mut self, watch: &mut Watch) {
        std::mem::swap(&mut self.procs, &mut watch.procs);
        std::mem::swap(&mut self.dirs, &mut watch.dirs);
        std::mem::swap(&mut self.runs, &mut watch.runs);
        std::mem::swap(&mut self.shared, &mut watch.shared);
    }
    /// All runs that are written down, also those that have ended.
    pub fn runs(&mut self, q: &runs::Ask, now: i64) -> Vec<Run> {
        self.runs.read(&q.kept);
        if self.runs.open() {
            self.procs.refresh();
        }
        self.runs.all(&self.procs, now)
    }
}
/// The folder that each session works in now. The end of its log says it, so the logs of other
/// projects do not have to be read.
#[derive(Default)]
pub struct Dirs(HashMap<PathBuf, At>);
/// When and in which round it was read, how far, and the folder.
type At = (Instant, u64, Tail, Option<PathBuf>);
impl Dirs {
    pub fn of(
        &mut self,
        log: &Path,
        round: u64,
        find: fn(&[u8]) -> Option<PathBuf>,
    ) -> Option<PathBuf> {
        if let Some((_, _, _, dir)) = self.0.get(log).filter(|(_, at, ..)| *at == round) {
            return dir.clone();
        }
        self.0.retain(|_, (at, ..)| at.elapsed() < FORGET);
        let size = fs::metadata(log).ok()?.len();
        // Nobody has written to it.
        if let Some((at, last, _, dir)) =
            self.0.get_mut(log).filter(|(.., tail, _)| tail.is_at(size))
        {
            (*at, *last) = (Instant::now(), round);
            return dir.clone();
        }
        let known = self.0.remove(log);
        let mut fresh = known.is_none();
        let start = || (Tail::near_end(size, END), None);
        let (mut tail, mut dir) = known.map_or_else(start, |(_, _, tail, dir)| (tail, dir));
        for _ in 0..3 {
            let same = tail.read(log, |line| dir = find(line).or(dir.take())).ok()?;
            if !same {
                // Another log took its place.
                (tail, dir) = start();
                fresh = true;
            } else if fresh && dir.is_none() {
                // The end does not say it, so all of it is read once.
                tail = Tail::default();
                fresh = false;
            } else {
                break;
            }
        }
        self.0.insert(log.to_owned(), (Instant::now(), round, tail, dir.clone()));
        dir
    }
}
impl Watch {
    /// Whether a folder belongs to this project. Its linked worktrees do.
    pub fn inside(&mut self, dir: &Path) -> bool {
        if let Some(known) = self.places.get(dir) {
            return *known;
        }
        let known = self.scope.as_ref().is_some_and(|(_, s)| s.place(dir) == Place::Inside);
        self.places.insert(dir.to_owned(), known);
        known
    }
    pub fn same(&self, a: &Path, b: &Path) -> bool {
        self.real.of(a) == self.real.of(b)
    }
    /// A session with the place it works in filled in.
    pub fn at(&self, client: Client, dir: &Path) -> Session {
        let new = Session::new(client);
        if self.everywhere {
            let dir = dir.to_string_lossy().trim_start_matches(r"\\?\").to_owned();
            let place = Where { dir, ..Default::default() };
            return Session { place: Some(place), ..new };
        }
        let tree = trees::holds(&self.trees, dir, &self.real);
        let linked = tree.as_ref().and_then(|id| self.trees.iter().find(|t| t.id == *id));
        let (base, branch) = match linked {
            Some(t) => (Path::new(&t.path), t.branch.clone()),
            None => (self.root.as_path(), self.branch.clone()),
        };
        Session { tree, folder: trees::below(base, dir, &self.real), branch, ..new }
    }
    pub fn describe(&self, s: &mut Session, t: &Track, now: i64) {
        s.model = t.model.clone();
        s.effort = t.effort.clone();
        s.context = t.context;
        s.window = t.window;
        s.branch = s.branch.take().or_else(|| t.branch.clone());
        s.doing = t.doing();
        s.steps = t.steps();
        s.beat = t.pulse(now);
        if let Some((on, at)) = t.turn {
            s.state = if on { State::Working } else { State::Idle };
            s.since = at;
        }
        if let Some((asks, at, holds)) = t.asks() {
            if holds || s.state != State::Working {
                (s.state, s.since) = (State::Waiting, at);
            }
            s.asks = Some(asks);
        }
    }
    /// Takes the state of a log out, brought up to date. Put it back with `keep`.
    pub fn follow(
        &mut self,
        path: &Path,
        start: Option<Tail>,
        fold: fn(&mut Track, &[u8], &str),
    ) -> Option<Track> {
        let fresh = |tail: Option<Tail>| Track::new(tail.unwrap_or_default());
        let mut track = self.tracks.remove(path).unwrap_or_else(|| fresh(start));
        for _ in 0..2 {
            let mut tail = std::mem::take(&mut track.tail);
            let whole = tail.read(path, |line| fold(&mut track, line, &self.root_text)).ok()?;
            track.tail = tail;
            if whole {
                break;
            }
            track = fresh(None);
        }
        Some(track)
    }
    /// Reads new logs at the same time. The first look at a folder is little else.
    pub fn ahead(&mut self, logs: Vec<&PathBuf>, fold: fn(&mut Track, &[u8], &str)) {
        let new: Vec<_> = logs.into_iter().filter(|p| !self.tracks.contains_key(*p)).collect();
        if new.len() < 2 {
            return;
        }
        let root = &self.root_text;
        let read = new.into_par_iter().filter_map(|path| {
            let (mut track, mut tail) = (Track::default(), Tail::default());
            tail.read(path, |line| fold(&mut track, line, root)).ok()?;
            track.tail = tail;
            Some((path.clone(), track))
        });
        let read: Vec<_> = read.collect();
        self.tracks.extend(read);
    }
    pub fn keep(&mut self, path: PathBuf, track: Track) {
        self.used.insert(path.clone());
        self.tracks.insert(path, track);
    }
    /// The programs that have a log open. None when the system does not say.
    pub fn holders(&mut self, path: &Path, pids: &[u32]) -> Option<Vec<u32>> {
        let mut pids = pids.to_vec();
        pids.sort_unstable();
        let now = (modified(path), pids);
        if let Some((at, then, known)) = self.held.get(path) {
            // A closed log stays closed until somebody writes to it or a program starts. An open one
            // stays with its program for as long as that runs.
            let stays = known.iter().flatten().any(|pid| now.1.contains(pid));
            if at.elapsed() < TRUST && (stays || *then == now) {
                return known.clone();
            }
        }
        let known = holders(path, &now.1);
        self.held.insert(path.to_owned(), (Instant::now(), now, known.clone()));
        known
    }
    /// The newest line a command wrote.
    pub fn last_line(&self, path: &Path) -> Option<String> {
        static STYLE: LazyLock<Regex> =
            LazyLock::new(|| Regex::new(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*\x07|.)").unwrap());
        let mut file = fs::File::open(path).ok()?;
        let size = file.metadata().ok()?.len();
        file.seek(SeekFrom::Start(size.saturating_sub(4096))).ok()?;
        let mut bytes = Vec::new();
        file.take(4096).read_to_end(&mut bytes).ok()?;
        let text = String::from_utf8_lossy(&bytes);
        let text = STYLE.replace_all(&text, "");
        // Progress bars write over their own line.
        let mut lines = text.rsplit(['\n', '\r']).map(str::trim);
        lines.find(|l| l.chars().any(char::is_alphanumeric)).map(|l| short(l, 160))
    }

    /// The sessions of all clients. Those that Fledgent asks itself are left out, because their run
    /// stands for them.
    fn sessions(&mut self, q: &Ask, out: &mut Live, now: i64) -> Vec<Found> {
        let mut found = vec![];
        for client in Client::ALL.iter().copied() {
            match own(client).sessions(self, &q.homes, now) {
                Ok(list) => found.extend(list),
                Err(()) => out.unread.push(client),
            }
        }
        self.runs.read(&q.runs);
        let theirs = self.runs.clients(&self.procs);
        found.retain(|f| f.session.pid.is_none_or(|pid| !theirs.contains(&pid)));
        found
    }
    /// Project and all-folder views use the same process snapshot to identify the host.
    fn hosts(&self, found: &mut [Found], own: u32) {
        let mut counts = HashMap::with_capacity(found.len());
        for pid in found.iter().filter_map(|f| f.session.pid) {
            *counts.entry(pid).or_insert(0) += 1;
        }
        for f in found {
            let s = &mut f.session;
            let Some(p) = s.pid.and_then(|pid| self.procs.all.get(&pid)) else {
                s.closes = false;
                continue;
            };
            // A client started by another client inherits its terminal. A test of a skill can
            // also have been started by Fledgent itself, outside any terminal.
            let inner = self.in_client(p);
            s.terminal = p.terminal.clone().filter(|_| !inner);
            let asked = s.terminal.is_none()
                && !self.procs.in_shell(p)
                && self.procs.above(p, |a| a.pid == own).is_some();
            let place = s.place.get_or_insert_with(Where::default);
            // The launcher above an in-app terminal can be a short-lived helper. The
            // terminal ID itself already tells Running where the session is shown.
            if self.everywhere || s.terminal.is_none() {
                place.app = self.procs.app(p);
            }
            place.host = if inner || asked {
                Host::Agent
            } else if s.closes && counts[&p.pid] == 1 {
                Host::Terminal
            } else {
                // A program that shows two sessions cannot be closed for just one.
                Host::App
            };
            if !self.everywhere {
                s.closes = place.host == Host::Terminal;
            }
        }
    }
    /// The sessions of all folders. Whole logs are only read for one project, because here they
    /// would be those of the whole computer.
    fn look_everywhere(&mut self, q: &Ask, now: i64) -> Live {
        self.everywhere = true;
        self.scope.get_or_insert_with(|| (Instant::now(), Scope::any(&q.home)));
        self.procs.refresh();
        self.clients.clear();
        self.used.clear();
        let mut out = Live { at: now, ..Default::default() };
        let mut found = self.sessions(q, &mut out, now);
        self.clients.extend(found.iter().filter_map(|f| f.session.pid));
        found.retain(|f| {
            f.session.key.is_some()
                && f.session.pid.is_some_and(|pid| self.procs.all.contains_key(&pid))
        });
        self.hosts(&mut found, q.own);
        out.sessions = found.into_iter().map(|f| f.session).collect();
        out.sessions.sort_by(|a, b| (a.started, &a.id).cmp(&(b.started, &b.id)));
        let used = std::mem::take(&mut self.used);
        self.tracks.retain(|path, _| used.contains(path));
        out
    }
    fn look(&mut self, q: &Ask, root: &Path, now: i64) -> std::io::Result<Live> {
        if root.as_os_str().is_empty() {
            return Ok(self.look_everywhere(q, now));
        }
        if self.root != root {
            self.root = root.to_owned();
            self.root_text = root.to_string_lossy().into_owned();
        }
        if self.scope.as_ref().is_none_or(|(at, _)| at.elapsed() > TRUST) {
            let scope = Scope::new(&self.root_text, &q.neutral, &q.home)?;
            self.scope = Some((Instant::now(), scope));
            self.places.clear();
            self.real.forget();
        }
        self.procs.refresh();
        self.trees = trees::list(&self.root);
        self.clients.clear();
        self.used.clear();
        let mut out = Live { at: now, room: self.procs.room, ..Default::default() };
        self.branch = trees::git_dir(&self.root).and_then(|g| trees::branch(&g));

        let mut found = self.sessions(q, &mut out, now);
        self.clients.extend(found.iter().filter_map(|f| f.session.pid));
        found.extend(Client::ALL.iter().flat_map(|c| own(*c).unlisted(self, now)));
        self.hosts(&mut found, q.own);
        self.match_programs(q, &mut found, &mut out, now);

        out.sessions = found.into_iter().map(|f| f.session).collect();
        out.sessions.sort_by(|a, b| place(a, now).cmp(&place(b, now)));
        out.runs = self.runs.at(&self.root, &self.procs, now);
        out.branch = self.branch.take();
        out.trees = std::mem::take(&mut self.trees);
        let used = std::mem::take(&mut self.used);
        self.tracks.retain(|path, _| used.contains(path));
        Ok(out)
    }
    /// Whether a client above this program runs in the same terminal, or both in none. An agent
    /// can also have started the app, and then its sessions are not part of that agent.
    fn in_client(&self, p: &Proc) -> bool {
        let same = |a: &Proc| self.clients.contains(&a.pid) && a.terminal == p.terminal;
        self.procs.above(p, same).is_some()
    }
    /// Which session a program belongs to. Its environment says so even when its parent is gone.
    fn owner(&self, p: &Proc, found: &[Found]) -> Option<usize> {
        let named = |(client, id): &(Client, String)| {
            found
                .iter()
                .map(|f| &f.session)
                .position(|s| s.client == *client && s.key.as_ref() == Some(id))
        };
        if let Some(i) = p.of.iter().find_map(named) {
            return Some(i);
        }
        let above = self.procs.above(p, |a| self.clients.contains(&a.pid))?;
        let mine = |i: &usize| found[*i].session.pid == Some(above.pid);
        let mut list: Vec<usize> = (0..found.len()).filter(mine).collect();
        if list.len() > 1 || above.client.is_some_and(|c| own(c).holds_many()) {
            // One program for many threads: the folder decides, and then who is working.
            let here = |i: &usize| {
                let f = found[*i].session.folder.as_deref().unwrap_or("");
                let base = self.at_path(&found[*i].session).join(f);
                p.cwd.as_ref().is_some_and(|c| {
                    trees::below(&base, c, &self.real).is_some() || self.same(c, &base)
                })
            };
            list.retain(here);
        }
        list.sort_by_key(|i| (found[*i].session.state, -found[*i].session.since));
        list.first().copied()
    }
    fn at_path(&self, s: &Session) -> PathBuf {
        let tree = s.tree.as_ref().and_then(|id| self.trees.iter().find(|t| t.id == *id));
        tree.map_or(self.root.clone(), |t| t.path.clone().into())
    }
    fn match_programs(&mut self, q: &Ask, found: &mut [Found], out: &mut Live, now: i64) {
        let mut sets: Vec<HashSet<u32>> = vec![HashSet::new(); found.len()];
        let mut free: Vec<u32> = Vec::new();
        // What starts a client in a terminal of the app is part of the app.
        let frame = |p: &Proc| p.terminal.is_some() && p.of.is_empty() && !self.in_client(p);
        let is_own = |p: &Proc| {
            let below = || self.procs.above(p, |a| a.pid == q.own).is_some();
            p.pid == q.own || below() && !self.procs.in_shell(p) || frame(p)
        };
        let helper = |p: &Proc| Client::ALL.iter().any(|c| own(*c).is_helper(p));
        for p in self.procs.all.values() {
            if self.clients.contains(&p.pid) || p.pid == 0 || helper(p) {
                continue;
            }
            match self.owner(p, found) {
                Some(i) => {
                    sets[i].insert(p.pid);
                }
                None if p.cwd.is_some() && p.client.is_none() && !is_own(p) && !p.is_ours() => {
                    free.push(p.pid);
                }
                None => {}
            }
        }
        free.retain(|pid| match self.near(*pid, &sets) {
            Some(i) => !sets[i].insert(*pid),
            None => true,
        });
        // The clients themselves can use something too, such as a model on this computer.
        let clients = found.iter().filter_map(|f| f.session.pid);
        let all: Vec<u32> = sets.iter().flatten().chain(&free).copied().chain(clients).collect();
        self.procs.listen(&all);
        let mut counted: HashSet<u32> = HashSet::new();
        for (f, set) in found.iter_mut().zip(&sets) {
            let mut all: Vec<u32> = set.iter().copied().collect();
            // The program behind an editor is shared, so its load is not that of one thread.
            let shared = f.session.pid.and_then(|pid| self.procs.all.get(&pid));
            let shared = shared.is_some_and(|p| own(f.session.client).serves(p));
            // And one that shows two sessions is only counted for the first.
            all.extend(f.session.pid.filter(|pid| !shared && counted.insert(*pid)));
            f.session.load = self.procs.load(&all);
            let work = |pid: &&u32| self.procs.all.get(pid).is_some_and(|p| !p.is_ours());
            let mut groups = self.procs.groups(&set.iter().filter(work).copied().collect());
            groups.retain(|g| !self.procs.is_over(g));
            // The task that each program works for. What is not in here is a part of the client.
            let mut works: HashMap<u32, String> = HashMap::new();
            let mut note = |g: &Group, id: &str| {
                works.extend(g.pids.iter().map(|pid| (*pid, id.to_owned())));
            };
            let runs = f.session.steps.iter().filter(|s| s.act == Act::Run);
            let ended: Vec<(i64, i64)> =
                runs.filter_map(|s| Some((s.at - 1000, s.at + s.took? + 1000))).collect();
            let mut of = self.pair(&f.jobs, &groups, None);
            for g in &mut groups {
                if let Some(job) = of.get(&g.root) {
                    g.script = f.jobs[*job].script.clone();
                }
            }
            self.procs.rejoin(&mut groups, &ended);
            of.extend(self.pair(&f.jobs, &groups, Some(&of)));
            groups.retain(|g| {
                let Some(job) = of.get(&g.root) else { return true };
                let id = f.jobs[*job].task.as_ref();
                note(g, id.map_or(NOW, |id| id));
                if let Some(task) = f.session.tasks.iter_mut().find(|t| id == Some(&t.id)) {
                    task.load = Some(self.procs.load(&g.pids));
                    task.port = self.procs.port(&g.pids, || self.said(task.output.as_deref()));
                }
                false
            });
            // A command can end while its agent is busy, long before the log says so. That can only be
            // seen when it is known what it has started.
            let gone = |t: &Task| {
                let known = f.jobs.iter().any(|j| j.task.as_ref() == Some(&t.id));
                known && t.load.is_none() && now - t.since > 2 * SETTLED
            };
            f.session.tasks.retain(|t| t.kind != Kind::Command || !gone(t));
            // What the agent waits for right now is already the step on its card.
            let waits = f.session.doing.as_ref().filter(|s| s.act == Act::Run).map(|s| s.at);
            let of_ended =
                |g: &Group| ended.iter().any(|(from, to)| (*from..=*to).contains(&g.start));
            for g in &groups {
                let early = if self.procs.is_call(g) { EARLY } else { 3000 };
                let waited = waits.is_some_and(|at| g.start >= at - early) && !of_ended(g);
                if waited || now - g.start < SETTLED {
                    note(g, NOW);
                    continue;
                }
                if let Some(task) = self.stray(f, g, q) {
                    note(g, &task.id);
                    f.session.tasks.push(task);
                }
            }
            // A task that has just ended is gone, and what is left of it runs for the agent.
            let lasts = |id: &String| id == NOW || f.session.tasks.iter().any(|t| t.id == *id);
            works.values_mut().filter(|id| !lasts(id)).for_each(|id| *id = NOW.to_owned());
            let all: Vec<_> = all.iter().map(|pid| (*pid, works.remove(pid))).collect();
            f.session.processes = self.procs.listed(&all, &self.root_text, &q.home);
        }
        self.free_programs(q, &free, out, now);
        // Most of the free ones run in other folders.
        let all =
            sets.into_iter().flatten().chain(out.programs.iter().flat_map(|p| p.pids.clone()));
        self.used_services(q, found, &all.collect(), out, now);
    }
    /// What the programs of the project have called. `all` are those programs without the clients.
    fn used_services(
        &mut self,
        q: &Ask,
        found: &[Found],
        all: &HashSet<u32>,
        out: &mut Live,
        now: i64,
    ) {
        // Most programs have called nobody, and then nobody reads what they are called.
        let label = |text: &str, pids: &[u32]| {
            let calls = pids.iter().any(|pid| !self.procs.talks(*pid).is_empty());
            if calls {
                mask(text).into_owned()
            } else {
                String::new()
            }
        };
        let mut callers = vec![];
        for s in found.iter().map(|f| &f.session) {
            let of = |p: &crate::model::Process| {
                let own = self.procs.all.get(&p.pid).is_some_and(Proc::is_ours);
                let label = match s.pid == Some(p.pid) || own {
                    true => String::new(),
                    false => label(&p.command, &[p.pid]),
                };
                let (session, task) = (Some(s.id.clone()), p.task.clone());
                Caller { pid: p.pid, user: User { session, task, label, ..User::default() } }
            };
            callers.extend(s.processes.iter().map(of));
        }
        for p in &out.programs {
            let (program, label) = (Some(p.pid), label(&p.label, &p.pids));
            let user = User { program, label, ..User::default() };
            callers.extend(p.pids.iter().map(|pid| Caller { pid: *pid, user: user.clone() }));
        }
        let part = |p: &Proc| {
            p.pid == q.own
                || all.contains(&p.pid)
                || self.procs.above(p, |a| a.pid == q.own).is_some()
        };
        out.services = self.services.look(&self.procs, callers, part, &q.home, now);
    }
    /// The start of what a command has written. A server says there under which address it answers.
    fn said(&self, output: Option<&str>) -> String {
        let read = || {
            let mut bytes = Vec::new();
            fs::File::open(output?).ok()?.take(16 << 10).read_to_end(&mut bytes).ok()?;
            Some(String::from_utf8_lossy(&bytes).into_owned())
        };
        read().unwrap_or_default()
    }
    /// The session of a program that has lost its parent and cannot tell where it came from:
    /// the one whose shell started something at about the same time, or else most recently.
    fn near(&self, pid: u32, sets: &[HashSet<u32>]) -> Option<usize> {
        let p = self.procs.all.get(&pid).filter(|p| p.blind)?;
        // What it started itself can know more, and so can the shell it runs in.
        let kin = self.procs.below(pid).into_iter().chain(self.procs.parent(p).map(|a| a.pid));
        for other in kin {
            if let Some(i) = sets.iter().position(|s| s.contains(&other)) {
                return Some(i);
            }
        }
        if !self.procs.lost(p) {
            return None;
        }
        let rows = sets.iter().enumerate().flat_map(|(i, s)| s.iter().map(move |pid| (i, pid)));
        rows.filter_map(|(i, pid)| Some((i, self.procs.all.get(pid)?)))
            .filter(|(_, o)| o.tool && o.start <= p.start + 1000)
            .min_by_key(|(_, o)| ((p.start - o.start).abs(), o.pid))
            .map(|(i, _)| i)
    }
    /// The job behind each group, by the root of the group. The first round looks only at the
    /// shells of a client. The second one gets what that found, and tries the other groups.
    fn pair(
        &self,
        jobs: &[Start],
        groups: &[Group],
        found: Option<&HashMap<u32, usize>>,
    ) -> HashMap<u32, usize> {
        let fits = |g: &&Group| match found {
            None => self.procs.is_call(g),
            Some(found) => {
                let root = self.procs.all.get(&g.root);
                !found.contains_key(&g.root) && root.is_some_and(|p| p.tool || p.is_shell())
            }
        };
        let groups: Vec<&Group> = groups.iter().filter(fits).collect();
        let taken = |i: &usize| found.is_some_and(|f| f.values().any(|job| job == i));
        let open: Vec<usize> = (0..jobs.len()).filter(|i| !taken(i)).collect();
        let calls: Vec<(i64, &str)> =
            open.iter().map(|i| (jobs[*i].at, jobs[*i].script.as_str())).collect();
        let pairs = self.procs.pair(&calls, &groups, if found.is_none() { EARLY } else { 2500 });
        pairs.into_iter().map(|(c, g)| (groups[g].root, open[c])).collect()
    }
    /// Programs of a session that none of its tasks explains.
    fn stray(&self, f: &Found, g: &Group, q: &Ask) -> Option<Task> {
        let root = self.procs.all.get(&g.root)?;
        let main = self.procs.main(g)?;
        if own(f.session.client).is_part(&main.name) {
            return None;
        }
        let direct = root.parent == f.session.pid && !root.tool;
        let named = g.pids.iter().filter_map(|p| self.procs.all.get(p));
        let named = named.filter(|_| direct).find_map(|p| server_name(&p.args));
        let label = main.label(&self.root_text, &q.home);
        let task = |kind, title: String| {
            let mut t = Task::new(format!("pid-{}", g.root), kind, title, g.start);
            t.load = Some(self.procs.load(&g.pids));
            t
        };
        if direct && (named.is_some() || !root.of.is_empty()) {
            let title = named.or_else(|| script_name(&main.args)).unwrap_or(label.clone());
            let detail = Some(label).filter(|l| *l != title);
            return Some(Task { detail, ..task(Kind::Server, title) });
        }
        let port = self.procs.port(&g.pids, String::new);
        Some(Task { port, ..task(Kind::Program, label) })
    }
    fn free_programs(&mut self, q: &Ask, free: &[u32], out: &mut Live, now: i64) {
        static EDITOR: LazyLock<Regex> = LazyLock::new(|| {
            Regex::new(concat!(
                r"(?i)language-?_?server|langserver|tsserver|vtsls|typingsInstaller|eslintServer",
                r"|vscode-eslint|rust-analyzer|gopls|clangd|pyright|--message-format=json|\bLanguages\b.*--stdio",
            ))
            .unwrap()
        });
        let here: HashSet<u32> = free
            .iter()
            .filter(|pid| {
                let dir = self.procs.all.get(pid).and_then(|p| p.cwd.clone());
                dir.is_some_and(|d| self.inside(&d))
            })
            .copied()
            .collect();
        for g in self.procs.groups(&here) {
            let Some(main) = self.procs.main(&g) else { continue };
            // An open terminal is not work, but what runs in it is.
            let open = self.procs.parent(main).is_some_and(Proc::holds_shell);
            if open || now - main.start < SETTLED {
                continue;
            }
            let whole = main.args.join(" ");
            out.programs.push(Program {
                pid: main.pid,
                label: main.label(&self.root_text, &q.home),
                editor: EDITOR.is_match(&whole),
                left: !main.of.is_empty(),
                since: main.start,
                port: self.procs.port(&g.pids, String::new),
                load: self.procs.load(&g.pids),
                pids: g.pids.clone(),
            });
        }
    }
}

/// Between two turns a session rests for a moment, and that is not worth a new place in the list.
const PAUSE: i64 = 60_000;
/// Stable places: only a session that rests for longer goes below the others, and later back up.
fn place(s: &Session, now: i64) -> (bool, i64, &str) {
    (s.state >= State::Idle && now - s.since > PAUSE, s.started, &s.id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{model::Step, procs::proc};
    use std::io::Write;
    #[test]
    fn project_hosts_follow_the_client_and_skip_shells() {
        let mut here = proc(20, 99, 10, &["codex"]);
        let mut nested = proc(21, 20, 11, &["claude"]);
        here.terminal = Some("term".into());
        nested.terminal = here.terminal.clone();
        let procs = Procs::of(vec![
            proc(10, 1, 1, &["code"]),
            proc(11, 10, 2, &["pwsh"]),
            proc(12, 11, 3, &["codex"]),
            proc(13, 1, 1, &["cursor"]),
            proc(14, 13, 4, &["codex", "app-server"]),
            here,
            nested,
            proc(99, 1, 1, &["fledgent-app"]),
        ]);
        let mut w = Watch { procs, clients: [12, 14, 20, 21].into(), ..Default::default() };
        let session = |pid, closes| {
            let session = Session { pid: Some(pid), closes, ..Session::new(Client::Codex) };
            Found { session, jobs: vec![] }
        };
        let mut found = [
            session(12, true),
            session(14, true),
            session(14, true),
            session(20, true),
            session(21, true),
            session(80, false),
        ];
        w.hosts(&mut found, 99);
        let wire = |i: usize| serde_json::to_value(&found[i].session).unwrap();
        assert_eq!(wire(0)["host"], "terminal");
        assert_eq!(wire(0)["app"], "code");
        assert!(wire(0).get("dir").is_none());
        assert!(!found[0].session.place.as_ref().unwrap().own());
        for i in [1, 2] {
            assert_eq!(wire(i)["host"], "app");
            assert_eq!(wire(i)["app"], "cursor");
            assert!(!found[i].session.closes);
        }
        assert_eq!(wire(3)["terminal"], "term");
        assert!(wire(3)["app"].is_null());
        assert_eq!(wire(4)["host"], "agent");
        assert!(found[4].session.terminal.is_none() && !found[4].session.closes);
        assert!(wire(5).get("host").is_none() && wire(5).get("app").is_none());

        w.everywhere = true;
        let mut outside = [session(12, true)];
        outside[0].session.place = w.at(Client::Codex, Path::new("repo")).place;
        w.hosts(&mut outside, 99);
        let place = outside[0].session.place.as_ref().unwrap();
        assert_eq!(place.dir, "repo");
        assert!(place.own());
        assert_eq!(place.app.as_deref(), Some("code"));
    }

    /// A terminal of **Files** counts like one of any other program.
    #[test]
    fn what_somebody_starts_in_a_shell_of_the_app_is_theirs() {
        let here = std::env::temp_dir();
        let at = |mut p: Proc| {
            p.cwd = Some(here.clone());
            p
        };
        let procs = Procs::of(vec![
            proc(99, 1, 1, &["fledgent-app"]),
            proc(10, 99, 2, &["fledgent-term", "shell"]),
            at(proc(11, 10, 3, &["pwsh"])),
            at(proc(12, 11, 4, &["node", "server.js"])),
            at(proc(13, 11, 5, &["claude"])),
            // One with a Linux inside is no shell by its name.
            proc(20, 99, 2, &["fledgent-term", "shell"]),
            at(proc(21, 20, 3, &["wsl", "-d", "Ubuntu"])),
            // The terminal of a session.
            proc(30, 99, 2, &["fledgent-term"]),
            at(proc(31, 30, 3, &["node", "start.js"])),
        ]);
        let in_shell = |pid: u32| procs.in_shell(&procs.all[&pid]);
        assert!([11, 12, 13, 21].into_iter().all(in_shell) && !in_shell(10) && !in_shell(31));
        let root = here.clone();
        let mut w = Watch { procs, root, clients: [13].into(), ..Default::default() };
        w.scope = Some((Instant::now(), Scope::any("")));
        let session = Session { pid: Some(13), closes: true, ..Session::new(Client::Claude) };
        let mut found = [Found { session, jobs: vec![] }];
        w.hosts(&mut found, 99);
        let wire = serde_json::to_value(&found[0].session).unwrap();
        assert_eq!((&wire["host"], &wire["app"]), (&"terminal".into(), &"fledgent-term".into()));
        let q = serde_json::from_value(serde_json::json!({ "home": "", "neutral": [], "own": 99 }));
        let q = q.unwrap();
        let mut out = Live::default();
        w.match_programs(&q, &mut found, &mut out, 1_000_000);
        let labels: Vec<_> = out.programs.iter().map(|p| &*p.label).collect();
        assert_eq!(labels, ["node server.js"]);
    }

    #[test]
    fn session_uses_the_current_checkout_before_an_older_record() {
        let tree = Tree { id: "fix".into(), path: "other".into(), branch: Some("new".into()) };
        let w = Watch {
            root: "repo".into(),
            branch: Some("main".into()),
            trees: vec![tree],
            ..Default::default()
        };
        let branch = |path: &str| {
            let mut s = w.at(Client::Claude, Path::new(path));
            let mut t = Track::default();
            t.branch = Some("old".into());
            w.describe(&mut s, &t, 1);
            s.branch
        };
        assert_eq!(branch("repo").as_deref(), Some("main"));
        assert_eq!(branch("other/src").as_deref(), Some("new"));
    }

    /// What a card shows of a shell that started a minute ago. Its call was written down later.
    fn shown(wait: i64, background: bool) -> Vec<(String, bool)> {
        let (now, start) = (1_000_000, 1_000_000 - 60_000);
        let mut shell = proc(11, 10, start, &["bash", "-c", "npm test"]);
        shell.tool = true;
        let runs = proc(12, 11, start + 500, &["node", "test.js"]);
        let procs = Procs::of(vec![proc(10, 1, 0, &["claude"]), shell, runs]);
        let mut watch = Watch { procs, clients: [10].into(), ..Default::default() };
        let mut session = Session { pid: Some(10), ..Session::new(Client::Claude) };
        let (at, script) = (start + wait, "npm test".to_owned());
        let mut jobs = vec![];
        if background {
            jobs.push(Start { task: Some("b1".into()), at, script });
            session.tasks.push(Task::new("b1", Kind::Command, "Tests", at));
        } else {
            session.doing =
                Some(Step { act: Act::Run, label: script, at, took: None, failed: false });
        }
        let q = r#"{"home":"","neutral":[],"own":99}"#;
        let (mut found, mut out) = ([Found { session, jobs }], Live::default());
        watch.match_programs(&serde_json::from_str(q).unwrap(), &mut found, &mut out, now);
        assert!(out.programs.is_empty());
        found[0].session.tasks.iter().map(|t| (t.id.clone(), t.load.is_some())).collect()
    }
    #[test]
    fn a_shell_can_be_older_than_the_record_of_its_command() {
        // The agent waits for it, so it is no program that was left running.
        assert_eq!(shown(8_000, false), []);
        assert_eq!(shown(8_000, true), [("b1".into(), true)]);
        // One that is much older has nothing to do with this command.
        assert_eq!(shown(45_000, false), [("pid-11".into(), true)]);
    }
    #[test]
    fn a_short_rest_moves_nothing() {
        let session = |id: &str, state, since, started| Session {
            id: id.into(),
            state,
            since,
            started,
            ..Session::new(Client::Claude)
        };
        let order = |now: i64| {
            let mut all = [
                session("new", State::Working, 0, 30),
                session("paused", State::Idle, 100_000, 10),
                session("asks", State::Waiting, 0, 20),
            ];
            all.sort_by(|a, b| place(a, now).cmp(&place(b, now)));
            all.map(|s| s.id).join(" ")
        };
        assert_eq!(order(130_000), "paused asks new");
        assert_eq!(order(170_000), "asks new paused");
    }
    #[test]
    fn finds_the_folder_at_the_end_of_a_log() {
        fn find(line: &[u8]) -> Option<PathBuf> {
            Some(std::str::from_utf8(line).ok()?.strip_prefix("in ")?.into())
        }
        let path = std::env::temp_dir().join(format!("fl-dirs-{}", std::process::id()));
        let mut dirs = Dirs::default();
        let mut round = 0;
        let mut of = |text: &str, new: bool| {
            let mut file =
                fs::OpenOptions::new().create(true).append(!new).write(true).open(&path).unwrap();
            if new {
                file.set_len(0).unwrap();
            }
            file.write_all(text.as_bytes()).unwrap();
            round += 1;
            dirs.of(&path, round, find).map(|d| d.to_string_lossy().into_owned())
        };
        let long = "nothing\n".repeat(60_000);
        assert_eq!(of("in one\n", true), Some("one".into()));
        assert_eq!(of("in two\n", false), Some("two".into()));
        assert_eq!(of(&long, false), Some("two".into()));
        // Another log in its place, with the folder far from the end, or without one.
        assert_eq!(of("in 3\n", true), Some("3".into()));
        assert_eq!(of("", true), None);
        assert_eq!(of("in 4\n", false), Some("4".into()));
        let mut dirs = Dirs::default();
        fs::write(&path, format!("in far\n{long}")).unwrap();
        assert_eq!(dirs.of(&path, 1, find), Some("far".into()));
        fs::write(&path, &long).unwrap();
        assert_eq!(Dirs::default().of(&path, 1, find), None);
        fs::remove_file(&path).unwrap();
        // For all folders of one question it is read once.
        assert_eq!(dirs.of(&path, 1, find), Some("far".into()));
        assert_eq!(dirs.of(&path, 2, find), None);
    }
}
