//! fledgent-memory: what the clients on this computer remember, grouped by project.
//! With `serve` it stays open and answers one JSON line for each line on stdin. It then reads
//! only what has changed since the last one. Changes go to the files that each client reads by
//! its own rules, and everything that is changed or removed is kept for a while.
mod block;
mod change;
mod clients;
mod files;
mod gist;
mod index;
mod kept;
mod known;
mod model;
mod note;
mod notes;
mod places;
mod search;
mod state;
mod team;
#[cfg(test)]
mod tests;
mod text;
mod texts;
mod tidy;
mod uses;

use fledgent_clients::Client;
use model::{Save, Where};
use serde::{Deserialize, Deserializer, Serialize};
use state::Index;
use std::{
    io::{self, BufRead, Read, Write},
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
        #[serde(default)]
        scope: Option<team::Scope>,
    },
    /// The same for the notes with these words.
    Search {
        place: String,
        text: String,
        count: usize,
        #[serde(default)]
        scope: Option<team::Scope>,
    },
    /// One note by the name that a session knows it by.
    Note {
        place: String,
        name: String,
        #[serde(default)]
        scope: Option<team::Scope>,
    },
    Team {
        place: String,
        member: String,
        request: team::Action,
        #[serde(default)]
        panel: bool,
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
    /// How often sessions have opened and changed the memories of one place or of all of them, and
    /// which of them together. Null when it is still as `rev` says. It looks for more by itself.
    Uses {
        #[serde(default)]
        place: Option<String>,
        #[serde(default)]
        rev: Option<String>,
        /// The folders with the logs of each client.
        logs: uses::Logs,
    },
    /// What has to be asked to find more, or only about what the last look has left out, or only for
    /// words that a search can find a memory by.
    Look {
        #[serde(default)]
        place: Option<String>,
        #[serde(default)]
        missed: bool,
        #[serde(default)]
        words: bool,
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
/// A session asking about one project should not evict the Memory page's cache.
#[derive(Default)]
struct Windows {
    all: Index,
    project: Index,
    uses: uses::Uses,
}
fn answer(cache: &mut Windows, line: &str) -> Result<String, String> {
    let q: Ask = serde_json::from_str(line).map_err(|_| "bad request".to_owned())?;
    let index = if q.at.focused() {
        if matches!(&q.question, Question::Known { .. }) {
            // A fresh session sees notes just saved by another client's process.
            cache.project.forget();
        }
        &mut cache.project
    } else {
        &mut cache.all
    };
    index.expect(q.changes);
    if let Question::Uses { place, rev, logs } = &q.question {
        cache.uses.look(&q.at.kept, &q.at.home, logs);
        index.read(&q.at);
        return text(index.uses(&mut cache.uses, place.as_deref(), rev.as_deref()));
    }
    // Concurrent clients can choose the same filename or update the same MEMORY.md.
    // Serialize just the file mutations and refresh from disk after obtaining the lock.
    let _guard = match &q.question {
        Question::Team { request: team::Action::List, .. } => None,
        Question::Team { .. }
        | Question::Save(_)
        | Question::Remove { .. }
        | Question::Restore { .. }
        | Question::Adopt { .. }
        | Question::Apply { .. } => {
            let lock = files::change_lock(&q.at.kept)?;
            index.forget();
            Some(lock)
        }
        _ => None,
    };
    use Question::{Home, Place, Tidy};
    // Somebody only wants to know whether there is anything new.
    match &q.question {
        Home { rev: Some(_) } | Place { rev: Some(_), .. } | Tidy { rev: Some(_), .. } => {
            index.glance(&q.at)
        }
        _ => index.read(&q.at),
    }
    reply(index, q.question)
}
fn reply(index: &mut Index, question: Question) -> Result<String, String> {
    let same = |rev: &Option<String>, now: &str| rev.as_deref() == Some(now);
    match question {
        Question::Home { rev } if same(&rev, &index.rev) => text(()),
        Question::Place { rev, .. } if same(&rev, &index.rev) => text(()),
        Question::Tidy { place, rev } if index.is_tidy(place.as_deref(), rev.as_deref()) => {
            text(())
        }
        question => {
            index.wake();
            about(index, question)
        }
    }
}
/// The answer, when everything is there that it needs.
fn about(index: &mut Index, question: Question) -> Result<String, String> {
    match question {
        Question::Home { .. } => text(index.home()),
        Question::Place { id: None, .. } => text(index.every()),
        Question::Place { id: Some(id), .. } => text(index.page(&id).ok_or(change::GONE)?),
        Question::Find { text: words, count, place } => {
            text(index.find(&words, count, place.as_deref()))
        }
        Question::Read { id } => text(index.full(&id).ok_or(change::GONE)?),
        Question::Known { place, client, room, scope } => {
            text(index.known_for(&place, client, room, scope.as_ref()))
        }
        Question::Search { place, text: words, count, scope } => {
            text(index.search_for(&place, &words, count, scope.as_ref()))
        }
        Question::Note { place, name, scope } => {
            text(index.noted_for(&place, &name, scope.as_ref()).ok_or(change::GONE)?)
        }
        Question::Team { place, member, request, panel } => {
            text(index.team(&place, &member, request, panel)?)
        }
        Question::Save(q) => text(index.save(&q)?),
        Question::Remove { id, seen } => text(index.remove(&id, seen.as_deref())?),
        Question::Adopt { place } => text(index.adopt(&place)?),
        Question::Restore { token } => text(index.undo(&token)?),
        Question::Tidy { place, rev } => text(index.tidy(place.as_deref(), rev.as_deref())?),
        Question::Look { place, missed, words } => {
            text(index.look_at(place.as_deref(), missed, words))
        }
        Question::Think(q) => text(index.think(&q)?),
        Question::Missed => text(index.missed()?),
        Question::Uses { .. } => unreachable!("it was answered before"),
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
    let mut index = Windows::default();
    for line in io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let reply = match catch_unwind(AssertUnwindSafe(|| answer(&mut index, &line))) {
            Ok(Ok(data)) => format!("{{\"data\":{data}}}"),
            Ok(Err(error)) => serde_json::json!({ "error": error }).to_string(),
            Err(_) => {
                index = Windows::default();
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
    // Messages of sessions go through the same check as memories.
    if std::env::args().nth(1).as_deref() == Some("secret") {
        let mut text = String::new();
        if io::stdin().read_to_string(&mut text).is_ok() {
            print!("{}", if fledgent_secret::has(&text) { "yes" } else { "no" });
            return;
        }
    }
    eprintln!("Usage: fledgent-memory serve | secret");
    std::process::exit(2);
}
