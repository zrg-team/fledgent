//! The MCP server of a session that loads servers and skills on demand and keeps the tools of its
//! client. It has two tools: one looks something up, and one calls a server. Only the second one can
//! change something outside of Fledgent, so the client asks the user about that one alone.
//!
//! A member of a team has a third one for its notes, and a session that loads its servers in another way
//! has only that one.
//!
//! What a session may have is decided by `fledgent-app` with every question, not here.
use crate::kept::{Kept, Servers};
use fledgent_js as js;
use serde_json::{json, Map, Value};
use std::{
    collections::HashMap,
    io::{self, BufRead, Read, Write},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
};

const VERSIONS: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
/// Longer answers are cut off, because the client would do so in the middle of a value.
const MOST: usize = 96_000;
/// With this code, `fledgent-app` has allowed the question and says which server is to answer it here. What
/// a server says never comes with it.
const HERE: i32 = 4;
/// So much of what a tool is for stands in a list.
const BRIEF: usize = 300;

/// The session, as `fledgent-app` has started this program for it.
struct Session {
    app: String,
    /// What this program says about itself with every question.
    who: Vec<String>,
    env: Vec<(&'static str, String)>,
    servers: Servers,
    /// The names of its tools.
    tools: &'static [&'static str],
}
impl Session {
    fn of(args: &[String]) -> Option<Self> {
        let [app, root, id, client, options @ ..] = args else { return None };
        let own = ["_gateway", "--root", root, "--agent", id, "--client", client, "--keeps"];
        // What this program has is nothing that the app has to know.
        let has = |flag: &str| options.iter().any(|o| o == flag);
        let tools: &[&str] = match (has("--notes=only"), has("--notes")) {
            (true, _) => &["memory"],
            (_, true) => &["find", "call", "memory"],
            _ => &["find", "call"],
        };
        let passed = options.iter().filter(|o| !o.starts_with("--notes")).cloned();
        let who = own.into_iter().map(str::to_owned).chain(passed);
        let mut env = vec![
            ("FLEDGENT_SESSION_AGENT", id.clone()),
            ("FLEDGENT_SESSION_CLIENT", client.clone()),
        ];
        let member = options.iter().find_map(|o| o.strip_prefix("--member="));
        env.extend(member.map(|id| ("FLEDGENT_SESSION_MEMBER", id.to_owned())));
        let (app, who, servers) = (app.clone(), who.collect(), Servers::default());
        Some(Session { app, who, env, servers, tools })
    }
}
/// What works on a question.
#[derive(Default)]
enum Work {
    #[default]
    Nothing,
    App(Child),
    Server(Arc<Kept>, u64),
}
impl Work {
    fn stop(self) {
        match self {
            Work::Nothing => {}
            Work::App(mut child) => {
                let _ = child.kill();
                let _ = child.wait();
            }
            Work::Server(kept, n) => kept.cancel(n),
        }
    }
}
/// The questions that are not answered yet.
type Open = Mutex<HashMap<String, Work>>;
/// The answer of `fledgent-app`, or the server that has it.
enum Said {
    Text(String),
    Here(Value),
}

