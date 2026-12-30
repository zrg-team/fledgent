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
        open::session_command,
        profile::{install, status},
        start::{from_app, Going},
    },
    fault::Res,
    terminal::{About, Kind, Task},
    types::{Agent, Client},
};
use fledgent_js as js;
use serde::Serialize;
use serde_json::{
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
        self.commit(&a.id, |x| {
            install(&self.world, x, client)?;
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
        // What a session may use can change while it runs.
        let current = Box::new(move || app.agent(&id));
        from_app(&self.world, a, client, current, &self.vault, optimize, open)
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
        let Opening { resume, folder, title, fork, size } = how;
        self.open_client(a, client, false, |ticket| {
            let going = Going {
                resume: Some(resume.clone()),
                folder: Some(folder.clone()),
                fork,
                ..Going::default()
            };
            let run = session_command(&self.world, a, client, &going, ticket)?;
            before()?;
            let mut about = About::new(&a.id, client);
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
    /// Runs an agent in a new terminal.
    fn start(self: &Arc<Self>, q: Start) -> Res<String> {
        let a = self.agent(&q.agent)?;
        let kept = q.files.as_deref().map(|files| keep(&self.world, files)).transpose()?;
        let freehand = a.uses_freehand() || q.optimize == Some(true);
        let task = match &kept {
            Some(kept) => Some(task_with(q.task.as_deref(), &kept.paths, freehand)),
            None => q.task.clone(),
        };
        // What the list calls it until the client has a title.
        let names = || q.files.iter().flatten().map(|f| &*f.name).collect::<Vec<_>>().join(", ");
        let name = q.task.clone().or_else(|| q.files.is_some().then(names));
        // A session that goes on keeps its name until the client says it again, and its folder.
        let before = match &q.resume {
            Some(_) => self.terminals.agents()?.into_iter().find(|x| x.resume == q.resume),
            None => None,
        };
        let optimize = q.optimize.or(before.as_ref().and_then(|x| x.optimize)) == Some(true);
        let folder = before.as_ref().and_then(|x| x.dir.clone());
        let opened = self.open_client(&a, q.client, optimize, |ticket| {
            let (resume, folder) = (q.resume.clone(), folder.clone());
            let going =
                Going { task, resume, folder: folder.clone(), optimize, ..Going::default() };
            let run = session_command(&self.world, &a, q.client, &going, ticket)?;
            let mut about = About::new(&a.id, q.client);
            about.task = name.as_deref().map(first_line);
            (about.title, about.copy_of) =
                before.map_or((None, None), |before| (before.title, before.copy_of));
            about.optimize = optimize.then_some(true);
            about.resume = q.resume.filter(|resume| resume != "last");
            about.dir.clone_from(&folder);
            let cwd = folder.unwrap_or_else(|| a.root.clone());
            self.terminals.start(Task {
                about,
                kind: Kind::Agent,
                run,
                cwd,
                env: vec![],
                size: q.size,
            })
        });
        if let (Err(_), Some(kept)) = (&opened, &kept) {
            kept.drop_all();
        }
        opened
    }
    /// `known` is the same question in its checked form.
    pub fn ask_terminal(self: &Arc<Self>, q: TerminalAsk, known: &Value) -> Res<Box<RawValue>> {
        match q {
            TerminalAsk::TerminalRead { id, from, now } => {
                raw(&self.terminals.read(&id, from, now == Some(true))?)
            }
            TerminalAsk::TerminalList { since } => {
                let list = self.sessions.list(self)?;
                let Some(since) = since else { return raw(&list) };
                let named = list.into_iter().map(|x| (x.about.id.clone(), x)).collect();
                raw(&self.listed.news(named, since)?)
            }
            TerminalAsk::TerminalView(q) => self.sessions.view(self, &q),
            TerminalAsk::TerminalCompacts { sessions } => self.search.compacts(sessions),
            TerminalAsk::TerminalFind(q) => raw(&self.search.one(self, &q)?),
            TerminalAsk::TerminalSearch { text, agent, from } => {
                raw(&self.search.all(self, &text, agent.as_deref(), from as usize)?)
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
            TerminalAsk::TerminalStart(q) => Ok(to_raw_value(&self.start(q)?)?),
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
