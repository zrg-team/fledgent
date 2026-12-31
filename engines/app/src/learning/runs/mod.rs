//! Work that Fledgent gives to a client itself. Each question and each answer is written into the
//! file of its run, one line for each. `engines/live` reads it, and so the run is in Terminals and
//! on the page of its project from its first second on. Nothing else may ask a client, so nothing
//! else can reach `replay`.
mod replay;

use crate::{
    fault,
    fault::Res,
    helpers::{fields, Follow},
    history::live::Ran,
    home::{private, random, there, World},
    paths::join,
    places::asked,
    programs::Stop,
    types::{now, Client},
};
use fledgent_js as js;
use parking_lot::Mutex;
pub use replay::Who;
use replay::{replay, Bounds};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    cell::Cell,
    collections::HashMap,
    fs::{self, OpenOptions},
    io::{self, BufRead, BufReader, ErrorKind, Write},
    sync::{
        atomic::{AtomicUsize, Ordering},
        mpsc::{channel, RecvTimeoutError, Sender},
        Arc,
    },
    thread,
    time::{Duration, Instant, SystemTime},
};

/// So often a run looks whether another window wants it to end.
const LOOK_EVERY: Duration = Duration::from_secs(1);
/// An ended run can be read for this long, unless a newer one has taken its place before.
const SHELF: f64 = 7.0 * 86_400_000.0;
/// Ending the client takes a moment. Whoever pressed Stop then sees that it has worked.
const PATIENCE: Duration = Duration::from_secs(2);

/// How a run ends. It has always been stopped when somebody wanted that.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum How {
    Done,
    Failed,
    Stopped,
}
/// What a run is for.
pub struct About<'a> {
    pub op: &'static str,
    pub client: Client,
    /// Without an ID it belongs to the whole computer.
    pub who: Who<'a>,
    /// Nobody asked for it just now.
    pub auto: bool,
    /// Ends it from somewhere else, just as the user can.
    pub stop: Stop,
    pub report: Option<Follow<'a>>,
}
/// What a question may cost, and what it is about.
#[derive(Clone, Copy)]
pub struct Question<'a> {
    /// A name for it, such as the skill that it tests.
    pub about: Option<&'a str>,
    /// The longest answer that is fine.
    pub most: usize,
    /// How long it may take.
    pub wait: Duration,
    /// Ends this question early, and not the whole run.
    pub stop: Option<&'a Stop>,
}
impl Question<'_> {
    pub fn new(most: usize) -> Self {
        Question { about: None, most, wait: Duration::from_secs(180), stop: None }
    }
}

/// The file of a run that goes on here.
struct Record {
    file: String,
    stop: Stop,
    /// So long is the file by what is written here. More comes from somebody who wants the run to
    /// end. None when it has ended.
    size: Mutex<Option<u64>>,
}
impl Record {
    /// One line in one go, so that others can read and write at the same time.
    fn write(&self, size: &mut u64, line: Value, new: bool) -> io::Result<()> {
        let mut all = fields(json!({ "at": now() as u64 }));
        all.extend(fields(line));
        let text = js::text(&all) + "\n";
        let mut file = OpenOptions::new().append(true).create_new(new).open(&self.file)?;
        file.write_all(text.as_bytes())?;
        *size += text.len() as u64;
        Ok(())
    }
    /// A full disk must not end work that the user has paid for.
    fn note(&self, line: Value) {
        self.put(&mut self.size.lock(), line);
    }
    fn put(&self, size: &mut Option<u64>, line: Value) {
        let Some(size) = size else { return };
        if self.write(size, line, false).is_err() {
            *size = fs::metadata(&self.file).map_or(*size, |found| found.len().max(*size));
        }
    }
    /// Another window says that it wants the run to end, or it has removed the run.
    fn look(&self) {
        // Nothing is written here meanwhile, which would look like a word of somebody else.
        let size = self.size.lock();
        match fs::metadata(&self.file) {
            _ if size.is_none() => {}
            Ok(found) if Some(found.len()) > *size => self.stop.now(),
            Err(e) if e.kind() == ErrorKind::NotFound => self.stop.now(),
            // The next look is a second away.
            _ => {}
        }
    }
    fn end(&self, how: How) {
        let how = if self.stop.is_set() { How::Stopped } else { how };
        let mut size = self.size.lock();
        self.put(&mut size, json!({ "kind": "end", "how": how }));
        *size = None;
    }
}

