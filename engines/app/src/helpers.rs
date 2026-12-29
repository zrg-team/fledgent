//! Our other programs do the heavy work: they read logs, folders and databases. This asks them.
use crate::{
    fault,
    fault::{Fault, Res},
    home::World,
    paths::dirname,
    programs::{hidden, run, Job},
};
use fledgent_js as js;
use parking_lot::{Condvar, Mutex, MutexGuard};
use serde::Serialize;
use serde_json::{value::RawValue, Map, Value};
use std::{
    collections::{HashMap, VecDeque},
    io::{BufRead, BufReader, ErrorKind, Write},
    process::{Child, Stdio},
    sync::{
        mpsc::{channel, Sender},
        Arc, Weak,
    },
    thread,
    time::{Duration, Instant},
};

/// Gets what a long piece of work is doing now: the fields that have changed.
pub type Follow<'a> = &'a (dyn Fn(Map<String, Value>) + Sync);
pub const PATIENCE: Duration = Duration::from_secs(300);

fn failed(name: &str, e: std::io::Error) -> Fault {
    match e.kind() {
        ErrorKind::NotFound => fault!("scannerMissing", name = file(name)),
        _ => fault!("scannerFailed", detail = e.to_string()),
    }
}
fn file(name: &str) -> String {
    format!("fledgent-{name}{}", if cfg!(windows) { ".exe" } else { "" })
}
/// One question to a program that answers it and ends.
pub fn ask_with(
    world: &World,
    name: &str,
    args: &[&str],
    mut request: Map<String, Value>,
    report: Option<Follow>,
    wait: Duration,
) -> Res<String> {
    request.insert("progress".into(), report.is_some().into());
    let (program, input) = (world.sibling(name), js::text(&request));
    let args: Vec<String> = args.iter().map(|a| a.to_string()).collect();
    // Progress and errors share one output. Progress lines are JSON objects.
    let mut heard = |line: &str| {
        if let (Some(report), Ok(Value::Object(mut now))) = (report, serde_json::from_str(line)) {
            now.entry("phase").or_insert("reading".into());
            report(now);
        }
    };
    let mut job = Job::new(&program, &args, wait);
    // In the folder that the app was started from, it would keep the user from deleting that one.
    let own = dirname(&program);
    job.dir = Some(&own);
    (job.input, job.most) = (input.as_bytes(), 512 << 20);
    job.heard = Some(&mut heard);
    let said = run(job).map_err(|e| failed(name, e))?;
    if !said.ok() {
        let detail: Vec<&str> = said.errors.lines().filter(|l| !l.starts_with('{')).collect();
        let detail = detail.join("\n").trim().to_owned();
        let code = said.code.map_or("SIGTERM".to_owned(), |code| code.to_string());
        return Err(fault!(
            "scannerFailed",
            detail = if detail.is_empty() { code } else { detail }
        ));
    }
    Ok(said.out)
}
pub fn ask<T: serde::de::DeserializeOwned>(
    world: &World,
    name: &str,
    request: Map<String, Value>,
    report: Option<Follow>,
) -> Res<T> {
    Ok(serde_json::from_str(&ask_with(world, name, &[], request, report, PATIENCE)?)?)
}
/// The fields of anything that can be a JSON object.
pub fn fields(v: impl Serialize) -> Map<String, Value> {
    match serde_json::to_value(v) {
        Ok(Value::Object(map)) => map,
        _ => panic!("a request has fields"),
    }
}

