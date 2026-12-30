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
    fault::{Res, Text},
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
struct Look<'a> {
    place: Option<&'a str>,
    client: Option<Client>,
    language: &'a str,
}
/// Memories that are compared with each other, and who has written most of them.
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
/// What has to be asked now, or how much came of all answers and what can be done right away.
#[derive(Deserialize)]
#[serde(untagged)]
enum Next {
    Ask { requests: VecDeque<Question>, more: usize },
    Found { found: usize, make: Vec<String> },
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
        let counted = run.as_ref().map(|run| (&run.id, run.since, run.step, run.steps));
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
            Request::MemoryLook { place, client, language } => {
                let look = Look { place: place.as_deref(), client: *client, language };
                let Outcome { found, make, stopped } = self.look(app, &look, None)?;
                let wanted = make.len();
                let made = self.make(app, make).len();
                // What did not work by itself waits for the user, too.
                let found = Some(found + wanted - made);
                let (made, stopped) = (Some(made).filter(|n| *n > 0), stopped.then_some(true));
                return Ok(Done { found, made, stopped, ..Done::default() });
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
        let (mut tokens, mut id, mut problem) = (vec![], None, fault!("memoryGone"));
        for change in changes.iter().filter(|c| c["safe"] == true) {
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
                let place = q.place.map(Into::into);
                let q = js::row([("op", Some("look".into())), ("place", place)]);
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
            for (at, task) in tasks.iter().enumerate() {
                if stop.is_set() {
                    return Err(fault!("runStopped"));
                }
                let own = client(here, q.client, Some(task.client))?;
                let agent = named(&task.place);
                let say = |change: &dyn Fn(&mut Run), count: Option<usize>| {
                    let mut plan = plan.lock();
                    if let Some(count) = count {
                        plan[at] = count;
                    }
                    let mut running = self.running.lock();
                    let Some(Running { run, .. }) = running.as_mut() else { return };
                    change(run);
                    run.steps = plan.iter().sum();
                    let mut now: Work = fields(json!({
                        "phase": "testing", "step": run.step, "steps": run.steps
                    }));
                    if let Some(a) = agent {
                        now.insert("agent".into(), a.name.clone().into());
                    }
                    report(now);
                };
                say(&|run| run.client = own, None);
                // A question about a folder without a project counts for the computer only.
                let who = agent.map_or(Who { id: "", root: &app.pool.dir }, Into::into);
                let (client, stop) = (own, stop.clone());
                let about =
                    About { op: "memoryLook", client, who, auto, stop, report: Some(report) };
                let think = Think { app, task, language: q.language };
                let (found, make) = think.run(about, &say)?;
                out.make.extend(make.into_iter().map(|id| (task.place.clone(), id)));
                out.found += found;
            }
            Ok(())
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
        let look = Look { place: Some(&place), client: None, language: &language };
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
    /// Makes these changes, and returns the place of each one that worked.
    fn make(&self, app: &Service, all: Vec<(String, String)>) -> Vec<String> {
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
                Ok(_) => done.push(known.0),
                Err(_) => _ = self.refused.lock().insert(known),
            }
        }
        done
    }
    /// The user did not wait for this, so a message says it.
    fn tell(&self, mut done: Vec<String>) {
        let count = done.len();
        if count > 0 {
            let place = Some(done.swap_remove(0)).filter(|first| done.iter().all(|x| x == first));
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
/// Tells how far it is: what has changed, and how many questions there are for these memories.
type Say<'a> = &'a (dyn Fn(&dyn Fn(&mut Run), Option<usize>) + Sync);
/// Some memories that are compared with each other.
struct Think<'a> {
    app: &'a Service,
    task: &'a Task,
    language: &'a str,
}
impl Think<'_> {
    /// Asks until there are no more questions about them. Each place has a run of its own, so that
    /// it is seen in its own project.
    fn run(&self, about: About, say: Say) -> Res<(usize, Vec<String>)> {
        let mut answers = Map::new();
        let (mut open, mut more) = match self.next(&answers)? {
            Next::Found { found, make } => return Ok((found, make)),
            Next::Ask { requests, more } => (requests, more),
        };
        self.app.runs.run(about, |asks| loop {
            let count = answers.len() + open.len() + more;
            asks.plan(count);
            say(&|run| run.id = Some(asks.id.clone()), Some(count));
            answers.extend(answers_to(open, asks, self.task.folder.as_deref(), say)?);
            (open, more) = match self.next(&answers)? {
                Next::Found { found, make } => return Ok((found, make)),
                Next::Ask { requests, more } => (requests, more),
            };
        })
    }
    fn next(&self, answers: &Map<String, Value>) -> Res<Next> {
        let mut q = fields(json!({
            "op": "think", "place": self.task.place, "client": self.task.client
        }));
        q.extend(self.task.rest.clone());
        q.extend(fields(json!({ "language": self.language, "answers": answers })));
        Ok(serde_json::from_value(self.app.memory.question(self.app, Value::Object(q))?)?)
    }
}
/// One question without an answer makes the others useless, so they end as well.
fn answers_to(
    open: VecDeque<Question>,
    asks: &runs::Run,
    about: Option<&str>,
    say: Say,
) -> Res<Map<String, Value>> {
    let (open, answers) = (Mutex::new(open), Mutex::new(Map::new()));
    let (failed, end) = (Mutex::new(None), Stop::default());
    let bounds = runs::Question { about, most: LONGEST, wait: PATIENCE, stop: Some(&end) };
    let lane = || {
        while !end.is_set() {
            let Some(q) = open.lock().pop_front() else { return };
            match asks.ask(&q.prompt, &bounds) {
                Ok(text) => {
                    answers.lock().insert(q.id, text.into());
                    say(&|run| run.step += 1, None);
                }
                Err(e) => {
                    failed.lock().get_or_insert(e);
                    end.now();
                }
            }
        }
    };
    thread::scope(|scope| (0..LANES).for_each(|_| _ = scope.spawn(lane)));
    failed.into_inner().map_or_else(|| Ok(answers.into_inner()), Err)
}
