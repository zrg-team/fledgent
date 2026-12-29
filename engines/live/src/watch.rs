//! What is remembered between two looks, and how the parts of the picture fit together.
use crate::{
    claude::{self, Flow, Meta},
    codex,
    held::held,
    model::{Act, Host, Kind, Live, Program, Run, Session, State, Task, Tree, Where, NOW},
    opencode,
    procs::{Group, Proc, Procs},
    runs::{self, Runs},
    text::short,
    track::{Tail, Track},
    trees,
};
use fledgent_scan::scope::{Place, Scope};
use rayon::prelude::*;
use regex::Regex;
use serde::Deserialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::LazyLock,
    time::{Duration, Instant, SystemTime},
};

/// How long answers about folders and open files are believed.
const TRUST: Duration = Duration::from_secs(20);
/// A folder that nobody asked about for this long starts over.
const FORGET: Duration = Duration::from_secs(120);
/// So much of the end of a log is read to find the folder of its session.
const END: u64 = 256 << 10;
/// Commands shorter than this come and go too fast to be shown on their own.
const SETTLED: i64 = 4000;
/// A client can start the shell while its model still writes the command, and only then is there a
/// record of it. A long command took 8 seconds.
const EARLY: i64 = 30_000;

#[derive(Deserialize)]
pub struct Ask {
    /// Absent for the sessions in all folders.
    #[serde(default)]
    pub root: PathBuf,
    pub home: String,
    pub neutral: Vec<String>,
    pub claude: PathBuf,
    pub codex: PathBuf,
    pub opencode: Vec<PathBuf>,
    /// Where Fledgent writes down what it asks a client itself.
    #[serde(default)]
    pub runs: PathBuf,
    /// The program that asks. It and its helpers are not work in the folder.
    pub own: u32,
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
/// When it was asked, about which state of the log and which programs, and the answer.
type Held = (Instant, (i64, Vec<u32>), Option<bool>);
/// One project folder.
#[derive(Default)]
pub struct Watch {
    pub procs: Procs,
    pub trees: Vec<Tree>,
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
    tracks: HashMap<PathBuf, Track>,
    used: HashSet<PathBuf>,
    logs: HashMap<String, (Instant, PathBuf)>,
    metas: HashMap<PathBuf, (SystemTime, Meta)>,
    flows: HashMap<PathBuf, Flow>,
    held: HashMap<PathBuf, Held>,
}
/// Several folders are watched in turn when agents of several projects run. Each keeps its place
/// in the logs, and all share the list of programs, where the sessions work and the runs.
#[derive(Default)]
pub struct Watches {
    folders: HashMap<PathBuf, (Instant, Watch)>,
    procs: Procs,
    dirs: Dirs,
    runs: Runs,
}
impl Watches {
    pub fn look(&mut self, q: &Ask, now: i64) -> std::io::Result<Live> {
        self.folders.retain(|_, (at, _)| at.elapsed() < FORGET);
        let known = self.folders.remove(&q.root);
        let mut watch = known.map_or_else(Watch::default, |(_, watch)| watch);
        self.lend(&mut watch);
        let live = watch.look(q, now);
        self.lend(&mut watch);
        self.folders.insert(q.root.clone(), (Instant::now(), watch));
        live
    }
    /// Gives a folder what all of them share, and takes it back.
    fn lend(&mut self, watch: &mut Watch) {
        std::mem::swap(&mut self.procs, &mut watch.procs);
        std::mem::swap(&mut self.dirs, &mut watch.dirs);
        std::mem::swap(&mut self.runs, &mut watch.runs);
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
pub struct Dirs(HashMap<PathBuf, (Instant, Tail, Option<PathBuf>)>);
impl Dirs {
    pub fn of(&mut self, log: &Path, find: fn(&[u8]) -> Option<PathBuf>) -> Option<PathBuf> {
        self.0.retain(|_, (at, ..)| at.elapsed() < FORGET);
        let size = fs::metadata(log).ok()?.len();
        let known = self.0.remove(log);
        let mut fresh = known.is_none();
        let start = || (Tail::near_end(size, END), None);
        let (mut tail, mut dir) = known.map_or_else(start, |(_, tail, dir)| (tail, dir));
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
        self.0.insert(log.to_owned(), (Instant::now(), tail, dir.clone()));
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
        let real = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_owned());
        real(a) == real(b)
    }
    /// A session with the place it works in filled in.
    pub fn at(&self, dir: &Path) -> Session {
        if self.everywhere {
            let dir = dir.to_string_lossy().trim_start_matches(r"\\?\").to_owned();
            let place = Where { dir, ..Default::default() };
            return Session { place: Some(place), ..Default::default() };
        }
        let tree = trees::holds(&self.trees, dir);
        let base = tree.as_ref().and_then(|id| self.trees.iter().find(|t| t.id == *id));
        let base = base.map_or(self.root.clone(), |t| t.path.clone().into());
        let branch = trees::git_dir(&base).and_then(|g| trees::branch(&g));
        Session { tree, folder: trees::below(&base, dir), branch, ..Default::default() }
    }
    pub fn describe(&self, s: &mut Session, t: &Track, now: i64) {
        s.model = t.model.clone();
        s.effort = t.effort.clone();
        s.context = t.context;
        s.window = t.window;
        s.branch = s.branch.take().or(t.branch.clone());
        s.doing = t.doing();
        s.steps = t.steps();
        s.beat = t.pulse(now);
        if let Some((on, at)) = t.turn {
            s.state = if on { State::Working } else { State::Idle };
            s.since = at;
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
    /// The log of a session. Its folder is named after the place where it was started.
    pub fn log(&mut self, projects: &Path, session: &str) -> Option<PathBuf> {
        // The ID becomes a file name, so it must not lead anywhere else.
        if session.is_empty() || !session.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
            return None;
        }
        if let Some((at, path)) = self.logs.get(session) {
            if at.elapsed() < TRUST {
                return Some(path.clone());
            }
        }
        let name = format!("{session}.jsonl");
        let list = fs::read_dir(projects).ok()?.flatten().map(|d| d.path().join(&name));
        // A session that moved to a worktree can have a copy in each folder.
        let path = list.filter(|p| p.is_file()).max_by_key(|p| claude::modified(p))?;
        self.logs.insert(session.to_owned(), (Instant::now(), path.clone()));
        Some(path)
    }
    pub fn meta(&mut self, log: &Path) -> Option<Meta> {
        let path = log.with_extension("meta.json");
        let at = fs::metadata(&path).and_then(|m| m.modified()).ok()?;
        if let Some((known, meta)) = self.metas.get(&path) {
            if *known == at {
                return Some(meta.clone());
            }
        }
        let meta: Meta = serde_json::from_slice(&fs::read(&path).ok()?).ok()?;
        self.metas.insert(path, (at, meta.clone()));
        Some(meta)
    }
    pub fn flow(
        &mut self,
        dir: &Path,
        script: &Path,
        t: &mut Task,
    ) -> Vec<(String, Option<String>)> {
        let flow = self.flows.entry(dir.to_owned()).or_insert_with(|| Flow::open(script));
        flow.read(dir);
        flow.report(t)
    }
    pub fn held(&mut self, path: &Path, pids: &[u32]) -> Option<bool> {
        let mut pids = pids.to_vec();
        pids.sort_unstable();
        let now = (claude::modified(path), pids);
        if let Some((at, then, known)) = self.held.get(path) {
            // A closed log stays closed until somebody writes to it or a program starts.
            if at.elapsed() < TRUST && (*known == Some(true) || *then == now) {
                return *known;
            }
        }
        let known = held(path, &now.1);
        self.held.insert(path.to_owned(), (Instant::now(), now, known));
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

    /// Leaves out the sessions of the clients that Fledgent asks itself: their run stands for them.
    fn without_runs(&mut self, q: &Ask, found: &mut Vec<Found>) {
        self.runs.read(&q.runs);
        let theirs = self.runs.clients(&self.procs);
        found.retain(|f| f.session.pid.is_none_or(|pid| !theirs.contains(&pid)));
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
        let mut found = claude::sessions(self, &q.claude, now);
        match codex::sessions(self, &q.codex, now) {
            Ok(list) => found.extend(list),
            Err(()) => out.unread.push("codex"),
        }
        match opencode::sessions(self, &q.opencode, now) {
            Ok(list) => found.extend(list),
            Err(()) => out.unread.push("opencode"),
        }
        self.without_runs(q, &mut found);
        self.clients.extend(found.iter().filter_map(|f| f.session.pid));
        for mut s in found.into_iter().map(|f| f.session) {
            let Some(p) = s.pid.and_then(|pid| self.procs.all.get(&pid)) else { continue };
            if s.key.is_none() {
                continue;
            }
            let inner = self.in_client(p);
            s.terminal = p.terminal.clone().filter(|_| !inner);
            // Fledgent asks a client itself when it tests a skill.
            let asked = s.terminal.is_none() && self.procs.above(p, |a| a.pid == q.own).is_some();
            if let Some(place) = &mut s.place {
                place.app = self.procs.app(p);
                if inner || asked {
                    place.host = Host::Agent;
                }
            }
            out.sessions.push(s);
        }
        // A program that shows two of them can not be stopped for one.
        let pids: Vec<_> = out.sessions.iter().map(|s| s.pid).collect();
        for s in &mut out.sessions {
            let shared = pids.iter().filter(|p| **p == s.pid).count() > 1;
            if let Some(place) = s.place.as_mut().filter(|p| shared && p.own()) {
                place.host = Host::App;
            }
        }
        out.sessions.sort_by(|a, b| (a.started, &a.id).cmp(&(b.started, &b.id)));
        let used = std::mem::take(&mut self.used);
        self.tracks.retain(|path, _| used.contains(path));
        out
    }
    fn look(&mut self, q: &Ask, now: i64) -> std::io::Result<Live> {
        if q.root.as_os_str().is_empty() {
            return Ok(self.look_everywhere(q, now));
        }
        if self.root != q.root {
            self.root = q.root.clone();
            self.root_text = q.root.to_string_lossy().into_owned();
        }
        if self.scope.as_ref().is_none_or(|(at, _)| at.elapsed() > TRUST) {
            let scope = Scope::new(&self.root_text, &q.neutral, &q.home)?;
            self.scope = Some((Instant::now(), scope));
            self.places.clear();
        }
        self.procs.refresh();
        self.trees = trees::list(&self.root);
        self.clients.clear();
        self.used.clear();
        let mut out = Live { at: now, room: self.procs.room, ..Default::default() };
        out.branch = trees::git_dir(&self.root).and_then(|g| trees::branch(&g));

        let mut found = claude::sessions(self, &q.claude, now);
        match codex::sessions(self, &q.codex, now) {
            Ok(list) => found.extend(list),
            Err(()) => out.unread.push("codex"),
        }
        match opencode::sessions(self, &q.opencode, now) {
            Ok(list) => found.extend(list),
            Err(()) => out.unread.push("opencode"),
        }
        self.without_runs(q, &mut found);
        self.clients.extend(found.iter().filter_map(|f| f.session.pid));
        found.extend(self.unlisted(now));
        for f in &mut found {
            let program = f.session.pid.and_then(|pid| self.procs.all.get(&pid));
            // A client that an agent starts for a command inherits the name of its terminal.
            let inner = program.is_some_and(|p| self.in_client(p));
            f.session.terminal = program.filter(|_| !inner).and_then(|p| p.terminal.clone());
            f.session.closes &= !inner;
        }
        // One program that shows two sessions can not be closed for one of them.
        let pids: Vec<_> = found.iter().map(|f| f.session.pid).collect();
        for f in &mut found {
            f.session.closes &= pids.iter().filter(|p| **p == f.session.pid).count() == 1;
        }
        self.match_programs(q, &mut found, &mut out, now);

        out.sessions = found.into_iter().map(|f| f.session).collect();
        out.sessions.sort_by(|a, b| place(a, now).cmp(&place(b, now)));
        out.runs = self.runs.at(&self.root, &self.procs, now);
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
    /// Claude Code programs in this folder that did not register themselves.
    fn unlisted(&mut self, now: i64) -> Vec<Found> {
        let list: Vec<(u32, i64, PathBuf)> = self
            .procs
            .all
            .values()
            .filter(|p| p.client() == Some("claude") && !self.clients.contains(&p.pid))
            .filter(|p| self.procs.above(p, |a| a.client() == Some("claude")).is_none())
            .filter_map(|p| Some((p.pid, p.start, p.cwd.clone()?)))
            .collect();
        let mut out = Vec::new();
        for (pid, start, dir) in list {
            self.clients.insert(pid);
            // A new one needs a moment to register.
            if start < now - SETTLED && self.inside(&dir) {
                out.push(claude::bare(self, pid, start, &dir, now));
            }
        }
        out
    }
    /// Which session a program belongs to. Its environment says so even when its parent is gone.
    fn owner(&self, p: &Proc, found: &[Found]) -> Option<usize> {
        let key = |id: &Option<String>, client: &str| {
            let id = id.as_ref()?;
            found
                .iter()
                .position(|f| f.session.client == client && f.session.key.as_ref() == Some(id))
        };
        if let Some(i) = key(&p.session, "claude").or_else(|| key(&p.thread, "codex")) {
            return Some(i);
        }
        let above = self.procs.above(p, |a| self.clients.contains(&a.pid))?;
        let mine = |i: &usize| found[*i].session.pid == Some(above.pid);
        let mut list: Vec<usize> = (0..found.len()).filter(mine).collect();
        if list.len() > 1 || above.client() == Some("codex") {
            // One program for many threads: the folder decides, and then who is working.
            let here = |i: &usize| {
                let f = found[*i].session.folder.as_deref().unwrap_or("");
                let base = self.at_path(&found[*i].session).join(f);
                p.cwd
                    .as_ref()
                    .is_some_and(|c| trees::below(&base, c).is_some() || self.same(c, &base))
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
        let frame = |p: &Proc| {
            p.terminal.is_some() && p.session.is_none() && p.thread.is_none() && !self.in_client(p)
        };
        let is_own = |p: &Proc| {
            p.pid == q.own || self.procs.above(p, |a| a.pid == q.own).is_some() || frame(p)
        };
        for p in self.procs.all.values() {
            if self.clients.contains(&p.pid) || p.has("--ant-") || p.pid == 0 {
                continue;
            }
            match self.owner(p, found) {
                Some(i) => {
                    sets[i].insert(p.pid);
                }
                None if p.cwd.is_some() && p.client().is_none() && !is_own(p) && !p.is_ours() => {
                    free.push(p.pid);
                }
                None => {}
            }
        }
        free.retain(|pid| match self.near(*pid, &sets) {
            Some(i) => !sets[i].insert(*pid),
            None => true,
        });
        let all: Vec<u32> = sets.iter().flatten().chain(&free).copied().collect();
        self.procs.listen(&all);
        let mut counted: HashSet<u32> = HashSet::new();
        for (f, set) in found.iter_mut().zip(&sets) {
            let mut all: Vec<u32> = set.iter().copied().collect();
            // The program behind an editor is shared, so its load is not that of one thread.
            let shared = f.session.client == "codex"
                && f.session
                    .pid
                    .and_then(|p| self.procs.all.get(&p))
                    .is_some_and(|p| p.has("app-server"));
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
            // A command can end while its agent is busy, long before the log says so.
            if f.session.client == "claude" {
                let gone = |t: &Task| t.load.is_none() && now - t.since > 2 * SETTLED;
                f.session.tasks.retain(|t| t.kind != Kind::Command || !gone(t));
            }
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
        if f.session.client == "codex" && codex::is_own(&main.name) {
            return None;
        }
        let direct = root.parent == f.session.pid && !root.tool;
        let named = g.pids.iter().filter_map(|p| self.procs.all.get(p));
        let named = named.filter(|_| direct).find_map(|p| claude::server_name(&p.args));
        let label = main.label(&self.root_text, &q.home);
        let task = |kind, title: String| {
            let mut t = Task::new(format!("pid-{}", g.root), kind, title, g.start);
            t.load = Some(self.procs.load(&g.pids));
            t
        };
        if direct && (named.is_some() || root.session.is_some()) {
            let title = named.or_else(|| claude::script_name(&main.args)).unwrap_or(label.clone());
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
            if now - main.start < SETTLED {
                continue;
            }
            let whole = main.args.join(" ");
            out.programs.push(Program {
                pid: main.pid,
                label: main.label(&self.root_text, &q.home),
                editor: EDITOR.is_match(&whole),
                left: main.session.is_some(),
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
    /// What a card shows of a shell that started a minute ago. Its call was written down later.
    fn shown(wait: i64, background: bool) -> Vec<(String, bool)> {
        let (now, start) = (1_000_000, 1_000_000 - 60_000);
        let mut shell = proc(11, 10, start, &["bash", "-c", "npm test"]);
        shell.tool = true;
        let runs = proc(12, 11, start + 500, &["node", "test.js"]);
        let procs = Procs::of(vec![proc(10, 1, 0, &["claude"]), shell, runs]);
        let mut watch = Watch { procs, clients: [10].into(), ..Default::default() };
        let mut session = Session { pid: Some(10), client: "claude", ..Default::default() };
        let (at, script) = (start + wait, "npm test".to_owned());
        let mut jobs = vec![];
        if background {
            jobs.push(Start { task: Some("b1".into()), at, script });
            session.tasks.push(Task::new("b1", Kind::Command, "Tests", at));
        } else {
            session.doing =
                Some(Step { act: Act::Run, label: script, at, took: None, failed: false });
        }
        let q = r#"{"home":"","claude":"","codex":"","opencode":[],"neutral":[],"own":99}"#;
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
            ..Default::default()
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
        let mut of = |text: &str, new: bool| {
            let mut file =
                fs::OpenOptions::new().create(true).append(!new).write(true).open(&path).unwrap();
            if new {
                file.set_len(0).unwrap();
            }
            file.write_all(text.as_bytes()).unwrap();
            dirs.of(&path, find).map(|d| d.to_string_lossy().into_owned())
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
        assert_eq!(dirs.of(&path, find), Some("far".into()));
        fs::write(&path, &long).unwrap();
        assert_eq!(Dirs::default().of(&path, find), None);
        fs::remove_file(&path).unwrap();
        assert_eq!(dirs.of(&path, find), None);
    }
}
