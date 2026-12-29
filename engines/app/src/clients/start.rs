//! Starts a client, with what the agent gives to its sessions.
use super::{
    broker,
    broker::{ask_passcode, claim, ForApp},
    calls, own,
    profile::{freehand_file, guide, python, through_freehand, Known, Told},
    routes::{servers, Route, Seen},
    vault::Vault,
};
use crate::{
    contracts::{app_of, facts},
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
use serde_json::Value;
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
    /// What the client does not know of the memory that all clients of the project share.
    pub known: Option<Known>,
    /// What the files of other clients say, and its own do not.
    pub told: Told,
}
/// The agent as it is saved now. What a session may use can change while it runs.
pub type Current = Box<dyn Fn() -> Res<Agent> + Send + Sync>;

/// What a script of npm would start: a program, or a file for Node.
fn from_npm(world: &World, script: &str, client: Client) -> Option<Vec<String>> {
    let pkg = own(client).package()?;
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
    pub command: String,
    pub args: Vec<String>,
}
/// Makes sure that it can start: the client only says that a server is missing.
pub fn bridge(world: &World, a: &Agent, client: Client, cwd: &str, optimize: bool) -> Res<Bridge> {
    check_root_or(&a.root, || fault!("agentFolderChanged"))?;
    let (command, file) = (python(world, &a.root)?, freehand_file(world));
    if !there(&file) {
        return Err(fault!("freehandFileMissing"));
    }
    let tool = format!("--tool={}", facts(client).bash);
    let args = ["-ISB", "-X", "utf8", &file, &a.root, client.name(), &a.id, &world.app, &tool];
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
pub fn asked(line: &[String], more: &[&str], cwd: &str) -> Option<String> {
    let args: Vec<String> =
        line[1..].iter().cloned().chain(more.iter().map(|a| a.to_string())).collect();
    let mut job = Job::new(&line[0], &args, Duration::from_secs(12));
    job.dir = Some(cwd);
    let said = run_program(job).ok()?;
    said.ok().then_some(said.out)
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
/// What a client makes its options of.
pub struct Making<'a> {
    pub world: &'a World,
    pub a: &'a Agent,
    pub going: &'a Going,
    pub line: Vec<String>,
    pub cwd: String,
    /// Without it the client keeps its own tools.
    pub bridge: Option<Bridge>,
    pub instructions: String,
    /// The user sits in front of it, or it only answers one request.
    pub interactive: bool,
    pub env: BTreeMap<String, Option<String>>,
}
/// Its options, and the request when it reads that from its input.
pub type Made = (Vec<String>, Option<String>);
pub fn words(all: &[&str]) -> Vec<String> {
    all.iter().map(|w| w.to_string()).collect()
}
/// With more than this, a session is only told where to read what other clients know. Windows allows
/// 32,767 characters for a whole command line.
const FULL: usize = 24_000;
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
    let mut instructions = guide(world, a, going.optimize, Some(client), going.known.as_ref());
    if free {
        let routes = servers(world, a, &mut Seen::default()).routes;
        let names: Vec<_> = routes.into_iter().filter(|r| r.enabled).map(|r| r.name).collect();
        if !names.is_empty() {
            instructions += &format!("\nMCP via Freehand: {}", names.join(", "));
        }
        instructions += &notes(world, a, client);
    }
    let short = js::length(&instructions) + js::length(&going.told.whole) > FULL;
    instructions += if short { &going.told.short } else { &going.told.whole };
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
    let (args, input) = own(client).start(&mut making)?;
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
pub(super) mod tests {
    use super::*;
    use crate::{
        agent::create,
        testing::{stand_in, Desk},
    };
    pub struct Setup {
        _desk: Desk,
        pub w: World,
        pub a: Agent,
    }
    /// A computer with all clients and Python, which only say what the tests need.
    pub fn setup(name: &str, vars: &[(&str, &str)]) -> Setup {
        let desk = Desk::new(name);
        std::fs::create_dir_all(desk.at("project")).unwrap();
        let end = if WINDOWS { ".exe" } else { "" };
        for tool in Client::ALL.iter().map(|c| c.name()).chain(["python"]) {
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
    pub fn task(text: &str) -> Going {
        Going { task: Some(text.into()), ..Going::default() }
    }
    pub fn has(plan: &Plan, words: &[&str]) -> bool {
        plan.run.windows(words.len()).any(|part| part == words)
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
