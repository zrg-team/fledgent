//! OpenCode. Sources: opencode.ai/docs/instructions and opencode.ai/v2/docs/instructions. Its rules
//! were also checked with version 2.6.7 itself. It has no memory of its own.
use super::{
    guides::{
        below_home, is_file, matching, place, project_of, says, texts, upward, Found, Kind::*,
        Scope::*,
    },
    profile::python,
    question::{Asking, Question},
    routes::{registry, Collector},
    settings::{object, settings, Dict},
    start::{asked, words, Made, Making},
    Own,
};
use crate::{
    contracts::{facts, FREEHAND},
    fault,
    fault::Res,
    helpers::fields,
    home::World,
    learning::engine,
    paths::{dirname, inside, is_absolute, join, relative, resolve, SEPARATOR},
    types::{Agent, Client},
};
use fledgent_js as js;
use serde_json::{json, Value};

/// The settings of one session. They count more than its files.
const CONFIG: &str = "OPENCODE_CONFIG_CONTENT";
/// It does not read what the user wrote for Claude Code.
const NO_CLAUDE: &str = "OPENCODE_DISABLE_CLAUDE_CODE";
const ASKER: &str = "fledgent-ask";
const ASK: [&str; 9] = [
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

pub struct Opencode;
impl Own for Opencode {
    fn home(&self, world: &World) -> String {
        join(&[&world.folder("XDG_CONFIG_HOME", ".config"), "opencode"])
    }
    fn variables(&self) -> &'static [&'static str] {
        &["XDG_CONFIG_HOME", "OPENCODE_CONFIG"]
    }
    fn logs(&self, world: &World) -> Vec<String> {
        let more = ["LOCALAPPDATA", "APPDATA"].into_iter().filter_map(|name| world.var(name));
        let dirs = [world.folder("XDG_DATA_HOME", ".local/share")].into_iter();
        let dirs = dirs.chain(more.map(str::to_owned));
        let all: Vec<_> = dirs.map(|dir| join(&[&dir, "opencode", "opencode.db"])).collect();
        match world.var("OPENCODE_DB") {
            Some(own) => vec![resolve(&[&dirname(&all[0]), own])],
            None => all,
        }
    }
    fn sessions(&self, world: &World) -> Dict {
        fields(json!({ "opencode": self.logs(world) }))
    }
    fn room(&self, world: &World) -> Dict {
        let dirs = [("XDG_CACHE_HOME", ".cache"), ("XDG_STATE_HOME", ".local/state")];
        let dirs = dirs.map(|(name, usual)| join(&[&world.folder(name, usual), "opencode"]));
        fields(json!({ "opencodeCache": dirs }))
    }
    fn memory(&self, world: &World, _projects: &mut [Dict]) -> Dict {
        let other = reads_claude(world).then(|| join(&[&world.home, ".claude", "CLAUDE.md"]));
        fields(json!({ "opencode": self.home(world), "opencodeClaude": other }))
    }
    fn guides(&self, world: &World, root: &str) -> Vec<Found> {
        guides(world, root)
    }
    fn only(&self) -> &'static [&'static str] {
        &[".opencode/", "OPENCODE_", "opencode.json", "opencode run"]
    }
    fn servers(&self, c: &mut Collector, of_project: bool) {
        let w = c.world;
        let (files, scope) = if of_project {
            let dirs = [c.root.to_owned(), join(&[c.root, ".opencode"])];
            let names = ["opencode.json", "opencode.jsonc"];
            let files = dirs.iter().flat_map(|dir| names.map(|name| join(&[dir, name])));
            (files.collect::<Vec<_>>(), "repo")
        } else {
            let names = ["config.json", "opencode.json", "opencode.jsonc"];
            let more = w.var("OPENCODE_CONFIG").filter(|p| is_absolute(p)).map(str::to_owned);
            let files = names.map(|name| join(&[&self.home(w), name])).into_iter().chain(more);
            (files.collect(), "user")
        };
        for file in files {
            let own = Value::Object(servers(c.read(&file).get("mcp")));
            c.add("opencode", &file, Some(&own), scope, &[]);
        }
    }
    fn profile(&self, name: &str) -> (String, String) {
        (format!(".opencode/agents/{name}.md"), "mode: primary".into())
    }
    fn package(&self) -> Option<&'static str> {
        Some("opencode-ai")
    }
    fn start(&self, s: &mut Making) -> Res<Made> {
        start(s)
    }
    /// The user can choose another agent in its window before the first request.
    fn has_read(&self, task: bool) -> bool {
        task
    }
    /// It keeps a log of every question, so what one has used is counted there.
    fn ask(&self, q: Question) -> Res<Asking> {
        if shares_server(&q.line, q.room) {
            let vars = q.world.vars().filter(|(name, _)| ![CONFIG, NO_CLAUDE].contains(name));
            let mut env: Vec<_> = vars.map(|(k, v)| (k.to_owned(), v.to_owned())).collect();
            // The personal instructions of the user would change the answers.
            env.extend([(CONFIG.into(), asker()), (NO_CLAUDE.into(), "1".into())]);
            return Ok(Asking { env: Some(env), answer: Some(answer), ..q.with(&ASK) });
        }
        // In version 1 a small program of ours talks to its server.
        if q.line.len() > 1 {
            return Err(fault!("opencodeNativeRequired"));
        }
        let line = [vec![python(q.world, q.root)?], engine::arguments(q.world)].concat();
        let options = json!({ "opencode_path": q.line[0], "timeout": 150 });
        let input = json!({
            "mode": "ask", "backend": "OpenCodeCliBackend", "options": options, "prompt": q.prompt
        });
        let answer = |said: &str| js::parse(said).ok()?["answer"].as_str().map(str::to_owned);
        Ok(Asking { line, env: None, input: js::text(&input), answer: Some(answer) })
    }
    fn lasting(&self) -> &'static [&'static str] {
        &["opencodeNativeRequired"]
    }
}

