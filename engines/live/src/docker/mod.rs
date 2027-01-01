//! The containers that belong to a project. They run behind another program, often in a small Linux of
//! its own, so the list of programs does not have them. That program is asked instead. This only looks,
//! except when somebody wants to stop or start one, and it never removes anything.
mod engine;
mod whose;

use crate::{clients::Homes, model::Load, ports, trees::Real, watch::TRUST};
use engine::{Engine, Places, Trouble};
use fledgent_scan::{lenient::iso, scope::Scope, text::mask};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    io,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{channel, Receiver, RecvTimeoutError},
        Arc,
    },
    time::{Duration, Instant},
};
use whose::{starters, Of, Project, Why};

/// An engine that hangs must not hold up the others.
const PATIENCE: Duration = Duration::from_secs(6);
/// It can take so long until a container has ended.
const ENDING: Duration = Duration::from_secs(45);
/// A command can be written down after its container has started.
const FRESH: i64 = 3 * 60_000;
const AGAIN: Duration = Duration::from_secs(20);
/// So many questions about containers are on their way to an engine at the same time.
const LINES_TO_IT: usize = 4;
/// Lines of a log at first, and how much of it at once.
const LINES: usize = 400;
/// In a shorter time it cannot be told how busy something is.
const SHORTEST: Duration = Duration::from_millis(700);
const TEXT: usize = 256 << 10;

#[derive(Deserialize)]
pub struct Ask {
    docker: Places,
    root: PathBuf,
    home: String,
    neutral: Vec<String>,
    /// The sessions of the project that can have started a container. They are only needed when an
    /// answer had `unsure`.
    #[serde(default)]
    sessions: Option<Vec<Of>>,
    /// Without one of these two it is a look.
    #[serde(default)]
    act: Option<Act>,
    #[serde(default)]
    log: Option<Log>,
    #[serde(flatten)]
    homes: Homes,
}
#[derive(Deserialize)]
struct Act {
    container: String,
    how: How,
}
#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
enum How {
    Start,
    Stop,
}
#[derive(Deserialize)]
struct Log {
    container: String,
    /// Where the last answer ended.
    from: i64,
}

