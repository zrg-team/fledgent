//! Shows a project to this computer only: its files, or the website that its own program serves.
use super::{
    files::{end_of, kind_of, link, name_in, type_of, within, Found, Kind, PAGE, SCRIPT},
    generated::Image,
    still::{still, RULES},
    viewer::viewer,
};
use crate::{
    contracts::ALL,
    fault::Res,
    home::random,
    http::{head, pass_on, Asked, Said, Server},
    learning::documents::places::changed_at,
    paths::{dirname, join},
    say::Say,
};
use fledgent_js as js;
use indexmap::IndexMap;
use parking_lot::{Condvar, Mutex};
use std::{
    collections::HashMap,
    fs,
    io::{self, copy, Read, Seek, SeekFrom, Write},
    net::{SocketAddr, TcpStream, ToSocketAddrs},
    sync::{mpsc::channel, Arc, Weak},
    thread,
    time::{Duration, Instant},
};

/// Fledgent's own parts have names that no project uses.
const OWN: &str = "/__fledgent/";
const STILL: &str = "/__fledgent/still/";
/// Stands behind the address of a page that has a text of Fledgent, before the name of its language.
const IN: &str = "?in=";
/// The page also says where somebody points in it, see `work.txt`.
const WORK: &str = "work";
const WORK_SCRIPT: &str = include_str!("work.txt");
/// Changed files are looked for this often, but only while somebody sees the page.
const BEAT: Duration = Duration::from_millis(600);
/// Without a viewer for this long, nobody needs the server.
const PATIENCE: Duration = Duration::from_secs(300);
const WHOLE_PAGE: u64 = 32 << 20;
/// Only Fledgent shows these pages in its window. Another website must not put them into its own.
const FRAMES: &str = "frame-ancestors http://127.0.0.1:* http://localhost:* tauri://localhost http://tauri.localhost https://tauri.localhost";
const COMMON: [(&str, &str); 4] = [
    ("Cache-Control", "no-store"),
    ("X-Content-Type-Options", "nosniff"),
    ("Cross-Origin-Resource-Policy", "same-origin"),
    ("Content-Security-Policy", FRAMES),
];

/// A project link in a document opens the same viewer as a file picked in the app.
pub(super) fn view_path(name: &str, kind: Option<Kind>) -> String {
    match kind {
        Some(Kind::Page | Kind::Pdf) => format!("/{}", link(name)),
        _ => format!("{OWN}view/{}", link(name)),
    }
}

/// The address of the same page, for somebody who works on what it shows.
pub(super) fn for_work(url: &str) -> String {
    format!("{url}{}{WORK}", if url.contains('?') { '&' } else { '?' })
}

/// Puts the script as far to the front as possible, so that it hears of every problem.
pub fn reviewed(html: &str) -> String {
    let head = js::pattern!(r"(?i)<head(?:\s[^>]*)?>").find(html);
    let at = head.or_else(|| js::pattern!(r"(?i)<!doctype[^>]*>").find(html));
    let (start, end) = html.split_at(at.map_or(0, |at| at.end()));
    format!("{start}<script src=\"{OWN}review.js\"></script>{end}")
}
fn state_of(is: &fs::Metadata) -> (f64, u64) {
    (changed_at(is), is.len())
}
fn with<'a>(more: &[(&'a str, &'a str)]) -> Vec<(&'a str, &'a str)> {
    COMMON.iter().copied().chain(more.iter().copied()).collect()
}

