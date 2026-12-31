//! fledgent-skills: everything about agent skills that takes real work.
//! Reads one JSON request on stdin and writes one JSON response on stdout.
//! Logs are only read. Installs target either client skill folders or a private member folder
//! in app data. Nothing that belongs to a skill is ever run here. Only
//! `machine` starts something: well-known programs, to ask for their version.
mod bundled;
mod check;
mod clients;
mod compare;
mod fault;
mod folder;
mod install;
mod kit;
mod market;
mod package;
mod places;
mod programs;
mod projects;
mod scan;
mod stack;
mod store;
#[cfg(test)]
mod testing;
mod topic;
mod trash;
mod uses;
mod web;

use fault::{Fault, Result};
use fledgent_clients::Client;
use fledgent_scan::progress;
use kit::Agent;
use package::From;
use places::Homes;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    io::{self, BufWriter, Read, Write},
    path::{Path, PathBuf},
};
use store::Store;
use web::{Sites, Web};

#[derive(Deserialize)]
struct Request {
    /// The data folder of Fledgent.
    dir: PathBuf,
    homes: Homes,
    #[serde(default)]
    progress: bool,
    #[serde(default)]
    sites: Sites,
    #[serde(flatten)]
    op: Op,
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum Op {
    /// The skills of every agent. `scan` first reads the logs that changed.
    Kit {
        agents: Vec<Agent>,
        logs: Option<scan::Logs>,
    },
    Open {
        agent: Agent,
        name: String,
    },
    /// The names that a client would see, for a session that can not load skills itself.
    Names {
        agent: Agent,
        client: Client,
    },
    /// The skills that not all of these clients have, or not in the same version.
    Compare {
        agent: Agent,
        clients: Vec<Client>,
    },
    Keep {
        id: String,
        on: bool,
    },
    Test {
        hash: String,
        body: Value,
    },
    Remove {
        agent: Agent,
        ids: Vec<String>,
    },
    Restore {
        agent: Agent,
        id: String,
    },
    Install {
        agent: Agent,
        from: From,
        clients: Vec<Client>,
        user: bool,
        #[serde(default)]
        risk: bool,
    },
    InstallMember {
        from: From,
        key: String,
        risk: bool,
    },
    Market {
        agent: Option<Agent>,
        ask: market::Ask,
    },
    Notes {
        picks: Vec<market::Pick>,
    },
    Detail {
        agent: Option<Agent>,
        from: From,
    },
    /// Which of these programs this computer has.
    Programs {
        wants: Vec<programs::Want>,
        avoid: Vec<String>,
    },
    /// The same with their versions, and where a new project can go. `roots` holds the folders of
    /// the projects, the one that was added last at the end.
    Machine {
        wants: Vec<programs::Want>,
        roots: Vec<String>,
    },
}

fn run(q: Request) -> Result<Value> {
    match &q.op {
        Op::Programs { wants, avoid } => return give(programs::find(wants, avoid, None)),
        Op::Machine { wants, roots } => {
            let told = programs::Told::read(&q.dir);
            let (programs, places) = std::thread::scope(|s| {
                let places = s.spawn(|| projects::spots(Path::new(&q.homes.home), roots));
                (programs::find(wants, roots, Some(told)), places.join().unwrap_or_default())
            });
            return Ok(json!({ "programs": programs, "places": places }));
        }
        _ => {}
    }
    let mut store = Store::open(&q.dir)?;
    let homes = &q.homes;
    let web = || Web::new(&q.sites);
    match q.op {
        Op::Kit { agents, logs } => {
            if let Some(logs) = logs {
                if q.progress {
                    progress::report();
                }
                scan::run(&mut store, &logs)?;
                if q.progress {
                    progress::show();
                }
            }
            give(kit::build(&agents, homes, &store)?)
        }
        Op::Open { agent, name } => give(kit::open(&agent, homes, &name)?),
        Op::Names { agent, client } => {
            let all = kit::list(&agent, homes);
            let shown = all.iter().filter(|s| !s.manual && s.clients.contains(&client));
            give(
                shown
                    .map(
                        |s| json!({"name": s.name, "description": s.description, "called": s.called(), "plain": s.plain && s.called() == s.name}),
                    )
                    .collect::<Vec<_>>(),
            )
        }
        Op::Compare { agent, clients } => give(compare::compare(&agent, homes, &store, &clients)?),
        Op::Keep { id, on } => give(store.keep(&id, on)?),
        Op::Test { hash, body } => give(store.save_test(&hash, &body)?),
        Op::Remove { agent, ids } => {
            let all = kit::list(&agent, homes);
            let chosen: Vec<_> = all.iter().filter(|s| ids.contains(&s.id)).collect();
            if chosen.len() != ids.len() {
                return Err(Fault::new("skillNotFound"));
            }
            trash::remove(&store, &agent.root, &chosen)?;
            give(chosen.iter().map(|s| s.name.as_str()).collect::<Vec<_>>())
        }
        Op::Restore { agent, id } => give(trash::restore(&store, &agent.root, &id)?),
        Op::Install { agent, from, clients, user, risk } => {
            let order = install::Order { from: &from, clients: &clients, user, risk };
            give(install::run(&store, &web(), homes, &agent, &order)?)
        }
        Op::InstallMember { from, key, risk } => {
            give(install::member(&store, &web(), &from, &key, risk)?)
        }
        Op::Market { agent, ask } => {
            give(market::ask(&store, &web(), homes, agent.as_ref(), &ask)?)
        }
        Op::Notes { picks } => give(market::notes(&store, &web(), &picks)?),
        Op::Detail { agent, from } => {
            give(market::detail(&store, &web(), homes, agent.as_ref(), &from)?)
        }
        Op::Programs { .. } | Op::Machine { .. } => unreachable!("answered above"),
    }
}
fn give(value: impl Serialize) -> Result<Value> {
    serde_json::to_value(value).map_err(|e| Fault::new("skillStoreFailed").with("detail", e))
}
fn main() {
    // A panic message can quote the text being read, so it is never printed.
    std::panic::set_hook(Box::new(|_| {}));
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get());
    let _ = rayon::ThreadPoolBuilder::new().num_threads(cores.min(12)).build_global();
    let mut text = String::new();
    let request =
        io::stdin().lock().read_to_string(&mut text).ok().and_then(|_| {
            serde_json::from_str::<Request>(&text).map_err(|e| eprintln!("{e}")).ok()
        });
    let Some(request) = request else { std::process::exit(2) };
    // Problems that the user can act on are an answer too.
    let answer = match run(request) {
        Ok(data) => json!({ "data": data }),
        Err(fault) => json!({ "fault": fault }),
    };
    let mut w = BufWriter::with_capacity(1 << 20, io::stdout().lock());
    if serde_json::to_writer(&mut w, &answer).is_err() || w.flush().is_err() {
        std::process::exit(1);
    }
}
