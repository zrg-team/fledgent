//! Passes on the calls for an MCP server on the web. The client of a session starts this like a
//! server on the computer, so the address and its keys stay out of the client, its command line and
//! the commands that it runs.
use fledgent_js as js;
use serde_json::{json, Value};
use std::{
    io::{self, BufRead, BufReader, Read, Write},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

/// Where the server is, with its headers. Only this program gets the variable.
const TARGET: &str = "FLEDGENT_REMOTE";
/// The largest message that it passes on.
const LIMIT: u64 = 64 << 20;

/// What the server said when the session began.
#[derive(Default, Clone)]
struct Session {
    id: Option<String>,
    version: Option<String>,
}
struct Remote {
    agent: ureq::Agent,
    url: Mutex<String>,
    headers: Vec<(String, String)>,
    session: Mutex<Session>,
    out: Mutex<Box<dyn Write + Send>>,
}
/// What an error may say. The address can have a key in it, so it is not named.
type Said<T> = Result<T, String>;

impl Remote {
    fn new(target: &Value, out: Box<dyn Write + Send>) -> Option<Self> {
        let config = ureq::Agent::config_builder()
            .timeout_connect(Some(Duration::from_secs(30)))
            .http_status_as_error(false)
            // Only this server may get the keys.
            .max_redirects(0)
            .max_redirects_will_error(false)
            .user_agent("fledgent")
            .build();
        let headers = target["headers"].as_object().into_iter().flatten();
        Some(Remote {
            agent: config.into(),
            url: Mutex::new(target["url"].as_str()?.to_owned()),
            headers: headers.filter_map(|(k, v)| Some((k.clone(), v.as_str()?.into()))).collect(),
            session: Mutex::default(),
            out: Mutex::new(out),
        })
    }
    fn put(&self, message: &str) {
        // In JSON a line can only end between two parts, and never inside of a text.
        let line = message.replace(['\r', '\n'], " ");
        let mut out = self.out.lock().expect("no thread panics with it");
        let _ = out.write_all(line.trim().as_bytes()).and_then(|()| out.write_all(b"\n"));
        let _ = out.flush();
    }
    /// One answer. Some servers put several into a list.
    fn pass(&self, text: &str, begins: bool) {
        match serde_json::from_str(text) {
            Ok(Value::Array(all)) => all.iter().for_each(|one| self.put(&one.to_string())),
            Ok(one) => {
                if let Some(version) = one["result"]["protocolVersion"].as_str().filter(|_| begins)
                {
                    self.session.lock().expect("no thread panics with it").version =
                        Some(version.to_owned());
                }
                self.put(text);
            }
            // The client would take it for an answer that it does not understand.
            Err(_) => {}
        }
    }
    fn post(&self, line: &str) -> Said<ureq::http::Response<ureq::Body>> {
        let gone = |_| "The server could not be reached.".to_owned();
        // A server can send a client on to another path, but not to another server.
        for _ in 0..3 {
            let url = self.url.lock().expect("no thread panics with it").clone();
            let known = self.session.lock().expect("no thread panics with it").clone();
            let mut ask = self.agent.post(&url).content_type("application/json");
            for (name, value) in &self.headers {
                ask = ask.header(name, value);
            }
            ask = ask.header("Accept", "application/json, text/event-stream");
            for (name, value) in
                [("MCP-Session-Id", known.id), ("MCP-Protocol-Version", known.version)]
            {
                if let Some(value) = value {
                    ask = ask.header(name, value);
                }
            }
            let answer = ask.send(line).map_err(gone)?;
            let status = answer.status().as_u16();
            if (200..300).contains(&status) {
                return Ok(answer);
            }
            let to = answer.headers().get("location").and_then(|v| v.to_str().ok());
            let near = || {
                let from = url::Url::parse(&url).ok()?;
                let next = from.join(to?).ok()?;
                (next.origin() == from.origin()).then(|| next.to_string())
            };
            match near().filter(|_| matches!(status, 307 | 308)) {
                Some(next) => *self.url.lock().expect("no thread panics with it") = next,
                None => return Err(format!("The server answered with HTTP {status}.")),
            }
        }
        Err("The server only sends its clients to another address.".into())
    }
    /// Sends one message of the client, and passes on everything that comes back for it.
    fn send(&self, line: &str, begins: bool) -> Said<()> {
        let mut answer = self.post(line)?;
        let header = |name: &str| {
            answer.headers().get(name).and_then(|v| v.to_str().ok()).map(str::to_owned)
        };
        if let Some(id) = header("mcp-session-id") {
            self.session.lock().expect("no thread panics with it").id = Some(id);
        }
        let events = header("content-type").is_some_and(|t| t.starts_with("text/event-stream"));
        let broken = |_| "The answer of the server ended too early.".to_owned();
        let mut body = answer.body_mut().with_config().limit(LIMIT).reader();
        if !events {
            let mut text = String::new();
            body.read_to_string(&mut text).map_err(broken)?;
            self.pass(&text, begins);
            return Ok(());
        }
        let mut data = String::new();
        for line in BufReader::new(body).lines() {
            let line = line.map_err(broken)?;
            if let Some(more) = line.strip_prefix("data:") {
                data += more.strip_prefix(' ').unwrap_or(more);
                data.push('\n');
            } else if line.is_empty() && !data.is_empty() {
                self.pass(&std::mem::take(&mut data), begins);
            }
        }
        Ok(())
    }
    /// The same, and the client hears of a problem in place of an answer.
    fn ask(&self, line: &str, message: &Value) {
        let begins = message["method"] == "initialize";
        let Err(problem) = self.send(line, begins) else { return };
        if message["method"].is_string() && !message["id"].is_null() {
            let error = json!({ "code": -32000, "message": problem });
            self.put(&json!({ "jsonrpc": "2.0", "id": message["id"], "error": error }).to_string());
        }
    }
    fn end(&self) {
        let known = self.session.lock().expect("no thread panics with it").clone();
        let Some(id) = known.id else { return };
        let url = self.url.lock().expect("no thread panics with it").clone();
        let mut ask = self.agent.delete(&url).header("MCP-Session-Id", id);
        for (name, value) in &self.headers {
            ask = ask.header(name, value);
        }
        // A server that does not answer any more must not keep this program.
        let _ = ask.config().timeout_global(Some(Duration::from_secs(3))).build().call();
    }
}
/// Until the client closes its end.
fn relay(remote: &Arc<Remote>, from: impl BufRead) {
    for line in from.lines() {
        let Ok(line) = line else { break };
        let Ok(message) = serde_json::from_str::<Value>(&line) else { continue };
        // Everything after the first message needs what comes back for it, and what is no question
        // stays in its order. A question can take minutes, so the next ones do not wait for it.
        let question = message["method"].is_string() && !message["id"].is_null();
        if !question || message["method"] == "initialize" {
            remote.ask(&line, &message);
            continue;
        }
        let remote = remote.clone();
        thread::spawn(move || remote.ask(&line, &message));
    }
    remote.end();
}
pub fn serve() -> js::Result<()> {
    let target = std::env::var(TARGET).ok().and_then(|text| serde_json::from_str(&text).ok());
    let remote = Remote::new(&target.ok_or(js::Wrong)?, Box::new(io::stdout())).ok_or(js::Wrong)?;
    relay(&Arc::new(remote), io::stdin().lock());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        net::{TcpListener, TcpStream},
        sync::mpsc::{channel, Receiver},
    };
    /// Everything that is written goes to the test.
    struct Pipe(std::sync::mpsc::Sender<String>);
    impl Write for Pipe {
        fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
            let _ = self.0.send(String::from_utf8_lossy(bytes).into_owned());
            Ok(bytes.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }
    /// One request: its first line with its headers in small letters, and its body.
    fn request(socket: &mut TcpStream) -> Option<(String, String)> {
        let mut read = BufReader::new(socket.try_clone().unwrap());
        let mut head = String::new();
        loop {
            let mut line = String::new();
            if read.read_line(&mut line).ok()? == 0 {
                return None;
            }
            if line == "\r\n" {
                break;
            }
            head += &line.to_lowercase();
        }
        let size = head.lines().find_map(|l| l.strip_prefix("content-length: ")?.parse().ok());
        let mut body = vec![0; size.unwrap_or(0)];
        read.read_exact(&mut body).ok()?;
        Some((head, String::from_utf8(body).unwrap()))
    }
    /// A server that answers like this. The test gets every request.
    fn site(answer: fn(&str, &str) -> String) -> (String, Receiver<(String, String)>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/mcp?key=s3cret", listener.local_addr().unwrap());
        let (heard, all) = channel();
        thread::spawn(move || {
            for socket in listener.incoming() {
                let (mut socket, heard) = (socket.unwrap(), heard.clone());
                thread::spawn(move || {
                    while let Some((head, body)) = request(&mut socket) {
                        let text = answer(&head, &body);
                        let _ = heard.send((head, body));
                        if socket.write_all(text.as_bytes()).is_err() {
                            return;
                        }
                    }
                });
            }
        });
        (url, all)
    }
    fn http(status: &str, headers: &str, body: &str) -> String {
        format!("HTTP/1.1 {status}\r\n{headers}content-length: {}\r\n\r\n{body}", body.len())
    }
    /// What the client reads after it has written these lines. The lines come back as well.
    fn talk(url: &str, lines: &[Value], answers: usize) -> Vec<Value> {
        let target = json!({ "url": url, "headers": { "Authorization": "Bearer t-1" } });
        let (to, from) = channel();
        let remote = Arc::new(Remote::new(&target, Box::new(Pipe(to))).unwrap());
        for line in lines {
            relay_one(&remote, line);
        }
        let mut text = String::new();
        while text.matches('\n').count() < answers {
            text += &from.recv_timeout(Duration::from_secs(20)).expect("an answer");
        }
        remote.end();
        text.lines().map(|line| serde_json::from_str(line).unwrap()).collect()
    }
    fn relay_one(remote: &Arc<Remote>, line: &Value) {
        remote.ask(&line.to_string(), line);
    }
    #[test]
    fn a_session_with_a_server_on_the_web() {
        let (url, heard) = site(|head, body| {
            let event = "content-type: text/event-stream\r\n";
            if head.starts_with("delete") {
                return http("200 OK", "", "");
            }
            if body.contains("\"initialize\"") {
                let answer = "{\n \"id\": 1,\n \"result\": {\"protocolVersion\": \"2025-06-18\"}}";
                let own = "mcp-session-id: s-1\r\ncontent-type: application/json\r\n";
                return http("200 OK", own, answer);
            }
            if body.contains("initialized") {
                return http("202 Accepted", "", "");
            }
            let two = ": hello\n\nevent: message\ndata: {\"method\":\"notifications/progress\"}\n\ndata: {\"id\":2,\ndata: \"result\":{}}\n\n";
            http("200 OK", event, two)
        });
        let said = talk(
            &url,
            &[
                json!({ "id": 1, "method": "initialize" }),
                json!({ "method": "notifications/initialized" }),
                json!({ "id": 2, "method": "tools/call" }),
            ],
            3,
        );
        assert_eq!(said[0]["result"]["protocolVersion"], "2025-06-18");
        assert_eq!(said[1]["method"], "notifications/progress");
        assert_eq!(said[2], json!({ "id": 2, "result": {} }));
        let all: Vec<_> = heard.try_iter().map(|(head, _)| head).collect();
        assert_eq!(all.len(), 4);
        assert!(all[0].starts_with("post /mcp?key=s3cret") && !all[0].contains("mcp-session-id"));
        for head in &all {
            assert!(head.contains("authorization: bearer t-1"), "{head}");
        }
        for head in &all[1..] {
            assert!(head.contains("mcp-session-id: s-1"), "{head}");
        }
        assert!(all[2].contains("mcp-protocol-version: 2025-06-18"));
        assert!(all[3].starts_with("delete"));
    }
    #[test]
    fn a_problem_is_an_answer_without_the_address() {
        let (url, _heard) = site(|_, _| http("401 Unauthorized", "", "no"));
        let said = talk(&url, &[json!({ "id": "a", "method": "tools/list" })], 1);
        assert_eq!(said[0]["id"], "a");
        assert_eq!(said[0]["error"]["message"], "The server answered with HTTP 401.");
        // Nobody is there.
        let free = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        let url = format!("http://{free}/?key=s3cret");
        let said = talk(&url, &[json!({ "id": 5, "method": "tools/list" })], 1);
        assert_eq!(said[0]["error"]["message"], "The server could not be reached.");
    }
    #[test]
    fn keys_do_not_go_to_another_server() {
        let (url, heard) = site(|head, _| {
            if head.starts_with("post /mcp?") {
                return http("307 Temporary Redirect", "location: /mcp/\r\n", "");
            }
            http("200 OK", "content-type: application/json\r\n", r#"{"id":1,"result":{}}"#)
        });
        let said = talk(&url, &[json!({ "id": 1, "method": "ping" })], 1);
        assert_eq!(said[0]["result"], json!({}));
        assert_eq!(heard.try_iter().count(), 2);
        let (url, _heard) = site(|_, _| {
            http("307 Temporary Redirect", "location: https://example.com/mcp\r\n", "")
        });
        let said = talk(&url, &[json!({ "id": 1, "method": "ping" })], 1);
        assert_eq!(said[0]["error"]["message"], "The server answered with HTTP 307.");
    }
    #[test]
    fn a_long_call_does_not_hold_up_the_next_one() {
        let (url, _heard) = site(|_, body| {
            let slow = body.contains("slow");
            if slow {
                thread::sleep(Duration::from_millis(1500));
            }
            let text = json!({ "id": if slow { 1 } else { 2 }, "result": {} }).to_string();
            http("200 OK", "content-type: application/json\r\n", &text)
        });
        let (to, from) = channel();
        let remote = Remote::new(&json!({ "url": url }), Box::new(Pipe(to))).unwrap();
        let lines = "{\"id\":1,\"method\":\"slow\"}\nno json\n{\"id\":2,\"method\":\"fast\"}\n";
        relay(&Arc::new(remote), lines.as_bytes());
        let first = from.recv_timeout(Duration::from_secs(20)).unwrap();
        assert!(first.contains("\"id\":2"), "{first}");
    }
}
