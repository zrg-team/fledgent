//! Starts a client, with what the agent gives to its sessions.
use super::{
    broker,
    broker::{ask_passcode, claim, ForApp},
    calls,
    profile::{freehand_file, guide, python, through_freehand},
    routes::{opencode_overlay, servers, Route, Seen},
    settings::{object, Dict},
    vault::Vault,
};
use crate::{
    contracts::{app_of, ALL, FREEHAND},
    fault,
    fault::Res,
    home::{there, World},
    paths::{dirname, inside, is_absolute, join, real, WINDOWS},
    programs::{can_run, on_path, run as run_program, Job},
    project::check_root_or,
    say::Say,
    schema,
    skills::{find_programs, notes},
    types::{Agent, Client},
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    io::{stderr, stdin, stdout, IsTerminal, Write},
    process::{Command, Stdio},
    sync::Arc,
    time::Duration,
};

/// The first request of a session, and everything else that the user has chosen for it.
#[derive(Clone, Default, Debug)]
pub struct Going {
    pub task: Option<String>,
    /// `last`, or the client's own ID.
    pub resume: Option<String>,
    /// Where it was started, when that is not the folder of the agent.
    pub folder: Option<String>,
    /// Goes on with a copy, because another program still has the session open.
    pub fork: bool,
    /// The user lets it change the instructions, MCP servers and skills of its agent.
    pub optimize: bool,
}
/// The agent as it is saved now. What a session may use can change while it runs.
pub type Current = Box<dyn Fn() -> Res<Agent> + Send + Sync>;

/// npm starts its programs through a script, which belongs to this package.
fn package(client: Client) -> &'static str {
    match client {
        Client::Claude => "@anthropic-ai/claude-code",
        Client::Codex => "@openai/codex",
        Client::Opencode => "opencode-ai",
    }
}
/// What a script of npm would start: a program, or a file for Node.
fn from_npm(world: &World, script: &str, client: Client) -> Option<Vec<String>> {
    let pkg = package(client);
    let base = real(&join(&[&dirname(script), "node_modules", pkg])).ok()?;
    let about = js::parse(&std::fs::read_to_string(join(&[&base, "package.json"])).ok()?).ok()?;
    let bin = about["bin"].as_str().or_else(|| about["bin"][client.name()].as_str())?;
    let file = real(&join(&[&base, bin])).ok()?;
    if about["name"] != pkg || !inside(&base, &file) {
        return None;
    }
    if file.to_lowercase().ends_with(".exe") {
        return Some(vec![file]);
    }
    let beside = join(&[&dirname(script), "node.exe"]);
    let node =
        if there(&beside) { beside } else { on_path(world, &["node.exe"]).into_iter().next()? };
    Some(vec![node, file])
}
/// How a client is started. A program that the project or the folder of the session brings is never
/// used. What the user has installed in their home folder is theirs, also for a session that began
/// there.
pub fn executable(world: &World, root: &str, client: Client, folder: &str) -> Res<Vec<String>> {
    let within =
        |file: &str| inside(root, file) || (!inside(folder, &world.home) && inside(folder, file));
    let (exe, cmd) = (format!("{client}.exe"), format!("{client}.cmd"));
    let names: &[&str] = if WINDOWS { &[&exe, &cmd] } else { &[client.name()] };
    let command = |file: String| {
        if within(&file) || within(&real(&file).ok()?) || !can_run(&file) {
            return None;
        }
        if WINDOWS && file.to_lowercase().ends_with(".cmd") {
            return from_npm(world, &file, client).filter(|all| !all.iter().any(|f| within(f)));
        }
        Some(vec![file])
    };
    let found = on_path(world, names).into_iter().find_map(command);
    found.ok_or_else(|| fault!("clientNotFound", client = client.name()))
}

