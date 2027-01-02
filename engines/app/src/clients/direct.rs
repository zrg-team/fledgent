//! The MCP servers of a project when they are not loaded on demand. Then each client starts them
//! itself, but through this program: it only gets the ID of the project and of the server. So no key is on its command
//! line or in its settings, no file of the user changes, and a server that is turned off does not
//! start any more.
use super::{
    calls::{variables, Of},
    own,
    routes::{connection, registry, Entry, Registry},
    settings::{strings, Dict},
    start::Plan,
    supply::{routed, twins},
};
use crate::{
    fault,
    fault::{Res, Text},
    home::{there, World},
    note,
    paths::WINDOWS,
    types::{Agent, Client, OnDemand},
};
use fledgent_js as js;
use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, HashSet},
    process::Command,
};

/// The word with which this program is asked to start a server.
pub const START: &str = "_server";
/// The first start of a server can download it.
pub const SECONDS: u32 = 120;

/// A server as a client starts it.
#[derive(Debug, PartialEq)]
pub struct Direct {
    pub name: String,
    pub command: String,
    pub args: Vec<String>,
    /// The names of the variables that it needs. Not every client passes all of them on.
    pub variables: Vec<String>,
}
/// Why a server only works on demand.
pub fn bound(spec: &Dict, locked: bool) -> Option<Text> {
    if locked {
        return Some(note!("mcpKeyOnDemand"));
    }
    let limits = ["enabled_tools", "disabled_tools"].iter().any(|key| js::truthy(spec.get(*key)));
    limits.then(|| note!("mcpToolsOnDemand"))
}
/// A name that every client allows and that this one does not have yet.
fn free(names: &mut HashSet<String>, raw: &str) -> String {
    let plain = js::pattern!("[^A-Za-z0-9_-]").replace_all(raw, "_").into_owned();
    let more = (2..).map(|n| format!("{plain}_{n}"));
    let name = [plain.clone()].into_iter().chain(more).find(|name| !names.contains(name));
    let name = name.expect("there is always another number");
    names.insert(name.clone());
    name
}
/// The variables that the settings of a server name.
pub(super) fn named(spec: &Dict) -> Vec<String> {
    let mut all: Vec<String> = vec![];
    let listed = strings(spec.get("env_vars")).unwrap_or_default().into_iter();
    let token = spec.get("bearer_token_env_var").and_then(Value::as_str).into_iter();
    let headers = spec.get("env_http_headers").and_then(Value::as_object).into_iter().flatten();
    let headers = headers.filter_map(|(_, v)| v.as_str());
    all.extend(listed.chain(token).chain(headers).map(str::to_owned));
    let text = js::text(spec);
    for m in js::pattern!(r"\$\{(\w+)\}|\{env:(\w+)\}").captures_iter(&text) {
        all.extend(m.get(1).or(m.get(2)).map(|m| m.as_str().to_owned()));
    }
    all
}
/// Those, and the ones that say where all settings are.
fn needed(spec: &Dict) -> Vec<String> {
    let homes = ["FLEDGENT_HOME", "FREEHAND_HOME"].into_iter();
    let homes = homes.chain(Client::ALL.iter().flat_map(|c| own(*c).variables()).copied());
    let mut all: Vec<String> = homes.map(str::to_owned).chain(named(spec)).collect();
    let mut seen = HashSet::new();
    all.retain(|name| seen.insert(name.clone()));
    all
}
/// The servers of the project that this client does not have by itself.
pub fn servers(world: &World, a: &Agent, client: Client, all: &Registry) -> Vec<Direct> {
    let works = |e: &Entry| e.view.issue.is_none() || e.view.native.is_some();
    let own = |e: &&Entry| e.view.origin == client.name() && works(e) && e.view.used != Some(false);
    let mut known: Vec<&Entry> = all.routes.iter().filter(own).collect();
    let mut names: HashSet<String> = all.named(client.name()).into_iter().collect();
    let mut out = vec![];
    for e in all.routes.iter().filter(|e| e.view.enabled && e.view.bound.is_none()) {
        if known.iter().any(|other| twins(other, e)) {
            continue;
        }
        known.push(e);
        let mut line = line(world, a, &e.view.key, None).into_iter();
        out.push(Direct {
            name: free(&mut names, &e.raw),
            command: line.next().expect("the line is not empty"),
            args: line.collect(),
            variables: needed(&e.spec),
        });
    }
    out
}
/// With which words this program is asked for one. `of` is a session that loads its servers on demand, and
/// those can also be servers of its client.
pub fn line(world: &World, a: &Agent, key: &str, of: Option<Of>) -> Vec<String> {
    let wait = world.sibling("wait");
    // It stays beside the server, with less memory than this program needs.
    let first = if there(&wait) { vec![wait, "run".into(), "--".into()] } else { vec![] };
    let own = [&*world.app, START, &a.id, key].map(str::to_owned);
    let of = of.into_iter().flat_map(|(client, set)| [client.name().into(), set.name().into()]);
    first.into_iter().chain(own).chain(of).collect()
}
/// The words after the ID and the key.
pub fn session(line: &[String]) -> Res<Option<Of>> {
    let of = match line {
        [] => return Ok(None),
        [client, set] => Client::of(client).zip(OnDemand::of(set)),
        _ => None,
    };
    of.map(Some).ok_or_else(|| fault!("commandInvalid"))
}
/// How `fledgent-wait` starts one of them.
pub fn plan(world: &World, a: &Agent, key: &str, of: Option<Of>) -> Res<Plan> {
    let all = match of {
        Some((client, set)) => routed(world, a, client, set),
        None => registry(world, a).routes,
    };
    let row = all.iter().find(|e| e.view.enabled && e.view.bound.is_none() && e.view.key == key);
    let row = row.ok_or_else(|| fault!("mcpNotEnabled"))?;
    let to = connection(world, &a.root, &row.current(), None)?;
    let mut given = variables(world, None);
    let (run, cwd) = match to["command"].as_str() {
        Some(command) => {
            let args = strings(to.get("args")).unwrap_or_default();
            let env = to["env"].as_object().into_iter().flatten();
            given.extend(env.filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_owned()))));
            let line = [command].into_iter().chain(args).map(str::to_owned).collect();
            (line, to["cwd"].as_str().unwrap_or(&a.root).to_owned())
        }
        None => {
            let target = json!({ "url": to["url"], "headers": to["headers"] });
            given.push(("FLEDGENT_REMOTE".into(), js::text(&target)));
            (vec![world.sibling("tools"), "_remote".into()], a.root.clone())
        }
    };
    // Not every server gets all keys of the client. Windows does not tell small and capital letters
    // in these names apart.
    let is = |a: &str, b: &str| if WINDOWS { a.eq_ignore_ascii_case(b) } else { a == b };
    let mut env: BTreeMap<String, Option<String>> = BTreeMap::new();
    for (name, _) in world.vars().filter(|(name, _)| !given.iter().any(|(k, _)| is(k, name))) {
        env.insert(name.to_owned(), None);
    }
    env.extend(given.into_iter().map(|(k, v)| (k, Some(v))));
    Ok(Plan { run, cwd, env, input: None, after: None, guide: None })
}
/// The same without `fledgent-wait`. This program stays beside the server then.
pub fn run(plan: &Plan) -> Res<i32> {
    let mut c = Command::new(&plan.run[0]);
    c.args(&plan.run[1..]).current_dir(&plan.cwd);
    for (name, value) in &plan.env {
        match value {
            Some(value) => c.env(name, value),
            None => c.env_remove(name),
        };
    }
    Ok(c.status()?.code().unwrap_or(1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        clients::routes::switch,
        testing::{agent, stand_in, world, Desk},
    };
    fn key(w: &World, a: &Agent, name: &str) -> String {
        let all = registry(w, a).routes;
        let found = all.iter().find(|e| e.view.name == name);
        found.unwrap_or_else(|| panic!("no server {name}")).view.key.clone()
    }
    /// Three servers of the user, one of them in two clients, and one in a file of the project.
    fn shop(name: &str) -> (Desk, World, Agent) {
        let desk = Desk::new(name);
        let a = agent(&desk);
        let docs = json!({ "command": "npx", "args": ["-y", "docs@1.2.0"] });
        let web =
            json!({ "url": "https://example.com/mcp?key=s3cret", "headers": { "x": "${KEY}" } });
        desk.write(
            ".claude.json",
            &js::text(&json!({ "mcpServers": { "docs": docs, "web": web } })),
        );
        desk.write(
            ".codex/config.toml",
            "[mcp_servers.docs]\ncommand='npx'\nargs=['-y','docs@2.0.0']\n[mcp_servers.few]\ncommand='few'\nenabled_tools=['a']\n",
        );
        let team = json!({ "mcpServers": { "team": { "command": "team" } } });
        desk.write("project/.mcp.json", &js::text(&team));
        let w = world(&desk, &[("KEY", "k-1"), ("OTHER", "o-1")]);
        (desk, w, a)
    }
    #[test]
    fn a_client_gets_what_it_does_not_have() {
        let (desk, w, mut a) = shop("direct");
        a.settings.freehand = Some(false);
        for name in ["claude.user.docs", "web", "few", "team", "repo-files"] {
            let key = key(&w, &a, name);
            switch(&w, &mut a, &key, true).unwrap();
        }
        let of = |client| servers(&w, &a, client, &registry(&w, &a));
        let names = |client| of(client).into_iter().map(|d| d.name).collect::<Vec<_>>();
        // One with a limit for its tools stays with its client.
        assert_eq!(names(Client::Claude), ["repo-files"]);
        assert_eq!(names(Client::Codex), ["web", "team", "repo-files"]);
        assert_eq!(names(Client::Opencode), ["docs", "web", "team", "repo-files"]);
        let web = of(Client::Codex).swap_remove(0);
        assert_eq!(
            (&*web.command, &web.args[..2]),
            (&*w.app, &["_server".to_owned(), a.id.clone()][..])
        );
        assert!(web.variables.contains(&"KEY".into()) && !format!("{web:?}").contains("s3cret"));
        // With the small program beside it, that one stays with the server.
        let end = std::env::consts::EXE_SUFFIX;
        let wait = desk.write(&format!("app/fledgent-wait{end}"), "");
        let web = of(Client::Codex).swap_remove(0);
        assert_eq!((web.command, &web.args[1..3]), (wait, &["--".to_owned(), w.app.clone()][..]));
    }
    #[test]
    fn a_server_starts_with_its_own_variables() {
        let (desk, mut w, mut a) = shop("start");
        let end = std::env::consts::EXE_SUFFIX;
        stand_in(&desk.at(&format!("bin/team{end}")));
        w.set("PATH", desk.at("bin"));
        let (web, team) = (key(&w, &a, "web"), key(&w, &a, "team"));
        assert!(plan(&w, &a, &web, None).unwrap_err().is("mcpNotEnabled"));
        for key in [&web, &team] {
            switch(&w, &mut a, key, true).unwrap();
        }
        let p = plan(&w, &a, &web, None).unwrap();
        assert_eq!(p.run, [w.sibling("tools"), "_remote".into()]);
        let target = js::parse(p.env["FLEDGENT_REMOTE"].as_deref().unwrap()).unwrap();
        let wanted =
            json!({ "url": "https://example.com/mcp?key=s3cret", "headers": { "x": "k-1" } });
        assert_eq!(target, wanted);
        assert_eq!((&p.env["KEY"], &p.env["OTHER"]), (&None, &None));
        let p = plan(&w, &a, &team, None).unwrap();
        assert!(p.run[0].to_lowercase().ends_with(&format!("team{end}")) && p.cwd == a.root);
        assert_eq!(p.env["PATH"], Some(desk.at("bin")));
        assert!(!p.env.contains_key("FLEDGENT_REMOTE"));
    }
    #[test]
    fn names_fit_every_client() {
        let mut names = HashSet::from(["docs".to_owned()]);
        let all = ["docs", "docs", "a.b"].map(|raw| free(&mut names, raw));
        assert_eq!(all, ["docs_2", "docs_3", "a_b"]);
    }
}
