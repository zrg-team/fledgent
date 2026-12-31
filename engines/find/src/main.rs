//! fledgent-find: the search of the app. It ranks names, finds files of a project by their names,
//! and finds words in them. It stays open and answers one JSON line on stdout for each line on
//! stdin, so it keeps the lists of files while somebody types. It only reads, writes no files, opens
//! no connections, and it ends when stdin does.
mod files;
mod fit;
mod lines;
mod names;
mod running;

use files::Files;
use serde::{Deserialize, Serialize};
use std::{
    io::{self, BufRead, Write},
    panic::{catch_unwind, AssertUnwindSafe},
    sync::{
        atomic::{AtomicUsize, Ordering},
        mpsc::channel,
        Arc,
    },
    thread,
};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Question {
    /// Which of these names fit.
    Names(names::Ask),
    /// Nodes on the Running map, including matches that need their context.
    Running(running::Ask),
    /// Files by their names. Without a word, those that were changed last.
    Files(files::Ask),
    /// Files by their text.
    Lines(lines::Ask),
}
fn text(v: impl Serialize) -> Result<String, String> {
    serde_json::to_string(&v).map_err(|e| e.to_string())
}
fn answer(files: &Files, line: &str, newer: &(dyn Fn() -> bool + Sync)) -> Result<String, String> {
    match serde_json::from_str(line).map_err(|_| "bad request".to_owned())? {
        Question::Names(q) => text(names::find(&q)),
        Question::Running(q) => text(running::find(q)),
        Question::Files(q) => text(files.find(&q)),
        Question::Lines(q) => text(lines::find(files, &q, newer)),
    }
}

fn main() {
    // A panic message can quote the text being read, so it is never printed.
    std::panic::set_hook(Box::new(|_| {}));
    let cores = thread::available_parallelism().map_or(4, |n| n.get());
    let _ = rayon::ThreadPoolBuilder::new().num_threads((cores / 2).clamp(2, 12)).build_global();
    // Whoever types goes on while their last question is being answered.
    let waiting = Arc::new(AtomicUsize::new(0));
    let (send, lines) = channel::<String>();
    let count = waiting.clone();
    thread::spawn(move || {
        for line in io::stdin().lock().lines().map_while(Result::ok) {
            count.fetch_add(1, Ordering::SeqCst);
            if send.send(line).is_err() {
                break;
            }
        }
    });
    let mut files = Files::default();
    for line in lines {
        waiting.fetch_sub(1, Ordering::SeqCst);
        let newer = || waiting.load(Ordering::Relaxed) > 0;
        let reply = match catch_unwind(AssertUnwindSafe(|| answer(&files, &line, &newer))) {
            Ok(Ok(data)) => format!("{{\"data\":{data}}}"),
            Ok(Err(error)) => serde_json::json!({ "error": error }).to_string(),
            Err(_) => {
                files = Files::default();
                "{\"error\":\"unexpected data\"}".to_owned()
            }
        };
        let mut out = io::stdout().lock();
        if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
            break;
        }
    }
}
