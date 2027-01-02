//! Brings messages to their sessions. One small process does it for a project, and it is there only
//! while something waits, also when the app is closed. Whoever sends a message starts it, and the app
//! starts it again when it has ended with the terminal it came from.
//!
//! A message goes in only while the other session is free, so it never lands in the middle of a turn or
//! in a question for the user. Before the last step everything is asked once more, and after it the
//! message has to be in the log of the session. So none counts as delivered that is not, and none goes
//! in twice.
use super::{words, End, Message, Seen, State, Why};
use crate::{
    clients::{
        dialog::{self, Dialog, Screen},
        own,
    },
    fault::Res,
    home::World,
    paths::join,
    programs::detached,
    service::Service,
    terminal::{clean, About, Shown},
    types::{now, Agent},
};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs::{File, OpenOptions, TryLockError},
    sync::Arc,
    thread,
    time::{Duration, Instant},
};

/// The command with which the process starts.
pub const CARRIES: &str = "_post";
const SOON: Duration = Duration::from_millis(700);
const LATER: Duration = Duration::from_secs(10);
/// Only the user can change that one of these waits. Nobody has to look at it all the time, and the app
/// starts this again while it is open.
const RESTS: Duration = Duration::from_secs(600);
/// A free session writes down what it got sooner than this.
const ARRIVES: Duration = Duration::from_secs(40);
/// After so long in a free session it is looked for in the others.
const ELSEWHERE: Duration = Duration::from_secs(4);
/// A client that has just been opened draws its field only after a moment.
const OPENS: f64 = 4000.0;

/// A screen that does not show what is typed does not show it the next time either.
const TRIES: u8 = 3;

/// The session that a message goes to, for the file of its client.
pub struct Letter<'a> {
    pub world: &'a World,
    pub root: &'a str,
    pub about: &'a About,
    /// The client's own ID. A new session has none until its first request.
    pub key: Option<&'a str>,
}
/// Hands a text over. False when nothing of it went in, and then it is typed.
pub type WayIn = Box<dyn FnOnce(&str) -> Res<bool>>;

fn lock(app: &Service, agent: &str) -> Res<Option<File>> {
    let path = join(&[&app.pool.dir, &format!("messages-{agent}.lock")]);
    let file = OpenOptions::new().create(true).truncate(false).read(true).write(true).open(path)?;
    match file.try_lock() {
        Ok(()) => Ok(Some(file)),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(TryLockError::Error(e)) => Err(e.into()),
    }
}
/// Starts the process if it is not there.
pub fn rouse(app: &Service, agent: &str) -> Res<()> {
    if lock(app, agent)?.is_some() {
        let mut c = detached(&app.world.app);
        // It can come out of a session, and is no part of it.
        c.env_clear().envs(clean(&app.world));
        c.args([CARRIES, agent]).current_dir(&app.pool.dir).spawn()?;
    }
    Ok(())
}
/// Stays until nothing waits any more.
pub fn deliver(app: &Arc<Service>, agent: &str) -> Res<()> {
    let Some(_alone) = lock(app, agent)? else { return Ok(()) };
    let mut post = Post {
        app,
        typed: HashSet::new(),
        sought: HashMap::new(),
        tried: HashMap::new(),
        free: HashMap::new(),
    };
    let (mut pause, mut still, mut wrong, mut before) = (SOON, Instant::now(), 0, vec![]);
    loop {
        let (store, mut all) = (app.pool.get()?, vec![]);
        // The project can be gone by now, and its messages with it.
        if let Ok(a) = store.get(agent) {
            if !a.messages() {
                store.stop_messages(agent)?;
            }
            all = store.open_messages(agent)?;
            wrong = match post.round(&a, &all) {
                Ok(()) => 0,
                Err(e) if wrong > 5 => return Err(e),
                Err(_) => wrong + 1,
            };
            all = if all.is_empty() { all } else { store.open_messages(agent)? };
        }
        if all.is_empty() {
            return Ok(());
        }
        drop(store);
        let now: Vec<_> = all.iter().map(|(m, _)| (m.id.clone(), m.state, m.why)).collect();
        if now == before {
            pause = (pause * 5 / 4).min(LATER);
        } else {
            (pause, still, before) = (SOON, Instant::now(), now);
        }
        let asks = |m: &Message| {
            m.state == State::Waiting
                && matches!(m.why, Some(Why::Limit | Why::Draft | Why::Question))
        };
        if still.elapsed() > RESTS && all.iter().all(|(m, _)| asks(m)) {
            return Ok(());
        }
        thread::sleep(pause);
    }
}

