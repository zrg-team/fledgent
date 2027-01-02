//! The background process of an agent. It learns from new sessions and changed documents while no
//! window is open.
use super::{learn::Mode, Service, AWAKE};
use crate::{
    clients::{
        profile::{auto_refresh, needs_auto_refresh, refresh},
        routes::keep_turned_on,
    },
    fault::{message, Res},
    helpers::Follow,
    home::{random, there},
    learning::{
        documents::{
            openings,
            places::{changed_at, glance, outline},
            Want,
        },
        evaluate::{evaluate, tests_due, texts_of, unproven, Change, Query, Unproven, Workshop},
        grow::{test_due, wakeful},
        runs::{About, How, Question, Run},
    },
    paths::{dirname, join},
    programs::{detached, Stop},
    skills::kit,
    types::{now, Agent, Client, Documents, Halted},
    written::{When, QUIET},
};
use fledgent_files as files;
use fledgent_js as js;
use parking_lot::Mutex;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    process::Stdio,
    sync::{mpsc::channel, Arc},
    thread,
    time::Duration,
};

/// How old the sessions may be when the background process learns from anything.
const FRESH_FOR: f64 = 300_000.0;
/// The background process looks this long for more work before a smaller program waits for it.
const LINGER: f64 = 9_000.0;
/// Tests of skills are counted by the day. This is how exactly the next day is noticed.
const AT_LEAST_EVERY: f64 = 900_000.0;
const HOUR: f64 = 3_600_000.0;

