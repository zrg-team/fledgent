//! The agents in the terminals of the app, with what each of them does now.
use super::{asks::Looked, Service};
use crate::{
    clients::dialog::Asks,
    fault,
    fault::Res,
    history::live::{Live, Ran, Session, Tree},
    messages::Seen,
    paths::{dirname, inside, real},
    project::repo_of,
    terminal::{About, Ended},
    types::Client,
};
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, value::RawValue, Map, Value};
use serde_with::skip_serializing_none;
use std::{
    collections::{HashMap, HashSet},
    sync::{
        mpsc::{channel, Receiver},
        Arc,
    },
    thread,
    time::{Duration, Instant},
};

/// The list does not wait longer than this for news. The first look can read long logs.
const PATIENCE: Duration = Duration::from_millis(400);
/// Does something in a thread of its own. Nothing comes out of the channel, and it ends with it.
fn aside(work: impl FnOnce() + Send + 'static) -> Receiver<()> {
    let (end, ended) = channel();
    let _ = thread::Builder::new().stack_size(1 << 20).spawn(move || {
        let _end = end;
        work();
    });
    ended
}

/// What an agent in a terminal does now, as far as its client records it.
#[skip_serializing_none]
#[derive(Serialize)]
pub struct Look {
    pub(super) state: String,
    since: f64,
    #[serialize_always]
    name: Option<String>,
    #[serialize_always]
    pub title: Option<String>,
    #[serialize_always]
    pub prompt: Option<String>,
    asks: Option<Asks>,
    doing: Box<RawValue>,
    #[serialize_always]
    model: Option<String>,
    context: f64,
    #[serialize_always]
    window: Option<f64>,
    beat: Box<RawValue>,
    /// The last step, when nothing runs.
    #[serialize_always]
    last: Option<Box<RawValue>>,
    /// The linked worktree it works in, by its branch.
    tree: Option<String>,
    tasks: Vec<Map<String, Value>>,
    past: Vec<Map<String, Value>>,
}
/// What a sub-agent says is in a log, and a command can have a file that it writes to.
fn reads(task: &Map<String, Value>) -> bool {
    task["kind"] == "agent" || task.get("output").is_some_and(Value::is_string)
}
fn look_of(s: &Session, trees: &[Tree]) -> Look {
    let placed = |id: Option<&str>| -> Option<String> {
        let tree = trees.iter().find(|x| Some(&*x.id) == id)?;
        Some(tree.branch.as_ref().unwrap_or(&tree.id).clone())
    };
    // Only this program needs to know where a command writes.
    let shown = |t: &Map<String, Value>, now: bool| {
        let reads = reads(t);
        let mut task = t.clone();
        task.shift_remove("output");
        if now {
            task.shift_remove("steps");
        }
        let tree = task.shift_remove("tree").filter(|_| now);
        task.insert("reads".into(), reads.into());
        if let Some(tree) = placed(tree.as_ref().and_then(Value::as_str)) {
            task.insert("tree".into(), tree.into());
        }
        task
    };
    Look {
        state: s.state.clone(),
        since: s.since,
        name: s.name.clone(),
        title: s.title.clone(),
        prompt: s.prompt.clone(),
        asks: s.asks.clone(),
        doing: s.doing.clone(),
        model: s.model.clone(),
        context: s.context,
        window: s.window,
        beat: s.beat.clone(),
        last: s.steps.first().cloned(),
        tree: placed(s.tree.as_deref()),
        tasks: s.tasks.iter().map(|t| shown(t, true)).collect(),
        past: s.past.iter().map(|t| shown(t, false)).collect(),
    }
}

/// One agent in a terminal of the app, or a run of Fledgent itself.
#[skip_serializing_none]
#[derive(Serialize)]
pub struct Shown {
    #[serde(flatten)]
    pub about: About,
    pub(super) chat: Option<String>,
    pub look: Option<Look>,
    pub run: Option<Box<RawValue>>,
}
impl Shown {
    fn session(about: About, look: Option<Look>) -> Self {
        Shown { about, chat: None, look, run: None }
    }
    fn run(ran: Ran) -> Self {
        let mut about = About::new(&ran.agent.unwrap_or_default(), ran.client);
        (about.id, about.since) = (ran.id, ran.since);
        about.ended = ran.ended.map(|ended| Ended {
            at: ended.at,
            code: f64::from(u8::from(ended.how == "failed")),
            lost: (ended.how == "lost").then_some(true),
            stopped: (ended.how == "stopped").then_some(true),
        });
        Shown { about, chat: None, look: None, run: Some(ran.all) }
    }
}
/// A client may have several logs open. The list changes order as they work, so the first
/// match cannot decide which conversation to resume or which results to show.
fn in_terminal<'a>(about: &About, sessions: &'a [Session]) -> Option<&'a Session> {
    let mut matches = sessions
        .iter()
        .filter(|s| s.client == about.client && s.terminal.as_ref() == Some(&about.id));
    let first = matches.next()?;
    if matches.clone().next().is_none() {
        // A single match can also correct an ID learned from an earlier look.
        return Some(first);
    }
    let id = about.resume.as_ref()?;
    std::iter::once(first).chain(matches).find(|s| s.key.as_ref() == Some(id))
}