/// The MCP server that is the only one of a session.
#[derive(Serialize, Debug, PartialEq)]
pub struct Bridge {
    command: String,
    args: Vec<String>,
}
/// Makes sure that it can start: the client only says that a server is missing.
pub fn bridge(world: &World, a: &Agent, client: Client, cwd: &str, optimize: bool) -> Res<Bridge> {
    check_root_or(&a.root, || fault!("agentFolderChanged"))?;
    let (command, file) = (python(world, &a.root)?, freehand_file(world));
    if !there(&file) {
        return Err(fault!("freehandFileMissing"));
    }
    let args = ["-ISB", "-X", "utf8", &file, &a.root, client.name(), &a.id, &world.app];
    let mut args = args.map(str::to_owned).to_vec();
    args.extend((cwd != a.root).then(|| cwd.to_owned()));
    args.extend(optimize.then(|| "--optimize".to_owned()));
    let checked = [&args[..], &["--check".to_owned()]].concat();
    // It takes half a second, but much longer on a busy computer.
    let mut job = Job::new(&command, &checked, Duration::from_secs(30));
    job.dir = Some(&a.root);
    let said = run_program(job).ok().filter(|said| said.ok() && said.out.trim() == "0.2.0");
    said.ok_or_else(|| fault!("freehandRequirements"))?;
    Ok(Bridge { command, args })
}
/// Folders with programs of the agent's apps that a terminal does not find by their name.
fn app_folders(world: &World, a: &Agent) -> Vec<String> {
    let of = |id: &str| app_of(id).into_iter().flat_map(|app| &app.programs);
    let mut ids: Vec<&str> = vec![];
    for p in a.policy.apps().iter().flat_map(|used| of(&used.id)) {
        if !ids.contains(&&*p.id) {
            ids.push(&p.id);
        }
    }
    if ids.is_empty() {
        return vec![];
    }
    // Without them the session still works, and the agent sees which one is missing.
    let found = find_programs(world, &ids, std::slice::from_ref(&a.root)).unwrap_or_default();
    let mut folders: Vec<String> = vec![];
    for p in found.values().filter(|p| !p.listed) {
        let dir = dirname(&p.path);
        if !folders.contains(&dir) {
            folders.push(dir);
        }
    }
    folders
}
/// A client gets much of what it needs to know before it starts. These programs say little.
fn asked(line: &[String], more: &[&str], cwd: &str) -> Option<String> {
    let args: Vec<String> =
        line[1..].iter().cloned().chain(more.iter().map(|a| a.to_string())).collect();
    let mut job = Job::new(&line[0], &args, Duration::from_secs(12));
    job.dir = Some(cwd);
    let said = run_program(job).ok()?;
    said.ok().then_some(said.out)
}
/// Codex merges the servers of all its settings. The others are turned off for this session only,
/// and nobody gets their arguments or keys. The list is asked for with the options of the session.
/// A server of a plugin would be in it otherwise, and turning off a server that the session does
/// not have stops Codex at its start.
fn codex_isolation(line: &[String], cwd: &str) -> Res<Vec<String>> {
    let options = ["mcp", "list", "--json"].into_iter();
    let options: Vec<&str> = options.chain(ALL.isolation.codex.iter().map(|o| &**o)).collect();
    let list = || -> Option<Vec<String>> {
        let rows = js::parse(&asked(line, &options, cwd)?).ok()?;
        let mut off = vec![];
        for row in rows.as_array()? {
            let name = row["name"].as_str()?;
            if !js::pattern!("^[a-zA-Z0-9_-]+$").is_match(name) || name == FREEHAND {
                return None;
            }
            if row["enabled"] != false {
                off.extend(["-c".to_owned(), format!("mcp_servers.{name}.enabled=false")]);
            }
        }
        Some(off)
    };
    list().ok_or_else(|| fault!("codexMcpUnchecked"))
}
/// Version 2 of OpenCode shares one server between all its windows. That server does not hear of
/// the settings of a session, so the session needs its own. Version 1 says only its number, and
/// version 2 "opencode v2.6.7". When it says nothing, the options of version 2 are used: version 1
/// refuses them, but version 2 without them could start with its own tools.
pub fn shares_server(line: &[String], cwd: &str) -> bool {
    let said = asked(line, &["--version"], cwd).unwrap_or_default();
    !js::pattern!(r"^(?:opencode )?v?[01]\.").is_match(js::trim(&said))
}
/// The folder of a session. A client finds the session only from there.
pub fn work_folder(a: &Agent, folder: Option<&str>) -> Res<String> {
    let Some(folder) = folder.filter(|f| !f.is_empty()) else { return Ok(a.root.clone()) };
    let there = |dir: &String| is_absolute(folder) && std::path::Path::new(dir).is_dir();
    let real = real(folder).ok().filter(there);
    real.ok_or_else(|| fault!("sessionFolderGone", path = folder))
}