/// The website of a project, which its own program serves.
#[derive(Clone)]
pub struct Target {
    host: String,
    port: u16,
    pub origin: String,
}
impl Target {
    pub fn of(address: &str) -> Option<Self> {
        // It says that it listens everywhere, which is no address to ask.
        let address = js::pattern!(r"0\.0\.0\.0|\[::\]").replace(address, "localhost").into_owned();
        let url = url::Url::parse(&address).ok()?;
        let (host, port) = (url.host_str()?.to_owned(), url.port_or_known_default()?);
        Some(Target { host, port, origin: url.origin().ascii_serialization() })
    }
    fn name(&self) -> &str {
        self.origin.split("//").nth(1).unwrap_or_default()
    }
    /// A name like `localhost` has several addresses, and a server can listen on only one of them.
    /// Windows takes seconds to say that nobody listens, so all are tried at the same time.
    fn connect(&self, known: &Mutex<Option<SocketAddr>>) -> io::Result<TcpStream> {
        if let Some(at) = *known.lock() {
            if let Ok(stream) = TcpStream::connect_timeout(&at, Duration::from_secs(2)) {
                return Ok(stream);
            }
        }
        let bare = self.host.trim_start_matches('[').trim_end_matches(']');
        let (send, first) = channel();
        for at in (bare, self.port).to_socket_addrs()? {
            let send = send.clone();
            thread::spawn(move || {
                let found = TcpStream::connect_timeout(&at, Duration::from_secs(5));
                let _ = send.send(found.map(|stream| (at, stream)));
            });
        }
        drop(send);
        let found = first.iter().flatten().next();
        let (at, stream) = found.ok_or(io::ErrorKind::ConnectionRefused)?;
        *known.lock() = Some(at);
        Ok(stream)
    }
}