/// One as the list of its engine has it.
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "PascalCase", default)]
pub struct Raw {
    pub id: String,
    pub names: Option<Vec<String>>,
    pub image: String,
    /// What runs in it.
    pub command: String,
    /// In seconds.
    pub created: i64,
    state: String,
    status: String,
    pub labels: Option<HashMap<String, String>>,
    pub mounts: Option<Vec<Mount>>,
    ports: Option<Vec<RawPort>>,
}
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "PascalCase", default)]
pub struct Mount {
    #[serde(rename = "Type")]
    pub kind: String,
    pub source: String,
}
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "PascalCase", default)]
struct RawPort {
    private_port: u16,
    public_port: Option<u16>,
}
/// More about one. The engine also gives its environment, which can have keys, so only this is read.
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "PascalCase", default)]
struct About {
    state: State,
    host_config: HostConfig,
}
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "PascalCase", default)]
struct HostConfig {
    auto_remove: bool,
}
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "PascalCase", default)]
struct State {
    started_at: String,
    finished_at: String,
    exit_code: i64,
    #[serde(rename = "OOMKilled")]
    full: bool,
    health: Option<Health>,
}
#[derive(Deserialize, Default, Clone)]
#[serde(rename_all = "PascalCase", default)]
struct Health {
    status: String,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Stats {
    cpu_stats: Cpu,
    memory_stats: Memory,
    pids_stats: Pids,
    /// Only Windows containers have it, and they count time in steps of 100 nanoseconds.
    num_procs: u64,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Cpu {
    cpu_usage: Used,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Used {
    total_usage: u64,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Memory {
    usage: u64,
    privateworkingset: u64,
    stats: HashMap<String, Value>,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Pids {
    current: Option<u64>,
}
impl Stats {
    /// What `docker stats` shows: files that the system only keeps because there is room do not count.
    fn memory(&self) -> u64 {
        let m = &self.memory_stats;
        let kept = ["inactive_file", "total_inactive_file"].iter().find_map(|n| m.stats.get(*n));
        let kept = kept.and_then(Value::as_u64).filter(|kept| *kept < m.usage).unwrap_or(0);
        if m.usage > 0 {
            m.usage - kept
        } else {
            m.privateworkingset
        }
    }
    /// Processor time so far, in nanoseconds.
    fn time(&self) -> u64 {
        self.cpu_stats.cpu_usage.total_usage * if self.num_procs > 0 { 100 } else { 1 }
    }
}

#[derive(Serialize)]
struct Seen {
    at: i64,
    containers: Vec<Container>,
    /// Why there is no list: nobody answers, or this user may not ask.
    problem: Option<&'static str>,
    /// What says that this project uses containers, also when none is known.
    file: Option<&'static str>,
    /// Nobody knows yet whose the containers since then are. The logs of sessions may tell.
    unsure: Option<i64>,
}
#[derive(Serialize)]
struct Container {
    id: String,
    name: String,
    image: String,
    state: String,
    health: Option<String>,
    /// When it was started, or when it ended.
    since: i64,
    created: i64,
    /// What it ended with.
    code: Option<i64>,
    /// It did not end because somebody wanted that.
    failed: bool,
    /// Its engine deletes it when it ends, as with `docker run --rm`.
    temporary: bool,
    /// The Compose project and the service in it.
    stack: Option<String>,
    service: Option<String>,
    ports: Vec<Port>,
    /// Only while it runs, and from the second look on, because the first cannot tell how busy it is.
    load: Option<Load>,
    engine: String,
    why: Why,
}
#[derive(Serialize, PartialEq, Debug)]
struct Port {
    port: u16,
    inside: u16,
    /// A browser can probably open it.
    page: bool,
}

/// The way to one engine.
#[derive(Clone)]
struct Link {
    engine: Arc<Engine>,
    /// It has not answered in time, and somebody still waits for it.
    hangs: Arc<AtomicBool>,
}
impl Link {
    fn ask<T: Send + 'static>(
        &self,
        wait: Duration,
        what: impl FnOnce(&Engine) -> Result<T, Trouble> + Send + 'static,
    ) -> Result<T, Trouble> {
        self.begin(what).end(wait)
    }
    /// Several questions can be on their way at the same time.
    fn begin<T: Send + 'static>(
        &self,
        what: impl FnOnce(&Engine) -> Result<T, Trouble> + Send + 'static,
    ) -> Asked<T> {
        let (tell, hear) = channel();
        if self.hangs.load(Ordering::Acquire) {
            return Asked { hear, hangs: None, began: Instant::now() };
        }
        let (engine, hangs) = (self.engine.clone(), self.hangs.clone());
        let work = std::thread::Builder::new().stack_size(256 << 10).spawn(move || {
            let answer = what(&engine);
            // Nobody listens any more when it took too long.
            let _ = tell.send(answer);
            hangs.store(false, Ordering::Release);
        });
        let hangs = work.is_ok().then(|| self.hangs.clone());
        Asked { hear, hangs, began: Instant::now() }
    }
}
struct Asked<T> {
    hear: Receiver<Result<T, Trouble>>,
    /// Nothing when it was not asked at all.
    hangs: Option<Arc<AtomicBool>>,
    began: Instant,
}
impl<T> Asked<T> {
    /// `wait` counts from the start, so many that hang take no longer than one.
    fn end(self, wait: Duration) -> Result<T, Trouble> {
        let Some(hangs) = self.hangs else { return Err(Trouble::Off) };
        let left = wait.saturating_sub(self.began.elapsed());
        self.hear.recv_timeout(left).unwrap_or_else(|why| {
            // A mistake in our own work is no engine that hangs.
            hangs.store(why == RecvTimeoutError::Timeout, Ordering::Release);
            Err(Trouble::Off)
        })
    }
}

/// What is known about one container from the last look.
struct Known {
    /// The words of its engine for its state. Something new happened when they change.
    status: String,
    about: About,
    /// When it was asked for its processor time, and that time.
    time: Option<(Instant, u64)>,
    load: Option<Load>,
}
type Origin = (Instant, bool, Option<Why>);
#[derive(Default)]
pub struct Docker {
    links: Option<(Instant, Vec<Link>)>,
    scopes: HashMap<PathBuf, (Instant, Scope, Real)>,
    known: HashMap<String, Known>,
    /// Who has started a container, for each project. The flag says that it is final.
    origins: HashMap<(PathBuf, String), Origin>,
}
impl Docker {
    pub fn answer(&mut self, q: &Ask, now: i64) -> Result<Value, String> {
        let (links, all, problem) = self.list(q).map_err(|e| e.kind().to_string())?;
        // A request can be old or wrong, so only what belongs to the project now is touched.
        let one = |docker: &mut Self, id: &str| {
            let only: Vec<(usize, Raw)> = all.iter().filter(|(_, c)| c.id == id).cloned().collect();
            let (mine, _) = docker.mine(q, &only, now);
            mine.first().map(|(link, c, _)| (*link, c.state.clone()))
        };
        if let Some(act) = &q.act {
            let Some((link, state)) = one(self, &act.container) else {
                return Ok(json!({ "done": false, "why": "gone" }));
            };
            let word = match act.how {
                How::Stop => "stop",
                How::Start if state == "paused" => "unpause",
                How::Start => "start",
            };
            let path = format!("/containers/{}/{word}", act.container);
            return Ok(match links[link].ask(ENDING, move |engine| engine.talk()?.act(&path)) {
                Ok(()) => json!({ "done": true }),
                Err(Trouble::Said(404, _)) => json!({ "done": false, "why": "gone" }),
                Err(Trouble::Said(_, says)) => json!({ "done": false, "says": mask(&says) }),
                Err(_) => json!({ "done": false }),
            });
        }
        if let Some(log) = &q.log {
            let (link, _) = one(self, &log.container).ok_or("gone")?;
            let from = log.from;
            let part = match from {
                0 => format!("tail={LINES}"),
                _ => format!("since={}.{:06}", from / 1_000_000, from % 1_000_000),
            };
            let path =
                format!("/containers/{}/logs?stdout=1&stderr=1&timestamps=1&{part}", log.container);
            let bytes = links[link].ask(PATIENCE, move |engine| engine.talk()?.bytes(&path));
            let (text, to) = said(&bytes.map_err(|_| "gone")?, from);
            return Ok(json!({ "from": from, "to": to, "text": mask(&text) }));
        }
        let (mine, unsure) = self.mine(q, &all, now);
        let containers = self.describe(&links, mine);
        let file = sign(&q.root);
        serde_json::to_value(Seen { at: now, containers, problem, file, unsure })
            .map_err(|e| e.to_string())
    }
    /// All containers on this computer, each with the number of its engine.
    #[allow(clippy::type_complexity)]
    fn list(
        &mut self,
        q: &Ask,
    ) -> io::Result<(Vec<Link>, Vec<(usize, Raw)>, Option<&'static str>)> {
        if self.links.as_ref().is_none_or(|(at, _)| at.elapsed() > TRUST) {
            self.links = Some((Instant::now(), self.linked(&q.docker)));
        }
        if self.scopes.get(&q.root).is_none_or(|(at, ..)| at.elapsed() > TRUST) {
            let scope = Scope::new(&q.root.to_string_lossy(), &q.neutral, &q.home)?;
            self.scopes.insert(q.root.clone(), (Instant::now(), scope, Real::default()));
        }
        let links = self.links.as_ref().map_or(vec![], |(_, links)| links.clone());
        let lists: Vec<Result<Vec<Raw>, Trouble>> = links
            .iter()
            .map(|link| link.begin(|engine| engine.hello()?.get("/containers/json?all=1")))
            .collect::<Vec<_>>()
            .into_iter()
            .map(|asked| asked.end(PATIENCE))
            .collect();
        let denied = lists.iter().any(|l| matches!(l, Err(Trouble::Denied)));
        let answers = lists.iter().any(Result::is_ok);
        let problem = (!answers).then_some(if denied { "denied" } else { "off" });
        // Two names can lead to the same engine.
        let mut met: HashSet<String> = HashSet::new();
        let all: Vec<(usize, Raw)> = (lists.into_iter().enumerate())
            .flat_map(|(i, list)| list.unwrap_or_default().into_iter().map(move |c| (i, c)))
            .filter(|(_, c)| !c.id.is_empty() && met.insert(c.id.clone()))
            .collect();
        if answers {
            self.known.retain(|id, _| met.contains(id));
            self.origins.retain(|(_, id), _| met.contains(id));
        }
        Ok((links, all, problem))
    }
    /// The engines as they are set up now. One that hangs is not forgotten.
    fn linked(&self, places: &Places) -> Vec<Link> {
        let old = self.links.as_ref().map_or(&[][..], |(_, links)| links);
        let link = |engine: Engine| {
            let known = old.iter().find(|link| link.engine.is(&engine)).cloned();
            known.unwrap_or_else(|| Link { engine: Arc::new(engine), hangs: Arc::default() })
        };
        engine::all(places).into_iter().map(link).collect()
    }
    /// Those of the project, and since when there are some that only the logs can tell about.
    fn mine<'a>(
        &mut self,
        q: &Ask,
        all: &'a [(usize, Raw)],
        now: i64,
    ) -> (Vec<(usize, &'a Raw, Why)>, Option<i64>) {
        let (_, scope, real) = &self.scopes[&q.root];
        let project = Project { root: &q.root, scope, real };
        let (mut mine, mut open) = (vec![], vec![]);
        for (link, c) in all {
            match project.says(c) {
                Ok(Some(why)) => mine.push((*link, c, why)),
                Ok(None) => open.push((*link, c)),
                Err(()) => {}
            }
        }
        let name = |c: &Raw| (q.root.clone(), c.id.clone());
        let is_new = |origin: Option<&Origin>| {
            origin.is_none_or(|(at, last, _)| !last && at.elapsed() > AGAIN)
        };
        let new: Vec<&Raw> =
            open.iter().map(|o| o.1).filter(|c| is_new(self.origins.get(&name(c)))).collect();
        let mut unsure = new.iter().map(|c| c.created * 1000).min();
        if let (Some(sessions), false) = (&q.sessions, new.is_empty()) {
            let mut found = starters(&q.homes, sessions, &new);
            for c in new {
                let why = found.remove(&c.id);
                let last = why.is_some() || now - c.created * 1000 > FRESH;
                self.origins.insert(name(c), (Instant::now(), last, why));
            }
            unsure = None;
        }
        for (link, c) in open {
            if let Some((_, _, Some(why))) = self.origins.get(&name(c)) {
                mine.push((link, c, why.clone()));
            }
        }
        (mine, unsure)
    }
    fn describe(&mut self, links: &[Link], mine: Vec<(usize, &Raw, Why)>) -> Vec<Container> {
        let cores = std::thread::available_parallelism().map_or(1, |n| n.get()) as f64;
        type More = (Option<About>, Option<(Instant, Stats)>);
        let mut more: Vec<More> = mine.iter().map(|_| More::default()).collect();
        let mut asked = vec![];
        for (i, link) in links.iter().enumerate() {
            let one = |(at, (_, c, _)): (usize, &(usize, &Raw, Why))| {
                let same = self.known.get(&c.id).is_some_and(|k| k.status == words(c));
                (at, format!("/containers/{}", c.id), same, runs(&c.state))
            };
            let here = mine.iter().enumerate().filter(|(_, (link, ..))| *link == i);
            let here: Vec<_> = here.map(one).collect();
            for some in here.chunks(here.len().div_ceil(LINES_TO_IT).max(1)) {
                let some = some.to_vec();
                asked.push(link.begin(move |engine| {
                    let mut talk = engine.talk()?;
                    let mut ask = |(at, path, same, runs): (usize, String, bool, bool)| {
                        let about = match same {
                            true => None,
                            false => talk.get(&format!("{path}/json")).ok(),
                        };
                        let load = format!("{path}/stats?stream=false&one-shot=true");
                        let load = runs.then(|| talk.get::<Stats>(&load).ok()).flatten();
                        (at, (about, load.map(|load| (Instant::now(), load))))
                    };
                    Ok(some.into_iter().map(&mut ask).collect::<Vec<_>>())
                }));
            }
        }
        for (at, known) in asked.into_iter().flat_map(|a| a.end(PATIENCE).unwrap_or_default()) {
            more[at] = known;
        }
        let mut out: Vec<Container> = Vec::with_capacity(mine.len());
        for ((link, c, why), (about, stats)) in mine.into_iter().zip(more) {
            let old = self.known.remove(&c.id);
            let before = old.as_ref().and_then(|k| k.time);
            // Without an answer the old words are kept, so the next look asks again.
            let status = if about.is_some() { Some(words(c)) } else { None };
            let (kept, known, old_load) =
                old.map_or_else(Default::default, |k| (k.status, k.about, k.load));
            let (status, about) = (status.unwrap_or(kept), about.unwrap_or(known));
            let (time, load) = match (&stats, before) {
                (None, _) => (None, None),
                // Somebody else has just asked.
                (Some((at, _)), Some((then, _))) if at.duration_since(then) < SHORTEST => {
                    (before, old_load)
                }
                // It counts from zero again after a new start.
                (Some((at, s)), Some((then, time))) if time <= s.time() => {
                    let passed = at.duration_since(then).as_nanos() as f64;
                    let share = (s.time() - time) as f64 / passed / cores * 100.0;
                    let load = Load {
                        cpu: share.min(100.0) as f32,
                        memory: s.memory(),
                        count: 1,
                        threads: s.pids_stats.current.unwrap_or(0) as u32,
                    };
                    (Some((*at, s.time())), Some(load))
                }
                (Some((at, s)), _) => (Some((*at, s.time())), None),
            };
            out.push(container(c, &about, load, why, &links[link].engine.name));
            self.known.insert(c.id.clone(), Known { status, about, time, load });
        }
        out.sort_by(|a, b| {
            let place = |c: &Container| (c.stack.is_none(), c.stack.clone(), c.name.clone());
            place(a).cmp(&place(b))
        });
        out
    }
}
fn words(c: &Raw) -> String {
    format!("{} {}", c.state, c.status)
}
fn runs(state: &str) -> bool {
    matches!(state, "running" | "paused" | "restarting")
}
fn container(c: &Raw, about: &About, load: Option<Load>, why: Why, engine: &str) -> Container {
    let s = &about.state;
    let label = |name: &str| c.labels.as_ref()?.get(name).filter(|v| !v.is_empty()).cloned();
    let name = c.names.iter().flatten().next().map(|n| n.trim_start_matches('/').to_owned());
    // One that never was has the first year there is.
    let time = |text: &str| iso(text).filter(|at| *at > 0);
    let created = c.created * 1000;
    let on = runs(&c.state);
    let since = time(if on { &s.started_at } else { &s.finished_at });
    // Somebody has stopped it with a signal, and it has ended for that.
    let asked = [0, 130, 137, 143].contains(&s.exit_code);
    let mut ports: Vec<Port> = Vec::new();
    for p in c.ports.iter().flatten() {
        let Some(port) = p.public_port.filter(|port| *port > 0) else { continue };
        // The same one is there for each kind of address.
        if ports.iter().all(|known| known.port != port) {
            ports.push(Port {
                port,
                inside: p.private_port,
                page: ports::has_page(p.private_port),
            });
        }
    }
    ports.sort_by_key(|p| p.port);
    // One of `compose run` has the name of a service, but does not stand for it.
    let once = label("com.docker.compose.oneoff").is_some_and(|v| v.eq_ignore_ascii_case("true"));
    Container {
        id: c.id.clone(),
        name: name.unwrap_or_else(|| c.id.chars().take(12).collect()),
        image: c.image.clone(),
        state: c.state.clone(),
        health: s.health.as_ref().map(|h| h.status.clone()).filter(|h| on && h != "none"),
        since: since.unwrap_or(created),
        created,
        code: (!on).then_some(s.exit_code),
        failed: !on && (s.full || !asked),
        temporary: about.host_config.auto_remove,
        stack: label("com.docker.compose.project"),
        service: label("com.docker.compose.service").filter(|_| !once),
        ports,
        load,
        engine: engine.to_owned(),
        why,
    }
}
/// What tells that a project uses containers.
fn sign(root: &Path) -> Option<&'static str> {
    let files = [
        "compose.yaml",
        "compose.yml",
        "docker-compose.yml",
        "docker-compose.yaml",
        ".devcontainer/devcontainer.json",
        ".devcontainer.json",
    ];
    files.into_iter().find(|file| root.join(file).is_file())
}

/// The lines of a log without their times, and the place after the last one, in microseconds.
fn said(bytes: &[u8], from: i64) -> (String, i64) {
    let whole = plain(bytes);
    let text = String::from_utf8_lossy(&whole);
    let (mut out, mut to) = (String::new(), from);
    for line in text.split_inclusive('\n') {
        let parts = line.split_once(' ').and_then(|(time, rest)| Some((micros(time)?, rest)));
        let (at, rest) = parts.unwrap_or((0, line));
        to = to.max(at + i64::from(at > 0));
        out += rest;
    }
    if let Some(cut) = out.len().checked_sub(TEXT).filter(|cut| *cut > 0) {
        let cut = memchr::memchr(b'\n', &out.as_bytes()[cut..]).map_or(out.len(), |i| cut + i + 1);
        out.drain(..cut);
    }
    (out, to)
}
fn micros(time: &str) -> Option<i64> {
    let digits = |c: &char| c.is_ascii_digit();
    let part: String =
        time.split_once('.').map_or("", |t| t.1).chars().take_while(digits).collect();
    let rest = format!("{part:0<6}")[3..6].parse::<i64>().ok()?;
    Some(iso(time)? * 1000 + rest)
}
/// Output and errors come in turns, each piece with a head of eight bytes. With a terminal there is only
/// one of them, and it comes as it is.
fn plain(bytes: &[u8]) -> Vec<u8> {
    let (mut out, mut rest) = (Vec::with_capacity(bytes.len()), bytes);
    while let [0..=2, 0, 0, 0, a, b, c, d, more @ ..] = rest {
        let size = (u32::from_be_bytes([*a, *b, *c, *d]) as usize).min(more.len());
        out.extend_from_slice(&more[..size]);
        rest = &more[size..];
    }
    out.extend_from_slice(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    fn one(raw: Value, about: Value) -> Container {
        let raw: Raw = serde_json::from_value(raw).unwrap();
        let about: About = serde_json::from_value(about).unwrap();
        container(&raw, &about, None, Why::Compose { path: String::new() }, "docker")
    }
    #[test]
    fn says_how_a_container_is() {
        let labels =
            json!({ "com.docker.compose.project": "shop", "com.docker.compose.service": "web" });
        let port = |ip: &str, port: Value, inside: u16| json!({ "IP": ip, "PublicPort": port, "PrivatePort": inside, "Type": "tcp" });
        let ports = json!([
            port("0.0.0.0", json!(8080), 80),
            port("::", json!(8080), 80),
            port("127.0.0.1", json!(5400), 5432),
            port("", Value::Null, 9000)
        ]);
        let up = json!({ "Id": "abc", "Names": ["/shop-web-1"], "Image": "nginx", "Created": 100,
            "State": "running", "Status": "Up 3 hours", "Labels": labels, "Ports": ports });
        let state = json!({ "State": { "StartedAt": "1970-01-01T00:03:20.5Z",
            "FinishedAt": "0001-01-01T00:00:00Z", "ExitCode": 0, "Health": { "Status": "healthy" } },
            "Config": { "Env": ["KEY=secret"] } });
        let c = one(up, state);
        assert_eq!(
            (c.name.as_str(), c.stack.as_deref(), c.service.as_deref()),
            ("shop-web-1", Some("shop"), Some("web"))
        );
        assert_eq!((c.since, c.created, c.failed, c.code), (200_500, 100_000, false, None));
        assert_eq!(c.health.as_deref(), Some("healthy"));
        let port = |port, inside, page| Port { port, inside, page };
        assert_eq!(c.ports, [port(5400, 5432, false), port(8080, 80, true)]);
        assert!(!serde_json::to_string(&c).unwrap().contains("secret"));
        // Stopped by somebody, ended by a mistake, out of memory, and never started.
        let ended = |code: i64, full: bool| {
            let raw = json!({ "Id": "abc", "Names": null, "Created": 100, "State": "exited", "Labels": null });
            let at = "1970-01-01T00:05:00Z";
            let c = one(
                raw,
                json!({ "State": { "FinishedAt": at, "ExitCode": code, "OOMKilled": full } }),
            );
            (c.since, c.code, c.failed)
        };
        assert_eq!(ended(137, false), (300_000, Some(137), false));
        assert_eq!(ended(1, false), (300_000, Some(1), true));
        assert_eq!(ended(137, true), (300_000, Some(137), true));
        let new =
            one(json!({ "Id": "abcdefabcdefabcdef", "Created": 7, "State": "created" }), json!({}));
        assert_eq!((new.since, new.failed, new.name.as_str()), (7000, false, "abcdefabcdef"));
    }
    #[test]
    fn counts_memory_like_docker_stats() {
        let stats = |v: Value| serde_json::from_value::<Stats>(v).unwrap();
        let linux =
            stats(json!({ "memory_stats": { "usage": 900, "stats": { "inactive_file": 300 } },
            "cpu_stats": { "cpu_usage": { "total_usage": 5 } }, "pids_stats": { "current": 3 } }));
        assert_eq!((linux.memory(), linux.time()), (600, 5));
        let old = stats(
            json!({ "memory_stats": { "usage": 900, "stats": { "total_inactive_file": 100 } } }),
        );
        assert_eq!(old.memory(), 800);
        let windows = stats(json!({ "memory_stats": { "privateworkingset": 70 }, "num_procs": 8,
            "cpu_stats": { "cpu_usage": { "total_usage": 5 } } }));
        assert_eq!((windows.memory(), windows.time()), (70, 500));
    }
    #[test]
    fn reads_a_log_in_both_forms() {
        let (a, b) = ("2026-12-30T10:00:00.000001999Z one\n", "2026-12-30T10:00:01.5Z two 2\n");
        let mut bytes = Vec::new();
        for (kind, text) in [(1u8, a), (2, b)] {
            bytes.extend([kind, 0, 0, 0]);
            bytes.extend((text.len() as u32).to_be_bytes());
            bytes.extend(text.as_bytes());
        }
        let end = 1_798_624_801_500_001;
        assert_eq!(said(&bytes, 0), ("one\ntwo 2\n".into(), end));
        assert_eq!(said((a.to_owned() + b).as_bytes(), 0), ("one\ntwo 2\n".into(), end));
        assert_eq!(said(b"", 42), (String::new(), 42));
        // Only the end of a very long one.
        let (text, _) = said("2026-12-30T10:00:00Z abcdefgh\n".repeat(60_000).as_bytes(), 0);
        assert!(text.len() <= TEXT && text.starts_with("abcdefgh\n"));
    }
    #[test]
    fn an_engine_that_hangs_is_left_alone() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let host = format!("tcp://{}", listener.local_addr().unwrap());
        let places = serde_json::from_value(json!({ "folder": "none", "host": host })).unwrap();
        let link = Docker::default().linked(&places).remove(0);
        let asked = Instant::now();
        let ask = |ms| link.ask(Duration::from_millis(ms), |engine| engine.talk()?.bytes("/x"));
        assert_eq!(ask(150), Err(Trouble::Off));
        assert!(link.hangs.load(Ordering::Acquire));
        assert_eq!(ask(9000), Err(Trouble::Off));
        // Nor do many questions that were on their way already.
        link.hangs.store(false, Ordering::Release);
        let begin = || link.begin(|engine| engine.talk()?.bytes("/x"));
        let many: Vec<_> = (0..20).map(|_| begin()).collect();
        let ends = many.into_iter().map(|asked| asked.end(Duration::from_millis(150)));
        assert!(ends.into_iter().all(|end| end == Err(Trouble::Off)));
        assert!(asked.elapsed() < Duration::from_secs(2));
    }
}
