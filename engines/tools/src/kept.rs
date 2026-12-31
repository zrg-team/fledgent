//! The servers of one session that stay open until it ends, as a client keeps its own. So what one call
//! has done still counts for the next one: an open page, a chosen database, a sign-in. Each starts with
//! the first question about it.
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering::SeqCst},
        mpsc::{channel, RecvTimeoutError, Sender},
        Arc, Mutex, MutexGuard,
    },
    thread,
    time::{Duration, Instant},
};

/// The first start of a server can download it.
const START: Duration = Duration::from_secs(240);
/// The client has a limit of its own, which is shorter for most of them.
const CALL: Duration = Duration::from_secs(3600);
/// So long a server may take to end by itself.
const END: Duration = Duration::from_secs(2);
/// No real server has more pages with tools than these.
const PAGES: usize = 50;

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().expect("no thread panics with it")
}
type Waiting = Mutex<Option<HashMap<u64, Sender<Value>>>>;

/// A server that is running.
pub struct Kept {
    child: Mutex<Child>,
    to: Mutex<Option<ChildStdin>>,
    /// Who waits for which answer. Nothing when the server has ended.
    waiting: Arc<Waiting>,
    next: AtomicU64,
}
impl Kept {
    /// `line` is the program with its arguments.
    fn start(line: &[String], env: &[(&'static str, String)]) -> Result<Arc<Self>, String> {
        let gone = || "The server could not be started.".to_owned();
        let (program, args) = line.split_first().ok_or_else(gone)?;
        let mut command = Command::new(program);
        command.args(args).envs(env.iter().map(|(k, v)| (k, v)));
        command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        #[cfg(windows)]
        std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
        let mut child = command.spawn().map_err(|_| gone())?;
        let (to, from) = (child.stdin.take(), child.stdout.take().ok_or_else(gone)?);
        let kept = Arc::new(Kept {
            child: Mutex::new(child),
            to: Mutex::new(to),
            waiting: Arc::new(Mutex::new(Some(HashMap::new()))),
            next: AtomicU64::new(1),
        });
        let own = Arc::downgrade(&kept);
        let waiting = kept.waiting.clone();
        thread::spawn(move || {
            let (mut from, mut line) = (BufReader::new(from), vec![]);
            while from.read_until(b'\n', &mut line).is_ok_and(|n| n > 0) {
                let message = serde_json::from_slice::<Value>(&line).unwrap_or_default();
                line.clear();
                if message["method"].is_string() {
                    // This program asks for tools and answers. It has nothing for the server.
                    if message["id"].is_null() {
                        continue;
                    }
                    let mut answer = json!({ "jsonrpc": "2.0", "id": message["id"] });
                    match &message["method"] == "ping" {
                        true => answer["result"] = json!({}),
                        false => {
                            answer["error"] = json!({ "code": -32601, "message": "Not supported" })
                        }
                    }
                    let Some(kept) = own.upgrade() else { break };
                    let _ = kept.send(&answer);
                    continue;
                }
                let of = |all: &mut HashMap<u64, _>| all.remove(&message["id"].as_u64()?);
                let asked: Option<Sender<Value>> = lock(&waiting).as_mut().and_then(of);
                let _ = asked.map(|to| to.send(message));
            }
            // Whoever still waits hears that nobody will answer.
            lock(&waiting).take();
        });
        let hello = json!({
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": { "name": "fledgent", "version": env!("CARGO_PKG_VERSION") },
        });
        let said = kept.ask("initialize", hello, START, &|_| true);
        let said = said.and_then(|_| {
            kept.send(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }))
        });
        match said {
            Ok(()) => Ok(kept),
            Err(why) => {
                kept.end();
                Err(why)
            }
        }
    }
    fn send(&self, message: &Value) -> Result<(), String> {
        let mut to = lock(&self.to);
        let sent = to.as_mut().map(|to| writeln!(to, "{message}").and_then(|()| to.flush()));
        sent.and_then(Result::ok).ok_or_else(|| "The server has ended.".to_owned())
    }
    /// `asked` gets the number of the question, and says whether anybody still wants the answer.
    fn ask(
        &self,
        method: &str,
        params: Value,
        limit: Duration,
        asked: &dyn Fn(u64) -> bool,
    ) -> Result<Value, String> {
        let n = self.next.fetch_add(1, SeqCst);
        let (to, from) = channel();
        let ended = || "The server has ended.".to_owned();
        lock(&self.waiting).as_mut().ok_or_else(ended)?.insert(n, to);
        if !asked(n) {
            self.cancel(n);
            return Err("Cancelled.".into());
        }
        self.send(&json!({ "jsonrpc": "2.0", "id": n, "method": method, "params": params }))?;
        let mut said = from.recv_timeout(limit).map_err(|why| {
            if why == RecvTimeoutError::Timeout {
                self.cancel(n);
                return "The server took too long.".to_owned();
            }
            ended()
        })?;
        if let Some(problem) = said.get("error").filter(|e| !e.is_null()) {
            return Err(problem["message"].as_str().unwrap_or("The server refused this.").into());
        }
        Ok(said["result"].take())
    }
    /// Nobody waits for this answer any more.
    pub fn cancel(&self, n: u64) {
        let open = lock(&self.waiting).as_mut().and_then(|all| all.remove(&n)).is_some();
        if open {
            let params = json!({ "requestId": n });
            let method = "notifications/cancelled";
            let _ = self.send(&json!({ "jsonrpc": "2.0", "method": method, "params": params }));
        }
    }
    pub fn call(
        &self,
        tool: &str,
        args: Value,
        asked: &dyn Fn(u64) -> bool,
    ) -> Result<Value, String> {
        self.ask("tools/call", json!({ "name": tool, "arguments": args }), CALL, asked)
    }
    /// What it can do now. A server can have other tools after a call.
    pub fn tools(&self, asked: &dyn Fn(u64) -> bool) -> Result<Vec<Value>, String> {
        let (mut all, mut next) = (vec![], None::<String>);
        for _ in 0..PAGES {
            let params = next.as_ref().map_or(json!({}), |next| json!({ "cursor": next }));
            let mut page = self.ask("tools/list", params, START, asked)?;
            if let Value::Array(tools) = page["tools"].take() {
                all.extend(tools.into_iter().filter(|tool| tool["name"].is_string()));
            }
            let more = page["nextCursor"].as_str().filter(|c| !c.is_empty()).map(str::to_owned);
            if more.is_none() || more == next {
                break;
            }
            next = more;
        }
        Ok(all)
    }
    fn works(&self) -> bool {
        lock(&self.waiting).is_some()
    }
    /// A server ends when nobody can ask it any more. One that does not is stopped.
    fn end(&self) {
        lock(&self.to).take();
        let (mut child, since) = (lock(&self.child), Instant::now());
        while matches!(child.try_wait(), Ok(None)) {
            if since.elapsed() > END {
                let _ = child.kill();
                let _ = child.wait();
                return;
            }
            thread::sleep(Duration::from_millis(20));
        }
    }
}

