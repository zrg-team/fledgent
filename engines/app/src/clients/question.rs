//! One question to a client, in an empty folder and without anything that the user has set up.
use crate::{home::World, types::Client};
use parking_lot::Mutex;
use std::{
    collections::HashMap,
    fs,
    sync::LazyLock,
    time::{Duration, Instant, SystemTime},
};

/// Ask for local option help only. A failed or incomplete probe denies the
/// capability, even when a client executable was present.
pub(super) fn advertises(line: &[String], dir: &str, help: &[&str], required: &[&str]) -> bool {
    let Some(text) = super::start::asked(line, help, dir) else { return false };
    required.iter().all(|word| {
        text.split(|c: char| !c.is_ascii_alphanumeric() && c != '-').any(|part| part == *word)
    })
}

/// Several members often use one client. Never share the probe across an update
/// to the client binary or its npm entry point.
pub fn supported(client: Client, line: &[String], dir: &str) -> bool {
    type Checked = HashMap<Vec<String>, (Vec<SystemTime>, Instant, bool)>;
    static CHECKED: LazyLock<Mutex<Checked>> = LazyLock::new(Mutex::default);
    let modified =
        line.iter().map(|p| fs::metadata(p)?.modified()).collect::<std::io::Result<Vec<_>>>();
    let Ok(modified) = modified else {
        return false;
    };
    let mut key = line.to_vec();
    key.push(client.name().to_owned());
    let mut cache = CHECKED.lock();
    cache.retain(|_, (_, at, _)| at.elapsed() < Duration::from_secs(60));
    if let Some((files, _, ok)) = cache.get(&key) {
        if *files == modified {
            return *ok;
        }
    }
    drop(cache);
    let ok = super::own(client).can_answer(line, dir);
    CHECKED.lock().insert(key, (modified, Instant::now(), ok));
    ok
}

pub struct Question<'a> {
    pub world: &'a World,
    /// The project that it is about. No program from there may answer.
    pub root: &'a str,
    /// How the client is started.
    pub line: Vec<String>,
    /// The empty folder.
    pub room: &'a str,
    pub team: bool,
    pub prompt: &'a str,
}
/// How a client answers it.
pub struct Asking {
    pub line: Vec<String>,
    /// All variables, when they are not those of this program.
    pub env: Option<Vec<(String, String)>>,
    pub input: String,
    /// Finds the answer in what the client says. Without it the meter does, and also counts what the
    /// question has used, for a client that keeps no log of it.
    pub answer: Option<fn(&str) -> Option<String>>,
}
impl Question<'_> {
    /// The client gets these options, and the question as its input.
    pub fn with(self, options: &[&str]) -> Asking {
        let mut line = self.line;
        line.extend(options.iter().map(|o| o.to_string()));
        Asking { line, env: None, input: self.prompt.to_owned(), answer: None }
    }
}
