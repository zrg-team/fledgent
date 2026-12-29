//! One log file, from the first line to its facts.
use crate::{
    claude, codex,
    read::{lines, Blocks},
    scope::Scope,
    session::{Digest, Metered, Session, Tokens, Trail},
};
use aho_corasick::AhoCorasick;
use rayon::prelude::*;
use std::{
    io,
    path::Path,
    sync::{
        atomic::{AtomicBool, AtomicUsize, Ordering},
        mpsc::sync_channel,
        LazyLock,
    },
    time::Duration,
};

const FIRST: usize = 256 << 10;
const BLOCK: usize = 1 << 20;
const LARGE: u64 = 32 << 20;
const AHEAD: usize = 8;
/// Large logs together keep about this many blocks in memory. With many of them open each one gets
/// few, and the last one gets as many as it can use.
const BUDGET: usize = 32;
/// The blocks that are read but not parsed yet, of all logs.
static HELD: AtomicUsize = AtomicUsize::new(0);

/// The blocks of one log. It can always have one, so no log waits for ever for another.
#[derive(Default)]
struct Share {
    blocks: AtomicUsize,
    left: AtomicBool,
}
impl Share {
    fn take(&self) {
        while self.blocks.load(Ordering::Acquire) > 0
            && HELD.load(Ordering::Acquire) >= BUDGET
            && !self.left.load(Ordering::Acquire)
        {
            std::thread::sleep(Duration::from_micros(100));
        }
        self.blocks.fetch_add(1, Ordering::AcqRel);
        HELD.fetch_add(1, Ordering::AcqRel);
    }
    /// Nobody parses this log any more. Its reader must not wait for a place, because the others
    /// can be in the same situation.
    fn leave(&self) {
        self.left.store(true, Ordering::Release);
    }
    fn give(&self, blocks: usize) {
        self.blocks.fetch_sub(blocks, Ordering::AcqRel);
        HELD.fetch_sub(blocks, Ordering::AcqRel);
    }
}
impl Drop for Share {
    /// A log can end early, with blocks that nobody parses any more.
    fn drop(&mut self) {
        HELD.fetch_sub(*self.blocks.get_mut(), Ordering::AcqRel);
    }
}

#[derive(Clone, Copy, PartialEq)]
pub enum Client {
    Claude,
    Codex,
}
impl Client {
    pub fn name(self) -> &'static str {
        match self {
            Client::Claude => "claude",
            Client::Codex => "codex",
        }
    }
}

pub struct Log<'a> {
    pub trail: Trail<'a>,
    sessions: Vec<Session>,
    last: usize,
    name: String,
    /// A sub-agent's own log.
    pub child: bool,
    /// The log has at least one row of conversation.
    pub talked: bool,
    /// Conversation without the header that says where it ran.
    pub orphan: bool,
    /// The session this log was forked from.
    pub parent: Option<String>,
    /// Read for the cost report: every folder, sub-agents included.
    pub usage: bool,
    pub rows: usize,
    pub model: String,
    pub running: Tokens,
}
impl Log<'_> {
    /// Resumed logs can hold rows of an earlier session, so every id is kept apart.
    pub fn session(&mut self, id: Option<String>) -> &mut Session {
        if let Some(id) = id.or_else(|| self.sessions.is_empty().then(|| self.name.clone())) {
            self.last = self.sessions.iter().position(|s| s.id == id).unwrap_or_else(|| {
                self.sessions.push(Session::new(id));
                self.sessions.len() - 1
            });
        }
        &mut self.sessions[self.last]
    }
    /// Returns a result as soon as the rest of the log can not change it.
    fn add(&mut self, rows: Rows) -> Option<Found> {
        match rows {
            Rows::Claude(list) => list.into_iter().for_each(|r| claude::fold(self, r)),
            Rows::Codex(list) => list.into_iter().for_each(|r| codex::fold(self, r)),
        }
        match self.trail.ours {
            Some(false) => Some(Found::Nothing),
            Some(true) if self.child && !self.usage => Some(Found::Child),
            _ => None,
        }
    }
}
enum Rows {
    Claude(Vec<claude::Row>),
    Codex(Vec<codex::Row>),
}
fn parse(client: Client, block: &[u8]) -> Rows {
    static CLAUDE: LazyLock<AhoCorasick> =
        LazyLock::new(|| AhoCorasick::new(claude::MARKS).unwrap());
    static CODEX: LazyLock<AhoCorasick> = LazyLock::new(|| AhoCorasick::new(codex::MARKS).unwrap());
    match client {
        Client::Claude => {
            let marks = &*CLAUDE;
            Rows::Claude(
                lines(block).filter(|l| marks.is_match(l)).filter_map(claude::row).collect(),
            )
        }
        Client::Codex => {
            let marks = &*CODEX;
            Rows::Codex(lines(block).filter(|l| marks.is_match(l)).filter_map(codex::row).collect())
        }
    }
}

