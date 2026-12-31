//! Better memories. `engines/memory` writes the questions, checks the answers and makes the changes.
//! Here they are asked, through a client that the user is signed in to.
use super::{
    asks::{Alone, Request},
    memory::Done,
    progress::Work,
    Service,
};
use crate::{
    fault,
    fault::{Fault, Res, Text},
    helpers::fields,
    history::Programs,
    learning::runs::{self, About, Who},
    paths::join,
    programs::Stop,
    project::hash,
    types::{now, Client},
};
use fledgent_js as js;
use parking_lot::{Condvar, Mutex};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    fs,
    sync::Arc,
    thread,
    time::{Duration, Instant, SystemTime},
};

/// One question can hold all memories of a project, and an answer the new text of some of them.
const LONGEST: usize = 200_000;
const PATIENCE: Duration = Duration::from_secs(600);
/// Questions that are open at the same time.
const LANES: usize = 2;
/// So long it waits before a question is asked again, because a client that has too much to do can
/// answer a moment later. After the last one, the look goes on without this answer.
const PAUSES: [Duration; 2] = if cfg!(test) {
    [Duration::from_millis(20); 2]
} else {
    [Duration::from_secs(3), Duration::from_secs(10)]
};
const TRIES: usize = PAUSES.len() + 1;
/// So often it looks whether there is something to do, as long as the app is open.
const FIRST_AFTER: Duration = Duration::from_secs(180);
const EVERY: Duration = Duration::from_secs(1500);
const DAY: f64 = 86_400_000.0;
/// A client that thinks would go on after the app has ended, so the app waits until it is gone.
const LAST: Duration = Duration::from_secs(2);
/// Whoever turns it on wants to see that it does something, so the answer waits until it begins.
const BEGINS: Duration = Duration::from_secs(2);
/// So often a place that waits for its turn looks whether the one before it has ended.
const NEXT: Duration = Duration::from_millis(200);