/// The runs that go on here, by their ID.
#[derive(Default)]
struct Own {
    all: HashMap<String, Arc<Record>>,
    closed: bool,
}
pub struct Run {
    pub id: String,
    team: bool,
    world: Arc<World>,
    client: Client,
    agent: String,
    root: String,
    record: Arc<Record>,
    asked: AtomicUsize,
    /// How many questions there will probably be.
    of: AtomicUsize,
    own: Arc<Mutex<Own>>,
    /// The looks at the file end with this.
    _looks: Sender<()>,
}
impl Run {
    pub fn is_stopped(&self) -> bool {
        self.record.stop.is_set()
    }
    /// Says how many questions there will probably be.
    pub fn plan(&self, of: usize) {
        if self.of.swap(of, Ordering::Relaxed) != of {
            self.record.note(json!({ "kind": "plan", "of": of }));
        }
    }
    pub fn ask(&self, prompt: &str, q: &Question) -> Res<String> {
        if self.is_stopped() {
            return Err(fault!("runStopped"));
        }
        if q.stop.is_some_and(Stop::is_set) {
            return Err(fault!("clientNoReply", client = self.client.name()));
        }
        let id: Value = (self.asked.fetch_add(1, Ordering::Relaxed) + 1).to_string().into();
        let note = |kind: &str, text: Option<&str>, pid: Option<u32>, about: Option<&str>| {
            self.record.note(js::row([
                ("kind", Some(kind.into())),
                ("id", Some(id.clone())),
                ("pid", pid.map(Into::into)),
                ("about", about.map(Into::into)),
                ("text", text.map(Into::into)),
            ]));
        };
        let (told, words) = (Cell::new(false), Cell::new(String::new()));
        let tell = |pid: Option<u32>| {
            told.set(true);
            note("ask", Some(prompt), pid, q.about);
        };
        let stops: Vec<&Stop> = [&self.record.stop].into_iter().chain(q.stop).collect();
        let bounds = Bounds {
            team: self.team,
            most: q.most,
            wait: q.wait,
            stops: &stops,
            started: &|pid| tell(Some(pid)),
            refused: &|text| words.set(text),
        };
        let who = Who { id: &self.agent, root: &self.root };
        let answer = replay(&self.world, who, self.client, prompt, &bounds);
        if let Ok(text) = &answer {
            note("say", Some(text), None, None);
            return answer;
        }
        // The client could not even start.
        if !told.get() {
            tell(None);
        }
        // When the whole run was stopped, that is said once and not for each question.
        if self.is_stopped() {
            return Err(fault!("runStopped"));
        }
        note("fail", Some(&*words.take()).filter(|words| !words.is_empty()), None, None);
        answer
    }
    pub fn end(&self, how: How) {
        self.record.end(how);
        let mut own = self.own.lock();
        if own.all.get(&self.id).is_some_and(|r| Arc::ptr_eq(r, &self.record)) {
            own.all.remove(&self.id);
        }
    }
}
impl Drop for Run {
    /// Whatever came in between, nobody waits for its answers any more.
    fn drop(&mut self) {
        self.end(How::Failed);
    }
}

fn is_id(id: &str) -> bool {
    id.len() == 16 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}
