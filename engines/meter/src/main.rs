//! fledgent-meter: what the local agents used, what it cost and what their plans still allow.
//! Reads one JSON request on stdin and writes one JSON response on stdout.
mod clients;
mod plans;
mod receipt;
mod store;
mod usage;

use fledgent_clients::Each;
use fledgent_meter::rates::{self, Book, Custom};
use fledgent_scan::{
    places::{Places, Repo},
    progress,
};
use plans::{Live, Plan, Source};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    io,
    path::{Path, PathBuf},
};
use store::Store;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Request {
    Usage(Ask),
    Receipt(Reply),
}
/// Everything the Costs screen shows.
#[derive(Deserialize)]
struct Ask {
    store: PathBuf,
    home: String,
    neutral: Vec<String>,
    repos: Vec<Repo>,
    /// Client, native session and project of conversations started from Team.
    #[serde(default)]
    chats: Vec<[String; 3]>,
    rates: Vec<Custom>,
    /// Those that are absent were not asked for.
    clients: Each<Option<Source>>,
    /// Read the logs that changed. Otherwise the stored figures are used.
    scan: bool,
    /// Whether the clients are asked for the limits of their plans.
    live: Live,
    progress: bool,
}
/// The output of a client that Fledgent ran itself.
#[derive(Deserialize)]
struct Reply {
    store: PathBuf,
    client: String,
    agent: String,
    output: String,
    #[serde(default)]
    logged: bool,
}

fn run(q: Request) -> Result<Value, String> {
    let now = chrono::Utc::now().timestamp_millis();
    let fail = |e: rusqlite::Error| format!("The usage database failed: {e}");
    match q {
        Request::Usage(q) => {
            let mut store = Store::open(&q.store).map_err(fail)?;
            let dir = q.store.parent().unwrap_or(Path::new("."));
            let sources: Vec<_> =
                q.clients.iter().filter_map(|(c, source)| Some((c, source.as_ref()?))).collect();
            let old: Vec<_> = sources.iter().map(|(c, _)| store.plan(c.name())).collect();
            // The clients need seconds to answer, so they do it while the logs are read.
            let checked: Vec<Plan> = std::thread::scope(|s| {
                let checks: Vec<_> = sources
                    .iter()
                    .zip(old)
                    .map(|((client, source), old)| {
                        s.spawn(move || plans::check(*client, source, old, q.live, dir, now))
                    })
                    .collect();
                if q.scan {
                    if q.progress {
                        progress::report();
                    }
                    let done = usage::scan(&mut store, &sources, &q.home, now);
                    if q.progress {
                        progress::show();
                    }
                    done.map_err(fail)?;
                }
                Ok::<_, String>(checks.into_iter().filter_map(|c| c.join().ok()).collect())
            })?;
            for plan in checked.iter().filter(|p| p.last().is_some()) {
                store.save_plan(plan).map_err(fail)?;
                let told = q.live != Live::Never && !plan.failed;
                if let (true, Some(model)) = (told, &plan.model) {
                    store.name(&plan.client, model).map_err(fail)?;
                }
            }
            let (mut logs, own) = (store.logs().map_err(fail)?, store.calls().map_err(fail)?);
            // Attribute the session for this report only. Keep the original log intact.
            if !q.chats.is_empty() {
                let roots: std::collections::HashMap<_, _> =
                    q.repos.iter().map(|r| (&r.id, &r.root)).collect();
                let rooms: std::collections::HashMap<_, _> = q
                    .chats
                    .iter()
                    .filter_map(|[client, session, agent]| {
                        Some(((client, session), *roots.get(agent)?))
                    })
                    .collect();
                for log in &mut logs {
                    for m in &mut log.sessions {
                        if let Some(root) = rooms.get(&(&log.client, &m.session)) {
                            m.dir = Some((*root).clone());
                            m.routed = true;
                        }
                    }
                }
            }
            let book = Book(&q.rates);
            let places = Places::new(&q.repos, &q.neutral, &q.home);
            let usage = usage::report(store.scan(), &logs, &own, places, &book, checked, now);
            serde_json::to_value(usage).map_err(|e| e.to_string())
        }
        Request::Receipt(q) => {
            let Some(r) = receipt::read(&q.client, &q.output) else {
                return Ok(json!({ "text": null }));
            };
            // The answer is already paid for, so a problem with the database must not lose it.
            if !q.logged {
                let _ = Store::open(&q.store)
                    .and_then(|mut s| s.add(now, &q.agent, &q.client, &r.calls));
            }
            Ok(json!({ "text": r.text }))
        }
    }
}
fn main() {
    // A panic message can quote the text being read, so it is never printed.
    std::panic::set_hook(Box::new(|_| {}));
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get());
    let threads = std::env::var("FLEDGENT_SCAN_THREADS").ok().and_then(|v| v.parse().ok());
    let threads = threads.unwrap_or(cores.min(12));
    let _ = rayon::ThreadPoolBuilder::new().num_threads(threads).build_global();
    let asked = serde_json::from_reader(io::stdin().lock()).map_err(|_| "bad request".to_owned());
    match asked.and_then(run) {
        Ok(reply) => println!("{reply}"),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    }
}
