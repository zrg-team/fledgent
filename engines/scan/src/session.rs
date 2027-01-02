//! Folds the rows of one log into the few facts Fledgent keeps.
use crate::scope::{bare, Move, Place, Scope};
use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
};

/// Must match `short` in engines/app/src/project.rs, because session ids are stored with approvals.
pub fn short(text: &str) -> String {
    Sha256::digest(text.as_bytes())[..8].iter().map(|b| format!("{b:02x}")).collect()
}

#[derive(Clone, Copy, Default, PartialEq, Debug, Serialize, Deserialize)]
pub struct Tokens {
    pub input: u64,
    pub output: u64,
    pub read: u64,
    /// Every cache write, the long ones included.
    pub write: u64,
    /// The part of `write` that is kept for an hour or longer. It costs more.
    pub long: u64,
}
impl Tokens {
    pub fn any(&self) -> bool {
        self.input + self.output + self.read + self.write > 0
    }
    pub fn prompt(&self) -> u64 {
        self.input + self.read + self.write
    }
    pub fn add(&mut self, t: &Tokens) {
        self.input += t.input;
        self.output += t.output;
        self.read += t.read;
        self.write += t.write;
        self.long += t.long;
    }
    pub fn key(&self) -> String {
        format!("{}/{}/{}/{}", self.input, self.output, self.read, self.write)
    }
}
/// The usage of one model call.
#[derive(Clone, Default, PartialEq, Debug, Serialize, Deserialize)]
pub struct Sample {
    pub key: String,
    pub at: Option<i64>,
    pub model: String,
    pub tokens: Tokens,
    /// The amount the client wrote in its log, when it did.
    pub usd: Option<f64>,
    /// Surcharge on every token of this call, for example for fast mode.
    pub factor: f64,
    /// A sub-agent made this call.
    pub side: bool,
}
/// The usage of one session in any folder, for the cost report. It holds no text.
#[derive(Clone, Default, PartialEq, Debug, Serialize, Deserialize)]
pub struct Metered {
    pub session: String,
    /// The session this log was forked from. Its first calls can be copies.
    pub parent: Option<String>,
    pub dir: Option<String>,
    /// It ran through the Freehand tool, so Fledgent started it.
    pub routed: bool,
    pub samples: Vec<Sample>,
}
/// One session as sent to the app. Texts and commands are only candidates: the rules for what may be
/// stored are in engines/app/src/rules.rs and are applied there.
#[derive(Serialize)]
pub struct Digest {
    pub sid: String,
    pub at: Option<i64>,
    pub limited: bool,
    pub texts: Vec<String>,
    pub checks: Vec<(String, bool)>,
}

