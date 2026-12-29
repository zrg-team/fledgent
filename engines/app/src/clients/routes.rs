//! The MCP servers that an agent can have: those in the settings of the clients and of the project,
//! those that the user added here, and the ones that come with this program.
use super::{
    settings::{jsonc, object, strings, text_of, toml, Dict},
    vault,
};
use crate::{
    contracts::{preset_of, ALL, FREEHAND},
    fault,
    fault::{Res, Text},
    home::World,
    note,
    paths::{basename, dirname, inside, is_absolute, join, real, relative, resolve, WINDOWS},
    programs::{on_path, program},
    project::hash,
    types::Agent,
};
use fledgent_js as js;
use indexmap::IndexMap;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    sync::LazyLock,
};

/// One server as the interface shows it, without its settings.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Route {
    pub local_id: Option<String>,
    pub locked: Option<bool>,
    pub description: Option<String>,
    pub tool: Option<String>,
    /// The entry of the list of known servers that this one matches.
    pub preset: Option<String>,
    pub name: String,
    pub key: String,
    /// A client, `freehand`, `local` or `builtin`.
    pub origin: String,
    pub scope: String,
    pub project_file: Option<String>,
    pub transport: String,
    pub enabled: bool,
    pub issue: Option<Text>,
}
impl Route {
    /// Its key is in the vault, and the ID is the one of the server there.
    pub fn sealed(&self) -> Option<&str> {
        self.local_id.as_deref().filter(|_| self.enabled && self.locked == Some(true))
    }
}
/// A server with the settings that start it. They never leave this program.
#[derive(Clone)]
pub struct Entry {
    pub view: Route,
    pub spec: Dict,
    pub raw: String,
}
struct Found {
    origin: &'static str,
    scope: &'static str,
    raw: String,
    spec: Dict,
    source: String,
    issue: Option<Text>,
}
pub struct Registry {
    pub routes: Vec<Entry>,
    pub warnings: Vec<Text>,
    /// The names in the settings of OpenCode, which its sessions turn off.
    pub opencode: Vec<String>,
    /// What was read, with its stamp. None when something could not be read.
    files: Option<Vec<(String, String)>>,
}

