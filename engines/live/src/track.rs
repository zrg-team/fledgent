//! Follows one log. The first look reads it once, and later ones only what was added.
use crate::{
    asks::Asks,
    model::{Act, Schedule, Step},
    text::short,
};
use std::{
    collections::VecDeque,
    fs::File,
    io::{self, Read as _, Seek, SeekFrom},
    path::Path,
    time::Instant,
};

const BLOCK: u64 = 1 << 20;
/// A line this long holds a file or an image, never something to show.
const MAX_LINE: usize = 64 << 20;
const STEPS: usize = 14;
/// Ended background work that is remembered for each log.
const OVER: usize = 60;
pub const BEATS: usize = 30;
/// Milliseconds in one bar of the activity strip.
pub const BEAT: i64 = 20_000;

/// How far a log was read.
#[derive(PartialEq)]
pub enum Read {
    Whole,
    /// Time was over.
    Part,
    /// A shorter one took its place.
    Replaced,
}
/// When a file was written last. 0 when it is gone.
pub fn modified(path: &Path) -> i64 {
    std::fs::metadata(path).and_then(|m| m.modified()).map_or(0, millis)
}
pub fn millis(at: std::time::SystemTime) -> i64 {
    at.duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}
/// Hands out complete lines, each exactly once.
#[derive(Default)]
pub struct Tail {
    at: u64,
    carry: Vec<u8>,
    /// Inside a line whose start was not read.
    torn: bool,
}
impl Tail {
    /// Starts close to the end of a log that is too long to read.
    pub fn near_end(size: u64, most: u64) -> Self {
        let at = size.saturating_sub(most);
        Tail { at, carry: vec![], torn: at > 0 }
    }
    /// Whether a log of this size has nothing new.
    pub fn is_at(&self, size: u64) -> bool {
        self.at == size
    }
    /// False when the log was replaced by a shorter one, so everything known about it is wrong.
    pub fn read(&mut self, path: &Path, line: impl FnMut(&[u8])) -> io::Result<bool> {
        Ok(self.read_until(path, None, line)? != Read::Replaced)
    }
    /// Stops at this time. It then goes on from there, and always reads a little.
    pub fn read_until(
        &mut self,
        path: &Path,
        until: Option<Instant>,
        mut line: impl FnMut(&[u8]),
    ) -> io::Result<Read> {
        let mut file = File::open(path)?;
        let size = file.metadata()?.len();
        if size < self.at {
            return Ok(Read::Replaced);
        }
        if size == self.at {
            return Ok(Read::Whole);
        }
        file.seek(SeekFrom::Start(self.at))?;
        let start = self.at;
        loop {
            if self.at > start && until.is_some_and(|until| Instant::now() > until) {
                return Ok(Read::Part);
            }
            let from = self.carry.len();
            let n = (&mut file).take(BLOCK).read_to_end(&mut self.carry)?;
            if n == 0 {
                return Ok(Read::Whole);
            }
            self.at += n as u64;
            let Some(end) = self.carry[from..].iter().rposition(|b| *b == b'\n') else {
                if self.carry.len() > MAX_LINE {
                    self.carry.clear();
                    self.torn = true;
                }
                continue;
            };
            let rest = self.carry.split_off(from + end + 1);
            let block = std::mem::replace(&mut self.carry, rest);
            for part in block.split(|b| *b == b'\n') {
                if std::mem::take(&mut self.torn) {
                    continue;
                }
                let part = part.trim_ascii();
                if !part.is_empty() {
                    line(part);
                }
            }
        }
    }
}

/// A tool call without a result.
#[derive(Clone)]
pub struct Call {
    pub id: String,
    pub step: Step,
    pub what: Asked,
}
/// The parts of a call that its result does not repeat.
#[derive(Clone, Default)]
pub struct Asked {
    pub tool: String,
    pub cron: Option<String>,
    pub title: Option<String>,
    pub command: Option<String>,
    /// The command as it is. Only compared with the names of programs, never shown.
    pub script: String,
    pub id: Option<String>,
    /// The call is a question to the user, who answers it.
    pub asks: Option<Asks>,
}
/// Something that goes on after the call that started it has returned.
#[derive(Clone)]
pub struct Job {
    pub id: String,
    pub what: JobKind,
    pub title: String,
    pub detail: Option<String>,
    pub at: i64,
    pub until: Option<i64>,
    pub output: Option<String>,
    /// The call that started it.
    pub call: String,
    pub script: String,
}
#[derive(Clone, PartialEq)]
pub enum JobKind {
    Command,
    Monitor,
    Timer,
    Schedule(Schedule),
    Agent,
    Workflow { run: String, dir: String, script: String },
}

