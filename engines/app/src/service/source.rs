//! Source control of a project: what is changed in each of its folders, and what of it is committed
//! and on the remote. It is only read on this computer. Nothing is fetched, committed or pushed.
//! The Running page asks again and again while it is open. What is looked at again is decided here:
//! a folder in which nothing happens is left alone for longer. One look starts Git once, and the
//! other questions only follow when its answer is a new one.
mod git;
pub(super) use git::file_status;

use super::{asks::Writer, nothing};
use crate::{
    control::Git,
    fault::Res,
    history::live::Maker,
    home::World,
    paths::join,
    types::{now, Agent, Client},
};
use git::{Commits, Spot, Status, Web, Which};
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{
    json,
    value::{to_raw_value, RawValue},
    Value,
};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    sync::Arc,
    thread,
    time::{Duration, Instant, SystemTime},
};

/// How often a folder is looked at: after a change, when nothing has changed for a while, and a
/// worktree in which no session runs.
const QUICK: Duration = Duration::from_secs(4);
const CALM: Duration = Duration::from_secs(15);
const ASIDE: Duration = Duration::from_secs(60);
/// So many looks without anything new make a folder calm.
const STILL: u32 = 20;
/// A look takes no more than this part of the time, however large the repository is.
const PART: u32 = 20;
/// So many folders are looked at, those with the latest work first, and so many at the same time.
const PLACES: usize = 12;
const AT_ONCE: usize = 4;
/// So many changed files are listed. All of them are counted.
const FILES: usize = 1000;
/// A session can write down a command after its file, so a new one is asked about for this long.
const SAID_BY: i64 = 5 * 60 * 1000;
/// A project that nobody asks for any more is forgotten.
const FORGET: Duration = Duration::from_secs(600);

/// Others that people use. Nobody can read them here yet, and the page says so.
const OTHERS: [(&str, &str); 12] = [
    (".jj", "Jujutsu"),
    (".hg", "Mercurial"),
    (".svn", "Subversion"),
    (".bzr", "Breezy"),
    ("_darcs", "Darcs"),
    (".fslckout", "Fossil"),
    ("_FOSSIL_", "Fossil"),
    (".plastic", "Unity Version Control"),
    (".p4config", "Perforce"),
    ("P4CONFIG", "Perforce"),
    ("$tf", "TFVC"),
    (".tf", "TFVC"),
];
fn other(root: &str) -> Option<&'static str> {
    let of = |dir: &Path| OTHERS.iter().find(|(mark, _)| dir.join(mark).exists());
    Path::new(root).ancestors().find_map(of).map(|(_, name)| *name)
}

/// Why nobody knows it.
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
enum Problem {
    /// There is no Git on this computer.
    Missing,
    /// The folder belongs to another user, so Git refuses to read it.
    Denied,
    Slow,
    Failed,
    /// It is not Git.
    Other,
}
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
enum Doing {
    Merge,
    Rebase,
    CherryPick,
    Revert,
    Bisect,
}
#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
enum How {
    New,
    Changed,
    Gone,
    Moved,
    Conflict,
}
#[derive(Serialize, Clone, PartialEq, Debug)]
struct File {
    path: String,
    /// Where it was before it was moved.
    from: Option<String>,
    how: How,
    /// It is in the next commit already, or a part of it.
    staged: bool,
    more: Option<usize>,
    less: Option<usize>,
    /// When it was written last. Nothing for one that is gone.
    at: Option<i64>,
    /// The session whose command has written it at that time.
    by: Option<By>,
}
#[derive(Serialize, Clone, PartialEq, Debug)]
struct By {
    client: Client,
    key: String,
}
#[derive(Serialize, Clone, PartialEq, Debug)]
struct Commit {
    id: String,
    title: String,
    author: String,
    at: i64,
    /// It is on the remote. Nothing when there is none.
    sent: Option<bool>,
}
/// A line of a changed file: its number, and its text after a plus, a minus or a space.
#[derive(Serialize, PartialEq, Debug)]
struct Line(Option<usize>, String);

/// What is known about one folder.
#[derive(Serialize, Default)]
struct Place {
    id: String,
    path: String,
    branch: Option<String>,
    head: Option<String>,
    upstream: Option<String>,
    ahead: usize,
    behind: usize,
    doing: Option<Doing>,
    files: Vec<File>,
    /// How many files and lines are changed, also in those that are not listed.
    changed: usize,
    more: usize,
    less: usize,
    commits: Vec<Commit>,
    incoming: Vec<Commit>,
    web: Option<Web>,
    problem: Option<Problem>,
}
type Marks = Vec<Option<(SystemTime, u64)>>;
fn marks(files: &[PathBuf]) -> Marks {
    let one = |file: &PathBuf| {
        let is = fs::metadata(file).ok()?;
        Some((is.modified().ok()?, is.len()))
    };
    files.iter().map(one).collect()
}
/// The files that Git writes when something is committed, added or checked out, and when it fetches.
fn of_git(spot: &Spot) -> Marks {
    marks(&["HEAD", "index", "logs/HEAD", FETCHED].map(|name| spot.data.join(name)))
}
const FETCHED: &str = "FETCH_HEAD";