struct Post<'a> {
    app: &'a Arc<Service>,
    /// Terminals whose client did not take a message in its own way.
    typed: HashSet<String>,
    /// When a message was last looked for in all conversations of its client.
    sought: HashMap<String, Instant>,
    /// How often a message could not be typed.
    tried: HashMap<String, u8>,
    /// Since when a session is free without having what was handed over to it.
    free: HashMap<String, Instant>,
}
/// Keys for one terminal.
struct Keys<'a>(&'a Service, &'a str);
impl dialog::Desk for Keys<'_> {
    fn press(&self, keys: &str) -> Res<()> {
        self.0.terminals.ask(&json!({ "op": "terminalWrite", "id": self.1, "text": keys }))
    }
    fn screen(&self) -> Option<Screen> {
        self.0.terminals.shown(self.1).map(|shown| Screen::new(&shown))
    }
    fn rest(&self, time: Duration) {
        thread::sleep(time);
    }
}
impl Post<'_> {
    fn round(&mut self, a: &Agent, all: &[(Message, u64)]) -> Res<()> {
        let store = self.app.pool.get()?;
        let of = |m: &Message, id: &str| m.to.terminal == id || m.from.terminal == id;
        let here = |x: &About| x.ended.is_none() && all.iter().any(|(m, _)| of(m, &x.id));
        let open: Vec<About> = self.app.terminals.agents()?.into_iter().filter(here).collect();
        let seen = self.app.seen_in(&a.root, &open)?;
        let key_of = |id: &str| {
            let at = open.iter().position(|x| x.id == id)?;
            seen[at].as_ref()?.key.clone()
        };
        let mut taken: HashSet<String> = HashSet::new();
        for (m, place) in all {
            let mut m = m.clone();
            // A new session gets its key only with its first request.
            let keys = [key_of(&m.from.terminal), key_of(&m.to.terminal)];
            for (end, key) in [&mut m.from, &mut m.to].into_iter().zip(keys) {
                end.key = key.or(end.key.take());
            }
            store.know_ends(&m)?;
            let (m, id) = (&m, &m.to.terminal);
            let at = open.iter().position(|x| x.id == *id);
            let look = at.and_then(|at| seen[at].as_ref());
            if m.state == State::Sending {
                self.follow(m, *place, at.is_some(), look)?;
                taken.insert(id.clone());
                continue;
            }
            let Some(at) = at else {
                store.step(&m.id, &[State::Waiting], State::Failed, Some(Why::Ended))?;
                continue;
            };
            if !a.messages() {
                continue;
            }
            // They go in one after another, and each of them begins a turn.
            let why = match taken.contains(id) {
                true => Some(Why::Works),
                false => self.holds(a, m, look, &open[at])?,
            };
            match why {
                Some(why) => _ = store.step(&m.id, &[State::Waiting], State::Waiting, Some(why))?,
                None => {
                    self.hand_over(a, m, &open[at], look.and_then(|look| look.key.as_deref()))?
                }
            }
            // One that the user has to allow does not hold up those of others.
            if why != Some(Why::Limit) {
                taken.insert(id.clone());
            }
        }
        Ok(())
    }
    /// Why a message cannot go in now.
    fn holds(&self, a: &Agent, m: &Message, seen: Option<&Seen>, to: &About) -> Res<Option<Why>> {
        if let Some(most) = a.settings.message_limit {
            let store = self.app.pool.get()?;
            let (sent, last) = store.sent_since(&a.id, &m.from.terminal)?;
            if sent as f64 >= most {
                if !self.was_asked(&m.from, last) {
                    return Ok(Some(Why::Limit));
                }
                store.allow_more(&a.id, &m.from.terminal)?;
            }
        }
        Ok(match seen.map(|seen| &*seen.state) {
            None => Some(Why::Starts),
            Some("working") if self.asks(to) => Some(Why::Question),
            Some("working") => Some(Why::Works),
            Some("waiting") => Some(Why::Question),
            Some("idle") => None,
            Some(_) => (now() - to.since < OPENS).then_some(Why::Starts),
        })
    }
    /// Some clients do not write down that they wait for an answer, and only their screen shows it.
    fn asks(&self, to: &About) -> bool {
        let client = own(to.client);
        client.waits_silently()
            && self.look(&to.id).is_some_and(|shown| client.dialog(&Screen::new(&shown)).is_some())
    }
    /// The user has written to a session since then, so its agent does not go on by itself.
    fn was_asked(&self, from: &End, since: f64) -> bool {
        let Some(key) = &from.key else { return false };
        let asked = |row: &Value| row["kind"] == "ask" && row["at"].as_f64() > Some(since);
        let page = self.app.chat_page(from.client, key, 0);
        page.is_ok_and(|page| page["rows"].as_array().is_some_and(|rows| rows.iter().any(asked)))
    }
    fn hand_over(&mut self, a: &Agent, m: &Message, to: &About, key: Option<&str>) -> Res<()> {
        let (app, store) = (self.app, self.app.pool.get()?);
        let letter = Letter { world: &app.world, root: &a.root, about: to, key };
        let way = match self.typed.contains(&to.id) {
            true => None,
            false => own(to.client).way_in(&letter),
        };
        let mut extra = 0;
        if way.is_none() {
            let (shown, read) = (self.look(&to.id), |s: &Screen| own(to.client).dialog(s));
            match typable(shown.as_ref(), read) {
                Ok(keys) => extra = keys,
                Err(Why::Old) => {
                    return store
                        .step(&m.id, &[State::Waiting], State::Failed, Some(Why::Old))
                        .map(drop)
                }
                Err(why) => {
                    return store
                        .step(&m.id, &[State::Waiting], State::Waiting, Some(why))
                        .map(drop)
                }
            }
        }
        // What is written from here on is new.
        let page = key.and_then(|key| app.chat_page(to.client, key, 0).ok());
        let place = page.and_then(|page| page["to"].as_u64()).unwrap_or(0);
        let text = words::letter(app, a, m)?;
        if !store.take_message(&a.id, &m.id, place)? {
            return Ok(());
        }
        match way {
            Some(way) => {
                if let Ok(false) = way(&text) {
                    self.typed.insert(to.id.clone());
                    store.step(&m.id, &[State::Sending], State::Waiting, None)?;
                }
            }
            None => {
                if !self.type_in(to, &text, extra) {
                    let tried = self.tried.entry(m.id.clone()).or_default();
                    *tried += 1;
                    let (next, why) = match *tried {
                        TRIES.. => (State::Failed, Some(Why::Unsure)),
                        _ => (State::Waiting, None),
                    };
                    store.step(&m.id, &[State::Sending], next, why)?;
                }
            }
        }
        Ok(())
    }
    /// What a terminal shows at this moment.
    fn look(&self, id: &str) -> Option<Shown> {
        self.app.terminals.shown(id);
        let fresh = |_| {
            thread::sleep(Duration::from_millis(120));
            self.app.terminals.shown(id)
        };
        (0..10).find_map(fresh)
    }
    /// False when nothing of it is in the session. One that stands in the field together with words of
    /// the user stays there, and the user decides about both.
    fn type_in(&self, to: &About, text: &str, extra: usize) -> bool {
        let desk = Keys(self.app, &to.id);
        let back = |count| dialog::Desk::press(&desk, &"\x7f".repeat(count)).is_ok();
        if extra > 0 && !back(extra) {
            return false;
        }
        let whole = dialog::pasted(text).chars().count();
        let read = |s: &Screen| own(to.client).dialog(s);
        // Somebody can begin to write at the same moment, and that must not go out with it.
        let alone = || {
            self.look(&to.id).and_then(|shown| shown.draft).is_some_and(|left| left.count == whole)
        };
        if dialog::hand_in(&desk, &read, text, alone).is_ok() {
            return true;
        }
        let left = self.look(&to.id).and_then(|shown| shown.draft);
        !left.is_some_and(|left| left.count == 0 || (left.count == whole && back(whole)))
    }
    /// Some clients do not say which of their conversations a terminal shows. With two of them in one
    /// folder it can be the other one, and the message itself tells it.
    fn seek(&self, m: &Message) -> Res<Option<String>> {
        let last = json!({
            "agent": m.agent, "client": m.to.client, "own": true, "sort": "new", "from": 0, "count": 8
        });
        let all = self.app.storage.sessions(self.app, last)?.list;
        let keys = all.iter().filter_map(|s| s["key"].as_str());
        let arrived = |key: &&str| {
            self.app.chat_page(m.to.client, key, 0).is_ok_and(|page| has(&page, &m.id))
        };
        Ok(keys.into_iter().find(arrived).map(str::to_owned))
    }
    /// Looks whether a message has arrived.
    fn follow(&mut self, m: &Message, place: u64, open: bool, seen: Option<&Seen>) -> Res<()> {
        let store = self.app.pool.get()?;
        let page = m.to.key.as_ref().map(|key| self.app.chat_page(m.to.client, key, place));
        if page.and_then(Result::ok).is_some_and(|page| has(&page, &m.id)) {
            self.free.remove(&m.id);
            return store.step(&m.id, &[State::Sending], State::Delivered, None).map(drop);
        }
        // It can still lie in the client while that one works or asks something.
        let busy = seen.is_some_and(|seen| matches!(&*seen.state, "working" | "waiting"));
        if open && busy {
            self.free.remove(&m.id);
            return Ok(());
        }
        let since = *self.free.entry(m.id.clone()).or_insert_with(Instant::now);
        let sought = self.sought.get(&m.id).is_some_and(|at| at.elapsed() < ARRIVES / 4);
        if since.elapsed() > ELSEWHERE && !sought {
            self.sought.insert(m.id.clone(), Instant::now());
            if let Some(key) = self.seek(m)? {
                let to = End { key: Some(key), ..m.to.clone() };
                store.know_ends(&Message { to, ..m.clone() })?;
                return store.step(&m.id, &[State::Sending], State::Delivered, None).map(drop);
            }
        }
        if !open || since.elapsed() > ARRIVES {
            self.free.remove(&m.id);
            store.step(&m.id, &[State::Sending], State::Failed, Some(Why::Unsure))?;
        }
        Ok(())
    }
}
/// Whether a message is in a conversation.
fn has(page: &Value, id: &str) -> bool {
    let own = |row: &Value| row["kind"] == "message" && row["message"] == id;
    page["rows"].as_array().is_some_and(|rows| rows.iter().any(own))
}
/// Whether a text can be typed into a session now, and how many letters have to go first. Those are the
/// keys that have answered an earlier question.
pub(super) fn typable(
    shown: Option<&Shown>,
    read: impl Fn(&Screen) -> Option<Dialog>,
) -> Result<usize, Why> {
    let shown = shown.ok_or(Why::Starts)?;
    let left = shown.draft.ok_or(Why::Old)?;
    if read(&Screen::new(shown)).is_some() {
        return Err(Why::Question);
    }
    if left.count > 0 && !left.keys {
        return Err(Why::Draft);
    }
    Ok(left.count)
}
