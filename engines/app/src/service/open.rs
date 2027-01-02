//! Opens clients in the terminals of the app, and answers what the page asks about them.
use super::{
    asks::{Start, TerminalAsk},
    attachments::{keep, task_with},
    moves::Opening,
    nothing,
    storage::key_of,
    Service,
};
use crate::{
    clients::{
        get::{installer, sign_in},
        members::{self, Member},
        open::session_command,
        profile::{connect, status},
        start::{from_app, Going},
        ways::Ways,
    },
    fault,
    fault::Res,
    project::check_root,
    team,
    terminal::{shells, About, Kind, Size, Task},
    types::{Agent, Client},
};
use fledgent_js as js;
use serde::Serialize;
use serde_json::{
    json,
    value::{to_raw_value, RawValue},
    Value,
};
use std::sync::Arc;

fn raw(data: &impl Serialize) -> Res<Box<RawValue>> {
    Ok(RawValue::from_string(js::text(data))?)
}
/// The first line, which is what a list shows.
fn first_line(text: &str) -> String {
    js::cut(text.split('\n').next().unwrap_or_default(), 200).to_owned()
}
impl Service {
    /// Prepares a client for an agent, if it is not ready.
    pub fn prepare(&self, a: &Agent, client: Client) -> Res<()> {
        if status(&self.world, a, client).state == "ready" {
            return Ok(());
        }
        let place = self.shared_place(&a.id)?;
        self.commit(&a.id, |x| {
            connect(&self.world, x, client, place.as_ref())?;
            x.event("install", client.name());
            Ok(())
        })?;
        Ok(())
    }
    pub fn open_client<T>(
        self: &Arc<Self>,
        a: &Agent,
        client: Client,
        optimize: bool,
        open: impl FnOnce(Option<&str>) -> Res<T>,
    ) -> Res<T> {
        let (app, id) = (self.clone(), a.id.clone());
        from_app(
            &self.world,
            a,
            client,
            Box::new(move || app.agent(&id)),
            &self.vault,
            (optimize, None),
            open,
        )
    }
    fn open_as(
        self: &Arc<Self>,
        a: &Agent,
        client: Client,
        optimize: bool,
        member: Option<&Member>,
        chat: Option<&str>,
        open: impl FnOnce(Option<&str>) -> Res<String>,
    ) -> Res<String> {
        if optimize && member.is_some() {
            return Err(fault!("permissionChanged"));
        }
        let (app, id) = (self.clone(), a.id.clone());
        // What a session may use can change while it runs.
        let current = Box::new(move || app.agent(&id));
        crate::clients::start::with_session(
            &self.world,
            a,
            client,
            current,
            &self.vault,
            (optimize, member),
            |session| {
                let terminal = open(session.and_then(|s| s.ticket.as_deref()))?;
                if let Some(session) = session {
                    session.bind_terminal(&terminal);
                    if let (Some(root), Some(member)) = (chat, member) {
                        let app = Arc::downgrade(self);
                        let (project, root) = (a.id.clone(), root.to_owned());
                        let (member, id) = (member.id.clone(), terminal.clone());
                        session.bind_chat_pass(Box::new(move |turn| {
                            let app = app.upgrade().ok_or_else(|| fault!("wrongSession"))?;
                            team::pass::accept(&app, &project, &root, &member, client, &id, turn)
                        }));
                    }
                }
                Ok(terminal)
            },
        )
    }
    /// A history item keeps its original member. Never fall back to an ordinary
    /// session if the user removed the member or if the session is moved.
    fn role(
        &self,
        a: &Agent,
        client: Client,
        resume: Option<&str>,
        chosen: Option<&str>,
    ) -> Res<Option<Member>> {
        let bound = match resume {
            None => chosen.map(str::to_owned),
            Some(key) => {
                let bound = team::binding(&self.world, &a.id, client, key)?.map(|(id, _)| id);
                if chosen.is_some() && chosen != bound.as_deref() {
                    return Err(fault!("wrongSession"));
                }
                bound
            }
        };
        bound.as_deref().map(|id| members::load(&self.world, &a.id, id)).transpose()
    }
    /// Goes on with any session in a new terminal of the app. `before` runs when everything is
    /// ready, right before the terminal starts.
    pub fn open_here(
        self: &Arc<Self>,
        a: &Agent,
        client: Client,
        how: Opening,
        before: impl FnOnce() -> Res<()>,
    ) -> Res<String> {
        let Opening { options, resume, folder, title, fork, size } = how;
        let member = self.role(a, client, Some(&resume), None)?;
        self.open_as(a, client, false, member.as_ref(), None, |ticket| {
            let going = Going {
                member: member.as_ref().map(|m| m.id.clone()),
                options,
                resume: Some(resume.clone()),
                folder: Some(folder.clone()),
                fork,
                ..Going::default()
            };
            let run = session_command(&self.world, a, client, &going, ticket)?;
            before()?;
            let mut about = About::new(&a.id, client);
            about.member = going.member;
            about.member_name = member.as_ref().map(|m| m.name.clone());
            about.title = title.as_deref().map(first_line);
            // A copy gets an ID of its own, which the first look finds.
            if fork {
                about.copy_of = Some(resume);
            } else {
                about.resume = Some(resume);
            }
            about.dir = Some(folder.clone()).filter(|folder| *folder != a.root);
            self.terminals.start(Task {
                about,
                kind: Kind::Agent,
                run,
                cwd: folder,
                env: vec![],
                size,
            })
        })
    }
    /// A chat uses exactly the same interactive launch, member identity, broker and
    /// project permissions as Run agent. Opening just the terminal sends no input. Without a
    /// `thread` it is a session like any other.
    pub(crate) fn start_chat(
        self: &Arc<Self>,
        a: &Agent,
        client: Client,
        member: Option<&str>,
        thread: Option<&str>,
        resume: Option<String>,
        text: Option<String>,
    ) -> Res<String> {
        self.prepare(a, client)?;
        self.start(
            Start {
                options: None,
                agent: a.id.clone(),
                client,
                member: member.map(str::to_owned),
                task: text,
                resume,
                files: None,
                size: None,
                optimize: None,
            },
            thread,
        )
    }
    /// Runs an agent in a new terminal.
    pub(crate) fn start(self: &Arc<Self>, mut q: Start, chat: Option<&str>) -> Res<String> {
        let a = self.agent(&q.agent)?;
        if q.resume.as_deref() == Some("last") {
            // Resolve "last" before checking the member, otherwise a native
            // --continue could silently open a member session without its locks.
            let links = team::bindings_for(&self.world, &a.id)?;
            if links.keys().any(|(_, c, _)| *c == q.client.name()) {
                let recent = self.storage.sessions(
                    self,
                    json!({
                        "agent": a.id, "client": q.client, "own": true, "count": 1, "sort": "new"
                    }),
                )?;
                let key =
                    recent.list.first().and_then(|row| row.get("key")).and_then(Value::as_str);
                q.resume = Some(key.ok_or_else(|| fault!("wrongSession"))?.to_owned());
            }
        }
        let member = self.role(&a, q.client, q.resume.as_deref(), q.member.as_deref())?;
        let kept = q.files.as_deref().map(|files| keep(&self.world, files)).transpose()?;
        let freehand = Ways::of(&a, q.optimize == Some(true)).bash;
        let task = match &kept {
            Some(kept) => Some(task_with(q.task.as_deref(), &kept.paths, freehand)),
            None => q.task.clone(),
        };
        // What the list calls it until the client has a title.
        let names = || q.files.iter().flatten().map(|f| &*f.name).collect::<Vec<_>>().join(", ");
        let name = q.task.clone().or_else(|| q.files.is_some().then(names));
        // A session that goes on keeps its name until the client says it again, and its folder.
        let before = match &q.resume {
            Some(_) => self
                .terminals
                .agents()?
                .into_iter()
                .find(|x| x.agent == a.id && x.client == q.client && x.resume == q.resume),
            None => None,
        };
        let optimize = q.optimize.or(before.as_ref().and_then(|x| x.optimize)) == Some(true);
        let folder = before.as_ref().and_then(|x| x.dir.clone());
        let opened = self.open_as(&a, q.client, optimize, member.as_ref(), chat, |ticket| {
            let (resume, folder) = (q.resume.clone(), folder.clone());
            let going = Going {
                options: q.options,
                member: member.as_ref().map(|m| m.id.clone()),
                task,
                resume,
                folder: folder.clone(),
                optimize,
                ..Going::default()
            };
            let run = session_command(&self.world, &a, q.client, &going, ticket)?;
            let mut about = About::new(&a.id, q.client);
            about.member = going.member;
            about.member_name = member.as_ref().map(|m| m.name.clone());
            about.task = name.as_deref().map(first_line);
            (about.title, about.copy_of) =
                before.map_or((None, None), |before| (before.title, before.copy_of));
            about.optimize = optimize.then_some(true);
            about.resume = q.resume.filter(|resume| resume != "last");
            about.dir.clone_from(&folder);
            let cwd = folder.unwrap_or_else(|| a.root.clone());
            let mut env = vec![];
            if let Some(thread) = chat {
                env.push(("FLEDGENT_TEAM_CHAT".into(), "1".into()));
                if about.member.is_none() {
                    env.push((team::setup::THREAD.into(), thread.to_owned()));
                }
            }
            self.terminals.start(Task { about, kind: Kind::Agent, run, cwd, env, size: q.size })
        });
        if let (Err(_), Some(kept)) = (&opened, &kept) {
            kept.drop_all();
        }
        opened
    }
    /// Opens a shell in the folder of a project, for the user themselves.
    fn start_shell(
        &self,
        agent: &str,
        shell: &str,
        size: Option<Size>,
        folder: Option<String>,
    ) -> Res<String> {
        let a = self.agent(agent)?;
        check_root(&a.root)?;
        let found = shells(&self.world).into_iter().find(|x| x.id == shell);
        let found = found.ok_or_else(|| fault!("shellNotFound"))?;
        // The client is not used. Every card has one, also for the apps from before this.
        let mut about = About::new(&a.id, a.client);
        (about.shell, about.title) = (Some(found.id), Some(found.name));
        let cwd = match folder {
            Some(path) if !path.is_empty() => {
                let root = std::fs::canonicalize(&a.root)?;
                crate::paths::shown(&super::files::resolve_project(&root, &path, true)?.0)
            }
            _ => a.root,
        };
        let (run, mut env) = (found.run, vec![]);
        // A Mac says nothing about the letters to an app that was opened from its desktop. A shell
        // then shows only some of them.
        let said = ["LC_ALL", "LC_CTYPE", "LANG"].iter().any(|name| self.world.var(name).is_some());
        if cfg!(target_os = "macos") && !said {
            env.push(("LC_CTYPE".into(), "UTF-8".into()));
        }
        self.terminals.start(Task { about, kind: Kind::Shell, run, cwd, env, size })
    }
    /// `known` is the same question in its checked form.
    pub fn ask_terminal(self: &Arc<Self>, q: TerminalAsk, known: &Value) -> Res<Box<RawValue>> {
        match q {
            TerminalAsk::TerminalRead { id, from, now } => {
                raw(&self.terminals.read(&id, from, now == Some(true))?)
            }
            TerminalAsk::TerminalList { since } => {
                #[derive(Serialize)]
                struct Listing {
                    #[serde(flatten)]
                    news: super::changes::News,
                    chats: Vec<super::chat_news::Chat>,
                }
                let mut list = self.sessions.list(self)?;
                let chats = super::chat_news::chats(self, &mut list)?;
                let Some(since) = since else { return raw(&list) };
                let named = list.into_iter().map(|x| (x.about.id.clone(), x)).collect();
                raw(&Listing { news: self.listed.news(named, since)?, chats })
            }
            TerminalAsk::TerminalView(q) => self.sessions.view(self, &q),
            TerminalAsk::TerminalCompacts { sessions } => self.search.compacts(sessions),
            TerminalAsk::TerminalFind(q) => raw(&self.search.one(self, &q)?),
            TerminalAsk::TerminalSearch { text, from, which } => {
                raw(&self.search.all(self, &text, which.into(), from as usize)?)
            }
            TerminalAsk::TerminalElsewhere { since } => {
                let list = self.moves.list(self)?;
                let Some(since) = since else { return raw(&list) };
                let named = list.into_iter().map(|x| (key_of(x.client, &x.key), x)).collect();
                raw(&self.others.news(named, since)?)
            }
            TerminalAsk::TerminalMove(q) => raw(&self.moves.move_in(self, &q)?),
            TerminalAsk::TerminalStay { client, key } => {
                self.moves.stay(client, &key);
                nothing()
            }
            TerminalAsk::TerminalModels { client } => {
                let mut models = crate::clients::own(client).models(&self.world);
                models.retain(|m| crate::schema::fits("RunModelId", &m.model));
                raw(&models)
            }
            TerminalAsk::TerminalStart(q) => Ok(to_raw_value(&self.start(q, None)?)?),
            TerminalAsk::TerminalShells { agent } => raw(&self.terminals.shells(&agent)?),
            TerminalAsk::TerminalShellKinds => raw(&shells(&self.world)),
            TerminalAsk::TerminalShellStart { agent, shell, size, folder } => {
                raw(&self.start_shell(&agent, &shell, size, folder)?)
            }
            TerminalAsk::TerminalGet { client, service, size } => {
                let start = match service {
                    Some(service) => sign_in(&self.world, client, &service)?,
                    None => installer(&self.world, client)?,
                };
                // It belongs to no project, and ends with the app.
                raw(&self.terminals.start(Task {
                    about: About::new("", client),
                    kind: Kind::Get,
                    run: start.run,
                    cwd: self.world.home.clone(),
                    env: start.env,
                    size,
                })?)
            }
            TerminalAsk::Other => {
                let id = known["id"].as_str().unwrap_or_default();
                if self.runs.file(id).is_none() {
                    self.terminals.ask(known)?;
                } else if known["op"] == "terminalStop" {
                    self.runs.stop(id)?;
                } else if known["op"] == "terminalClose" {
                    self.runs.forget(id)?;
                }
                nothing()
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_list_shows_the_first_line() {
        assert_eq!(first_line("Fix it\nThen more"), "Fix it");
        assert_eq!(
            (first_line(""), first_line(&"ầ".repeat(300)).chars().count()),
            (String::new(), 200)
        );
    }
}