/// Whether a value counts as given.
fn has(spec: &Dict, key: &str) -> bool {
    js::truthy(spec.get(key))
}
fn problem(spec: &Dict) -> Option<Text> {
    let is = |key: &str, v: bool| spec.get(key) == Some(&Value::Bool(v));
    if is("enabled", false) || is("disabled", true) {
        return Some(note!("sourceDisabled"));
    }
    if spec.get("oauth").is_some_and(|v| v.is_object() || v.is_array()) {
        return Some(note!("oauthRequired"));
    }
    if spec.get("type").is_some_and(|v| v == "sse") {
        return Some(note!("streamableRequired"));
    }
    let own = ["headersHelper", "tools", "persistent"].iter().any(|key| has(spec, key));
    if own || (has(spec, "oauth") && !has(spec, "url")) {
        return Some(note!("freehandConfigRequired"));
    }
    if has(spec, "url") {
        let url = spec["url"].as_str();
        let web = url.is_some_and(|u| u.starts_with("http://") || u.starts_with("https://"));
        if has(spec, "command") || !web {
            return Some(note!("urlInvalid"));
        }
    } else {
        let command = spec.get("command");
        let list = strings(command).is_some_and(|words| !words.is_empty());
        if !list && !command.is_some_and(Value::is_string) {
            return Some(note!("commandMissing"));
        }
    }
    let lists = ["enabled_tools", "disabled_tools", "args", "env_vars"];
    let wrong = |key: &&str| spec.get(*key).is_some_and(|v| strings(Some(v)).is_none());
    lists.iter().any(|key| wrong(&key)).then(|| note!("toolConfigInvalid"))
}
fn stamp(file: &str) -> String {
    let Ok(found) = fs::symlink_metadata(file) else { return String::new() };
    let since = found.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok());
    format!("{:?} {}", since.unwrap_or_default(), found.len())
}
/// Version 2 of OpenCode keeps its servers one level deeper, in `servers`, with a general `timeout`
/// beside them. In version 1 a server itself can have one of these names.
fn opencode_servers(mcp: Option<&Value>) -> Dict {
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
struct Collector<'a> {
    world: &'a World,
    root: &'a str,
    entries: IndexMap<String, Found>,
    warnings: Vec<Text>,
    opencode: Vec<String>,
    files: Vec<(String, String)>,
    sure: bool,
}
impl Collector<'_> {
    fn read(&mut self, file: &str) -> Dict {
        if !is_absolute(file) {
            return Dict::new();
        }
        self.files.push((file.to_owned(), stamp(file)));
        let Ok(found) = fs::symlink_metadata(file) else { return Dict::new() };
        let parsed = || -> Option<Dict> {
            let real = found.is_file().then(|| real(file).ok()).flatten()?;
            // A project can't lead to the settings of the user, or the other way round.
            if inside(self.root, file) != inside(self.root, &real) {
                return None;
            }
            let text = text_of(file, 8 << 20)?;
            if file.ends_with(".toml") {
                return toml(&text).ok();
            }
            let (value, whole) = jsonc(&text);
            whole.then(|| object(value.as_ref()))
        };
        parsed().unwrap_or_else(|| {
            self.sure = false;
            self.warnings.push(note!("fileUnreadable", file = basename(file)));
            Dict::new()
        })
    }
    fn add(
        &mut self,
        origin: &'static str,
        source: &str,
        rows: Option<&Value>,
        scope: &'static str,
        blocked: &[String],
    ) {
        for (raw, v) in object(rows) {
            if origin == "opencode" && !self.opencode.contains(&raw) {
                self.opencode.push(raw.clone());
            }
            let fine = js::pattern!(r"^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,95}$").is_match(&raw);
            if !fine || raw == FREEHAND {
                self.warnings.push(note!("mcpNameInvalid", file = basename(source)));
                continue;
            }
            let spec = object(Some(&v));
            let issue = if inside(self.root, source) && scope != "repo" {
                Some(note!("personalInRepo"))
            } else if blocked.contains(&raw) {
                Some(note!("sourceDisabled"))
            } else {
                problem(&spec)
            };
            let source = source.to_owned();
            // A file that is read later counts more, but its server stays in the same place.
            let key = [origin, scope, &raw].join("/");
            self.entries.insert(key, Found { origin, scope, raw, spec, source, issue });
        }
    }
    fn clients(&mut self) {
        let (w, root) = (self.world, self.root.to_owned());
        let claude = w.claude_state();
        let own = self.read(&claude);
        let project = object(own.get("projects").and_then(|all| all.get(&root)));
        let list = |v: Option<&Value>| -> Vec<String> {
            strings(v).unwrap_or_default().into_iter().map(str::to_owned).collect()
        };
        let mut denied = list(own.get("disabledMcpServers"));
        denied.extend(list(project.get("disabledMcpServers")));
        self.add("claude", &claude, own.get("mcpServers"), "user", &denied);
        self.add("claude", &claude, project.get("mcpServers"), "repo", &denied);
        let codex = join(&[&w.codex(), "config.toml"]);
        let servers = self.read(&codex);
        self.add("codex", &codex, servers.get("mcp_servers"), "user", &[]);
        let mut files: Vec<String> = ["config.json", "opencode.json", "opencode.jsonc"]
            .iter()
            .map(|name| join(&[&w.opencode(), name]))
            .collect();
        files.extend(w.var("OPENCODE_CONFIG").filter(|p| is_absolute(p)).map(str::to_owned));
        for file in files {
            let servers = Value::Object(opencode_servers(self.read(&file).get("mcp")));
            self.add("opencode", &file, Some(&servers), "user", &[]);
        }
        let freehand = join(&[&w.freehand(), "config.json"]);
        let servers = self.read(&freehand);
        self.add("freehand", &freehand, servers.get("mcp_servers"), "user", &[]);

        // Files of the project can only be selected explicitly. A changed entry loses its grant.
        for file in [
            join(&[&w.claude(), "settings.json"]),
            join(&[&root, ".claude", "settings.json"]),
            join(&[&root, ".claude", "settings.local.json"]),
        ] {
            denied.extend(list(self.read(&file).get("disabledMcpjsonServers")));
        }
        let file = join(&[&root, ".mcp.json"]);
        let servers = self.read(&file);
        self.add("claude", &file, servers.get("mcpServers"), "repo", &denied);
        let file = join(&[&root, ".codex", "config.toml"]);
        let servers = self.read(&file);
        self.add("codex", &file, servers.get("mcp_servers"), "repo", &[]);
        for dir in [root.clone(), join(&[&root, ".opencode"])] {
            for name in ["opencode.json", "opencode.jsonc"] {
                let file = join(&[&dir, name]);
                let servers = Value::Object(opencode_servers(self.read(&file).get("mcp")));
                self.add("opencode", &file, Some(&servers), "repo", &[]);
            }
        }
    }
}
/// What the key of a built-in server is made of. It has no path in it, so that an agent keeps its
/// servers when the app is somewhere else after an update.
fn builtin_key(id: &str, raw: &str, name: &str) -> String {
    let own = json!({ "command": "fledgent", "args": ["_builtin", raw] });
    key(id, "builtin", "user", "fledgent", raw, name, &own)
}
fn key(
    id: &str,
    origin: &str,
    scope: &str,
    source: &str,
    raw: &str,
    name: &str,
    spec: &Value,
) -> String {
    hash(js::text(&json!([id, origin, scope, source, raw, name, spec])))[..32].to_owned()
}
/// The key from when Node ran this app. `node` and `cli` are where both were then.
pub(crate) fn earlier_key(id: &str, raw: &str, name: &str, node: &str, cli: &str) -> String {
    let own = json!({ "command": node, "args": [cli, "_builtin", raw] });
    key(id, "builtin", "user", cli, raw, name, &own)
}
/// Keeps the built-in servers turned on that an agent had when Node still ran this app. Their keys
/// had the places of Node and of the app in them. True when there were some.
pub fn keep_turned_on(world: &World, a: &mut Agent) -> bool {
    let Some(mut keys) = a.route_keys.clone().filter(|keys| !keys.is_empty()) else { return false };
    let dir = dirname(&world.app);
    let node = if WINDOWS { "node.exe" } else { "node" };
    // An installed app had its own. In development the window had one, and a terminal another.
    let window = join(&[&dir, "..", "apps", "desktop", "src-tauri", "runtime", node]);
    let mut nodes = vec![join(&[&dir, node]), window];
    nodes.extend(on_path(world, &[node]));
    let cli = join(&[&dir, "cli.mjs"]);
    let mut found = false;
    for r in registry(world, a).routes.iter().filter(|r| r.view.origin == "builtin") {
        let of = |node: &String| earlier_key(&a.id, &r.raw, &r.view.name, node, &cli);
        let earlier: Vec<String> = nodes.iter().map(of).collect();
        for key in keys.iter_mut().filter(|key| earlier.contains(key)) {
            key.clone_from(&r.view.key);
            found = true;
        }
    }
    if found {
        a.route_keys = Some(keys);
    }
    found
}
/// Reads the configuration only. The settings of a server never go to the interface.
pub fn registry(world: &World, a: &Agent) -> Registry {
    let mut c = Collector {
        world,
        root: &a.root,
        entries: IndexMap::new(),
        warnings: vec![],
        opencode: vec![],
        files: vec![],
        sure: true,
    };
    c.clients();
    let mut more: HashMap<String, Route> = HashMap::new();
    let tools = world.sibling("tools");
    for b in &ALL.builtins {
        let own = json!({ &b.name: { "command": tools, "args": ["_builtin", b.name] } });
        c.add("builtin", &world.app, Some(&own), "user", &[]);
        let (description, tool) = (Some(b.description.clone()), Some(b.tool.clone()));
        more.insert(format!("builtin:{}", b.name), Route { description, tool, ..Route::default() });
    }
    let source = vault::location(world);
    match vault::catalog(world) {
        Ok(all) => {
            for own in all {
                let x = &own.spec;
                let name = x["name"].as_str().unwrap_or_default();
                let spec = match x["transport"].as_str() {
                    Some("stdio") => js::row([
                        ("command", x.get("command").cloned()),
                        ("args", x.get("args").cloned()),
                        ("env_vars", x.get("env").cloned()),
                        ("revision", Some(own.id.clone().into())),
                    ]),
                    _ => js::row([
                        ("url", x.get("url").cloned()),
                        ("bearer_token_env_var", x.get("bearer").cloned()),
                        ("revision", Some(own.id.clone().into())),
                    ]),
                };
                c.add("local", &source, Some(&json!({ name: spec })), "user", &[]);
                let description = x["description"].as_str().map(str::to_owned);
                let (local_id, locked) = (Some(own.id.clone()), Some(own.locked));
                let known = Route { local_id, locked, description, ..Route::default() };
                more.insert(format!("local:{name}"), known);
            }
        }
        Err(_) => {
            c.sure = false;
            c.warnings.push(note!("catalogUnreadable"));
        }
    }
    let mut times: HashMap<&str, usize> = HashMap::new();
    for x in c.entries.values() {
        *times.entry(&x.raw).or_default() += 1;
    }
    let mut used = HashSet::new();
    let mut routes = vec![];
    for x in c.entries.values() {
        let mut name = match times[&*x.raw] {
            1 => x.raw.clone(),
            _ => [x.origin, x.scope, &x.raw].join("."),
        };
        while !used.insert(name.clone()) {
            name = format!("{}.{name}", x.origin);
        }
        let key = match x.origin {
            "builtin" => builtin_key(&a.id, &x.raw, &name),
            _ => {
                let spec = Value::Object(x.spec.clone());
                key(&a.id, x.origin, x.scope, &x.source, &x.raw, &name, &spec)
            }
        };
        let granted = a.route_keys.as_ref().is_some_and(|keys| keys.contains(&key));
        let local = inside(&a.root, &x.source);
        let view = Route {
            preset: preset_of(&x.spec).map(|p| p.id.clone()),
            name,
            origin: x.origin.to_owned(),
            scope: x.scope.to_owned(),
            project_file: local.then(|| relative(&a.root, &x.source)),
            transport: if has(&x.spec, "url") { "http" } else { "stdio" }.to_owned(),
            enabled: x.issue.is_none() && granted,
            issue: x.issue.clone(),
            key,
            ..more.remove(&format!("{}:{}", x.origin, x.raw)).unwrap_or_default()
        };
        routes.push(Entry { view, spec: x.spec.clone(), raw: x.raw.clone() });
    }
    let files = c.sure.then_some(c.files);
    Registry { routes, warnings: c.warnings, opencode: c.opencode, files }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Shown {
    pub routes: Vec<Route>,
    pub warnings: Vec<Text>,
}
/// What one answer about all agents has looked up already: most settings files are the same for
/// each. It belongs to that answer only. A request that changes something looks again.
#[derive(Default)]
pub struct Seen {
    stamps: HashMap<String, String>,
    own: Option<Vec<vault::Own>>,
}
struct Kept {
    root: String,
    keys: Option<Vec<String>>,
    own: Vec<vault::Own>,
    files: Vec<(String, String)>,
    shown: Shown,
}
/// The servers in the settings files, and which of them the agent may use now. The interface asks
/// every few seconds and one of the files is large, so they are only read again when one has
/// changed. This is for showing them. Whatever starts a server reads the files itself.
pub fn servers(world: &World, a: &Agent, seen: &mut Seen) -> Shown {
    static KEPT: LazyLock<Mutex<HashMap<String, Kept>>> = LazyLock::new(Default::default);
    if seen.own.is_none() {
        seen.own = vault::catalog(world).ok();
    }
    let mut kept = KEPT.lock();
    if let (Some(known), Some(own)) = (kept.get(&a.id), &seen.own) {
        let mut same = |(file, before): &(String, String)| {
            seen.stamps.entry(file.clone()).or_insert_with(|| stamp(file)) == before
        };
        let still = known.root == a.root && known.keys == a.route_keys && known.own == *own;
        if still && known.files.iter().all(&mut same) {
            return known.shown.clone();
        }
    }
    kept.remove(&a.id);
    drop(kept);
    // Each stamp is older than what was read, so a change in between is noticed the next time.
    let all = registry(world, a);
    let shown =
        Shown { routes: all.routes.into_iter().map(|r| r.view).collect(), warnings: all.warnings };
    if let (Some(files), Some(own)) = (all.files, seen.own.clone()) {
        let (root, keys, shown) = (a.root.clone(), a.route_keys.clone(), shown.clone());
        KEPT.lock().insert(a.id.clone(), Kept { root, keys, own, files, shown });
    }
    shown
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Routing {
    #[serde(flatten)]
    pub shown: Shown,
    /// Common programs that a Bash command can use here.
    pub commands: Vec<&'static str>,
    /// Programs that download and start servers.
    pub runners: Vec<&'static str>,
}
const COMMANDS: [&str; 10] =
    ["git", "rg", "pnpm", "npm", "node", "python3", "cargo", "go", "docker", "gh"];
pub fn routing(world: &World, a: &Agent, seen: &mut Seen) -> Routing {
    let there = |exe: &&str| program(world, &a.root, exe).is_some();
    Routing {
        shown: servers(world, a, seen),
        commands: COMMANDS.into_iter().filter(there).collect(),
        runners: runners(world, &a.root),
    }
}
pub fn runners(world: &World, root: &str) -> Vec<&'static str> {
    ["npx", "uvx"].into_iter().filter(|exe| program(world, root, exe).is_some()).collect()
}
/// Turns a server on or off for this agent, and gives back its name.
pub fn switch(world: &World, a: &mut Agent, key: &str, on: bool) -> Res<String> {
    let rows = servers(world, a, &mut Seen::default()).routes;
    let row = rows.iter().find(|r| r.key == key && (r.issue.is_none() || !on));
    let name = row.ok_or_else(|| fault!("routeUnavailable"))?.name.clone();
    let wanted = |r: &&Route| if r.key == key { on } else { r.enabled };
    a.route_keys = Some(rows.iter().filter(wanted).map(|r| r.key.clone()).collect());
    Ok(name)
}
/// Turns off every server that OpenCode would start itself.
pub fn opencode_overlay(world: &World, a: &Agent, inline: Option<&Value>) -> Res<Dict> {
    let mut names = registry(world, a).opencode;
    names.extend(object(inline).keys().cloned());
    if names.iter().any(|name| name == FREEHAND) {
        return Err(fault!("reservedName"));
    }
    Ok(names.into_iter().map(|name| (name, json!({ "enabled": false }))).collect())
}
/// Everything that is needed to reach a server, with the values of its variables.
pub fn connection(
    world: &World,
    root: &str,
    spec: &Dict,
    secret: Option<&(String, String)>,
) -> Res<Value> {
    let missing = || fault!("mcpConfigInvalid");
    let variable = |name: &str| -> Res<String> {
        let fine = js::pattern!(r"^[A-Za-z_][A-Za-z0-9_]*$").is_match(name);
        world.var(name).filter(|_| fine).map(str::to_owned).ok_or_else(missing)
    };
    let stored = |v: &Value| match (secret, v.as_str()) {
        (Some((known, value)), Some(name)) if known == name => Ok(value.clone()),
        (_, name) => variable(name.ok_or_else(missing)?),
    };
    let value = |v: &Value| -> Res<String> {
        let text = v.as_str().filter(|t| !t.contains("{file:")).ok_or_else(missing)?;
        let named = js::pattern!(r"\$\{([\w]+)\}|\{env:([\w]+)\}");
        let mut out = String::new();
        let mut from = 0;
        for m in named.captures_iter(text) {
            let whole = m.get(0).expect("the whole match");
            let name = m.get(1).or(m.get(2)).map_or("", |m| m.as_str());
            out += &text[from..whole.start()];
            out += &variable(name)?;
            from = whole.end();
        }
        Ok(out + &text[from..])
    };
    let fields = |v: Option<&Value>| -> Res<Dict> {
        object(v).iter().map(|(k, v)| Ok((k.clone(), value(v)?.into()))).collect()
    };
    let given = |a: &str, b: &str| spec.get(a).filter(|v| !v.is_null()).or_else(|| spec.get(b));
    if has(spec, "url") {
        let mut headers = fields(given("headers", "http_headers"))?;
        for (k, v) in object(spec.get("env_http_headers")) {
            headers.insert(k, variable(v.as_str().ok_or_else(missing)?)?.into());
        }
        if has(spec, "bearer_token_env_var") {
            let token = stored(&spec["bearer_token_env_var"])?;
            headers.insert("Authorization".into(), format!("Bearer {token}").into());
        }
        return Ok(json!({ "url": value(&spec["url"])?, "headers": headers, "_literal": true }));
    }
    let none = Value::Null;
    let command = spec.get("command").unwrap_or(&none);
    let mut words: Vec<&Value> = match strings(Some(command)) {
        Some(_) => command.as_array().into_iter().flatten().collect(),
        None => {
            let args = spec.get("args").filter(|v| strings(Some(v)).is_some());
            let args = args.and_then(Value::as_array).into_iter().flatten();
            [command].into_iter().chain(args).collect()
        }
    };
    let first = if words.is_empty() { &none } else { words.remove(0) };
    let exe = program(world, root, &value(first)?).ok_or_else(|| fault!("mcpCommandNotFound"))?;
    let mut env: Map<String, Value> =
        preset_of(spec).and_then(|p| p.env.clone()).unwrap_or_default();
    env.extend(fields(given("env", "environment"))?);
    for name in strings(spec.get("env_vars")).unwrap_or_default() {
        env.insert(name.to_owned(), stored(&name.into())?.into());
    }
    let args = words.into_iter().map(value).collect::<Res<Vec<_>>>()?;
    let dir = match has(spec, "cwd") {
        true => resolve(&[root, &value(&spec["cwd"])?]),
        false => root.to_owned(),
    };
    Ok(json!({ "command": exe, "args": args, "cwd": dir, "env": env, "_literal": true }))
}
/// npx and uvx download a server the first time, which can take a few minutes.
pub fn downloads(spec: &Dict) -> bool {
    let first = match spec.get("command") {
        Some(Value::Array(words)) => words.clone(),
        Some(word) => vec![word.clone()],
        None => vec![],
    };
    let loader = js::pattern!(r"(?i)(^|[\\/])(npx|uvx|bunx|uv)(\.\w+)?$");
    first.iter().filter_map(Value::as_str).any(|word| loader.is_match(word))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, stand_in, world, Desk};
    fn spec(v: Value) -> Dict {
        object(Some(&v))
    }
    /// The servers that are not from this program.
    fn own(all: Vec<Entry>) -> Vec<Entry> {
        all.into_iter().filter(|r| r.view.origin != "builtin").collect()
    }
    #[test]
    fn a_server_that_cannot_work_says_why() {
        for (v, code) in [
            (json!({ "command": "a", "enabled": false }), "sourceDisabled"),
            (json!({ "command": "a", "disabled": true }), "sourceDisabled"),
            (json!({ "url": "https://a", "oauth": {} }), "oauthRequired"),
            (json!({ "url": "https://a", "type": "sse" }), "streamableRequired"),
            (json!({ "url": "https://a", "headersHelper": "x" }), "freehandConfigRequired"),
            (json!({ "command": "a", "oauth": true }), "freehandConfigRequired"),
            (json!({ "url": "ftp://a" }), "urlInvalid"),
            (json!({ "url": "https://a", "command": "a" }), "urlInvalid"),
            (json!({}), "commandMissing"),
            (json!({ "command": [] }), "commandMissing"),
            (json!({ "command": "a", "args": [1] }), "toolConfigInvalid"),
        ] {
            let found = problem(&spec(v.clone())).unwrap_or_else(|| panic!("{v}"));
            assert_eq!(found.code(), Some(code), "{v}");
        }
        for v in [
            json!({ "command": "a", "args": ["b"], "enabled": true }),
            json!({ "command": ["a", "b"] }),
            json!({ "url": "http://a", "oauth": false }),
        ] {
            assert_eq!(problem(&spec(v)), None);
        }
    }
    #[test]
    fn both_versions_of_opencode_are_read() {
        let names = |v: Value| opencode_servers(Some(&v)).keys().cloned().collect::<Vec<_>>();
        let one = json!({ "type": "local", "command": ["a"] });
        assert_eq!(
            names(json!({ "a": one, "timeout": one, "servers": one })),
            ["a", "timeout", "servers"]
        );
        assert_eq!(
            names(json!({ "timeout": 5000, "servers": { "b": one, "2": one } })),
            ["2", "b"]
        );
        assert!(opencode_servers(None).is_empty());
    }
    #[test]
    fn the_settings_of_all_clients_are_one_list() {
        let desk = Desk::new("registry");
        let a = agent(&desk);
        let one = json!({ "command": "own" });
        let mut state = json!({ "mcpServers": { "both": one, "off": one, "no name!": one } });
        state["disabledMcpServers"] = json!(["off"]);
        state["projects"] = json!({ &a.root: { "mcpServers": { "local": one } } });
        desk.write(".claude.json", &state.to_string());
        desk.write(".codex/config.toml", "[mcp_servers.both]\nurl = 'https://example.com/mcp'\n");
        desk.write(
            ".config/opencode/opencode.jsonc",
            r#"{"mcp":{"mine":{"type":"local","command":["own"]}}, /* x */}"#,
        );
        desk.write(
            "project/.mcp.json",
            &json!({ "mcpServers": { "team": one, "not": one } }).to_string(),
        );
        desk.write("project/.claude/settings.json", r#"{"disabledMcpjsonServers":["not"]}"#);
        desk.write("project/.codex/config.toml", "this is no toml");
        let found = registry(&world(&desk, &[]), &a);
        let codes: Vec<_> = found.warnings.iter().map(|w| w.code().unwrap()).collect();
        assert_eq!(codes, ["mcpNameInvalid", "fileUnreadable"]);
        assert_eq!(found.opencode, ["mine"]);
        assert!(found.files.is_none(), "an unreadable file is looked at again the next time");
        let all = own(found.routes);
        let rows: Vec<_> = all
            .iter()
            .map(|r| (&*r.view.name, &*r.view.scope, r.view.issue.as_ref().and_then(Text::code)))
            .collect();
        let wanted = [
            ("claude.user.both", "user", None),
            ("off", "user", Some("sourceDisabled")),
            ("local", "repo", None),
            ("codex.user.both", "user", None),
            ("mine", "user", None),
            ("team", "repo", None),
            ("not", "repo", Some("sourceDisabled")),
        ];
        assert_eq!(rows, wanted);
        assert_eq!((&*all[3].view.transport, &*all[0].view.transport), ("http", "stdio"));
        assert_eq!(all[5].view.project_file.as_deref(), Some(".mcp.json"));
        assert!(all.iter().all(|r| !r.view.enabled && r.view.key.len() == 32));
    }
    #[test]
    fn a_grant_is_for_a_server_as_it_was() {
        let desk = Desk::new("grant");
        let w = world(&desk, &[]);
        let mut a = agent(&desk);
        let save = |args: &str| {
            let text =
                format!(r#"{{"mcpServers":{{"team":{{"command":"own","args":["{args}"]}}}}}}"#);
            desk.write("project/.mcp.json", &text);
        };
        save("one");
        let team = |a: &Agent| {
            let all = servers(&w, a, &mut Seen::default()).routes;
            all.into_iter().find(|r| r.name == "team").unwrap()
        };
        let key = team(&a).key;
        assert!(switch(&w, &mut a, "x", true).unwrap_err().is("routeUnavailable"));
        assert_eq!(switch(&w, &mut a, &key, true).unwrap(), "team");
        assert!(team(&a).enabled && a.route_keys == Some(vec![key.clone()]));
        // Whoever changes the file of the project does not get what the user has allowed.
        save("another");
        assert!(!team(&a).enabled && team(&a).key != key);
        save("one");
        assert!(team(&a).enabled);
        switch(&w, &mut a, &key, false).unwrap();
        assert_eq!(a.route_keys, Some(vec![]));
        assert!(!keep_turned_on(&w, &mut a));
    }
    #[test]
    fn opencode_gets_no_server_of_its_own() {
        let desk = Desk::new("overlay");
        let (w, a) = (world(&desk, &[]), agent(&desk));
        desk.write("project/opencode.json", r#"{"mcp":{"a":{"type":"local","command":["x"]}}}"#);
        let off = opencode_overlay(&w, &a, Some(&json!({ "b": {} }))).unwrap();
        assert_eq!(
            Value::Object(off),
            json!({ "a": { "enabled": false }, "b": { "enabled": false } })
        );
        let own = json!({ FREEHAND: {} });
        assert!(opencode_overlay(&w, &a, Some(&own)).unwrap_err().is("reservedName"));
    }
    #[test]
    fn a_connection_has_the_values_of_its_variables() {
        let desk = Desk::new("connection");
        let end = std::env::consts::EXE_SUFFIX;
        stand_in(&desk.at(&format!("bin/tool{end}")));
        let mut vars = vec![("PATH", desk.at("bin")), ("TOKEN", "t-1".into())];
        vars.extend(std::env::var("SystemRoot").map(|dir| ("SystemRoot", dir)));
        let vars: Vec<(&str, &str)> = vars.iter().map(|(k, v)| (*k, &**v)).collect();
        let (w, root) = (world(&desk, &vars), agent(&desk).root);
        let reach = |v: Value, secret| connection(&w, &root, &spec(v), secret);
        let secret = ("KEY".to_owned(), "s-1".to_owned());
        let web = json!({
            "url": "https://example.com/${TOKEN}", "headers": { "x": "{env:TOKEN}" },
            "env_http_headers": { "y": "TOKEN" }, "bearer_token_env_var": "KEY"
        });
        let headers = json!({ "x": "t-1", "y": "t-1", "Authorization": "Bearer s-1" });
        assert_eq!(
            reach(web.clone(), Some(&secret)).unwrap(),
            json!({ "url": "https://example.com/t-1", "headers": headers, "_literal": true })
        );
        assert!(reach(web, None).unwrap_err().is("mcpConfigInvalid"));
        let program = json!({
            "command": "tool", "args": ["-x", "${TOKEN}"], "env": { "A": "b" },
            "env_vars": ["KEY"], "cwd": "sub"
        });
        let found = reach(program, Some(&secret)).unwrap();
        assert_eq!(
            found["command"].as_str().unwrap().to_lowercase(),
            desk.at(&format!("bin/tool{end}")).to_lowercase()
        );
        assert_eq!(
            (&found["args"], &found["env"]),
            (&json!(["-x", "t-1"]), &json!({ "A": "b", "KEY": "s-1" }))
        );
        assert_eq!(found["cwd"], join(&[&root, "sub"]));
        assert_eq!(reach(json!({ "command": ["tool", "a"] }), None).unwrap()["args"], json!(["a"]));
        assert!(reach(json!({ "command": "gone" }), None).unwrap_err().is("mcpCommandNotFound"));
        assert!(reach(json!({ "command": "{file:x}" }), None).unwrap_err().is("mcpConfigInvalid"));
    }
    #[test]
    fn a_server_that_is_downloaded_first_gets_more_time() {
        for v in [json!("npx"), json!("C:\\x\\uvx.exe"), json!(["/usr/bin/bunx", "a"])] {
            assert!(downloads(&spec(json!({ "command": v }))));
        }
        assert!(!downloads(&spec(json!({ "command": "node" }))) && !downloads(&spec(json!({}))));
    }
}