/// Everything that is needed to start a client. `fledgent-wait` does it and stays with the client,
/// because it needs even less memory than this program.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Debug)]
pub struct Plan {
    pub run: Vec<String>,
    pub cwd: String,
    /// What differs from the variables of the caller. Without a value it is taken away.
    pub env: BTreeMap<String, Option<String>>,
    /// The request, for a client that reads it from its input.
    pub input: Option<String>,
    /// To be run when the client has ended well.
    pub after: Option<Vec<String>>,
}
/// What the options of each client are made of.
struct Making<'a> {
    world: &'a World,
    a: &'a Agent,
    going: &'a Going,
    line: Vec<String>,
    cwd: String,
    bridge: Option<Bridge>,
    instructions: String,
    /// The user sits in front of it, or it only answers one request.
    interactive: bool,
    env: BTreeMap<String, Option<String>>,
}
type Made = (Vec<String>, Option<String>);
fn words(all: &[&str]) -> Vec<String> {
    all.iter().map(|w| w.to_string()).collect()
}
impl Making<'_> {
    fn claude(&self) -> Made {
        let (mut args, mut input) = (vec![], None);
        if let Some(bridge) = &self.bridge {
            args.extend(ALL.isolation.claude.iter().cloned());
            // Claude Code hides MCP tools behind its tool search unless a server asks otherwise.
            let own = json!({ "command": bridge.command, "args": bridge.args, "alwaysLoad": true });
            args.extend([
                "--mcp-config".into(),
                js::text(&json!({ "mcpServers": { FREEHAND: own } })),
            ]);
        }
        args.extend(["--append-system-prompt".into(), self.instructions.clone()]);
        match self.going.resume.as_deref() {
            Some("last") => args.push("--continue".into()),
            Some(id) => args.extend(words(&["--resume", id])),
            None => {}
        }
        if self.going.resume.is_some() && self.going.fork {
            args.push("--fork-session".into());
        }
        match &self.going.task {
            Some(task) if self.interactive => args.extend(words(&["--", task])),
            Some(task) => {
                args.push("-p".into());
                input = Some(task.clone());
            }
            None => {}
        }
        (args, input)
    }
    fn codex(&self) -> Res<Made> {
        let resume = self.going.resume.as_deref();
        let mut args = vec![];
        if !self.interactive {
            args.push("exec".into());
        } else if resume.is_some() {
            args.push(if self.going.fork { "fork" } else { "resume" }.into());
        }
        if let Some(bridge) = &self.bridge {
            let (command, list) = (js::text(&bridge.command), js::text(&bridge.args));
            let cwd = js::text(&self.cwd);
            args.extend(codex_isolation(&self.line, &self.cwd)?);
            args.extend(["-c".into(), format!(
                r#"mcp_servers.{FREEHAND}={{command={command},args={list},cwd={cwd},required=true,enabled_tools=["{}"],default_tools_approval_mode="prompt",tool_timeout_sec=3610,env_vars=["FLEDGENT_MCP_PIPE","FLEDGENT_HOME","FLEDGENT_PYTHON","FREEHAND_BASH","CHERE_INVOKING","FREEHAND_HOME","CLAUDE_CONFIG_DIR","CODEX_HOME","XDG_CONFIG_HOME","OPENCODE_CONFIG"]}}"#,
                ALL.bash_names["codex"]
            )]);
            args.extend(ALL.isolation.codex.iter().cloned());
        }
        if !self.interactive {
            args.push("-".into());
            let (guidance, task) =
                (&self.instructions, self.going.task.as_deref().unwrap_or_default());
            let input = format!("[Fledgent project guidance]\n{guidance}\n[/Fledgent]\n{task}");
            return Ok((args, Some(input)));
        }
        let told = format!("developer_instructions={}", js::text(&self.instructions));
        args.extend(["-c".into(), told]);
        args.extend(resume.map(|id| if id == "last" { "--last" } else { id }.to_owned()));
        if let Some(task) = &self.going.task {
            args.extend(words(&["--", task]));
        }
        Ok((args, None))
    }
    fn opencode(&mut self) -> Res<Made> {
        const NAME: &str = "OPENCODE_CONFIG_CONTENT";
        let wrong = || fault!("opencodeConfigInvalid");
        let config = js::parse(self.world.var(NAME).unwrap_or("{}")).map_err(|_| wrong())?;
        let Value::Object(mut config) = config else { return Err(wrong()) };
        let earlier = config.get("mcp").cloned();
        if self.bridge.is_some() && js::truthy(earlier.as_ref().and_then(|m| m.get(FREEHAND))) {
            return Err(wrong());
        }
        // The private primary agent receives the profile for this process only.
        let key = format!("fledgent-{}", self.a.name);
        let own = shares_server(&self.line, &self.cwd);
        let with = |all: Dict, more: &Dict| -> Dict {
            all.into_iter().chain(more.iter().map(|(k, v)| (k.clone(), v.clone()))).collect()
        };
        if own {
            config.insert("default_agent".into(), key.clone().into());
        }
        let refused = &ALL.isolation.opencode;
        if let Some(bridge) = &self.bridge {
            let mut servers = opencode_overlay(self.world, self.a, earlier.as_ref())?;
            if own {
                let known = config.get("policies").and_then(Value::as_array).cloned();
                let more = ALL.open_code_policies.as_array().cloned();
                config.insert(
                    "policies".into(),
                    [known, more].into_iter().flatten().flatten().collect(),
                );
                servers.clear();
            }
            let command = [&[bridge.command.clone()], &bridge.args[..]].concat();
            // Bash is a tool of its own, not one inside OpenCode's `execute`.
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
            "mode": "primary", "description": format!("Fledgent · {}", self.a.name),
            "prompt": self.instructions
        });
        if self.bridge.is_some() {
            private["permission"] = refused.clone().into();
        }
        agents.insert(key.clone(), private);
        let task = self.going.task.as_deref();
        // The window of version 2 sends a first request before it knows `default_agent`, and
        // `build` answers it. So that one gets the profile too.
        if own && self.interactive && task.is_some() {
            let mut build = object(agents.get("build"));
            build.insert("prompt".into(), self.instructions.clone().into());
            agents.insert("build".into(), build.into());
        }
        config.insert("agent".into(), agents.into());
        self.env.insert(NAME.into(), Some(js::text(&config)));

        let mut args = vec![];
        args.extend((!self.interactive).then(|| "run".to_owned()));
        args.extend(own.then(|| "--standalone".to_owned()));
        // The window of version 2 does not know this option and starts with `default_agent`.
        if !own || !self.interactive {
            args.extend(["--agent".into(), key]);
        }
        match self.going.resume.as_deref() {
            Some("last") => args.push("--continue".into()),
            Some(id) => args.extend(words(&["--session", id])),
            None => {}
        }
        if let Some(task) = task {
            args.extend(words(&[if self.interactive { "--prompt" } else { "--" }, task]));
        }
        Ok((args, None))
    }
}
/// How the client is started. `terminal` says whether the user sits in front of it.
pub fn plan(world: &World, a: &Agent, client: Client, going: &Going, terminal: bool) -> Res<Plan> {
    let fine = |task: &String| {
        !js::trim(task).is_empty() && js::length(task) <= 64000 && !task.contains('\0')
    };
    let resumes = going.resume.as_ref().is_none_or(|id| schema::fits("Resume", id));
    if !going.task.as_ref().is_none_or(fine) || !resumes {
        return Err(fault!("taskInvalid"));
    }
    let cwd = work_folder(a, going.folder.as_deref())?;
    let line = executable(world, &a.root, client, &cwd)?;
    // Without Freehand the client keeps its own tools, MCP servers and skills.
    let free = through_freehand(a, going.optimize);
    let bridge = free.then(|| bridge(world, a, client, &cwd, going.optimize)).transpose()?;
    let mut instructions = guide(world, a, going.optimize, Some(client));
    if free {
        let routes = servers(world, a, &mut Seen::default()).routes;
        let names: Vec<_> = routes.into_iter().filter(|r| r.enabled).map(|r| r.name).collect();
        if !names.is_empty() {
            instructions += &format!("\nMCP via Freehand: {}", names.join(", "));
        }
        instructions += &notes(world, a, client);
    }
    let mut env = BTreeMap::from([
        ("FLEDGENT_MCP_PIPE".to_owned(), None),
        ("FLEDGENT_SESSION_AGENT".to_owned(), Some(a.id.clone())),
        ("FLEDGENT_SESSION_CLIENT".to_owned(), Some(client.name().to_owned())),
    ]);
    let more = app_folders(world, a);
    if !more.is_empty() {
        let all = world.var("PATH").map(str::to_owned).into_iter().chain(more);
        let between = if WINDOWS { ";" } else { ":" };
        env.insert("PATH".into(), Some(all.collect::<Vec<_>>().join(between)));
    }
    // A client asks for a first request in its own window whenever there is a terminal.
    let interactive = going.task.is_none() || terminal;
    let mut making = Making { world, a, going, line, cwd, bridge, instructions, interactive, env };
    let (args, input) = match client {
        Client::Claude => making.claude(),
        Client::Codex => making.codex()?,
        Client::Opencode => making.opencode()?,
    };
    let Making { mut line, cwd, env, .. } = making;
    line.extend(args);
    Ok(Plan { run: line, cwd, env, input, after: None })
}