pub enum Found {
    /// Another project, or a file without a conversation.
    Nothing,
    /// A conversation that does not say where it ran.
    Unknown,
    Child,
    Sessions(Vec<Digest>),
}
pub fn read(scope: &Scope, client: Client, path: &Path, size: u64) -> io::Result<Found> {
    let (log, end) = run(scope, client, path, size)?;
    if let Some(end) = end {
        return Ok(end);
    }
    if log.trail.ours.is_none() {
        return Ok(if log.talked || log.orphan { Found::Unknown } else { Found::Nothing });
    }
    let limited = log.trail.crossed;
    Ok(Found::Sessions(
        log.sessions.into_iter().map(|s| s.digest(client.name(), limited)).collect(),
    ))
}
/// Reads only what was used. The scope must accept every folder.
pub fn meter(scope: &Scope, client: Client, path: &Path, size: u64) -> io::Result<Vec<Metered>> {
    let (log, _) = run(scope, client, path, size)?;
    let dir = log.trail.home.map(|d| d.to_string_lossy().into_owned());
    let parent = log.parent;
    Ok(log.sessions.into_iter().map(|s| s.usage(dir.clone(), parent.clone())).collect())
}
fn run<'a>(
    scope: &'a Scope,
    client: Client,
    path: &Path,
    size: u64,
) -> io::Result<(Log<'a>, Option<Found>)> {
    let packed = path.extension().is_some_and(|e| e == "zst");
    let mut log = Log {
        trail: Trail::new(scope),
        sessions: vec![],
        last: 0,
        name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
        child: false,
        talked: false,
        orphan: false,
        parent: None,
        usage: scope.any,
        rows: 0,
        model: String::new(),
        running: Tokens::default(),
    };
    let mut blocks = Blocks::open(path, size)?;
    if log.usage && client == Client::Codex {
        blocks.unused = codex::UNUSED;
    }
    // Most files belong to other folders and are dropped after this block.
    let mut end = None;
    if let Some(first) = blocks.next(FIRST)? {
        end = log.add(parse(client, &first));
    }
    if end.is_none() && (if packed { size * 6 } else { size }) < LARGE {
        // Small files are already spread over the threads.
        while let (None, Some(block)) = (&end, blocks.next(BLOCK)?) {
            end = log.add(parse(client, &block));
        }
    } else if end.is_none() {
        let share = Share::default();
        let held = &share;
        // Keep reading or unpacking while the blocks before are parsed.
        std::thread::scope(|s| {
            let (send, receive) = sync_channel(AHEAD);
            s.spawn(move || {
                // The place is taken before the block is read, and one is left over at the end.
                held.take();
                while let Ok(Some(block)) = blocks.next(BLOCK) {
                    if send.send(block).is_err() {
                        break;
                    }
                    held.take();
                }
            });
            // Moved in, so that leaving early also stops the reader.
            let receive = receive;
            while let (None, Ok(block)) = (&end, receive.recv()) {
                let ready: Vec<_> =
                    std::iter::once(block).chain(receive.try_iter().take(AHEAD - 1)).collect();
                let rows: Vec<Rows> = ready.par_iter().map(|b| parse(client, b)).collect();
                held.give(ready.len());
                drop(ready);
                end = rows.into_iter().fold(end.take(), |end, r| end.or_else(|| log.add(r)));
            }
            held.leave();
        });
    }
    Ok((log, end))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn logs_that_end_early_do_not_wait_for_each_other() {
        let logs: Vec<Share> = (0..BUDGET).map(|_| Share::default()).collect();
        logs.iter().for_each(Share::take);
        assert!(HELD.load(Ordering::Acquire) >= BUDGET);
        std::thread::scope(|s| {
            let readers: Vec<_> = logs.iter().map(|log| s.spawn(|| log.take())).collect();
            std::thread::sleep(Duration::from_millis(20));
            // Everything is taken, and every reader waits for the others.
            assert!(readers.iter().all(|r| !r.is_finished()));
            logs.iter().for_each(Share::leave);
        });
        drop(logs);
        assert_eq!(HELD.load(Ordering::Acquire), 0);
    }
}