#[derive(Default)]
struct State {
    /// Only the images explicitly opened in the app. Pages cannot request a client path.
    images: IndexMap<String, (Image, Say)>,
    /// The folder of the page that is open. Pages often count from there and not from the project.
    home: String,
    viewers: HashMap<u64, TcpStream>,
    viewed: u64,
    /// The files that the page uses, with the state they were sent in.
    sent: IndexMap<String, (String, (f64, u64))>,
    /// The last question.
    asked: Option<Instant>,
    closed: bool,
}
impl State {
    // Another frame can request the new bytes before the watcher sees the write. Keep the
    // last observed stamp until changes() has notified the frames that saw the older bytes.
    fn watch(&mut self, url: String, file: String, stamp: (f64, u64)) {
        if let Some(entry) = self.sent.get_mut(&url) {
            if entry.0 != file {
                *entry = (file, stamp);
            }
        } else if self.sent.len() < 400 {
            self.sent.insert(url, (file, stamp));
        }
    }
}
struct Shop {
    root: String,
    /// The website of the project, if this server only passes it on.
    target: Option<Target>,
    at: Mutex<Option<SocketAddr>>,
    /// The script that draws 3D files.
    model: String,
    state: Mutex<State>,
    news: Condvar,
}
pub struct PreviewServer {
    server: Server,
    shop: Arc<Shop>,
}
impl PreviewServer {
    /// `ended` hears when nobody has looked for a while. Then the server has ended.
    pub fn start(
        app: &str,
        root: &str,
        target: Option<Target>,
        ended: impl FnOnce() + Send + 'static,
    ) -> Res<Arc<Self>> {
        let model = join(&[&dirname(app), "model.js"]);
        let state = Mutex::new(State { asked: Some(Instant::now()), ..State::default() });
        let root = root.to_owned();
        let shop = Arc::new(Shop {
            root,
            target,
            at: Mutex::default(),
            model,
            state,
            news: Condvar::new(),
        });
        let own = shop.clone();
        let server = Server::start(move |asked| own.answer(asked))?;
        let all = Arc::new(PreviewServer { server, shop: shop.clone() });
        let whole = Arc::downgrade(&all);
        thread::Builder::new().stack_size(256 << 10).spawn(move || {
            if shop.look_after() {
                if let Some(whole) = Weak::upgrade(&whole) {
                    whole.close();
                }
                ended();
            }
        })?;
        Ok(all)
    }
    pub fn url(&self) -> String {
        self.server.url()
    }
    /// The address that shows a file, with the parts of Fledgent around it if it is not a page.
    pub fn open(&self, name: &str, kind: Option<Kind>, say: Say) -> String {
        if kind == Some(Kind::Page) {
            let home = name.rsplit_once('/').map_or("", |(home, _)| home);
            self.shop.state.lock().home = home.to_owned();
        }
        let own = match kind {
            Some(Kind::Model | Kind::Picture) | None => format!("{IN}{}", say.language()),
            _ => String::new(),
        };
        format!("{}{}{own}", self.url(), view_path(name, kind))
    }
    /// The address of a small picture of a file.
    pub fn still(&self, name: &str) -> String {
        format!("{}{STILL}{}", self.url(), link(name))
    }
    pub fn image(&self, image: Image, say: Say) -> String {
        let key = random(20);
        let mut state = self.shop.state.lock();
        if state.images.len() >= 64 {
            state.images.shift_remove_index(0);
        }
        state.images.insert(key.clone(), (image, say));
        format!("{}{OWN}image/{key}", self.url())
    }
    pub fn close(&self) {
        let mut state = self.shop.state.lock();
        state.closed = true;
        state.sent.clear();
        drop(state);
        self.shop.news.notify_all();
        self.server.close();
    }
}
impl Drop for PreviewServer {
    fn drop(&mut self) {
        self.close();
    }
}
impl Shop {
    /// Looks for changes while somebody sees the page. True when nobody has looked for a while, and
    /// false when the server was closed.
    fn look_after(&self) -> bool {
        let mut state = self.state.lock();
        loop {
            if state.closed {
                return false;
            }
            let quiet = state.asked.map_or(PATIENCE, |at| at.elapsed());
            if state.viewers.is_empty() && quiet >= PATIENCE {
                return true;
            }
            let wait = if state.viewers.is_empty() { PATIENCE - quiet } else { BEAT };
            let start = Instant::now();
            self.news.wait_for(&mut state, wait);
            if !state.viewers.is_empty() && start.elapsed() >= BEAT {
                changes(&mut state);
            }
        }
    }
    fn answer(&self, asked: &mut Asked) -> io::Result<()> {
        self.state.lock().asked = Some(Instant::now());
        let upgrades = asked.header("upgrade").is_some();
        if let Some(name) = asked.url.strip_prefix(OWN).map(str::to_owned) {
            return self.part(&name, asked);
        }
        match &self.target {
            Some(target) if upgrades => self.join(target, asked),
            Some(target) => self.pass(target, asked),
            None if upgrades => Ok(()),
            None if asked.method != "GET" && asked.method != "HEAD" => refuse(asked, 405),
            None => self.file(asked),
        }
    }
    fn part(&self, name: &str, asked: &mut Asked) -> io::Result<()> {
        if let Some(path) = name.strip_prefix("image/").and_then(name_in) {
            if !matches!(asked.method.as_str(), "GET" | "HEAD") {
                return refuse(asked, 405);
            }
            let (key, file) =
                path.split_once('/').map_or((path.as_str(), None), |(key, file)| (key, Some(file)));
            let Some((image, say)) = self.state.lock().images.get(key).cloned() else {
                return refuse(asked, 404);
            };
            let Some(found) = image.found() else { return refuse(asked, 404) };
            if let Some(file) = file {
                let kind = type_of(&end_of(file)).filter(|_| file == image.name());
                let Some(kind) = kind else { return refuse(asked, 404) };
                return send(asked, &found.file, found.is.len(), kind);
            }
            let name = format!("__fledgent/image/{key}/{}", image.name());
            let page = viewer(&name, &found, say);
            return asked.answer(200, &with(&[("Content-Type", PAGE)]), page.as_bytes());
        }
        let script = |asked: &mut Asked, text: &[u8]| {
            asked.answer(200, &with(&[("Content-Type", SCRIPT)]), text)
        };
        match name {
            "review.js" => return script(asked, ALL.review_script.as_bytes()),
            "model.js" => {
                return match fs::read(&self.model) {
                    Ok(text) => script(asked, &text),
                    Err(_) => refuse(asked, 404),
                }
            }
            "work.js" => return script(asked, WORK_SCRIPT.as_bytes()),
            "changes" => return self.tell_changes(asked),
            _ => {}
        }
        if let Some(name) = name.strip_prefix("still/").and_then(name_in) {
            let made = within(&self.root, &name).and_then(|x| still(&name, &x, kind_of(&x.file)));
            let Some(page) = made else { return refuse(asked, 404) };
            let rules = format!("{RULES}{FRAMES}");
            let mut lines = with(&[("Content-Type", PAGE)]);
            lines.retain(|(name, _)| *name != "Content-Security-Policy");
            lines.push(("Content-Security-Policy", &rules));
            return asked.answer(200, &lines, page.as_bytes());
        }
        let wanted = name.strip_prefix("view/").and_then(name_in);
        let found = wanted.as_ref().and_then(|name| within(&self.root, name));
        let found = found.filter(|x| !x.is.is_file() || kind_of(&x.file).is_some());
        let (Some(wanted), Some(found)) = (wanted, found) else { return refuse(asked, 404) };
        let state = state_of(&found.is);
        // The results scan tracks gallery membership. A directory timestamp also changes for unrelated files.
        if found.is.is_file() {
            self.state.lock().watch(format!("{OWN}view/{wanted}"), found.file.clone(), state);
        }
        let name = wanted.strip_suffix('/').unwrap_or(&wanted);
        let query = asked.url.split_once('?').map_or("", |(_, query)| query);
        let language = query.split('&').find_map(|part| Say::named(part.strip_prefix(&IN[1..])?));
        let say = language.unwrap_or_else(Say::english);
        let mut page = viewer(name.strip_prefix('/').unwrap_or(name), &found, say);
        // Somebody has clicked on its picture, so it plays at once.
        if asked.url.ends_with("?play") {
            page = page.replacen("<video ", "<video autoplay ", 1);
        }
        if query.split('&').any(|part| part == WORK) {
            page =
                page.replace("</body>", &format!("<script src=\"{OWN}work.js\"></script></body>"));
        }
        let page = reviewed(&page);
        asked.answer(200, &with(&[("Content-Type", PAGE)]), page.as_bytes())
    }
    /// Stays open for as long as the page does.
    fn tell_changes(&self, asked: &mut Asked) -> io::Result<()> {
        asked.start(200, &with(&[("Content-Type", "text/event-stream")]))?;
        asked.stream.write_all(b":\n\n")?;
        let id = {
            let mut state = self.state.lock();
            state.viewed += 1;
            let id = state.viewed;
            state.viewers.insert(id, asked.stream.try_clone()?);
            id
        };
        self.news.notify_all();
        let mut part = [0; 256];
        while asked.stream.read(&mut part).is_ok_and(|n| n > 0) {}
        let mut state = self.state.lock();
        state.viewers.remove(&id);
        if state.viewers.is_empty() {
            state.sent.clear();
        }
        // From now on it counts how long nobody looks.
        state.asked = Some(Instant::now());
        drop(state);
        self.news.notify_all();
        Ok(())
    }
    fn file(&self, asked: &mut Asked) -> io::Result<()> {
        let Some(name) = name_in(&asked.url) else { return refuse(asked, 400) };
        // A small picture says itself where its page is, because another page can be open.
        let small = asked.header("referer").and_then(|from| {
            let name = name_in(from.split_once(STILL)?.1)?;
            Some(name.rsplit_once('/').map_or(String::new(), |(home, _)| home.to_owned()))
        });
        let is_small = small.is_some();
        let home = small.unwrap_or_else(|| self.state.lock().home.clone());
        let find = |name: &str| {
            let near = || within(&self.root, &format!("{home}/{name}"));
            within(&self.root, name).or_else(|| (!home.is_empty()).then(near).flatten())
        };
        let mut found = find(&name);
        if found.as_ref().is_some_and(|x| x.is.is_dir()) {
            if !name.ends_with('/') {
                let at = asked.url.find('?').unwrap_or(asked.url.len());
                let to = format!("{}/{}", &asked.url[..at], &asked.url[at..]);
                return asked.answer(302, &with(&[("Location", &to)]), b"");
            }
            found = find(&format!("{name}index.html"));
        }
        let shown = found.and_then(|x| {
            let kind = type_of(&end_of(&x.file)).filter(|_| x.is.is_file())?;
            Some((x, kind))
        });
        let Some((Found { file, is }, kind)) = shown else { return refuse(asked, 404) };
        {
            let mut state = self.state.lock();
            // A page can ask for thousands of files. The first ones are those it is made of.
            if !is_small {
                state.watch(name, file.clone(), state_of(&is));
            }
        }
        if kind == PAGE && is.len() < WHOLE_PAGE && asked.method == "GET" {
            let page = fs::read(&file)?;
            let page = String::from_utf8_lossy(&page);
            let page = reviewed(page.strip_prefix('\u{feff}').unwrap_or(&page));
            return asked.answer(200, &with(&[("Content-Type", kind)]), page.as_bytes());
        }
        send(asked, &file, is.len(), kind)
    }
    /// Passes a request on to the website, and puts the script into its pages.
    fn pass(&self, target: &Target, asked: &mut Asked) -> io::Result<()> {
        let Ok(mut other) = target.connect(&self.at) else { return refuse(asked, 502) };
        let mut lines = said_by(asked, target);
        lines.retain(|(name, _)| {
            !name.eq_ignore_ascii_case("accept-encoding")
                && !name.eq_ignore_ascii_case("connection")
        });
        lines.push(("Accept-Encoding".into(), "identity".into()));
        lines.push(("Connection".into(), "close".into()));
        ask(&mut other, asked, &lines)?;
        // What belongs to the request can still arrive. When the page is gone, the answer ends too.
        let (from, to) = (asked.stream.try_clone()?, other.try_clone()?);
        thread::Builder::new().stack_size(128 << 10).spawn(move || pass_on(&from, &to))?;
        let Ok(mut said) = Said::read(&mut other) else { return refuse(asked, 502) };
        let same = said.header("content-encoding").is_none();
        let page = said.header("content-type").is_some_and(|t| t.starts_with("text/html"));
        let whole = page && same && asked.method == "GET";
        let mut lines = vec![];
        for (name, value) in &said.headers {
            let gone = match &*name.to_lowercase() {
                "x-frame-options" | "connection" | "keep-alive" => true,
                "content-length" | "transfer-encoding" => whole,
                _ => false,
            };
            let inside = name.eq_ignore_ascii_case("location");
            let value = value.strip_prefix(&*target.origin).filter(|_| inside).unwrap_or(value);
            if !gone {
                lines.push((name.clone(), value.to_owned()));
            }
        }
        let lines: Vec<(&str, &str)> = lines.iter().map(|(k, v)| (&**k, &**v)).collect();
        if whole {
            let body = said.body(&mut other)?;
            let page = reviewed(&String::from_utf8_lossy(&body));
            return asked.answer(said.code, &lines, page.as_bytes());
        }
        asked.start(said.code, &lines)?;
        asked.stream.write_all(&said.rest)?;
        let size = said.header("content-length").and_then(|n| n.trim().parse::<u64>().ok());
        let empty = asked.method == "HEAD" || matches!(said.code, 204 | 304);
        let left = size.map(|size| size.saturating_sub(said.rest.len() as u64));
        copy(&mut other.take(if empty { 0 } else { left.unwrap_or(u64::MAX) }), &mut asked.stream)?;
        Ok(())
    }
    /// Both sides of a WebSocket talk whenever they want.
    fn join(&self, target: &Target, asked: &mut Asked) -> io::Result<()> {
        let mut other = target.connect(&self.at)?;
        ask(&mut other, asked, &said_by(asked, target))?;
        let (from, to) = (asked.stream.try_clone()?, other.try_clone()?);
        thread::Builder::new().stack_size(128 << 10).spawn(move || pass_on(&from, &to))?;
        pass_on(&other, &asked.stream);
        Ok(())
    }
}
fn refuse(asked: &mut Asked, code: u16) -> io::Result<()> {
    asked.answer(code, &COMMON, b"")
}
/// What the browser says, as if it had asked the website itself.
fn said_by(asked: &Asked, target: &Target) -> Vec<(String, String)> {
    let one = |(name, value): &(String, String)| {
        let value = match &*name.to_lowercase() {
            "host" => target.name().to_owned(),
            "origin" => target.origin.clone(),
            "referer" => format!("{}/", target.origin),
            _ => value.clone(),
        };
        (name.clone(), value)
    };
    asked.headers.iter().map(one).collect()
}
fn ask(other: &mut TcpStream, asked: &Asked, lines: &[(String, String)]) -> io::Result<()> {
    let mut text = format!("{} {} HTTP/1.1\r\n", asked.method, asked.url);
    for (name, value) in lines {
        text += &format!("{name}: {value}\r\n");
    }
    // Each sign stands for one byte, as it came.
    let mut all: Vec<u8> = (text + "\r\n").chars().map(|c| c as u8).collect();
    all.extend(&asked.rest);
    other.write_all(&all)
}
/// A player asks for parts of a video, to start anywhere in it.
fn send(asked: &mut Asked, file: &str, size: u64, kind: &str) -> io::Result<()> {
    let part = asked.header("range").and_then(|v| js::pattern!(r"^bytes=(\d*)-(\d*)$").captures(v));
    let numbers = part.map(|m| (m[1].parse::<u64>().ok(), m[2].parse::<u64>().ok()));
    let (mut from, mut to) = (0, size);
    match numbers {
        Some((Some(first), last)) => {
            from = first;
            to = last.map_or(size, |last| size.min(last.saturating_add(1)));
        }
        Some((None, Some(last))) => from = size.saturating_sub(last),
        _ => {}
    }
    if from >= to && numbers.is_some_and(|n| n != (None, None)) {
        let all = format!("bytes */{size}");
        return asked.answer(416, &with(&[("Content-Range", &all)]), b"");
    }
    let (length, range) =
        ((to - from).to_string(), format!("bytes {from}-{}/{size}", to.max(1) - 1));
    let mut lines =
        with(&[("Content-Type", kind), ("Content-Length", &length), ("Accept-Ranges", "bytes")]);
    if numbers.is_some() {
        lines.push(("Content-Range", &range));
    }
    let start = head(if numbers.is_some() { 206 } else { 200 }, lines.into_iter());
    asked.stream.write_all(start.as_bytes())?;
    if asked.method != "HEAD" {
        let mut open = fs::File::open(file)?;
        open.seek(SeekFrom::Start(from))?;
        copy(&mut open.take(to - from), &mut asked.stream)?;
    }
    Ok(())
}
/// Tells the pages which of their files are not the same any more.
fn changes(state: &mut State) {
    let mut changed = vec![];
    for (name, (file, known)) in &mut state.sent {
        // A file is gone for a moment while a program replaces it.
        let Ok(is) = fs::metadata(file) else { continue };
        let now = state_of(&is);
        if now == *known {
            continue;
        }
        *known = now;
        changed.push(name.clone());
    }
    if !changed.is_empty() {
        let line = format!("data: {}\n\n", js::text(&changed));
        for viewer in state.viewers.values_mut() {
            let _ = viewer.write_all(line.as_bytes());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    use std::{net::TcpListener, sync::mpsc::Receiver};
    fn say(url: &str, more: &str, method: &str) -> (String, Vec<u8>) {
        let at = url.trim_start_matches("http://");
        let (host, path) = at.split_once('/').unwrap();
        let mut to = TcpStream::connect(host).unwrap();
        write!(to, "{method} /{path} HTTP/1.1\r\nHost: {host}\r\n{more}\r\n").unwrap();
        let mut all = vec![];
        to.read_to_end(&mut all).unwrap();
        let end = all.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
        (String::from_utf8_lossy(&all[..end]).into_owned(), all.split_off(end))
    }
    fn get(url: &str, more: &str) -> (String, String) {
        let (head, body) = say(url, more, "GET");
        (head, String::from_utf8_lossy(&body).into_owned())
    }
    fn started(desk: &Desk, target: Option<Target>) -> Arc<PreviewServer> {
        PreviewServer::start(&desk.at("fledgent-app"), &desk.at("p"), target, || {}).unwrap()
    }
    #[test]
    fn the_script_is_put_in_front() {
        assert!(reviewed("<html><HEAD a><b>").starts_with("<html><HEAD a><script "));
        assert!(reviewed("<!doctype html><header>").starts_with("<!doctype html><script "));
        assert!(reviewed("x").ends_with("</script>x"));
    }
    #[test]
    fn files_are_shown_and_their_changes_told() {
        let desk = Desk::new("preview");
        desk.write("p/site/index.html", "<head></head>One");
        desk.write("p/site/a.css", "h1 {}");
        desk.write("p/src/a.ts", "secret");
        desk.write("p/film.mp4", "0123456789");
        let s = started(&desk, None);
        let url = s.open("site/index.html", Some(Kind::Page), Say::english());
        assert_eq!(url, format!("{}/site/index.html", s.url()));
        let (head, body) = get(&url, "");
        assert!(head.contains(" 200 ") && head.contains("frame-ancestors http://127.0.0.1:*"));
        assert!(body.contains("review.js") && body.ends_with("One"));
        let at = |path: &str| format!("{}{path}", s.url());
        // The page counts from its own folder, as it does on the web later.
        assert_eq!(get(&at("/a.css"), "").1, "h1 {}");
        assert!(get(&at("/site"), "").0.contains("Location: /site/\r\n"));
        assert!(get(&at("/site/"), "").1.ends_with("One"));
        assert!(get(&at("/__fledgent/review.js"), "").1.contains("EventSource"));
        assert!(get(&at("/__fledgent/view/film.mp4"), "").1.contains("<video src=\"/film.mp4\""));
        let plays = get(&at("/__fledgent/view/film.mp4?play"), "").1;
        assert!(plays.contains("<video autoplay src=\"/film.mp4\""));
        for hidden in
            ["/src/a.ts", "/__fledgent/view/src/a.ts", "/%2e%2e/x", "/__fledgent/model.js"]
        {
            assert!(get(&at(hidden), "").0.contains(" 404 "), "{hidden}");
        }
        assert!(get(&at("/%zz"), "").0.contains(" 400 "));
        assert!(say(&url, "", "POST").0.contains(" 405 "));

        let part = |range: &str| get(&at("/film.mp4"), &format!("Range: bytes={range}\r\n"));
        assert_eq!(
            (part("2-4").1, part("7-").1, part("-2").1),
            ("234".into(), "789".into(), "89".into())
        );
        assert!(part("2-4").0.contains("206") && part("2-4").0.contains("bytes 2-4/10"));
        assert!(part("20-").0.contains(" 416 "));
        assert_eq!(say(&at("/film.mp4"), "", "HEAD").1, b"");

        let mut heard = TcpStream::connect(&s.server.address).unwrap();
        write!(heard, "GET /__fledgent/changes HTTP/1.1\r\nHost: {}\r\n\r\n", s.server.address)
            .unwrap();
        thread::sleep(Duration::from_millis(200));
        get(&url, "");
        desk.write("p/site/index.html", "<head></head>Second");
        heard.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
        let (mut all, mut one) = (vec![], [0]);
        while !all.ends_with(b"data: [\"/site/index.html\",\"/site/\"]\n\n") {
            assert_eq!(heard.read(&mut one).unwrap(), 1);
            all.extend(one);
        }
        s.close();
        assert_eq!(heard.read(&mut one).unwrap_or(0), 0);
    }
    #[test]
    fn a_small_picture_runs_nothing_and_asks_nobody() {
        let desk = Desk::new("still");
        let look = "<head><link rel=stylesheet href=/a.css></head>";
        desk.write(
            "p/site/index.html",
            &format!("{look}<body>Something to look at<script>1</script>"),
        );
        desk.write("p/site/a.css", "h1 {}");
        desk.write("p/a b.png", "x");
        desk.write("p/film.mp4", "x");
        desk.write("p/song.mp3", "x");
        let s = started(&desk, None);
        let url = s.still("site/index.html");
        let (head, body) = get(&url, "");
        assert!(head.contains("default-src 'none'") && head.contains("frame-ancestors http"));
        assert!(
            !head.contains("script-src") && head.matches("Content-Security-Policy").count() == 1
        );
        assert!(body.contains("<base href=\"/site/\">") && !body.contains("<script"));
        // An address from the top is the top of its website, whatever else is open.
        let css = format!("{}/a.css", s.url());
        assert!(get(&css, "").0.contains(" 404 "));
        assert_eq!(get(&css, &format!("Referer: {url}\r\n")).1, "h1 {}");
        assert!(s.shop.state.lock().sent.is_empty(), "its files are not watched");
        assert!(get(&s.still("a b.png"), "").1.contains("<img src=\"/a%20b.png\""));
        // A large page that only its script fills has nothing to draw.
        let code = "\n  draw('some words');".repeat(100_000);
        let app =
            format!("<style>\nh1 {{}}\n</style><body><div id=root></div><script>{code}</script>");
        desk.write("p/app.html", &app);
        assert!(get(&s.still("app.html"), "").0.contains(" 404 "));
        assert!(get(&s.still("site"), "").0.contains(" 404 "), "it has no pictures");
        for none in ["song.mp3", "gone.html", "../x.html"] {
            assert!(get(&s.still(none), "").0.contains(" 404 "), "{none}");
        }
        // A video shows one of its pictures, and a text its beginning.
        desk.write("p/plan.md", "# Plan");
        desk.write("p/icons/a.png", "x");
        assert!(head.contains("media-src 'self'"));
        assert!(get(&s.still("film.mp4"), "").1.contains("<video src=\"/film.mp4#t="));
        assert!(get(&s.still("plan.md"), "").1.contains("<h1 id=\"plan\">Plan</h1>"));
        assert!(get(&s.still("icons"), "")
            .1
            .contains("<img loading=\"lazy\" src=\"/icons/a.png\""));
        s.close();
    }
    /// A website that says what it was asked.
    fn website() -> (Target, Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let (send, all) = channel();
        let port = listener.local_addr().unwrap().port();
        thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut stream = stream;
                let mut part = [0; 4096];
                let n = stream.read(&mut part).unwrap_or(0);
                let text = String::from_utf8_lossy(&part[..n]).into_owned();
                let answer = if text.starts_with("GET /socket") {
                    "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n\r\nhello"
                } else if text.starts_with("GET /go") {
                    "HTTP/1.1 302 Found\r\nLocation: http://localhost:PORT/there\r\nContent-Length: 0\r\n\r\n"
                } else if text.starts_with("GET /data") {
                    "HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nok\r\n0\r\n\r\n"
                } else {
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nX-Frame-Options: DENY\r\nTransfer-Encoding: chunked\r\n\r\n6\r\n<head>\r\n4\r\nHome\r\n0\r\n\r\n"
                };
                let _ = send.send(text);
                let _ = stream.write_all(answer.replace("PORT", &port.to_string()).as_bytes());
                if answer.contains("101") {
                    let n = stream.read(&mut part).unwrap_or(0);
                    let _ = stream.write_all(&part[..n]);
                }
            }
        });
        (Target::of(&format!("http://0.0.0.0:{port}")).unwrap(), all)
    }
    #[test]
    fn a_website_is_passed_on() {
        let desk = Desk::new("website");
        fs::create_dir_all(desk.at("p")).unwrap();
        let (target, asked) = website();
        let origin = target.origin.clone();
        assert!(origin.starts_with("http://localhost:"));
        let s = started(&desk, Some(target));
        let at = |path: &str| format!("{}{path}", s.url());
        let (head, body) = get(&at("/"), "Origin: http://x\r\nAccept-Encoding: gzip\r\n");
        assert!(body.starts_with("<head><script ") && body.ends_with("Home"));
        assert!(!head.contains("X-Frame-Options") && head.contains("Content-Length"));
        let said = asked.recv().unwrap();
        let host = origin.trim_start_matches("http://");
        assert!(
            said.contains(&format!("Host: {host}\r\n"))
                && said.contains(&format!("Origin: {origin}\r\n"))
        );
        assert!(said.contains("Accept-Encoding: identity") && !said.contains("gzip"));
        assert!(get(&at("/go"), "").0.contains("Location: /there\r\n"));
        assert!(get(&at("/data"), "").1.contains("ok"));
        // A connection that both sides use.
        let mut to = TcpStream::connect(&s.server.address).unwrap();
        write!(
            to,
            "GET /socket HTTP/1.1\r\nHost: {}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
            s.server.address
        )
        .unwrap();
        let mut all = vec![];
        let mut part = [0; 256];
        while !String::from_utf8_lossy(&all).ends_with("hello") {
            let n = to.read(&mut part).unwrap();
            assert!(n > 0);
            all.extend(&part[..n]);
        }
        to.write_all(b"back").unwrap();
        let mut rest = String::new();
        to.read_to_string(&mut rest).unwrap();
        assert_eq!(rest, "back");
        s.close();
    }
}
