//! fledgent-memory: what the clients on this computer remember, grouped by project.
//! With `serve` it stays open and answers one JSON line for each line on stdin. It then reads
//! only what has changed since the last one. Changes go to the files that each client reads by
//! its own rules, and everything that is changed or removed is kept for a while.
mod block;
mod change;
mod clients;
mod files;
mod index;
mod kept;
mod known;
mod model;
mod note;
mod notes;
mod places;
mod state;
#[cfg(test)]
mod tests;
mod text;
mod tidy;

use fledgent_clients::Client;
use model::{Save, Where};
use serde::{Deserialize, Deserializer, Serialize};
use state::Index;
use std::{
    io::{self, BufRead, Write},
    panic::{catch_unwind, AssertUnwindSafe},
    time::UNIX_EPOCH,
};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Question {
    /// All places and what is new in them. Null when it is still as `rev` says.
    Home {
        #[serde(default)]
        rev: Option<String>,
    },
    /// Everything in one place, in the same way. Without an ID it is what all places have.
    Place {
        #[serde(default)]
        id: Option<String>,
        #[serde(default)]
        rev: Option<String>,
    },
    Find {
        text: String,
        count: usize,
        /// Only in this place.
        #[serde(default)]
        place: Option<String>,
    },
    Read {
        id: String,
    },
    /// What this client does not know from its own memory, for the start of a session. Without a
    /// client it is everything. Null when the project does not share its memory.
    Known {
        place: String,
        #[serde(default)]
        client: Option<Client>,
        room: usize,
    },
    /// The same for the notes with these words.
    Search {
        place: String,
        text: String,
        count: usize,
    },
    /// One note by the name that a session knows it by.
    Note {
        place: String,
        name: String,
    },
    Save(Save),
    Remove {
        id: String,
        #[serde(default)]
        seen: Option<String>,
    },
    Restore {
        token: String,
    },
    /// What Fledgent told a project itself becomes notes that all of its clients share.
    Adopt {
        place: String,
    },
    /// What could be better in one place or in all of them. Null when it is still as `rev` says.
    Tidy {
        #[serde(default)]
        place: Option<String>,
        #[serde(default)]
        rev: Option<String>,
    },
    /// What has to be asked to find more, or only about what the last look has left out.
    Look {
        #[serde(default)]
        place: Option<String>,
        #[serde(default)]
        missed: bool,
    },
    /// The questions about it, and with all answers what came of them.
    Think(tidy::Think),
    Missed,
    /// What can be done now without the user, everywhere or only in this place.
    Due {
        #[serde(default)]
        place: Option<String>,
    },
    Apply {
        place: String,
        change: String,
        #[serde(default)]
        auto: bool,
        /// The place of the memory that is right, when they disagree.
        #[serde(default)]
        right: Option<usize>,
    },
    /// The user wants it as it is.
    Leave {
        place: String,
        change: String,
        /// The user has thought about it again.
        #[serde(default)]
        back: bool,
    },
    /// Whether it works without the user, everywhere or in this place.
    Auto {
        #[serde(default)]
        place: Option<String>,
        on: bool,
        /// Null is the client that has written most of them.
        #[serde(default, deserialize_with = "given")]
        client: Option<Option<Client>>,
        #[serde(default)]
        language: String,
    },
}
/// Tells a value that is null from one that is missing.
fn given<'a, D: Deserializer<'a>, T: Deserialize<'a>>(value: D) -> Result<Option<T>, D::Error> {
    T::deserialize(value).map(Some)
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

pub fn now() -> i64 {
    UNIX_EPOCH.elapsed().map_or(0, |d| d.as_millis() as i64)
}
fn text(v: impl Serialize) -> Result<String, String> {
    serde_json::to_string(&v).map_err(|e| e.to_string())
}
pub fn answer(index: &mut Index, line: &str) -> Result<String, String> {
    let q: Ask = serde_json::from_str(line).map_err(|_| "bad request".to_owned())?;
    index.expect(q.changes);
    index.read(&q.at);
    reply(index, q.question)
}
fn reply(index: &mut Index, question: Question) -> Result<String, String> {
    let same = |rev: &Option<String>, now: &str| rev.as_deref() == Some(now);
    match question {
        Question::Home { rev } if same(&rev, &index.rev) => text(()),
        Question::Place { rev, .. } if same(&rev, &index.rev) => text(()),
        Question::Home { .. } => text(index.home()),
        Question::Place { id: None, .. } => text(index.every()),
        Question::Place { id: Some(id), .. } => text(index.page(&id).ok_or(change::GONE)?),
        Question::Find { text: words, count, place } => {
            text(index.find(&words, count, place.as_deref()))
        }
        Question::Read { id } => text(index.full(&id).ok_or(change::GONE)?),
        Question::Known { place, client, room } => text(index.known(&place, client, room)),
        Question::Search { place, text: words, count } => text(index.search(&place, &words, count)),
        Question::Note { place, name } => text(index.noted(&place, &name).ok_or(change::GONE)?),
        Question::Save(q) => text(index.save(&q)?),
        Question::Remove { id, seen } => text(index.remove(&id, seen.as_deref())?),
        Question::Adopt { place } => text(index.adopt(&place)?),
        Question::Restore { token } => text(index.undo(&token)?),
        Question::Tidy { place, rev } => text(index.tidy(place.as_deref(), rev.as_deref())?),
        Question::Look { place, missed } => text(index.look_at(place.as_deref(), missed)),
        Question::Think(q) => text(index.think(&q)?),
        Question::Missed => text(index.missed()?),
        Question::Due { place } => text(index.due(place.as_deref())?),
        Question::Apply { place, change, auto, right } => {
            text(index.apply(&place, &change, auto, right)?)
        }
        Question::Leave { place, change, back } => text(index.leave(&place, &change, back)?),
        Question::Auto { place, on, client, language } => {
            text(index.switch(place.as_deref(), on, client, language)?)
        }
    }
}
fn serve() {
    let mut index = Index::default();
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let reply = match catch_unwind(AssertUnwindSafe(|| answer(&mut index, &line))) {
            Ok(Ok(data)) => format!("{{\"data\":{data}}}"),
            Ok(Err(error)) => serde_json::json!({ "error": error }).to_string(),
            Err(_) => {
                index = Index::default();
                "{\"error\":\"unexpected data\"}".to_owned()
            }
        };
        let mut out = io::stdout().lock();
        if writeln!(out, "{reply}").and_then(|_| out.flush()).is_err() {
            break;
        }
    }
}

fn main() {
    // A panic message can quote the text being read, so it is never printed.
    std::panic::set_hook(Box::new(|_| {}));
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get());
    let _ = rayon::ThreadPoolBuilder::new().num_threads(cores.min(12)).build_global();
    if std::env::args().nth(1).as_deref() == Some("serve") {
        return serve();
    }
    eprintln!("Usage: fledgent-memory serve");
    std::process::exit(2);
}
