//! fledgent-scan: finds the local agent sessions of one project folder, or what was made in it.
//! Reads one JSON request on stdin and writes one JSON response on stdout.
//! It only reads logs. It never writes files, runs commands or opens connections.
use fledgent_clients::{Client, Each};
use fledgent_scan::{
    clients::own,
    files::{stamp, walk},
    log::{self, Found},
    progress, results,
    scope::Scope,
    session::{short, Digest},
};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    io::{self, BufWriter, Write},
    panic::{catch_unwind, AssertUnwindSafe},
    path::Path,
    sync::atomic::{AtomicUsize, Ordering},
};

/// `results` is a project folder to look through, and `works` one in which only files of a kind are wanted.
/// Everything else reads sessions.
#[derive(Deserialize)]
#[serde(untagged)]
enum Ask {
    Results { results: String },
    Works { works: String, kind: String },
    Sessions(Request),
}
#[derive(Serialize)]
#[serde(untagged)]
enum Answer {
    Results(results::Results),
    Works(Vec<results::Item>),
    Sessions(Response),
}
#[derive(Deserialize)]
struct Request {
    root: String,
    home: String,
    neutral: Vec<String>,
    /// Folders with logs, or databases. The clients that are absent were not asked for.
    #[serde(flatten)]
    places: Each<Option<Vec<String>>>,
    /// Starts every stamp, so the app can expire its cache.
    epoch: String,
    /// File key to stamp. Unchanged files are not read again.
    known: HashMap<String, String>,
    #[serde(default)]
    progress: bool,
}
#[derive(Serialize)]
struct Response {
    files: Vec<Entry>,
    /// Those from databases, which are never cached.
    sessions: Vec<Digest>,
    children: usize,
    missing: Vec<&'static str>,
    skipped: usize,
}
#[derive(Serialize)]
struct Entry {
    client: &'static str,
    key: String,
    stamp: String,
    /// Absent when the stamp was known.
    sessions: Option<Vec<Digest>>,
    child: bool,
}

/// None when the log can not be read or does not say where it ran.
fn entry(
    q: &Request,
    scope: &Scope,
    client: Client,
    path: &Path,
    size: u64,
    stamp: String,
) -> Option<Entry> {
    let key = short(&format!("{}{}", client.name(), path.to_string_lossy()));
    let mut entry = Entry { client: client.name(), key, stamp, sessions: None, child: false };
    if q.known.get(&entry.key) == Some(&entry.stamp) {
        progress::skip(size);
        return Some(entry);
    }
    // One damaged file must not hide the others.
    let read = || log::read(scope, client, path, size);
    entry.sessions = Some(match catch_unwind(AssertUnwindSafe(read)).ok()?.ok()? {
        Found::Unknown => return None,
        Found::Nothing => vec![],
        Found::Child => {
            entry.child = true;
            vec![]
        }
        Found::Sessions(list) => list,
    });
    Some(entry)
}
fn scan(q: &Request) -> io::Result<Response> {
    let scope = Scope::new(&q.root, &q.neutral, &q.home)?;
    let mut out =
        Response { files: vec![], sessions: vec![], children: 0, missing: vec![], skipped: 0 };
    let mut found: Each<bool> = Each::default();
    let (mut files, mut databases) = (vec![], vec![]);
    let places = || q.places.iter().filter_map(|(client, list)| Some((client, list.as_ref()?)));
    for (client, place) in places().flat_map(|(c, list)| list.iter().map(move |p| (c, p))) {
        let place = Path::new(place);
        let Ok(kind) = fs::symlink_metadata(place) else { continue };
        if kind.is_dir() {
            found[client] = true;
            let mut list = Vec::new();
            walk(place, &mut list, &mut out.skipped);
            list.sort();
            files.extend(list.into_iter().map(|p| (client, p)));
        } else if kind.is_file() {
            databases.push((client, place));
        }
    }
    let mut files: Vec<_> = files
        .into_par_iter()
        .enumerate()
        .map(|(at, (client, path))| (at, client, stamp(&q.epoch, &path).ok(), path))
        .collect();
    // Largest first, so that one huge log does not run alone at the end.
    files.sort_by_key(|(_, _, stamp, _)| std::cmp::Reverse(stamp.as_ref().map(|s| s.0)));
    let bytes = files.iter().filter_map(|f| f.2.as_ref()).map(|s| s.0).sum();
    progress::TOTAL.store(bytes, Ordering::Relaxed);
    progress::OF.store(files.len() as u64, Ordering::Relaxed);
    let next = AtomicUsize::new(0);
    let mut entries: Vec<(usize, Option<Entry>)> = rayon::broadcast(|_| {
        let take = || files.get(next.fetch_add(1, Ordering::Relaxed));
        std::iter::from_fn(take)
            .map(|(at, client, stamp, path)| {
                let read = |(size, stamp)| entry(q, &scope, *client, path, size, stamp);
                let entry = stamp.clone().and_then(read);
                // Sub-agents are not sessions of their own.
                let own = entry.as_ref().filter(|e| !e.child);
                let found = own.and_then(|e| e.sessions.as_ref()).map_or(0, Vec::len);
                progress::SESSIONS.fetch_add(found as u64, Ordering::Relaxed);
                progress::FILES.fetch_add(1, Ordering::Relaxed);
                (*at, entry)
            })
            .collect::<Vec<_>>()
    })
    .into_iter()
    .flatten()
    .collect();
    // Threads finish in any order, but the same logs must always give the same answer.
    entries.sort_by_key(|e| e.0);
    out.skipped += entries.iter().filter(|e| e.1.is_none()).count();
    out.files = entries.into_iter().filter_map(|e| e.1).collect();
    for (client, file) in databases {
        let Some(db) = own(client).database(&scope, file) else { continue };
        found[client] = true;
        out.sessions.extend(db.sessions);
        out.children += db.children;
        out.skipped += db.skipped;
    }
    out.missing = places().filter(|(c, _)| !found[*c]).map(|(c, _)| c.name()).collect();
    Ok(out)
}
fn main() {
    // A panic message can quote the text being read, so it is never printed.
    std::panic::set_hook(Box::new(|_| {}));
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get());
    let threads = std::env::var("FLEDGENT_SCAN_THREADS").ok().and_then(|v| v.parse().ok());
    let _ = rayon::ThreadPoolBuilder::new()
        .num_threads(threads.unwrap_or(cores.min(12)))
        .build_global();
    let result = serde_json::from_reader(io::stdin().lock())
        .map_err(|_| "bad request".to_owned())
        .and_then(|ask: Ask| {
            let q = match ask {
                Ask::Results { results } => {
                    return Ok(Answer::Results(results::find(Path::new(&results))))
                }
                Ask::Works { works, kind } => {
                    return Ok(Answer::Works(results::works(Path::new(&works), &kind)))
                }
                Ask::Sessions(q) => q,
            };
            if q.progress {
                progress::report();
            }
            let found = scan(&q).map_err(|e| e.kind().to_string());
            if q.progress {
                progress::show();
            }
            found.map(Answer::Sessions)
        });
    match result {
        Ok(r) => {
            let mut w = BufWriter::with_capacity(1 << 20, io::stdout().lock());
            if serde_json::to_writer(&mut w, &r).is_err() || w.flush().is_err() {
                std::process::exit(1);
            }
        }
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    }
}
