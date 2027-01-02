//! Calls to MCP servers. The Python program of Freehand talks to the server, for one call or for
//! the list of its tools.
use super::{
    approval,
    broker::{ask_session, Keys},
    direct,
    members::{self, Member, Right, SESSION_MEMBER},
    profile::{freehand_file, python},
    routes::{connection, downloads, registry, Entry},
    supply::routed,
    vault,
    vault::{Opener, Secret, Vault},
};
use crate::{
    fault,
    fault::Res,
    home::World,
    programs::{run, Job},
    schema,
    types::{Agent, Client, OnDemand},
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{collections::HashMap, time::Duration};
use zeroize::Zeroizing;

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Reply {
    pub text: String,
    pub failed: bool,
}
type Named = Option<(String, String)>;

fn arguments(world: &World) -> Vec<String> {
    let file = freehand_file(world);
    ["-ISB", "-X", "utf8", &file, "--mcp-client"].map(str::to_owned).to_vec()
}
fn input(
    world: &World,
    root: &str,
    row: &Entry,
    secret: &Named,
    request: Value,
) -> Res<Zeroizing<String>> {
    let mut all = Map::new();
    if let Value::Object(request) = request {
        all.extend(request);
    }
    let name = if row.view.origin == "freehand" { &row.raw } else { "" };
    all.insert("name".into(), name.into());
    all.insert("spec".into(), connection(world, root, &row.current(), secret.as_ref())?);
    for (to, from) in [("allow", "enabled_tools"), ("deny", "disabled_tools")] {
        if let Some(list) = row.spec.get(from) {
            all.insert(to.into(), list.clone());
        }
    }
    Ok(Zeroizing::new(js::text(&all)))
}
fn redact(text: String, secret: &Named) -> String {
    let Some((_, value)) = secret else { return text };
    let quoted = js::text(value.as_str());
    text.replace(value, "[redacted]").replace(&quoted[1..quoted.len() - 1], "[redacted]")
}
/// Not every server gets all keys of the client and its other settings. The variables that are
/// meant for a server are part of the input above.
pub(super) fn variables(world: &World, session: Option<(&str, &str)>) -> Vec<(String, String)> {
    const NAMES: [&str; 23] = [
        "HOME",
        "USERPROFILE",
        "PATH",
        "LANG",
        "LC_ALL",
        "TMPDIR",
        "TEMP",
        "TMP",
        "SystemRoot",
        "COMSPEC",
        "PATHEXT",
        "APPDATA",
        "LOCALAPPDATA",
        "XDG_CONFIG_HOME",
        "FREEHAND_HOME",
        "FLEDGENT_SESSION_AGENT",
        "FLEDGENT_SESSION_CLIENT",
        "NO_PROXY",
        "HTTPS_PROXY",
        "HTTP_PROXY",
        "SSL_CERT_FILE",
        "SSL_CERT_DIR",
        "no_proxy",
    ];
    let known = NAMES.iter().filter_map(|name| Some((*name, world.var(name)?)));
    // The last one asks servers not to send usage statistics.
    let own = [("FREEHAND_MCP_AUTOLOGIN", "0"), ("DO_NOT_TRACK", "1")];
    let mut all: Vec<(String, String)> =
        own.into_iter().chain(known).map(|(k, v)| (k.to_owned(), v.to_owned())).collect();
    if let Some((agent, client)) = session {
        all.retain(|(k, _)| !k.starts_with("FLEDGENT_SESSION_"));
        all.push(("FLEDGENT_SESSION_AGENT".into(), agent.to_owned()));
        all.push(("FLEDGENT_SESSION_CLIENT".into(), client.to_owned()));
    }
    all
}
/// `freehand mcp …`: the enabled servers, the tools of one, or a call. A session that holds keys
/// passes them with the name of its client.
pub fn execute(
    world: &World,
    a: &Agent,
    params: &[String],
    keys: Option<(&HashMap<String, Secret>, &str)>,
    of: Of,
) -> Res<Reply> {
    if keys.is_none() && world.var(SESSION_MEMBER).is_some() {
        return ask_session(world, params);
    }
    dispatch(world, a, params, keys, Asker::Session(of))
}
/// The client of a session, and how it gets servers since it began.
pub type Of = (Client, OnDemand);
/// A server that the session keeps open itself. This is what it needs to know for one question, after
/// everything has been checked here.
pub fn kept(world: &World, a: &Agent, params: &[String], of: Of) -> Res<Option<Value>> {
    let part = |i: usize| params.get(i).map(String::as_str).filter(|v| !v.is_empty());
    let (Some(action @ ("call" | "tools")), Some(name)) = (part(0), part(1)) else {
        return Ok(None);
    };
    let routes = routed(world, a, of.0, of.1);
    let row = routes.into_iter().find(|r| r.view.enabled && r.view.name == name);
    // The others need a key or a check of this program for each call.
    let Some(row) = row.filter(|r| r.view.bound.is_none() && r.view.locked != Some(true)) else {
        return Ok(None);
    };
    if params.len() > 4 || (action == "call" && part(2).is_none()) {
        return Ok(None);
    }
    let body = js::parse(part(3).unwrap_or("{}")).ok().filter(Value::is_object);
    let body = body.ok_or_else(|| fault!("jsonObjectRequired"))?;
    Ok(Some(json!({
        "action": action, "server": row.view.name, "key": row.view.key,
        "run": direct::line(world, a, &row.view.key, Some(of)), "tool": part(2), "arguments": body,
    })))
}
enum Asker<'a> {
    Session(Of),
    Member(Access<'a>),
}

pub(super) struct Access<'a> {
    pub member: &'a Member,
    pub live: &'a dyn Fn() -> bool,
    pub current: &'a dyn Fn() -> Res<Agent>,
}

