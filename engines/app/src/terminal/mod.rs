//! The terminals that the app shows in its own window. Each runs in a program of its own, so an
//! agent goes on while the app is closed, and two windows can show the same one.
mod cards;
mod env;
mod host;
mod shells;
mod view;

pub use cards::{inbox, About, Card, Ended, Kind, State};
pub use env::clean;
pub use host::Draft;
pub use shells::shells;
pub use view::{Part, Shown, Size};

use crate::{
    fault,
    fault::Res,
    home::{random, World},
    project::hash,
    types::now,
};
use cards::Cards;
use host::{host, Line, Run, Wire};
use indexmap::IndexMap;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, Value};
use serde_with::skip_serializing_none;
use std::{
    net::Shutdown,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread,
};
use view::View;

const USUAL: Size = Size { cols: 80.0, rows: 18.0 };
/// A shell that fails this soon, before somebody has typed anything, could not start. What it says
/// stays. A Linux inside of Windows needs some seconds for that.
const AT_ONCE: f64 = 30_000.0;

/// One terminal, and the connection to its program, which can be older than this process.
struct Terminal {
    card: Mutex<Card>,
    cards: Arc<Cards>,
    view: View,
    wire: Arc<Wire>,
    /// The user has ended it.
    stopped: AtomicBool,
    /// This process does not care any more how it ends.
    left: AtomicBool,
    /// This process only looks at it, see `Terminals::guest`.
    guest: bool,
    /// Somebody has typed in it.
    used: AtomicBool,
}
impl Terminal {
    fn new(card: Card, size: Size, cards: &Arc<Cards>, guest: bool) -> Res<Arc<Self>> {
        let wire = Arc::<Wire>::default();
        let ended = card.about.ended.is_some();
        let at = card.at.clone().filter(|_| !ended);
        let all = at.as_ref().is_some_and(|at| at.v.is_none());
        let terminal = Arc::new(Terminal {
            card: Mutex::new(card),
            cards: cards.clone(),
            view: View::new(size, all, wire.clone()),
            wire,
            stopped: AtomicBool::new(false),
            left: AtomicBool::new(false),
            guest,
            used: AtomicBool::new(false),
        });
        if ended {
            terminal.view.end();
        }
        if let Some(at) = at {
            let own = terminal.clone();
            thread::Builder::new().stack_size(256 << 10).spawn(move || {
                own.wire.listen(&at, |line| own.hear(&line));
                // Without a word about the end, the terminal or the computer was ended from
                // outside.
                own.end(1.0, true);
            })?;
        }
        Ok(terminal)
    }
    fn about(&self) -> About {
        self.card.lock().about.clone()
    }
    fn is_open(&self) -> bool {
        self.card.lock().about.ended.is_none()
    }
    fn tell(&self, message: Value) {
        if self.is_open() {
            self.wire.tell(&message);
        }
    }
    fn hear(&self, line: &Line) {
        self.view.hear(line);
        if let Some(code) = line.exit {
            self.end(code, false);
        }
    }
    fn end(&self, code: f64, lost: bool) {
        if self.left.load(Ordering::Relaxed) {
            return;
        }
        let stopped = self.stopped.load(Ordering::Relaxed).then_some(true);
        {
            let mut card = self.card.lock();
            if card.about.ended.is_some() {
                return;
            }
            let lost = (lost && stopped.is_none()).then_some(true);
            card.about.ended = Some(Ended { at: now(), code, lost, stopped });
            card.at = None;
            // A guest can be kept from reaching it, and must not say that it is gone.
            if self.cards.has(&card.about.id) && !(self.guest && lost.is_some()) {
                // Without the note it is only looked for once more after the next start.
                let _ = self.cards.save(&card);
            }
        }
        self.wire.close(Shutdown::Both);
        self.view.end();
    }
    /// Ends the program, and all that it started, for the user.
    fn stop(&self) {
        self.stopped.store(true, Ordering::Relaxed);
        self.tell(json!("stop"));
    }
    /// Ends the program when nobody will look at it again.
    fn finish(&self) {
        self.tell(json!("stop"));
        self.left.store(true, Ordering::Relaxed);
        // The last words still arrive.
        self.wire.close(Shutdown::Write);
        self.view.close();
    }
    /// Stops listening. The program goes on, unless it is bound to the app.
    fn leave(&self) {
        self.left.store(true, Ordering::Relaxed);
        self.wire.close(Shutdown::Both);
        self.view.close();
    }
}