#[derive(Default)]
pub struct Session {
    pub id: String,
    pub at: Option<i64>,
    texts: Vec<String>,
    said: HashSet<String>,
    calls: HashMap<String, Call>,
    checks: Vec<(String, bool)>,
    checked: HashMap<String, usize>,
    samples: Vec<Sample>,
    metered: HashMap<String, usize>,
    routed: bool,
}
struct Call {
    command: String,
    routed: bool,
}
impl Session {
    pub fn new(id: String) -> Self {
        Session { id, ..Default::default() }
    }
    pub fn say(&mut self, text: String) {
        if self.said.insert(text.clone()) {
            self.texts.push(text);
        }
    }
    pub fn call(&mut self, id: String, command: String, routed: bool) {
        self.routed |= routed;
        self.calls.insert(id, Call { command, routed });
    }
    pub fn route(&mut self) {
        self.routed = true;
    }
    pub fn finish(&mut self, id: &str, outcome: Outcome) {
        if let Some(call) = self.calls.get(id) {
            let ok = if call.routed { outcome.routed } else { outcome.native };
            let command = call.command.clone();
            self.ran(command, ok);
        }
    }
    /// One failure outweighs any number of passes.
    pub fn ran(&mut self, command: String, ok: Option<bool>) {
        let Some(ok) = ok else { return };
        if !plain(&command) {
            return;
        }
        match self.checked.get(&command) {
            Some(&i) => self.checks[i].1 &= ok,
            None => {
                self.checked.insert(command.clone(), self.checks.len());
                self.checks.push((command, ok));
            }
        }
    }
    /// `id` names the call. The key of `row` is set from it.
    pub fn meter(&mut self, id: &str, mut row: Sample) {
        if !row.tokens.any() && row.usd.unwrap_or(0.0) == 0.0 {
            return;
        }
        row.key = short(id);
        row.at = row.at.or(self.at);
        // Clients write a reply in parts. The last part has the final counts.
        match self.metered.get(&row.key) {
            Some(&i) => {
                row.usd = row.usd.or(self.samples[i].usd);
                row.at = row.at.or(self.samples[i].at);
                self.samples[i] = row;
            }
            None => {
                self.metered.insert(row.key.clone(), self.samples.len());
                self.samples.push(row);
            }
        }
    }
    pub fn metered(&self, id: &str) -> bool {
        self.metered.contains_key(&short(id))
    }
    pub fn usage(self, dir: Option<String>, parent: Option<String>) -> Metered {
        Metered { session: self.id, parent, dir, routed: self.routed, samples: self.samples }
    }
    pub fn digest(self, client: &str, limited: bool) -> Digest {
        Digest {
            sid: format!("{client}-{}", short(&self.id)),
            at: self.at,
            limited,
            texts: if limited { vec![] } else { self.texts },
            checks: if limited { vec![] } else { self.checks },
        }
    }
}
/// A check command is one short line. The app applies the exact allow-list.
fn plain(command: &str) -> bool {
    command.len() <= 128 && !command.trim().contains('\n')
}

/// The result of a command, read both ways, since only the call says which one applies.
#[derive(Clone, Copy, Default)]
pub struct Outcome {
    pub native: Option<bool>,
    pub routed: Option<bool>,
}

/// The app was called RepoAgent before, and old logs still say so.
const NAMES: [&str; 2] = ["Fledgent", "RepoAgent"];
/// The first name is the one in packages/contracts/clients. The others are from before.
const SERVERS: [&str; 3] = ["fledgent", "fledgent_freehand", "repoagent_freehand"];

/// Whether a tool is the Bash of Freehand. Clients write its server in `name` or in `space`.
pub fn is_freehand(space: &str, name: &str) -> bool {
    let full = if space.is_empty() { name.to_owned() } else { format!("{space}__{name}") };
    let tool = full.strip_prefix("mcp__").unwrap_or(&full);
    let bash = |t: &str| matches!(t, "__Bash" | "__bash" | "_bash");
    SERVERS.iter().filter_map(|s| tool.strip_prefix(s)).any(bash)
}

/// Keeps text that could be a rule or a request: one line, at most 240 characters.
/// Anything longer can not pass `rule` in engines/app/src/rules.rs.
/// What another session has sent is not the word of the user, so it is none of them.
pub fn utterance(text: &str) -> Option<String> {
    if fledgent_clients::message::is(text) {
        return None;
    }
    let short = |s: &str| {
        let s = s.trim();
        (!s.is_empty() && s.len() <= 4096 && !s.contains('\n')).then(|| s.to_owned())
    };
    for name in NAMES {
        let start = format!("[{name} project guidance]");
        if text.starts_with(&start) {
            // Keep the marker, so the app knows that this text followed our own guidance.
            let end = format!("[/{name}]");
            let rest = short(text.split(&end).nth(1)?)?;
            return Some(format!("{start}\n{end}{rest}"));
        }
    }
    short(text)
}

/// Only the final Freehand status line is evidence. A denied call is never a pass.
pub fn freehand(text: &str) -> Option<bool> {
    let last = text.trim_end().rsplit('\n').next()?;
    if let Some(s) = last.strip_prefix("[killed after ").and_then(|s| s.strip_suffix("s timeout]"))
    {
        return (!s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())).then_some(false);
    }
    let (code, time) = last.strip_prefix("[exit ")?.strip_suffix("s]")?.split_once(", ")?;
    time.bytes().all(|b| b.is_ascii_digit() || b == b'.').then_some(())?;
    code.parse::<i64>().ok().map(|n| n == 0)
}