/// What a log says about the present.
#[derive(Default)]
pub struct Track {
    pub tail: Tail,
    pub calls: Vec<Call>,
    pub jobs: Vec<Job>,
    /// Jobs that ended, when, and whether they failed. The newest is last.
    pub over: VecDeque<(Job, i64, bool)>,
    past: VecDeque<Step>,
    beats: VecDeque<i64>,
    pub first: Option<i64>,
    pub last: i64,
    /// Whether a turn is going on, and since when. Only Codex writes this down.
    pub turn: Option<(bool, i64)>,
    pub model: Option<String>,
    pub effort: Option<String>,
    pub context: u64,
    pub window: Option<u64>,
    pub cwd: Option<String>,
    pub branch: Option<String>,
    pub title: Option<String>,
    pub named: bool,
    pub prompt: Option<String>,
    /// A question that the session does not wait for. The next message of the user is the answer.
    pub left: Option<(Asks, i64)>,
}
impl Track {
    pub fn new(tail: Tail) -> Self {
        Track { tail, ..Default::default() }
    }
    pub fn beat(&mut self, at: Option<i64>) {
        let Some(at) = at else { return };
        self.first.get_or_insert(at);
        self.last = self.last.max(at);
        self.beats.push_back(at);
        while self.beats.len() > 4000 || self.beats.front().is_some_and(|b| *b < at - 900_000) {
            self.beats.pop_front();
        }
    }
    pub fn begin(&mut self, id: String, act: Act, label: String, at: i64, what: Asked) {
        if self.calls.iter().all(|c| c.id != id) {
            let step = Step { act, label, at, took: None, failed: false };
            self.calls.push(Call { id, step, what });
        }
    }
    pub fn finish(&mut self, id: &str, at: i64, failed: bool) -> Option<Call> {
        let i = self.calls.iter().position(|c| c.id == id)?;
        let call = self.calls.remove(i);
        self.keep(Step { took: Some((at - call.step.at).max(0)), failed, ..call.step.clone() });
        Some(call)
    }
    /// The turn is over, so nothing that was asked for can still be open.
    pub fn settle(&mut self, at: i64) {
        for call in std::mem::take(&mut self.calls) {
            self.keep(Step { took: Some((at - call.step.at).max(0)), ..call.step });
        }
    }
    fn keep(&mut self, step: Step) {
        self.past.push_back(step);
        if self.past.len() > STEPS {
            self.past.pop_front();
        }
    }
    pub fn end(&mut self, id: &str, at: i64, failed: bool) {
        let Some(i) = self.jobs.iter().position(|j| j.id == id) else { return };
        let job = self.jobs.remove(i);
        self.over.push_back((job, at, failed));
        if self.over.len() > OVER {
            self.over.pop_front();
        }
    }
    /// Forgets a job that started again under the same name.
    pub fn renew(&mut self, id: &str) {
        self.jobs.retain(|j| j.id != id);
        self.over.retain(|(j, ..)| j.id != id);
    }
    pub fn ask(&mut self, text: &str) {
        let text = text.trim();
        // Notices and summaries that a client writes in the name of the user.
        let own =
            text.starts_with(['<', '[']) || text.starts_with("This session is being continued");
        if !own && !text.is_empty() {
            self.prompt = Some(short(text, crate::text::LONG));
        }
    }
    /// The newest call says best what is going on.
    pub fn doing(&self) -> Option<Step> {
        self.calls.last().map(|c| c.step.clone())
    }
    /// What the user has to answer, since when, and whether the session stands still until then.
    pub fn asks(&self) -> Option<(Asks, i64, bool)> {
        let open = self.calls.iter().find_map(|c| {
            let asks = Asks { id: c.id.clone(), ..c.what.asks.clone()? };
            Some((asks, c.step.at, true))
        });
        open.or_else(|| self.left.clone().map(|(asks, at)| (asks, at, false)))
    }
    /// The command of the only open call, when it takes more than a line.
    pub fn command(&self) -> Option<String> {
        let [Call { what, .. }] = &self.calls[..] else { return None };
        let long = what.script.contains('\n') || what.script.chars().count() > 80;
        long.then(|| what.script.clone())
    }
    /// Newest first.
    pub fn steps(&self) -> Vec<Step> {
        let open = self.calls.iter().rev().map(|c| &c.step);
        open.chain(self.past.iter().rev()).take(STEPS).cloned().collect()
    }
    /// How much was written in each of the last periods, oldest first.
    pub fn pulse(&self, now: i64) -> Vec<u16> {
        let mut out = vec![0u16; BEATS];
        for at in &self.beats {
            let ago = (now - at).max(0) / BEAT;
            if (ago as usize) < BEATS {
                let bar = &mut out[BEATS - 1 - ago as usize];
                *bar = bar.saturating_add(1);
            }
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    #[test]
    fn hands_out_each_line_once() {
        let path = std::env::temp_dir().join(format!("fl-tail-{}", std::process::id()));
        let mut tail = Tail::default();
        let mut file = File::create(&path).unwrap();
        let mut seen = Vec::new();
        let mut look = |tail: &mut Tail| {
            let ok = tail.read(&path, |l| seen.push(String::from_utf8(l.to_vec()).unwrap()));
            (ok.unwrap(), std::mem::take(&mut seen))
        };
        file.write_all(b"one\r\n\ntw").unwrap();
        assert_eq!(look(&mut tail), (true, vec!["one".into()]));
        file.write_all(b"o\nthree\n").unwrap();
        assert_eq!(look(&mut tail), (true, vec!["two".into(), "three".into()]));
        assert_eq!(look(&mut tail), (true, vec![]));
        let mut tail = Tail::near_end(17, 8);
        assert_eq!(look(&mut tail), (true, vec!["three".into()]));
        file.set_len(3).unwrap();
        assert_eq!(look(&mut tail), (false, vec![]));
        std::fs::remove_file(&path).unwrap();
    }
    #[test]
    fn counts_activity_per_period() {
        let mut t = Track::default();
        for at in [1_000_000, 1_000_001, 1_000_000 + BEAT] {
            t.beat(Some(at));
        }
        let pulse = t.pulse(1_000_002 + BEAT);
        assert_eq!(pulse[BEATS - 2..], [2, 1]);
        assert_eq!(pulse.iter().map(|n| *n as u32).sum::<u32>(), 3);
    }
}