/// A folder as it was when somebody looked at it.
struct Seen {
    spot: Spot,
    place: Place,
    looked: Instant,
    took: Duration,
    /// So many looks found nothing new.
    still: u32,
    marks: Marks,
    /// The answer of Git, and the state of the files that it names. The same again needs no more.
    status: Status,
    files: Marks,
    /// What decides which commits there are.
    about: About,
}
type About = (Option<String>, Option<String>, Option<(usize, usize)>, Marks);

impl Seen {
    fn is_due(&self, busy: bool) -> bool {
        let pace = match self.still > STILL {
            false => QUICK,
            true if busy || self.spot.id.is_empty() => CALM,
            true => ASIDE,
        };
        self.looked.elapsed() >= pace.max(self.took * PART) || self.marks != of_git(&self.spot)
    }
    /// Looks at a folder. What was known about it before is used again as long as it is true.
    fn look(git: &Git, spot: Spot, remotes: &[(String, Option<Web>)], old: Option<Seen>) -> Self {
        let (looked, marks) = (Instant::now(), of_git(&spot));
        let git = &git.at(&spot.path);
        let old = old.filter(|old| old.spot == spot);
        let mut status = match Status::read(git, &spot, remotes) {
            Ok(status) => status,
            Err(problem) => {
                let took = looked.elapsed();
                // What was seen before is better than nothing when it only took too long.
                if let Some(old) = old.filter(|_| problem == Problem::Slow) {
                    return Seen { looked, took, marks, ..old };
                }
                let (id, path) = (spot.id.clone(), spot.path.clone());
                let place = Place { id, path, problem: Some(problem), ..Place::default() };
                let (still, status) = (STILL + 1, Status::default());
                let (files, about) = (vec![], About::default());
                return Seen { spot, place, looked, took, still, marks, status, files, about };
            }
        };
        let files = status.stamp(&spot);
        let fetched = self::marks(&[spot.data.join(FETCHED)]);
        let about = (status.head.clone(), status.upstream.clone(), status.apart, fetched);
        let same_files = old.as_ref().is_some_and(|o| o.status == status && o.files == files);
        let same_commits = old.as_ref().is_some_and(|o| o.about == about);
        let still = old.as_ref().filter(|_| same_files && same_commits).map_or(0, |o| o.still + 1);
        let mut place = old.map(|o| o.place).unwrap_or_default();
        if !same_files {
            let mut all = status.files.clone();
            git::count(git, &spot, status.head.is_some(), &mut all);
            place.more = all.iter().filter_map(|f| f.more).sum();
            place.less = all.iter().filter_map(|f| f.less).sum();
            place.changed = all.len();
            all.truncate(FILES);
            place.files = all;
        }
        if !same_commits {
            let Commits { list, incoming, unsent } = git::commits(git, &spot, &status, remotes);
            (place.commits, place.incoming, place.ahead) = (list, incoming, unsent);
        }
        let up = status.upstream.as_deref();
        let mine = |name: &str| up.is_some_and(|up| git::is_of(up, name));
        let remote = remotes.iter().find(|(name, _)| mine(name)).or(remotes.first());
        place.web = remote.and_then(|(_, web)| web.clone());
        (place.id, place.path) = (spot.id.clone(), spot.path.clone());
        (place.branch, place.head) = (status.branch.clone(), status.head.clone());
        (place.upstream, place.problem) = (status.upstream.clone(), None);
        place.behind = status.apart.map_or(0, |(_, behind)| behind);
        place.doing = git::doing(&spot.data);
        let took = looked.elapsed();
        Seen { spot, place, looked, took, still, marks, status, files, about }
    }
    /// When somebody has last worked with Git in a folder.
    fn used(spot: &Spot) -> Option<SystemTime> {
        of_git(spot).into_iter().flatten().map(|(at, _)| at).max()
    }
}