/// Follows where a session works, starting from the folder it was opened in.
pub struct Trail<'a> {
    scope: &'a Scope,
    seen: HashMap<PathBuf, Place>,
    cwd: Option<PathBuf>,
    /// The first folder, where the session was opened.
    pub home: Option<PathBuf>,
    /// None until the log names a folder, then whether it is this project.
    pub ours: Option<bool>,
    /// The session also worked in another folder.
    pub crossed: bool,
}
impl<'a> Trail<'a> {
    pub fn new(scope: &'a Scope) -> Self {
        Trail { scope, seen: HashMap::new(), cwd: None, home: None, ours: None, crossed: false }
    }
    fn place(&mut self, dir: &Path) -> Place {
        if let Some(p) = self.seen.get(dir) {
            return *p;
        }
        let place = self.scope.place(dir);
        self.seen.insert(dir.to_owned(), place);
        place
    }
    /// The session's own folder. The first one is its home.
    pub fn at(&mut self, dir: &str) {
        if self.cwd.as_deref().is_some_and(|c| c.as_os_str() == dir) {
            return;
        }
        let Some(dir) = self.scope.expand(self.cwd.as_deref().unwrap_or(Path::new("")), dir) else {
            return;
        };
        let place = self.place(&dir);
        match self.ours {
            None => {
                self.ours = Some(place == Place::Inside && dir.is_absolute());
                self.home = Some(dir.clone());
            }
            Some(_) => self.crossed |= place == Place::Outside,
        }
        self.cwd = Some(dir);
    }
    /// A folder used by one command.
    pub fn visit(&mut self, dir: &str) {
        if self.crossed || self.scope.any {
            return;
        }
        if let Some(d) = self.cwd.as_deref().and_then(|c| self.scope.expand(c, dir)) {
            self.crossed |= self.place(&d) == Place::Outside;
        }
    }
    pub fn bare(&self, command: &str) -> String {
        if self.scope.any {
            return String::new();
        }
        let root = |to: &str| {
            let at = self.cwd.as_deref().and_then(|c| self.scope.expand(c, to));
            at.is_some_and(|p| self.scope.is_root(&p))
        };
        bare(command, root).to_owned()
    }
    pub fn touch(&mut self, file: &str) {
        if self.crossed || self.scope.any {
            return;
        }
        if let Some(f) = self.cwd.as_deref().and_then(|c| self.scope.expand(c, file)) {
            self.crossed |= self.place(f.parent().unwrap_or(&f)) == Place::Outside;
        }
    }
    pub fn walk(&mut self, moves: &[Move]) {
        if self.scope.any {
            return;
        }
        let Some(mut at) = self.cwd.clone() else { return };
        for m in moves {
            if self.crossed {
                return;
            }
            let Some(to) = self.scope.expand(&at, &m.to) else { continue };
            self.crossed |= self.place(&to) == Place::Outside;
            if !m.stays {
                at = to;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hashes_like_the_app() {
        assert_eq!(short("abc"), "ba7816bf8f01cfea");
    }
    #[test]
    fn freehand_status() {
        assert_eq!(freehand("ok\n[exit 0, 1.0s]\n"), Some(true));
        assert_eq!(freehand("[exit -1, 12.5s]"), Some(false));
        assert_eq!(freehand("[killed after 30s timeout]"), Some(false));
        assert_eq!(freehand("[exit 0, 1.0s]\nTool requires approval"), None);
        assert_eq!(freehand("said [exit 0, 1.0s]"), None);
    }
    #[test]
    fn one_failure_withdraws_a_check() {
        let mut s = Session::default();
        for ok in [Some(true), Some(false), None, Some(true)] {
            s.ran("npm test".into(), ok);
        }
        assert_eq!(s.checks, [("npm test".to_string(), false)]);
    }
}
