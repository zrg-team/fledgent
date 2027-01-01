//! Talks to the programs that run containers on this computer, such as Docker Desktop, OrbStack or
//! Kiri. All of them answer the same questions, over a pipe, a socket or a port. One on another
//! computer is never asked, and none of them is ever started.
use serde::{de::DeserializeOwned, Deserialize};
use std::{
    fs,
    io::{self, BufRead, BufReader, ErrorKind, Read, Write},
    net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream},
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

/// Every engine answers this at once. A container gets ten seconds to end before it is made to.
const QUICK: Duration = Duration::from_secs(4);
const ENDING: Duration = Duration::from_secs(40);
/// A list of very many containers is far smaller.
const MOST: u64 = 32 << 20;

#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Places {
    /// Where `docker` keeps its settings.
    folder: PathBuf,
    /// The value of `DOCKER_HOST`.
    host: Option<String>,
}
#[derive(Debug, PartialEq, Clone)]
enum Way {
    Pipe(String),
    Socket(PathBuf),
    Port(SocketAddr),
}
impl Way {
    /// None for an engine on another computer.
    fn read(host: &str) -> Option<Self> {
        if let Some(pipe) = host.strip_prefix("npipe://") {
            let pipe = pipe.replace('\\', "/");
            let name = pipe.trim_start_matches('/').strip_prefix("./pipe/")?;
            return (!name.is_empty()).then(|| Way::Pipe(format!(r"\\.\pipe\{name}")));
        }
        if let Some(path) = host.strip_prefix("unix://") {
            return path.starts_with('/').then(|| Way::Socket(path.into()));
        }
        let place = host.strip_prefix("tcp://").or_else(|| host.strip_prefix("http://"))?;
        let (name, port) = place.trim_end_matches('/').rsplit_once(':')?;
        let at = match name {
            "localhost" => IpAddr::V4(Ipv4Addr::LOCALHOST),
            _ => name.trim_matches(['[', ']']).parse().ok().filter(IpAddr::is_loopback)?,
        };
        Some(Way::Port(SocketAddr::new(at, port.parse().ok()?)))
    }
    fn usual() -> Self {
        match cfg!(windows) {
            true => Way::Pipe(r"\\.\pipe\docker_engine".into()),
            false => Way::Socket("/var/run/docker.sock".into()),
        }
    }
    fn open(&self, wait: Duration) -> io::Result<Box<dyn Stream>> {
        match self {
            Way::Port(at) => {
                let stream = TcpStream::connect_timeout(at, Duration::from_secs(1))?;
                stream.set_read_timeout(Some(wait))?;
                Ok(Box::new(stream))
            }
            Way::Pipe(name) => pipe(name),
            Way::Socket(path) => socket(path, wait),
        }
    }
}
trait Stream: Read + Write {}
impl<T: Read + Write> Stream for T {}

#[cfg(windows)]
fn pipe(name: &str) -> io::Result<Box<dyn Stream>> {
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Foundation::ERROR_PIPE_BUSY;
    /// The other side learns who asks, but cannot act in that name.
    const SECURITY_IDENTIFICATION: u32 = 1 << 16;
    for _ in 0..20 {
        let mut way = fs::OpenOptions::new();
        way.read(true).write(true).security_qos_flags(SECURITY_IDENTIFICATION);
        match way.open(name) {
            // Everybody else is talking to it right now.
            Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY as i32) => {
                std::thread::sleep(Duration::from_millis(25))
            }
            done => return Ok(Box::new(done?)),
        }
    }
    Err(ErrorKind::TimedOut.into())
}
#[cfg(not(windows))]
fn pipe(_: &str) -> io::Result<Box<dyn Stream>> {
    Err(ErrorKind::NotFound.into())
}
#[cfg(unix)]
fn socket(path: &Path, wait: Duration) -> io::Result<Box<dyn Stream>> {
    if sleeps(path) {
        return Err(ErrorKind::NotFound.into());
    }
    let stream = std::os::unix::net::UnixStream::connect(path)?;
    stream.set_read_timeout(Some(wait))?;
    Ok(Box::new(stream))
}
#[cfg(not(unix))]
fn socket(_: &Path, _: Duration) -> io::Result<Box<dyn Stream>> {
    Err(ErrorKind::NotFound.into())
}
/// With systemd the socket is there although Docker is not, and a question would start it.
#[cfg(target_os = "linux")]
fn sleeps(path: &Path) -> bool {
    let own = fs::canonicalize(path).is_ok_and(|p| p == Path::new("/run/docker.sock"));
    if !own || !Path::new("/run/systemd/system").exists() {
        return false;
    }
    let runs = |file: fs::DirEntry| {
        fs::read_to_string(file.path().join("comm")).is_ok_and(|name| name.trim() == "dockerd")
    };
    !fs::read_dir("/proc").into_iter().flatten().flatten().any(runs)
}
#[cfg(all(unix, not(target_os = "linux")))]
fn sleeps(_: &Path) -> bool {
    false
}