fn tools(names: &[&str]) -> Value {
    let name = |about: &str| json!({ "type": "string", "minLength": 1, "maxLength": 256, "description": about });
    let text = |about: &str| json!({ "type": "string", "description": about });
    let mut all = json!([
        {
            "name": "find",
            "description": "Look up MCP servers and skills that are loaded on demand. Without arguments it lists their names. With server it lists the tools of that server, with server and tool it shows what the tool needs, and with skill it shows the text of a skill.",
            "annotations": { "readOnlyHint": true, "destructiveHint": false, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "additionalProperties": false,
                "properties": {
                    "server": name("The name of a server from the list"),
                    "tool": name("The name of a tool of that server"),
                    "skill": name("The name of a skill from the list"),
                },
            },
        },
        {
            "name": "call",
            "description": "Call a tool of an MCP server that is loaded on demand. Look up what it needs with find first.",
            "annotations": { "readOnlyHint": false, "destructiveHint": true, "openWorldHint": true },
            "inputSchema": {
                "type": "object",
                "additionalProperties": false,
                "required": ["server", "tool"],
                "properties": {
                    "server": name("The name of the server"),
                    "tool": name("The name of its tool"),
                    "arguments": { "type": "object", "description": "What the tool needs" },
                },
            },
        },
        {
            "name": "memory",
            "description": "The notes that stay after this session. list shows all of them, find searches for words, read shows one, add writes a new one, change gives one another text, and remove takes one away. Earlier versions are kept for 30 days.",
            "annotations": { "readOnlyHint": false, "destructiveHint": false, "openWorldHint": false },
            "inputSchema": {
                "type": "object",
                "additionalProperties": false,
                "required": ["do"],
                "properties": {
                    "do": { "type": "string", "enum": NOTES },
                    "name": name("The name of a note, for read, change and remove"),
                    "words": name("What to look for, for find. Several words find more"),
                    "kind": { "type": "string", "enum": ["user", "feedback", "project", "reference"], "description": "For add" },
                    "title": name("A short title, for add"),
                    "text": text("One fact with its reason, for add and change. [[name]] leads to another note"),
                    "search": text("Other names that somebody may look for, in English and in the user's language, with commas between them"),
                },
            },
        }
    ]);
    let list = all.as_array_mut().expect("it is a list");
    list.retain(|tool| names.iter().any(|name| tool["name"] == *name));
    all
}
/// What a member can do with its notes.
const NOTES: [&str; 6] = ["list", "find", "read", "add", "change", "remove"];
/// The same question as a command. Whether the member may do that is decided there.
fn notes(args: &Map<String, Value>) -> Result<Vec<String>, String> {
    const KNOWN: [&str; 7] = ["do", "name", "words", "kind", "title", "text", "search"];
    if let Some(other) = args.keys().find(|key| !KNOWN.contains(&key.as_str())) {
        return Err(format!("memory has no argument {other}."));
    }
    let given = |key: &str| match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        // Some models fill in everything that they do not need.
        Some(Value::String(s)) if s.trim().is_empty() => Ok(None),
        Some(Value::String(s)) if !s.contains('\0') => Ok(Some(s.clone())),
        _ => Err(format!("{key} is a text.")),
    };
    let what = given("do")?.unwrap_or_default();
    let needed = |key: &str| given(key)?.ok_or_else(|| format!("{what} needs {key}."));
    let mut line = vec!["memory".to_owned()];
    match &*what {
        "list" => {}
        "find" => line.extend([what.clone(), needed("words")?]),
        "read" => line.push(needed("name")?),
        "remove" => line.extend([what.clone(), needed("name")?]),
        "add" => {
            line.extend([what.clone(), needed("kind")?, needed("title")?, needed("text")?]);
        }
        "change" => {
            line.extend([what.clone(), needed("name")?]);
            line.extend(given("text")?);
            if line.len() == 3 && given("search")?.is_none() {
                return Err("change needs text or search.".into());
            }
        }
        _ => return Err(format!("do is one of {}.", NOTES.join(", "))),
    }
    if let ("add" | "change", Some(search)) = (&*what, given("search")?) {
        line.extend(["--search".to_owned(), search]);
    }
    Ok(line)
}
/// What `fledgent-app` is asked for, or what is wrong with the arguments.
fn words(tool: &str, args: &Map<String, Value>) -> Result<Vec<Vec<String>>, String> {
    if tool == "memory" {
        return Ok(vec![notes(args)?]);
    }
    let known: &[&str] = match tool {
        "find" => &["server", "tool", "skill"],
        _ => &["server", "tool", "arguments"],
    };
    if let Some(other) = args.keys().find(|key| !known.contains(&key.as_str())) {
        return Err(format!("{tool} has no argument {other}."));
    }
    let text = |key: &str| match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) if !s.is_empty() && !s.contains('\0') => Ok(Some(s.as_str())),
        _ => Err(format!("{key} is a name.")),
    };
    let line = |all: &[&str]| all.iter().map(|word| word.to_string()).collect::<Vec<_>>();
    let (server, name) = (text("server")?, text("tool")?);
    if tool == "call" {
        let (Some(server), Some(name)) = (server, name) else {
            return Err("call needs a server and a tool.".into());
        };
        let body = match args.get("arguments") {
            None | Some(Value::Null) => "{}".to_owned(),
            Some(body @ Value::Object(_)) => body.to_string(),
            // Some models write the object as a text.
            Some(Value::String(text)) if text.trim_start().starts_with('{') => text.clone(),
            Some(_) => return Err("arguments is a JSON object.".into()),
        };
        return Ok(vec![line(&["mcp", "call", server, name, &body])]);
    }
    match (server, name, text("skill")?) {
        (None, None, Some(skill)) => Ok(vec![line(&["skill", skill])]),
        (Some(server), None, None) => Ok(vec![line(&["mcp", "tools", server])]),
        (Some(server), Some(name), None) => Ok(vec![line(&["mcp", "tools", server, name])]),
        (None, None, None) => Ok(vec![line(&["mcp"]), line(&["skills"])]),
        (None, Some(_), None) => Err("A tool belongs to a server, so name that too.".into()),
        _ => Err("Ask for a server or for a skill.".into()),
    }
}
/// Only the names and what they are for. The texts are read one by one.
fn overview(servers: &str, skills: &str) -> String {
    let servers = serde_json::from_str::<Value>(servers).unwrap_or(json!([]));
    let all = serde_json::from_str::<Value>(skills).unwrap_or_default();
    let of = |key: &str| all[key].as_array().cloned().unwrap_or_default();
    let brief = |s: Value| json!({ "name": s["name"], "description": s["description"] });
    let skills: Vec<Value> = of("skills").into_iter().chain(of("installed")).map(brief).collect();
    json!({ "servers": servers, "skills": skills }).to_string()
}
fn ask(session: &Session, open: &Open, id: &str, line: &[String]) -> Result<Said, String> {
    let gone = |_| "Fledgent could not be started.".to_owned();
    let mut command = Command::new(&session.app);
    command.args(&session.who).envs(session.env.iter().map(|(k, v)| (k, v)));
    command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    let mut child = command.spawn().map_err(gone)?;
    let (mut to, mut from) = (child.stdin.take(), child.stdout.take());
    let mut problems = child.stderr.take();
    match open.lock().expect("no thread panics with it").get_mut(id) {
        Some(place) => *place = Work::App(child),
        // The client does not want the answer any more.
        None => {
            let _ = child.kill();
            return Err("Cancelled.".into());
        }
    }
    let text: String = line.iter().map(|word| format!("{word}\0")).collect();
    if let Some(mut to) = to.take() {
        let _ = to.write_all(text.as_bytes());
    }
    let said = thread::spawn(move || {
        let mut text = vec![];
        let _ = problems.as_mut().map(|from| from.read_to_end(&mut text));
        text
    });
    let mut answer = vec![];
    let _ = from.as_mut().map(|from| from.read_to_end(&mut answer));
    let said = said.join().unwrap_or_default();
    let work = open.lock().expect("no thread panics with it").get_mut(id).map(std::mem::take);
    let Some(Work::App(mut child)) = work else { return Err("Cancelled.".into()) };
    let done = child.wait().map_err(gone)?;
    if done.code() == Some(HERE) {
        return serde_json::from_slice(&answer).map(Said::Here).map_err(|e| e.to_string());
    }
    let answer = String::from_utf8_lossy(&answer).trim_end().to_owned();
    if done.success() {
        return Ok(Said::Text(answer));
    }
    let said = String::from_utf8_lossy(&said).trim().to_owned();
    Err(if answer.is_empty() { said } else { answer })
}
/// Asks a server that stays open. `fledgent-app` has said how it starts, and that this session may ask it.
fn here(session: &Session, open: &Open, id: &str, said: &Value) -> Result<Value, String> {
    let text = |key: &str| said[key].as_str().unwrap_or_default();
    let line: Vec<String> = serde_json::from_value(said["run"].clone()).unwrap_or_default();
    let kept = session.servers.get(text("server"), text("key"), &line, &session.env)?;
    let asked = |n: u64| match open.lock().expect("no thread panics with it").get_mut(id) {
        Some(work) => {
            *work = Work::Server(kept.clone(), n);
            true
        }
        None => false,
    };
    if said["action"] == "call" {
        return kept.call(text("tool"), said["arguments"].clone(), &asked);
    }
    let brief = |tool: &Value| {
        let about = js::cut(tool["description"].as_str().unwrap_or_default(), BRIEF);
        json!({ "name": tool["name"], "description": about })
    };
    let all = kept.tools(&asked)?;
    let list: Vec<Value> = match said["tool"].as_str() {
        Some(name) => all.into_iter().filter(|tool| tool["name"] == name).collect(),
        None => all.iter().map(brief).collect(),
    };
    Ok(words_of(&Value::from(list).to_string(), false))
}
/// A text as the answer of a tool.
fn words_of(text: &str, failed: bool) -> Value {
    json!({ "isError": failed, "content": [{ "type": "text", "text": text }] })
}
/// What a client gets of an answer: its parts as they are, but no text without an end.
fn fitting(mut result: Value) -> Value {
    let mut content = match result["content"].take() {
        Value::Array(parts) => parts,
        _ => vec![],
    };
    let shown = &result["structuredContent"];
    if content.is_empty() && !shown.is_null() {
        content.push(json!({ "type": "text", "text": shown.to_string() }));
    }
    let mut room = MOST;
    for part in content.iter_mut().filter(|part| part["type"] == "text") {
        let text = part["text"].as_str().unwrap_or_default();
        let (short, size) = (js::cut(text, room), js::length(text));
        room -= js::length(short);
        if size > js::length(short) {
            part["text"] = format!("{short}\n(The rest is too long.)").into();
        }
    }
    json!({ "isError": result["isError"] == true, "content": content })
}
fn run(session: &Session, open: &Open, id: &str, params: &Value) -> Value {
    let tool = params["name"].as_str().unwrap_or_default();
    let args = params["arguments"].as_object().cloned().unwrap_or_default();
    let done = words(tool, &args).and_then(|lines| {
        let mut texts = vec![];
        for line in &lines {
            match ask(session, open, id, line)? {
                Said::Text(text) => texts.push(text),
                Said::Here(said) => return here(session, open, id, &said),
            }
        }
        let text = if texts.len() == 2 { overview(&texts[0], &texts[1]) } else { texts.remove(0) };
        Ok(words_of(&text, false))
    });
    fitting(done.unwrap_or_else(|why| words_of(&why, true)))
}
/// The answer to a question that needs no other program.
fn known(session: &Session, method: &str, params: &Value) -> Option<Value> {
    Some(match method {
        "initialize" => {
            let asked = params["protocolVersion"].as_str().unwrap_or_default();
            let version = VERSIONS.iter().find(|v| **v == asked).unwrap_or(&VERSIONS[0]);
            json!({
                "protocolVersion": version,
                "capabilities": { "tools": {} },
                "serverInfo": { "name": "fledgent_tools", "version": env!("CARGO_PKG_VERSION") },
            })
        }
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools(session.tools) }),
        _ => return None,
    })
}
/// Until the client closes its end.
fn relay(session: &Arc<Session>, from: impl BufRead, to: Box<dyn Write + Send>) {
    let (open, out) = (Arc::new(Open::default()), Arc::new(Mutex::new(to)));
    let put = |out: &Mutex<Box<dyn Write + Send>>, id: &Value, key: &str, body: Value| {
        let answer = json!({ "jsonrpc": "2.0", "id": id, key: body });
        let mut out = out.lock().expect("no thread panics with it");
        let _ = writeln!(out, "{answer}").and_then(|()| out.flush());
    };
    let end = |id: &str| {
        let work = open.lock().expect("no thread panics with it").remove(id);
        work.unwrap_or_default().stop();
    };
    for line in from.lines() {
        let Ok(line) = line else { break };
        let Ok(message) = serde_json::from_str::<Value>(&line) else { continue };
        let (method, id) = (message["method"].as_str().unwrap_or_default(), message["id"].clone());
        if method == "notifications/cancelled" {
            end(&message["params"]["requestId"].to_string());
        }
        if id.is_null() || method.is_empty() {
            continue;
        }
        if let Some(result) = known(session, method, &message["params"]) {
            put(&out, &id, "result", result);
            continue;
        }
        let known = session.tools.iter().any(|name| message["params"]["name"] == *name);
        if method != "tools/call" || !known {
            put(&out, &id, "error", json!({ "code": -32601, "message": "Invalid request" }));
            continue;
        }
        let name = id.to_string();
        open.lock().expect("no thread panics with it").insert(name.clone(), Work::Nothing);
        // A call can take minutes, so the next one does not wait for it.
        let (session, open, out) = (session.clone(), open.clone(), out.clone());
        thread::spawn(move || {
            let result = run(&session, &open, &name, &message["params"]);
            if open.lock().expect("no thread panics with it").remove(&name).is_some() {
                put(&out, &id, "result", result);
            }
        });
    }
    let left: Vec<String> =
        open.lock().expect("no thread panics with it").keys().cloned().collect();
    left.iter().for_each(|id| end(id));
    session.servers.end();
}
pub fn serve(args: &[String]) -> js::Result<()> {
    let session = Session::of(args).ok_or(js::Wrong)?;
    relay(&Arc::new(session), io::stdin().lock(), Box::new(io::stdout()));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn asked(tool: &str, args: Value) -> Result<Vec<Vec<String>>, String> {
        words(tool, args.as_object().unwrap())
    }
    #[test]
    fn each_question_is_one_for_the_app() {
        let one = |tool, args| asked(tool, args).unwrap().remove(0).join(" ");
        assert_eq!(one("find", json!({ "server": "docs" })), "mcp tools docs");
        assert_eq!(one("find", json!({ "server": "docs", "tool": "read" })), "mcp tools docs read");
        assert_eq!(one("find", json!({ "skill": "alpha" })), "skill alpha");
        assert_eq!(asked("find", json!({})).unwrap().len(), 2);
        let call = json!({ "server": "docs", "tool": "read", "arguments": { "page": 1 } });
        assert_eq!(one("call", call), r#"mcp call docs read {"page":1}"#);
        assert_eq!(one("call", json!({ "server": "d", "tool": "t" })), "mcp call d t {}");
    }
    #[test]
    fn wrong_arguments_are_explained() {
        for (tool, args) in [
            ("find", json!({ "tool": "read" })),
            ("find", json!({ "server": "docs", "skill": "alpha" })),
            ("find", json!({ "server": 5 })),
            ("find", json!({ "server": "a\0b" })),
            // Only call can change something, and the user is asked about that one.
            ("find", json!({ "server": "docs", "tool": "read", "arguments": {} })),
            ("call", json!({ "server": "docs" })),
            ("call", json!({ "server": "docs", "tool": "read", "arguments": [1] })),
        ] {
            assert!(asked(tool, args.clone()).is_err(), "{tool} {args}");
        }
    }
    #[test]
    fn a_member_works_with_its_notes() {
        let one = |args| asked("memory", args).map(|mut all| all.remove(0));
        assert_eq!(one(json!({ "do": "list", "name": "" })).unwrap(), ["memory"]);
        let found = one(json!({ "do": "find", "words": "short reviews" })).unwrap();
        assert_eq!(found, ["memory", "find", "short reviews"]);
        assert_eq!(one(json!({ "do": "read", "name": "own/a" })).unwrap(), ["memory", "own/a"]);
        let note = json!({ "do": "add", "kind": "user", "title": "A b", "text": "C\nd", "search": "e, f" });
        let said = one(note).unwrap();
        assert_eq!(said, ["memory", "add", "user", "A b", "C\nd", "--search", "e, f"]);
        let words = one(json!({ "do": "change", "name": "a", "search": "e" })).unwrap();
        assert_eq!(words, ["memory", "change", "a", "--search", "e"]);
        for wrong in [
            json!({}),
            json!({ "do": "share", "name": "a" }),
            json!({ "do": "add", "kind": "user", "text": "No title" }),
            json!({ "do": "change", "name": "a" }),
            json!({ "do": "read", "name": 5 }),
            json!({ "do": "list", "member": "m-2" }),
        ] {
            assert!(one(wrong.clone()).is_err(), "{wrong}");
        }
        // Each session has the tools that it was started with.
        let of = |flags: &[&str]| {
            let args = ["app", "/p", "ra-1", "codex", "--member=m-1"].iter().chain(flags);
            let s = Session::of(&args.map(|a| a.to_string()).collect::<Vec<_>>()).unwrap();
            assert!(!s.who.join(" ").contains("--notes"));
            let all = tools(s.tools);
            let names = all.as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap());
            names.collect::<Vec<_>>().join(" ")
        };
        assert_eq!(of(&[]), "find call");
        assert_eq!(of(&["--notes"]), "find call memory");
        assert_eq!(of(&["--notes=only"]), "memory");
    }
    #[test]
    fn the_list_leaves_out_the_texts() {
        let skills = json!({
            "skills": [{ "name": "own", "description": "A", "body": "long" }],
            "installed": [{ "name": "alpha", "description": "B" }],
        });
        let list: Value =
            serde_json::from_str(&overview(r#"["docs"]"#, &skills.to_string())).unwrap();
        assert_eq!(
            list,
            json!({ "servers": ["docs"], "skills": [
            { "name": "own", "description": "A" }, { "name": "alpha", "description": "B" }
        ] })
        );
    }
    #[test]
    fn a_session_says_who_it_is() {
        let args = ["app", "/p", "ra-1", "codex", "--on-demand=all", "--member=m-1"];
        let s = Session::of(&args.map(str::to_owned)).unwrap();
        let who =
            "_gateway --root /p --agent ra-1 --client codex --keeps --on-demand=all --member=m-1";
        assert_eq!(s.who.join(" "), who);
        assert_eq!(s.env.last().unwrap(), &("FLEDGENT_SESSION_MEMBER", "m-1".to_owned()));
        assert!(Session::of(&["app".to_owned()]).is_none());
    }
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
    #[test]
    fn a_client_hears_what_there_is_and_what_is_wrong() {
        let args = ["no-such-program", "/p", "ra-1", "codex"].map(str::to_owned);
        let session = Arc::new(Session::of(&args).unwrap());
        let (to, from) = std::sync::mpsc::channel();
        let lines = [
            json!({ "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-03-26" } }),
            json!({ "method": "notifications/initialized" }),
            json!({ "id": 2, "method": "tools/list" }),
            json!({ "id": 3, "method": "tools/call", "params": { "name": "other" } }),
        ];
        let text: String = lines.iter().map(|line| format!("{line}\n")).collect();
        relay(&session, text.as_bytes(), Box::new(Pipe(to)));
        let said: String = from.iter().collect();
        let all: Vec<Value> = said.lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        assert_eq!(all[0]["result"]["protocolVersion"], "2025-03-26");
        let names: Vec<_> =
            all[1]["result"]["tools"].as_array().unwrap().iter().map(|t| &t["name"]).collect();
        assert_eq!(names, ["find", "call"]);
        assert_eq!(all[2]["error"]["code"], -32601);
        let open = Open::default();
        open.lock().unwrap().insert("4".into(), Work::Nothing);
        let lost =
            run(&session, &open, "4", &json!({ "name": "find", "arguments": { "skill": "a" } }));
        assert_eq!(lost["isError"], true);
    }
}