/// Where the user has turned it on, out of the file of the program for memories. Every picture of
/// the projects shows it, and that program need not run for it.
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Chosen {
    auto: bool,
    places: HashMap<String, Place>,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Place {
    own: Option<Own>,
}
#[derive(Deserialize)]
struct Own {
    auto: bool,
}
impl Chosen {
    pub fn is_on(&self, place: &str) -> bool {
        let own = self.places.get(place).and_then(|place| place.own.as_ref());
        own.map_or(self.auto, |own| own.auto)
    }
    fn is_on_somewhere(&self) -> bool {
        self.auto || self.places.keys().any(|place| self.is_on(place))
    }
}
/// When a file was written and how large it is. None when it is not there.
type Stamp = Option<(SystemTime, u64)>;

/// The look that runs now.
#[derive(Serialize, Clone)]
struct Run {
    /// Where its questions are shown. None until the first one is asked.
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
    place: Option<String>,
    client: Client,
    auto: bool,
    since: f64,
    step: usize,
    steps: usize,
    /// How often the questions that are open now have been asked before.
    #[serde(skip_serializing_if = "Option::is_none")]
    again: Option<usize>,
}
struct Running {
    run: Run,
    /// Only the user and the end of the app set it, so it is no problem when it is.
    stop: Stop,
}
/// What the app has improved by itself. Without a place it was in several of them.
#[derive(Serialize, Clone)]
pub struct Tidied {
    at: f64,
    place: Option<String>,
    count: usize,
}
/// What somebody wants to have looked at. Without a client it is the one that knows most of them.
#[derive(Default)]
struct Look<'a> {
    place: Option<&'a str>,
    client: Option<Client>,
    language: &'a str,
    /// Only what the last look has left out.
    missed: bool,
    /// Nothing is compared. Memories without words for the search get some.
    words: bool,
}
/// Memories that somebody is asked about, and who has written most of them.
#[derive(Deserialize)]
struct Task {
    place: String,
    /// The name of a folder that is no project of the app.
    folder: Option<String>,
    client: Client,
    #[serde(flatten)]
    rest: Map<String, Value>,
}
#[derive(Deserialize)]
struct Question {
    id: String,
    prompt: String,
}
/// What has to be asked now, or what came of all answers.
#[derive(Deserialize)]
#[serde(untagged)]
enum Next {
    Ask { requests: Vec<Question>, more: usize },
    Found(Found),
}
/// How much was found, what can be done right away, and about how many memories nobody has answered.
#[derive(Deserialize)]
struct Found {
    found: usize,
    make: Vec<String>,
    #[serde(default)]
    missed: usize,
}
/// What the app may do by itself now.
#[derive(Deserialize)]
struct Due {
    make: Vec<(String, String)>,
    ask: Vec<Task>,
    language: String,
}
#[derive(Default)]
struct Outcome {
    found: usize,
    /// Places with a change that needs nobody.
    make: Vec<(String, String)>,
    /// Memories that were left out, because their question had no answer.
    missed: usize,
    stopped: bool,
}
#[derive(Default)]
pub struct Tidy {
    running: Mutex<Option<Running>>,
    /// The app has done this by itself.
    tidied: Mutex<Option<Tidied>>,
    /// Why it did not work the last time that it wanted to look by itself, and where that was.
    problem: Mutex<Option<(String, Text)>>,
    /// Whoever stops an automatic look does not want the next one in half an hour.
    pause: Mutex<f64>,
    /// Changes that did not work by themselves. They wait for the user.
    refused: Mutex<HashSet<(String, String)>>,
    chosen: Mutex<(Stamp, Arc<Chosen>)>,
    /// Several places can be turned on one after the other. Each of them gets its look.
    turn: Mutex<()>,
    closed: Arc<(Mutex<bool>, Condvar)>,
}
fn short(text: &str) -> String {
    hash(text)[..12].to_owned()
}
/// The one that the user wants, or else the one that knows most of them, or another that is here.
fn client(here: &Programs, wanted: Option<Client>, own: Option<Client>) -> Res<Client> {
    let is_here = |c: &Client| here.contains_key(c.name());
    if let Some(wanted) = wanted {
        let found = Some(wanted).filter(is_here);
        return found.ok_or_else(|| fault!("clientNotFound", client = wanted.name()));
    }
    let mut all = own.into_iter().chain(Client::ALL.iter().copied());
    all.find(is_here).ok_or_else(|| fault!("memoryNobody"))
}
impl Tidy {
    pub fn tidied(&self) -> Option<Tidied> {
        self.tidied.lock().clone()
    }
    /// Its file is read again only after a change. It is replaced as a whole, so it is never half
    /// written.
    pub fn chosen(&self, app: &Service) -> Arc<Chosen> {
        let file = join(&[&app.pool.dir, "memory", "tidy.json"]);
        let found = fs::metadata(&file).ok();
        let stamp = found.and_then(|found| Some((found.modified().ok()?, found.len())));
        let mut known = self.chosen.lock();
        if known.0 != stamp {
            let read = fs::read(&file).ok().and_then(|text| serde_json::from_slice(&text).ok());
            *known = (stamp, Arc::new(read.unwrap_or_default()));
        }
        known.1.clone()
    }
    fn run(&self) -> Option<Run> {
        self.running.lock().as_ref().map(|now| now.run.clone())
    }
    fn is_closed(&self) -> bool {
        *self.closed.0.lock()
    }
    /// What can be better, with what runs now. Null when it is still as `rev` says.
    pub fn ask(&self, app: &Service, place: Option<&str>, rev: &str) -> Res<Value> {
        let problem = self.problem.lock().clone();
        // Another place has its own.
        let problem = problem.filter(|(at, _)| place.is_none_or(|p| p == at)).map(|(_, why)| why);
        let run = self.run();
        let counted = run.as_ref().map(|run| (&run.id, run.since, run.step, run.steps, run.again));
        let refused = self.refused.lock().clone();
        let here = short(&js::text(&(counted, &problem, refused.len())));
        let seen = rev.split_once(' ').filter(|(_, before)| *before == here).map(|(seen, _)| seen);
        let q = js::row([
            ("op", Some("tidy".into())),
            ("place", place.map(Into::into)),
            ("rev", seen.map(Into::into)),
        ]);
        let mut found = app.memory.question(app, q)?;
        if found.is_object() {
            let rev = format!("{} {here}", found["rev"].as_str().unwrap_or_default());
            (found["rev"], found["run"]) = (rev.into(), serde_json::to_value(run)?);
            found["problem"] = serde_json::to_value(problem)?;
            for room in found["places"].as_array_mut().into_iter().flatten() {
                let place = room["id"].as_str().unwrap_or_default().to_owned();
                for change in room["changes"].as_array_mut().into_iter().flatten() {
                    let id = change["id"].as_str().unwrap_or_default().to_owned();
                    // It did not work by itself, so it waits for the user.
                    if refused.contains(&(place.clone(), id)) {
                        change["fate"] = "ask".into();
                    }
                }
            }
        }
        Ok(found)
    }
    pub fn change(&self, app: &Arc<Service>, r: &Request) -> Res<Done> {
        match r {
            Request::MemoryLook { place, client, language, missed, words } => {
                let [missed, words] = [missed, words].map(|on| on.unwrap_or(false));
                let look =
                    Look { place: place.as_deref(), client: *client, language, missed, words };
                let Outcome { found, make, missed, stopped } = self.look(app, &look, None)?;
                let wanted = make.len();
                let done = self.make(app, make);
                // What did not work by itself waits for the user, too.
                let found = Some(found + wanted - done.len());
                let made = done.iter().map(|(_, count)| count).sum();
                let [made, missed] = [made, missed].map(|n| Some(n).filter(|n| *n > 0));
                let stopped = stopped.then_some(true);
                return Ok(Done { found, made, missed, stopped, ..Done::default() });
            }
            Request::MemoryStop => self.stop(),
            Request::MemoryLeave { place, change, back } => {
                let text = |text: &str| Some(text.into());
                let q = js::row([
                    ("op", text("leave")),
                    ("place", text(place)),
                    ("change", text(change)),
                    ("back", back.map(Into::into)),
                ]);
                app.memory.question(app, q)?;
            }
            Request::MemoryAuto(Alone { place, on, client, language }) => {
                let q = js::row([
                    ("op", Some("auto".into())),
                    ("place", place.as_deref().map(Into::into)),
                    ("on", Some((*on).into())),
                    ("client", client.map(|c| c.map_or(Value::Null, |c| c.name().into()))),
                    ("language", Some(language.as_str().into())),
                ]);
                app.memory.question(app, q)?;
                (*self.problem.lock(), *self.pause.lock()) = (None, 0.0);
                if *on {
                    self.begin(app, place.clone());
                }
            }
            Request::MemoryApply { place, change: Some(change), right } => {
                let q = json!({ "op": "apply", "place": place, "change": change, "right": right });
                return app.memory.make(app, q);
            }
            Request::MemoryApply { place, change: None, .. } => return self.safe(app, place),
            _ => return Err(fault!("invalidInput")),
        }
        Ok(Done::default())
    }
    fn stop(&self) {
        if let Some(now) = &*self.running.lock() {
            now.stop.now();
        }
    }
    /// The user has just turned it on, for one place or for all of them. When another look runs, this
    /// one comes right after it.
    fn begin(&self, app: &Arc<Service>, place: Option<String>) {
        let (app, start) = (app.clone(), Instant::now());
        let work = thread::spawn(move || {
            let tidy = &app.memory.tidy;
            let _turn = tidy.turn.lock();
            while tidy.running.lock().is_some() && !tidy.is_closed() {
                thread::sleep(NEXT);
            }
            tidy.tick(&app, place.as_deref());
        });
        let begins = || !work.is_finished() && self.running.lock().is_none();
        while begins() && start.elapsed() < BEGINS {
            thread::sleep(Duration::from_millis(10));
        }
    }
    /// The app is open, so it can look now and then.
    pub fn wake(&self, app: &Arc<Service>) {
        let (app, closed) = (Arc::downgrade(app), self.closed.clone());
        thread::spawn(move || {
            let mut after = FIRST_AFTER;
            loop {
                let mut end = closed.0.lock();
                closed.1.wait_while_for(&mut end, |end| !*end, after);
                if *end {
                    return;
                }
                drop(end);
                let Some(app) = app.upgrade() else { return };
                app.memory.tidy.tick(&app, None);
                after = EVERY;
            }
        });
    }
    pub fn close(&self) {
        *self.closed.0.lock() = true;
        self.closed.1.notify_all();
        self.stop();
        let start = Instant::now();
        while self.running.lock().is_some() && start.elapsed() < LAST {
            thread::sleep(Duration::from_millis(20));
        }
    }

