//! Starts a client, with what the agent gives to its sessions.
use super::{
    badge, broker,
    broker::{ask_passcode, claim, ForApp},
    calls,
    members::{self, Member, SESSION_MEMBER},
    own,
    profile::{compose, freehand_file, python, takes_notes, Known, Told},
    routes::Route,
    shelf,
    supply::{routed, supply, Supply},
    vault::Vault,
    ways::Ways,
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
    types::{Agent, Client, OnDemand, RunOptions},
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
    /// None inherits the project settings. Some(empty) defers both choices to the client.
    pub options: Option<RunOptions>,
    /// A stable project-scoped member ID, never a display name.
    pub member: Option<String>,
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
impl RunOptions {
    /// Check CLI arguments as well as the client-specific constraints of a saved choice.
    pub fn validate(&self, client: Client) -> Res<()> {
        if self.model.is_none() && self.effort.is_none() {
            return Ok(());
        }
        let choices = facts(client).options.as_ref().ok_or_else(|| fault!("invalidInput"))?;
        let provider_model = |id: &str| {
            id.split_once('/')
                .is_some_and(|(provider, model)| !provider.is_empty() && !model.is_empty())
        };
        if self.model.as_ref().is_some_and(|m| !schema::fits("RunModelId", m))
            || self.effort.as_ref().is_some_and(|e| !choices.efforts.contains(e))
            || (choices.provider && !self.model.as_deref().is_some_and(provider_model))
        {
            return Err(fault!("invalidInput"));
        }
        Ok(())
    }
}
impl Going {
    pub fn options<'a>(&'a self, a: &'a Agent, client: Client) -> Res<&'a RunOptions> {
        const EMPTY: RunOptions = RunOptions { model: None, effort: None };
        let options = self
            .options
            .as_ref()
            .or_else(|| a.settings.run_defaults.get(&client))
            .unwrap_or(&EMPTY);
        options.validate(client)?;
        Ok(options)
    }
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

/// An MCP server of Fledgent in a session: Bash, or the tools of `ON_DEMAND` and the one for notes.
#[derive(Serialize, Debug, PartialEq)]
pub struct Bridge {
    pub command: String,
    pub args: Vec<String>,
    /// What it offers. The client asks the user only about one that is not in `FREE`.
    #[serde(skip)]
    pub tools: Vec<&'static str>,
}
/// A session looks something up with the first one and calls a server with the second.
pub const ON_DEMAND: [&str; 2] = ["find", "call"];
/// With this one a member reads and writes its notes. Fledgent decides which, with every question.
pub const NOTES_TOOL: &str = "memory";
/// Looking something up changes nothing. Notes can be taken back, and a memory that asks each time is
/// one that nobody keeps.
pub const FREE: [&str; 2] = [ON_DEMAND[0], NOTES_TOOL];
/// How the servers and skills get into a session, for the programs that it starts.
fn way(set: OnDemand) -> String {
    format!("--on-demand={}", set.name())
}
/// Makes sure that Bash can start: the client only says that a server is missing.
pub fn bridge(
    world: &World,
    a: &Agent,
    client: Client,
    cwd: &str,
    optimize: bool,
    set: OnDemand,
) -> Res<Bridge> {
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
    args.push(way(set));
    let checked = [&args[..], &["--check".to_owned()]].concat();
    // It takes half a second, but much longer on a busy computer.
    let mut job = Job::new(&command, &checked, Duration::from_secs(30));
    job.dir = Some(&a.root);
    let said = run_program(job).ok().filter(|said| said.ok() && said.out.trim() == "0.2.0");
    said.ok_or_else(|| fault!("freehandRequirements"))?;
    Ok(Bridge { command, args, tools: vec![&facts(client).bash] })
}
/// `servers` is whether the session loads servers and skills with it, and `notes` whether it has the tool
/// for the notes of a member.
fn loader(
    world: &World,
    a: &Agent,
    client: Client,
    set: OnDemand,
    (servers, notes): (bool, bool),
) -> Res<Bridge> {
    check_root_or(&a.root, || fault!("agentFolderChanged"))?;
    let args = ["_demand", &world.app, &a.root, &a.id, client.name(), &way(set)];
    let mut args = args.map(str::to_owned).to_vec();
    let mut tools = if servers { ON_DEMAND.to_vec() } else { vec![] };
    if notes {
        args.push(if servers { "--notes" } else { "--notes=only" }.into());
        tools.push(NOTES_TOOL);
    }
    Ok(Bridge { command: world.sibling("tools"), args, tools })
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
    /// A temporary instruction file kept until this client exits.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub guide: Option<String>,
}
/// What a client makes its options of.
pub struct Making<'a> {
    pub world: &'a World,
    pub a: &'a Agent,
    pub going: &'a Going,
    pub options: &'a RunOptions,
    pub line: Vec<String>,
    pub cwd: String,
    pub bash: Option<Bridge>,
    pub loader: Option<Bridge>,
    pub supply: &'a Supply,
    pub instructions: String,
    pub guide: Option<String>,
    /// The user sits in front of it, or it only answers one request.
    pub interactive: bool,
    pub env: BTreeMap<String, Option<String>>,
    /// Other sessions can send it messages. Here it can say how to hand them over, if its client needs
    /// a program in the session for that.
    pub inbox: Option<String>,
}
/// Its options, and the request when it reads that from its input.
pub type Made = (Vec<String>, Option<String>);
pub fn words(all: &[&str]) -> Vec<String> {
    all.iter().map(|w| w.to_string()).collect()
}
/// With more than this, a session is only told where to read what other clients know. Windows allows
/// 32,767 characters for a whole command line.
pub(super) const FULL: usize = 24_000;
pub(super) fn instructions(
    world: &World,
    a: &Agent,
    client: Client,
    going: &Going,
    member: Option<&Member>,
    supply: &Supply,
) -> Res<String> {
    let known = going.known.as_ref();
    let mut text = compose(world, a, going.optimize, supply.ways, Some(client), known, member);
    // Read this at launch. The project profiles built by compose can be shared through Git.
    if let Some(folder) = crate::service::task_folder(&world.data, &a.id, &a.root) {
        // A resumed session can have a different working directory.
        let folder = match going.folder.as_deref() {
            Some(cwd) if cwd != a.root && !is_absolute(&folder) => join(&[&a.root, &folder]),
            _ => folder,
        };
        #[cfg(windows)]
        let folder = folder.replace('\\', "/");
        text += &format!(
            concat!(
                "\nProject tasks are Markdown files (t-*.md) in {}. ",
                "To find a task, search that folder including hidden and ignored files ",
                "(rg --hidden --no-ignore --max-depth 1 -g 't-*.md' -- PATTERN FOLDER). ",
                "You can read and edit these files within your permissions. ",
                "Keep filenames and unrelated YAML fields intact."
            ),
            js::text(&folder)
        );
    }
    if let Some(m) = member {
        text += "\n";
        text += &m.team(world, &a.id)?;
    }
    let names: Vec<&str> = supply.routed.iter().map(|e| &*e.view.name).collect();
    if !names.is_empty() {
        let how = match supply.ways.looks_up() {
            true => "MCP servers on demand",
            false => "MCP via Freehand",
        };
        text += &format!("\n{how}: {}", names.join(", "));
    }
    if let Some(about) = supply.browser.as_ref().and_then(|x| own(client).about_browser(world, x)) {
        text += &format!("\n{about}");
    }
    if has_messages(world, a, going) {
        text += &crate::messages::how(world, a);
    }
    text += &notes(supply);
    let short = js::length(&text) + js::length(&going.told.whole) > FULL;
    text += if short { &going.told.short } else { &going.told.whole };
    if member.is_some() {
        let limit = FULL.saturating_sub(going.task.as_deref().map(js::length).unwrap_or(0));
        if js::length(&text) > limit {
            let more = match supply.ways.bash {
                true => "[See freehand profile for more.]",
                false => "[The rest is too long.]",
            };
            text = format!("{}\n{more}", js::cut(&text, limit.saturating_sub(40)));
        }
    }
    Ok(text)
}
/// Only sessions in a terminal of the app can send and get messages. One that changes its own project has
/// none, and in a chat of the team the user sees only the chat.
fn has_messages(world: &World, a: &Agent, going: &Going) -> bool {
    let here =
        world.var("FLEDGENT_TERMINAL").is_some() && world.var(crate::messages::PROOF).is_some();
    a.messages() && here && !going.optimize && !world.is("FLEDGENT_TEAM_CHAT", "1")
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
    let options = going.options(a, client)?;
    let cwd = work_folder(a, going.folder.as_deref())?;
    let line = executable(world, &a.root, client, &cwd)?;
    let member = going.member.as_deref().map(|id| members::load(world, &a.id, id)).transpose()?;
    if member.is_some() && going.optimize {
        return Err(fault!("permissionChanged"));
    }
    let mut supply = supply(world, a, client, going.optimize, member.as_ref())?;
    // Without these files a session is told how to read a skill.
    supply.ways.shelf = supply.ways.shelf && shelf::write(world, a).is_ok();
    let set = supply.ways.on_demand;
    let ways = supply.ways;
    let bash = ways.bash.then(|| bridge(world, a, client, &cwd, going.optimize, set));
    let notes = member.as_ref().is_some_and(|m| takes_notes(a, ways, m, going.known.as_ref()));
    let parts = (ways.looks_up(), notes);
    let loader = (parts.0 || parts.1).then(|| loader(world, a, client, set, parts));
    let (mut bash, mut loader) = (bash.transpose()?, loader.transpose()?);
    if let Some(member) = &member {
        for bridge in [&mut bash, &mut loader].into_iter().flatten() {
            bridge.args.push(format!("--member={}", member.id));
        }
    }
    let mut instructions = instructions(world, a, client, going, member.as_ref(), &supply)?;
    if terminal && member.is_some() && !going.fork && world.is("FLEDGENT_TEAM_CHAT", "1") {
        crate::team::pass::configure(world, &mut supply);
    }
    if terminal && member.is_none() && !going.optimize && !going.fork {
        crate::team::setup::configure(
            world,
            a,
            client,
            going.resume.as_deref(),
            &mut supply,
            &mut instructions,
        )?;
    }
    let mut env = BTreeMap::from([
        ("FLEDGENT_MCP_PIPE".to_owned(), None),
        ("FLEDGENT_TEAM_CHAT".to_owned(), None),
        (crate::team::setup::THREAD.to_owned(), None),
        (SESSION_MEMBER.to_owned(), going.member.clone()),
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
    let mut making = Making {
        world,
        a,
        going,
        options,
        line,
        cwd,
        bash,
        loader,
        supply: &supply,
        instructions,
        interactive,
        env,
        guide: None,
        inbox: world
            .var("FLEDGENT_TERMINAL")
            .filter(|_| interactive && has_messages(world, a, going))
            .map(|id| crate::terminal::inbox(&join(&[&world.data, "terminals"]), id)),
    };
    let (args, input) = own(client).start(&mut making)?;
    let Making { mut line, cwd, env, guide, .. } = making;
    line.extend(args);
    Ok(Plan { run: line, cwd, env, input, after: None, guide })
}

/// The protected servers that a session can use.
fn sealed(
    world: &World,
    a: &Agent,
    client: Client,
    optimize: bool,
    member: Option<&Member>,
) -> Res<Vec<Route>> {
    let set = Ways::of(a, optimize).on_demand;
    let all = match member {
        Some(_) if set == OnDemand::Off => vec![],
        Some(m) => m.routes(world, a)?,
        None => routed(world, a, client, set),
    };
    Ok(all.into_iter().map(|e| e.view).filter(|r| r.sealed().is_some()).collect())
}
/// This program has to stay with a session that has protected servers, and passes on their calls.
pub fn needs_keys(world: &World, a: &Agent, client: Client, optimize: bool) -> bool {
    sealed(world, a, client, optimize, None).is_ok_and(|all| !all.is_empty())
}
fn hold_keys(
    world: &World,
    a: &Agent,
    client: Client,
    current: Current,
    rows: &[Route],
    with: Result<String, Arc<Mutex<Vault>>>,
    (optimize, member): (bool, Option<&Member>),
) -> Res<broker::Session> {
    let of = (client, Ways::of(a, optimize).on_demand);
    let (passcode, vault) = match with {
        Ok(passcode) => (Some(passcode), None),
        Err(vault) => (None, Some(vault)),
    };
    let (outer, root, same) = (world.clone(), a.root.clone(), vault.clone());
    let member_id = member.map(|m| m.id.clone());
    let call = move |params: &[String], keys: &broker::Keys, live: &dyn Fn() -> bool| {
        let check = || {
            let agent = current()?;
            let locked =
                !keys.is_empty() && same.as_ref().is_some_and(|vault| !vault.lock().is_open());
            if agent.root != root || locked {
                return Err(fault!("permissionChanged"));
            }
            Ok(agent)
        };
        let agent = check()?;
        if let Some(id) = &member_id {
            let member = members::load(&outer, &agent.id, id)?;
            if of.1 == OnDemand::Off {
                return Err(fault!("mcpNative"));
            }
            let access = calls::Access { member: &member, live, current: &check };
            return calls::as_member(&outer, &agent, params, keys, client.name(), access);
        }
        calls::execute(&outer, &agent, params, Some((keys, client.name())), of)
    };
    let app = vault.map(|vault| ForApp {
        vault,
        agent: a.id.clone(),
        client: client.name().to_owned(),
        member: member.map(|m| m.id.clone()),
    });
    broker::start(world, rows, passcode.as_deref(), app, Box::new(call))
}
/// Opens a client with a ticket for the keys of the open vault, if the agent uses any.
pub fn from_app<T>(
    world: &World,
    a: &Agent,
    client: Client,
    current: Current,
    vault: &Arc<Mutex<Vault>>,
    (optimize, member): (bool, Option<&Member>),
    open: impl FnOnce(Option<&str>) -> Res<T>,
) -> Res<T> {
    with_session(world, a, client, current, vault, (optimize, member), |session| {
        open(session.and_then(|s| s.ticket.as_deref()))
    })
}
pub(crate) fn with_session<T>(
    world: &World,
    a: &Agent,
    client: Client,
    current: Current,
    vault: &Arc<Mutex<Vault>>,
    (optimize, member): (bool, Option<&Member>),
    open: impl FnOnce(Option<&broker::Session>) -> Res<T>,
) -> Res<T> {
    let rows = sealed(world, a, client, optimize, member)?;
    if rows.is_empty() && member.is_none() {
        return open(None);
    }
    let who = (optimize, member);
    let session = hold_keys(world, a, client, current, &rows, Err(vault.clone()), who)?;
    open(Some(&session)).inspect_err(|_| session.close())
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
        let ways = Ways::of(a, going.optimize);
        let (through, note) = match ways.bash {
            true => (" → Freehand Bash", format!("\n{}", note())),
            false => ("", String::new()),
        };
        eprintln!("Fledgent · {client}{through} · {}{note}", plan.cwd);
    }
    let Asked::Here { from_pipe, ticket } = asked else { return Ok(Done::Plan(Box::new(plan))) };
    let _guide = Temporary(plan.guide.take());
    let rows = sealed(world, a, client, going.optimize, None)?;
    let (mut held, mut claimed) = (None, None);
    if !rows.is_empty() || going.member.is_some() || ticket.is_some() {
        let capability = match ticket {
            Some(ticket) => {
                &claimed
                    .insert(claim(&ticket, &a.id, client.name(), going.member.as_deref())?)
                    .capability
            }
            None if going.member.is_some() => return Err(fault!("wrongSession")),
            None => {
                let passcode = ask_passcode(world, from_pipe)?;
                let who = (going.optimize, None);
                let session = hold_keys(world, a, client, current, &rows, Ok(passcode), who)?;
                &held.insert(session).capability
            }
        };
        plan.env.insert("FLEDGENT_MCP_PIPE".into(), Some(capability.clone()));
    }
    let code = wait_for(plan);
    if let Some(session) = held {
        session.close();
    }
    if let Some(claimed) = claimed.as_ref().filter(|_| going.member.is_some()) {
        // The app does the same, but it can have closed before the client.
        let _ = badge::take(world, &claimed.token);
    }
    drop(claimed);
    Ok(Done::Code(code?))
}
/// Also owned by fledgent-wait when it runs the client from a plan.
struct Temporary(Option<String>);
impl Drop for Temporary {
    fn drop(&mut self) {
        if let Some(file) = &self.0 {
            let _ = std::fs::remove_file(file);
        }
    }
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
        clients::routes::switch,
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
    fn each_session_gets_the_current_task_folder_but_project_profiles_do_not() {
        let desk = Desk::new("session-tasks");
        let w = crate::testing::world(&desk, &[]);
        let mut a = crate::testing::agent(&desk);
        let client = Client::Codex;
        crate::clients::profile::install(&w, &mut a, client).unwrap();
        let supply = supply(&w, &a, client, false, None).unwrap();
        let start = |going: &Going| instructions(&w, &a, client, going, None, &supply).unwrap();
        let session = Going::default();
        let without = start(&session);
        let key = crate::project::short(&a.id);
        let settings = format!(".fledgent/task-settings/{key}.json");
        for mode in ["project", "ignored"] {
            desk.write(&settings, &js::text(&serde_json::json!({"mode": mode})));
            let text = start(&session);
            assert!(text.contains(".tasks/") && text.contains("--hidden --no-ignore"));
            assert!(text.contains("t-*.md"));
            let other = Going { folder: Some(w.home.clone()), ..Going::default() };
            assert!(start(&other).contains("/project/.tasks"));
        }
        desk.write(&settings, r#"{"mode":"private"}"#);
        assert!(start(&session).contains(&format!("/.fledgent/tasks/{key}")));
        let folder = desk.at("My tasks");
        std::fs::create_dir(&folder).unwrap();
        desk.write(&settings, &js::text(&serde_json::json!({"mode":"custom", "folder":folder})));
        assert!(start(&session).contains(&folder.replace('\\', "/")));
        assert_eq!(crate::clients::profile::status(&w, &a, client).state, "ready");
        desk.write(&settings, r#"{"mode":"off","previous":"private"}"#);
        assert_eq!(start(&session), without);
    }
    #[test]
    fn each_feature_works_without_the_other() {
        let mut s = setup("ways", &[]);
        on(&mut s, "repo-files");
        for client in Client::ALL.iter().copied() {
            for (bash, set) in [
                (false, OnDemand::Off),
                (true, OnDemand::Off),
                (false, OnDemand::All),
                (true, OnDemand::All),
                (true, OnDemand::Chosen),
            ] {
                s.a.settings.freehand = Some(bash);
                s.a.settings.on_demand = Some(set);
                let p = plan(&s.w, &s.a, client, &Going::default(), true).unwrap();
                let settings = p.env.values().flatten().cloned().collect::<String>();
                let all = p.run.join(" ") + &settings;
                let has = |text: &str| all.contains(text);
                let (loads, about) =
                    (set != OnDemand::Off, format!("{client} {bash} {set:?}: {all}"));
                assert_eq!(has("freehand.pyz"), bash, "{about}");
                // Beside Bash, too: with it alone, a server would start again for each call.
                assert_eq!(has("_demand"), set == OnDemand::All, "{about}");
                // The client starts the server of the project itself, or reaches it through Fledgent.
                assert_eq!(has("\"_server\""), !loads, "{about}");
                assert_eq!(has(&format!("--on-demand={}", set.name())), bash || loads, "{about}");
                // Only a project from before keeps out what the client has.
                let strict = facts(client).off.strict.args.first();
                if let Some(option) = strict.filter(|o| o.len() > 2) {
                    assert_eq!(has(option), set == OnDemand::Chosen, "{about}");
                }
            }
        }
    }
    fn on(s: &mut Setup, name: &str) -> String {
        let all = crate::clients::routes::registry(&s.w, &s.a).routes;
        let key = all.into_iter().find(|e| e.view.name == name).unwrap().view.key;
        switch(&s.w, &mut s.a, &key, true).unwrap();
        key
    }
    #[test]
    fn a_client_without_freehand_keeps_its_tools() {
        let mut s = setup("own", &[]);
        s.a.settings.freehand = Some(false);
        let key = on(&mut s, "repo-files");
        for client in Client::ALL.iter().copied() {
            let p = plan(&s.w, &s.a, client, &Going::default(), true).unwrap();
            let settings = p.env.values().flatten().cloned().collect::<String>();
            let all = p.run.join(" ") + &settings;
            assert!(!all.contains("freehand.pyz") && !all.contains("strict-mcp"), "{all}");
            // The client starts the server of the project itself.
            assert!(all.contains("repo-files") && all.contains("_server"), "{all}");
            assert!(all.contains(&key), "{all}");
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