/// The protected servers that a session of this agent can use.
fn sealed(world: &World, a: &Agent, optimize: bool) -> Vec<Route> {
    if !through_freehand(a, optimize) {
        return vec![];
    }
    let routes = servers(world, a, &mut Seen::default()).routes;
    routes.into_iter().filter(|r| r.sealed().is_some()).collect()
}
/// This program has to stay with a session that has protected servers, and passes on their calls.
pub fn needs_keys(world: &World, a: &Agent, optimize: bool) -> bool {
    !sealed(world, a, optimize).is_empty()
}
fn hold_keys(
    world: &World,
    a: &Agent,
    client: Client,
    current: Current,
    rows: &[Route],
    with: Result<String, Arc<Mutex<Vault>>>,
) -> Res<broker::Session> {
    let (passcode, vault) = match with {
        Ok(passcode) => (Some(passcode), None),
        Err(vault) => (None, Some(vault)),
    };
    let (outer, root, same) = (world.clone(), a.root.clone(), vault.clone());
    let call = move |params: &[String], keys: &broker::Keys| {
        let agent = current()?;
        let locked = same.as_ref().is_some_and(|vault| !vault.lock().is_open());
        if agent.root != root || locked {
            return Err(fault!("permissionChanged"));
        }
        calls::execute(&outer, &agent, params, Some((keys, client.name())))
    };
    let app =
        vault.map(|vault| ForApp { vault, agent: a.id.clone(), client: client.name().to_owned() });
    broker::start(world, rows, passcode.as_deref(), app, Box::new(call))
}
/// Opens a client with a ticket for the keys of the open vault, if the agent uses any.
pub fn from_app<T>(
    world: &World,
    a: &Agent,
    client: Client,
    current: Current,
    vault: &Arc<Mutex<Vault>>,
    optimize: bool,
    open: impl FnOnce(Option<&str>) -> Res<T>,
) -> Res<T> {
    let rows = sealed(world, a, optimize);
    if rows.is_empty() {
        return open(None);
    }
    let session = hold_keys(world, a, client, current, &rows, Err(vault.clone()))?;
    open(session.ticket.as_deref()).inspect_err(|_| session.close())
}
/// Ctrl+C is for the client. Every program in the terminal hears it, and this one has to stay.
fn leave_interrupts() {
    #[cfg(windows)]
    unsafe {
        use windows_sys::{core::BOOL, Win32::System::Console::SetConsoleCtrlHandler};
        // A function of its own, because programs would inherit that all of them are ignored.
        unsafe extern "system" fn heard(_: u32) -> BOOL {
            1
        }
        SetConsoleCtrlHandler(Some(heard), 1);
    }
    #[cfg(unix)]
    unsafe {
        extern "C" fn heard(_: libc::c_int) {}
        let heard = heard as extern "C" fn(libc::c_int) as libc::sighandler_t;
        libc::signal(libc::SIGINT, heard);
        libc::signal(libc::SIGQUIT, heard);
    }
}
/// How this program was asked to start a session.
pub enum Asked {
    /// By `fledgent-wait`, which starts the client itself. The answer goes through a pipe, so it
    /// says whether the user sits at a terminal.
    ForPlan { terminal: bool },
    /// The code for the keys comes from the pipe, not from the user.
    Here { from_pipe: bool, ticket: Option<String> },
}
pub enum Done {
    Plan(Box<Plan>),
    Code(i32),
}
/// Runs a client and gives back its exit code, or a plan when one was asked for.
pub fn run(
    world: &World,
    a: &Agent,
    client: Client,
    going: &Going,
    asked: Asked,
    current: Current,
) -> Res<Done> {
    let terminal = match asked {
        Asked::ForPlan { terminal } => terminal,
        Asked::Here { .. } => stdin().is_terminal() && stdout().is_terminal(),
    };
    let mut plan = plan(world, a, client, going, terminal)?;
    // The app says so before it starts a session.
    if stderr().is_terminal() && world.var("FLEDGENT_TERMINAL").is_none() {
        let note = || Say::new(world).say("terminals.bash", Value::Null);
        let (through, note) = match through_freehand(a, going.optimize) {
            true => (" → Freehand Bash", format!("\n{}", note())),
            false => ("", String::new()),
        };
        eprintln!("Fledgent · {client}{through} · {}{note}", plan.cwd);
    }
    let Asked::Here { from_pipe, ticket } = asked else { return Ok(Done::Plan(Box::new(plan))) };
    let rows = sealed(world, a, going.optimize);
    let (mut held, mut claimed) = (None, None);
    if !rows.is_empty() {
        let capability = match ticket {
            Some(ticket) => &claimed.insert(claim(&ticket, &a.id, client.name())?).capability,
            None => {
                let passcode = ask_passcode(world, from_pipe)?;
                let session = hold_keys(world, a, client, current, &rows, Ok(passcode))?;
                &held.insert(session).capability
            }
        };
        plan.env.insert("FLEDGENT_MCP_PIPE".into(), Some(capability.clone()));
    }
    let code = wait_for(plan);
    if let Some(session) = held {
        session.close();
    }
    drop(claimed);
    Ok(Done::Code(code?))
}
fn wait_for(plan: Plan) -> Res<i32> {
    leave_interrupts();
    let mut c = Command::new(&plan.run[0]);
    c.args(&plan.run[1..]).current_dir(&plan.cwd);
    for (name, value) in plan.env {
        match value {
            Some(value) => c.env(name, value),
            None => c.env_remove(name),
        };
    }
    if plan.input.is_some() {
        c.stdin(Stdio::piped());
    }
    let mut child = c.spawn()?;
    if let (Some(text), Some(mut input)) = (plan.input, child.stdin.take()) {
        // A client can end before it has read everything. Its exit code says why.
        std::thread::spawn(move || input.write_all(text.as_bytes()));
    }
    Ok(child.wait()?.code().unwrap_or(1))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        agent::create,
        testing::{stand_in, Desk},
    };
    struct Setup {
        _desk: Desk,
        w: World,
        a: Agent,
    }
    /// A computer with all clients and Python, which only say what the tests need.
    fn setup(name: &str, vars: &[(&str, &str)]) -> Setup {
        let desk = Desk::new(name);
        std::fs::create_dir_all(desk.at("project")).unwrap();
        let end = if WINDOWS { ".exe" } else { "" };
        for tool in ["claude", "codex", "opencode", "python"] {
            stand_in(&desk.at(&format!("bin/{tool}{end}")));
        }
        desk.write("app/freehand.pyz", "");
        let own =
            [("PATH", desk.at("bin")), ("FLEDGENT_PYTHON", desk.at(&format!("bin/python{end}")))];
        let more = vars.iter().map(|(k, v)| (k.to_string(), v.to_string()));
        let all = own.into_iter().map(|(k, v)| (k.to_owned(), v)).chain(more);
        let w = World::new(desk.0.clone(), all).unwrap();
        let a = create(&desk.at("project"), "demo", Client::Claude).unwrap();
        Setup { _desk: desk, w, a }
    }
    fn task(text: &str) -> Going {
        Going { task: Some(text.into()), ..Going::default() }
    }
    fn has(plan: &Plan, words: &[&str]) -> bool {
        plan.run.windows(words.len()).any(|part| part == words)
    }
    #[test]
    fn claude_gets_only_freehand() {
        let s = setup("claude", &[]);
        let p = plan(&s.w, &s.a, Client::Claude, &task("Do it"), false).unwrap();
        assert_eq!((p.input.as_deref(), p.cwd.as_str()), (Some("Do it"), &*s.a.root));
        assert!(p.run.contains(&"--strict-mcp-config".into()) && p.run.last().unwrap() == "-p");
        let at = p.run.iter().position(|w| w == "--mcp-config").unwrap();
        let config = js::parse(&p.run[at + 1]).unwrap();
        let args = config["mcpServers"][FREEHAND]["args"].as_array().unwrap();
        assert_eq!(args.last().unwrap(), s.w.app.as_str());
        assert_eq!(p.env["FLEDGENT_SESSION_AGENT"].as_deref(), Some(&*s.a.id));
        assert_eq!(p.env["FLEDGENT_MCP_PIPE"], None);
        let mut going = task("Go on");
        (going.resume, going.fork) = (Some("last".into()), true);
        let p = plan(&s.w, &s.a, Client::Claude, &going, true).unwrap();
        assert!(has(&p, &["--continue", "--fork-session", "--", "Go on"]) && p.input.is_none());
    }
    #[test]
    fn a_client_without_freehand_keeps_its_tools() {
        let mut s = setup("own", &[]);
        s.a.settings.freehand = Some(false);
        for client in Client::ALL.iter().copied() {
            let p = plan(&s.w, &s.a, client, &Going::default(), true).unwrap();
            assert!(!p.run.join(" ").contains("freehand.pyz"));
        }
        let going = Going { optimize: true, ..Going::default() };
        let p = plan(&s.w, &s.a, Client::Claude, &going, true).unwrap();
        assert!(p.run.join(" ").contains("freehand.pyz") && p.run.join(" ").contains("--optimize"));
    }
    #[test]
    fn the_other_servers_of_codex_are_off() {
        let s = setup("codex", &[]);
        let p = plan(&s.w, &s.a, Client::Codex, &task("Do it"), false).unwrap();
        assert!(has(&p, &["exec", "-c", "mcp_servers.other.enabled=false", "-c"]));
        assert!(!p.run.join(" ").contains("mcp_servers.off"));
        assert!(p.input.unwrap().ends_with("[/Fledgent]\nDo it"));
        let going = Going { resume: Some("abc-1".into()), ..Going::default() };
        let p = plan(&s.w, &s.a, Client::Codex, &going, true).unwrap();
        assert_eq!((&*p.run[1], &**p.run.last().unwrap()), ("resume", "abc-1"));
    }
    #[test]
    fn opencode_gets_an_agent_of_its_own() {
        let given = r#"{"permission":"allow","mcp":{"x":{}},"agent":{"build":{"model":"m"}}}"#;
        let s = setup("opencode", &[("OPENCODE_CONFIG_CONTENT", given)]);
        let config =
            |p: &Plan| js::parse(p.env["OPENCODE_CONFIG_CONTENT"].as_ref().unwrap()).unwrap();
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
        let wrong = setup("wrong", &[("OPENCODE_CONFIG_CONTENT", "[]")]);
        let failed = plan(&wrong.w, &wrong.a, Client::Opencode, &task("x"), true).unwrap_err();
        assert!(failed.is("opencodeConfigInvalid"));
    }
    #[test]
    fn a_wrong_request_or_a_missing_folder_starts_nothing() {
        let s = setup("refused", &[]);
        for text in ["", "  \n", "a\0b", &"x".repeat(64001)] {
            assert!(plan(&s.w, &s.a, Client::Claude, &task(text), true)
                .unwrap_err()
                .is("taskInvalid"));
        }
        let going = Going { resume: Some("--yolo".into()), ..Going::default() };
        assert!(plan(&s.w, &s.a, Client::Claude, &going, true).unwrap_err().is("taskInvalid"));
        let going = Going { folder: Some(s.w.home.clone() + "/none"), ..Going::default() };
        assert!(plan(&s.w, &s.a, Client::Claude, &going, true)
            .unwrap_err()
            .is("sessionFolderGone"));
        let empty = World::new(s.w.home.clone(), []).unwrap();
        let failed = executable(&empty, &s.a.root, Client::Codex, &s.a.root).unwrap_err();
        assert!(failed.is("clientNotFound"));
    }
    #[test]
    fn a_client_of_the_project_is_never_used() {
        let s = setup("brought", &[]);
        let (bin, home) = (join(&[&s.w.home, "bin"]), &s.w.home);
        assert!(executable(&s.w, &bin, Client::Claude, &bin).is_err());
        assert!(executable(&s.w, &s.a.root, Client::Claude, &bin).is_err());
        // The user has it in their home folder, and the session began there.
        assert!(executable(&s.w, &s.a.root, Client::Claude, home).is_ok());
    }
    #[cfg(windows)]
    #[test]
    fn a_client_from_npm_runs_without_its_script() {
        let desk = Desk::new("npm");
        let w = World::new(desk.0.clone(), [("PATH".to_owned(), desk.at("npm"))]).unwrap();
        let of = |client| executable(&w, &desk.at("project"), client, &desk.at("project"));
        // The names in a folder are remembered for a moment, so both are there from the start.
        desk.write("npm/codex.cmd", "@exit 1");
        desk.write("npm/claude.cmd", "@exit 1");
        assert!(of(Client::Codex).unwrap_err().is("clientNotFound"));
        let about = |name: &str, bin: &str| format!(r#"{{"name":"{name}","bin":{bin}}}"#);
        let own = "npm/node_modules/@openai/codex";
        desk.write(&format!("{own}/package.json"), &about("@openai/codex", r#"{"codex":"c.js"}"#));
        desk.write(&format!("{own}/c.js"), "");
        assert!(of(Client::Codex).is_err());
        let node = desk.write("npm/node.exe", "");
        assert_eq!(of(Client::Codex).unwrap(), [node, desk.at(&format!("{own}/c.js"))]);
        let own = "npm/node_modules/@anthropic-ai/claude-code";
        desk.write(
            &format!("{own}/package.json"),
            &about("@anthropic-ai/claude-code", r#""a.exe""#),
        );
        let file = desk.write(&format!("{own}/a.exe"), "");
        assert_eq!(of(Client::Claude).unwrap(), [file]);
        desk.write(&format!("{own}/package.json"), &about("other", r#""a.exe""#));
        assert!(of(Client::Claude).is_err());
    }
}