    /// All changes of a place that need no second look. One that fails does not stop the others.
    fn safe(&self, app: &Service, place: &str) -> Res<Done> {
        let found = app.memory.question(app, json!({ "op": "tidy", "place": place }))?;
        let changes = found["places"][0]["changes"].as_array().cloned().unwrap_or_default();
        let mut changes: Vec<_> = changes.into_iter().filter(|c| c["safe"] == true).collect();
        // Memories that become one keep the search words of all.
        changes.sort_by_key(|c| c["kind"] != "words");
        let (mut tokens, mut id, mut problem) = (vec![], None, fault!("memoryGone"));
        for change in &changes {
            let q = json!({ "op": "apply", "place": place, "change": change["id"] });
            match app.memory.make(app, q) {
                Ok(done) => {
                    tokens.extend(done.token);
                    id = done.id;
                }
                Err(e) => problem = e,
            }
        }
        let Some(last) = tokens.last().cloned() else { return Err(problem) };
        let id = id.filter(|_| tokens.len() == 1);
        Ok(Done { id, token: Some(last), tokens: Some(tokens), ..Done::default() })
    }

    /// Has a client compare memories, and keeps what it proposes.
    fn look(&self, app: &Service, q: &Look, tasks: Option<Vec<Task>>) -> Res<Outcome> {
        let (auto, here) = (tasks.is_some(), app.programs()?);
        let stop = Stop::default();
        {
            let mut running = self.running.lock();
            if running.is_some() {
                return Err(fault!("memoryLooking"));
            }
            let own = tasks.iter().flatten().next().map(|task| task.client);
            let run = Run {
                id: None,
                place: q.place.map(str::to_owned),
                client: client(&here, q.client, own)?,
                auto,
                since: now(),
                step: 0,
                steps: 0,
                again: None,
            };
            *running = Some(Running { run, stop: stop.clone() });
        }
        // It is over also when something in it panics.
        let over = Over(self);
        let mut out = Outcome::default();
        let done = self.look_at_all(app, q, tasks, (&here, &stop), &mut out);
        drop(over);
        match done {
            Err(_) if stop.is_set() => out.stopped = true,
            done => done?,
        }
        Ok(out)
    }
    fn look_at_all(
        &self,
        app: &Service,
        q: &Look,
        tasks: Option<Vec<Task>>,
        (here, stop): (&Programs, &Stop),
        out: &mut Outcome,
    ) -> Res<()> {
        let auto = tasks.is_some();
        let tasks = match tasks {
            Some(tasks) => tasks,
            None => {
                let only = |on: bool| on.then(|| true.into());
                let q = js::row([
                    ("op", Some("look".into())),
                    ("place", q.place.map(Into::into)),
                    ("missed", only(q.missed)),
                    ("words", only(q.words)),
                ]);
                serde_json::from_value(app.memory.question(app, q)?)?
            }
        };
        if tasks.is_empty() {
            return Ok(());
        }
        let agents = app.pool.get()?.list()?;
        let named = |place: &str| agents.iter().find(|a| a.id == place);
        let about = q.place.filter(|place| named(place).is_some());
        app.follow("memoryLook", about, auto, |report| {
            // Questions for each of them. Two are usual, and the program knows better.
            let plan = Mutex::new(vec![2; tasks.len()]);
            let (mut answered, mut problem) = (false, None);
            // One without any answer about a place has mostly reached its limit, or nobody is signed
            // in. Until it answers, each of the next questions is asked only once.
            let mut silent: HashSet<Client> = HashSet::new();
            for (at, task) in tasks.iter().enumerate() {
                if stop.is_set() {
                    return Err(fault!("runStopped"));
                }
                let own = client(here, q.client, Some(task.client))?;
                let agent = named(&task.place);
                let say = |far: Far| {
                    let mut plan = plan.lock();
                    plan[at] = far.of;
                    let mut running = self.running.lock();
                    let Some(Running { run, .. }) = running.as_mut() else { return };
                    run.client = own;
                    run.id = far.run.map(str::to_owned).or(run.id.take());
                    run.again = Some(far.again).filter(|n| *n > 0);
                    (run.step, run.steps) =
                        (plan[..at].iter().sum::<usize>() + far.done, plan.iter().sum());
                    let mut now: Work = fields(json!({
                        "phase": "testing", "step": run.step, "steps": run.steps
                    }));
                    if let Some(a) = agent {
                        now.insert("agent".into(), a.name.clone().into());
                    }
                    report(now);
                };
                say(Far { of: 2, ..Far::default() });
                // A question about a folder without a project counts for the computer only.
                let who = agent.map_or(Who { id: "", root: &app.pool.dir }, Into::into);
                let (op, client, report) = ("memoryLook", own, Some(report));
                let about = About { op, client, who, auto, stop: stop.clone(), report };
                let tries = if silent.contains(&own) { 1 } else { TRIES };
                let think = Think { app, task, language: q.language, tries };
                match think.run(about, &say, out) {
                    Ok(()) => {
                        answered = true;
                        silent.remove(&own);
                    }
                    Err(e) if stop.is_set() => return Err(e),
                    // Whatever is wrong with these memories, the others get their turn.
                    Err(e) => {
                        if e.is("clientNoReply") {
                            silent.insert(own);
                        }
                        problem.get_or_insert(e);
                    }
                }
            }
            if stop.is_set() && out.missed > 0 {
                return Err(fault!("runStopped"));
            }
            // Only when nothing at all came of it, it has failed.
            problem.filter(|_| !answered).map_or(Ok(()), Err)
        })
    }

