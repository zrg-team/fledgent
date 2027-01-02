//! Reads what is new in the logs, in a thread of its own. Nobody waits for it: an answer has what is
//! known by then, and says how far this is.
use super::{
    store::{Mark, News, Store},
    Touch, Trail,
};
use crate::{clients::own, text::hash};
use aho_corasick::AhoCorasick;
use fledgent_clients::{Client, Each};
use fledgent_scan::{
    files::walk,
    read::{lines, Blocks},
};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, Read, Seek, SeekFrom},
    panic::{catch_unwind, AssertUnwindSafe},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering::Relaxed},
        mpsc::channel,
        Arc,
    },
    time::{Duration, Instant, UNIX_EPOCH},
};

/// The folders with the logs of each client, or its databases.
pub type Logs = Each<Vec<String>>;

const BLOCK: usize = 1 << 20;
/// A line that is longer than this is no call of a tool.
const LONGEST: usize = 48 << 20;
/// So much before the place where the reading ended is compared the next time.
const BEFORE: u64 = 256;
/// Several questions in a short time need only one look.
const PAUSE: Duration = Duration::from_secs(8);
/// What was found goes into the database this often, so an answer fills up while the logs are read.
const SAVE: Duration = Duration::from_millis(400);
/// What a line about a note has in any case. In a log, `\` is written twice.
const ABOUT: [&str; 6] = ["/memor", "\\memor", "d memory", "t memory", "_memory", "\"memory\""];

#[derive(Default)]
struct State {
    busy: AtomicBool,
    /// In bytes.
    done: AtomicU64,
    of: AtomicU64,
    version: AtomicU64,
}
/// What is known by now, and the thread that looks for more.
#[derive(Default)]
pub struct Uses {
    state: Arc<State>,
    last: Option<Instant>,
    /// What the database said at this version.
    known: Option<(u64, Arc<Vec<Touch>>)>,
}
impl Uses {
    /// Looks for something new, unless that is going on or has just been done. `kept` is the folder for
    /// the database.
    pub fn look(&mut self, kept: &Path, home: &str, logs: &Logs) {
        let rested = self.last.is_none_or(|t| t.elapsed() > PAUSE);
        if !rested || self.state.busy.swap(true, Relaxed) {
            return;
        }
        self.last = Some(Instant::now());
        let (state, file, home, logs) =
            (self.state.clone(), file(kept), home.to_owned(), logs.clone());
        std::thread::spawn(move || {
            let read = || scan(&state, &file, &home, &logs);
            _ = catch_unwind(AssertUnwindSafe(read));
            state.busy.store(false, Relaxed);
        });
    }
    /// How much of what is new has been read, in percent. None when nothing is going on.
    pub fn part(&self) -> Option<u8> {
        let State { busy, done, of, .. } = &*self.state;
        let (done, of) = (done.load(Relaxed), of.load(Relaxed).max(1));
        // A few new lines are read before anybody could see it, unless this is the first look.
        let long = of > BLOCK as u64 * 64 || self.version() == 0;
        (busy.load(Relaxed) && long).then(|| (done * 100 / of).min(99) as u8)
    }
    /// Another number when there is something new.
    pub fn version(&self) -> u64 {
        self.state.version.load(Relaxed)
    }
    pub fn all(&mut self, kept: &Path) -> Arc<Vec<Touch>> {
        let now = self.version();
        if let Some((_, all)) = self.known.as_ref().filter(|(at, _)| *at == now) {
            return all.clone();
        }
        let file = file(kept);
        let read = || Store::open(&file).and_then(|db| db.all()).unwrap_or_default();
        let all = Arc::new(if file.exists() { read() } else { vec![] });
        self.known = Some((now, all.clone()));
        all
    }
    #[cfg(test)]
    pub fn finish(&mut self, kept: &Path, home: &str, logs: &Logs) -> Arc<Vec<Touch>> {
        self.last = None;
        self.look(kept, home, logs);
        while self.state.busy.load(Relaxed) {
            std::thread::sleep(Duration::from_millis(2));
        }
        self.all(kept)
    }
}
fn file(kept: &Path) -> PathBuf {
    kept.join("uses.db")
}
fn number(parts: &[&str]) -> i64 {
    u64::from_str_radix(&hash(parts), 16).unwrap_or(0) as i64
}