/// Splits runs into those that stay and those that go. Of the same work for the same project, only
/// the last run is worth reading again. The oldest is first.
fn sort_out(all: Vec<Ran>, now: f64) -> (Vec<Ran>, Vec<Ran>) {
    let kind = |run: &Ran| (run.op.clone(), run.agent.clone(), run.client);
    let last: HashMap<_, _> = all.iter().map(|run| (kind(run), run.id.clone())).collect();
    all.into_iter().partition(|run| match &run.ended {
        Some(_) if run.op == "teamAsk" => true,
        Some(ended) => last.get(&kind(run)) == Some(&run.id) && now - ended.at < SHELF,
        None => true,
    })
}
/// The runs that Fledgent starts itself, here and in its other programs.
pub struct Runs {
    world: Arc<World>,
    own: Arc<Mutex<Own>>,
    /// The last answer, and what the folder was like then. A new file in it changes its time.
    known: Mutex<Option<(SystemTime, Vec<Ran>)>>,
}
impl Runs {
    pub fn new(world: &Arc<World>) -> Self {
        Runs { world: world.clone(), own: Arc::default(), known: Mutex::default() }
    }
    /// Gives a client work, and notes how it ended. Fails with `runStopped` when it was stopped.
    pub fn run<T>(&self, about: About, work: impl FnOnce(&Run) -> Res<T>) -> Res<T> {
        let run = self.begin(about)?;
        let done = work(&run);
        let stopped = run.is_stopped();
        run.end(if done.is_ok() { How::Done } else { How::Failed });
        done.map_err(|e| if stopped { fault!("runStopped") } else { e })
    }
    /// The same for work that does not fit into one function. It says itself how it ended.
    pub fn begin(&self, about: About) -> Res<Run> {
        self.begin_with(about, None)
    }
    pub fn begin_with(&self, about: About, team: Option<Value>) -> Res<Run> {
        let About { op, client, who, auto, stop, report } = about;
        self.sweep();
        let (id, dir) = (random(8), asked(&self.world));
        fs::create_dir_all(&dir)?;
        private(&dir, 0o700)?;
        let record = Arc::new(Record { file: self.at(&id), stop, size: Mutex::default() });
        // Without this line nobody would see the run. So it does not begin when that is impossible.
        let mut size = 0;
        let agent = Some(who.id).filter(|id| !id.is_empty());
        let mut first = json!({
            "kind": "run", "id": id, "op": op, "agent": agent, "root": who.root,
            "client": client, "auto": auto, "pid": std::process::id()
        });
        if let Some(team) = team {
            first["team"] = team;
        }
        record.write(&mut size, first, true)?;
        *self.known.lock() = None;
        private(&record.file, 0o600)?;
        *record.size.lock() = Some(size);
        let (looks, ended) = channel();
        let seen = record.clone();
        thread::Builder::new().stack_size(128 << 10).spawn(move || {
            while ended.recv_timeout(LOOK_EVERY) == Err(RecvTimeoutError::Timeout) {
                seen.look();
            }
        })?;
        {
            let mut own = self.own.lock();
            if own.closed {
                record.stop.now();
            }
            own.all.insert(id.clone(), record.clone());
        }
        if let Some(report) = report {
            report(fields(json!({ "run": id })));
        }
        Ok(Run {
            id,
            team: op == "teamAsk",
            world: self.world.clone(),
            client,
            agent: who.id.to_owned(),
            root: who.root.to_owned(),
            record,
            asked: AtomicUsize::new(0),
            of: AtomicUsize::new(0),
            own: self.own.clone(),
            _looks: looks,
        })
    }
    /// What goes on now, and the last run of each kind that has ended. The oldest is first. `read`
    /// asks `engines/live` about a folder with runs.
    pub fn list(&self, read: impl FnOnce(&str) -> Res<Vec<Ran>>) -> Res<Vec<Ran>> {
        let dir = asked(&self.world);
        let Ok(changed) = fs::metadata(&dir).and_then(|found| found.modified()) else {
            return Ok(vec![]);
        };
        let same = |(at, all): &(SystemTime, Vec<Ran>)| {
            *at == changed && all.iter().all(|run| run.ended.is_some())
        };
        let known = self.known.lock().clone();
        let all = match known.filter(same) {
            Some((_, all)) => all,
            None => {
                let all = read(&dir)?;
                *self.known.lock() = Some((changed, all.clone()));
                all
            }
        };
        let (stays, goes) = sort_out(all, now());
        for run in goes {
            // Somebody can still read it. The next look tries again.
            let _ = self.forget(&run.id);
        }
        Ok(stays)
    }
    /// The file of a run, if there is one with this ID.
    pub fn file(&self, id: &str) -> Option<String> {
        Some(self.at(id)).filter(|file| is_id(id) && there(file))
    }
    /// Ends a run, whichever program it belongs to.
    pub fn stop(&self, id: &str) -> Res<()> {
        let own = self.own.lock().all.get(id).cloned();
        let Some(own) = own else {
            let file = self.file(id).ok_or_else(|| fault!("viewGone"))?;
            let line = json!({ "kind": "stop", "at": now() as u64 }).to_string() + "\n";
            return Ok(OpenOptions::new().append(true).open(file)?.write_all(line.as_bytes())?);
        };
        own.stop.now();
        self.wait(|own| !own.all.contains_key(id));
        Ok(())
    }
    /// Forgets a run, and ends it if it still goes on.
    pub fn forget(&self, id: &str) -> Res<()> {
        if let Some(own) = self.own.lock().all.get(id) {
            own.stop.now();
        }
        Ok(self.file(id).map_or(Ok(()), fs::remove_file)?)
    }
    /// Forgets everything of a project that is no longer there.
    pub fn forget_all(&self, agent: &str) {
        for id in self.ids() {
            let first =
                fs::File::open(self.at(&id)).map(|file| BufReader::new(file).lines().next());
            let Ok(Some(Ok(first))) = first else { continue };
            if js::parse(&first).is_ok_and(|run| run["agent"] == agent) {
                let _ = self.forget(&id);
            }
        }
    }
    /// Nobody waits for an answer any more, so no client goes on for one.
    pub fn close(&self) {
        let all: Vec<Arc<Record>> = {
            let mut own = self.own.lock();
            own.closed = true;
            own.all.values().cloned().collect()
        };
        all.iter().for_each(|run| run.stop.now());
        self.wait(|own| own.all.is_empty());
        // These have no time left to say it themselves.
        all.iter().for_each(|run| run.end(How::Stopped));
    }

