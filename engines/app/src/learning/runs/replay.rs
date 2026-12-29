//! One question to a signed-in client, on the user's own subscription. No API key is involved. Only
//! after the user agreed: one fresh context for each prompt, never a live session of a project.
use crate::{
    clients::{
        profile::python,
        start::{executable, shares_server},
    },
    fault,
    fault::Res,
    history::receipt,
    home::{random, World},
    learning::engine,
    paths::{join, real},
    programs::{run, Job, Said, Stop},
    types::{Agent, Client},
};
use fledgent_js as js;
use serde_json::{json, Value};
use std::{fs, time::Duration};

const ASKER: &str = "fledgent-ask";
/// So much of what a client says about a problem is kept.
const MOST_WORDS: usize = 2000;
/// Settings for one question to version 2 of OpenCode: an agent without any tool, server or skill.
fn opencode_settings() -> String {
    let none = json!({ "*": "deny" });
    let off = |action: &str| json!({ "action": action, "resource": "*", "effect": "deny" });
    let policies = ["mcp.use", "skill.use", "plugin.use"].map(off);
    js::text(&json!({
        "snapshot": false,
        "policies": policies,
        "permission": none,
        "agent": { ASKER: { "mode": "primary", "prompt": "Answer the request.", "permission": none } }
    }))
}
/// The answer in the events of `opencode run --format json`, one on each line.
fn opencode_answer(events: &str) -> Option<String> {
    let mut all = String::new();
    for line in js::trim(events).split('\n') {
        let event = js::parse(line).ok()?;
        if event["type"] == "text" {
            all += event["part"]["text"].as_str().unwrap_or_default();
        }
    }
    Some(all)
}
/// What a client said instead of an answer: the last message of its events, or its plain words.
fn excuse(said: &Said) -> String {
    let of = |line: &str| {
        let event = js::parse(line).ok()?;
        let error = &event["error"];
        let all = [&error["data"]["message"], &error["message"], error];
        let mut all = all.into_iter().chain([&event["message"], &event["result"]]);
        all.find_map(|words| words.as_str().filter(|words| !js::trim(words).is_empty()))
            .map(str::to_owned)
    };
    let plain = || match js::trim(&said.errors) {
        "" => said.out.clone(),
        errors => errors.to_owned(),
    };
    let words = said.out.lines().rev().find_map(of).unwrap_or_else(plain);
    // Colors, titles and links of a terminal.
    let codes = js::pattern!(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?|.)");
    let words = codes.replace_all(&words, "");
    let words = js::trim(&words);
    let from = words.char_indices().rev().nth(MOST_WORDS - 1).map_or(0, |(at, _)| at);
    words[from..].to_owned()
}
/// An empty folder that is gone afterwards.
struct Room(String);
impl Room {
    fn new(world: &World) -> Res<Self> {
        let dir = join(&[&world.temp(), &format!("ra-replay-{}", random(6))]);
        fs::create_dir_all(&dir)?;
        Ok(Room(real(&dir)?))
    }
}
impl Drop for Room {
    fn drop(&mut self) {
        // A program that has just ended can hold it for a moment.
        for _ in 0..5 {
            if fs::remove_dir_all(&self.0).is_ok() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}
const CLAUDE: [&str; 9] = [
    "-p",
    "--safe-mode",
    "--no-session-persistence",
    "--disable-slash-commands",
    "--tools",
    "",
    "--strict-mcp-config",
    "--output-format",
    "json",
];
const CODEX: [&str; 13] = [
    "exec",
    "--json",
    "--ephemeral",
    "--skip-git-repo-check",
    "--ignore-user-config",
    "--ignore-rules",
    "--sandbox",
    "read-only",
    "--disable",
    "shell_tool",
    "-c",
    "web_search=\"disabled\"",
    "-",
];
const OPENCODE: [&str; 9] = [
    "run",
    "--standalone",
    "--agent",
    ASKER,
    "--format",
    "json",
    "--archived",
    "--title",
    "Fledgent",
];
/// Whom a question counts for, and where it is.
#[derive(Clone, Copy)]
pub struct Who<'a> {
    pub id: &'a str,
    pub root: &'a str,
}
impl<'a> From<&'a Agent> for Who<'a> {
    fn from(a: &'a Agent) -> Self {
        Who { id: &a.id, root: &a.root }
    }
}
pub struct Bounds<'a> {
    /// The longest answer that is fine.
    pub most: usize,
    /// How long it may take.
    pub wait: Duration,
    /// Each of these ends the question early.
    pub stops: &'a [&'a Stop],
    /// Gets the number of the client as soon as it runs.
    pub started: &'a dyn Fn(u32),
    /// Gets what the client itself said when that is no answer.
    pub refused: &'a dyn Fn(String),
}
/// Only `Run::ask` may call this, because nobody would see the question otherwise.
pub fn replay(world: &World, a: Who, client: Client, prompt: &str, bounds: &Bounds) -> Res<String> {
    let mut line = executable(world, a.root, client, a.root)?;
    let room = Room::new(world)?;
    let second = client == Client::Opencode && shares_server(&line, &room.0);
    let mut input = prompt.to_owned();
    let mut env = None;
    let mut add = |more: &[&str]| line.extend(more.iter().map(|a| a.to_string()));
    match client {
        Client::Claude => add(&CLAUDE),
        Client::Codex => add(&CODEX),
        Client::Opencode if second => {
            add(&OPENCODE);
            let mut vars: Vec<(String, String)> =
                world.vars().map(|(k, v)| (k.to_owned(), v.to_owned())).collect();
            vars.retain(|(k, _)| {
                k != "OPENCODE_CONFIG_CONTENT" && k != "OPENCODE_DISABLE_CLAUDE_CODE"
            });
            vars.push(("OPENCODE_CONFIG_CONTENT".into(), opencode_settings()));
            // The personal instructions of the user would change the answers.
            vars.push(("OPENCODE_DISABLE_CLAUDE_CODE".into(), "1".into()));
            env = Some(vars);
        }
        Client::Opencode if line.len() > 1 => return Err(fault!("opencodeNativeRequired")),
        Client::Opencode => {
            input = js::text(&json!({ "mode": "opencode", "exe": line[0], "prompt": prompt }));
            line = [vec![python(world, a.root)?], engine::arguments(world)].concat();
        }
    }
    let mut job = Job::new(&line[0], &line[1..], bounds.wait);
    (job.dir, job.env, job.input) = (Some(&*room.0), env, input.as_bytes());
    (job.most, job.stops, job.started) = (1 << 21, bounds.stops, Some(bounds.started));
    let said = run(job).unwrap_or_default();
    if !said.ok() || js::trim(&said.out).is_empty() {
        (bounds.refused)(excuse(&said));
        return Err(fault!("clientNoReply", client = client.name()));
    }
    // OpenCode always keeps a log, so its usage is counted from there.
    let text = match client {
        Client::Opencode if second => opencode_answer(&said.out),
        Client::Opencode => {
            js::parse(&said.out)?.get("answer").and_then(Value::as_str).map(str::to_owned)
        }
        _ => receipt(world, &world.data, a.id, client, &said.out)?
            .map(|text| js::trim(&text).to_owned()),
    };
    let text = text.filter(|text| !js::trim(text).is_empty());
    match text {
        Some(text) if js::length(&text) <= bounds.most => Ok(text),
        text => {
            (bounds.refused)(text.unwrap_or_else(|| excuse(&said)));
            Err(fault!("clientReplyInvalid", client = client.name()))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        agent::create,
        testing::{stand_in, world, Desk},
    };
    fn bounds(most: usize) -> Bounds<'static> {
        let wait = Duration::from_secs(60);
        Bounds { most, wait, stops: &[], started: &|_| (), refused: &|_| () }
    }
    #[test]
    fn events_give_one_answer() {
        let events = "{\"type\":\"start\"}\n{\"type\":\"text\",\"part\":{\"text\":\"a\"}}\n{\"type\":\"text\",\"part\":{\"text\":\"b\"}}\n";
        assert_eq!(opencode_answer(events).as_deref(), Some("ab"));
        assert_eq!(opencode_answer("no json"), None);
    }
    #[test]
    fn a_client_says_itself_why_there_is_no_answer() {
        let of = |out: &str, errors: &str| {
            excuse(&Said { code: Some(1), out: out.into(), errors: errors.into() })
        };
        // The last one counts, however a client puts it.
        let claude = r#"{"type":"result","is_error":true,"result":"Not logged in"}"#;
        let codex = r#"{"type":"error","message":"retry"}
{"type":"turn.failed","error":{"message":"No quota"}}
[1]
3"#;
        let opencode = r#"{"type":"error","error":{"name":"X","data":{"message":"Wrong model"}}}"#;
        assert_eq!(of(claude, "noise"), "Not logged in");
        assert_eq!(of(codex, "noise"), "No quota");
        assert_eq!(of(&format!("{codex}\n{opencode}\n"), ""), "Wrong model");
        // Without events these are its plain words.
        let link = "\x1b]8;;https://a.b\x07login\x1b]8;;\x1b\\";
        assert_eq!(of("out", &format!("\x1b[1;31mPlease \x1b[0m{link}\n")), "Please login");
        assert_eq!((of(" out \n", " "), of("{}", "")), ("out".into(), "{}".into()));
        let long = of("", &format!("a{}", "ầ".repeat(MOST_WORDS)));
        assert_eq!((long.chars().count(), long.starts_with('ầ')), (MOST_WORDS, true));
    }
    #[test]
    fn a_client_answers_outside_of_the_project() {
        let desk = Desk::new("replay");
        let end = std::env::consts::EXE_SUFFIX;
        for tool in ["claude", "opencode"] {
            stand_in(&desk.at(&format!("bin/{tool}{end}")));
        }
        stand_in(&desk.at(&format!("app/fledgent-meter{end}")));
        fs::create_dir_all(desk.at("project")).unwrap();
        fs::create_dir_all(desk.at("tmp")).unwrap();
        let temp = if cfg!(windows) { "TEMP" } else { "TMPDIR" };
        let w = world(&desk, &[("PATH", &desk.at("bin")), (temp, &desk.at("tmp"))]);
        let a = create(&desk.at("project"), "demo", Client::Claude).unwrap();
        let words = std::cell::Cell::new(String::new());
        let refused = |text| words.set(text);
        let ask = |client, prompt: &str, bounds: Bounds| {
            replay(&w, (&a).into(), client, prompt, &Bounds { refused: &refused, ..bounds })
        };
        // The stand-ins give back what they get, so the answer is the whole question to the meter.
        let e = ask(Client::Claude, "hello", bounds(8000)).unwrap_err();
        assert!(e.is("clientReplyInvalid") && words.take().contains("hello"));
        let heard = std::cell::Cell::new(0);
        let started = |pid: u32| heard.set(pid);
        let text = ask(Client::Opencode, "hello", Bounds { started: &started, ..bounds(8000) });
        let text = text.unwrap();
        assert!(text.contains("tmp") && !text.contains("project"), "{text}");
        assert!(heard.get() > 0 && heard.get() != std::process::id());
        // It gets no tools, no servers and no personal instructions.
        let said = fs::read_to_string(desk.at("bin/asked.json")).unwrap();
        let said: Value = serde_json::from_str(&said).unwrap();
        assert_eq!((&said["text"], &said["alone"]), (&json!("hello"), &json!("1")));
        assert_eq!((&said["args"][0], &said["args"][1]), (&json!("run"), &json!("--standalone")));
        let config: Value = serde_json::from_str(said["config"].as_str().unwrap()).unwrap();
        let none = json!({ "*": "deny" });
        assert_eq!((&config["permission"], &config["agent"][ASKER]["permission"]), (&none, &none));
        let policies = config["policies"].as_array().unwrap().iter();
        let policies =
            policies.map(|p| format!("{} {} {}", p["action"], p["resource"], p["effect"]));
        let policies = policies.collect::<Vec<_>>().join(", ").replace('"', "");
        assert_eq!(policies, "mcp.use * deny, skill.use * deny, plugin.use * deny");
        let long = ask(Client::Opencode, "say too much", bounds(3)).unwrap_err();
        assert!(long.is("clientReplyInvalid") && words.take() == "too much");
        let gone = ask(Client::Codex, "hello", bounds(8000)).unwrap_err();
        assert!(gone.is("clientNotFound") && words.take().is_empty());
        assert_eq!(fs::read_dir(desk.at("tmp")).unwrap().count(), 0);
        let stop = Stop::default();
        stop.now();
        let e = ask(Client::Claude, "hello", Bounds { stops: &[&stop], ..bounds(8000) });
        assert!(e.unwrap_err().is("clientNoReply"));
    }
}