    /// What the app does by itself, only after the user has turned that on: in this place, or in any
    /// of them. The next look is not far, and the page tells about a problem with the memories
    /// themselves.
    pub(super) fn tick(&self, app: &Service, place: Option<&str>) {
        let free = self.running.lock().is_none() && now() >= *self.pause.lock();
        let is_on = || {
            let chosen = self.chosen(app);
            place.map_or_else(|| chosen.is_on_somewhere(), |place| chosen.is_on(place))
        };
        if free && !self.is_closed() && is_on() {
            let _ = self.by_itself(app, place);
        }
    }
    fn by_itself(&self, app: &Service, place: Option<&str>) -> Res<()> {
        let q = js::row([("op", Some("due".into())), ("place", place.map(Into::into))]);
        let Due { make, ask, language } = serde_json::from_value(app.memory.question(app, q)?)?;
        self.tell(self.make(app, make));
        if ask.is_empty() || self.running.lock().is_some() {
            return Ok(());
        }
        let place = ask[0].place.clone();
        let look = Look { place: Some(&place), language: &language, ..Look::default() };
        match self.look(app, &look, Some(ask)) {
            Ok(done) => {
                self.tell(self.make(app, done.make));
                *self.problem.lock() = None;
                if done.stopped {
                    *self.pause.lock() = now() + DAY;
                }
            }
            Err(e) => {
                *self.problem.lock() = Some((place.clone(), e.0));
                app.memory.question(app, json!({ "op": "missed" }))?;
            }
        }
        Ok(())
    }
    /// Makes these changes. For each one that worked, its place and how many memories have got better.
    fn make(&self, app: &Service, all: Vec<(String, String)>) -> Vec<(String, usize)> {
        let mut done = vec![];
        for (place, change) in all {
            let known = (place, change);
            if self.refused.lock().contains(&known) {
                continue;
            }
            let (place, change) = &known;
            // There can be many of them, and the user can turn it off meanwhile.
            if !self.chosen(app).is_on(place) {
                continue;
            }
            let q = json!({ "op": "apply", "place": place, "change": change, "auto": true });
            match app.memory.make(app, q) {
                Ok(made) => done.push((known.0, made.count.unwrap_or(1))),
                Err(_) => _ = self.refused.lock().insert(known),
            }
        }
        done
    }
    /// The user did not wait for this, so a message says it.
    fn tell(&self, done: Vec<(String, usize)>) {
        let count = done.iter().map(|(_, count)| count).sum();
        if let Some((first, _)) = done.first() {
            let place = Some(first.clone()).filter(|first| done.iter().all(|(x, _)| x == first));
            *self.tidied.lock() = Some(Tidied { at: now(), place, count });
        }
    }
}
struct Over<'a>(&'a Tidy);
impl Drop for Over<'_> {
    fn drop(&mut self) {
        *self.0.running.lock() = None;
    }
}
/// How far the questions about some memories are.
#[derive(Clone, Copy, Default)]
struct Far<'a> {
    /// Where they are shown.
    run: Option<&'a str>,
    /// So many are over, with an answer or without one, and so many there are.
    done: usize,
    of: usize,
    /// How often those that are open now have been asked before.
    again: usize,
}
type Say<'a> = &'a (dyn Fn(Far) + Sync);
/// The questions about some memories.
struct Think<'a> {
    app: &'a Service,
    task: &'a Task,
    language: &'a str,
    /// So often each question is asked at most.
    tries: usize,
}
/// What became of the questions so far.
#[derive(Default)]
struct Known {
    answers: Map<String, Value>,
    /// How often a question was asked in vain, and why the last time.
    vain: HashMap<String, (usize, Fault)>,
    /// These stay without an answer.
    skipped: Vec<String>,
    /// So many times somebody was asked.
    asked: usize,
}
impl Known {
    fn fail(&mut self, id: String, tries: usize, why: Fault) {
        let before = self.vain.get(&id).map_or(0, |(n, _)| *n);
        self.vain.insert(id, (before + tries, why));
    }
    fn tries(&self, q: &Question) -> usize {
        self.vain.get(&q.id).map_or(0, |(n, _)| *n)
    }
    fn done(&self) -> usize {
        self.answers.len() + self.skipped.len()
    }
}
impl Think<'_> {
    /// Asks until there are no more questions about them. Each place has a run of its own, so that
    /// it is seen in its own project. It only fails when there was no answer at all.
    fn run(&self, about: About, say: Say, out: &mut Outcome) -> Res<()> {
        let mut known = Known::default();
        let mut next = match self.next(&known)? {
            Next::Found(found) => {
                self.take(found, out);
                return Ok(());
            }
            next => next,
        };
        self.app.runs.run(about, |asks| loop {
            let (open, more) = match next {
                Next::Ask { requests, more } => (requests, more),
                Next::Found(found) => {
                    self.take(found, out);
                    let why = known.skipped.first().filter(|_| known.answers.is_empty());
                    let why = why.and_then(|id| known.vain.remove(id));
                    return why.map_or(Ok(()), |(_, e)| Err(e));
                }
            };
            for q in &open {
                // It has an answer, but one that nobody can read.
                if known.answers.remove(&q.id).is_some() {
                    known.fail(q.id.clone(), 1, fault!("tidyAnswer"));
                }
            }
            if asks.is_stopped() && known.answers.is_empty() {
                return Err(fault!("runStopped"));
            }
            // What was answered until somebody stops it is not lost.
            let is_over = |q: &Question| asks.is_stopped() || known.tries(q) >= self.tries;
            let (over, open): (Vec<_>, Vec<_>) = open.into_iter().partition(is_over);
            if over.is_empty() {
                let again = open.iter().map(|q| known.tries(q)).max().unwrap_or(0);
                asks.plan(known.asked + open.len() + more);
                let (done, of) = (known.done(), known.done() + open.len() + more);
                let far = Far { run: Some(&asks.id), done, of, again };
                say(far);
                self.pause(&open, &known, asks);
                self.ask(open, &mut known, asks, &|done| say(Far { done, ..far }));
            }
            known.skipped.extend(over.into_iter().map(|q| q.id));
            next = self.next(&known)?;
        })
    }
    fn take(&self, new: Found, out: &mut Outcome) {
        out.make.extend(new.make.into_iter().map(|id| (self.task.place.clone(), id)));
        out.found += new.found;
        out.missed += new.missed;
    }
    fn next(&self, known: &Known) -> Res<Next> {
        let mut q = fields(json!({
            "op": "think", "place": self.task.place, "client": self.task.client
        }));
        q.extend(self.task.rest.clone());
        q.extend(fields(json!({
            "language": self.language, "answers": known.answers, "skipped": known.skipped
        })));
        Ok(serde_json::from_value(self.app.memory.question(self.app, Value::Object(q))?)?)
    }
    /// Waits before a client that did not answer is asked again. One that has said something, only
    /// not in the right form, can be asked at once.
    fn pause(&self, open: &[Question], known: &Known, asks: &runs::Run) {
        let silent = open.iter().filter_map(|q| known.vain.get(&q.id));
        let silent = silent.filter(|(_, why)| why.is("clientNoReply")).map(|(n, _)| *n).max();
        let Some(pause) = silent.and_then(|n| PAUSES.get(n - 1)) else { return };
        let start = Instant::now();
        while start.elapsed() < *pause && !asks.is_stopped() {
            thread::sleep(Duration::from_millis(20));
        }
    }
    /// Asks each of these once. One without an answer does not end the others.
    fn ask(
        &self,
        open: Vec<Question>,
        known: &mut Known,
        asks: &runs::Run,
        done: &(dyn Fn(usize) + Sync),
    ) {
        let about = self.task.folder.as_deref();
        let bounds = runs::Question { about, most: LONGEST, wait: PATIENCE, stop: None };
        known.asked += open.len();
        let (open, known) = (Mutex::new(VecDeque::from(open)), Mutex::new(known));
        let lane = || {
            while !asks.is_stopped() {
                let Some(q) = open.lock().pop_front() else { return };
                let start = Instant::now();
                let answer = asks.ask(&q.prompt, &bounds);
                let mut known = known.lock();
                match answer {
                    Ok(text) => {
                        known.answers.insert(q.id, text.into());
                        done(known.done());
                    }
                    Err(why) => {
                        let tries = if why.is("clientNotFound") {
                            // Nobody is there, and that stays so.
                            TRIES
                        } else if start.elapsed() >= PATIENCE {
                            // It could take as long again, so there is only one more chance.
                            TRIES - 1
                        } else {
                            1
                        };
                        known.fail(q.id, tries, why);
                    }
                }
            }
        };
        thread::scope(|scope| (0..LANES).for_each(|_| _ = scope.spawn(lane)));
    }
}
