//! OpenCode. Sources: opencode.ai/docs/instructions and opencode.ai/v2/docs/instructions. Its rules
//! were also checked with version 2.6.7 itself. It has no memory of its own.
mod asks;

use super::{
    dialog::{Answer, Asks, Desk, Dialog, Screen},
    direct::SECONDS,
    guides::{
        below_home, is_file, matching, place, project_of, says, texts, upward, Found, Kind::*,
        Scope::*,
    },
    held::Held,
    install::{named, Plain},
    profile::python,
    question::{Asking, Question},
    routes::{registry, Collector},
    settings::{object, settings, Dict},
    shelf,
    start::{asked, words, Made, Making, FREE, NOTES_TOOL},
    Own,
};
use crate::{
    contracts::{facts, FREEHAND, LOADER, OWN_SERVERS},
    fault,
    fault::Res,
    helpers::fields,
    home::{private, random, World},
    learning::engine,
    paths::{dirname, inside, is_absolute, join, relative, resolve, SEPARATOR},
    types::{Agent, Client},
};
use fledgent_js as js;
use serde_json::{json, Value};

/// The settings of one session. They count more than its files.
const CONFIG: &str = "OPENCODE_CONFIG_CONTENT";
/// The same as it was before this app added something for a session.
const GIVEN: &str = "FLEDGENT_OPENCODE_CONFIG";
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
    fn dialog(&self, screen: &Screen) -> Option<Dialog> {
        asks::dialog(screen)
    }
    fn waits_silently(&self) -> bool {
        true
    }
    fn answer(&self, desk: &dyn Desk, asks: &Asks, answers: &[Answer]) -> Res<()> {
        asks::answer(desk, asks, answers)
    }
    fn home(&self, world: &World) -> String {
        join(&[&world.folder("XDG_CONFIG_HOME", ".config"), "opencode"])
    }
    fn variables(&self) -> &'static [&'static str] {
        &["XDG_CONFIG_HOME", "OPENCODE_CONFIG", "XDG_DATA_HOME", "OPENCODE_DB"]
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
        let (files, scope) = match of_project {
            true => (of_repo(c.root), "repo"),
            false => (of_user(self, c.world), "user"),
        };
        for file in files {
            let own = Value::Object(servers(c.read(&file).get("mcp")));
            c.add("opencode", &file, Some(&own), scope, &[]);
        }
    }
    fn held(&self, c: &mut Collector) -> Held {
        let mut held = Held::default();
        for file in [of_user(self, c.world), of_repo(c.root)].concat() {
            rules(&c.read(&file), &mut held);
        }
        // A program within a session has the settings that this app has made, and those say that OpenCode
        // is to leave everything to it.
        let given = c.world.var(GIVEN).or(c.world.var(CONFIG)).unwrap_or("{}");
        if let Ok(session) = js::parse(given) {
            rules(&object(Some(&session)), &mut held);
        }
        for dir in [self.home(c.world), join(&[c.root, ".opencode"])] {
            for name in ["agent", "agents"] {
                c.heads(&join(&[&dir, name])).iter().for_each(|head| held.agent(head));
            }
        }
        held
    }
    fn profile(&self, name: &str) -> (String, String) {
        (format!(".opencode/agents/{name}.md"), "mode: primary".into())
    }
    fn package(&self) -> Option<&'static str> {
        Some("opencode-ai")
    }
    fn takes_skills(&self) -> bool {
        true
    }
    /// It writes this into the settings in the folder of the project.
    fn takes_server(&self, s: &Plain) -> Option<Vec<String>> {
        let mut args = words(&["mcp", "add", &s.name]);
        if let Some(url) = &s.url {
            args.extend(words(&["--url", url]));
            let key = |name: &String| format!("Authorization=Bearer {}", named(name, "{env:"));
            args.extend(s.bearer.iter().flat_map(|name| ["--header".into(), key(name)]));
            return Some(args);
        }
        let held = |name: &String| format!("{name}={}", named(name, "{env:"));
        args.extend(s.env.iter().flat_map(|name| ["--env".into(), held(name)]));
        args.push("--".into());
        args.extend(s.command.iter().cloned());
        Some(args)
    }
    fn start(&self, s: &mut Making) -> Res<Made> {
        start(s)
    }
    /// The user can choose another agent in its window before the first request.
    fn has_read(&self, task: bool) -> bool {
        task
    }
    /// It keeps a log of every question, so what one has used is counted there.
    fn can_answer(&self, line: &[String], dir: &str) -> bool {
        let version = asked(line, &["--version"], dir).unwrap_or_default();
        if !js::pattern!(r"^(?:opencode )?v?2\.\d+\.\d+").is_match(js::trim(&version)) {
            return false;
        }
        super::question::advertises(
            line,
            dir,
            &["run", "--help"],
            &["--standalone", "--archived", "--agent", "--format"],
        )
    }
    fn ask(&self, q: Question) -> Res<Asking> {
        if shares_server(&q.line, q.room) {
            let vars = q.world.vars().filter(|(name, _)| ![CONFIG, NO_CLAUDE].contains(name));
            let mut env: Vec<_> = vars.map(|(k, v)| (k.to_owned(), v.to_owned())).collect();
            // The personal instructions of the user would change the answers.
            env.extend([(CONFIG.into(), asker()), (NO_CLAUDE.into(), "1".into())]);
            return Ok(Asking { env: Some(env), answer: Some(answer), ..q.with(&ASK) });
        }
        // The old adapter starts a server with a different permission model.
        // It has no verified Team mode. Never fall back to it during a round.
        if q.team || q.line.len() > 1 {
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

/// Its settings for one project, and those for all of them.
fn of_repo(root: &str) -> Vec<String> {
    let dirs = [root.to_owned(), join(&[root, ".opencode"])];
    let names = ["opencode.json", "opencode.jsonc"];
    dirs.iter().flat_map(|dir| names.map(|name| join(&[dir, name]))).collect()
}
fn of_user(own: &Opencode, w: &World) -> Vec<String> {
    let names = ["config.json", "opencode.json", "opencode.jsonc"];
    let more = w.var("OPENCODE_CONFIG").filter(|p| is_absolute(p)).map(str::to_owned);
    names.map(|name| join(&[&own.home(w), name])).into_iter().chain(more).collect()
}
/// What one of its files allows or denies. Its tools of a server are called `SERVER_TOOL`.
fn rules(set: &Dict, held: &mut Held) {
    let agents = object(set.get("agent"));
    for part in [set].into_iter().chain(agents.values().filter_map(Value::as_object)) {
        let permission = part.get("permission");
        held.all |= permission.is_some_and(|v| v == "deny");
        for (name, v) in object(permission) {
            match &*name {
                "*" => held.all |= v == "deny",
                "skill" if v.is_object() => {
                    let own = object(Some(&v)).into_iter();
                    held.skills
                        .extend(own.filter(|(k, v)| k != "*" || v != "allow").map(|(k, _)| k));
                }
                "skill" if v != "allow" => held.skills.push("*".into()),
                _ if v == "deny" => held.forbid(name),
                _ => held.tools.push(name),
            }
        }
        for (name, on) in object(part.get("tools")) {
            match on {
                Value::Bool(false) => held.forbid(name),
                _ if name != "*" => held.tools.push(name),
                _ => {}
            }
        }
    }
    for rule in set.get("policies").and_then(Value::as_array).into_iter().flatten() {
        let Some(on) = rule["resource"].as_str() else { continue };
        match rule["action"].as_str() {
            Some("mcp.use") if on == "*" => held.all = true,
            Some("mcp.use") => held.tools.push(format!("{on}_*")),
            Some("skill.use") => held.skills.push(on.to_owned()),
            _ => {}
        }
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
    if names.iter().any(|name| OWN_SERVERS.contains(&&**name)) {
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
/// A per-session file lets OpenCode append guidance to its own instructions.
/// Never share this file with another launch or leave a member prompt in the project.
fn guide_file(world: &World, text: &str) -> Res<String> {
    use std::{fs, io::Write};
    let dir = join(&[&world.data, "session-guides"]);
    fs::create_dir_all(&dir)?;
    private(&dir, 0o700)?;
    let path = join(&[&dir, &format!("{}.md", random(16))]);
    let mut file = fs::File::create_new(&path)?;
    let written = private(&path, 0o600).and_then(|()| file.write_all(text.as_bytes()));
    drop(file);
    if let Err(error) = written {
        let _ = fs::remove_file(&path);
        return Err(error.into());
    }
    Ok(path)
}
fn start(s: &mut Making) -> Res<Made> {
    let wrong = || fault!("opencodeConfigInvalid");
    let config = js::parse(s.world.var(CONFIG).unwrap_or("{}")).map_err(|_| wrong())?;
    let Value::Object(mut config) = config else { return Err(wrong()) };
    let earlier = config.get("mcp").cloned();
    let bridges = [(FREEHAND, &s.bash), (LOADER, &s.loader)];
    let taken = |name: &str| js::truthy(earlier.as_ref().and_then(|m| m.get(name)));
    if bridges.iter().any(|(name, bridge)| bridge.is_some() && taken(name)) {
        return Err(wrong());
    }
    // The private primary agent receives the profile for this process only.
    // A database can contain several active teammates in the very same folder.
    // The native message's agent identifies its terminal without changing user text.
    let key = s
        .world
        .var("FLEDGENT_TERMINAL")
        .filter(|_| s.world.is("FLEDGENT_TEAM_CHAT", "1"))
        .map_or_else(|| format!("fledgent-{}", s.a.name), |id| format!("fledgent-chat-{id}"));
    let own = shares_server(&s.line, &s.cwd);
    let with = |all: Dict, more: &Dict| -> Dict {
        all.into_iter().chain(more.iter().map(|(k, v)| (k.clone(), v.clone()))).collect()
    };
    if own {
        config.insert("default_agent".into(), key.clone().into());
    }
    let (off, supply) = (&facts(Client::Opencode).off, &s.supply);
    let mut refused = Dict::new();
    if supply.ways.bash {
        refused.extend(object(off.tools.config.get("permission")));
    }
    if supply.strict {
        refused.extend(object(off.strict.config.get("permission")));
    }
    // These count for this session only, in addition to what the user has set.
    let out = [&*supply.hidden_skills, &*supply.unused_skills].concat();
    let mut all = Dict::new();
    let mut policies: Vec<Value> = vec![];
    if supply.strict {
        all = overlay(s.world, s.a, earlier.as_ref())?;
        policies.extend(
            off.strict
                .config
                .get("policies")
                .and_then(Value::as_array)
                .cloned()
                .into_iter()
                .flatten(),
        );
        // They only name the one with Bash, and a session can have others of Fledgent.
        let loader = s.loader.iter().map(|_| LOADER);
        let ours = loader.chain(supply.direct.iter().map(|d| &*d.name));
        policies.extend(
            ours.map(|name| json!({ "action": "mcp.use", "resource": name, "effect": "allow" })),
        );
    } else {
        let deny = |action: &str, name: &String| json!({ "action": action, "resource": name, "effect": "deny" });
        all.extend(supply.hidden.iter().map(|name| (name.clone(), json!({ "enabled": false }))));
        policies.extend(supply.hidden.iter().map(|name| deny("mcp.use", name)));
        policies.extend(out.iter().map(|name| deny("skill.use", name)));
    }
    if own {
        all.clear();
        if !policies.is_empty() {
            let known = config.get("policies").and_then(Value::as_array).cloned();
            let known = known.into_iter().flatten();
            config.insert("policies".into(), known.chain(policies).collect());
        }
    } else if !out.is_empty() && !supply.strict {
        let of = |name: &String| (name.clone(), "deny".into());
        let skills: Dict = out.iter().map(of).collect();
        refused.insert("skill".into(), skills.into());
    }
    if !supply.strict {
        // Those that somebody has set for this session only.
        all.extend(servers(earlier.as_ref()));
    }
    for tool in s.loader.iter().flat_map(|bridge| &bridge.tools) {
        // Looking something up is allowed unless the user has said otherwise. Notes are, too.
        let how = match *tool {
            NOTES_TOOL => "allow",
            tool if FREE.contains(&tool) => continue,
            _ => "ask",
        };
        refused.insert(format!("{LOADER}_{tool}"), how.into());
    }
    for (name, bridge) in bridges {
        let Some(bridge) = bridge else { continue };
        let command = [&[bridge.command.clone()], &bridge.args[..]].concat();
        // They are tools of their own, not some inside its `execute`.
        all.insert(
            name.into(),
            json!({
                "type": "local", "command": command, "enabled": true, "codemode": false,
                "timeout": 3610000
            }),
        );
    }
    for d in &supply.direct {
        let command = [std::slice::from_ref(&d.command), &d.args].concat();
        let mut own = json!({
            "type": "local", "command": command, "enabled": true, "timeout": SECONDS * 1000
        });
        if d.args == [crate::team::pass::START] {
            own["codemode"] = json!(false);
        }
        all.entry(d.name.clone()).or_insert(own);
    }
    if supply.ways.reaches() || !supply.direct.is_empty() || (!own && !supply.hidden.is_empty()) {
        config.insert("mcp".into(), all.into());
    }
    if !refused.is_empty() {
        // Agents that this session starts read the shared rules, not those of the private one.
        let known = match config.get("permission") {
            Some(all @ Value::String(_)) => object(Some(&json!({ "*": all }))),
            other => object(other),
        };
        config.insert("permission".into(), with(known, &refused).into());
    }
    if supply.ways.shelf {
        let folder = json!(join(&[&shelf::folder(s.world, &s.a.id), "skills"]));
        // Version 2 also takes a plain list.
        match config.entry("skills").or_insert_with(|| json!({})) {
            Value::Array(all) => all.push(folder),
            Value::Object(all) => {
                let all = all.entry("paths").or_insert_with(|| json!([]));
                all.as_array_mut().ok_or_else(wrong)?.push(folder);
            }
            _ => return Err(wrong()),
        }
    }
    let mut agents = object(config.get("agent"));
    let mut private = json!({
        "mode": "primary", "description": format!("Fledgent · {}", s.a.name)
    });
    if !refused.is_empty() {
        private["permission"] = refused.clone().into();
    }
    if let Some(model) = &s.options.model {
        // Version 2 takes the first --prompt from the top-level provider/model#variant.
        // The agent itself needs both fields for subsequent turns and for "run".
        let selected = match &s.options.effort {
            Some(variant) if own => format!("{model}#{variant}"),
            _ => model.clone(),
        };
        config.insert("model".into(), selected.into());
        private["model"] = json!(model);
        if let Some(effort) = &s.options.effort {
            private["variant"] = json!(effort);
        }
    }
    agents.insert(key.clone(), private);
    let task = s.going.task.as_deref();
    // This also covers the very first request, sent to build before the
    // window knows default_agent. Preserve the user's other instruction files.
    let paths = config.entry("instructions").or_insert_with(|| json!([]));
    let paths = paths.as_array_mut().ok_or_else(wrong)?;
    let guide = guide_file(s.world, &s.instructions)?;
    paths.push(guide.clone().into());
    s.guide = Some(guide);
    config.insert("agent".into(), agents.into());
    let given = s.world.var(CONFIG).unwrap_or("{}").to_owned();
    s.env.insert(GIVEN.into(), Some(given));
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
        assert!(c["agent"]["build"].get("prompt").is_none());
        assert!(c["agent"]["fledgent-demo"].get("prompt").is_none());
        assert_eq!(c["instructions"][0], json!(p.guide));
        assert!(std::fs::read_to_string(p.guide.as_ref().unwrap())
            .unwrap()
            .contains("freehand mcp"));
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
    fn model_and_variant_travel_with_the_private_agent() {
        let given = r#"{"model":"own/default","agent":{"build":{"model":"own/build"}}}"#;
        let s = setup("opencode-options", &[(CONFIG, given)]);
        let mut going = task("Go on");
        going.options = Some(crate::types::RunOptions {
            model: Some("local/m".into()),
            effort: Some("high".into()),
        });
        for interactive in [false, true] {
            going.resume = interactive.then(|| "last".into());
            let p = plan(&s.w, &s.a, Client::Opencode, &going, interactive).unwrap();
            let c = js::parse(p.env[CONFIG].as_ref().unwrap()).unwrap();
            assert_eq!(c["model"], "local/m#high");
            assert_eq!(c["agent"]["fledgent-demo"]["model"], "local/m");
            assert_eq!(c["agent"]["fledgent-demo"]["variant"], "high");
            assert_eq!(c["agent"]["build"]["model"], "own/build");
            assert_eq!(p.env[GIVEN].as_deref(), Some(given));
            if interactive {
                assert!(has(&p, &["--continue", "--prompt", "Go on"]));
            } else {
                assert!(has(&p, &["run", "--standalone", "--agent", "fledgent-demo"]));
            }
        }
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