impl Service {
    /// What runs in each of these folders, also with what only the screen of a session says.
    fn looks(&self, roots: &[String]) -> Res<Vec<Option<Live>>> {
        let mut all = self.watcher.looks(roots)?;
        all.iter_mut().flatten().for_each(|live| self.answers.add(&self.terminals, live));
        Ok(all)
    }
    /// What the sessions in these terminals do, in their order. None for one that is not known yet.
    pub(crate) fn seen_in(&self, root: &str, all: &[About]) -> Res<Vec<Option<Seen>>> {
        if all.is_empty() {
            return Ok(vec![]);
        }
        let agents = [(all[0].agent.clone(), root.to_owned())];
        let places: Vec<String> = all.iter().map(|x| self.sessions.place(&agents, x)).collect();
        let roots: Vec<String> =
            places.iter().collect::<HashSet<_>>().into_iter().cloned().collect();
        let looks = self.looks(&roots)?;
        let one = |(about, place): (&About, &String)| {
            let at = roots.iter().position(|root| root == place)?;
            let live = in_terminal(about, &looks.get(at)?.as_ref()?.sessions)?;
            let key = live.key.clone().or_else(|| about.resume.clone());
            Some(Seen { key, state: live.state.clone() })
        };
        Ok(all.iter().zip(&places).map(one).collect())
    }
    /// Resolve by the exact terminal, never by the newest log or project title.
    /// This also works while no window is displaying the Sessions list.
    pub(crate) fn chat_activity(&self, root: &str, about: &About) -> Res<Option<(String, String)>> {
        let seen = self.looks(&[root.to_owned()])?;
        let Some(live) =
            seen.first().and_then(Option::as_ref).and_then(|l| in_terminal(about, &l.sessions))
        else {
            return Ok(None);
        };
        let Some(key) = &live.key else { return Ok(None) };
        if about.resume.as_ref() != Some(key) {
            if let (Some(member), Some(name)) = (&about.member, &about.member_name) {
                crate::team::bind(&self.world, &about.agent, about.client, key, member, name)?;
            }
            self.terminals.learn(&about.id, about.title.as_deref(), Some(key))?;
        }
        Ok(Some((key.clone(), live.state.clone())))
    }
    pub(crate) fn chat_page(&self, client: Client, key: &str, from: u64) -> Res<Value> {
        let page = self.watcher.view(json!({"client":client,"key":key,"from":from,"chat":true}))?;
        Ok(serde_json::from_str(page.get())?)
    }