/// What the small program has to know that waits in place of this one.
pub(super) struct Rest {
    /// The hash of the saved agent.
    pub agent: String,
    /// When this program was built.
    pub built: f64,
    pub until: f64,
    pub synced: f64,
    /// What its files looked like.
    pub files: String,
    /// The folder of the project, when they are in it.
    pub root: Option<String>,
}
/// When the sessions were read, and when there was something to do.
struct Clock {
    synced: f64,
    due: f64,
    active: f64,
}
impl Service {
    /// One background process serves the sessions and the documents of an agent.
    pub fn wake(&self, a: &Agent) -> Res<()> {
        let generation = if wakeful(a) { random(16) } else { String::new() };
        self.pool.get()?.lease(&a.id, &generation)?;
        if !generation.is_empty() {
            let mut c = detached(&self.world.app);
            c.args(["_watch", &a.id, &generation]).current_dir(&self.pool.dir).spawn()?;
        }
        Ok(())
    }
    /// Starts the background process if it is needed and not there.
    pub fn rouse(&self, a: &Agent) -> Res<()> {
        let pulse = self.pool.get()?.worker(&a.id)?.map_or(0.0, |worker| worker.pulse);
        if wakeful(a) && now() - pulse > AWAKE {
            self.wake(a)?;
        }
        Ok(())
    }
    /// Background work ends with the computer. The app starts it again when it opens.
    pub fn resume(self: &Arc<Self>) -> Res<()> {
        self.terminals.restore()?;
        crate::team::resume_departures(self)?;
        self.keep_posting()?;
        self.memory.tidy.wake(self);
        // Reading the sessions every minute was the default. Now events tell when there is news.
        self.pool.get()?.once("hourly", |a| {
            let old = a.settings.interval == 60.0;
            if old {
                a.settings.interval = 3600.0;
            }
            old
        })?;
        // Node ran this app before, and what it left behind names it. Each place of the app has done
        // this for itself, because the names have the place in them.
        self.pool.get()?.once(&format!("rust {}", dirname(&self.world.app)), |a| {
            let before = a.profiles.clone();
            let found = keep_turned_on(&self.world, a);
            // A profile that cannot be written now is shown as an old one.
            let _ = refresh(&self.world, a);
            found || a.profiles != before
        })?;
        let agents = self.pool.get()?.list()?;
        for a in &agents {
            // A new app can change the profile template without changing the project's rules.
            if needs_auto_refresh(&self.world, a) {
                let _ = self.pool.get()?.change(&a.id, a.version, |x| {
                    auto_refresh(&self.world, x);
                    Ok(())
                });
            }
            self.rouse(a)?;
        }
        self.look_after_files();
        Ok(())
    }
    /// What `fledgent-wait` needs to know. See `engines/wait/src/rest.rs`.
    pub(super) fn errand(
        &self,
        id: &str,
        generation: &str,
        seen: &Rest,
        documents: Option<Value>,
    ) -> Value {
        let app = &self.world.app;
        let synced = js::text(&js::number(seen.synced));
        let mut task = json!({
            "id": id, "generation": generation, "agent": seen.agent, "built": seen.built,
            "until": seen.until, "db": join(&[&self.pool.dir, "agents.db"]), "cli": app,
            "cwd": self.pool.dir, "run": [app, "_watch", id, generation, synced],
            "files": { "data": self.pool.dir, "mark": seen.files, "root": seen.root }
        });
        if let Some(documents) = documents {
            task["documents"] = documents;
        }
        task
    }
    /// Lets `fledgent-wait` take the place of this process, which is smaller. It keeps the agent
    /// awake and starts this one again when the agent, a document or the app has changed, or at the
    /// time `until`. False when it is not there or could not start.
    pub(super) fn hand_over(
        &self,
        id: &str,
        generation: &str,
        seen: &Rest,
        documents: Option<Value>,
    ) -> bool {
        let program = self.world.sibling("wait");
        if !there(&program) {
            return false;
        }
        let task = self.errand(id, generation, seen, documents);
        // Its own folder, so that it does not hold the one with the data.
        let mut c = detached(&program);
        c.arg("rest").current_dir(dirname(&program)).stdin(Stdio::piped()).stdout(Stdio::piped());
        let Ok(mut child) = c.spawn() else { return false };
        let mut out = child.stdout.take().expect("it has a pipe");
        let (send, heard) = channel();
        thread::spawn(move || send.send(out.read(&mut [0; 16]).is_ok_and(|n| n > 0)));
        let told = child.stdin.take().map(|mut to| to.write_all(js::text(&task).as_bytes()));
        // It answers when it has understood everything. Until then this process is responsible.
        let ok = told.is_some() && heard.recv_timeout(Duration::from_secs(5)) == Ok(true);
        if !ok {
            let _ = child.kill();
            let _ = child.wait();
        }
        ok
    }
    fn sync(&self, a: &Agent, clock: &mut Clock) -> Res<()> {
        if self.scan(a, &a.settings.source, Mode::Watch, None).is_err() {
            let b = self.agent(&a.id)?;
            if a.version == b.version {
                self.pool.get()?.change(&a.id, a.version, |x| {
                    x.settings.error = message("scanFailed");
                    Ok(())
                })?;
            }
        }
        clock.synced = now();
        clock.active = clock.synced;
        clock.due = clock.synced + a.settings.interval * 1000.0;
        Ok(())
    }
    /// Whatever the agent learns starts from what its sessions say now, not an hour ago.
    fn current(&self, id: &str, clock: &mut Clock) -> Res<Agent> {
        let a = self.agent(id)?;
        if a.settings.enabled && now() - clock.synced >= FRESH_FOR {
            self.sync(&a, clock)?;
        }
        self.agent(id)
    }
    /// The skills that no client has tested yet. The user can have tested one too, so this looks
    /// again before each test.
    fn untested(&self, a: &Agent) -> Unproven {
        if texts_of(a).is_empty() {
            return Unproven::new();
        }
        unproven(a, kit(&self.world, a).ok().flatten().as_deref())
    }
    /// `mark` is what the documents look like now. The same ones are not read again after a problem.
    fn read_again(&self, id: &str, clock: &mut Clock, mark: Option<&str>) -> Res<()> {
        let a = self.current(id, clock)?;
        let work = |report: Follow| self.read_documents(&a, &Want::default(), Some(report));
        if let Err(problem) = self.follow("readDocuments", Some(id), true, work) {
            self.commit(id, |x| {
                if let Some(d) = &mut x.documents {
                    (d.at, d.error) = (now(), Some(problem.0));
                    if let Some(mark) = mark {
                        d.mark = Some(mark.to_owned());
                    }
                }
                Ok(())
            })?;
        }
        Ok(())
    }
    /// `synced` is when an earlier process for the same task has read the sessions.
    pub fn watch(self: &Arc<Self>, id: &str, generation: &str, synced: f64) -> Res<()> {
        if !js::pattern!(r"^[0-9a-f]{32}$").is_match(generation) {
            return Err(crate::fault!("invalidInput"));
        }
        let built = || fs::metadata(&self.world.app).map_or(0.0, |found| changed_at(&found));
        let version = built();
        let interval = self.agent(id)?.settings.interval;
        let due = if synced > 0.0 { synced + interval * 1000.0 } else { 0.0 };
        let mut clock = Clock { synced, due, active: now() };
        let (mut look, mut seen) = (0.0, String::new());
        let (mut texts, mut state) = (String::new(), String::new());
        let mut filed = String::new();
        let open = Mutex::new(Unproven::new());
        let data = join(&[&self.pool.dir, "agents.db"]);
        while self.pool.get()?.beat(id, generation)? {
            // Linux and macOS let it go on with a file that somebody has deleted.
            if !there(&data) {
                return Ok(());
            }
            // Whatever it learns starts from what people have written.
            let found = files::glance(&self.pool.get()?.place_of(id)?);
            let calm = found.mark == filed;
            if !calm {
                clock.active = now();
                if found.is_quiet(QUIET) {
                    // A file that can not be used is named on the page, and nothing else stops for it.
                    let _ = self.look_at_files(id, When::Quiet);
                    filed = found.mark;
                }
            }
            let (a, digest) = self.pool.get()?.look(id)?;
            if digest != state {
                clock.active = now();
                state.clone_from(&digest);
            }
            if !wakeful(&a) {
                return self.rest(id);
            }
            // An update has replaced this program. The new one takes over.
            let newest = built();
            if newest != version && newest > 0.0 && now() - newest > 5000.0 {
                return self.wake(&a);
            }
            let none = Documents::default();
            let d = a.documents.as_ref().unwrap_or(&none);
            let learns = a.grow.as_ref().is_some_and(|g| g.documents == Some(true));
            if learns {
                let start = now();
                if !d.sources.is_empty() && start >= look {
                    let mark = glance(&a);
                    look = now() + f64::max(2000.0, (now() - start) * 50.0);
                    // A file that is still being written looks different the next time.
                    let more = d.last.as_ref().is_some_and(|l| l.left > 0.0) && openings(&a) > 0;
                    let news = Some(&mark) != d.mark.as_ref() || more;
                    if news {
                        clock.active = now();
                    }
                    if mark == seen && news {
                        self.read_again(id, &mut clock, Some(&mark))?;
                    }
                    seen = mark;
                }
            } else if d.every > 0.0 && now() >= d.at + d.every * 1000.0 {
                self.read_again(id, &mut clock, None)?;
            }
            let found = self.agent(id)?;
            if texts_of(&found) != texts {
                texts = texts_of(&found);
                *open.lock() = self.untested(&found);
            }
            if tests_due(&found, &open.lock()) {
                // The user waits for a test they asked for, so nothing is read before it.
                if found.documents.as_ref().is_none_or(|d| d.queue.is_none()) {
                    self.current(id, &mut clock)?;
                }
                let latest = self.agent(id)?;
                texts = texts_of(&latest);
                *open.lock() = self.untested(&latest);
                // The documents can have changed meanwhile, and a place can be free again.
                look = 0.0;
                if tests_due(&latest, &open.lock()) {
                    let auto = latest.documents.as_ref().is_none_or(|d| d.queue.is_none());
                    self.follow("testDrafts", Some(id), auto, |report| {
                        self.test_drafts(id, generation, &open, auto, report)
                    })?;
                }
                continue;
            }
            if test_due(&found) {
                let latest = self.current(id, &mut clock)?;
                // Newer sessions can have made the draft outdated.
                if test_due(&latest) {
                    self.test(&latest, generation)?;
                }
            }
            if a.settings.enabled && now() >= clock.due {
                self.sync(&self.agent(id)?, &mut clock)?;
            }
            if now() - clock.active >= LINGER {
                let documents = (learns && !d.sources.is_empty()).then(|| outline(&a));
                let by_day = learns
                    || a.grow.as_ref().is_some_and(|g| g.sessions == Some(true))
                    || d.queue.is_some();
                let sessions = if a.settings.enabled { clock.due } else { f64::INFINITY };
                let reading = d.every > 0.0 && !learns;
                let reading = if reading { d.at + d.every * 1000.0 } else { f64::INFINITY };
                let until =
                    (now() + if by_day { AT_LEAST_EVERY } else { HOUR }).min(sessions).min(reading);
                // A document that has just changed is looked at once more here.
                let calm = calm && documents.as_ref().is_none_or(|(mark, _)| *mark == seen);
                let (synced, files) = (clock.synced, filed.clone());
                let place = self.pool.get()?.place_of(id)?;
                let root = place.is_outside().then(|| a.root.clone());
                let rest = Rest { agent: digest, built: version, until, synced, files, root };
                if calm
                    && until - now() > LINGER
                    && self.hand_over(id, generation, &rest, documents.map(|(_, task)| task))
                {
                    return Ok(());
                }
                clock.active = now();
            }
            let next = if a.settings.enabled { clock.due - now() } else { 3000.0 };
            thread::sleep(Duration::from_millis(next.clamp(100.0, 3000.0) as u64));
        }
        Ok(())
    }
    fn test_drafts(
        &self,
        id: &str,
        generation: &str,
        open: &Mutex<Unproven>,
        auto: bool,
        report: Follow,
    ) -> Res<()> {
        // The questions to each client. Nearly always there is only one.
        let asked: Mutex<HashMap<Client, Arc<Run>>> = Mutex::default();
        let run = |q: &Query| -> Res<Arc<Run>> {
            let mut asked = asked.lock();
            if let Some(run) = asked.get(&q.client) {
                return Ok(run.clone());
            }
            let (client, stop) = (q.client, Stop::default());
            let who = q.agent.into();
            let about = About { op: "testDrafts", client, who, auto, stop, report: Some(report) };
            let run = Arc::new(self.runs.begin(about)?);
            asked.insert(client, run.clone());
            Ok(run)
        };
        let ask = |q: &Query| {
            let run = run(q)?;
            run.plan(q.of);
            let more =
                Question { about: Some(q.about), stop: Some(q.stop), ..Question::new(24_000) };
            run.ask(q.prompt, &more)
        };
        let change = |then: Change| self.commit(id, |x| self.followed(x, |x| then(x))).map(|_| ());
        let (world, pool) = (&*self.world, &self.pool);
        let shop = Workshop { world, pool, open, ask: &ask, change: &change };
        let done = evaluate(&shop, id, generation, report);
        let how = *done.as_ref().unwrap_or(&How::Failed);
        let stopped = asked.lock().values().any(|run| run.is_stopped());
        asked.lock().values().for_each(|run| run.end(how));
        if stopped {
            self.leave(id)?;
        }
        done.map(|_| ())
    }
    /// The user has stopped a test where it is shown. Skills that wait are not tested either. An
    /// agent that learns by itself would go on at once.
    fn leave(&self, id: &str) -> Res<()> {
        self.commit(id, |x| {
            let learns = x.grow.as_ref().is_some_and(|g| g.documents == Some(true));
            if let Some(d) = &mut x.documents {
                d.queue = None;
                if learns {
                    d.halted = Some(Halted { at: now(), problem: message("runStopped") });
                }
            }
            Ok(())
        })?;
        Ok(())
    }
    /// The background process has nothing left to do.
    fn rest(&self, id: &str) -> Res<()> {
        self.pool.get()?.lease(id, "")?;
        // Something can have come in just before, when it still looked awake.
        self.rouse(&self.agent(id)?)
    }
}