/// Nobody asks any more after this long, so the program ends.
const REST: Duration = Duration::from_secs(30);
/// Where the answer to one question will be. Several can wait for it.
#[derive(Default)]
struct Slot {
    answer: Mutex<Option<Res<Arc<str>>>>,
    ready: Condvar,
}
#[derive(Default)]
struct State {
    /// The program, and the way to its input. Writing is the work of a thread of its own, because a
    /// program can stop reading while it writes an answer.
    child: Option<(Child, Sender<String>)>,
    /// Counts the programs, so that nobody takes an answer of an earlier one.
    turn: u64,
    queue: VecDeque<(String, Arc<Slot>)>,
    asked: HashMap<String, Weak<Slot>>,
    /// The last question or answer.
    last: Option<Instant>,
}
/// A program that stays open between two questions, because it then reads only what is new. It
/// answers one line with one line, in the order of the questions.
pub struct Steady(Arc<Inner>);
struct Inner {
    world: Arc<World>,
    name: &'static str,
    args: &'static [&'static str],
    /// The field with the answer. Without one the whole line is the answer.
    field: Option<&'static str>,
    /// How long one answer may take.
    patience: Duration,
    state: Mutex<State>,
}
impl Steady {
    pub fn new(
        world: &Arc<World>,
        name: &'static str,
        args: &'static [&'static str],
        field: Option<&'static str>,
        patience: u64,
    ) -> Self {
        let (world, patience) = (world.clone(), Duration::from_secs(patience));
        Steady(Arc::new(Inner { world, name, args, field, patience, state: Mutex::default() }))
    }
    /// The answer as it came, for passing it on.
    pub fn raw(&self, question: &impl Serialize) -> Res<Box<RawValue>> {
        let line = self.0.line(js::text(question))?;
        let answer: Map<String, Value>;
        let error = match self.0.field {
            None if !line.starts_with("{\"error\"") => {
                return Ok(RawValue::from_string(line.to_string())?)
            }
            None => None,
            Some(field) => {
                let mut parts: HashMap<String, Box<RawValue>> = serde_json::from_str(&line)?;
                if let Some(found) = parts.remove(field) {
                    return Ok(found);
                }
                parts.remove("error")
            }
        };
        let said: Option<Value> = match error {
            Some(error) => serde_json::from_str(error.get()).ok(),
            None => {
                answer = serde_json::from_str(&line)?;
                answer.get("error").cloned()
            }
        };
        let detail = said.map_or_else(|| file(self.0.name), |v| js::name(Some(&v)));
        Err(fault!("scannerFailed", detail = detail))
    }
    pub fn ask<T: serde::de::DeserializeOwned>(&self, question: &impl Serialize) -> Res<T> {
        Ok(serde_json::from_str(self.raw(question)?.get())?)
    }
    pub fn close(&self) {
        self.0.stop(self.0.state.lock(), "closed");
    }
}
impl Drop for Steady {
    fn drop(&mut self) {
        self.close();
    }
}
impl Inner {
    /// Two windows that ask the same at the same time share one answer.
    fn line(self: &Arc<Self>, line: String) -> Res<Arc<str>> {
        let slot = self.slot(line)?;
        let mut answer = slot.answer.lock();
        loop {
            if let Some(answer) = &*answer {
                return answer.clone();
            }
            slot.ready.wait_for(&mut answer, Duration::from_secs(1));
            if answer.is_none() {
                drop(answer);
                let state = self.state.lock();
                if state.last.is_some_and(|last| last.elapsed() > self.patience) {
                    self.stop(state, "timeout");
                }
                answer = slot.answer.lock();
            }
        }
    }
    fn slot(self: &Arc<Self>, line: String) -> Res<Arc<Slot>> {
        let mut state = self.state.lock();
        if let Some(slot) = state.asked.get(&line).and_then(Weak::upgrade) {
            return Ok(slot);
        }
        if state.child.is_none() {
            self.start(&mut state)?;
        }
        let slot = Arc::new(Slot::default());
        state.asked.retain(|_, slot| slot.strong_count() > 0);
        state.asked.insert(line.clone(), Arc::downgrade(&slot));
        state.last = Some(Instant::now());
        state.queue.push_back((line.clone(), slot.clone()));
        if let Some((_, input)) = &state.child {
            // A program that has just ended is noticed at the end of its output.
            let _ = input.send(line);
        }
        Ok(slot)
    }
    fn start(self: &Arc<Self>, state: &mut State) -> Res<()> {
        let program = self.world.sibling(self.name);
        let mut c = hidden(&program);
        c.args(self.args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        // It can end a little later than this program, and must not hold a folder of the user.
        c.current_dir(dirname(&program));
        let mut child = c.spawn().map_err(|e| failed(self.name, e))?;
        let (mut input, output) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
        let small = || thread::Builder::new().stack_size(256 << 10);
        let (send, lines) = channel::<String>();
        small().spawn(move || {
            for line in lines {
                if input.write_all((line + "\n").as_bytes()).is_err() {
                    break;
                }
            }
        })?;
        state.turn += 1;
        state.child = Some((child, send));
        let turn = state.turn;
        let own = self.clone();
        small().spawn(move || {
            for line in BufReader::new(output).lines().map_while(Result::ok) {
                let mut state = own.state.lock();
                if state.turn != turn || state.child.is_none() {
                    return;
                }
                state.last = Some(Instant::now());
                if let Some((question, slot)) = state.queue.pop_front() {
                    state.asked.remove(&question);
                    give(&slot, Ok(line.into()));
                }
            }
            let state = own.state.lock();
            if state.turn == turn {
                own.stop(state, &file(own.name));
            }
        })?;
        let own = self.clone();
        small().spawn(move || loop {
            let state = own.state.lock();
            if state.turn != turn || state.child.is_none() {
                return;
            }
            let quiet = state.last.map_or(REST, |last| last.elapsed());
            if quiet >= REST && state.queue.is_empty() {
                return own.stop(state, "closed");
            }
            drop(state);
            thread::sleep(REST.saturating_sub(quiet).max(Duration::from_secs(1)));
        })?;
        Ok(())
    }
    fn stop(&self, mut state: MutexGuard<State>, why: &str) {
        let waiting = std::mem::take(&mut state.queue);
        state.asked.clear();
        if let Some((mut child, input)) = state.child.take() {
            // It ends by itself when its input does. One that hangs does not.
            drop(input);
            if !waiting.is_empty() {
                let _ = child.kill();
            }
            let _ = thread::Builder::new().stack_size(64 << 10).spawn(move || child.wait());
        }
        drop(state);
        for (_, slot) in waiting {
            give(&slot, Err(fault!("scannerFailed", detail = why)));
        }
    }
}
fn give(slot: &Slot, answer: Res<Arc<str>>) {
    *slot.answer.lock() = Some(answer);
    slot.ready.notify_all();
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{stand_in, Desk};
    use serde_json::json;
    fn world(desk: &Desk) -> Arc<World> {
        let w = World::new(desk.0.clone(), std::env::vars()).unwrap();
        stand_in(&w.sibling("other"));
        Arc::new(w)
    }
    #[test]
    fn a_program_answers_one_question() {
        let desk = Desk::new("ask");
        let w = world(&desk);
        let said: Value = ask(&w, "other", fields(json!({ "a": 1 })), None).unwrap();
        assert_eq!(said, json!({ "a": 1, "progress": false }));
        let gone = ask::<Value>(&w, "gone", Map::new(), None).unwrap_err();
        assert!(gone.is("scannerMissing") && gone.to_string().contains("fledgent-gone"));
    }
    #[test]
    fn progress_is_told_and_errors_are_shown() {
        let desk = Desk::new("progress");
        let w = world(&desk);
        let told = Mutex::new(vec![]);
        let report = |now| told.lock().push(Value::Object(now));
        let e = ask_with(&w, "other", &["fails"], Map::new(), Some(&report), PATIENCE);
        assert_eq!(e.unwrap_err(), fault!("scannerFailed", detail = "wrong"));
        assert_eq!(*told.lock(), [json!({ "files": 3, "phase": "reading" })]);
    }
    #[test]
    fn a_steady_program_answers_many_questions() {
        let desk = Desk::new("steady");
        let w = world(&desk);
        let s = Steady::new(&w, "other", &["lines"], Some("data"), 20);
        thread::scope(|scope| {
            for i in 0..40 {
                let s = &s;
                scope.spawn(move || {
                    assert_eq!(s.ask::<Value>(&json!([i / 2])).unwrap(), json!([i / 2]));
                });
            }
        });
        let pid = Steady::new(&w, "other", &["lines"], Some("pid"), 20);
        let first: u32 = pid.ask(&1).unwrap();
        assert_eq!(pid.ask::<u32>(&2).unwrap(), first);
        pid.close();
        assert_ne!(pid.ask::<u32>(&3).unwrap(), first);
        let whole = Steady::new(&w, "other", &["lines"], None, 20);
        assert_eq!(whole.ask::<Value>(&5).unwrap()["data"], json!(5));
        let other = Steady::new(&w, "other", &["lines"], Some("nothing"), 20);
        assert!(other.ask::<Value>(&1).unwrap_err().is("scannerFailed"));
    }
    #[test]
    fn a_program_that_hangs_or_ends_is_noticed() {
        let desk = Desk::new("hangs");
        let w = world(&desk);
        let s = Steady::new(&w, "other", &["hangs"], None, 1);
        let start = Instant::now();
        assert_eq!(s.raw(&1).unwrap_err(), fault!("scannerFailed", detail = "timeout"));
        assert!(start.elapsed() < Duration::from_secs(20));
        let s = Steady::new(&w, "other", &["ends"], None, 20);
        assert!(s.raw(&1).unwrap_err().is("scannerFailed"));
        assert!(Steady::new(&w, "none", &[], None, 20).raw(&1).unwrap_err().is("scannerMissing"));
    }
}
