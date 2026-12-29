//! A small web server for this computer only. The preview of a project and the interface in a
//! browser use it. Each connection has one request, which gets a thread of its own.
use crate::fault::Res;
use parking_lot::Mutex;
use std::{
    collections::HashMap,
    io::{self, Read, Write},
    net::{Shutdown, TcpListener, TcpStream},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread,
    time::Duration,
};

const LARGEST_HEAD: usize = 64 << 10;
const MOST_LINES: usize = 128;
/// A connection without a request does not stay. Browsers open some only in case they need them.
const PATIENCE: Duration = Duration::from_secs(60);

pub type Headers = Vec<(String, String)>;
pub fn header<'a>(all: &'a Headers, name: &str) -> Option<&'a str> {
    all.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}
fn wrong(why: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, why)
}
fn lines_of(lines: &[httparse::Header]) -> Headers {
    // A sign that is not plain is passed on as the letter with its number, as Node does it.
    let text = |bytes: &[u8]| bytes.iter().map(|b| char::from(*b)).collect::<String>();
    lines.iter().map(|h| (h.name.to_owned(), text(h.value))).collect()
}
/// Reads until `parse` has understood the start of a message. Gives back what comes after it, too.
fn read_head<T>(
    from: &mut TcpStream,
    mut all: Vec<u8>,
    parse: impl Fn(&[u8]) -> httparse::Result<(usize, T)>,
) -> io::Result<Option<(T, Vec<u8>)>> {
    let mut part = [0; 16 << 10];
    loop {
        // Some of it can have come with the message before.
        if !all.is_empty() {
            match parse(&all) {
                Ok(httparse::Status::Complete((size, found))) => {
                    return Ok(Some((found, all.split_off(size))))
                }
                Ok(httparse::Status::Partial) if all.len() < LARGEST_HEAD => {}
                Ok(_) => return Err(wrong("too long")),
                Err(e) => return Err(wrong(&e.to_string())),
            }
        }
        let n = from.read(&mut part)?;
        if n == 0 {
            return Ok(None);
        }
        all.extend(&part[..n]);
    }
}

/// What a browser asks for.
pub struct Asked {
    pub method: String,
    pub url: String,
    pub headers: Headers,
    /// What has already arrived after the headers.
    pub rest: Vec<u8>,
    pub stream: TcpStream,
}
impl Asked {
    fn read(mut stream: TcpStream) -> io::Result<Option<Self>> {
        stream.set_read_timeout(Some(PATIENCE))?;
        let parse = |bytes: &[u8]| {
            let mut lines = [httparse::EMPTY_HEADER; MOST_LINES];
            let mut r = httparse::Request::new(&mut lines);
            Ok(match r.parse(bytes)? {
                httparse::Status::Partial => httparse::Status::Partial,
                httparse::Status::Complete(size) => {
                    let text = |v: Option<&str>| v.unwrap_or_default().to_owned();
                    let found = (text(r.method), text(r.path), lines_of(r.headers));
                    httparse::Status::Complete((size, found))
                }
            })
        };
        let Some(((method, url, headers), rest)) = read_head(&mut stream, vec![], parse)? else {
            return Ok(None);
        };
        stream.set_read_timeout(None)?;
        Ok(Some(Asked { method, url, headers, rest, stream }))
    }
    pub fn header(&self, name: &str) -> Option<&str> {
        header(&self.headers, name)
    }
    /// What was sent with the request. None when it is more than `most`.
    pub fn body(&mut self, most: usize) -> io::Result<Option<Vec<u8>>> {
        let size = self.header("content-length").and_then(|n| n.trim().parse().ok()).unwrap_or(0);
        if size > most {
            return Ok(None);
        }
        let mut all = std::mem::take(&mut self.rest);
        let left = size.saturating_sub(all.len()) as u64;
        (&mut self.stream).take(left).read_to_end(&mut all)?;
        all.truncate(size);
        if all.len() < size {
            return Err(io::ErrorKind::UnexpectedEof.into());
        }
        Ok(Some(all))
    }
    /// Sends the start of an answer. What follows ends with the connection.
    pub fn start(&mut self, code: u16, headers: &[(&str, &str)]) -> io::Result<()> {
        self.stream.write_all(head(code, headers.iter().copied()).as_bytes())
    }
    pub fn answer(&mut self, code: u16, headers: &[(&str, &str)], body: &[u8]) -> io::Result<()> {
        let size = body.len().to_string();
        let more = [("Content-Length", &*size)];
        let mut all = head(code, headers.iter().copied().chain(more)).into_bytes();
        if self.method != "HEAD" {
            all.extend(body);
        }
        self.stream.write_all(&all)
    }
    pub fn refuse(&mut self, code: u16) -> io::Result<()> {
        self.answer(code, &[], b"")
    }
}
pub fn head<'a>(code: u16, headers: impl Iterator<Item = (&'a str, &'a str)>) -> String {
    let why = match code {
        101 => "Switching Protocols",
        200 => "OK",
        204 => "No Content",
        206 => "Partial Content",
        302 => "Found",
        304 => "Not Modified",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        416 => "Range Not Satisfiable",
        502 => "Bad Gateway",
        _ => "Answer",
    };
    let mut all = format!("HTTP/1.1 {code} {why}\r\nConnection: close\r\n");
    for (name, value) in headers {
        // Nothing in a value can start another line.
        let value = value.replace(['\r', '\n'], " ");
        all += &format!("{name}: {value}\r\n");
    }
    all + "\r\n"
}