pub(super) fn as_member(
    world: &World,
    a: &Agent,
    params: &[String],
    keys: &Keys,
    client: &str,
    access: Access,
) -> Res<Reply> {
    dispatch(world, a, params, Some((keys, client)), Asker::Member(access))
}

fn dispatch(
    world: &World,
    a: &Agent,
    params: &[String],
    keys: Option<(&Keys, &str)>,
    asker: Asker,
) -> Res<Reply> {
    let part = |i: usize| params.get(i).map(String::as_str);
    let (routes, access) = match asker {
        Asker::Member(auth) => (auth.member.routes(world, a)?, Some(auth)),
        Asker::Session((_, OnDemand::Off)) => return Err(fault!("mcpNative")),
        Asker::Session((client, set)) => (routed(world, a, client, set), None),
    };
    let action = part(0).filter(|v| !v.is_empty()).unwrap_or("list");
    if action == "list" {
        let on = routes.iter().filter(|r| r.view.enabled).map(|r| &r.view.name);
        let text = js::text(&on.collect::<Vec<_>>()) + "\n";
        return Ok(Reply { text, failed: false });
    }
    let row = routes.iter().find(|r| r.view.enabled && Some(&*r.view.name) == part(1));
    let row = row.ok_or_else(|| fault!("mcpNotEnabled"))?;
    let tool = part(2).filter(|v| !v.is_empty());
    let fine = match action {
        "call" => params.len() <= 4 && tool.is_some(),
        "tools" => params.len() <= 3,
        _ => false,
    };
    if !fine {
        let usage =
            "freehand mcp tools SERVER [TOOL] | freehand mcp call SERVER TOOL [JSON]".to_owned();
        return Err(fault::Fault(fault::Text::Plain(usage)));
    }
    let locked = row.view.locked == Some(true);
    if locked && keys.is_none() {
        return ask_session(world, params);
    }
    let secret = keys.and_then(|(keys, _)| keys.get(&row.view.key));
    if keys.is_some() && (locked != secret.is_some() || (!locked && access.is_none())) {
        return Err(fault!("permissionChanged"));
    }
    let secret: Named = secret.map(|secret| vault::pair(secret)).transpose()?;
    let listed = |key: &str| super::settings::strings(row.spec.get(key));
    if let Some(tool) = tool {
        let on = listed("enabled_tools").is_none_or(|all| all.contains(&tool));
        if !on || listed("disabled_tools").is_some_and(|all| all.contains(&tool)) {
            return Err(fault!("toolDisabled"));
        }
    }
    let body = js::parse(part(3).unwrap_or("{}")).ok().filter(Value::is_object);
    let body = body.ok_or_else(|| fault!("jsonObjectRequired"))?;
    let mut request = json!({ "action": action, "arguments": body });
    if let Some(tool) = tool {
        request["tool"] = tool.into();
    }
    let (python, args) = (python(world, &a.root)?, arguments(world));
    let send = |request| -> Res<crate::programs::Said> {
        let input = input(world, &a.root, row, &secret, request)?;
        let mut job = Job::new(&python, &args, Duration::from_secs(110));
        job.dir = Some(&a.root);
        job.input = input.as_bytes();
        job.env = Some(variables(world, keys.map(|(_, client)| (&*a.id, client))));
        Ok(run(job)?)
    };
    let said = if let Some(auth) = access {
        let server = &row.view.name;
        let m = auth.member;
        let locked = m.servers.locked(server);
        if tool.is_some_and(|t| locked.contains(&t)) {
            return Err(fault!("toolDisabled"));
        }
        let right = m.servers.right(server);
        if action == "tools" {
            request["action"] = "memberTools".into();
            request["locked"] = json!(locked);
            request["onlyRead"] = (right == Right::Look).into();
            send(request)?
        } else if right == Right::All {
            send(request)?
        } else {
            // The router checks the hint on the same connection that would call
            // the tool. Older routers reject this action without executing it.
            request["action"] = "read".into();
            let checked = send(request.clone())?;
            if checked.code != Some(3) {
                checked
            } else {
                if right != Right::Ask
                    || !approval::ask(
                        json!({
                            "agent": a.id, "member":m.id, "memberName":m.name,
                            "client": keys.map(|(_, client)|client), "server": server,
                            "tool": tool, "arguments":js::text(&body)
                        }),
                        auth.live,
                    )
                {
                    return Err(fault!("permissionChanged"));
                }
                // The user may have locked a tool, revoked the server or closed
                // the session while the question was waiting.
                let current = (auth.current)()?;
                let member = members::load(world, &a.id, &m.id)?;
                let enabled = member.routes(world, &current)?.into_iter().any(|r| {
                    r.view.enabled
                        && r.view.key == row.view.key
                        && r.view.name == *server
                        && r.spec == row.spec
                });
                if !enabled || m.servers != member.servers || !(auth.live)() {
                    return Err(fault!("permissionChanged"));
                }
                request["action"] = "call".into();
                send(request)?
            }
        }
    } else {
        send(request)?
    };
    match said.code {
        Some(code @ (0 | 2)) => Ok(Reply { text: redact(said.out, &secret), failed: code == 2 }),
        _ => Err(fault!("mcpConnectFailed")),
    }
}
/// Asks one enabled server which tools it has. This starts or contacts the server, so it happens
/// only when the user asks.
pub fn list_tools(world: &World, a: &Agent, key: &str, vault: &Mutex<Vault>) -> Res<Vec<Value>> {
    let routes = registry(world, a).routes;
    let on = |r: &&Entry| r.view.enabled || (r.view.used == Some(true) && r.view.issue.is_none());
    let row = routes.iter().find(|r| on(r) && r.view.key == key);
    outline(world, a, row.ok_or_else(|| fault!("mcpNotEnabled"))?, vault)
}

