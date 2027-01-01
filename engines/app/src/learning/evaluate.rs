//! Has a client solve tasks without and with each skill. New ones that help are added, and own ones
//! that do not are stopped. It runs in the background process, for the user and for an agent that
//! learns by itself.
use super::{
    documents::{compatible_room, digest, judge, room, stop as take_away, updates, Became},
    runs::How,
    trial::{chance, try_skill},
};
use crate::{
    clients::{own, start::executable},
    contracts::limit,
    fault,
    fault::{Res, Text},
    helpers::{fields, Follow},
    home::World,
    programs::Stop,
    skills::{names, open, save_test, Named},
    store::Pool,
    types::{now, Agent, Client, Draft, Grow, Halted, Origin, Skill, SkillTest, Tests},
};
use fledgent_js as js;
use indexmap::IndexMap;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, value::RawValue};
use std::{
    collections::{HashMap, HashSet},
    sync::{
        mpsc::{channel, RecvTimeoutError},
        Arc,
    },
    thread,
    time::Duration,
};

const DAY: f64 = 86_400_000.0;
/// Skills that are tested at the same time. Each one keeps up to three questions open.
const LANES: usize = 2;
/// After a client could not answer, the agent waits before it asks by itself again.
const RETRY_AFTER: f64 = 3_600_000.0;
/// Two in a row mean that the client does not answer at all, for example because of its limit.
const MOST_MISSES: usize = 2;
const LOOK_EVERY: Duration = Duration::from_secs(1);