#[derive(Debug, PartialEq)]
pub enum Trouble {
    /// Nobody answers there.
    Off,
    /// The user of this computer may not ask it.
    Denied,
    /// It answers that this does not work, in its own words.
    Said(u16, String),
    /// It says something that nobody here understands.
    Broken,
}
impl From<io::Error> for Trouble {
    fn from(e: io::Error) -> Self {
        match e.kind() {
            ErrorKind::PermissionDenied => Trouble::Denied,
            ErrorKind::InvalidData => Trouble::Broken,
            _ => Trouble::Off,
        }
    }
}
struct Reply {
    code: u16,
    /// The newest version of the questions that it knows.
    version: Option<String>,
    body: Vec<u8>,
    /// It listens for another question on the same line.
    more: bool,
}
type Line = BufReader<Box<dyn Stream>>;
fn say(line: &mut Line, how: &str, path: &str) -> io::Result<Reply> {
    let length = if how == "POST" { "Content-Length: 0\r\n" } else { "" };
    let text = format!("{how} {path} HTTP/1.1\r\nHost: docker\r\n{length}\r\n");
    line.get_mut().write_all(text.as_bytes())?;
    line.get_mut().flush()?;
    read(line)
}
fn read(mut from: impl BufRead) -> io::Result<Reply> {
    let bad = || io::Error::from(ErrorKind::InvalidData);
    let line = |from: &mut dyn BufRead| -> io::Result<String> {
        let mut text = String::new();
        from.take(64 << 10).read_line(&mut text)?;
        Ok(text.trim_end().to_owned())
    };
    let first = line(&mut from)?;
    let code = first.split(' ').nth(1).and_then(|c| c.parse().ok()).ok_or_else(bad)?;
    let (mut version, mut length, mut pieces) = (None, None, false);
    let mut more = first.starts_with("HTTP/1.1");
    loop {
        let head = line(&mut from)?;
        let Some((name, value)) = head.split_once(':') else { break };
        match name.to_ascii_lowercase().as_str() {
            "api-version" => version = Some(value.trim().to_owned()),
            "content-length" => length = value.trim().parse::<u64>().ok(),
            "connection" => more &= !value.to_ascii_lowercase().contains("close"),
            "transfer-encoding" => pieces = value.to_ascii_lowercase().contains("chunked"),
            _ => {}
        }
    }
    let mut body = Vec::new();
    if code == 204 || code == 304 {
        return Ok(Reply { code, version, body, more });
    }
    if !pieces {
        from.take(length.unwrap_or(MOST).min(MOST)).read_to_end(&mut body)?;
        if length.is_some_and(|n| n != body.len() as u64) {
            return Err(bad());
        }
        more &= length.is_some_and(|n| n <= MOST);
        return Ok(Reply { code, version, body, more });
    }
    loop {
        let size = line(&mut from)?;
        let size = size.split(';').next().and_then(|n| u64::from_str_radix(n.trim(), 16).ok());
        let size = size.filter(|n| n + body.len() as u64 <= MOST).ok_or_else(bad)?;
        if size == 0 {
            // Some say more after the last piece. Nobody here needs it.
            while !line(&mut from)?.is_empty() {}
            return Ok(Reply { code, version, body, more });
        }
        let before = body.len() as u64;
        from.by_ref().take(size).read_to_end(&mut body)?;
        if body.len() as u64 - before != size || !line(&mut from)?.is_empty() {
            return Err(bad());
        }
    }
}

