//! Shows what the agents made. Servers and programs only run while they are used.
pub(super) mod files;
mod generated;
mod markdown;
mod server;
mod still;
mod viewer;

use super::{
    asks::{PreviewAsk, ResultSession, Where},
    Service,
};
use crate::{
    fault,
    fault::Res,
    helpers::{ask, fields},
    history::live::Maker,
    home::World,
    paths::WINDOWS,
    programs::{hand_over, show_folder},
    say::Say,
    terminal::{About, Kind as Shown, Size, Task},
    types::Agent,
};
use files::{can_open, kind_of, text_of, within, Said};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{json, value::to_raw_value, value::RawValue, Map, Value};
use serde_with::skip_serializing_none;
use server::{PreviewServer, Target};
use std::{collections::HashMap, sync::Arc, thread};
use still::still;

/// How that program is doing.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
enum State {
    Installing,
    Starting,
    Ready,
    Failed,
}
struct Run {
    /// It shows what the program says.
    terminal: String,
    state: State,
    server: Option<Arc<PreviewServer>>,
    /// Its own address, for other browsers.
    own: Option<String>,
}
/// A website of the project that needs its own program to be seen.
#[derive(Deserialize)]
struct Site {
    folder: String,
    script: String,
    manager: String,
}
pub struct Previews {
    files: Mutex<HashMap<String, Arc<PreviewServer>>>,
    runs: Mutex<HashMap<String, Run>>,
    /// What sessions serve themselves, by its project and port.
    pages: Mutex<HashMap<(String, u16), Arc<PreviewServer>>>,
    maker: Maker,
}
fn results(world: &World, root: &str) -> Res<Map<String, Value>> {
    ask(world, "scan", fields(json!({ "results": root })), None)
}
impl Previews {
    pub fn new(world: &Arc<World>) -> Self {
        Previews {
            files: Mutex::default(),
            runs: Mutex::default(),
            pages: Mutex::default(),
            maker: Maker::new(world),
        }
    }
    pub fn ask(&self, app: &Arc<Service>, a: &Agent, q: PreviewAsk) -> Res<Box<RawValue>> {
        match q {
            PreviewAsk::PreviewList { session } => {
                return Ok(to_raw_value(&self.list(app, a, session)?)?)
            }
            PreviewAsk::PreviewRead { path } => return Ok(to_raw_value(&read(a, &path)?)?),
            PreviewAsk::PreviewOpen { path, locale, generated, work } => {
                let mut url = self.open(app, a, &path, locale, generated.as_ref())?;
                if work == Some(true) {
                    url = server::for_work(&url);
                }
                return Ok(to_raw_value(&url)?);
            }
            PreviewAsk::PreviewStill { path } => {
                return Ok(to_raw_value(&self.still(app, a, &path)?)?)
            }
            PreviewAsk::PreviewRun { install } => self.run(app, a, install == Some(true))?,
            PreviewAsk::PreviewStop => self.stop(app, &a.id),
            PreviewAsk::PreviewShow { path, r#where, locale, generated } => {
                self.show(app, a, &path, r#where, locale, generated.as_ref())?
            }
        }
        Ok(to_raw_value(&Value::Null)?)
    }
    /// Ends what it shows for one agent.
    pub fn drop_all(&self, app: &Service, id: &str) {
        self.stop(app, id);
        let server = self.files.lock().remove(id);
        if let Some(server) = server {
            server.close();
        }
        self.pages.lock().retain(|(a, _), server| {
            if a == id {
                server.close();
            }
            a != id
        });
    }
    pub fn close(&self, app: &Service) {
        let ids: Vec<String> = self.runs.lock().keys().cloned().collect();
        ids.iter().for_each(|id| self.stop(app, id));
        let all = std::mem::take(&mut *self.files.lock());
        all.values().for_each(|server| server.close());
        let all = std::mem::take(&mut *self.pages.lock());
        all.values().for_each(|server| server.close());
        self.maker.close();
    }

    /// What one session has made and changed. That reads its log.
    pub(super) fn made_by(&self, a: &Agent, session: ResultSession) -> Res<Map<String, Value>> {
        self.maker.made(&a.root, json!(session))
    }
    fn list(
        &self,
        app: &Service,
        a: &Agent,
        session: Option<ResultSession>,
    ) -> Res<Map<String, Value>> {
        let mut found = match session {
            Some(session) => {
                let mut found: Map<String, Value> = self.maker.made(&a.root, json!(session))?;
                if let Some(files) = found.get_mut("files").and_then(Value::as_array_mut) {
                    for file in files.iter_mut() {
                        if file["kind"] != "pictures" && file["path"].as_str().is_some_and(can_open)
                        {
                            file["external"] = true.into();
                        }
                    }
                    generated::append(&app.world, &session, files);
                }
                found
            }
            None => results(&app.world, &a.root)?,
        };
        #[skip_serializing_none]
        #[derive(Serialize)]
        struct Now<'a> {
            state: State,
            terminal: &'a str,
            own: &'a Option<String>,
            /// Where Fledgent shows it.
            url: Option<String>,
        }
        if let Some(run) = self.runs.lock().get(&a.id) {
            let url = run.server.as_ref().map(|server| server.url());
            let now = Now { state: run.state, terminal: &run.terminal, own: &run.own, url };
            found.insert("run".into(), serde_json::to_value(now)?);
        }
        Ok(found)
    }
    /// `locale` is the language of the page that shows it.
    fn open(
        &self,
        app: &Arc<Service>,
        a: &Agent,
        name: &str,
        locale: Option<String>,
        generated: Option<&ResultSession>,
    ) -> Res<String> {
        let say = locale.and_then(|name| Say::named(&name)).unwrap_or_else(|| Say::new(&app.world));
        if let Some(session) = generated {
            let image = generated::Image::selected(&app.world, session, name)
                .filter(|image| image.found().is_some())
                .ok_or_else(|| fault!("resultGone"))?;
            return Ok(self.server_of(app, a)?.image(image, say));
        }
        let found = within(&a.root, name).ok_or_else(|| fault!("resultGone"))?;
        let kind = kind_of(&found.file);
        if !found.is.is_dir() && kind.is_none() {
            return Err(fault!("resultGone"));
        }
        let kind = kind.filter(|_| found.is.is_file());
        Ok(self.server_of(app, a)?.open(name, kind, say))
    }
    /// The address of a small picture of a file, or nothing when there is nothing to draw.
    fn still(&self, app: &Arc<Service>, a: &Agent, name: &str) -> Res<Option<String>> {
        let drawn =
            within(&a.root, name).is_some_and(|x| still(name, &x, kind_of(&x.file)).is_some());
        Ok(if drawn { Some(self.server_of(app, a)?.still(name)) } else { None })
    }
    fn server_of(&self, app: &Arc<Service>, a: &Agent) -> Res<Arc<PreviewServer>> {
        let mut all = self.files.lock();
        if let Some(old) = all.get(&a.id) {
            return Ok(old.clone());
        }
        let (own, id) = (Arc::downgrade(app), a.id.clone());
        let next = PreviewServer::start(&app.world.app, &a.root, None, move || {
            if let Some(app) = own.upgrade() {
                app.previews.files.lock().remove(&id);
            }
        })?;
        all.insert(a.id.clone(), next.clone());
        Ok(next)
    }
    /// The address for a frame in the app that shows what answers at a port of this computer. Such a
    /// program is often to be seen only in a tab of its own, and at only one of its two addresses.
    pub fn page(&self, app: &Arc<Service>, a: &Agent, port: u16) -> Res<String> {
        let mut all = self.pages.lock();
        let key = (a.id.clone(), port);
        if let Some(old) = all.get(&key) {
            return Ok(old.url());
        }
        let target = Target::of(&format!("http://localhost:{port}"));
        let (own, gone) = (Arc::downgrade(app), key.clone());
        let next = PreviewServer::start(&app.world.app, &a.root, target, move || {
            if let Some(app) = own.upgrade() {
                app.previews.pages.lock().remove(&gone);
            }
        })?;
        all.insert(key, next.clone());
        Ok(next.url())
    }
    /// Outside of the app. Without a name it is the project itself, or its website.
    fn show(
        &self,
        app: &Arc<Service>,
        a: &Agent,
        name: &str,
        place: Where,
        locale: Option<String>,
        generated: Option<&ResultSession>,
    ) -> Res<()> {
        if generated.is_none() && name.is_empty() && place == Where::Browser {
            let own = self.runs.lock().get(&a.id).and_then(|run| run.own.clone());
            if let Some(own) = own {
                return Ok(hand_over(&own)?);
            }
        }
        let gone = || match name.is_empty() {
            true => fault!("folderUnavailable"),
            false => fault!("resultGone"),
        };
        let found = match generated {
            Some(session) => generated::Image::selected(&app.world, session, name)
                .and_then(|image| image.found()),
            // Files can reveal a dotfile locally without making it available to a browser.
            None if place != Where::Browser && name.split('/').any(files::hidden) => {
                let root = std::fs::canonicalize(&a.root)?;
                let (file, is) = super::files::resolve_project(&root, name, false)?;
                Some(files::Found { file: crate::paths::shown(&file), is })
            }
            None => within(&a.root, name),
        }
        .ok_or_else(gone)?;
        match place {
            Where::Folder => show_folder(&found.file, !name.is_empty())?,
            Where::Browser => hand_over(&self.open(app, a, name, locale, generated)?)?,
            Where::Program if found.is.is_file() && can_open(&found.file) => {
                hand_over(&found.file)?
            }
            Where::Program => return Err(fault!("resultGone")),
        }
        Ok(())
    }