/// What another server says.
pub struct Said {
    pub code: u16,
    pub headers: Headers,
    pub rest: Vec<u8>,
}
impl Said {
    pub fn read(from: &mut TcpStream) -> io::Result<Self> {
        let mut early = vec![];
        loop {
            let parse = |bytes: &[u8]| {
                let mut lines = [httparse::EMPTY_HEADER; MOST_LINES];
                let mut r = httparse::Response::new(&mut lines);
                Ok(match r.parse(bytes)? {
                    httparse::Status::Partial => httparse::Status::Partial,
                    httparse::Status::Complete(size) => {
                        let found = (r.code.unwrap_or(502), lines_of(r.headers));
                        httparse::Status::Complete((size, found))
                    }
                })
            };
            let found = read_head(from, early, parse)?;
            let ((code, headers), rest) = found.ok_or(io::ErrorKind::UnexpectedEof)?;
            // Only a word in between, such as 100. The answer comes after it.
            if !(100..200).contains(&code) || code == 101 {
                return Ok(Said { code, headers, rest });
            }
            early = rest;
        }
    }
    pub fn header(&self, name: &str) -> Option<&str> {
        header(&self.headers, name)
    }
    /// All that follows, without the marks between its parts.
    pub fn body(&mut self, from: &mut TcpStream) -> io::Result<Vec<u8>> {
        let mut all = std::mem::take(&mut self.rest);
        if self.header("transfer-encoding").is_some_and(|v| v.to_lowercase().contains("chunked")) {
            return whole(all, from);
        }
        match self.header("content-length").and_then(|n| n.trim().parse::<u64>().ok()) {
            Some(size) => {
                _ = from.take(size.saturating_sub(all.len() as u64)).read_to_end(&mut all)?
            }
            None => _ = from.read_to_end(&mut all)?,
        }
        Ok(all)
    }
}
/// Puts the parts of a message together that was sent in pieces.
fn whole(mut left: Vec<u8>, from: &mut TcpStream) -> io::Result<Vec<u8>> {
    let mut all = vec![];
    let mut at = 0;
    loop {
        // The size of the next piece, its text, and the end of the line after it.
        let mut wanted = left.len() + 1;
        if let httparse::Status::Complete((start, size)) =
            httparse::parse_chunk_size(&left[at..]).map_err(|_| wrong("a piece without a size"))?
        {
            if size == 0 {
                return Ok(all);
            }
            let (start, size) = (at + start, size as usize);
            if left.len() >= start + size + 2 {
                all.extend(&left[start..start + size]);
                at = start + size + 2;
                continue;
            }
            wanted = start + size + 2;
        }
        left.drain(..at);
        wanted -= at;
        at = 0;
        let missing = wanted.saturating_sub(left.len()).max(8 << 10);
        let mut part = vec![0; missing];
        let n = from.read(&mut part)?;
        if n == 0 {
            return Err(io::ErrorKind::UnexpectedEof.into());
        }
        left.extend(&part[..n]);
    }
}
/// Passes on what comes, until one side has ended. Then the other one ends as well.
pub fn pass_on(mut from: &TcpStream, mut to: &TcpStream) {
    let _ = io::copy(&mut from, &mut to);
    let _ = to.shutdown(Shutdown::Both);
    let _ = from.shutdown(Shutdown::Both);
}

