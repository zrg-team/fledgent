//! How much work there is in a session, which files it has changed, and what needs a look. All of it
//! is counted in the logs of the clients, and no model is asked. Reading a long log for the first
//! time can take seconds, so the look at what runs does not wait for this: it is a question of its
//! own, and a session that is not read yet has no answer until the next one.
pub mod commands;
mod commit;
pub mod files;

use crate::{
    clients::{own, Homes},
    track::{Read, Tail},
    trees,
};
use files::{alike, Edit, File, Roots, Row, Shown};
use fledgent_clients::Client;
use fledgent_meter::rates::{Book, Custom};
use fledgent_scan::{
    read::{lines, Blocks},
    session::Tokens,
    text::short,
};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet, VecDeque},
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

/// The page gets an answer after about this time, also when a log is not read to its end.
const WAIT: Duration = Duration::from_millis(1200);
/// A session that nobody asked about for this long is forgotten.
const FORGET: Duration = Duration::from_secs(120);
const BLOCK: usize = 1 << 20;
/// Nothing happened for longer than this, so nobody worked.
const PAUSE: i64 = 5 * 60_000;
/// The same command failed this often in a row.
const AGAIN: u32 = 3;
/// A warning that is older says nothing about now.
const RECENT: i64 = 30 * 60_000;
/// Two sessions that change the same file within this time can get into each other's way.
const MEET: i64 = 60 * 60_000;

#[derive(Deserialize)]
pub struct Ask {
    /// The sessions, in the order of the answer.
    work: Vec<Of>,
    #[serde(default)]
    root: PathBuf,
    /// Prices that the user has entered.
    #[serde(default)]
    rates: Value,
    /// Sessions of the past: all is read however long it takes, and nothing is remembered.
    #[serde(default)]
    whole: bool,
    /// A file to read. Then the answer is only what the first session has changed in it.
    #[serde(default)]
    file: Option<String>,
    #[serde(flatten)]
    homes: Homes,
}
#[derive(Deserialize, Clone, PartialEq)]
struct Of {
    client: Client,
    key: String,
    /// Its client runs, so the time until now can count as well.
    #[serde(default)]
    runs: bool,
}

/// The figures of a session. What its client does not write down is absent.
#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Work {
    /// What the user has asked for.
    turns: u32,
    /// Blocks of thinking, and the tokens that went into them.
    thinking: Option<u32>,
    thought: Option<u64>,
    /// How long it has really worked, without the time in which it waited or rested.
    active: i64,
    fresh: u64,
    written: u64,
    read: u64,
    out: u64,
    /// The part of fresh, written and out that its sub-agents have used.
    helped: u64,
    helpers: u32,
    failed: Option<u32>,
    /// By the list prices. Absent when the price of one of its models is not known.
    usd: Option<f64>,
}
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Sign {
    /// The same command fails again and again.
    Loop { what: String, count: u32 },
    /// Another session changes the same file.
    Clash { what: String, other: String },
}
#[derive(Serialize)]
pub struct Told {
    client: Client,
    key: String,
    work: Work,
    /// How many files it has changed itself.
    changed: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    files: Option<Vec<Row>>,
    signs: Vec<Sign>,
}
#[derive(Serialize)]
#[serde(untagged)]
pub enum Answer {
    /// Nothing in the place of a session that is not read to its end yet, or that has no log.
    All {
        sessions: Vec<Option<Told>>,
        /// Whether asking again soon would say more.
        more: bool,
    },
    File {
        file: Option<Shown>,
        /// The selected file has this path in the primary checkout.
        project: bool,
    },
}

