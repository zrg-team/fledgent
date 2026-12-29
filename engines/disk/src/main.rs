//! fledgent-disk: what the local agents keep on this computer, and how to get room back.
//! With `serve` it stays open and answers questions about the sessions, one JSON line for each
//! line on stdin. It then reads only what has changed since the last one. Without it, it reads
//! one request on stdin, measures or changes something, and writes one answer on stdout.
//!
//! A change only ever touches sessions that it has just found itself, and the parts that
//! `parts.rs` lists as free. Titles stay in memory, or in the note beside a compressed session.
mod archive;
mod claude;
mod codex;
mod folder;
mod index;
mod model;
mod opencode;
mod parts;
mod remove;

use fledgent_scan::progress;
use index::Index;
use model::{Change, Clean, Done, Query, Where};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    io::{self, BufRead, Write},
    panic::{catch_unwind, AssertUnwindSafe},
    time::UNIX_EPOCH,
};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Question {
    /// Counts and sizes of all sessions, by client, project and day.
    Totals,
    /// One page of the sessions that match.
    Sessions(Query),
    /// Only the IDs of the sessions that match.
    Ids(Query),
}
#[derive(Deserialize)]
struct Ask {
    at: Where,
    /// How many changes the app has made. After another one, the last look no longer counts.
    #[serde(default)]
    changes: u64,
    #[serde(flatten)]
    question: Question,
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Task {
    /// What else the clients keep, and the room on the disk.
    Parts {
        #[serde(default)]
        busy: HashSet<String>,
    },
    Change(Change),
    Clean(Clean),
}
#[derive(Deserialize)]
struct Request {
    at: Where,
    #[serde(default)]
    progress: bool,
    #[serde(flatten)]
    task: Task,
}

pub fn now() -> i64 {
    UNIX_EPOCH.elapsed().map_or(0, |d| d.as_millis() as i64)
}
fn value(v: impl serde::Serialize) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| e.to_string())
}
fn answer(index: &mut Index, line: &str) -> Result<Value, String> {
    let q: Ask = serde_json::from_str(line).map_err(|_| "bad request".to_owned())?;
    index.expect(q.changes);
    index.read(&q.at);
    match q.question {
        Question::Totals => value(index.totals()),
        Question::Sessions(q) => value(index.page(&q)),
        Question::Ids(q) => value(index.ids(&q)),
    }
}
fn serve() {
    let mut index = Index::default();
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let reply = match catch_unwind(AssertUnwindSafe(|| answer(&mut index, &line))) {
            Ok(Ok(data)) => json!({ "data": data }),
            Ok(Err(error)) => json!({ "error": error }),
            Err(_) => {
                index = Index::default();
                json!({ "error": "unexpected data" })
            }
        };
        let mut out = io::stdout().lock();
        if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
            break;
        }
    }
}
fn once() -> Result<Value, String> {
    let q: Request =
        serde_json::from_reader(io::stdin().lock()).map_err(|_| "bad request".to_owned())?;
    if q.progress {
        progress::report();
    }
    let done: Result<Value, String> = match q.task {
        Task::Parts { busy } => value(parts::measure(&q.at, &busy)),
        Task::Change(c) => value(change(&q.at, &c)?),
        Task::Clean(c) => value(clean(&q.at, &c)?),
    };
    if q.progress {
        progress::show();
    }
    done
}
fn change(at: &Where, c: &Change) -> Result<Done, String> {
    let mut index = Index::default();
    index.read(at);
    let items = index.pick(&c.ids);
    let mut done = match c.act {
        model::Act::Pack => archive::pack(at, items, &c.busy)?,
        model::Act::Unpack => archive::unpack(at, items)?,
        model::Act::Remove => remove::sessions(at, items, &c.busy, &c.run),
    };
    // Something else has moved or removed these since the page was shown.
    done.skipped += c.ids.len().saturating_sub(done.done + done.skipped + done.failed);
    Ok(done)
}
/// Everything that the user has ticked in one go.
fn clean(at: &Where, c: &Clean) -> Result<Done, String> {
    let mut done = parts::clear(at, &c.parts, &c.busy);
    if let Some(before) = c.pack {
        let mut index = Index::default();
        index.read(at);
        let old = Query { before: Some(before), packed: Some(false), ..Default::default() };
        let ids = index.ids(&old).ids;
        done.add(archive::pack(at, index.pick(&ids), &c.busy)?);
    }
    Ok(done)
}

fn main() {
    // A panic message can quote the text being read, so it is never printed.
    std::panic::set_hook(Box::new(|_| {}));
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get());
    let _ = rayon::ThreadPoolBuilder::new().num_threads(cores.min(12)).build_global();
    if std::env::args().nth(1).as_deref() == Some("serve") {
        return serve();
    }
    match once() {
        Ok(reply) => println!("{reply}"),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    }
}
