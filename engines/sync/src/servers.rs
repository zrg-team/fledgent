//! Compares the MCP servers in the settings of the clients. These settings can hold keys, so an
//! answer only has names, versions and whether something is equal, and never a value.
use crate::{hash, pair::State};
use fledgent_clients::Client;
use serde::Serialize;
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};

/// A server as one client has it.
pub struct Server<'a> {
    /// None for one that was added in Fledgent, which is for all of them.
    pub client: Option<Client>,
    pub name: &'a str,
    /// The entry in the list of known servers.
    pub preset: Option<&'a str>,
    /// Changes with every setting, and does not tell what they are.
    pub key: &'a str,
    /// The user has not turned it off there.
    pub on: bool,
    /// Every client gets this one, whatever its own settings say.
    pub shared: bool,
    pub spec: &'a Map<String, Value>,
}
/// What is not the same.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum What {
    /// They only have the name in common.
    Another,
    Version,
    Address,
    Arguments,
    Folder,
    /// Names of variables or headers that only one side has.
    Names,
    /// The same names with other values.
    Values,
    Tools,
    /// It is turned off for one of them.
    Off,
}
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Part {
    pub what: What,
    /// Which variables, headers or tools.
    pub names: Vec<String>,
}
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Side {
    pub clients: Vec<Client>,
    /// Which of the servers.
    pub servers: Vec<usize>,
    pub version: Option<String>,
}
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Gap {
    /// Another one as soon as one of its servers has changed.
    pub id: String,
    pub state: State,
    pub name: String,
    pub sides: Vec<Side>,
    pub without: Vec<Client>,
    pub parts: Vec<Part>,
}

/// What comes of a comparison.
#[derive(Debug, Default, PartialEq)]
pub struct Compared {
    /// How many servers every client has, or reaches.
    pub same: usize,
    pub gaps: Vec<Gap>,
}

