//! fledgent-live: what the agents of one project folder are doing right now.
//! Stays open and answers one JSON line on stdout for each JSON line on stdin, so that each
//! look reads only what is new. It only reads. It never writes files, stops programs or opens
//! connections, and it ends when stdin does. Only for a file that a log names without its changes it
//! asks Git for the last commit.
//! With `find` it is another one of its kind for searching, and with `made` one for the files and the
//! work of sessions, and with `docker` one for containers. They take longer, and so a look never waits
//! for them.
//! Only `end` changes something: it closes one client in another terminal, or stops one command or
//! server, also for one request. The one for containers can also stop and start a container.
mod acts;
mod asks;
mod clients;
mod docker;
mod end;
mod find;
mod gauge;
mod held;
mod made;
mod model;
mod ports;
mod procs;
mod rows;
mod runs;
mod servers;
mod services;
mod track;
mod trees;
mod view;
mod watch;
mod work;

/// Shared with the other programs that read logs.
use fledgent_scan::text;
use made::{Makers, Writers, Wrote};
use serde_json::json;
use std::{
    io::{self, BufRead, Write},
    panic::{catch_unwind, AssertUnwindSafe},
    time::UNIX_EPOCH,
};
use watch::{Ask, Watches};
use work::Works;

#[derive(serde::Deserialize)]
#[serde(untagged)]
enum Question {
    View(view::Ask),
    Compacts(find::compacts::Ask),
    Find(find::Ask),
    Work(work::Ask),
    Wrote(Wrote),
    Made(made::Made),
    Docker(docker::Ask),
    Runs(runs::Ask),
    Look(Ask),
}
fn now() -> i64 {
    UNIX_EPOCH.elapsed().map_or(0, |d| d.as_millis() as i64)
}
fn end_one() {
    let request = serde_json::from_reader(io::stdin().lock()).map_err(|_| "bad request".to_owned());
    match request.and_then(|q| end::end(&q, now())) {
        Ok(()) => println!("{}", json!({ "ended": true })),
        Err(why) => println!("{}", json!({ "ended": false, "why": why })),
    }
}
/// A look takes little work, but the page waits for it. While agents build and test with all
/// processors, this makes it two to three times as fast.
fn hurry() {
    #[cfg(windows)]
    // SAFETY: the handle stands for this program itself and is always valid.
    unsafe {
        use windows_sys::Win32::System::Threading::*;
        let own = GetCurrentProcess();
        if GetPriorityClass(own) == NORMAL_PRIORITY_CLASS {
            SetPriorityClass(own, ABOVE_NORMAL_PRIORITY_CLASS);
        }
    }
}
fn main() {
    // A panic message can quote the text being read, so it is never printed.
    std::panic::set_hook(Box::new(|_| {}));
    let task = std::env::args().nth(1);
    if task.as_deref() == Some("end") {
        hurry();
        return end_one();
    }
    // The others take all processors for a moment, so they do not go before other programs.
    if task.is_none() {
        hurry();
        // The first look at many logs leaves most of the computer to the others.
        let _ = rayon::ThreadPoolBuilder::new().num_threads(4).build_global();
    }
    let mut watches = Watches::default();
    let (mut makers, mut works) = (Makers::default(), Works::default());
    let mut writers = Writers::default();
    let mut docker = docker::Docker::default();
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let now = now();
        let look = || -> Result<serde_json::Value, String> {
            let bad = |_| "bad request".to_owned();
            let q: Question = serde_json::from_str(&line).map_err(bad)?;
            let json = |e: serde_json::Error| e.to_string();
            match q {
                Question::View(q) => serde_json::to_value(view::view(&q)?).map_err(json),
                Question::Compacts(q) => {
                    serde_json::to_value(find::compacts::read(&q)).map_err(json)
                }
                Question::Find(q) => serde_json::to_value(find::find(&q)).map_err(json),
                Question::Work(q) => serde_json::to_value(works.tell(&q, now)).map_err(json),
                Question::Wrote(q) => serde_json::to_value(writers.wrote(&q)).map_err(json),
                Question::Made(q) => serde_json::to_value(makers.made(&q)?).map_err(json),
                Question::Docker(q) => docker.answer(&q, now),
                Question::Runs(q) => serde_json::to_value(watches.runs(&q, now)).map_err(json),
                Question::Look(q) if !q.roots.is_empty() => {
                    serde_json::to_value(watches.looks(&q, now)).map_err(json)
                }
                Question::Look(q) => {
                    let live = watches.look(&q, now).map_err(|e| e.kind().to_string())?;
                    serde_json::to_value(live).map_err(json)
                }
            }
        };
        let reply = match catch_unwind(AssertUnwindSafe(look)) {
            Ok(Ok(results)) if task.as_deref() == Some("made") => results,
            Ok(Ok(live)) => json!({ "live": live }),
            Ok(Err(error)) => json!({ "error": error }),
            Err(_) => {
                // Half of an update can be missing, so start over.
                (watches, makers, works, docker) = Default::default();
                writers = Writers::default();
                json!({ "error": "unexpected data" })
            }
        };
        let mut out = io::stdout().lock();
        if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
            break;
        }
    }
}
