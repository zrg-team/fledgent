//! The MCP servers that an agent can have: those in the settings of the clients and of the project,
//! those that the user added here, and the ones that come with this program.
use super::{
    direct::bound,
    held::Held,
    own,
    settings::{jsonc, object, strings, text_of, toml, Dict},
    supply::twins,
    vault,
};
use crate::{
    contracts::{preset_of, ALL, OWN_SERVERS},
    fault,
    fault::{Res, Text},
    home::World,
    note,
    paths::{basename, dirname, inside, is_absolute, join, real, relative, resolve, WINDOWS},
    programs::{on_path, program},
    project::hash,
    service::sync::is_about,
    types::{Agent, Client, Each, OnDemand},
};
use fledgent_js as js;
use indexmap::{IndexMap, IndexSet};
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::{
    borrow::Cow,
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    rc::Rc,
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
    /// Why it only works on demand. Without a reason, a client can also start it itself.
    pub bound: Option<Text>,
    /// For a server in the settings of a client: whether the sessions of this project use it.
    pub used: Option<bool>,
    /// Why its client loads it by itself, also when others are loaded on demand.
    pub native: Option<Text>,
    /// Clients that have the same server in their own settings.
    pub twins: Option<Vec<Client>>,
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
impl Entry {
    /// The settings with which it starts now.
    pub fn current(&self) -> Cow<'_, Dict> {
        let client = Client::of(&self.view.origin).map(own);
        let browser = client.filter(|own| own.is_browser(&self.raw, &self.spec));
        let current = browser.and_then(|own| own.current_browser(&self.spec));
        current.map_or(Cow::Borrowed(&self.spec), Cow::Owned)
    }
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
    /// The names in all settings files, each with the client that has it there.
    names: IndexSet<(&'static str, String)>,
    /// What was read, with its stamp. None when something could not be read.
    files: Option<Vec<(String, String)>>,
    pub(super) held: Each<Held>,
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
/// Gathers the servers of all settings files. Every client adds its own.
pub struct Collector<'a> {
    pub world: &'a World,
    pub root: &'a str,
    entries: IndexMap<String, Found>,
    warnings: Vec<Text>,
    names: IndexSet<(&'static str, String)>,
    files: Vec<(String, String)>,
    /// What was read. Two parts of a client can look at the same file.
    read: HashMap<String, Rc<Dict>>,
    sure: bool,
}
impl Collector<'_> {
    /// A missing settings folder can stand for all its files until it first appears.
    /// Record that absence before any read, so a concurrent creation invalidates the cache.
    fn watch(&mut self, file: &str) {
        let parent = dirname(file);
        if fs::symlink_metadata(&parent).is_err_and(|e| e.kind() == std::io::ErrorKind::NotFound) {
            self.files.push((parent, String::new()));
        } else {
            self.files.push((file.to_owned(), stamp(file)));
        }
    }
    pub fn read(&mut self, file: &str) -> Rc<Dict> {
        if let Some(known) = self.read.get(file) {
            return known.clone();
        }
        let found = Rc::new(self.opened(file));
        self.read.insert(file.to_owned(), found.clone());
        found
    }
    /// The heads of the files in this folder that describe agents.
    pub fn heads(&mut self, dir: &str) -> Vec<String> {
        if !is_absolute(dir) {
            return vec![];
        }
        self.watch(dir);
        let all = fs::read_dir(dir).into_iter().flatten().flatten();
        let names = all.filter_map(|x| x.file_name().into_string().ok());
        let files = names.filter(|n| n.ends_with(".md")).map(|n| join(&[dir, &n]));
        let files: Vec<String> = files.take(200).collect();
        let head = |file: &String| {
            let text = text_of(file, 1 << 20)?;
            let rest = text.trim_start_matches('\u{feff}').strip_prefix("---")?;
            Some(rest.split("\n---").next().unwrap_or(rest).to_owned())
        };
        self.files.extend(files.iter().map(|file| (file.clone(), stamp(file))));
        files.iter().filter_map(head).collect()
    }
    fn opened(&mut self, file: &str) -> Dict {
        if !is_absolute(file) {
            return Dict::new();
        }
        self.watch(file);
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
    pub fn add(
        &mut self,
        origin: &'static str,
        source: &str,
        rows: Option<&Value>,
        scope: &'static str,
        blocked: &[String],
    ) {
        for (raw, v) in object(rows) {
            self.names.insert((origin, raw.clone()));
            let fine = js::pattern!(r"^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,95}$").is_match(&raw);
            if !fine || OWN_SERVERS.contains(&&*raw) {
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
        for client in Client::ALL {
            own(*client).servers(self, false);
        }
        let freehand = join(&[&self.world.freehand(), "config.json"]);
        let servers = self.read(&freehand);
        self.add("freehand", &freehand, servers.get("mcp_servers"), "user", &[]);
        // Files of the project can only be selected explicitly. A changed entry loses its grant.
        for client in Client::ALL {
            own(*client).servers(self, true);
        }
    }
}
impl Registry {
    /// The names in the settings files of a client.
    pub fn named(&self, origin: &str) -> Vec<String> {
        self.names.iter().filter(|(own, _)| *own == origin).map(|(_, name)| name.clone()).collect()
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
fn local_spec(own: &vault::Own) -> Value {
    let x = &own.spec;
    match x["transport"].as_str() {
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
    }
}

/// A private catalog entry does not participate in the project's name allocation.
pub(crate) fn member_entry(a: &Agent, own: vault::Own) -> Entry {
    let x = &own.spec;
    let name = x["name"].as_str().unwrap_or_default().to_owned();
    let spec = local_spec(&own);
    let key = key(&a.id, "member", "user", &own.id, &name, &name, &spec);
    let spec = object(Some(&spec));
    let view = Route {
        local_id: Some(own.id),
        locked: Some(own.locked),
        description: x["description"].as_str().map(str::to_owned),
        preset: preset_of(&spec).map(|p| p.id.clone()),
        name: name.clone(),
        key,
        origin: "local".into(),
        scope: "user".into(),
        transport: if has(&spec, "url") { "http" } else { "stdio" }.into(),
        issue: problem(&spec),
        ..Route::default()
    };
    Entry { view, spec, raw: name }
}

/// The reasons for which Fledgent cannot start a server while its own client can.
const OF_CLIENT: [&str; 3] = ["oauthRequired", "streamableRequired", "freehandConfigRequired"];
/// Whether the sessions of a project use a server in the settings of a client, and why that client
/// has to load it by itself.
fn at_home(a: &Agent, x: &Found, local: bool, held: &Held) -> (Option<bool>, Option<Text>) {
    let Some(client) = Client::of(x.origin) else { return (None, None) };
    let browser = own(client).is_browser(&x.raw, &x.spec);
    // Such a project gets nothing else from its clients.
    if a.on_demand() == OnDemand::Chosen && (!browser || local) {
        return (None, None);
    }
    // The client asks the user about it. It may not have it yet, so nothing can be turned off there.
    if local {
        return (None, x.issue.is_none().then(|| note!("nativeFile")));
    }
    let code = x.issue.as_ref().map(|issue| issue.code().unwrap_or_default());
    if code.is_some_and(|code| !OF_CLIENT.contains(&code)) {
        return (None, None);
    }
    let off = a.unused.iter().flatten().any(|name| *name == unused_name(x.origin, &x.raw));
    // Not every client can leave out a server with another name.
    if !js::pattern!("^[a-zA-Z0-9_-]+$").is_match(&x.raw) {
        return (None, Some(note!("nativeName")));
    }
    let rules = ["default_tools_approval_mode", "tools"].iter().any(|k| has(&x.spec, k));
    let native = if held.server(&x.raw) || rules {
        Some(note!("nativeRules"))
    } else if x.issue.is_some() {
        x.issue.clone()
    } else {
        (browser || is_about(client, &js::text(&x.spec))).then(|| note!("nativePart"))
    };
    (Some(!off), native)
}
/// How a project remembers that it does without a server of a client.
pub fn unused_name(origin: &str, raw: &str) -> String {
    format!("{origin}/{raw}")
}
/// Reads the configuration only. The settings of a server never go to the interface.
pub fn registry(world: &World, a: &Agent) -> Registry {
    let mut c = Collector {
        world,
        root: &a.root,
        entries: IndexMap::new(),
        warnings: vec![],
        names: IndexSet::new(),
        files: vec![],
        read: HashMap::new(),
        sure: true,
    };
    c.clients();
    let held = Each::new(|client| own(client).held(&mut c));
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
                let spec = local_spec(&own);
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
    let (mut taken, nobody) = (HashSet::new(), Held::default());
    let mut routes = vec![];
    for x in c.entries.values() {
        let mut name = match times[&*x.raw] {
            1 => x.raw.clone(),
            _ => [x.origin, x.scope, &x.raw].join("."),
        };
        while !taken.insert(name.clone()) {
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
        let more = more.remove(&format!("{}:{}", x.origin, x.raw)).unwrap_or_default();
        let of = Client::of(x.origin).map_or(&nobody, |client| &held[client]);
        let (used, native) = at_home(a, x, local, of);
        let view = Route {
            used,
            native,
            bound: bound(&x.spec, more.locked == Some(true)),
            preset: preset_of(&x.spec).map(|p| p.id.clone()),
            name,
            origin: x.origin.to_owned(),
            scope: x.scope.to_owned(),
            project_file: local.then(|| relative(&a.root, &x.source)),
            transport: if has(&x.spec, "url") { "http" } else { "stdio" }.to_owned(),
            enabled: x.issue.is_none() && granted,
            issue: x.issue.clone(),
            key,
            ..more
        };
        routes.push(Entry { view, spec: x.spec.clone(), raw: x.raw.clone() });
    }
    let files = c.sure.then_some(c.files);
    let of = |e: &Entry| Client::of(&e.view.origin).filter(|_| e.starts());
    let same = |e: &Entry| {
        let others = routes.iter().filter(|o| o.view.key != e.view.key && twins(o, e));
        let mut all: Vec<Client> = others.filter_map(of).collect();
        all.dedup();
        Some(all).filter(|all| !all.is_empty() && e.view.enabled)
    };
    let found: Vec<Option<Vec<Client>>> = routes.iter().map(same).collect();
    routes.iter_mut().zip(found).for_each(|(e, twins)| e.view.twins = twins);
    Registry { routes, warnings: c.warnings, names: c.names, files, held }
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct Shown {
    pub routes: Vec<Route>,
    pub warnings: Vec<Text>,
    /// They do not allow the server of Fledgent, so they load everything themselves.
    pub refusing: Vec<Client>,
    /// The skills that a client has rules of its own for.
    pub own_skills: BTreeMap<Client, Vec<String>>,
}
/// What one answer about all agents has looked up already: most settings files are the same for
/// each. It belongs to that answer only. A request that changes something looks again.
#[derive(Default)]
pub struct Seen {
    stamps: HashMap<String, String>,
    own: Option<Vec<vault::Own>>,
}
type Set = (Option<Vec<String>>, Option<Vec<String>>, OnDemand);
fn set_of(a: &Agent) -> Set {
    (a.route_keys.clone(), a.unused.clone(), a.on_demand())
}
struct Kept {
    root: String,
    /// Everything of the agent that counts here.
    set: Set,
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
        let still = known.root == a.root && known.set == set_of(a) && known.own == *own;
        if still && known.files.iter().all(&mut same) {
            return known.shown.clone();
        }
    }
    kept.remove(&a.id);
    drop(kept);
    // Each stamp is older than what was read, so a change in between is noticed the next time.
    let all = registry(world, a);
    let rules = |(c, held): (Client, &Held)| (c, held.skills.clone());
    let shown = Shown {
        refusing: all.held.iter().filter(|(_, held)| held.all).map(|(c, _)| c).collect(),
        own_skills: all.held.iter().map(rules).filter(|(_, own)| !own.is_empty()).collect(),
        routes: all.routes.into_iter().map(|r| r.view).collect(),
        warnings: all.warnings,
    };
    if let (Some(files), Some(own)) = (all.files, seen.own.clone()) {
        let (root, set, shown) = (a.root.clone(), set_of(a), shown.clone());
        KEPT.lock().insert(a.id.clone(), Kept { root, set, own, files, shown });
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
/// Lets the sessions of a project use a server of a client or not, and gives back its name. The
/// settings of the client stay as they are. One that is not used is not for all clients either.
pub fn use_own(world: &World, a: &mut Agent, key: &str, used: bool) -> Res<String> {
    let rows = registry(world, a).routes;
    let row = rows.iter().find(|r| r.view.key == key && r.view.used.is_some());
    let row = row.ok_or_else(|| fault!("routeUnavailable"))?;
    let name = unused_name(&row.view.origin, &row.raw);
    let mut all = a.unused.take().unwrap_or_default();
    all.retain(|known| *known != name);
    if !used {
        all.push(name);
        if let Some(keys) = &mut a.route_keys {
            keys.retain(|known| known != key);
        }
    }
    a.unused = Some(all).filter(|all| !all.is_empty());
    Ok(row.view.name.clone())
}
/// Turns a server on or off for this agent, and gives back its name.
pub fn switch(world: &World, a: &mut Agent, key: &str, on: bool) -> Res<String> {
    let rows = servers(world, a, &mut Seen::default()).routes;
    let row = rows.iter().find(|r| r.key == key && (r.issue.is_none() || !on));
    let name = row.ok_or_else(|| fault!("routeUnavailable"))?.name.clone();
    let wanted = |r: &&Route| if r.key == key { on } else { r.enabled };
    a.route_keys = Some(rows.iter().filter(wanted).map(|r| r.key.clone()).collect());
    // Whatever all clients get, its own client gets as well.
    if on && rows.iter().any(|r| r.key == key && r.used == Some(false)) {
        use_own(world, a, key, true)?;
    }
    Ok(name)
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
    fn missing_settings_share_one_directory_check_and_new_permissions_are_seen() {
        let desk = Desk::new("missing-settings");
        let w = world(&desk, &[]);
        let a = agent(&desk);
        let mut seen = Seen::default();
        servers(&w, &a, &mut seen);
        servers(&w, &a, &mut seen);
        assert!(seen.stamps.contains_key(&desk.at("project/.codex")));
        assert!(!seen.stamps.contains_key(&desk.at("project/.codex/config.toml")));
        let visible =
            || servers(&w, &a, &mut Seen::default()).routes.iter().any(|r| r.name == "new");
        assert!(!visible());
        let file = desk.write("project/.codex/config.toml", "[mcp_servers.new]\ncommand = 'own'\n");
        assert!(visible());
        fs::remove_file(file).unwrap();
        assert!(!visible());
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
        assert_eq!(found.named("opencode"), ["mine"]);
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