/// One call of a model.
struct Call {
    tokens: Tokens,
    thought: Option<u64>,
    usd: Option<f64>,
    side: bool,
}
/// A tool that has not answered yet.
#[derive(Default)]
pub struct Step {
    pub at: i64,
    /// Empty when it is no command.
    pub script: String,
    /// The file that it is going to change.
    pub path: Option<String>,
    /// It waits for the user, and that is no work.
    pub asks: bool,
    /// Of a sub-agent. Its time is not that of the session.
    pub side: bool,
}
/// Everything that the logs of one session have said so far. The file of each client in `clients`
/// reads its lines and calls the functions of this.
#[derive(Default)]
pub struct Tally {
    client: &'static str,
    rates: Vec<Custom>,
    roots: Roots,
    /// How far each log was read.
    logs: HashMap<PathBuf, Tail>,
    replaced: bool,
    /// A log was found.
    known: bool,
    turns: u32,
    thinking: u32,
    failed: u32,
    helpers: usize,
    calls: HashMap<u64, Call>,
    steps: HashMap<String, Step>,
    /// Things that a log can say twice.
    seen: HashSet<u64>,
    active: i64,
    busy: bool,
    last: i64,
    /// Commands that failed: how often in a row, and when.
    fails: HashMap<String, (u32, i64)>,
    files: HashMap<String, File>,
    /// What a client needs to understand the next line of a log, or to see that nothing is new.
    note: HashMap<PathBuf, String>,
    /// The log that is read right now.
    log: PathBuf,
}
type Fold = fn(&mut Tally, bool, &[u8]);
fn hash(of: impl Hash) -> u64 {
    let mut state = DefaultHasher::new();
    of.hash(&mut state);
    state.finish()
}
impl Tally {
    fn new(client: Client, roots: Roots, rates: &Value) -> Self {
        let rates = Vec::<Custom>::deserialize(rates).unwrap_or_default();
        Tally { client: client.name(), roots, rates, ..Default::default() }
    }
    /// Reads what is new in a log. `side` is for the log of a sub-agent. False when time was over.
    pub fn log(&mut self, path: &Path, side: bool, until: Option<Instant>, fold: Fold) -> bool {
        self.known = true;
        self.log = path.to_owned();
        let old = self.logs.remove(path);
        if path.extension().is_some_and(|e| e == "zst") {
            // Nobody writes to a compressed one any more.
            if old.is_none() {
                let Ok(mut blocks) = Blocks::open(path, 0) else { return true };
                while let Ok(Some(block)) = blocks.next(BLOCK) {
                    lines(&block).for_each(|line| fold(self, side, line));
                }
            }
            self.logs.insert(path.to_owned(), old.unwrap_or_default());
            return true;
        }
        let mut tail = old.unwrap_or_default();
        let read = tail.read_until(path, until, |line| fold(self, side, line));
        self.logs.insert(path.to_owned(), tail);
        self.replaced |= matches!(read, Ok(Read::Replaced));
        !matches!(read, Ok(Read::Part))
    }
    pub fn helpers(&mut self, count: usize) {
        self.helpers = count;
    }
    /// Whether this is the first time that it is said.
    pub fn first(&mut self, what: impl Hash) -> bool {
        self.seen.insert(hash(what))
    }
    pub fn place(&self) -> &Path {
        &self.log
    }
    /// What the client has remembered for this log.
    pub fn noted(&self) -> &str {
        self.note.get(&self.log).map_or("", String::as_str)
    }
    /// For a client whose log can not be read from where it was.
    pub fn restart(&mut self) {
        let old = std::mem::take(self);
        let Tally { client, rates, roots, .. } = old;
        *self = Tally { client, rates, roots, known: true, ..Default::default() };
    }
    pub fn remember(&mut self, text: String) {
        self.note.insert(self.log.clone(), text);
    }