/// The client that answers when nobody chose one: the one of the agent, or another that is here.
pub fn test_client(world: &World, a: &Agent) -> Res<Client> {
    let mut all = [a.client].into_iter().chain(Client::ALL.iter().copied());
    let found = all.find(|c| executable(world, &a.root, *c, &a.root).is_ok());
    found.ok_or_else(|| fault!("testClientMissing"))
}
fn waited(since: Option<f64>) -> bool {
    now() - since.unwrap_or(0.0) >= RETRY_AFTER
}
/// `had` is a skill that the agent already uses.
#[derive(Clone)]
struct Job {
    skill: Skill,
    asked: bool,
    had: bool,
}
/// Skills by their text that the agent uses, although no client has tested them.
pub type Unproven = HashSet<String>;
fn learns(a: &Agent) -> bool {
    a.grow.as_ref().is_some_and(|g| g.documents == Some(true))
}
fn from_documents(a: &Agent) -> impl Iterator<Item = &Skill> {
    a.policy.skills().iter().filter(|s| s.origin == Origin::Resource)
}
/// Changes with every text that `unproven` has to look up.
pub fn texts_of(a: &Agent) -> String {
    if !learns(a) {
        return String::new();
    }
    from_documents(a).map(digest).collect::<Vec<_>>().join(",")
}
/// A skill from sessions always comes with its result, and one from a document may not. `kit` is
/// what `engines/skills` says about the skills of this agent.
pub fn unproven(a: &Agent, kit: Option<&RawValue>) -> Unproven {
    #[derive(serde::Deserialize)]
    struct Kit {
        skills: Vec<Known>,
    }
    #[derive(serde::Deserialize)]
    struct Known {
        name: String,
        scope: String,
        test: Option<serde::de::IgnoredAny>,
    }
    let kit = kit.and_then(|kit| serde_json::from_str::<Kit>(kit.get()).ok());
    let known: HashMap<String, bool> = kit
        .into_iter()
        .flat_map(|kit| kit.skills)
        .filter(|s| s.scope == "learned")
        .map(|s| (s.name, s.test.is_some()))
        .collect();
    from_documents(a).filter(|s| known.get(&s.name) == Some(&false)).map(digest).collect()
}
/// Tests that an agent may still start by itself today.
fn tests_left(a: &Agent) -> usize {
    let tests = a.grow.as_ref().and_then(|g| g.tests.as_ref());
    let used = tests.filter(|t| now() - t.at < DAY).map_or(0.0, |t| t.count);
    limit("ownDraftTests").saturating_sub(used as usize)
}
type Busy = IndexMap<String, (Job, Stop)>;
/// What is to be tested: first what the user sent, then what the agent takes by itself. New skills
/// come before the ones it already has.
fn plan(a: &Agent, busy: &Busy, open: &Unproven) -> Vec<Job> {
    let d = a.documents.as_ref();
    let all: &[Draft] = d.map(|d| &*d.drafts).unwrap_or_default();
    let free: Vec<&Draft> = all.iter().filter(|x| !busy.contains_key(&x.skill.name)).collect();
    let sent = d.and_then(|d| d.queue.as_ref()).map(|queue| &*queue.names).unwrap_or_default();
    let sent = sent.iter().filter_map(|name| free.iter().find(|x| x.skill.name == *name));
    let sent: Vec<&Draft> = sent.copied().collect();
    let job = |skill: &Skill, asked, had| Job { skill: skill.clone(), asked, had };
    let mut jobs: Vec<Job> = sent.iter().map(|x| job(&x.skill, true, false)).collect();
    if !learns(a) || !waited(d.and_then(|d| d.halted.as_ref()).map(|h| h.at)) {
        return jobs;
    }
    let is_sent = |x: &Draft| sent.iter().any(|s| s.skill.name == x.skill.name);
    let new = free.iter().filter(|x| x.test.is_none() && !is_sent(x) && waited(x.tried));
    let tried = a.grow.as_ref().and_then(|g| g.tried.as_ref());
    let old = from_documents(a).filter(|s| {
        let text = digest(s);
        open.contains(&text)
            && !busy.contains_key(&s.name)
            // A new text is about to take its place.
            && !all.iter().any(|x| x.skill.name == s.name && x.test.is_none())
            && waited(tried.and_then(|tried| tried.get(&text)).copied())
    });
    let own = new.map(|x| job(&x.skill, false, false)).chain(old.map(|s| job(s, false, true)));
    jobs.extend(own.take(tests_left(a)));
    jobs
}
fn available(a: &Agent, job: &Job) -> isize {
    if job.skill.auto == Some(true) || !job.asked {
        room(a).min(compatible_room(a))
    } else {
        compatible_room(a)
    }
}
/// The next skill with a place for it. The user gets an answer also when there is none.
fn next(a: &Agent, busy: &Busy, open: &Unproven) -> Option<Job> {
    let taken = busy.values().filter(|(job, _)| !updates(a, &job.skill.name)).count() as isize;
    let jobs = plan(a, busy, open);
    let fits = |j: &&Job| updates(a, &j.skill.name) || available(a, j) > taken;
    let last = || jobs.iter().find(|j| j.asked && busy.is_empty());
    jobs.iter().find(fits).or_else(last).cloned()
}
/// Whether the background process has a skill to test.
pub fn tests_due(a: &Agent, open: &Unproven) -> bool {
    next(a, &Busy::new(), open).is_some()
}