/// What starts a package, and the word behind it that is not the package yet.
const RUNNERS: [(&str, &str); 7] = [
    ("npx", ""),
    ("bunx", ""),
    ("uvx", ""),
    ("pnpx", ""),
    ("pnpm", "dlx"),
    ("yarn", "dlx"),
    ("pipx", "run"),
];
/// Everything about a server that is compared, each in one form for all clients.
#[derive(Default)]
struct Form {
    /// What it is, without its version and its arguments. Two with the same are the same server.
    is: String,
    version: String,
    address: String,
    arguments: Vec<String>,
    folder: String,
    /// Variables and headers. A value that is taken from a variable is written in one way.
    values: BTreeMap<String, String>,
    /// Those that it may use, and those that it may not.
    tools: [BTreeSet<String>; 2],
}
fn texts(v: Option<&Value>) -> Vec<String> {
    let list = v.and_then(Value::as_array).into_iter().flatten();
    list.filter_map(Value::as_str).map(str::to_owned).collect()
}
/// `${NAME}`, `$NAME` and `{env:NAME}` all mean the value of a variable.
fn value(v: &Value) -> String {
    let text = v.as_str().map_or_else(|| v.to_string(), str::to_owned);
    let name = |s: &str| {
        let end = s.find(|c: char| !(c.is_alphanumeric() || c == '_')).unwrap_or(s.len());
        (end > 0).then(|| (s[..end].to_owned(), end))
    };
    let (mut out, mut rest) = (String::new(), &*text);
    while let Some(at) = rest.find(['$', '{']) {
        out += &rest[..at];
        let from = &rest[at..];
        let start = ["${env:", "${", "{env:", "$"].into_iter().find(|s| from.starts_with(s));
        let found = start.and_then(|s| Some((s, name(&from[s.len()..])?)));
        let Some((start, (name, len))) = found else {
            out += &from[..1];
            rest = &from[1..];
            continue;
        };
        out += &format!("${{{name}}}");
        rest = &from[start.len() + len..];
        if start.contains('{') {
            rest = rest.split_once('}').map_or("", |(_, after)| after);
        }
    }
    out + rest
}
/// The name of a package without its version.
fn package(word: &str) -> (&str, &str) {
    // The name itself can begin with this sign.
    let at = word.char_indices().skip(1).find(|(_, c)| *c == '@').map(|(i, _)| i);
    let python = word.find("==");
    match (at, python) {
        (_, Some(i)) => (&word[..i], &word[i + 2..]),
        (Some(i), _) => (&word[..i], &word[i + 1..]),
        _ => (word, ""),
    }
}
fn form(s: &Server) -> Form {
    let mut f = Form::default();
    let get = |key: &str| s.spec.get(key);
    if let Some(url) = get("url").and_then(Value::as_str) {
        let (address, _) = url.split_once(['?', '#']).unwrap_or((url, ""));
        let (kind, rest) = address.split_once("://").unwrap_or(("", address));
        let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
        let host = host.rsplit('@').next().unwrap_or(host).to_lowercase();
        f.is = format!("{kind}://{host}/{}", path.trim_end_matches('/'));
        f.address = value(&Value::String(url.trim_end_matches('/').to_owned()));
    } else {
        let mut line = match get("command") {
            Some(Value::String(one)) => vec![one.clone()],
            list => texts(list),
        };
        line.extend(texts(get("args")));
        let short = |word: &str| {
            let name = word.rsplit(['/', '\\']).next().unwrap_or(word).to_lowercase();
            let end = [".exe", ".cmd", ".bat"].iter().find_map(|end| name.strip_suffix(end));
            end.unwrap_or(&name).to_owned()
        };
        // Windows needs this in front of a program that is a script.
        if line.len() > 2 && short(&line[0]) == "cmd" && line[1].eq_ignore_ascii_case("/c") {
            line.drain(..2);
        }
        let first = line.first().map(|word| short(word)).unwrap_or_default();
        let runner = RUNNERS.iter().find(|(name, next)| {
            *name == first && (next.is_empty() || line.get(1).is_some_and(|w| w == next))
        });
        let from = 1 + usize::from(runner.is_some_and(|(_, next)| !next.is_empty()));
        let at = runner.and_then(|_| {
            Some(from + line.get(from..)?.iter().position(|word| !word.starts_with('-'))?)
        });
        match at {
            Some(at) => {
                let (name, version) = package(&line[at]);
                f.is = format!("package {}", name.to_lowercase());
                f.version = version.to_owned();
                f.arguments = line.split_off(at + 1);
            }
            None => {
                line.iter_mut().take(1).for_each(|word| *word = short(word));
                f.is = line.join("\n");
            }
        }
    }
    if ["latest", "*"].contains(&&*f.version) {
        f.version.clear();
    }
    f.folder = get("cwd").map(value).unwrap_or_default();
    for key in ["env", "environment", "headers", "http_headers"] {
        for (name, v) in get(key).and_then(Value::as_object).into_iter().flatten() {
            f.values.insert(name.clone(), value(v));
        }
    }
    for name in texts(get("env_vars")) {
        let own = format!("${{{name}}}");
        f.values.insert(name, own);
    }
    for (name, v) in get("env_http_headers").and_then(Value::as_object).into_iter().flatten() {
        f.values.insert(name.clone(), format!("${{{}}}", v.as_str().unwrap_or_default()));
    }
    if let Some(name) = get("bearer_token_env_var").and_then(Value::as_str) {
        f.values.insert("Authorization".into(), format!("Bearer ${{{name}}}"));
    }
    f.tools = ["enabled_tools", "disabled_tools"].map(|key| texts(get(key)).into_iter().collect());
    f
}
/// What is different between two of them. Nothing in it is a value.
fn parts(a: (&Server, &Form), b: (&Server, &Form)) -> Vec<Part> {
    let mut all = vec![];
    let mut add = |what, names: Vec<String>| all.push(Part { what, names });
    let ((s, a), (t, b)) = (a, b);
    if a.is != b.is && (s.preset.is_none() || s.preset != t.preset) {
        add(What::Another, vec![]);
    } else {
        if a.version != b.version {
            add(What::Version, vec![]);
        }
        if a.address != b.address || (a.is != b.is && a.version == b.version) {
            add(What::Address, vec![]);
        }
        if a.arguments != b.arguments {
            add(What::Arguments, vec![]);
        }
        if a.folder != b.folder {
            add(What::Folder, vec![]);
        }
        let names = |f: &Form| f.values.keys().cloned().collect::<BTreeSet<_>>();
        let (one, other) = (names(a), names(b));
        if one != other {
            add(What::Names, one.symmetric_difference(&other).cloned().collect());
        }
        let changed = |name: &&String| a.values[*name] != b.values[*name];
        let changed: Vec<String> = one.intersection(&other).filter(changed).cloned().collect();
        if !changed.is_empty() {
            add(What::Values, changed);
        }
        if a.tools != b.tools {
            let of = |i: usize| a.tools[i].symmetric_difference(&b.tools[i]).cloned();
            add(What::Tools, of(0).chain(of(1)).collect::<BTreeSet<_>>().into_iter().collect());
        }
    }
    if s.on != t.on {
        add(What::Off, vec![]);
    }
    all
}
/// Whether both are the same server, also with other settings.
pub fn same(a: &Server, b: &Server) -> bool {
    form(a).is == form(b).is || (a.preset.is_some() && a.preset == b.preset)
}
/// `clients` are those on this computer.
pub fn compare(servers: &[Server], clients: &[Client]) -> Compared {
    let forms: Vec<Form> = servers.iter().map(form).collect();
    let here = |c: Client| clients.contains(&c);
    let mut groups: Vec<Vec<usize>> = vec![];
    for (i, s) in servers.iter().enumerate().filter(|(_, s)| s.client.is_none_or(here)) {
        let twin = |j: &usize| {
            let same = servers[*j].name == s.name && forms[*j].is == forms[i].is;
            same && (servers[*j].client == s.client || s.shared || servers[*j].shared)
        };
        match groups.iter_mut().find(|g| g.iter().any(twin)) {
            Some(g) => g.push(i),
            None => groups.push(vec![i]),
        }
    }
    let same = |i: usize, j: usize| {
        let (a, b) = (&servers[i], &servers[j]);
        forms[i].is == forms[j].is || (a.preset.is_some() && a.preset == b.preset)
    };
    let named = |i: usize, j: usize| servers[i].name == servers[j].name;
    // First what surely is the same server, then what only has the same name. A client that has two of
    // them wants both, so they stay apart.
    let rules: [&dyn Fn(usize, usize) -> bool; 3] =
        [&|i, j| same(i, j) && named(i, j), &same, &named];
    for rule in rules {
        let mut at = 0;
        while at < groups.len() {
            let fits = |g: &Vec<usize>| {
                let apart = !g
                    .iter()
                    .any(|i| groups[at].iter().any(|j| servers[*i].client == servers[*j].client));
                apart && g.iter().any(|i| groups[at].iter().any(|j| rule(*i, *j)))
            };
            match groups.iter().skip(at + 1).position(fits) {
                Some(more) => {
                    let more = groups.remove(at + 1 + more);
                    groups[at].extend(more);
                }
                None => at += 1,
            }
        }
    }
    let (mut same, mut gaps) = (0, vec![]);
    for mut group in groups {
        group.sort_unstable();
        // Every client reaches a server that is shared, so nobody misses it.
        if group.iter().any(|i| servers[*i].shared) {
            same += 1;
            continue;
        }
        // Whatever comes later in the settings of a client is what it uses.
        let last =
            |i: &usize| !group.iter().any(|j| j > i && servers[*j].client == servers[*i].client);
        let used: Vec<usize> = group.iter().copied().filter(last).collect();
        let of = |i: usize| (&servers[i], &forms[i]);
        let mut sides: Vec<Side> = vec![];
        let mut found: Vec<Part> = vec![];
        for i in used.iter().copied() {
            let equal = |s: &&mut Side| parts(of(s.servers[0]), of(i)).is_empty();
            if let Some(s) = sides.iter_mut().find(equal) {
                s.clients.extend(servers[i].client);
                s.servers.push(i);
                continue;
            }
            if let Some(first) = sides.first() {
                for part in parts(of(first.servers[0]), of(i)) {
                    match found.iter_mut().find(|p| p.what == part.what) {
                        Some(known) => {
                            known.names.extend(part.names);
                            known.names.sort_unstable();
                            known.names.dedup();
                        }
                        None => found.push(part),
                    }
                }
            }
            let version = Some(forms[i].version.clone()).filter(|v| !v.is_empty());
            sides.push(Side {
                clients: servers[i].client.into_iter().collect(),
                servers: vec![i],
                version,
            });
        }
        found.sort_by_key(|p| p.what);
        let has = |c: &Client| group.iter().any(|i| servers[*i].client == Some(*c));
        let without: Vec<Client> = clients.iter().copied().filter(|c| !has(c)).collect();
        let state = match sides.len() {
            0 => continue,
            1 if without.is_empty() => {
                same += 1;
                continue;
            }
            // Nobody misses what its only client has turned off.
            1 if !servers[used[0]].on => continue,
            1 => State::Missing,
            _ => State::Differs,
        };
        let mut keys: Vec<&str> = used.iter().map(|i| servers[*i].key).collect();
        keys.sort_unstable();
        keys.insert(0, "server");
        let id = hash(&keys.join("\n"));
        let name = servers[used[0]].name.to_owned();
        gaps.push(Gap { id, state, name, sides, without, parts: found });
    }
    gaps.sort_by(|a, b| a.state.cmp(&b.state).then_with(|| a.name.cmp(&b.name)));
    Compared { same, gaps }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    const A: Client = Client::ALL[0];
    const B: Client = Client::ALL[1];
    const C: Client = Client::ALL[2];
    fn look(list: &[(Client, &str, Value)], all: &[Client]) -> Vec<Gap> {
        let keys: Vec<String> = list.iter().map(|x| hash(&format!("{:?}", x.2))).collect();
        let servers: Vec<Server> = list
            .iter()
            .zip(&keys)
            .map(|((client, name, spec), key)| Server {
                client: Some(*client).filter(|_| spec["own"] != json!(true)),
                name,
                preset: spec["preset"].as_str(),
                key,
                on: spec["enabled"] != json!(false),
                shared: spec["shared"] == json!(true),
                spec: spec.as_object().unwrap(),
            })
            .collect();
        compare(&servers, all).gaps
    }
    fn what(gaps: &[Gap]) -> Vec<What> {
        gaps.iter().flat_map(|g| g.parts.iter().map(|p| p.what)).collect()
    }
    #[test]
    fn each_client_writes_the_same_server_in_its_own_way() {
        let list = [
            (
                A,
                "docs",
                json!({ "command": "npx", "args": ["-y", "@up/docs@latest"], "env": { "KEY": "${KEY}" } }),
            ),
            (
                B,
                "docs",
                json!({ "command": "npx.cmd", "args": ["-y", "@up/docs"], "env_vars": ["KEY"] }),
            ),
            (
                C,
                "docs",
                json!({ "command": ["cmd", "/c", "npx", "-y", "@up/docs"], "environment": { "KEY": "{env:KEY}" } }),
            ),
            (
                A,
                "web",
                json!({ "url": "https://User@Host.com/mcp/", "headers": { "Authorization": "Bearer ${T}" } }),
            ),
            (B, "web", json!({ "url": "https://User@Host.com/mcp", "bearer_token_env_var": "T" })),
            (
                C,
                "web",
                json!({ "url": "https://User@Host.com/mcp", "headers": { "Authorization": "Bearer $T" } }),
            ),
        ];
        assert_eq!(look(&list, &[A, B, C]), []);
    }
    #[test]
    fn a_server_can_be_missing_or_different() {
        let of = |v: &str| json!({ "command": "npx", "args": ["-y", v] });
        let gaps = look(&[(A, "docs", of("docs@1.2")), (B, "docs", of("docs@2.0"))], &[A, B, C]);
        assert_eq!((gaps.len(), gaps[0].state, &*gaps[0].without), (1, State::Differs, &[C][..]));
        assert_eq!(what(&gaps), [What::Version]);
        let versions: Vec<_> = gaps[0].sides.iter().map(|s| s.version.as_deref()).collect();
        assert_eq!(versions, [Some("1.2"), Some("2.0")]);
        // Another name does not make it another server.
        let gaps = look(&[(A, "docs", of("docs")), (B, "more-docs", of("docs"))], &[A, B, C]);
        assert_eq!((gaps[0].state, &*gaps[0].without), (State::Missing, &[C][..]));
        // Two servers with one name are only alike in that.
        let gaps = look(
            &[(A, "docs", of("docs")), (B, "docs", json!({ "command": "docs-server" }))],
            &[A, B],
        );
        assert_eq!(what(&gaps), [What::Another]);
        // Whoever has the same package twice wants both.
        let with = |db: &str| json!({ "command": "npx", "args": ["db", db] });
        let list = [
            (A, "one", with("one")),
            (A, "two", with("two")),
            (B, "one", with("one")),
            (B, "two", with("two")),
        ];
        assert_eq!(look(&list, &[A, B]), []);
    }
    #[test]
    fn every_setting_counts() {
        let url = |more: Value| {
            let mut all = json!({ "url": "https://a.com/mcp" });
            all.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
            all
        };
        let differs =
            |more: Value| what(&look(&[(A, "a", url(json!({}))), (B, "a", url(more))], &[A, B]));
        assert_eq!(differs(json!({ "enabled_tools": ["read"] })), [What::Tools]);
        assert_eq!(differs(json!({ "enabled": false })), [What::Off]);
        assert_eq!(differs(json!({ "headers": { "X": "1" } })), [What::Names]);
        assert_eq!(differs(json!({ "url": "https://a.com/mcp?all=1" })), [What::Address]);
        assert_eq!(differs(json!({ "cwd": "/tmp", "timeout": 9 })), [What::Folder]);
        let run = |arg: &str| json!({ "command": "npx", "args": ["a", arg] });
        assert_eq!(
            what(&look(&[(A, "a", run("x")), (B, "a", run("y"))], &[A, B])),
            [What::Arguments]
        );
        // The later settings of a client count.
        let list = [(A, "a", run("x")), (A, "a", run("y")), (B, "a", run("y"))];
        assert_eq!(look(&list, &[A, B]), []);
    }
    #[test]
    fn nobody_misses_what_is_off_or_what_everybody_reaches() {
        let run = json!({ "command": "npx", "args": ["a"] });
        assert_eq!(look(&[(A, "a", run.clone())], &[A, B]).len(), 1);
        let mut off = run.clone();
        off["enabled"] = json!(false);
        assert_eq!(look(&[(A, "a", off)], &[A, B]), []);
        let mut shared = run;
        shared["shared"] = json!(true);
        assert_eq!(look(&[(A, "a", shared.clone())], &[A, B]), []);
        // One that was added in Fledgent, and the one of a client that is the same.
        shared["own"] = json!(true);
        let own = json!({ "command": "npx", "args": ["a"] });
        assert_eq!(look(&[(A, "a", own), (A, "a", shared)], &[A, B]), []);
        // One that is not on this computer has nothing to miss.
        assert_eq!(look(&[(A, "a", json!({ "command": "x" }))], &[A]), []);
    }
    #[test]
    fn no_key_is_in_an_answer() {
        let key = |k: &str| {
            json!({
                "command": "npx", "args": ["a", format!("--key={k}")],
                "env": { "TOKEN": k }, "headers": { "Authorization": format!("Bearer {k}") }
            })
        };
        let url = |k: &str| json!({ "url": format!("https://{k}@a.com/{k}/mcp?key={k}") });
        let list = [
            (A, "a", key("secret-1")),
            (B, "a", key("secret-2")),
            (A, "b", url("secret-1")),
            (B, "b", url("secret-2")),
        ];
        let text = serde_json::to_string(&look(&list, &[A, B, C])).unwrap();
        assert!(text.contains("TOKEN") && !text.contains("secret"), "{text}");
    }
    #[test]
    fn variables_are_written_in_one_way() {
        let of = |text: &str| value(&json!(text));
        assert_eq!(of("a ${X} b $Y c {env:Z}"), "a ${X} b ${Y} c ${Z}");
        assert_eq!(of("${X:-other}!"), "${X}!");
        assert_eq!(of("costs 5$ {} {a}"), "costs 5$ {} {a}");
        assert_eq!(value(&json!(5)), "5");
        assert_eq!(package("@scope/name@1.2"), ("@scope/name", "1.2"));
        assert_eq!((package("name"), package("tool==3")), (("name", ""), ("tool", "3")));
    }
}