    /// Something happened in the session itself. The time since the last thing was work, unless the
    /// session rested, waited for the user, or nobody was there.
    pub fn tick(&mut self, at: i64) {
        self.active += self.passed(at, true);
        self.last = self.last.max(at);
    }
    fn passed(&self, at: i64, long: bool) -> i64 {
        let gap = at - self.last;
        let mut open = self.steps.values().filter(|s| !s.side).peekable();
        // A command can take an hour without a word.
        let works = gap < PAUSE || long && open.peek().is_some();
        let asks = open.any(|s| s.asks);
        if self.busy && self.last > 0 && gap > 0 && works && !asks {
            gap
        } else {
            0
        }
    }
    /// A request of the user, also one that is written while it works.
    pub fn asked(&mut self, at: i64, side: bool) {
        if side {
            return;
        }
        // What was open before can be from a program that was closed.
        self.active += self.passed(at, false);
        self.last = self.last.max(at);
        self.turns += 1;
        self.busy = true;
    }
    /// A new turn began without the user, such as after a message of another agent.
    pub fn works(&mut self, at: i64) {
        self.active += self.passed(at, false);
        self.last = self.last.max(at);
        self.busy = true;
    }
    pub fn rests(&mut self, at: i64) {
        self.tick(at);
        self.busy = false;
        self.steps.retain(|_, s| s.side);
    }
    /// An answer from its start to its end, for a log that has both. Without an end it goes on.
    pub fn answers(&mut self, from: i64, to: Option<i64>) {
        self.active += to.map_or(0, |to| (to - from).max(0));
        (self.busy, self.last) = (to.is_none(), to.unwrap_or(from));
    }
    pub fn thinks(&mut self) {
        self.thinking += 1;
    }
    /// The usage of one model call. A log can repeat a call, and the last time has the final counts.
    pub fn used(&mut self, id: impl Hash, side: bool, model: &str, call: Used) {
        if !call.tokens.any() {
            return;
        }
        let Used { tokens, thought, usd, factor } = call;
        let price = || Book(&self.rates).price(self.client, model, &tokens, factor);
        let usd = usd.or_else(price);
        self.calls.insert(hash(id), Call { tokens, thought, usd, side });
    }
    pub fn begins(&mut self, id: &str, step: Step) {
        self.steps.insert(id.to_owned(), step);
    }
    /// A tool has answered. Returns what it was asked for.
    pub fn ends(&mut self, id: &str, at: i64, failed: bool) -> Option<Step> {
        let step = self.steps.remove(id)?;
        self.ran(&step.script, at, failed);
        Some(step)
    }
    /// A step is over. `script` is empty when it was no command.
    pub fn ran(&mut self, script: &str, at: i64, failed: bool) {
        self.failed += u32::from(failed);
        let script: String = script.split_whitespace().collect::<Vec<_>>().join(" ");
        if script.is_empty() {
            return;
        }
        let script: String = script.chars().take(600).collect();
        if failed {
            let old = self.fails.entry(script).or_default();
            *old = (old.0 + 1, at);
        } else {
            self.fails.remove(&script);
        }
    }
    /// A file was changed. Those outside of the project do not count.
    pub fn changed(&mut self, path: &str, edit: Edit) {
        let Some((whole, shown)) = self.roots.place(path) else { return };
        let file = self.files.entry(whole).or_default();
        file.shown = shown;
        let at = file.edits.partition_point(|e| e.at <= edit.at);
        file.edits.insert(at, edit);
    }

    fn work(&self, until: Option<i64>) -> Work {
        let mut out =
            Work { turns: self.turns, helpers: self.helpers as u32, ..Default::default() };
        out.active = self.active + until.map_or(0, |now| self.passed(now, true));
        out.thinking = Some(self.thinking);
        out.failed = Some(self.failed);
        out.usd = Some(0.0);
        for call in self.calls.values() {
            let t = &call.tokens;
            out.fresh += t.input;
            out.written += t.write;
            out.read += t.read;
            out.out += t.output;
            out.helped += if call.side { t.input + t.write + t.output } else { 0 };
            out.thought = call.thought.map(|n| n + out.thought.unwrap_or(0)).or(out.thought);
            out.usd = out.usd.zip(call.usd).map(|(a, b)| a + b);
        }
        out.usd = out.usd.filter(|_| !self.calls.is_empty());
        out
    }
    fn stuck(&self, now: i64) -> Option<Sign> {
        let recent = self.fails.iter().filter(|(_, (n, at))| *n >= AGAIN && now - at < RECENT);
        let (what, (count, _)) = recent.max_by_key(|(_, (_, at))| *at)?;
        Some(Sign::Loop { what: short(what, 90), count: *count })
    }
}
/// What a log says about one model call.
#[derive(Default)]
pub struct Used {
    pub tokens: Tokens,
    pub thought: Option<u64>,
    /// The amount that the client wrote down itself.
    pub usd: Option<f64>,
    /// Surcharge on every token.
    pub factor: f64,
}