    fn at(&self, id: &str) -> String {
        join(&[&asked(&self.world), &format!("{id}.jsonl")])
    }
    fn wait(&self, done: impl Fn(&Own) -> bool) {
        let start = Instant::now();
        while !done(&self.own.lock()) && start.elapsed() < PATIENCE {
            thread::sleep(Duration::from_millis(20));
        }
    }
    fn ids(&self) -> Vec<String> {
        let names = fs::read_dir(asked(&self.world)).into_iter().flatten().flatten();
        let names = names.filter_map(|e| e.file_name().into_string().ok());
        let ids = names.filter_map(|name| Some(name.strip_suffix(".jsonl")?.to_owned()));
        ids.filter(|id| is_id(id)).collect()
    }
    /// Runs in the background go on for days, also when nobody ever looks at the list.
    fn sweep(&self) {
        for id in self.ids() {
            let changed = fs::metadata(self.at(&id)).and_then(|found| found.modified());
            let age = changed.ok().and_then(|at| SystemTime::now().duration_since(at).ok());
            if age.is_some_and(|age| age.as_millis() as f64 > SHELF) {
                // A Team answer stays linked to its question until it is explicitly deleted.
                let first = fs::File::open(self.at(&id))
                    .ok()
                    .and_then(|f| BufReader::new(f).lines().next()?.ok());
                if first
                    .and_then(|line| js::parse(&line).ok())
                    .is_some_and(|r| r["op"] == "teamAsk")
                {
                    continue;
                }
                let _ = self.forget(&id);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        history::live::RanUntil,
        testing::{stand_in, world, Desk},
    };
    const DAY: f64 = 86_400_000.0;

    /// A computer whose only client is OpenCode.
    fn computer(name: &str) -> (Desk, Arc<World>) {
        let desk = Desk::new(&format!("runs-{name}"));
        stand_in(&desk.at(&format!("bin/opencode{}", std::env::consts::EXE_SUFFIX)));
        for dir in ["project", "tmp"] {
            fs::create_dir_all(desk.at(dir)).unwrap();
        }
        let temp = if cfg!(windows) { "TEMP" } else { "TMPDIR" };
        let w = world(&desk, &[("PATH", &desk.at("bin")), (temp, &desk.at("tmp"))]);
        (desk, Arc::new(w))
    }
    fn about(root: &str) -> About<'_> {
        let (client, who) = (Client::Opencode, Who { id: "a", root });
        About { op: "testSkills", client, who, auto: false, stop: Stop::default(), report: None }
    }
    fn until(what: &str, done: impl Fn() -> bool) {
        let start = Instant::now();
        while !done() {
            assert!(start.elapsed() < Duration::from_secs(20), "{what}");
            thread::sleep(Duration::from_millis(10));
        }
    }
    /// Every line that a run has written, without the times.
    fn lines(file: &str) -> Vec<Value> {
        let text = fs::read_to_string(file).unwrap();
        assert!(text.ends_with('\n'));
        let line = |line: &str| {
            let mut all = js::parse(line).unwrap();
            let at = all.as_object_mut().unwrap().shift_remove("at").unwrap();
            assert!((now() - at.as_i64().unwrap() as f64).abs() < 60_000.0);
            all
        };
        text.lines().map(line).collect()
    }
    fn kinds(lines: &[Value]) -> String {
        lines.iter().map(|x| x["kind"].as_str().unwrap()).collect::<Vec<_>>().join(" ")
    }

    #[test]
    fn a_run_writes_down_every_question_and_what_came_back() {
        let (desk, w) = computer("whole");
        let (runs, root, seen) = (Runs::new(&w), desk.at("project"), Mutex::new(vec![]));
        let report = |now| seen.lock().push(Value::Object(now));
        let asks = |run: &Run| {
            let text = fs::read_to_string(runs.file(&run.id).unwrap()).unwrap();
            text.matches(r#""kind":"ask""#).count()
        };
        let q = Question::new(8000);
        let work = |run: &Run| {
            assert!(runs.file(&run.id).is_some(), "it is there before anything is asked");
            run.plan(3);
            run.plan(3);
            // Both are open at the same time.
            let hold = desk.write("bin/hold", "");
            let both = thread::scope(|scope| {
                let named = Question { about: Some("Notes"), ..q };
                let one = scope.spawn(move || run.ask("say Câu 👋", &named).unwrap());
                until("the first question", || asks(run) == 1);
                let two = scope.spawn(|| run.ask("say two", &q).unwrap());
                until("the second question", || asks(run) == 2);
                fs::remove_file(&hold).unwrap();
                [one, two].map(|asked| asked.join().unwrap())
            });
            assert!(run.ask("refuse Ask again at 5 pm", &q).unwrap_err().is("clientNoReply"));
            let long = run.ask("say long", &Question { most: 3, ..q });
            assert!(long.unwrap_err().is("clientReplyInvalid"));
            // Only this question ends, and that is not the fault of the client.
            let (stop, left) = (Stop::default(), desk.at("left"));
            thread::scope(|scope| {
                let ask = || run.ask(&format!("work {left}"), &Question { stop: Some(&stop), ..q });
                let asked = scope.spawn(ask);
                until("the client", || there(&left));
                stop.now();
                assert!(asked.join().unwrap().unwrap_err().is("clientNoReply"));
            });
            assert!(!run.is_stopped());
            Ok((both, run.id.clone()))
        };
        let (both, id) = runs.run(About { report: Some(&report), ..about(&root) }, work).unwrap();
        assert_eq!(both, ["Câu 👋", "two"]);
        assert_eq!(*seen.lock(), [json!({ "run": id })]);
        let all = lines(&runs.file(&id).unwrap());
        let first = json!({
            "kind": "run", "id": id, "op": "testSkills", "agent": "a", "root": root,
            "client": "opencode", "auto": false, "pid": std::process::id()
        });
        assert_eq!(all[0], first);
        let kinds = kinds(&all[1..]);
        assert_eq!(kinds, "plan ask ask say say ask fail ask fail ask fail end");
        let of = |id: &str| {
            let mut all: Vec<Value> = all.iter().filter(|x| x["id"] == id).cloned().collect();
            assert!(all[0]["pid"].as_u64().unwrap() != u64::from(std::process::id()));
            all.iter_mut().for_each(|x| {
                ["kind", "id", "pid"].iter().for_each(|name| {
                    x.as_object_mut().unwrap().shift_remove(*name);
                });
            });
            all
        };
        let named = json!({ "about": "Notes", "text": "say Câu 👋" });
        assert_eq!(of("1"), [named, json!({ "text": "Câu 👋" })]);
        assert_eq!(of("2"), [json!({ "text": "say two" }), json!({ "text": "two" })]);
        assert_eq!(of("3")[1], json!({ "text": "Ask again at 5 pm" }), "its own words");
        assert_eq!(of("4")[1], json!({ "text": "long" }));
        assert_eq!(of("5")[1], json!({}));
        assert_eq!(all.last().unwrap()["how"], "done");
        #[cfg(unix)]
        for (path, mode) in [(runs.file(&id).unwrap(), 0o600), (asked(&w), 0o700)] {
            let found = fs::metadata(path).unwrap().permissions();
            assert_eq!(std::os::unix::fs::PermissionsExt::mode(&found) & 0o777, mode);
        }
    }
    #[test]
    fn a_client_that_is_not_there_is_told_as_well() {
        let (desk, w) = computer("nobody");
        let (runs, root) = (Runs::new(&w), desk.at("project"));
        let about = About { client: Client::Codex, who: Who { id: "", root: &root }, ..about("") };
        let run = runs.begin(about).unwrap();
        assert!(run.ask("say x", &Question::new(9)).unwrap_err().is("clientNotFound"));
        let file = runs.file(&run.id).unwrap();
        // Something went so wrong that nobody could say how it ended.
        drop(run);
        let all = lines(&file);
        assert_eq!((kinds(&all), &all[0]["agent"]), ("run ask fail end".into(), &Value::Null));
        assert_eq!(all[1], json!({ "kind": "ask", "id": "1", "text": "say x" }));
        assert_eq!(all[3]["how"], "failed");
    }
    #[test]
    fn a_run_can_be_stopped_from_everywhere_and_its_client_ends_with_it() {
        let (desk, w) = computer("stopped");
        let (runs, other) = (Runs::new(&w), Runs::new(&w));
        let ends = |way: &str, stop: &(dyn Fn(&str) + Sync)| {
            let (beat, id) = (desk.at(&format!("beat-{way}")), Mutex::new(String::new()));
            let root = desk.at("project");
            let work = |run: &Run| {
                id.lock().clone_from(&run.id);
                run.ask(&format!("work {beat}"), &Question::new(99))
            };
            let asked = thread::scope(|scope| {
                let asked = scope.spawn(|| runs.run(about(&root), work));
                until("the client", || there(&beat));
                stop(&id.lock());
                asked.join().unwrap()
            });
            assert!(asked.unwrap_err().is("runStopped"), "{way}");
            let last = fs::read_to_string(&beat).unwrap();
            thread::sleep(Duration::from_millis(300));
            assert_eq!(fs::read_to_string(&beat).unwrap(), last, "{way}: nobody works any more");
            let file = runs.file(&id.lock());
            if way == "removed" {
                return assert!(file.is_none(), "it does not come back");
            }
            let all = lines(&file.unwrap());
            let word = if way == "other" { "stop " } else { "" };
            assert_eq!(kinds(&all), format!("run ask {word}end"), "{way}");
            assert_eq!(all.last().unwrap()["how"], "stopped");
        };
        thread::scope(|scope| {
            scope.spawn(|| ends("here", &|id| runs.stop(id).unwrap()));
            scope.spawn(|| ends("other", &|id| other.stop(id).unwrap()));
            scope.spawn(|| ends("removed", &|id| other.forget(id).unwrap()));
        });
        ends("closed", &|_| runs.close());
        // Nothing begins any more.
        let late = runs.run(about(&desk.at("project")), |run| run.ask("say x", &Question::new(9)));
        assert!(late.unwrap_err().is("runStopped"));
        assert!(runs.stop("0123456789abcdef").unwrap_err().is("viewGone"));
        let outside = desk.write(&format!(".fledgent/{}.jsonl", "a".repeat(16)), "");
        assert!(there(&outside) && runs.file(&format!("../{}", "a".repeat(16))).is_none());
    }
    #[test]
    fn the_last_run_of_each_kind_stays_for_some_days() {
        let (desk, w) = computer("shelf");
        let start = now();
        let file =
            |n: usize| desk.at(&format!(".fledgent/runs/{}.jsonl", n.to_string().repeat(16)));
        let all = [
            (9, "drive", "a", Client::Claude, true),
            (6, "testSkills", "a", Client::Claude, true),
            (5, "testSkills", "a", Client::Codex, true),
            (4, "testSkills", "a", Client::Claude, true),
            (3, "testSkills", "b", Client::Claude, true),
            (2, "memoryLook", "a", Client::Claude, false),
            (1, "memoryLook", "a", Client::Claude, true),
        ];
        let ran =
            |(n, (days, op, agent, client, ended)): (usize, (u32, &str, &str, Client, bool))| {
                let since = start - f64::from(days) * DAY - 1000.0;
                let until = RanUntil { at: since + 1000.0, how: "done".into() };
                let (id, all) = ((n + 1).to_string().repeat(16), Box::default());
                let ended = ended.then_some(until);
                Ran { id, op: op.into(), agent: Some(agent.into()), client, since, ended, all }
            };
        let all: Vec<Ran> = all.into_iter().enumerate().map(ran).collect();
        let read =
            |_: &str| Ok(all.iter().filter(|x| there(&file_of(&w, &x.id))).cloned().collect());
        let names = |runs: &Runs| {
            let all = runs.list(read).unwrap();
            all.iter().map(|x| &x.id[..1]).collect::<String>()
        };
        assert_eq!(names(&Runs::new(&w)), "", "there is no folder yet");
        for (n, run) in all.iter().enumerate() {
            let agent = run.agent.as_deref().unwrap();
            desk.write(&file(n + 1)[desk.0.len() + 1..], &json!({ "agent": agent }).to_string());
        }
        let runs = Runs::new(&w);
        assert_eq!((names(&runs), runs.ids().len()), ("34567".into(), 5));
        runs.forget_all("a");
        assert_eq!(names(&runs), "5");
        // Nobody asks again while nothing has changed.
        let same = runs.list(|_| panic!("it is known")).unwrap();
        assert_eq!(same.len(), 1);
        // Nobody has to look at the list for old ones to go.
        let old = SystemTime::now() - Duration::from_secs(8 * 86_400);
        OpenOptions::new().write(true).open(file(5)).unwrap().set_modified(old).unwrap();
        desk.write(".fledgent/runs/notes.txt", "");
        runs.begin(about(&desk.at("project"))).unwrap().end(How::Done);
        assert!(!there(&file(5)) && there(&desk.at(".fledgent/runs/notes.txt")));
        assert_eq!(runs.ids().len(), 1);
    }
    fn file_of(w: &World, id: &str) -> String {
        join(&[&asked(w), &format!("{id}.jsonl")])
    }
}