pub struct Task {
    /// Who runs, without its ID and times.
    pub about: About,
    pub kind: Kind,
    pub run: Vec<String>,
    pub cwd: String,
    /// Variables beside those that the user has.
    pub env: Vec<(String, String)>,
    pub size: Option<Size>,
}
/// A terminal of **Files**.
#[skip_serializing_none]
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Opened {
    pub id: String,
    pub shell: String,
    /// The name of the shell, with a number when it is open more than once.
    pub name: String,
    pub since: f64,
    /// Only when it could not start.
    pub ended: Option<Ended>,
}
#[derive(Default)]
struct Open {
    all: IndexMap<String, Arc<Terminal>>,
    /// The cards at the last look.
    known: Option<Arc<Vec<Card>>>,
}
/// The name with the lowest number that is free, so a second one of the same kind can be told apart.
fn numbered(open: &Open, agent: &str, name: String) -> String {
    let used = |one: &str| {
        open.all.values().any(|terminal| {
            let Card { about, kind, .. } = &*terminal.card.lock();
            *kind == Kind::Shell && about.agent == agent && about.title.as_deref() == Some(one)
        })
    };
    let more = (2..).map(|n| format!("{name} {n}"));
    [name.clone()].into_iter().chain(more).find(|one| !used(one)).unwrap_or(name)
}
pub struct Terminals {
    world: Arc<World>,
    cards: Arc<Cards>,
    open: Mutex<Open>,
    guest: bool,
}
impl Terminals {
    pub fn new(world: &Arc<World>) -> Self {
        let cards = Arc::new(Cards::new(&world.data));
        Terminals { world: world.clone(), cards, open: Mutex::default(), guest: false }
    }
    /// For a process that is no window. It only knows the sessions, and leaves everything as it is when
    /// it ends.
    pub fn guest(world: &Arc<World>) -> Self {
        Terminals { guest: true, ..Terminals::new(world) }
    }
    /// What is written down about a terminal.
    pub fn card(&self, id: &str) -> Option<Card> {
        self.cards.all().iter().find(|card| card.about.id == id).cloned()
    }
    /// Finds the terminals of an earlier start and of other windows.
    pub fn restore(&self) -> Res<()> {
        let mut open = self.open.lock();
        let known = self.cards.all();
        // Nothing has come or gone since the last look.
        if open.known.as_ref().is_some_and(|old| Arc::ptr_eq(old, &known)) {
            return Ok(());
        }
        let here = |card: &&Card| !self.guest || card.kind == Kind::Agent;
        for card in known.iter().filter(here) {
            if !open.all.contains_key(&card.about.id) {
                let terminal = Terminal::new(card.clone(), USUAL, &self.cards, self.guest)?;
                open.all.insert(card.about.id.clone(), terminal);
            }
        }
        // Another window has closed it.
        open.all.retain(|id, terminal| {
            let stays = !terminal.card.lock().kind.is_kept()
                || known.iter().any(|card| card.about.id == *id);
            if !stays {
                terminal.leave();
            }
            stays
        });
        open.known = Some(known);
        Ok(())
    }
    /// Resolves with the ID of the new terminal.
    pub fn start(&self, task: Task) -> Res<String> {
        let mut about = task.about;
        if task.kind == Kind::Check {
            if self.is_busy(&about.agent) {
                return Err(fault!("terminalBusy"));
            }
            self.drop_check(&about.agent);
        }
        (about.id, about.since) = (random(8), now());
        let mut env = clean(&self.world);
        env.extend(task.env);
        let by_hand = task.kind == Kind::Shell;
        if by_hand {
            // The app can have been started by one PowerShell, and the other one cannot load its
            // modules. Each of them finds its own when nobody has said where they are.
            env.retain(|(name, _)| !name.eq_ignore_ascii_case("PSModulePath"));
        } else {
            env.push(("FLEDGENT_TERMINAL".into(), about.id.clone()));
        }
        let post = (task.kind == Kind::Agent).then(|| random(32));
        env.extend(post.iter().map(|word| (crate::messages::PROOF.to_owned(), word.clone())));
        let size = task.size.unwrap_or(USUAL);
        let bound = !task.kind.goes_on();
        let at =
            host(&self.world, Run { run: task.run, cwd: task.cwd, env, size, bound, by_hand })?;
        let id = about.id.clone();
        // Both at once, or another request would think that a window has closed it.
        let mut open = self.open.lock();
        if by_hand {
            about.title = about.title.map(|name| numbered(&open, &about.agent, name));
        }
        let card = Card { about, kind: task.kind, at: Some(at), post: post.map(hash) };
        if card.kind.is_kept() {
            self.cards.save(&card)?;
        }
        open.all.insert(id.clone(), Terminal::new(card, size, &self.cards, self.guest)?);
        Ok(id)
    }
    fn all(&self) -> Vec<Arc<Terminal>> {
        self.open.lock().all.values().cloned().collect()
    }
    fn get(&self, id: &str) -> Option<Arc<Terminal>> {
        self.open.lock().all.get(id).cloned()
    }
    /// The terminal that checks the draft of an agent.
    pub fn check(&self, agent: &str) -> Option<State> {
        self.all().iter().find_map(|terminal| {
            let card = terminal.card.lock();
            let own = card.kind == Kind::Check && card.about.agent == agent;
            own.then(|| card.about.state())
        })
    }
    fn is_busy(&self, agent: &str) -> bool {
        self.check(agent).is_some_and(|state| state.ended.is_none())
    }
    /// Forgets the check of an agent, and ends it if it still runs.
    pub fn drop_check(&self, agent: &str) {
        if let Some(state) = self.check(agent) {
            self.end(&state.id);
        }
    }
    /// Ends and forgets everything of an agent that is no longer there.
    pub fn drop_all(&self, agent: &str) -> Res<()> {
        self.restore()?;
        for about in self.all().iter().map(|terminal| terminal.about()) {
            if about.agent == agent {
                self.end(&about.id);
            }
        }
        Ok(())
    }
    /// How one terminal is doing. None when it is gone.
    pub fn state(&self, id: &str) -> Option<State> {
        self.get(id).map(|terminal| terminal.about().state())
    }
    /// Ends one terminal, and forgets it.
    pub fn end(&self, id: &str) {
        let mut open = self.open.lock();
        let found = open.all.shift_remove(id);
        self.cards.remove(id);
        drop(open);
        if let Some(terminal) = found {
            terminal.finish();
        }
    }
    /// The sessions that the user works with, oldest first.
    pub fn agents(&self) -> Res<Vec<About>> {
        self.restore()?;
        let mut all = vec![];
        for terminal in self.all() {
            terminal.view.tidy();
            let card = terminal.card.lock();
            if card.kind == Kind::Agent {
                all.push(card.about.clone());
            }
        }
        all.sort_by(|a, b| a.since.total_cmp(&b.since));
        Ok(all)
    }
    /// The terminals of a project that somebody works in themselves, oldest first. One whose shell
    /// has ended is gone, as in any other terminal, unless it could not even start.
    pub fn shells(&self, agent: &str) -> Res<Vec<Opened>> {
        self.restore()?;
        let (mut all, mut over) = (vec![], vec![]);
        for terminal in self.all() {
            let card = terminal.card.lock();
            if card.kind != Kind::Shell || card.about.agent != agent {
                continue;
            }
            let about = card.about.clone();
            drop(card);
            terminal.view.tidy();
            let used = terminal.used.load(Ordering::Relaxed);
            let failed = |end: &Ended| {
                let well = end.code == 0.0 || end.lost.is_some() || end.stopped.is_some();
                !well && !used && end.at - about.since < AT_ONCE
            };
            if about.ended.as_ref().is_some_and(|end| !failed(end)) {
                over.push(about.id);
                continue;
            }
            all.push(Opened {
                id: about.id,
                shell: about.shell.unwrap_or_default(),
                name: about.title.unwrap_or_default(),
                since: about.since,
                ended: about.ended,
            });
        }
        over.iter().for_each(|id| self.end(id));
        all.sort_by(|a, b| a.since.total_cmp(&b.since));
        Ok(all)
    }
    /// Writes down what is needed to go on with a session after it has ended.
    pub fn learn(&self, id: &str, title: Option<&str>, resume: Option<&str>) -> Res<()> {
        let Some(terminal) = self.get(id) else { return Ok(()) };
        let mut card = terminal.card.lock();
        if card.about.title.as_deref() == title && card.about.resume.as_deref() == resume {
            return Ok(());
        }
        card.about.title = title.map(str::to_owned);
        card.about.resume = resume.map(str::to_owned);
        if self.cards.has(id) {
            self.cards.save(&card)?;
        }
        Ok(())
    }
    /// Leaves the agents running, and the shells of the user.
    pub fn close(&self) {
        let all = std::mem::take(&mut self.open.lock().all);
        for (id, terminal) in all {
            let kind = terminal.card.lock().kind;
            if kind.goes_on() {
                terminal.leave();
            } else {
                self.cards.remove(&id);
                terminal.finish();
            }
        }
    }
    fn found(&self, id: &str) -> Res<Arc<Terminal>> {
        if self.get(id).is_none() {
            self.restore()?;
        }
        self.get(id).ok_or_else(|| fault!("terminalGone"))
    }
    /// The output of a terminal after `from`. Without `now` it waits for more.
    pub fn read(&self, id: &str, from: u64, now: bool) -> Res<Part> {
        Ok(self.found(id)?.view.read(from, now))
    }
    pub(crate) fn tail(&self, id: &str, since: std::time::Instant) -> Option<String> {
        self.get(id)?.view.tail(since)
    }
    /// Its recent rows, without being one who reads it. None at the first time.
    pub fn shown(&self, id: &str) -> Option<Shown> {
        self.get(id)?.view.shown()
    }
    /// The other questions about one terminal. Reading has an answer, so it has a way of its own.
    pub fn ask(&self, q: &Value) -> Res<()> {
        let id = q["id"].as_str().unwrap_or_default();
        let terminal = self.found(id)?;
        match q["op"].as_str() {
            Some("terminalWrite") => {
                // The page itself answers what a program asks about the screen, and that starts with
                // an escape sign.
                if q["text"].as_str().is_some_and(|text| !text.starts_with('\x1b')) {
                    terminal.used.store(true, Ordering::Relaxed);
                }
                terminal.tell(json!({ "write": q["text"] }))
            }
            Some("terminalSize") => {
                terminal.tell(json!({ "resize": { "cols": q["cols"], "rows": q["rows"] } }))
            }
            Some("terminalStop") => terminal.stop(),
            _ => self.end(id),
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        testing::{stand_in, Desk},
        types::Client,
    };
    use std::time::{Duration, Instant};

    /// Nothing goes on after a test, also when it fails.
    struct All(Terminals);
    impl std::ops::Deref for All {
        type Target = Terminals;
        fn deref(&self) -> &Terminals {
            &self.0
        }
    }
    impl Drop for All {
        fn drop(&mut self) {
            for terminal in self.all() {
                self.end(&terminal.about().id);
            }
        }
    }
    fn terminals(world: &Arc<World>) -> All {
        All(Terminals::new(world))
    }
    fn world(name: &str) -> (Desk, Arc<World>) {
        let desk = Desk::new(name);
        // Windows has no network without this one.
        let system = std::env::vars().find(|(name, _)| name.eq_ignore_ascii_case("SystemRoot"));
        let vars = system.into_iter().chain([("CLAUDECODE".to_owned(), "1".to_owned())]);
        let world = Arc::new(World::new(desk.0.clone(), vars).unwrap());
        std::fs::create_dir_all(&world.data).unwrap();
        stand_in(&world.sibling("term"));
        (desk, world)
    }
    fn task(world: &World, agent: &str, kind: Kind) -> Task {
        let about = About { title: Some("First".into()), ..About::new(agent, Client::Claude) };
        let (run, cwd) = (vec!["claude".into()], world.home.clone());
        Task { about, kind, run, cwd, env: vec![], size: None }
    }
    fn write(all: &Terminals, id: &str, text: &str) {
        all.ask(&json!({ "op": "terminalWrite", "id": id, "text": text })).unwrap();
    }
    /// Reads on until the text is there.
    fn read_to(all: &Terminals, id: &str, mut from: u64, end: &str) -> Part {
        let mut text = String::new();
        let start = Instant::now();
        loop {
            assert!(start.elapsed() < Duration::from_secs(15), "{end:?} is not in {text:?}");
            let part = all.read(id, from, false).unwrap();
            (text, from) = (text + &part.text, part.to);
            if text.ends_with(end) || part.ended {
                return Part { text, ..part };
            }
        }
    }
    fn ended(all: &Terminals, id: &str) -> Ended {
        let start = Instant::now();
        loop {
            if let Some(ended) = all.state(id).unwrap().ended {
                return ended;
            }
            assert!(start.elapsed() < Duration::from_secs(20));
            thread::sleep(Duration::from_millis(10));
        }
    }
    #[test]
    fn a_page_sees_the_picture_and_then_what_is_new() {
        let (_desk, world) = world("page");
        let all = terminals(&world);
        let id = all.start(task(&world, "a", Kind::Agent)).unwrap();
        let first = all.read(&id, 0, false).unwrap();
        assert_eq!((&*first.text, first.from, first.size), ("claude true", first.to, USUAL));
        write(&all, &id, "đường");
        let next = read_to(&all, &id, first.to, "đường");
        assert_eq!((&*next.text, next.to - next.from, next.ended), ("đường", 9, false));
        // A place inside of a letter is no reason to fail.
        assert_eq!(all.read(&id, next.from + 1, true).unwrap().text, "đường");
        // Each part is for one size.
        all.ask(&json!({ "op": "terminalSize", "id": id, "cols": 100, "rows": 30 })).unwrap();
        write(&all, &id, "wide");
        let wide = read_to(&all, &id, next.to, "wide");
        assert_eq!((&*wide.text, wide.size.cols), ("\0wide", 100.0));
        assert_eq!(all.read(&id, next.from, true).unwrap().size, USUAL);
        // A page that comes later gets the picture that is there now.
        assert_eq!(all.read(&id, 0, true).unwrap().text, "wide");
        write(&all, &id, "ends");
        assert_eq!(ended(&all, &id).code, 3.0);
        let last = all.read(&id, wide.to, false).unwrap();
        assert!(last.ended && last.text.is_empty());
        all.ask(&json!({ "op": "terminalClose", "id": id })).unwrap();
        assert!(all.read(&id, 0, true).unwrap_err().is("terminalGone"));
        assert_eq!(all.cards.all().len(), 0);
    }
    #[test]
    fn a_page_that_falls_behind_goes_on_with_a_picture() {
        let (_desk, world) = world("behind");
        let all = terminals(&world);
        let id = all.start(task(&world, "a", Kind::Agent)).unwrap();
        let first = all.read(&id, 0, false).unwrap();
        write(&all, &id, "many");
        write(&all, &id, "!");
        // Nobody reads, so the terminal has to wait, and little of it is kept here.
        thread::sleep(Duration::from_millis(400));
        let kept = all.get(&id).unwrap().view.kept();
        assert!((500_000..700_000).contains(&kept), "{kept}");
        let rest = read_to(&all, &id, first.to, "!");
        assert_eq!(rest.text.len(), 2000 * 1024 + 1);
        // The page has it all as soon as it asks for more.
        assert_eq!(all.read(&id, rest.to, true).unwrap().text, "");
        assert!(all.get(&id).unwrap().view.kept() < 200_000);
        assert_eq!(all.read(&id, first.to, true).unwrap().text, "!");
        all.end(&id);
    }
    #[test]
    fn agents_go_on_without_the_app() {
        let (_desk, world) = world("goes-on");
        let before = terminals(&world);
        let id = before.start(task(&world, "a", Kind::Agent)).unwrap();
        let check = before.start(task(&world, "a", Kind::Check)).unwrap();
        before.learn(&id, Some("A title"), Some("key")).unwrap();
        assert!(before.start(task(&world, "a", Kind::Check)).unwrap_err().is("terminalBusy"));
        before.close();
        let after = terminals(&world);
        let found = after.agents().unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!((&found[0].id, found[0].title.as_deref()), (&id, Some("A title")));
        assert_eq!(found[0].resume.as_deref(), Some("key"));
        assert!(after.state(&check).is_none());
        write(&after, &id, "still here");
        assert_eq!(read_to(&after, &id, 0, "still here").text, "still here");
        // Two windows show the same one, and one of them closes it.
        let window = terminals(&world);
        assert_eq!(window.agents().unwrap().len(), 1);
        after.drop_all("a").unwrap();
        thread::sleep(Duration::from_millis(150));
        assert_eq!(window.agents().unwrap().len(), 0);
    }
    #[test]
    fn shells_go_on_without_the_app_and_are_gone_when_they_end() {
        let (_desk, world) = world("shells");
        let shell = |agent: &str| {
            let mut task = task(&world, agent, Kind::Shell);
            (task.about.shell, task.about.title) = (Some("sh".into()), Some("Shell".into()));
            task
        };
        let before = terminals(&world);
        let first = before.start(shell("a")).unwrap();
        let second = before.start(shell("a")).unwrap();
        before.start(shell("b")).unwrap();
        let names = |all: &Terminals| -> Vec<String> {
            all.shells("a").unwrap().into_iter().map(|x| x.name).collect()
        };
        assert_eq!(names(&before), ["Shell", "Shell 2"]);
        // No agent runs in it, and it does not look like one to what it starts.
        assert!(before.agents().unwrap().is_empty());
        assert_eq!(before.read(&first, 0, true).unwrap().text, "claude false");
        before.close();
        let after = terminals(&world);
        assert_eq!(names(&after), ["Shell", "Shell 2"]);
        // The number that is free is taken first.
        after.ask(&json!({ "op": "terminalClose", "id": first })).unwrap();
        after.start(shell("a")).unwrap();
        assert_eq!(names(&after), ["Shell 2", "Shell"]);
        after.ask(&json!({ "op": "terminalStop", "id": second })).unwrap();
        assert_eq!(ended(&after, &second).stopped, Some(true));
        assert_eq!(names(&after), ["Shell"]);
        assert!(after.state(&second).is_none());
        // The last command of somebody can have failed. That is not about the shell.
        let left = after.start(shell("a")).unwrap();
        write(&after, &left, "ends");
        assert_eq!(ended(&after, &left).code, 3.0);
        assert_eq!(names(&after), ["Shell"]);
        // One that could not start says why, so it stays until somebody has seen that.
        let failed = after.start(shell("a")).unwrap();
        after.found(&failed).unwrap().tell(json!({ "write": "ends" }));
        assert_eq!(ended(&after, &failed).code, 3.0);
        let list = after.shells("a").unwrap();
        assert!(list[1].id == failed && list[1].ended.is_some());
        after.drop_all("a").unwrap();
        assert!(names(&after).is_empty() && after.shells("b").unwrap().len() == 1);
    }
    #[test]
    fn it_is_noted_how_a_session_ended() {
        let (_desk, world) = world("ended");
        let all = terminals(&world);
        let id = all.start(task(&world, "a", Kind::Agent)).unwrap();
        all.ask(&json!({ "op": "terminalStop", "id": id })).unwrap();
        assert_eq!(ended(&all, &id).stopped, Some(true));
        // It is there again after a restart, and can go on.
        let found = Terminals::new(&world).agents().unwrap();
        assert_eq!(found[0].ended.as_ref().unwrap().stopped, Some(true));
        // Nothing listens there any more.
        let mut card = all.cards.all()[0].clone();
        card.about.ended = None;
        card.at = Some(host::Address { port: 1, v: Some(1), key: "k".into(), proof: "p".into() });
        card.about.id = "00000000000000aa".into();
        all.cards.save(&card).unwrap();
        let later = terminals(&world);
        later.restore().unwrap();
        assert_eq!(ended(&later, &card.about.id).lost, Some(true));
        assert!(later.read(&card.about.id, 0, false).unwrap().ended);
    }
    #[test]
    fn a_terminal_that_cannot_start_says_why() {
        let (_desk, world) = world("start");
        let all = terminals(&world);
        let mut wrong = task(&world, "a", Kind::Check);
        wrong.run = vec!["missing".into()];
        let e = all.start(wrong).unwrap_err();
        assert!(e.is("terminalNotStarted") && e.to_string().contains("not found"));
        let mut bare = (*world).clone();
        bare.app = world.home.clone();
        let none = terminals(&Arc::new(bare));
        assert!(none.start(task(&world, "a", Kind::Check)).unwrap_err().is("scannerMissing"));
        assert!(all.agents().unwrap().is_empty());
    }
    /// Programs from before there were pictures say everything once.
    #[test]
    fn an_older_program_is_understood() {
        let view = View::new(USUAL, true, Arc::default());
        let hear = |line: Value| view.hear(&serde_json::from_value(line).unwrap());
        hear(json!({ "from": 100, "cols": 80, "rows": 18, "data": "one\n" }));
        hear(json!({ "data": "two" }));
        let part = view.read(0, false);
        assert_eq!((&*part.text, part.from, part.to), ("one\ntwo", 100, 107));
        hear(json!({ "cols": 90, "rows": 20 }));
        assert_eq!(view.read(107, false).size.cols, 90.0);
        hear(json!({ "data": "line of text\n".repeat(100_000) }));
        let part = view.read(0, true);
        assert!(part.text.starts_with("line") && part.text.len() < 1_000_000);
        view.end();
        assert!(view.read(part.to, false).ended);
    }
}