/// A log with something new in it, or a database.
struct Job {
    client: Client,
    path: PathBuf,
    log: i64,
    size: u64,
    at: u64,
    is_log: bool,
}
fn jobs(logs: &Logs, known: &HashMap<i64, Mark>) -> Vec<Job> {
    let mut all = Vec::new();
    for (client, places) in logs.iter() {
        for place in places.iter().map(Path::new) {
            let Ok(kind) = fs::symlink_metadata(place) else { continue };
            let mut files = Vec::new();
            if kind.is_dir() {
                walk(place, &mut files, &mut 0);
            } else if kind.is_file() {
                files.push(place.to_owned());
            }
            for path in files {
                // The folder of a log can show an old size while a client writes, but the log does not.
                let Ok(own) = fs::metadata(&path) else { continue };
                let at = |m: &fs::Metadata| {
                    let at = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok());
                    at.map_or(0, |t| t.as_millis() as u64)
                };
                let (mut size, mut at_all) = (own.len(), at(&own));
                let is_log = kind.is_dir();
                if !is_log {
                    // New rows of a database are in the file beside it at first.
                    let mut more = path.clone().into_os_string();
                    more.push("-wal");
                    if let Ok(more) = fs::metadata(more) {
                        at_all = at_all.max(at(&more));
                        size += more.len();
                    }
                }
                let log = number(&[client.name(), &path.to_string_lossy()]);
                let same = known.get(&log).is_some_and(|mark| {
                    mark.size == size && (is_log || mark.sign == at_all as i64)
                });
                if !same {
                    all.push(Job { client, path, log, size, at: at_all, is_log });
                }
            }
        }
    }
    // The newest sessions say most about what is used now.
    all.sort_by_key(|job| std::cmp::Reverse(job.at));
    all
}
fn scan(state: &State, file: &Path, home: &str, logs: &Logs) -> rusqlite::Result<()> {
    if let Some(dir) = file.parent() {
        _ = fs::create_dir_all(dir);
    }
    let mut store = Store::open(file)?;
    let known = store.marks()?;
    let jobs = jobs(logs, &known);
    let new = |job: &Job| {
        let old = known.get(&job.log).map_or(0, |mark| mark.size);
        job.size.checked_sub(old).unwrap_or(job.size)
    };
    state.done.store(0, Relaxed);
    state.of.store(jobs.iter().map(new).sum(), Relaxed);
    // Half of the computer stays free for the agents and for other questions.
    let cores = std::thread::available_parallelism().map_or(2, |n| n.get());
    let (next, (send, receive)) = (AtomicUsize::new(0), channel());
    std::thread::scope(|s| {
        for _ in 0..(cores / 2).clamp(1, 8).min(jobs.len()) {
            let (send, next, jobs, known) = (send.clone(), &next, &jobs, &known);
            s.spawn(move || {
                while let Some(job) = jobs.get(next.fetch_add(1, Relaxed)) {
                    // One damaged log must not hide the others.
                    let read = || job.read(known.get(&job.log), home);
                    let news = catch_unwind(AssertUnwindSafe(read)).ok().flatten();
                    state.done.fetch_add(new(job), Relaxed);
                    if news.is_some_and(|news| send.send(news).is_err()) {
                        break;
                    }
                }
            });
        }
        drop(send);
        let (mut news, mut last) = (Vec::new(), Instant::now());
        loop {
            let next = receive.recv_timeout(SAVE);
            let over = matches!(next, Err(std::sync::mpsc::RecvTimeoutError::Disconnected));
            news.extend(next.ok());
            if !news.is_empty() && (over || last.elapsed() > SAVE) {
                // Without it, the same is read again the next time.
                if store.add(&news).unwrap_or(false) {
                    state.version.fetch_add(1, Relaxed);
                }
                news.clear();
                last = Instant::now();
            }
            if over {
                break;
            }
        }
    });
    Ok(())
}
impl Job {
    fn read(&self, known: Option<&Mark>, home: &str) -> Option<News> {
        let Job { client, ref path, log, size, at, is_log } = *self;
        if !is_log {
            let touches = own(client).database(path, home)?;
            let mark = Mark { size, sign: at as i64, ..Mark::default() };
            return Some(News { log, mark, whole: true, touches });
        }
        let mut trail = Trail::new(client, home);
        let packed = path.extension().is_some_and(|e| e == "zst");
        let old = known.filter(|mark| !packed && mark.size > 0 && continues(path, mark));
        if let Some(mark) = old {
            (trail.session, trail.dir) = (mark.session.clone(), mark.dir.clone());
        }
        let from = old.map_or(0, |mark| mark.size);
        let end = if packed {
            let mut blocks = Blocks::open(path, size).ok()?;
            while let Ok(Some(block)) = blocks.next(BLOCK) {
                note(&block, client, &mut trail);
            }
            size
        } else {
            follow(path, from, client, &mut trail).ok()?
        };
        let sign = if packed { 0 } else { sign_at(path, end).unwrap_or(0) };
        let Trail { session, dir, touches, .. } = trail;
        let mark = Mark { size: end, sign, session, dir };
        Some(News { log, mark, whole: old.is_none(), touches })
    }
}
/// A number for what stands right before this place of a log.
fn sign_at(path: &Path, end: u64) -> io::Result<i64> {
    let mut file = File::open(path)?;
    let from = end.saturating_sub(BEFORE);
    file.seek(SeekFrom::Start(from))?;
    let mut text = vec![0; (end - from) as usize];
    file.read_exact(&mut text)?;
    Ok(number(&[&String::from_utf8_lossy(&text)]))
}
fn continues(path: &Path, mark: &Mark) -> bool {
    sign_at(path, mark.size).is_ok_and(|sign| sign == mark.sign)
}
/// Reads the whole lines from this place on, and returns where the last one ends. The client may still be
/// writing the next one.
fn follow(path: &Path, from: u64, client: Client, trail: &mut Trail) -> io::Result<u64> {
    let mut file = File::open(path)?;
    file.seek(SeekFrom::Start(from))?;
    let (mut end, mut block) = (from, Vec::with_capacity(BLOCK * 2));
    loop {
        let read = file.by_ref().take(BLOCK as u64).read_to_end(&mut block)?;
        if read == 0 {
            return Ok(end);
        }
        let fresh = block.len() - read;
        if let Some(at) = memchr::memrchr(b'\n', &block[fresh..]) {
            let whole = fresh + at + 1;
            note(&block[..whole], client, trail);
            end += whole as u64;
            block.drain(..whole);
        } else if block.len() > LONGEST {
            // The rest of this line is no line of its own, but none of its parts says anything either.
            end += block.len() as u64;
            block.clear();
        }
    }
}
fn note(block: &[u8], client: Client, trail: &mut Trail) {
    thread_local! {
        static FIND: std::cell::RefCell<HashMap<Client, [AhoCorasick; 3]>> = Default::default();
    }
    let own = own(client);
    FIND.with_borrow_mut(|all| {
        let [about, calls, places] = all.entry(client).or_insert_with(|| {
            let [calls, places] = own.signs();
            [&ABOUT[..], calls, places].map(|list| AhoCorasick::new(list).unwrap())
        });
        if !about.is_match(block) && !places.is_match(block) {
            return;
        }
        for line in lines(block) {
            if !(about.is_match(line) && calls.is_match(line)) && !places.is_match(line) {
                continue;
            }
            if let Ok(row) = serde_json::from_slice(line) {
                own.row(trail, &row);
            }
        }
    });
}