/// One of them, by the name that it has for `docker`.
pub struct Engine {
    pub name: String,
    way: Way,
    /// What stands before each path: the newest version that it knows. It can be another program since
    /// the last look.
    before: Mutex<Option<String>>,
}
impl Engine {
    fn new(name: &str, way: Way) -> Self {
        Engine { name: name.to_owned(), way, before: Mutex::default() }
    }
    pub fn is(&self, other: &Engine) -> bool {
        self.way == other.way
    }
    /// Asks for the version first. Without one in the address a newer engine would not answer.
    pub fn hello(&self) -> Result<Talk<'_>, Trouble> {
        let mut talk = Talk { way: &self.way, before: String::new(), line: None };
        let version = talk.say("GET", "/_ping", QUICK)?.version;
        let version = version.filter(|v| v.bytes().all(|b| b.is_ascii_digit() || b == b'.'));
        talk.before = version.map_or(String::new(), |v| format!("/v{v}"));
        *self.before.lock().unwrap_or_else(|e| e.into_inner()) = Some(talk.before.clone());
        Ok(talk)
    }
    /// Goes on with the version of the last greeting.
    pub fn talk(&self) -> Result<Talk<'_>, Trouble> {
        let known = self.before.lock().unwrap_or_else(|e| e.into_inner()).clone();
        known.map_or_else(|| self.hello(), |before| Ok(Talk { way: &self.way, before, line: None }))
    }
}
/// Questions one after the other, all on the same line as long as the engine keeps it open.
pub struct Talk<'a> {
    way: &'a Way,
    before: String,
    line: Option<Line>,
}
impl Talk<'_> {
    pub fn bytes(&mut self, path: &str) -> Result<Vec<u8>, Trouble> {
        self.ask("GET", path, QUICK)
    }
    pub fn get<T: DeserializeOwned>(&mut self, path: &str) -> Result<T, Trouble> {
        serde_json::from_slice(&self.bytes(path)?).map_err(|_| Trouble::Broken)
    }
    /// What is so already is fine as well.
    pub fn act(&mut self, path: &str) -> Result<(), Trouble> {
        self.ask("POST", path, ENDING).map(drop)
    }
    fn say(&mut self, how: &str, path: &str, wait: Duration) -> io::Result<Reply> {
        let path = format!("{}{path}", self.before);
        // It can have closed the line meanwhile. To look twice does no harm.
        let old = self.line.take().filter(|_| how == "GET");
        let (line, reply) = match old.and_then(|mut line| {
            let reply = say(&mut line, how, &path).ok()?;
            Some((line, reply))
        }) {
            Some(both) => both,
            None => {
                let mut line = BufReader::new(self.way.open(wait)?);
                let reply = say(&mut line, how, &path)?;
                (line, reply)
            }
        };
        self.line = (reply.more && line.buffer().is_empty()).then_some(line);
        Ok(reply)
    }
    fn ask(&mut self, how: &str, path: &str, wait: Duration) -> Result<Vec<u8>, Trouble> {
        let reply = self.say(how, path, wait)?;
        if reply.code < 400 {
            return Ok(reply.body);
        }
        #[derive(Deserialize)]
        struct Said {
            message: String,
        }
        let said = serde_json::from_slice(&reply.body).map(|s: Said| s.message);
        let words = said.unwrap_or_else(|_| String::from_utf8_lossy(&reply.body).into_owned());
        Err(Trouble::Said(reply.code, words.trim().chars().take(400).collect()))
    }
}