#[derive(Default)]
struct Open {
    closed: AtomicBool,
    all: Mutex<(u64, HashMap<u64, TcpStream>)>,
}
pub struct Server {
    /// `127.0.0.1:` and its port.
    pub address: String,
    open: Arc<Open>,
}
impl Server {
    pub fn start(
        handle: impl Fn(&mut Asked) -> io::Result<()> + Send + Sync + 'static,
    ) -> Res<Self> {
        let listener = TcpListener::bind(("127.0.0.1", 0))?;
        let address = listener.local_addr()?.to_string();
        let open = Arc::<Open>::default();
        let (own, here, handle) = (open.clone(), address.clone(), Arc::new(handle));
        let small = || thread::Builder::new().stack_size(512 << 10);
        small().spawn(move || {
            for stream in listener.incoming() {
                if own.closed.load(Ordering::Relaxed) {
                    return;
                }
                let Ok(stream) = stream else { continue };
                let (own, here, handle) = (own.clone(), here.clone(), handle.clone());
                let work = move || {
                    let Some(id) = own.enter(&stream) else { return };
                    if let Ok(Some(mut asked)) = Asked::read(stream) {
                        // Another website can point its name at this computer. It gets nothing.
                        let done = match asked.header("host") == Some(&here) {
                            true => handle(&mut asked),
                            false => asked.refuse(403),
                        };
                        // Nobody is there any more to hear of a problem.
                        let _ = done;
                        finish(&mut asked.stream);
                    }
                    own.all.lock().1.remove(&id);
                };
                let _ = small().spawn(work);
            }
        })?;
        Ok(Server { address, open })
    }
    pub fn url(&self) -> String {
        format!("http://{}", self.address)
    }
    pub fn close(&self) {
        self.open.closed.store(true, Ordering::Relaxed);
        for stream in self.open.all.lock().1.values() {
            let _ = stream.shutdown(Shutdown::Both);
        }
        // It waits for the next connection, and this is the last one.
        let _ = TcpStream::connect(&self.address);
    }
}
impl Drop for Server {
    fn drop(&mut self) {
        self.close();
    }
}
impl Open {
    fn enter(&self, stream: &TcpStream) -> Option<u64> {
        let own = stream.try_clone().ok()?;
        let mut all = self.all.lock();
        if self.closed.load(Ordering::Relaxed) {
            return None;
        }
        all.0 += 1;
        let id = all.0;
        all.1.insert(id, own);
        Some(id)
    }
}
/// Without this, the end of an answer can get lost when something of the request was not read.
fn finish(stream: &mut TcpStream) {
    let _ = stream.shutdown(Shutdown::Write);
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let mut part = [0; 4096];
    let mut left = 256;
    while left > 0 && stream.read(&mut part).is_ok_and(|n| n > 0) {
        left -= 1;
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn say(server: &Server, text: &str) -> String {
        let mut to = TcpStream::connect(&server.address).unwrap();
        to.write_all(text.replace("HOST", &server.address).as_bytes()).unwrap();
        let mut all = String::new();
        to.read_to_string(&mut all).unwrap();
        all
    }
    #[test]
    fn a_request_is_read_and_answered() {
        let server = Server::start(|asked| {
            let body = asked.body(10)?;
            let Some(body) = body else { return asked.refuse(413) };
            let said = format!("{} {} {}", asked.method, asked.url, body.len());
            asked.answer(200, &[("X-Own", "a\r\nb")], said.as_bytes())
        })
        .unwrap();
        let said = say(&server, "GET /a?b HTTP/1.1\r\nHost: HOST\r\n\r\n");
        assert!(said.starts_with("HTTP/1.1 200 OK\r\n") && said.ends_with("\r\n\r\nGET /a?b 0"));
        assert!(said.contains("X-Own: a  b\r\n"));
        let posted = "POST / HTTP/1.1\r\nhost: HOST\r\nContent-Length: 5\r\n\r\nhello";
        assert!(say(&server, posted).ends_with("POST / 5"));
        assert!(say(&server, &posted.replace("5", "50")).starts_with("HTTP/1.1 413"));
        assert!(say(&server, "HEAD / HTTP/1.1\r\nHost: HOST\r\n\r\n").ends_with("\r\n\r\n"));
        // Another website that points its name at this computer gets nothing.
        assert!(say(&server, "GET / HTTP/1.1\r\nHost: evil.example\r\n\r\n").contains(" 403 "));
        assert_eq!(say(&server, "nonsense\r\n\r\n"), "");
        server.close();
        assert!(TcpStream::connect(&server.address)
            .and_then(|mut to| to.read(&mut [0]))
            .map_or(true, |n| n == 0));
    }
    #[test]
    fn an_answer_in_pieces_is_put_together() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = listener.local_addr().unwrap();
        thread::spawn(move || {
            let answers = [
                "HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nhello\r\n1;x=y\r\n \r\n5\r\nworld\r\n0\r\n\r\n",
                "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nokmore",
                "HTTP/1.0 404 No\r\n\r\nuntil the end",
            ];
            for answer in answers {
                let mut to = listener.accept().unwrap().0;
                for part in answer.as_bytes().chunks(7) {
                    to.write_all(part).unwrap();
                    to.flush().unwrap();
                    thread::sleep(Duration::from_millis(1));
                }
            }
        });
        let next = || {
            let mut from = TcpStream::connect(at).unwrap();
            let mut said = Said::read(&mut from).unwrap();
            let body = said.body(&mut from).unwrap();
            (said.code, String::from_utf8(body).unwrap())
        };
        assert_eq!(next(), (200, "hello world".into()));
        let (code, text) = next();
        assert!(code == 200 && text.starts_with("ok"));
        assert_eq!(next(), (404, "until the end".into()));
    }
}