fn is_on(world: &World, name: &str) -> bool {
    world.is(name, "1") || world.is(name, "true")
}
/// It also reads the instructions for Claude Code, unless the user turned that off.
fn reads_claude(world: &World) -> bool {
    !is_on(world, NO_CLAUDE) && !is_on(world, "OPENCODE_DISABLE_CLAUDE_CODE_PROMPT")
}
fn guides(w: &World, root: &str) -> Vec<Found> {
    let (own, claude) = (Opencode.home(w), reads_claude(w));
    let mut found = vec![];
    let mut add = |dir: &str, scope, other: &str| {
        let (file, second) = (join(&[dir, "AGENTS.md"]), join(&[other, "CLAUDE.md"]));
        // Even an empty AGENTS.md takes the place of the CLAUDE.md.
        if is_file(&file) {
            if says(&file) {
                found.push(Found::new(file, Usual, scope));
            }
        } else if claude && says(&second) {
            found.push(Found::new(second, Usual, scope));
        }
    };
    add(&own, User, &join(&[&w.home, ".claude"]));
    let local = !is_on(w, "OPENCODE_DISABLE_PROJECT_CONFIG");
    let project = project_of(root, &[".git".to_owned()]).unwrap_or_else(|| root.to_owned());
    let top = if inside(&w.home, root) { &w.home } else { &project };
    let folders: Vec<String> = upward(root).into_iter().filter(|dir| inside(top, dir)).collect();
    for dir in folders.iter().filter(|_| local) {
        add(dir, place(root, dir), dir);
    }
    let mut places = vec![own.clone()];
    for dir in folders.iter().rev().filter(|_| local) {
        places.push(dir.clone());
        places.push(join(&[dir, ".opencode"]));
    }
    let names = ["config.json", "opencode.json", "opencode.jsonc"];
    let files = places.iter().flat_map(|dir| names.map(|name| join(&[dir, name])));
    let files = files.chain(w.var("OPENCODE_CONFIG").map(str::to_owned));
    let entries = files.flat_map(|file| texts(settings(&file).get("instructions")));
    let entries: indexmap::IndexSet<String> = entries.collect();
    for entry in entries {
        if entry.starts_with("http://") || entry.starts_with("https://") {
            found.push(Found::new(entry, Named, Project));
            continue;
        }
        let full = below_home(w, &entry);
        let (dirs, pattern) = if is_absolute(&full) {
            let drive = resolve(&[&full, &SEPARATOR.to_string()]);
            let rest = relative(&drive, &full);
            (vec![drive], rest)
        } else if local {
            let within = folders.iter().filter(|dir| inside(&project, dir)).cloned();
            (within.collect(), full)
        } else {
            (vec![own.clone()], full)
        };
        for file in dirs.iter().flat_map(|dir| matching(dir, &pattern)).filter(|f| says(f)) {
            let scope = if inside(root, &file) { Project } else { User };
            found.push(Found::new(file, Named, scope));
        }
    }
    found
}
/// Version 2 keeps its servers one level deeper, in `servers`, with a general `timeout` beside them.
/// In version 1 a server itself can have one of these names.
fn servers(mcp: Option<&Value>) -> Dict {
    let mut all = object(mcp);
    let (servers, timeout) = (all.shift_remove("servers"), all.shift_remove("timeout"));
    let single = |v: &Value| v.is_object() && (v["type"].is_string() || v["enabled"].is_boolean());
    if let Some(timeout) = timeout.filter(single) {
        all.insert("timeout".into(), timeout);
    }
    match servers {
        Some(own) if single(&own) => _ = all.insert("servers".into(), own),
        servers => all.extend(object(servers.as_ref())),
    }
    // Names that are numbers come first, as they always did: the order decides between equal names.
    object(Some(&js::object(all)))
}
/// Turns off every server that it would start itself.
fn overlay(world: &World, a: &Agent, inline: Option<&Value>) -> Res<Dict> {
    let mut names = registry(world, a).named(Client::Opencode.name());
    names.extend(object(inline).keys().cloned());
    if names.iter().any(|name| name == FREEHAND) {
        return Err(fault!("reservedName"));
    }
    Ok(names.into_iter().map(|name| (name, json!({ "enabled": false }))).collect())
}
/// Version 2 shares one server between all its windows. That server does not hear of the settings of
/// a session, so the session needs its own. Version 1 says only its number, and version 2
/// "opencode v2.6.7". When it says nothing, the options of version 2 are used: version 1 refuses
/// them, but version 2 without them could start with its own tools.
fn shares_server(line: &[String], cwd: &str) -> bool {
    let said = asked(line, &["--version"], cwd).unwrap_or_default();
    !js::pattern!(r"^(?:opencode )?v?[01]\.").is_match(js::trim(&said))
}
fn start(s: &mut Making) -> Res<Made> {
    let wrong = || fault!("opencodeConfigInvalid");
    let config = js::parse(s.world.var(CONFIG).unwrap_or("{}")).map_err(|_| wrong())?;
    let Value::Object(mut config) = config else { return Err(wrong()) };
    let earlier = config.get("mcp").cloned();
    if s.bridge.is_some() && js::truthy(earlier.as_ref().and_then(|m| m.get(FREEHAND))) {
        return Err(wrong());
    }
    // The private primary agent receives the profile for this process only.
    let key = format!("fledgent-{}", s.a.name);
    let own = shares_server(&s.line, &s.cwd);
    let with = |all: Dict, more: &Dict| -> Dict {
        all.into_iter().chain(more.iter().map(|(k, v)| (k.clone(), v.clone()))).collect()
    };
    if own {
        config.insert("default_agent".into(), key.clone().into());
    }
    let off = &facts(Client::Opencode).off.config;
    let refused = &object(off.get("permission"));
    if let Some(bridge) = &s.bridge {
        let mut servers = overlay(s.world, s.a, earlier.as_ref())?;
        if own {
            let known = config.get("policies").and_then(Value::as_array).cloned();
            let more = off.get("policies").and_then(Value::as_array).cloned();
            config
                .insert("policies".into(), [known, more].into_iter().flatten().flatten().collect());
            servers.clear();
        }
        let command = [&[bridge.command.clone()], &bridge.args[..]].concat();
        // Bash is a tool of its own, not one inside its `execute`.
        servers.insert(
            FREEHAND.into(),
            json!({
                "type": "local", "command": command, "enabled": true, "codemode": false,
                "timeout": 3610000
            }),
        );
        config.insert("mcp".into(), servers.into());
        // Agents that this session starts read the shared rules, not those of the private one.
        let known = match config.get("permission") {
            Some(all @ Value::String(_)) => object(Some(&json!({ "*": all }))),
            other => object(other),
        };
        config.insert("permission".into(), with(known, refused).into());
    }
    let mut agents = object(config.get("agent"));
    let mut private = json!({
        "mode": "primary", "description": format!("Fledgent · {}", s.a.name),
        "prompt": s.instructions
    });
    if s.bridge.is_some() {
        private["permission"] = refused.clone().into();
    }
    agents.insert(key.clone(), private);
    let task = s.going.task.as_deref();
    // The window of version 2 sends a first request before it knows `default_agent`, and `build`
    // answers it. So that one gets the profile too.
    if own && s.interactive && task.is_some() {
        let mut build = object(agents.get("build"));
        build.insert("prompt".into(), s.instructions.clone().into());
        agents.insert("build".into(), build.into());
    }
    config.insert("agent".into(), agents.into());
    s.env.insert(CONFIG.into(), Some(js::text(&config)));

    let mut args = vec![];
    args.extend((!s.interactive).then(|| "run".to_owned()));
    args.extend(own.then(|| "--standalone".to_owned()));
    // The window of version 2 does not know this option and starts with `default_agent`.
    if !own || !s.interactive {
        args.extend(["--agent".into(), key]);
    }
    match s.going.resume.as_deref() {
        Some("last") => args.push("--continue".into()),
        Some(id) => args.extend(words(&["--session", id])),
        None => {}
    }
    if let Some(task) = task {
        args.extend(words(&[if s.interactive { "--prompt" } else { "--" }, task]));
    }
    Ok((args, None))
}
/// Settings for one question to version 2: an agent without any tool, server or skill.
fn asker() -> String {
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
/// The answer in the events of `run --format json`, one on each line.
fn answer(events: &str) -> Option<String> {
    let mut all = String::new();
    for line in js::trim(events).split('\n') {
        let event = js::parse(line).ok()?;
        if event["type"] == "text" {
            all += event["part"]["text"].as_str().unwrap_or_default();
        }
    }
    Some(all)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        clients::{
            guides::tests::{desk, found, rows},
            start::{
                plan,
                tests::{has, setup, task},
                Plan,
            },
        },
        testing::{agent, world, Desk},
    };
    #[test]
    fn a_session_gets_an_agent_of_its_own() {
        let given = r#"{"permission":"allow","mcp":{"x":{}},"agent":{"build":{"model":"m"}}}"#;
        let s = setup("opencode", &[(CONFIG, given)]);
        let config = |p: &Plan| js::parse(p.env[CONFIG].as_ref().unwrap()).unwrap();
        // The stand-in says that it is version 2.
        let p = plan(&s.w, &s.a, Client::Opencode, &task("Do it"), true).unwrap();
        let c = config(&p);
        assert_eq!(
            (&c["default_agent"], &c["permission"]["*"]),
            (&json!("fledgent-demo"), &json!("allow"))
        );
        assert_eq!(c["agent"]["build"]["model"], "m");
        assert_eq!(c["agent"]["build"]["prompt"], c["agent"]["fledgent-demo"]["prompt"]);
        assert_eq!(c["mcp"].as_object().unwrap().keys().collect::<Vec<_>>(), [FREEHAND]);
        assert!(has(&p, &["--standalone", "--prompt", "Do it"]));
        std::fs::write(format!("{}.version", p.run[0]), "1.4.0").unwrap();
        let p = plan(&s.w, &s.a, Client::Opencode, &task("Do it"), false).unwrap();
        assert!(has(&p, &["run", "--agent", "fledgent-demo", "--", "Do it"]));
        assert_eq!(config(&p)["mcp"]["x"], json!({ "enabled": false }));
        let wrong = setup("wrong", &[(CONFIG, "[]")]);
        let failed = plan(&wrong.w, &wrong.a, Client::Opencode, &task("x"), true).unwrap_err();
        assert!(failed.is("opencodeConfigInvalid"));
    }
    #[test]
    fn both_versions_of_its_settings_are_read() {
        let names = |v: Value| servers(Some(&v)).keys().cloned().collect::<Vec<_>>();
        let one = json!({ "type": "local", "command": ["a"] });
        assert_eq!(
            names(json!({ "a": one, "timeout": one, "servers": one })),
            ["a", "timeout", "servers"]
        );
        assert_eq!(
            names(json!({ "timeout": 5000, "servers": { "b": one, "2": one } })),
            ["2", "b"]
        );
        assert!(servers(None).is_empty());
    }
    #[test]
    fn it_gets_no_server_of_its_own() {
        let desk = Desk::new("overlay");
        let (w, a) = (world(&desk, &[]), agent(&desk));
        desk.write("project/opencode.json", r#"{"mcp":{"a":{"type":"local","command":["x"]}}}"#);
        let off = overlay(&w, &a, Some(&json!({ "b": {} }))).unwrap();
        assert_eq!(
            Value::Object(off),
            json!({ "a": { "enabled": false }, "b": { "enabled": false } })
        );
        let own = json!({ FREEHAND: {} });
        assert!(overlay(&w, &a, Some(&own)).unwrap_err().is("reservedName"));
    }
    #[test]
    fn it_reads_what_its_settings_name() {
        let settings = r#"{"instructions":["docs/*.md","https://example.com/a.md","~/own.md"]}"#;
        let (desk, root) = desk(
            "opencode-guides",
            &[
                ("work/shop/docs/b.md", "B"),
                ("work/shop/docs/a.md", "A"),
                ("own.md", "Own"),
                ("work/shop/opencode.json", settings),
            ],
        );
        let w = world(&desk, &[]);
        let named = |name, scope| (name, Named, scope, &[Client::Opencode][..]);
        let wanted = [
            named("docs/a.md", Project),
            named("docs/b.md", Project),
            named("https://example.com/a.md", Project),
            named("~/own.md", User),
        ];
        assert_eq!(rows(&found(&w, &root)), wanted);
        assert!(found(&world(&desk, &[("OPENCODE_DISABLE_PROJECT_CONFIG", "1")]), &root).is_empty());
    }
    #[test]
    fn variables_move_what_it_keeps() {
        let make = |all: &[(&str, &str)]| {
            let own = all.iter().map(|(k, v)| (k.to_string(), v.to_string()));
            let base = [("FLEDGENT_HOME".to_owned(), "data".to_owned())];
            World::new("/me".into(), base.into_iter().chain(own)).unwrap()
        };
        assert_eq!(Opencode.logs(&make(&[])).len(), 1);
        assert_eq!(Opencode.logs(&make(&[("APPDATA", "/roam")])).len(), 2);
        let own = make(&[("OPENCODE_DB", "mine.db"), ("XDG_DATA_HOME", "/d")]);
        assert_eq!(Opencode.logs(&own), [resolve(&["/d", "opencode", "mine.db"])]);
        let room = Opencode.room(&make(&[("XDG_CACHE_HOME", "/c")]));
        assert_eq!(room["opencodeCache"][0], join(&["/c", "opencode"]));
        assert_eq!(room["opencodeCache"][1], join(&["/me", ".local", "state", "opencode"]));
    }
    #[test]
    fn events_give_one_answer() {
        let events = "{\"type\":\"start\"}\n{\"type\":\"text\",\"part\":{\"text\":\"a\"}}\n{\"type\":\"text\",\"part\":{\"text\":\"b\"}}\n";
        assert_eq!(answer(events).as_deref(), Some("ab"));
        assert_eq!(answer("no json"), None);
    }
}