/// Every engine on this computer that `docker` knows. Only one of them is the current one there, but
/// a container can run in any.
pub fn all(places: &Places) -> Vec<Engine> {
    #[derive(Deserialize)]
    struct About {
        #[serde(rename = "Name")]
        name: String,
        #[serde(rename = "Endpoints", default)]
        ends: std::collections::HashMap<String, End>,
    }
    #[derive(Deserialize)]
    struct End {
        #[serde(rename = "Host", default)]
        host: String,
    }
    let mut out: Vec<Engine> = Vec::new();
    let mut add = |name: &str, way: Option<Way>| {
        if let Some(way) = way.filter(|way| out.iter().all(|e| e.way != *way)) {
            out.push(Engine::new(name, way));
        }
    };
    let files = fs::read_dir(places.folder.join("contexts").join("meta"));
    let mut list: Vec<About> = (files.into_iter().flatten().flatten())
        .filter_map(|dir| fs::read(dir.path().join("meta.json")).ok())
        .filter_map(|text| serde_json::from_slice(&text).ok())
        .collect();
    list.sort_by(|a, b| a.name.cmp(&b.name));
    for about in &list {
        let host = about.ends.get("docker").map_or("", |end| &end.host);
        add(&about.name, Way::read(host));
    }
    add("docker", places.host.as_deref().and_then(Way::read));
    add("docker", Some(Way::usual()));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    fn reply(text: &str) -> io::Result<(u16, String)> {
        let reply = read(io::Cursor::new(text.as_bytes().to_vec()))?;
        Ok((reply.code, String::from_utf8(reply.body).unwrap()))
    }
    #[test]
    fn asks_only_this_computer() {
        let pipe = |name: &str| Some(Way::Pipe(format!(r"\\.\pipe\{name}")));
        assert_eq!(Way::read("npipe:////./pipe/kiri"), pipe("kiri"));
        assert_eq!(Way::read(r"npipe://\\.\pipe\docker_engine"), pipe("docker_engine"));
        assert_eq!(Way::read("npipe:////server/pipe/docker"), None);
        assert_eq!(Way::read("unix:///run/x.sock"), Some(Way::Socket("/run/x.sock".into())));
        let port = Some(Way::Port("127.0.0.1:2375".parse().unwrap()));
        assert_eq!(
            (Way::read("tcp://localhost:2375"), Way::read("tcp://127.0.0.1:2375/")),
            (port.clone(), port)
        );
        for other in ["tcp://10.0.0.4:2375", "tcp://build.example:2375", "ssh://me@host", ""] {
            assert_eq!(Way::read(other), None, "{other}");
        }
    }
    #[test]
    fn reads_replies_in_one_or_many_pieces() {
        let whole = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n[]more";
        assert_eq!(reply(whole).unwrap(), (200, "[]".into()));
        let pieces = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3\r\n[1,\r\na;x=y\r\n2,3,4,5,6]\r\n0\r\n\r\n";
        assert_eq!(reply(pieces).unwrap(), (200, "[1,2,3,4,5,6]".into()));
        assert_eq!(reply("HTTP/1.1 304 Not Modified\r\n\r\n").unwrap(), (304, String::new()));
        assert_eq!(reply("HTTP/1.0 200 OK\r\n\r\nall of it").unwrap(), (200, "all of it".into()));
        // Half of an answer is none.
        for bad in [
            "HTTP/1.1 200 OK\r\nContent-Length: 9\r\n\r\n[]",
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n9\r\n[]",
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\nffffffffffffffff\r\n",
            "what?",
            "",
        ] {
            assert!(reply(bad).is_err(), "{bad}");
        }
    }
    #[test]
    fn many_questions_need_one_line() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let way = Way::Port(listener.local_addr().unwrap());
        // The first line stays open for two answers, and then closes without a word.
        let server = std::thread::spawn(move || {
            let mut lines = 0;
            for answers in [2, 1] {
                let (mut stream, _) = listener.accept().unwrap();
                lines += 1;
                let mut from = BufReader::new(stream.try_clone().unwrap());
                for _ in 0..answers {
                    let mut text = String::new();
                    while !text.ends_with("\r\n\r\n") {
                        from.read_line(&mut text).unwrap();
                    }
                    let body = text.split(' ').nth(1).unwrap().to_owned();
                    let head = format!("Api-Version: 1.47\r\nContent-Length: {}", body.len());
                    stream
                        .write_all(format!("HTTP/1.1 200 OK\r\n{head}\r\n\r\n{body}").as_bytes())
                        .unwrap();
                }
            }
            lines
        });
        let engine = Engine::new("x", way);
        let mut talk = engine.hello().unwrap();
        for path in ["/a", "/b"] {
            assert_eq!(talk.bytes(path).unwrap(), format!("/v1.47{path}").into_bytes());
        }
        assert_eq!(server.join().unwrap(), 2);
    }
    #[test]
    fn finds_the_engines_that_docker_knows() {
        let dir = std::env::temp_dir().join(format!("fl-engines-{}", std::process::id()));
        let about = |id: &str, name: &str, host: &str| {
            let at = dir.join("contexts/meta").join(id);
            fs::create_dir_all(&at).unwrap();
            let end = serde_json::json!({ "Host": host, "SkipTLSVerify": false });
            let text =
                serde_json::json!({ "Name": name, "Metadata": {}, "Endpoints": { "docker": end } });
            fs::write(at.join("meta.json"), text.to_string()).unwrap();
        };
        about("2", "small", "tcp://localhost:2300");
        about("1", "other", "ssh://me@far");
        about("3", "again", "tcp://127.0.0.1:2300");
        let places = Places { folder: dir.clone(), host: Some("tcp://localhost:2301".into()) };
        let found: Vec<_> = all(&places).into_iter().map(|e| (e.name, e.way)).collect();
        let port = |n: u16| Way::Port(SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), n));
        let own = |name: &str, way: Way| (name.to_owned(), way);
        assert_eq!(
            found,
            [own("again", port(2300)), own("docker", port(2301)), own("docker", Way::usual())]
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