#[derive(Serialize)]
struct Answer<'a> {
    at: f64,
    /// Nothing when there is none.
    system: Option<&'a str>,
    problem: Option<Problem>,
    /// The folder of the project comes first.
    places: Vec<&'a Place>,
    /// So many more worktrees were not looked at.
    left: usize,
    /// When the remote was last asked, by whoever did it.
    fetched: Option<i64>,
    stashed: usize,
}
#[derive(Default)]
struct Known {
    asked: Option<Instant>,
    /// The settings of the repository name its remotes.
    settings: Marks,
    remotes: Vec<(String, Option<Web>)>,
    seen: Vec<Seen>,
    left: usize,
    /// There is no Git on this computer.
    missing: bool,
    /// The sessions of the last question, and what their commands have written. A file is another one
    /// when its time is another one.
    writers: Vec<Writer>,
    written: HashMap<(String, i64), Option<By>>,
}
impl Known {
    /// Finds out which of the sessions has written each file. Most clients only write down what their own
    /// tool has changed, and nothing about a script.
    fn sign(&mut self, root: &str, writers: Vec<Writer>, maker: &Maker) {
        let same = self.writers == writers;
        self.writers = writers;
        let now = now() as i64;
        let places = self.seen.iter().map(|seen| (&seen.place.path, &seen.place.files));
        let files = places.flat_map(|(folder, files)| {
            files.iter().filter_map(move |f| Some((join(&[folder, &f.path]), f.at?)))
        });
        let files: Vec<(String, i64)> = files.collect();
        let is_open = |file: &&(String, i64)| match self.written.get(*file) {
            Some(Some(_)) => false,
            // The log can say it a moment later.
            Some(None) => !same || now - file.1 < SAID_BY,
            None => true,
        };
        let open: Vec<_> = files.iter().filter(is_open).cloned().collect();
        let mut written: HashMap<_, _> = std::mem::take(&mut self.written);
        if !open.is_empty() && !self.writers.is_empty() {
            let roots: Vec<&str> = self.seen.iter().map(|seen| seen.place.path.as_str()).collect();
            let dir = |tree: &Option<String>| {
                let is = |seen: &&Seen| Some(&seen.spot.id) == tree.as_ref();
                self.seen.iter().find(is).map_or(root, |seen| seen.place.path.as_str()).to_owned()
            };
            let of = |w: &Writer| json!({ "client": w.client, "key": w.key, "dir": dir(&w.tree) });
            let of: Vec<Value> = self.writers.iter().map(of).collect();
            let asked: Vec<Value> =
                open.iter().map(|(path, at)| json!({ "path": path, "at": at })).collect();
            // Without an answer nobody is named, and the next look asks again.
            if let Ok(said) = maker.wrote(&roots, of.into(), asked.into()) {
                for (file, who) in open.into_iter().zip(said) {
                    let who = who.and_then(|i| self.writers.get(i));
                    let who = who.map(|w| By { client: w.client, key: w.key.clone() });
                    written.insert(file, who);
                }
            }
        }
        let files: HashSet<(String, i64)> = files.into_iter().collect();
        written.retain(|file, _| files.contains(file));
        self.written = written;
        for place in self.seen.iter_mut().map(|seen| &mut seen.place) {
            for f in &mut place.files {
                let Some(at) = f.at else { continue };
                f.by = self.written.get(&(join(&[&place.path, &f.path]), at)).cloned().flatten();
            }
        }
    }
    fn look(&mut self, world: &World, root: &str, busy: &[String]) {
        self.asked = Some(Instant::now());
        let mut spots = git::spots(root);
        if spots.len() > PLACES {
            // In a worktree with a session something happens, also when nobody uses Git there.
            spots[1..]
                .sort_by_key(|spot| std::cmp::Reverse((busy.contains(&spot.id), Seen::used(spot))));
            self.left = spots.len() - PLACES;
            spots.truncate(PLACES);
            spots[1..].sort_by(|a, b| a.id.cmp(&b.id));
        } else {
            self.left = 0;
        }
        let mut old: HashMap<String, Seen> =
            self.seen.drain(..).map(|seen| (seen.spot.id.clone(), seen)).collect();
        if spots.is_empty() {
            return;
        }
        let of = |spot: &Spot, old: &mut HashMap<String, Seen>| {
            let seen = old.remove(&spot.id);
            let due = |seen: &Seen| seen.spot != *spot || seen.is_due(busy.contains(&spot.id));
            let due = seen.as_ref().is_none_or(due);
            (spot.clone(), seen, due)
        };
        let all: Vec<_> = spots.iter().map(|spot| of(spot, &mut old)).collect();
        if all.iter().any(|(.., due)| *due) {
            let Ok(git) = Git::open(world, root) else {
                self.missing = true;
                return;
            };
            self.missing = false;
            let settings = marks(&[git::shared(&spots[0].data).join("config")]);
            if self.settings != settings {
                (self.remotes, self.settings) = (git::remotes(&git), settings);
            }
            self.seen = side_by_side(all, |(spot, seen, due)| match seen {
                Some(seen) if !due => seen,
                seen => Seen::look(&git, spot, &self.remotes, seen),
            });
        } else {
            self.seen = all.into_iter().filter_map(|(_, seen, _)| seen).collect();
        }
    }
}
/// Does the same with each of them, a few at a time, and keeps their order.
fn side_by_side<T: Send, R: Send>(all: Vec<T>, work: impl Fn(T) -> R + Sync) -> Vec<R> {
    let count = all.len();
    let (next, done) = (Mutex::new(all.into_iter().enumerate()), Mutex::new(vec![]));
    thread::scope(|scope| {
        for _ in 0..count.min(AT_ONCE) {
            scope.spawn(|| loop {
                let Some((i, one)) = next.lock().next() else { break };
                let result = work(one);
                done.lock().push((i, result));
            });
        }
    });
    let mut done = done.into_inner();
    done.sort_by_key(|(i, _)| *i);
    done.into_iter().map(|(_, result)| result).collect()
}