/// A change of the agent. It tells whether a skill has changed.
pub type Change<'a> = &'a mut dyn FnMut(&mut Agent) -> Res<bool>;
/// One question about a skill.
pub struct Query<'a> {
    pub agent: &'a Agent,
    pub client: Client,
    /// What the skill is called where the question is shown.
    pub about: &'a str,
    pub prompt: &'a str,
    /// Ends the test of this skill.
    pub stop: &'a Stop,
    /// How many questions there will probably be about all skills.
    pub of: usize,
}
/// Asks a client. Fails with `runStopped` when the user wants no more questions.
pub type Ask<'a> = &'a (dyn Fn(&Query) -> Res<String> + Sync);
/// What the tests need from the service.
pub struct Workshop<'a> {
    pub world: &'a World,
    pub pool: &'a Pool,
    pub open: &'a Mutex<Unproven>,
    pub ask: Ask<'a>,
    /// Changes the agent and brings its profile in line.
    pub change: &'a (dyn Fn(Change) -> Res<()> + Sync),
}
#[serde_with::skip_serializing_none]
#[derive(Serialize, Clone)]
struct Tested {
    name: String,
    label: String,
    file: Option<String>,
    /// `waiting`, `testing`, `added`, `same`, `kept`, `stopped` or `failed`
    state: &'static str,
    step: usize,
    steps: usize,
    before: Option<f64>,
    after: Option<f64>,
    problem: Option<Text>,
}
#[serde_with::skip_serializing_none]
#[derive(Serialize)]
struct Evaluation {
    from: &'static str,
    client: Client,
    /// The agent started it by itself.
    auto: bool,
    since: f64,
    /// The last sign of life.
    pulse: f64,
    items: Vec<Tested>,
    ended: Option<f64>,
}
fn item_of(s: &Skill, state: &'static str) -> Tested {
    let head = s
        .body
        .lines()
        .find_map(|line| Some(js::pattern!(r"^##\s+(.+)$").captures(line)?[1].to_owned()));
    Tested {
        name: s.name.clone(),
        label: head.unwrap_or_else(|| s.description.clone()),
        file: s.file.clone(),
        state,
        step: 0,
        steps: limit("callsPerTest"),
        before: None,
        after: None,
        problem: None,
    }
}
/// The agent waits before it asks for the same skill again.
fn fail(a: &mut Agent, job: &Job, problem: &Text) {
    let key = digest(&job.skill);
    if !job.had {
        let mut all = a.documents.iter_mut().flat_map(|d| &mut d.drafts);
        if let Some(draft) = all.find(|x| digest(&x.skill) == key) {
            (draft.problem, draft.tried) = (Some(problem.clone()), Some(now()));
        }
        return;
    }
    // Only the texts it still has. The list would grow for ever otherwise.
    let texts: HashSet<String> = from_documents(a).map(digest).collect();
    let grow = a.grow.get_or_insert_with(Grow::default);
    let tried = grow.tried.get_or_insert_with(IndexMap::new);
    tried.retain(|text, _| texts.contains(text));
    tried.insert(key, now());
}
/// These say nothing about whether the client answers.
const OF_SKILL: [&str; 3] = ["documentChanged", "documentInvalid", "skillLimit"];
/// These do not go away by asking again. A client can have more of its own.
const FINAL: [&str; 2] = ["testClientMissing", "clientNotFound"];

