//! Sessions that run outside the app or ended long ago, and how they come into it.
use super::{
    asks::Move,
    sessions::{is_wide, Look},
    storage::{key_of, stored_key, word, Stored},
    Service,
};
use crate::{
    fault,
    fault::{Res, Text},
    history::live::{end_session, Session},
    paths::{inside, real},
    project::{folder_there, name_of, repo_of},
    schema,
    terminal::{About, Size},
    types::{now, Agent, Client, RunOptions},
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::Serialize;
use serde_with::skip_serializing_none;
use std::{collections::HashMap, sync::Arc, thread, time::Duration};

/// How often it looks whether a session that is waited for is done.
const PACE: Duration = Duration::from_secs(2);
/// Looking for the title of a session means looking at the whole disk. A new one can get its title
/// soon, so it is looked for again after a minute, and then less and less often.
const SOON: f64 = 60_000.0;
const RARE: f64 = 3_600_000.0;

/// A session that goes on in a terminal of the app.
pub struct Opening {
    pub options: Option<RunOptions>,
    pub resume: String,
    /// Where it was started. The client finds it only from there.
    pub folder: String,
    pub title: Option<String>,
    /// Goes on with a copy, because another program still has it open.
    pub fork: bool,
    pub size: Option<Size>,
}
/// A session that runs in a window outside the app.
#[skip_serializing_none]
#[derive(Serialize)]
pub struct Elsewhere {
    pub client: Client,
    pub key: String,
    name: Nullable,
    state: String,
    since: f64,
    started: f64,
    dir: String,
    host: String,
    app: Nullable,
    title: Nullable,
    prompt: Nullable,
    agent: Option<String>,
    /// The terminal with a copy of it.
    copy: Option<String>,
    look: Option<Look>,
    /// It comes over when it is done with what it does now.
    waits: Option<bool>,
    problem: Option<Text>,
}
/// The page expects this field, also when nothing is known.
#[derive(Serialize)]
#[serde(transparent)]
struct Nullable(Option<String>);

/// What was found on the disk about a session that does not tell its title.
#[derive(Default)]
struct Known {
    /// When it was looked for last, and how long that is enough.
    at: f64,
    wait: f64,
    found: Option<Arc<Stored>>,
}
impl Known {
    fn is_due(&self, now: f64) -> bool {
        now - self.at >= self.wait
    }
    fn note(&mut self, now: f64, found: Option<Arc<Stored>>) {
        // When the disk could not be read, the last answer is still the best one.
        self.found = found.or(self.found.take());
        let has_title = self.found.as_ref().is_some_and(|old| word(old, "title").is_some());
        self.wait = if has_title { RARE } else { (self.wait * 2.0).clamp(SOON, RARE) };
        self.at = now;
    }
}
#[derive(Default)]
struct State {
    /// Those that come over when they are done with what they do now.
    waiting: HashMap<String, Move>,
    problems: HashMap<String, Text>,
    named: HashMap<String, Known>,
    /// Something looks after those that wait.
    watched: bool,
}
#[derive(Default)]
pub struct Moves(Mutex<State>);
impl Moves {
    pub fn close(&self) {
        self.0.lock().waiting.clear();
    }
    /// The sessions in other windows, newest first.
    pub fn list(&self, app: &Arc<Service>) -> Res<Vec<Elsewhere>> {
        let live = outside(app)?;
        let keys: Vec<String> = live.iter().map(session_key).collect();
        {
            let mut state = self.0.lock();
            state.waiting.retain(|name, _| keys.contains(name));
            state.problems.retain(|name, _| keys.contains(name));
            state.named.retain(|name, _| keys.contains(name));
        }
        if live.is_empty() {
            return Ok(vec![]);
        }
        let looks = app.sessions.others(app, &live)?;
        let nameless = live.iter().zip(&looks).zip(&keys).filter(|((s, (look, _)), _)| {
            s.title.is_none() && look.as_ref().is_none_or(|look| look.title.is_none())
        });
        self.learn(app, nameless.map(|(_, key)| key.clone()).collect());
        let here = app.terminals.agents()?;
        let state = self.0.lock();
        let shown =
            |((s, (look, agent)), id): ((Session, (Option<Look>, Option<String>)), &String)| {
                let old = state.named.get(id).and_then(|known| known.found.as_deref());
                let known = |name| old.and_then(|old| word(old, name)).map(str::to_owned);
                let key = s.key.unwrap_or_default();
                let copy = copy(&here, s.client, &key, s.host.as_deref()).map(|x| x.id.clone());
                let (title, prompt) = look
                    .as_ref()
                    .map_or((None, None), |look| (look.title.clone(), look.prompt.clone()));
                Elsewhere {
                    client: s.client,
                    key,
                    name: Nullable(s.name),
                    state: s.state,
                    since: s.since,
                    started: s.started,
                    dir: s.dir.unwrap_or_default(),
                    host: s.host.unwrap_or_default(),
                    app: Nullable(s.app),
                    title: Nullable(s.title.or(title).or_else(|| known("title"))),
                    prompt: Nullable(s.prompt.or(prompt).or_else(|| known("prompt"))),
                    agent: agent.or_else(|| known("agent")),
                    copy,
                    look,
                    waits: state.waiting.contains_key(id).then_some(true),
                    problem: state.problems.get(id).cloned(),
                }
            };
        let mut all: Vec<Elsewhere> = live.into_iter().zip(looks).zip(&keys).map(shown).collect();
        // Those that go on here already are only there to look something up.
        all.sort_by(|a, b| {
            a.copy.is_some().cmp(&b.copy.is_some()).then(b.started.total_cmp(&a.started))
        });
        Ok(all)
    }
    /// Reads the titles of sessions from their logs. Without them the list still works.
    fn learn(&self, app: &Service, keys: Vec<String>) {
        let at = now();
        {
            let state = self.0.lock();
            let due = |id: &String| state.named.get(id).is_none_or(|known| known.is_due(at));
            if !keys.iter().any(due) {
                return;
            }
        }
        // One look finds all of them, so the others do not need one of their own later.
        let found = app.storage.named(app, &keys, 500).unwrap_or_default();
        let mut by: HashMap<String, Arc<Stored>> =
            found.into_iter().map(|s| (stored_key(&s), Arc::new(s))).collect();
        let mut state = self.0.lock();
        for id in keys {
            let found = by.remove(&id);
            state.named.entry(id).or_default().note(at, found);
        }
    }
    pub fn stay(&self, client: Client, key: &str) {
        self.0.lock().waiting.remove(&key_of(client, key));
    }
    /// Opens a session in the app. Gives back its terminal, or none while it is waited for.
    pub fn move_in(&self, app: &Arc<Service>, q: &Move) -> Res<Option<String>> {
        let (client, key) = (q.client, &*q.key);
        if let Some(options) = &q.options {
            options.validate(client)?;
        }
        let name = key_of(client, key);
        self.0.lock().problems.remove(&name);
        let here = app.terminals.agents()?;
        if let Some(own) = goes_on(&here, client, key) {
            return Ok(Some(own.id.clone()));
        }
        let all = app.watcher.everywhere()?;
        let live = all.into_iter().find(|s| s.is(client, key));
        if let Some(terminal) = live.as_ref().and_then(|s| s.terminal.clone()) {
            return Ok(Some(terminal));
        }
        let host = live.as_ref().and_then(|s| s.host.as_deref());
        if let Some(copy) = copy(&here, client, key, host) {
            return Ok(Some(copy.id.clone()));
        }
        let works = live.as_ref().is_some_and(|s| s.state == "working");
        if q.busy.as_deref() == Some("wait") && works && host == Some("terminal") {
            self.0.lock().waiting.insert(name, q.clone());
            self.watch(app);
            return Ok(None);
        }
        self.0.lock().waiting.remove(&name);
        let old = app.storage.named(app, &[name], 1)?.into_iter().next();
        let known = |name| old.as_ref().and_then(|old| word(old, name)).map(str::to_owned);
        let folder = live.as_ref().and_then(|s| s.dir.clone()).or_else(|| known("dir"));
        let folder = folder.ok_or_else(|| fault!("moveMissing"))?;
        if !folder_there(&folder) {
            return Err(fault!("sessionFolderGone", path = folder));
        }
        let wanted = q.agent.clone().or_else(|| known("agent"));
        let owner = owner(app, &folder, client, wanted.as_deref())?;
        app.prepare(&owner, client)?;
        let fork = live.is_some() && host != Some("terminal");
        let runs = !fork && host.is_some();
        let (title, called) = live.map_or((None, None), |s| (s.title, s.name));
        let title = title.or_else(|| known("title")).or(called).or_else(|| known("prompt"));
        let how = Opening {
            options: q.options.clone(),
            resume: key.to_owned(),
            folder,
            title,
            fork,
            size: q.size,
        };
        let agent = app.pool.get()?.get(&owner.id)?;
        let opened = app.open_here(&agent, client, how, || {
            if old.as_ref().is_some_and(|old| js::truthy(old.get("packed"))) {
                app.storage.unpack(app, &known("id").unwrap_or_default())?;
            }
            if runs {
                end_session(&app.world, client, key)?;
            }
            Ok(())
        });
        opened.map(Some)
    }
    /// Looks after the sessions that wait, for as long as there are any.
    fn watch(&self, app: &Arc<Service>) {
        if std::mem::replace(&mut self.0.lock().watched, true) {
            return;
        }
        let app = Arc::downgrade(app);
        thread::spawn(move || loop {
            thread::sleep(PACE);
            let Some(app) = app.upgrade() else { return };
            // When this fails, the next look tries again.
            let _ = app.moves.look(&app);
            let mut state = app.moves.0.lock();
            if state.waiting.is_empty() {
                state.watched = false;
                return;
            }
        });
    }
    fn look(&self, app: &Arc<Service>) -> Res<()> {
        let live = app.watcher.everywhere()?;
        let waiting = self.0.lock().waiting.clone();
        for (name, q) in waiting {
            let s = live.iter().find(|s| s.is(q.client, &q.key));
            if s.is_some_and(|s| s.state == "working") {
                continue;
            }
            // Without it, the user has closed it or left it there meanwhile.
            let waited = self.0.lock().waiting.remove(&name).is_some();
            if s.is_none() || !waited {
                continue;
            }
            if let Err(e) = self.move_in(app, &Move { busy: Some("stop".into()), ..q }) {
                self.0.lock().problems.insert(name, e.0);
            }
        }
        Ok(())
    }
}
fn session_key(s: &Session) -> String {
    key_of(s.client, s.key.as_deref().unwrap_or_default())
}
/// The terminal of the app that a session goes on in.
fn goes_on<'a>(all: &'a [About], client: Client, key: &str) -> Option<&'a About> {
    all.iter().find(|x| x.ended.is_none() && x.client == client && x.resume.as_deref() == Some(key))
}
/// The terminal with a copy of a session that another program keeps open.
fn copy<'a>(all: &'a [About], client: Client, key: &str, host: Option<&str>) -> Option<&'a About> {
    let own =
        |x: &&About| x.ended.is_none() && x.client == client && x.copy_of.as_deref() == Some(key);
    all.iter().find(own).filter(|_| host == Some("app"))
}
fn outside(app: &Service) -> Res<Vec<Session>> {
    let mut all = app.watcher.everywhere()?;
    let here = app.terminals.agents()?;
    all.retain(|s| {
        s.terminal.is_none()
            && s.dir.as_ref().is_some_and(|dir| !dir.is_empty())
            && matches!(s.host.as_deref(), Some("terminal" | "app"))
            // The one that was closed for it can still be on the list of programs for a moment.
            && s.key.as_ref().is_some_and(|key| {
                !key.is_empty() && goes_on(&here, s.client, key).is_none()
            })
    });
    Ok(all)
}
/// The project of a folder. A folder without one becomes a project.
fn owner(app: &Service, folder: &str, client: Client, wanted: Option<&str>) -> Res<Agent> {
    let store = app.pool.get()?;
    let roots = store.roots()?;
    let place = real(folder)?;
    let known = roots
        .iter()
        .find(|(id, _)| Some(&**id) == wanted)
        .or_else(|| roots.iter().find(|(_, root)| inside(root, &place)));
    if let Some((id, _)) = known {
        return store.get(id);
    }
    let root = repo_of(&place)?;
    // It would take in the projects below it, for example when it is the home folder.
    if is_wide(&root, roots.iter().map(|(_, own)| &**own)) {
        return Err(fault!("moveChoose"));
    }
    let names: Vec<String> = store.list()?.into_iter().map(|a| a.name).collect();
    Ok(app.add(&root, &free_name(&root, &names), client, None)?.0)
}
/// A name for a project that no other one has.
fn free_name(root: &str, names: &[String]) -> String {
    let base = Some(name_of(root)).filter(|name| schema::fits("slug", name));
    let base = base.unwrap_or_else(|| "agent".into());
    let free = |name: &String| !names.contains(name);
    let next = (2..).map(|i| format!("{}-{i}", js::cut(&base, 44)));
    [base.clone()].into_iter().chain(next).find(free).expect("numbers do not end")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_new_project_gets_a_name_of_its_own() {
        let names = ["shop".to_owned(), "shop-2".into()];
        assert_eq!(free_name("/x/shop", &names), "shop-3");
        assert_eq!(free_name("/x/other", &names), "other");
        let long = "a".repeat(48);
        let next = free_name(&format!("/x/{long}"), &[long.clone()]);
        assert_eq!((next.len(), next.ends_with("-2")), (46, true));
    }
    #[test]
    fn the_disk_is_searched_less_and_less_often_for_a_title() {
        let mut known = Known::default();
        assert!(known.is_due(now()));
        let (mut at, mut looks) = (now(), 0);
        let day = at + 24.0 * RARE;
        while at < day {
            if known.is_due(at) {
                known.note(at, None);
                looks += 1;
            }
            at += SOON;
        }
        // Once a minute would be 1440 times.
        assert_eq!((looks, known.wait), (29, RARE));

        let stored = |v| Some(Arc::new(serde_json::from_value::<Stored>(v).unwrap()));
        let mut known = Known::default();
        known.note(0.0, stored(serde_json::json!({ "prompt": "Hello" })));
        assert_eq!(known.wait, SOON);
        known.note(SOON, stored(serde_json::json!({ "title": "A shop" })));
        assert_eq!(known.wait, RARE);
        // It is not lost when the disk cannot be read the next time.
        known.note(2.0 * RARE, None);
        assert_eq!(word(known.found.as_ref().unwrap(), "title"), Some("A shop"));
        assert!(!known.is_due(2.0 * RARE + SOON) && known.is_due(3.0 * RARE));
    }
    #[test]
    fn a_session_is_found_in_the_terminals_here() {
        let mut about = About::new("ra-1", Client::Codex);
        about.resume = Some("k".into());
        about.copy_of = Some("first".into());
        let mut all = vec![about];
        assert!(goes_on(&all, Client::Codex, "k").is_some());
        assert!(goes_on(&all, Client::Claude, "k").is_none());
        // Only another program keeps a session open that is copied.
        assert!(copy(&all, Client::Codex, "first", Some("app")).is_some());
        assert!(copy(&all, Client::Codex, "first", Some("terminal")).is_none());
        all[0].ended =
            Some(crate::terminal::Ended { at: 1.0, code: 0.0, lost: None, stopped: None });
        assert!(goes_on(&all, Client::Codex, "k").is_none());
    }
}