pub struct Sources {
    world: Arc<World>,
    known: Mutex<HashMap<String, Arc<Mutex<Known>>>>,
}
impl Sources {
    pub fn new(world: &Arc<World>) -> Self {
        Sources { world: world.clone(), known: Mutex::default() }
    }
    /// The state of the project and its worktrees. Sessions run in those that are `busy`. Two that
    /// ask at the same time get the same answer.
    pub fn look(&self, a: &Agent, writers: Vec<Writer>, maker: &Maker) -> Res<Box<RawValue>> {
        let known = {
            let mut all = self.known.lock();
            let old = |known: &Arc<Mutex<Known>>| {
                let asked = known.try_lock().map(|known| known.asked);
                asked.flatten().is_some_and(|at| at.elapsed() > FORGET)
            };
            all.retain(|root, known| *root == a.root || !old(known));
            all.entry(a.root.clone()).or_default().clone()
        };
        let mut known = known.lock();
        let busy: Vec<String> = writers.iter().filter_map(|w| w.tree.clone()).collect();
        let is_first = known.asked.is_none();
        known.look(&self.world, &a.root, &busy);
        // Long logs take a moment the first time, and the page does not wait for that.
        if !is_first {
            known.sign(&a.root, writers, maker);
        }
        let places: Vec<&Place> = known.seen.iter().map(|seen| &seen.place).collect();
        let is_git = known.missing || !places.is_empty();
        let other = other(&a.root).filter(|_| !is_git);
        let problem = match () {
            _ if known.missing => Some(Problem::Missing),
            _ if other.is_some() => Some(Problem::Other),
            _ => None,
        };
        let fetched = known.seen.iter().filter_map(|seen| {
            let (at, _) = marks(&[seen.spot.data.join(FETCHED)])[0]?;
            Some(at.duration_since(SystemTime::UNIX_EPOCH).ok()?.as_millis() as i64)
        });
        Ok(to_raw_value(&Answer {
            at: now(),
            system: is_git.then_some("Git").or(other),
            problem,
            fetched: fetched.max(),
            stashed: known.seen.first().map_or(0, |seen| seen.status.stashed),
            left: known.left,
            places,
        })?)
    }
    /// The checkout with this ID, and Git in it.
    fn open<R>(
        &self,
        a: &Agent,
        tree: &str,
        ask: impl FnOnce(&Git, &Spot) -> Result<R, Problem>,
    ) -> Res<Option<R>> {
        let Some(spot) = git::spots(&a.root).into_iter().find(|spot| spot.id == tree) else {
            return Ok(None);
        };
        let git = Git::open(&self.world, &a.root)?;
        Ok(ask(&git.at(&spot.path), &spot).ok())
    }
    /// What one commit has changed.
    pub fn commit(&self, a: &Agent, tree: &str, commit: &str) -> Res<Box<RawValue>> {
        let whole = self.open(a, tree, |git, _| git::whole(git, commit))?;
        whole.map_or_else(nothing, |whole| Ok(to_raw_value(&whole)?))
    }
    /// The changes in one file, since the last commit or in one commit.
    pub fn diff(
        &self,
        a: &Agent,
        tree: &str,
        path: &str,
        from: Option<&str>,
        commit: Option<&str>,
    ) -> Res<Box<RawValue>> {
        let which = Which { path, from, commit };
        let diff = self.open(a, tree, |git, spot| git::diff(git, spot, &which))?;
        diff.map_or_else(nothing, |diff| Ok(to_raw_value(&diff)?))
    }
}