/// Everything that the lanes share. Whoever needs it and the database takes this first.
struct Shared {
    busy: Busy,
    run: Evaluation,
    over: bool,
    misses: usize,
    /// The version that this run has made. All its changes are one step back for the user.
    rev: Option<f64>,
    others: HashMap<Client, Arc<Vec<Named>>>,
    /// How the last test ended.
    how: How,
}
struct Work<'a> {
    app: &'a Workshop<'a>,
    id: &'a str,
    generation: &'a str,
    report: Follow<'a>,
    shared: Mutex<Shared>,
}
impl Shared {
    fn steps(&self) -> usize {
        self.run.items.iter().map(|i| i.steps).sum()
    }
    fn item(&mut self, name: &str) -> Option<&mut Tested> {
        self.run.items.iter_mut().find(|i| i.name == name)
    }
    fn forget(&mut self, name: &str) {
        self.run.items.retain(|i| i.name != name);
    }
    fn end(&mut self) {
        self.over = true;
        for (_, stop) in self.busy.values() {
            stop.now();
        }
    }
    /// Lists what comes next, and takes away what no longer does.
    fn list(&mut self, a: &Agent, open: &Unproven) {
        let jobs = plan(a, &self.busy, open);
        let comes = |i: &Tested| jobs.iter().any(|j| j.skill.name == i.name);
        self.run.items.retain(|i| !comes(i) && i.state != "waiting");
        self.run.items.extend(jobs.iter().map(|j| item_of(&j.skill, "waiting")));
    }
    /// Notes the result of a skill. One that helps is added, and one that does not is left out.
    fn record(&mut self, a: &mut Agent, job: &Job, done: &SkillTest) -> Res<bool> {
        let skills = |a: &Agent| a.policy.skills().iter().map(digest).collect::<Vec<_>>();
        let before = skills(a);
        let state = match job.had {
            true if take_away(a, &job.skill, done, self.rev) => "stopped",
            true => "kept",
            false => match judge(a, &job.skill, done, self.rev)? {
                Became::Gone => "gone",
                Became::Added => "added",
                Became::Same => "same",
            },
        };
        if let Some(d) = &mut a.documents {
            d.halted = None;
        }
        if state == "gone" {
            self.forget(&job.skill.name);
        } else if let Some(item) = self.item(&job.skill.name) {
            item.state = state;
            (item.before, item.after) = (Some(done.without), Some(done.with));
            let percent = |n: f64| format!("{}%", (n * 100.0 + 0.5).floor());
            let gain = format!("{} → {}", percent(done.without), percent(done.with));
            a.event("testSkill", &format!("{} · {gain}", item.label));
        }
        // Not the version: all changes of one run share it.
        let changed = skills(a) != before;
        if changed {
            self.rev = Some(a.rev);
        }
        Ok(changed)
    }
}
impl Work<'_> {
    fn save(&self, s: &mut Shared) -> Res<()> {
        s.run.pulse = now();
        self.app.pool.get()?.save_evaluation(self.id, &serde_json::to_value(&s.run)?)?;
        let step: usize = s.run.items.iter().map(|i| i.step).sum();
        let mut now = fields(json!({ "phase": "testing", "step": step, "steps": s.steps() }));
        if let Some(item) = s.run.items.iter().find(|i| i.state == "testing") {
            now.insert("agent".into(), item.label.clone().into());
        }
        (self.report)(now);
        Ok(())
    }
    fn agent(&self) -> Res<Agent> {
        self.app.pool.get()?.get(self.id)
    }
    /// The user can stop the tests, drop a skill or turn learning off at any time.
    fn look(&self) -> Res<()> {
        let mut s = self.shared.lock();
        if !self.app.pool.get()?.beat(self.id, self.generation)? {
            s.end();
            return Ok(());
        }
        let a = self.agent()?;
        for (job, stop) in s.busy.values() {
            let (d, name) = (a.documents.as_ref(), &job.skill.name);
            let queue = d.and_then(|d| d.queue.as_ref());
            let wanted =
                if job.asked { queue.is_some_and(|q| q.names.contains(name)) } else { learns(&a) };
            let text = digest(&job.skill);
            let there = match job.had {
                true => a.policy.skills().iter().any(|s| digest(s) == text),
                false => d.is_some_and(|d| d.drafts.iter().any(|x| digest(&x.skill) == text)),
            };
            if !wanted || !there {
                stop.now();
            }
        }
        self.save(&mut s)
    }
    /// Changes the agent, and takes the skill from the list of the user.
    fn settle(&self, name: &str, fun: Change) -> Res<()> {
        (self.app.change)(&mut |a| {
            let changed = fun(a)?;
            if let Some(d) = &mut a.documents {
                if let Some(queue) = &mut d.queue {
                    queue.names.retain(|n| n != name);
                    if queue.names.is_empty() {
                        d.queue = None;
                    }
                }
            }
            Ok(changed)
        })
    }
    fn test(&self, job: &Job, stop: &Stop) -> Res<()> {
        let (world, tested) = (self.app.world, &job.skill);
        let mut a = self.agent()?;
        if !updates(&a, &tested.name) && available(&a, job) <= 0 {
            if a.policy.skills().len() == limit("maxSkills021") && compatible_room(&a) == 0 {
                return Err(fault!("skillCompatibility"));
            }
            let most = if tested.auto == Some(true) { "maxOwnSkills" } else { "maxSkills" };
            return Err(fault!("skillLimit", most = limit(most)));
        }
        let queue = a.documents.as_ref().and_then(|d| d.queue.as_ref()).filter(|_| job.asked);
        let client = queue.map_or_else(|| test_client(world, &a), |queue| Ok(queue.client))?;
        executable(world, &a.root, client, &a.root)?;
        self.shared.lock().run.client = client;
        if !job.asked {
            (self.app.change)(&mut |a| {
                let grow = a.grow.get_or_insert_with(Grow::default);
                let today = grow.tests.take().filter(|t| now() - t.at < DAY);
                let today = today.map(|t| Tests { count: t.count + 1.0, ..t });
                grow.tests = Some(today.unwrap_or(Tests { at: now(), count: 1.0 }));
                Ok(false)
            })?;
        }
        let known = self.shared.lock().others.get(&client).cloned();
        let others = known.unwrap_or_else(|| {
            let others = Arc::new(names(world, &a, client).unwrap_or_default());
            self.shared.lock().others.insert(client, others.clone());
            others
        });
        a.policy.skills = Some(vec![tested.clone()]);
        let skill = open(world, &a, &tested.name)?;
        let label = item_of(tested, "testing").label;
        let answer = |prompt: &str| {
            let of = self.shared.lock().steps();
            (self.app.ask)(&Query { agent: &a, client, about: &label, prompt, stop, of })
        };
        let step = || {
            let mut s = self.shared.lock();
            if let Some(item) = s.item(&tested.name) {
                item.step += 1;
            }
            // A busy database only means that the page shows it a moment later.
            let _ = self.save(&mut s);
        };
        let result = try_skill(&skill, &others, &answer, &step, &chance)?;
        if stop.is_set() {
            return Ok(());
        }
        let done = SkillTest {
            at: now(),
            client,
            tasks: result.tasks,
            with: result.with,
            without: result.without,
            trigger: Some(result.trigger),
        };
        // Saved first: a later problem must not lose what was already paid for.
        save_test(world, &skill.hash, &done)?;
        self.app.open.lock().remove(&digest(tested));
        let mut s = self.shared.lock();
        self.settle(&tested.name, &mut |a| s.record(a, job, &done))?;
        // The next look must not take it for one that the user has removed.
        s.busy.shift_remove(&tested.name);
        (s.misses, s.how) = (0, How::Done);
        Ok(())
    }
    /// Takes the next skill, and notes that it is being tested.
    fn begin(&self) -> Res<Option<(Job, Stop)>> {
        let mut s = self.shared.lock();
        if s.over {
            return Ok(None);
        }
        let (a, open) = (self.agent()?, self.app.open.lock().clone());
        let Some(job) = next(&a, &s.busy, &open) else { return Ok(None) };
        let (stop, name) = (Stop::default(), job.skill.name.clone());
        s.busy.insert(name.clone(), (job.clone(), stop.clone()));
        s.list(&a, &open);
        // Finished ones first, then what is being tested, then what waits.
        s.forget(&name);
        let at = s.run.items.iter().position(|i| i.state == "waiting");
        let at = at.unwrap_or(s.run.items.len());
        s.run.items.insert(at, item_of(&job.skill, "testing"));
        self.save(&mut s)?;
        Ok(Some((job, stop)))
    }
    fn lane(&self) -> Res<()> {
        while let Some((job, stop)) = self.begin()? {
            let done = self.test(&job, &stop);
            let name = &job.skill.name;
            let mut s = self.shared.lock();
            if done.as_ref().is_err_and(|e| e.is("runStopped")) {
                s.end();
            }
            if stop.is_set() {
                s.forget(name);
                s.how = How::Stopped;
            } else if let Err(e) = done {
                s.how = How::Failed;
                let problem = e.0;
                let code = problem.code().unwrap_or_default();
                s.misses += usize::from(!OF_SKILL.contains(&code));
                let last = FINAL.iter().chain(own(s.run.client).lasting());
                let halt = last.into_iter().any(|x| *x == code) || s.misses >= MOST_MISSES;
                self.settle(name, &mut |a| {
                    fail(a, &job, &problem);
                    if let Some(d) = a.documents.as_mut().filter(|_| halt) {
                        d.halted = Some(Halted { at: now(), problem: problem.clone() });
                        d.queue = None;
                    }
                    Ok(false)
                })?;
                if let Some(item) = s.item(name) {
                    (item.state, item.problem) = ("failed", Some(problem));
                }
                if halt {
                    s.end();
                }
            }
            s.busy.shift_remove(name);
            let open = self.app.open.lock().clone();
            s.list(&self.agent()?, &open);
            self.save(&mut s)?;
        }
        Ok(())
    }
}
/// Tells how the last test ended.
pub fn evaluate(app: &Workshop, id: &str, generation: &str, report: Follow) -> Res<How> {
    let first = app.pool.get()?.get(id)?;
    let queue = first.documents.as_ref().and_then(|d| d.queue.as_ref());
    let run = Evaluation {
        from: "documents",
        client: queue.map_or(first.client, |queue| queue.client),
        auto: queue.is_none_or(|queue| queue.names.is_empty()),
        since: now(),
        pulse: now(),
        items: vec![],
        ended: None,
    };
    let shared = Shared {
        busy: Busy::new(),
        run,
        over: false,
        misses: 0,
        rev: None,
        others: HashMap::new(),
        how: How::Done,
    };
    let work = Work { app, id, generation, report, shared: Mutex::new(shared) };
    let done = thread::scope(|threads| {
        let (end, ended) = channel::<()>();
        let work = &work;
        threads.spawn(move || {
            // The database can be busy. The next look is a second away.
            while ended.recv_timeout(LOOK_EVERY) == Err(RecvTimeoutError::Timeout) {
                let _ = work.look();
            }
        });
        let lanes: Vec<_> = (0..LANES).map(|_| threads.spawn(|| work.lane())).collect();
        let done = lanes.into_iter().map(|lane| lane.join().expect("a lane ends by itself"));
        let done: Vec<Res<()>> = done.collect();
        drop(end);
        done.into_iter().collect::<Res<()>>()
    });
    let mut s = work.shared.lock();
    s.end();
    s.run.items.retain(|i| i.state != "waiting" && i.state != "testing");
    s.run.ended = Some(now());
    work.save(&mut s)?;
    done.map(|()| s.how)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        agent::create,
        fault,
        testing::{answers, stand_in, Desk},
        types::{Documents, Queue},
    };
    use std::sync::atomic::{AtomicUsize, Ordering};

    fn skill(name: &str, body: &str) -> Skill {
        let all = json!({
            "name": name, "description": "Makes tea", "body": format!("## Tea {name}\n- {body}"),
            "source_trajectories": ["a.md#L1"], "origin": "resource", "auto": true
        });
        serde_json::from_value(all).unwrap()
    }
    fn draft(skill: Skill) -> Draft {
        Draft { skill, test: None, problem: None, tried: None }
    }
    struct Shop {
        world: World,
        pool: Pool,
        open: Mutex<Unproven>,
        id: String,
        _desk: Desk,
    }
    /// An agent that learns by itself. It has one skill, and three wait for a test.
    fn shop(name: &str) -> Shop {
        let desk = Desk::new(name);
        let end = std::env::consts::EXE_SUFFIX;
        stand_in(&desk.at(&format!("bin/claude{end}")));
        stand_in(&desk.at(&format!("app/fledgent-skills{end}")));
        std::fs::create_dir_all(desk.at("project")).unwrap();
        let vars = [("PATH".to_owned(), desk.at("bin"))];
        let world = World::new(desk.0.clone(), vars).unwrap();
        let mut a = create(&desk.at("project"), "demo", Client::Claude).unwrap();
        let has = skill("has", "Wait a day.");
        a.policy.skills = Some(vec![has.clone()]);
        a.grow = Some(Grow { documents: Some(true), ..Grow::default() });
        let drafts =
            [("one", "Use hot water."), ("two", "Drink it."), ("three", "Boil hot water.")];
        a.documents = Some(Documents {
            drafts: drafts.map(|(name, body)| draft(skill(name, body))).to_vec(),
            ..Documents::default()
        });
        let pool = Pool::open(&world).unwrap();
        {
            let store = pool.get().unwrap();
            store.add(&a).unwrap();
            store.lease(&a.id, "g").unwrap();
        }
        let open = Mutex::new([digest(&has)].into());
        Shop { world, pool, open, id: a.id, _desk: desk }
    }
    impl Shop {
        fn agent(&self) -> Agent {
            self.pool.get().unwrap().get(&self.id).unwrap()
        }
        fn change(&self, fun: Change) -> Res<()> {
            self.pool.get()?.commit(&self.id, fun).map(|_| ())
        }
        fn run(&self, ask: Ask) -> serde_json::Value {
            let change = |fun: Change| self.change(fun);
            let (world, pool, open) = (&self.world, &self.pool, &self.open);
            let app = Workshop { world, pool, open, ask, change: &change };
            evaluate(&app, &self.id, "g", &|_| ()).unwrap();
            self.pool.get().unwrap().evaluation(&self.id).unwrap()["documents"].clone()
        }
    }
    fn states(run: &serde_json::Value) -> Vec<(&str, &str)> {
        let items = run["items"].as_array().unwrap().iter();
        let mut all: Vec<_> =
            items.map(|i| (i["name"].as_str().unwrap(), i["state"].as_str().unwrap())).collect();
        all.sort_unstable();
        all
    }
    #[test]
    fn what_helps_is_added_and_the_rest_is_not() {
        let shop = shop("tests");
        assert!(tests_due(&shop.agent(), &shop.open.lock()));
        let asked = Mutex::new(vec![]);
        let run = shop.run(&|q| {
            asked.lock().push((q.about.to_owned(), q.of));
            answers(q.prompt)
        });
        let wanted = [("has", "stopped"), ("one", "added"), ("three", "added"), ("two", "same")];
        assert_eq!(states(&run), wanted);
        assert_eq!((&run["auto"], run["ended"].is_number()), (&json!(true), true));
        // Each question says what it is about, and how many there will be.
        let asked = asked.into_inner();
        let of = |about: &str| asked.iter().filter(|(name, _)| name == about).count();
        assert_eq!((of("Tea one"), of("Tea has")), (limit("callsPerTest"), limit("callsPerTest")));
        assert!(asked.iter().all(|(_, of)| *of == 4 * limit("callsPerTest")), "{asked:?}");
        let a = shop.agent();
        let mut names: Vec<_> = a.policy.skills().iter().map(|s| &*s.name).collect();
        names.sort_unstable();
        assert_eq!(names, ["one", "three"]);
        let left = a.documents.as_ref().unwrap().drafts.iter();
        let mut left: Vec<_> = left.map(|d| (&*d.skill.name, d.test.is_some())).collect();
        left.sort_unstable();
        assert_eq!(left, [("has", true), ("two", true)]);
        assert_eq!(a.grow.as_ref().unwrap().tests.as_ref().unwrap().count, 4.0);
        // All changes of one run are one step back for the user.
        let store = shop.pool.get().unwrap();
        assert_eq!(a.rev, 1.0);
        let (back, ()) = store.commit(&a.id, |x| store.rollback(x)).unwrap();
        assert!(!store.can_undo(&back).unwrap());
        assert_eq!(back.policy.skills()[0].name, "has");
        assert!(!tests_due(&a, &shop.open.lock()));
    }
    #[test]
    fn a_client_that_does_not_answer_ends_the_run() {
        let shop = shop("silent");
        let asked = AtomicUsize::new(0);
        let run = shop.run(&|q| {
            asked.fetch_add(1, Ordering::Relaxed);
            Err(fault!("clientNoReply", client = q.client.name()))
        });
        // The first lane can have asked once more before the second one gets no answer.
        let asked = asked.into_inner();
        assert!((MOST_MISSES..=MOST_MISSES + 1).contains(&asked), "{asked}");
        // Which two these are depends on which lane is faster. The third one is only stopped.
        let failed = states(&run);
        assert_eq!(failed.len(), MOST_MISSES, "{failed:?}");
        assert!(failed.iter().all(|(_, state)| *state == "failed"), "{failed:?}");
        let a = shop.agent();
        let d = a.documents.as_ref().unwrap();
        assert_eq!(d.halted.as_ref().unwrap().problem.code(), Some("clientNoReply"));
        for d in &d.drafts {
            let of_these = failed.iter().any(|(name, _)| *name == d.skill.name);
            assert_eq!(
                (d.problem.is_some(), d.tried.is_some()),
                (of_these, of_these),
                "{}",
                d.skill.name
            );
        }
        assert_eq!((d.drafts.len(), a.policy.skills().len(), a.rev), (3, 1, 0.0));
        // It asks again after an hour, and at once when the user wants it.
        assert!(!tests_due(&a, &shop.open.lock()));
        shop.change(&mut |a| {
            let queue = Queue { names: vec!["three".into()], client: Client::Claude };
            a.documents.as_mut().unwrap().queue = Some(queue);
            Ok(false)
        })
        .unwrap();
        let run = shop.run(&|q| answers(q.prompt));
        assert!(run["auto"] == false && states(&run).contains(&("three", "added")));
        let a = shop.agent();
        let d = a.documents.as_ref().unwrap();
        assert!(d.queue.is_none() && d.halted.is_none());
    }
    #[test]
    fn a_look_right_after_a_result_does_not_drop_it() {
        let shop = shop("right-after");
        let change = |fun: Change| shop.change(fun);
        let (world, pool, open) = (&shop.world, &shop.pool, &shop.open);
        let ask = |q: &Query| answers(q.prompt);
        let app = Workshop { world, pool, open, ask: &ask, change: &change };
        let run = Evaluation {
            from: "documents",
            client: Client::Claude,
            auto: true,
            since: now(),
            pulse: now(),
            items: vec![],
            ended: None,
        };
        let shared = Shared {
            busy: Busy::new(),
            run,
            over: false,
            misses: 0,
            rev: None,
            others: HashMap::new(),
            how: How::Done,
        };
        let report = &|_| ();
        let work =
            Work { app: &app, id: &shop.id, generation: "g", report, shared: Mutex::new(shared) };
        // The one that helps leaves the drafts, and the one of its own that does not leaves the agent.
        while let Some((job, stop)) = work.begin().unwrap() {
            work.test(&job, &stop).unwrap();
            work.look().unwrap();
            assert!(!stop.is_set(), "{}", job.skill.name);
        }
        assert_eq!(work.shared.lock().run.items.len(), 4);
    }
    #[test]
    fn the_user_can_stop_it() {
        let shop = shop("stopped");
        let run = shop.run(&|q| {
            shop.change(&mut |a| {
                a.grow = None;
                Ok(false)
            })?;
            while !q.stop.is_set() {
                thread::sleep(Duration::from_millis(20));
            }
            Err(fault!("clientNoReply", client = "Claude"))
        });
        assert_eq!(states(&run), []);
        let a = shop.agent();
        assert!(a.documents.unwrap().drafts.iter().all(|d| d.tried.is_none()));
    }
    #[test]
    fn no_question_comes_after_the_user_has_stopped_their_run() {
        let shop = shop("no-more");
        let asked = AtomicUsize::new(0);
        let run = shop.run(&|q| {
            // The other test hears of it in the middle of its question.
            if asked.fetch_add(1, Ordering::Relaxed) == 0 {
                while !q.stop.is_set() {
                    thread::sleep(Duration::from_millis(20));
                }
                return Err(fault!("clientNoReply", client = "Claude"));
            }
            Err(fault!("runStopped"))
        });
        assert_eq!((states(&run), asked.into_inner()), (vec![], 2));
        // It says nothing about the skills.
        let d = shop.agent().documents.unwrap();
        assert!(d.halted.is_none() && d.drafts.iter().all(|d| d.problem.is_none()));
    }
    #[test]
    fn no_place_is_told_only_to_the_user() {
        let mut a = shop("full").agent();
        let all = (0..limit("maxOwnSkills")).map(|i| skill(&format!("s{i}"), "x")).collect();
        a.policy.skills = Some(all);
        assert!(!tests_due(&a, &Unproven::new()));
        let queue = Queue { names: vec!["two".into()], client: Client::Codex };
        a.documents.as_mut().unwrap().queue = Some(queue);
        assert!(tests_due(&a, &Unproven::new()));
        let busy =
            [("x".into(), (plan(&a, &Busy::new(), &Unproven::new())[0].clone(), Stop::default()))];
        assert!(next(&a, &busy.into(), &Unproven::new()).is_none());
    }
    #[test]
    fn only_a_missing_result_is_open() {
        let shop = shop("open");
        let a = shop.agent();
        let kit = |test: &str| {
            let raw = format!(r#"{{"skills":[{{"name":"has","scope":"learned"{test}}}]}}"#);
            serde_json::value::to_raw_value(&js::parse(&raw).unwrap()).unwrap()
        };
        assert_eq!(unproven(&a, Some(&kit(""))), *shop.open.lock());
        assert!(unproven(&a, Some(&kit(r#","test":{"at":1}"#))).is_empty());
        assert!(unproven(&a, None).is_empty());
        assert_eq!(texts_of(&a), digest(&a.policy.skills()[0]));
    }
}