    /// Starts the website with the command of the project. The user has asked for it just now.
    fn run(&self, app: &Arc<Service>, a: &Agent, install: bool) -> Res<()> {
        self.stop(app, &a.id);
        let site = results(&app.world, &a.root)?.remove("site").unwrap_or_default();
        let site: Option<Site> = serde_json::from_value(site)?;
        let site = site.ok_or_else(|| fault!("siteMissing"))?;
        let folder = within(&a.root, &site.folder).ok_or_else(|| fault!("siteMissing"))?;
        // The programs of npm are scripts for this shell. It must not take one from the project.
        let shell: &[&str] = if WINDOWS { &["cmd.exe", "/d", "/c"] } else { &[] };
        let words = if install {
            vec![&*site.manager, "install"]
        } else {
            vec![&*site.manager, "run", &site.script]
        };
        let env = [("BROWSER", "none"), ("NoDefaultCurrentDirectoryInExePath", "1")];
        let terminal = app.terminals.start(Task {
            about: About::new(&a.id, a.client),
            kind: Shown::Site,
            run: shell.iter().chain(&words).map(|w| w.to_string()).collect(),
            cwd: folder.file,
            env: env.map(|(k, v)| (k.to_owned(), v.to_owned())).to_vec(),
            size: Some(Size { cols: 110.0, rows: 24.0 }),
        })?;
        let state = if install { State::Installing } else { State::Starting };
        let run = Run { terminal: terminal.clone(), state, server: None, own: None };
        self.runs.lock().insert(a.id.clone(), run);
        let (app, a) = (app.clone(), a.clone());
        thread::spawn(move || app.previews.follow(&app, &a, &terminal, install));
        Ok(())
    }
    fn stop(&self, app: &Service, id: &str) {
        let run = self.runs.lock().remove(id);
        if let Some(run) = run {
            if let Some(server) = run.server {
                server.close();
            }
            app.terminals.end(&run.terminal);
        }
    }
    /// Does something with a run, unless another one has taken its place.
    fn with<T>(&self, id: &str, terminal: &str, then: impl FnOnce(&mut Run) -> T) -> Option<T> {
        let mut runs = self.runs.lock();
        runs.get_mut(id).filter(|run| run.terminal == terminal).map(then)
    }
    /// Reads along until the website says its address, or its program ends.
    fn follow(&self, app: &Arc<Service>, a: &Agent, terminal: &str, install: bool) {
        let mine = || self.with(&a.id, terminal, |run| run.server.is_some());
        let (mut from, mut said) = (0, Heard::default());
        // Without the terminal, the program is gone too.
        while let Ok(part) = app.terminals.read(terminal, from, false) {
            let Some(reached) = mine() else { return };
            from = part.to;
            let address = said.hear(&part.text);
            if let Some(target) = address.filter(|_| !install && !reached) {
                if self.reach(app, a, terminal, target).is_err() {
                    break;
                }
            }
            if !part.ended {
                continue;
            }
            let end = app.terminals.state(terminal).and_then(|state| state.ended);
            let well = end.is_some_and(|end| end.code == 0.0 && end.stopped != Some(true));
            if install && well {
                if self.run(app, a, false).is_ok() {
                    return;
                }
            }
            break;
        }
        let server = self.with(&a.id, terminal, |run| {
            run.state = State::Failed;
            run.server.take()
        });
        if let Some(server) = server.flatten() {
            server.close();
        }
    }
    fn reach(&self, app: &Arc<Service>, a: &Agent, terminal: &str, target: Target) -> Res<()> {
        let origin = target.origin.clone();
        let (own, id, shown) = (Arc::downgrade(app), a.id.clone(), terminal.to_owned());
        let server = PreviewServer::start(&app.world.app, &a.root, Some(target), move || {
            // Nobody looks any more. The website itself is stopped as well.
            if let Some(app) = own.upgrade() {
                if app.previews.with(&id, &shown, |_| ()).is_some() {
                    app.previews.stop(&app, &id);
                }
            }
        })?;
        let kept = self.with(&a.id, terminal, |run| {
            (run.server, run.own, run.state) = (Some(server.clone()), Some(origin), State::Ready);
        });
        if kept.is_none() {
            server.close();
        }
        Ok(())
    }
}
/// Goes to the window itself and not through the server, where pages could read it too.
fn read(a: &Agent, name: &str) -> Res<Said> {
    let found = within(&a.root, name).filter(|found| found.is.is_file());
    let text = found.map(|found| text_of(&found.file)).transpose()?.flatten();
    text.ok_or_else(|| fault!("resultGone"))
}
/// What the program has said last.
#[derive(Default)]
struct Heard(String);
impl Heard {
    /// The address of the website, once it was said. It stands there in the words of the website,
    /// between colours and boxes.
    fn hear(&mut self, text: &str) -> Option<Target> {
        // The end of the last part can hold the first half of the address.
        let skip = self.0.chars().count().saturating_sub(400);
        let old: String = self.0.chars().skip(skip).collect();
        let all = old + text;
        self.0 = js::pattern!(r"\x1b\[[\d;?]*[a-zA-Z]").replace_all(&all, "").into_owned();
        let address =
            js::pattern!(r"https?://(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})");
        Target::of(address.find(&self.0)?.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_website_says_where_it_is() {
        let mut heard = Heard::default();
        assert!(heard.hear("  VITE ready\r\n  Local:  \x1b[36mhttp://loc").is_none());
        let found = heard.hear("alhost:\x1b[1m5173\x1b[22m/\x1b[39m\r\n").unwrap();
        assert_eq!(found.origin, "http://localhost:5173");
        let own = |text: &str| Heard::default().hear(text).map(|t| t.origin);
        assert_eq!(own("on http://0.0.0.0:80/").as_deref(), Some("http://localhost"));
        assert_eq!(own("at http://[::1]:3000").as_deref(), Some("http://[::1]:3000"));
        assert_eq!(own("see https://vite.dev:443"), None);
    }
}