pub(crate) fn outline(
    world: &World,
    a: &Agent,
    row: &Entry,
    vault: &Mutex<Vault>,
) -> Res<Vec<Value>> {
    let secret: Named = match row.view.sealed() {
        Some(id) => {
            let mut vault = vault.lock();
            let ids = [id.to_owned()];
            let open = vault::unlock(world, Opener::Vault(&mut vault), &ids)?;
            Some(vault::pair(&open[id])?)
        }
        None => None,
    };
    let seconds = if downloads(&row.spec) { 240 } else { 45 };
    let request = json!({ "action": "outline", "timeout": seconds });
    let (python, args) = (python(world, &a.root)?, arguments(world));
    let input = input(world, &a.root, row, &secret, request)?;
    let mut job = Job::new(&python, &args, Duration::from_secs(seconds + 15));
    job.dir = Some(&a.root);
    job.input = input.as_bytes();
    job.env = Some(variables(world, None));
    let said = run(job).ok().filter(|said| said.ok());
    let text = said.map(|said| redact(said.out, &secret));
    let tools = text.and_then(|text| js::parse(&text).ok());
    let Some(Value::Array(tools)) = tools else { return Err(fault!("mcpConnectFailed")) };
    let tools = tools.into_iter().map(|tool| schema::check("RouteTool", tool));
    tools.collect::<Result<_, _>>().map_err(|_| fault!("mcpConnectFailed"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};
    fn words(all: &[&str]) -> Vec<String> {
        all.iter().map(|word| word.to_string()).collect()
    }
    #[test]
    fn a_key_is_never_in_an_answer() {
        let secret = Some(("KEY".to_owned(), "a\"b\nc".to_owned()));
        assert_eq!(
            redact("1 a\"b\nc 2 a\\\"b\\nc 3".into(), &secret),
            "1 [redacted] 2 [redacted] 3"
        );
        assert_eq!(redact("a\"b\nc".into(), &None), "a\"b\nc");
    }
    #[test]
    fn a_server_gets_few_variables() {
        let desk = Desk::new("variables");
        let w = world(
            &desk,
            &[("PATH", "p"), ("OPENAI_API_KEY", "k"), ("FLEDGENT_SESSION_AGENT", "ra-other")],
        );
        let of = |session| {
            let all = variables(&w, session);
            all.into_iter().map(|(k, v)| format!("{k}={v}")).collect::<Vec<_>>()
        };
        let own = ["FREEHAND_MCP_AUTOLOGIN=0", "DO_NOT_TRACK=1", "PATH=p"];
        assert_eq!(of(None), [&own[..], &["FLEDGENT_SESSION_AGENT=ra-other"]].concat());
        let session = ["FLEDGENT_SESSION_AGENT=ra-1", "FLEDGENT_SESSION_CLIENT=codex"];
        assert_eq!(of(Some(("ra-1", "codex"))), [&own[..], &session].concat());
    }
    #[test]
    fn only_a_server_that_is_on_can_be_called() {
        let desk = Desk::new("calls");
        let (w, mut a) = (world(&desk, &[]), agent(&desk));
        let team = json!({ "command": "own", "enabled_tools": ["look", "hide"], "disabled_tools": ["hide"] });
        desk.write("project/.mcp.json", &json!({ "mcpServers": { "team": team } }).to_string());
        let of = (Client::Claude, OnDemand::Chosen);
        let call = |a: &Agent, line: &[&str]| execute(&w, a, &words(line), None, of);
        assert_eq!(call(&a, &[]).unwrap(), Reply { text: "[]\n".into(), failed: false });
        assert!(call(&a, &["tools", "team"]).unwrap_err().is("mcpNotEnabled"));
        let all = registry(&w, &a).routes;
        a.route_keys =
            Some(vec![all.iter().find(|r| r.view.name == "team").unwrap().view.key.clone()]);
        assert_eq!(call(&a, &["list"]).unwrap().text, "[\"team\"]\n");
        for line in [&["call", "team"][..], &["tools", "team", "x", "y"], &["other", "team"]] {
            assert!(call(&a, line).unwrap_err().0.shown().starts_with("freehand mcp tools SERVER"));
        }
        for tool in ["other", "hide"] {
            assert!(call(&a, &["call", "team", tool]).unwrap_err().is("toolDisabled"));
        }
        for body in ["[1]", "{", "1"] {
            let e = call(&a, &["call", "team", "look", body]).unwrap_err();
            assert!(e.is("jsonObjectRequired"), "{body}");
        }
        // Keys are for a server that has one.
        let keys = HashMap::new();
        let line = words(&["tools", "team"]);
        let e = execute(&w, &a, &line, Some((&keys, "claude")), of).unwrap_err();
        assert!(e.is("permissionChanged"));
        // Its client starts the servers of this session itself.
        let e = execute(&w, &a, &line, None, (Client::Claude, OnDemand::Off)).unwrap_err();
        assert!(e.is("mcpNative"));
    }
}