    /// Work typed directly in Sessions has no Team delivery to wait for.
    pub(crate) fn chat_busy(&self, root: &str, terminals: &[&About]) -> Res<bool> {
        if terminals.is_empty() {
            return Ok(false);
        }
        let seen = self.looks(&[root.to_owned()])?;
        Ok(seen.first().and_then(Option::as_ref).is_some_and(|live| {
            terminals.iter().any(|t| {
                in_terminal(t, &live.sessions)
                    .is_some_and(|s| matches!(s.state.as_str(), "working" | "waiting"))
            })
        }))
    }
}
/// Where a session of another window is.
#[derive(Default, Clone)]
struct Around {
    root: Option<String>,
    agent: Option<String>,
}
#[derive(Clone, Copy)]
enum Whose {
    /// The terminals here.
    Here,
    /// The sessions in other windows.
    Other,
}
#[derive(Default)]
struct State {
    /// The last look at each folder with a session.
    seen: HashMap<String, Arc<Live>>,
    roots: [HashSet<String>; 2],
    /// The repo of each folder that a session works in.
    repos: HashMap<String, String>,
    /// The runs of Fledgent itself, as they were at the last look.
    ran: Vec<Ran>,
}
#[derive(Default)]
pub struct Sessions(Mutex<State>);
impl Sessions {
    /// The sessions in terminals, and after them what Fledgent asks a client itself.
    pub fn list(&self, app: &Arc<Service>) -> Res<Vec<Shown>> {
        let agents = app.pool.get()?.roots()?;
        let (start, own) = (Instant::now(), app.clone());
        let looked = aside(move || {
            // Without them the terminals still work.
            if let Ok(ran) = own.runs.list(|dir| own.watcher.runs(dir)) {
                own.sessions.0.lock().ran = ran;
            }
        });
        let running = app.terminals.agents()?.into_iter().filter(|x| x.ended.is_none());
        self.look_at(app, Whose::Here, running.map(|x| self.place(&agents, &x)).collect());
        // Read again, because one can have ended or been closed meanwhile.
        let shown = |mut about: About| {
            if about.ended.is_some() {
                return Ok(Shown::session(about, None));
            }
            let seen = self.seen(&self.place(&agents, &about));
            let live = seen.as_ref().and_then(|seen| in_terminal(&about, &seen.sessions));
            let (Some(seen), Some(live)) = (&seen, live) else {
                return Ok(Shown::session(about, None));
            };
            // A session that goes on has its title before the client says it again.
            let goes_on = about.resume.is_some() || about.copy_of.is_some();
            let known = about.title.take();
            let title = live.title.clone().or_else(|| known.clone().filter(|_| goes_on));
            about.title = title.or_else(|| live.name.clone()).or(known);
            if let (Some(member), Some(name), Some(key)) =
                (&about.member, &about.member_name, &live.key)
            {
                if about.resume.as_ref() != Some(key) {
                    crate::team::bind(&app.world, &about.agent, about.client, key, member, name)?;
                }
            }
            about.resume = live.key.clone().or(about.resume);
            app.terminals.learn(&about.id, about.title.as_deref(), about.resume.as_deref())?;
            Ok(Shown::session(about, Some(look_of(live, &seen.trees))))
        };
        let mut all: Vec<Shown> =
            app.terminals.agents()?.into_iter().map(shown).collect::<Res<_>>()?;
        let _ = looked.recv_timeout(PATIENCE.saturating_sub(start.elapsed()));
        all.extend(self.0.lock().ran.iter().cloned().map(Shown::run));
        Ok(all)
    }
    /// What sessions in other windows do and run, and the project they belong to, in their order.
    pub fn others(
        &self,
        app: &Arc<Service>,
        list: &[Session],
    ) -> Res<Vec<(Option<Look>, Option<String>)>> {
        let agents = app.pool.get()?.roots()?;
        let dir = |s: &Session| s.dir.clone().unwrap_or_default();
        let mut known: HashMap<String, Around> = HashMap::new();
        for s in list {
            known.entry(dir(s)).or_insert_with(|| self.around(&dir(s), &agents));
        }
        self.look_at(app, Whose::Other, known.values().filter_map(|x| x.root.clone()).collect());
        let one = |s: &Session| {
            let Around { root, agent } = known[&dir(s)].clone();
            let seen = root.and_then(|root| self.seen(&root));
            let look = seen.and_then(|seen| {
                let live = seen.sessions.iter().find(|x| x.client == s.client && x.key == s.key);
                Some(look_of(live?, &seen.trees))
            });
            (look, agent)
        };
        Ok(list.iter().map(one).collect())
    }
    /// What a session says, or a part of its work.
    pub fn view(&self, app: &Service, q: &Looked) -> Res<Box<RawValue>> {
        let mut view = json!({ "client": q.client, "key": q.key, "from": q.from });
        if let Some(at) = &q.at {
            view["at"] = at.clone();
        }
        if let Some(run) = app.runs.file(&q.key) {
            view["run"] = run.into();
            if let Some(question) = &q.task {
                view["task"] = question.as_str().into();
            }
            return app.watcher.view(view);
        }
        let Some(task) = &q.task else { return app.watcher.view(view) };
        // The file of a command is taken from here, never from the question.
        let mut found = self.task(q.client, &q.key, task);
        if let (None, Some(agent)) = (&found, &q.agent) {
            let root = app.pool.get()?.get(agent)?.root;
            self.look(app, &[root]);
            found = self.task(q.client, &q.key, task);
        }
        let found = found.filter(reads).ok_or_else(|| fault!("viewGone"))?;
        if found["kind"] == "agent" {
            view["task"] = task.as_str().into();
        } else {
            view = json!({
                "client": q.client, "key": q.key, "output": found["output"], "from": q.from
            });
        }
        app.watcher.view(view)
    }
    fn task(&self, client: Client, key: &str, id: &str) -> Option<Map<String, Value>> {
        let state = self.0.lock();
        let s = state.seen.values().flat_map(|live| &live.sessions).find(|s| s.is(client, key))?;
        s.tasks.iter().chain(&s.past).find(|t| t["id"] == id).cloned()
    }
    fn seen(&self, root: &str) -> Option<Arc<Live>> {
        self.0.lock().seen.get(root).cloned()
    }
    /// The folder to look at. A linked worktree is seen from its project. A session can also work in
    /// a folder that is not part of its project.
    fn place(&self, agents: &[(String, String)], about: &About) -> String {
        let root = agents.iter().find(|(id, _)| *id == about.agent).map(|(_, root)| root);
        match (root, &about.dir) {
            (Some(root), None) => root.clone(),
            (Some(root), Some(dir))
                if inside(root, dir) || self.repo(dir).as_ref() == Some(root) =>
            {
                root.clone()
            }
            // The project was removed, and its session still runs.
            (_, dir) => dir.clone().unwrap_or_default(),
        }
    }
    /// The folder to look at for a session of another window. None when it can be too large.
    fn around(&self, dir: &str, agents: &[(String, String)]) -> Around {
        let of = |root: &str, agent: Option<&String>| Around {
            root: Some(root.to_owned()),
            agent: agent.cloned(),
        };
        // The folder can be gone while its session still runs.
        let Ok(place) = real(dir) else { return Around::default() };
        if let Some((id, root)) = agents.iter().find(|(_, root)| inside(root, &place)) {
            return of(root, Some(id));
        }
        let Some(root) = self.repo(dir) else { return Around::default() };
        // A linked worktree beside its project.
        if let Some((id, _)) = agents.iter().find(|(_, own)| *own == root) {
            return of(&root, Some(id));
        }
        // It would take in the projects below it, for example when it is the home folder.
        if is_wide(&root, agents.iter().map(|(_, own)| &**own)) {
            return Around::default();
        }
        of(&root, None)
    }
    fn repo(&self, dir: &str) -> Option<String> {
        if let Some(known) = self.0.lock().repos.get(dir) {
            return Some(known.clone());
        }
        let repo = repo_of(&real(dir).ok()?).ok()?;
        self.0.lock().repos.insert(dir.to_owned(), repo.clone());
        Some(repo)
    }
    /// Looks at folders, and forgets those without a session.
    fn look_at(&self, app: &Arc<Service>, whose: Whose, roots: HashSet<String>) {
        let (known, new): (Vec<String>, Vec<String>) = {
            let mut state = self.0.lock();
            let wanted = roots.iter().cloned().collect::<Vec<_>>();
            state.roots[whose as usize] = roots;
            let State { seen, roots, .. } = &mut *state;
            seen.retain(|root, _| roots.iter().any(|all| all.contains(root)));
            wanted.into_iter().partition(|root| seen.contains_key(root))
        };
        if known.is_empty() && new.is_empty() {
            return;
        }
        let own = app.clone();
        // One question for all, because every folder needs the same records of the clients. The first
        // look at a folder can read long logs, so the others do not wait for it.
        let looked = aside(move || {
            if !known.is_empty() {
                own.sessions.look(&own, &known);
            }
            for root in new {
                own.sessions.look(&own, &[root]);
            }
        });
        let _ = looked.recv_timeout(PATIENCE);
    }
    fn look(&self, app: &Service, roots: &[String]) {
        let mut found = app.looks(roots).unwrap_or_default().into_iter();
        let mut state = self.0.lock();
        for root in roots {
            // Without it the terminal still works. Only its state is not known.
            match found.next().flatten() {
                Some(live) => _ = state.seen.insert(root.clone(), Arc::new(live)),
                None => _ = state.seen.remove(root),
            }
        }
    }
}
/// Whether a folder is the start of a disk, or holds one of the projects.
pub fn is_wide<'a>(root: &str, mut projects: impl Iterator<Item = &'a str>) -> bool {
    dirname(root) == root || projects.any(|own| inside(root, own))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    fn session(more: Value) -> Session {
        let mut all = crate::helpers::fields(json!({
            "client": "claude", "key": "s1", "terminal": null, "name": "n", "title": null,
            "prompt": null, "state": "working", "since": 5, "started": 1, "model": null,
            "context": 12, "window": null, "tree": "w1", "doing": null,
            "steps": [{ "act": "run" }, { "act": "read" }], "beat": [1, 2], "tasks": [], "past": []
        }));
        all.extend(crate::helpers::fields(more));
        serde_json::from_str(&fledgent_js::text(&all)).unwrap()
    }
    #[test]
    fn a_shared_terminal_never_learns_a_session_from_list_order() {
        let mut about = About::new("a", Client::Claude);
        about.id = "here".into();
        let mut seen = [
            session(json!({ "terminal": "elsewhere", "key": "another" })),
            session(json!({ "terminal": "here", "client": "codex" })),
            session(json!({ "terminal": "here", "key": "old" })),
            session(json!({ "terminal": "here", "key": "new" })),
        ];
        assert!(in_terminal(&about, &seen).is_none());
        about.resume = Some("new".into());
        for _ in 0..2 {
            assert_eq!(in_terminal(&about, &seen).unwrap().key.as_deref(), Some("new"));
            seen.reverse();
        }
        // The client can correct a stale ID once the mapping is unambiguous.
        assert_eq!(in_terminal(&about, &seen[..3]).unwrap().key.as_deref(), Some("old"));
    }
    #[test]
    fn a_terminal_keeps_the_choices_even_while_codex_continues() {
        let asks = json!({
            "id": "q1", "kind": "question", "message": true,
            "title": null, "about": null, "text": null,
            "questions": [{
                "header": null, "text": "Which runtime?", "many": false, "own": true,
                "options": [{"label": "VM", "about": null}, {"label": "Container", "about": null}]
            }]
        });
        let s = session(json!({ "client": "codex", "terminal": "here", "asks": asks }));
        let look = serde_json::to_value(look_of(&s, &[])).unwrap();
        assert_eq!(look["state"], "working");
        assert_eq!(look["asks"], asks);
        let quiet = serde_json::to_value(look_of(&session(json!({})), &[])).unwrap();
        assert!(quiet.get("asks").is_none());
    }
    #[test]
    fn a_look_leaves_out_where_commands_write() {
        let s = session(json!({
            "tasks": [
                { "id": "1", "kind": "command", "output": "/x/log", "steps": [1], "tree": null },
                { "id": "2", "kind": "agent", "output": null, "steps": [], "tree": "w2" }
            ],
            "past": [{ "id": "3", "kind": "command", "output": null, "ended": 4 }]
        }));
        let trees: Vec<Tree> =
            serde_json::from_value(json!([{ "id": "w1", "branch": "new" }, { "id": "w2" }]))
                .unwrap();
        let look: Value = serde_json::from_str(&fledgent_js::text(&look_of(&s, &trees))).unwrap();
        assert_eq!(look["tree"], "new");
        assert_eq!(look["last"], json!({ "act": "run" }));
        assert!(look["title"].is_null() && look.get("title").is_some());
        assert_eq!(look["tasks"][0], json!({ "id": "1", "kind": "command", "reads": true }));
        assert_eq!(look["tasks"][1]["tree"], "w2");
        assert_eq!(look["past"][0]["reads"], false);
        assert_eq!(look["past"][0].get("output"), None);
    }
    #[test]
    fn a_session_belongs_to_the_project_around_it() {
        let desk = Desk::new("around");
        for dir in ["home/one/src", "home/two", "home/one/.git", "home/two/.git"] {
            std::fs::create_dir_all(desk.at(dir)).unwrap();
        }
        let sessions = Sessions::default();
        let agents = [("ra-1".to_owned(), desk.at("home/one"))];
        let at = |dir: &str| {
            let found = sessions.around(&desk.at(dir), &agents);
            (found.root, found.agent)
        };
        assert_eq!(at("home/one/src"), (Some(desk.at("home/one")), Some("ra-1".into())));
        assert_eq!(at("home/two"), (Some(desk.at("home/two")), None));
        // It holds a project, so looking at it would take in too much.
        assert_eq!(at("home"), (None, None));
        assert_eq!(at("gone"), (None, None));
        let mut about = About::new("ra-1", Client::Claude);
        assert_eq!(sessions.place(&agents, &about), desk.at("home/one"));
        about.dir = Some(desk.at("home/two"));
        assert_eq!(sessions.place(&agents, &about), desk.at("home/two"));
        about.agent = "ra-gone".into();
        about.dir = None;
        assert_eq!(sessions.place(&agents, &about), "");
    }
}