type Slot = Arc<Mutex<Option<(String, Arc<Kept>)>>>;
/// All of a session, by their names there.
#[derive(Default)]
pub struct Servers(Mutex<HashMap<String, Slot>>);
impl Servers {
    /// The server with this name. It starts when it does not run yet, and again when the user has
    /// changed its settings: then it has another `key`.
    pub fn get(
        &self,
        name: &str,
        key: &str,
        line: &[String],
        env: &[(&'static str, String)],
    ) -> Result<Arc<Kept>, String> {
        let slot = lock(&self.0).entry(name.to_owned()).or_default().clone();
        // Two questions at the same time start it once. Others do not wait for it.
        let mut slot = lock(&slot);
        if let Some((known, kept)) = &*slot {
            if known == key && kept.works() {
                return Ok(kept.clone());
            }
        }
        if let Some((_, old)) = slot.take() {
            old.end();
        }
        let kept = Kept::start(line, env)?;
        *slot = Some((key.to_owned(), kept.clone()));
        Ok(kept)
    }
    pub fn end(&self) {
        let all: Vec<Slot> = lock(&self.0).drain().map(|(_, slot)| slot).collect();
        let ends = all.into_iter().map(|slot| {
            thread::spawn(move || {
                if let Some((_, kept)) = lock(&slot).take() {
                    kept.end();
                }
            })
        });
        ends.collect::<Vec<_>>().into_iter().for_each(|end| _ = end.join());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// A server that counts its calls, and says something else for a while before it answers.
    const SERVER: &str = r#"
let n = 0
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined || !method) return
  const say = (more) => console.log(JSON.stringify({ jsonrpc: '2.0', ...more }))
  if (method === 'initialize') return say({ id, result: { protocolVersion: '2025-06-18' } })
  if (method === 'tools/list') return say({ id, result: params.cursor
    ? { tools: [{ name: 'b' }] } : { tools: [{ name: 'a' }], nextCursor: 'more' } })
  if (params.name === 'end') process.exit(0)
  if (params.name === 'no') return say({ id, error: { code: -1, message: 'Not today' } })
  if (params.name === 'wait') return
  say({ method: 'notifications/progress', params: {} })
  say({ id: 'own', method: 'sampling/createMessage', params: {} })
  say({ id, result: { content: [{ type: 'text', text: String(++n) }] } })
})"#;
    fn line() -> Vec<String> {
        ["node", "-e", SERVER].map(str::to_owned).to_vec()
    }
    fn count(kept: &Kept) -> String {
        let said = kept.call("count", json!({}), &|_| true).unwrap();
        said["content"][0]["text"].as_str().unwrap().to_owned()
    }
    #[test]
    fn a_server_stays_open_between_two_calls() {
        let all = Servers::default();
        let get = |name: &str, key: &str| all.get(name, key, &line(), &[]).unwrap();
        assert_eq!((count(&get("a", "1")), count(&get("a", "1"))), ("1".into(), "2".into()));
        // Another one, and the same one with other settings, begin again.
        assert_eq!((count(&get("b", "1")), count(&get("a", "2"))), ("1".into(), "1".into()));
        let names = get("a", "2").tools(&|_| true).unwrap();
        assert_eq!(names, [json!({ "name": "a" }), json!({ "name": "b" })]);
        all.end();
        assert!(all.0.lock().unwrap().is_empty());
    }
    #[test]
    fn nobody_waits_for_a_server_that_is_gone() {
        let all = Servers::default();
        let kept = all.get("a", "1", &line(), &[]).unwrap();
        let call = |kept: &Kept, tool: &str| kept.call(tool, json!({}), &|_| true).unwrap_err();
        assert_eq!(call(&kept, "no"), "Not today");
        // The user has stopped it, before and while it works.
        assert_eq!(kept.call("wait", json!({}), &|_| false).unwrap_err(), "Cancelled.");
        let (to, from) = channel();
        let other = kept.clone();
        let waits = thread::spawn(move || {
            other.call("wait", json!({}), &|n| to.send(n).is_ok()).unwrap_err()
        });
        kept.cancel(from.recv().unwrap());
        assert_eq!(waits.join().unwrap(), "The server has ended.");
        assert_eq!(call(&kept, "end"), "The server has ended.");
        // The next question starts it again.
        assert_eq!(count(&all.get("a", "1", &line(), &[]).unwrap()), "1");
        assert!(all.get("c", "1", &["no-such-program".into()], &[]).is_err());
        all.end();
    }
}