/// The sessions that the page shows, and what is known about them.
#[derive(Default)]
pub struct Works {
    all: Vec<(Of, u64, Instant, Tally)>,
}
impl Works {
    pub fn tell(&mut self, q: &Ask, now: i64) -> Answer {
        // Linked worktrees belong to the project as well, and they can be anywhere.
        let trees = trees::list(&q.root);
        let places = || [q.root.as_path()].into_iter().chain(trees.iter().map(|t| t.path.as_ref()));
        // Other prices or other folders give other figures.
        let state = hash((q.rates.to_string(), places().collect::<Vec<_>>()));
        let start = |of: &Of| Tally::new(of.client, Roots::new(places()), &q.rates);
        let mut asked: Vec<(Of, u64, Instant, Tally)> = Vec::new();
        let mut old: VecDeque<_> = std::mem::take(&mut self.all).into();
        for of in &q.work {
            let same =
                |x: &(Of, u64, _, _)| x.0.key == of.key && x.0.client == of.client && x.1 == state;
            let known = old.iter().position(same).and_then(|i| old.remove(i));
            let tally = known.map_or_else(|| start(of), |x| x.3);
            asked.push((of.clone(), state, Instant::now(), tally));
        }
        let until = (!q.whole).then(|| Instant::now() + WAIT);
        let done: Vec<bool> = asked
            .par_iter_mut()
            .map(|(of, _, _, tally)| {
                let whole = own(of.client).work(tally, &q.homes, &of.key, until);
                if tally.replaced {
                    // Another log took its place, so all that is known about it is wrong.
                    *tally = start(of);
                    return own(of.client).work(tally, &q.homes, &of.key, until);
                }
                whole
            })
            .collect();
        let answer = match &q.file {
            Some(path) => {
                read(&asked, &q.root, path).unwrap_or(Answer::File { file: None, project: false })
            }
            None => {
                let more = asked.iter().zip(&done).any(|(x, done)| x.3.known && !done);
                let trees = trees.iter().map(|t| (files::start_of(Path::new(&t.path)), &*t.id));
                let trees: HashMap<String, &str> = trees.collect();
                Answer::All { sessions: tell(&mut asked, &done, &trees, q.whole, now), more }
            }
        };
        if !q.whole {
            // A question about one file leaves the others as they are.
            old.retain(|x| x.2.elapsed() < FORGET);
            self.all = old.into_iter().chain(asked).collect();
        }
        answer
    }
}
/// What the first of the sessions has changed in a file. Only its own files can be read this way.
fn read(asked: &[(Of, u64, Instant, Tally)], project: &Path, path: &str) -> Option<Answer> {
    let shared = Shared::of(asked);
    let (whole, file) = asked.first()?.3.files.iter().find(|(_, f)| f.shown == path)?;
    let edits: Vec<&Edit> = file.edits.iter().filter(|e| shared.real(whole, 0, e)).collect();
    if edits.is_empty() {
        return None;
    }
    let root = whole.strip_suffix(path)?;
    let commit = || commit::texts(root, &[path.to_owned()]).remove(path);
    Some(Answer::File {
        file: files::shown(whole, &edits, commit),
        project: files::in_project(project, whole, path),
    })
}
/// The files that more than one session seems to have changed, with the edits of each.
struct Shared(HashMap<String, Vec<(usize, Vec<Edit>)>>);
impl Shared {
    fn of(asked: &[(Of, u64, Instant, Tally)]) -> Self {
        let mut count: HashMap<&str, usize> = HashMap::new();
        for path in asked.iter().flat_map(|x| x.3.files.keys()) {
            *count.entry(path).or_default() += 1;
        }
        let mut all: HashMap<String, Vec<(usize, Vec<Edit>)>> = HashMap::new();
        for (i, x) in asked.iter().enumerate() {
            for (path, file) in x.3.files.iter().filter(|(path, _)| count[path.as_str()] > 1) {
                let light = |e: &Edit| Edit { hunks: None, ..e.clone() };
                let edits = file.edits.iter().map(light).collect();
                all.entry(path.clone()).or_default().push((i, edits));
            }
        }
        Shared(all)
    }
    /// The edits of the other sessions.
    fn others(&self, path: &str, i: usize) -> impl Iterator<Item = &(usize, Vec<Edit>)> {
        self.0.get(path).into_iter().flatten().filter(move |(n, _)| *n != i)
    }
    /// Whether an edit is really one of this session, and not one of another that it has only seen.
    fn real(&self, path: &str, i: usize, e: &Edit) -> bool {
        !self.others(path, i).flat_map(|(_, all)| all).any(|other| e.is_of(other))
    }
}
fn tell(
    asked: &mut [(Of, u64, Instant, Tally)],
    done: &[bool],
    trees: &HashMap<String, &str>,
    whole: bool,
    now: i64,
) -> Vec<Option<Told>> {
    let shared = if whole { Shared(HashMap::new()) } else { Shared::of(asked) };
    let names: Vec<String> = asked.iter().map(|x| x.0.key.clone()).collect();
    asked
        .par_iter_mut()
        .zip(done)
        .enumerate()
        .map(|(i, ((of, _, _, tally), done))| {
            if !tally.known || !done {
                return None;
            }
            let work = tally.work(of.runs.then_some(now));
            let (client, key) = (of.client, of.key.clone());
            if whole {
                let own = tally.files.values().filter(|f| !files::made(&f.shown, "")).count();
                return Some(Told { client, key, work, changed: own, files: None, signs: vec![] });
            }
            let mut signs: Vec<Sign> = tally.stuck(now).into_iter().collect();
            let mut meets: Option<(i64, Sign)> = None;
            let mut rows: Vec<Row> = Vec::new();
            let mut commits: HashMap<String, Vec<String>> = HashMap::new();
            for (path, file) in &tally.files {
                let root = path.strip_suffix(&file.shown);
                if file.wants_commit(path, |e| shared.real(path, i, e)) {
                    let list = commits.entry(root.unwrap_or_default().to_owned()).or_default();
                    list.push(file.shown.clone());
                }
            }
            let commits: HashMap<String, String> = commits
                .into_iter()
                .flat_map(|(root, list)| {
                    let texts = commit::texts(&root, &list);
                    texts.into_iter().map(move |(path, text)| (format!("{root}{path}"), text))
                })
                .collect();
            for (path, file) in &mut tally.files {
                let commit = commits.get(path).map(String::as_str);
                let row = file.row(path, commit, |e| shared.real(path, i, e));
                let Some(mut row) = row else { continue };
                let root = path.strip_suffix(&*row.path);
                row.tree = root.and_then(|root| trees.get(root)).map(|id| id.to_string());
                // Nobody is warned because of a guess, or because both have run the same generator.
                let sure = file.edits.iter().any(Edit::sure);
                let theirs = shared.others(path, i).filter(|_| sure).filter_map(|(n, all)| {
                    let own = all.iter().filter(|e| e.sure() && shared.real(path, *n, e));
                    let at = own.map(|e| e.at).max()?;
                    Some((at, *n))
                });
                if let Some((at, n)) = theirs.max().filter(|_| !row.made) {
                    row.also = Some(names[n].clone());
                    let last = at.min(row.at);
                    if now - last < MEET && meets.as_ref().is_none_or(|(at, _)| *at < last) {
                        let (what, other) = (row.path.clone(), names[n].clone());
                        meets = Some((last, Sign::Clash { what, other }));
                    }
                }
                rows.push(row);
            }
            signs.extend(meets.map(|m| m.1));
            alike(&mut rows);
            rows.sort_by(|a, b| a.path.cmp(&b.path));
            let changed = rows.iter().filter(|r| !r.made).count();
            Some(Told { client, key, work, changed, files: Some(rows), signs })
        })
        .collect()
}

#[cfg(test)]
mod tests;
