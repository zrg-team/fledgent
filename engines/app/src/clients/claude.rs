//! Claude Code. Sources: code.claude.com/docs/en/memory, and what version 2.1.358 reads and writes.
mod asks;
mod screen;

use super::{
    dialog::{Answer, Asks, Desk, Dialog, Screen},
    guides::{
        below_home, is_file, markdown, place, read, says, upward, without_code, Found, Kind::*,
        Scope::*,
    },
    held::{tool_of, Held},
    install::{named, Plain},
    question::{Asking, Question},
    routes::Collector,
    settings::{object, settings, strings, Dict},
    shelf,
    start::{words, Made, Making, NOTES_TOOL},
    Own,
};
use crate::{
    contracts::{facts, FREEHAND, LOADER},
    fault,
    fault::Res,
    helpers::fields,
    home::World,
    messages::{Letter, WayIn},
    paths::{dirname, inside, is_absolute, join, relative, resolve},
    programs::{run, Job},
    project::repo_of,
    terminal::inbox,
    types::Client,
};
use fledgent_js as js;
use serde_json::{json, Value};
use std::{collections::HashSet, time::Duration};

const ASK: [&str; 9] = [
    "-p",
    "--safe-mode",
    "--no-session-persistence",
    "--disable-slash-commands",
    "--tools",
    "",
    "--strict-mcp-config",
    "--output-format",
    "json",
];

/// As `engines/tools/src/inbox.rs` says it.
const HALF: i32 = 3;

pub struct Claude;
impl Own for Claude {
    fn dialog(&self, screen: &Screen) -> Option<Dialog> {
        asks::dialog(screen)
    }
    fn answer(&self, desk: &dyn Desk, asks: &Asks, answers: &[Answer]) -> Res<()> {
        asks::answer(desk, asks, answers)
    }
    fn recovers_partial_team_answers(&self) -> bool {
        true
    }
    fn screen_reply(&self) -> Option<fn(&str, &str, usize) -> Option<String>> {
        Some(screen::assistant)
    }
    fn home(&self, world: &World) -> String {
        world.folder("CLAUDE_CONFIG_DIR", ".claude")
    }
    fn variables(&self) -> &'static [&'static str] {
        &["CLAUDE_CONFIG_DIR"]
    }
    fn leaves(&self, variable: &str) -> bool {
        js::pattern!(
            r"^(?:CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_(?:ENTRYPOINT|EXECPATH|SSE_PORT|TMPDIR|(?:SESSION|CHILD|STARTER|MESSAGING|BRIDGE)_\w+))$"
        )
        .is_match(variable)
    }
    fn neutral(&self, world: &World) -> Vec<String> {
        vec![self.home(world), join(&[&world.temp(), "claude"]), scratch(world)]
    }
    fn logs(&self, world: &World) -> Vec<String> {
        vec![join(&[&self.home(world), "projects"])]
    }
    fn packed(&self, world: &World) -> Option<String> {
        Some(join(&[&world.data, "archive", "claude", "projects"]))
    }
    fn sessions(&self, world: &World) -> Dict {
        fields(json!({ "claude": self.home(world), "archive": self.packed(world) }))
    }
    fn room(&self, world: &World) -> Dict {
        fields(json!({ "temp": scratch(world) }))
    }
    /// It names the plan and its limits in its settings.
    fn plan(&self, world: &World) -> Dict {
        fields(json!({ "config": state(world) }))
    }
    fn memory(&self, world: &World, projects: &mut [Dict]) -> Dict {
        let home = self.home(world);
        let own = settings(&join(&[&home, "settings.json"]));
        let wanted = |set: &Dict| set.get("autoMemoryEnabled").and_then(Value::as_bool);
        let on = !never_notes(world) && wanted(&own) != Some(false);
        for project in projects {
            // The settings of a project count more than those of the user.
            let root = project["root"].as_str().unwrap_or_default();
            let here = ["settings.local.json", "settings.json"]
                .iter()
                .find_map(|name| wanted(&settings(&join(&[root, ".claude", name]))));
            let off = never_notes(world) || !here.unwrap_or(on);
            project.insert("off".into(), off.into());
        }
        let dir = memory_folder(world, &own).map(|dir| resolve(&[&dir]));
        fields(json!({
            "claude": home, "claudeState": state(world), "claudeOn": on, "claudeDir": dir
        }))
    }
    fn session_name(&self) -> Option<&'static str> {
        Some("CLAUDE_CODE_SESSION_ID")
    }
    fn guides(&self, world: &World, root: &str) -> Vec<Found> {
        guides(world, root)
    }
    fn only(&self) -> &'static [&'static str] {
        &[".claude/", "CLAUDE_CODE_", "claude mcp", "/compact", "/clear", "/memory", "/hooks"]
    }
    fn servers(&self, c: &mut Collector, of_project: bool) {
        let (w, root) = (c.world, c.root.to_owned());
        let list = |v: Option<&Value>| -> Vec<String> {
            strings(v).unwrap_or_default().into_iter().map(str::to_owned).collect()
        };
        let file = state(w);
        let own = c.read(&file);
        // On Windows it writes the folder with slashes.
        let named =
            |all: &Value| all.get(&root).or_else(|| all.get(root.replace('\\', "/"))).cloned();
        let project = object(own.get("projects").and_then(named).as_ref());
        let mut denied = list(own.get("disabledMcpServers"));
        denied.extend(list(project.get("disabledMcpServers")));
        if !of_project {
            c.add("claude", &file, own.get("mcpServers"), "user", &denied);
            c.add("claude", &file, project.get("mcpServers"), "repo", &denied);
            return;
        }
        for file in [
            join(&[&self.home(w), "settings.json"]),
            join(&[&root, ".claude", "settings.json"]),
            join(&[&root, ".claude", "settings.local.json"]),
        ] {
            denied.extend(list(c.read(&file).get("disabledMcpjsonServers")));
        }
        let file = join(&[&root, ".mcp.json"]);
        let servers = c.read(&file);
        c.add("claude", &file, servers.get("mcpServers"), "repo", &denied);
    }
    fn held(&self, c: &mut Collector) -> Held {
        let mut held = Held::default();
        for file in rule_files(c.world, c.root) {
            let set = c.read(&file);
            // Only the servers in this list may start, and that of Fledgent is not one of them.
            held.all |= set.get("allowedMcpServers").is_some_and(Value::is_array)
                || js::truthy(set.get("allowManagedMcpServersOnly"));
            held.skills.extend(object(set.get("skillOverrides")).keys().cloned());
            let denied = set.get("deniedMcpServers").and_then(Value::as_array);
            for x in denied.into_iter().flatten() {
                // One that names a command or an address can mean any of them.
                held.tools.push(x["serverName"].as_str().map_or("*".into(), tool_of));
            }
            let rules = object(set.get("permissions"));
            for kind in ["allow", "ask", "deny"] {
                for rule in strings(rules.get(kind)).into_iter().flatten() {
                    if let Some(name) = rule.strip_prefix("mcp__") {
                        match kind {
                            "deny" => held.forbid(tool_of(name)),
                            _ => held.tools.push(tool_of(name)),
                        }
                    } else if let Some(name) = rule.strip_prefix("Skill") {
                        let name = name.trim_matches(['(', ')']).split([' ', ':']).next();
                        let name = name.filter(|n| !n.is_empty());
                        held.skills.push(name.unwrap_or("*").to_owned());
                    }
                }
            }
            if let Some(hooks) = set.get("hooks").map(js::text) {
                held.mentions(&hooks);
                held.skills.extend(hooks.contains("Skill").then(|| "*".to_owned()));
            }
        }
        for dir in [self.home(c.world), join(&[c.root, ".claude"])] {
            c.heads(&join(&[&dir, "agents"])).iter().for_each(|head| held.agent(head));
        }
        held
    }
    fn profile(&self, name: &str) -> (String, String) {
        (format!(".claude/agents/{name}.md"), format!("name: {name}"))
    }
    fn package(&self) -> Option<&'static str> {
        Some("@anthropic-ai/claude-code")
    }
    fn takes_skills(&self) -> bool {
        true
    }
    /// For it the folder is a plugin.
    fn skill_pack(&self, name: &str, about: &str) -> Option<([&'static str; 2], String)> {
        let about = json!({ "name": name, "version": "1.0.0", "description": about });
        Some(([".claude-plugin", "plugin.json"], js::text(&about)))
    }
    /// It counts for this user in this project, and no file of the project changes.
    fn takes_server(&self, s: &Plain) -> Option<Vec<String>> {
        let held = |name: &String| named(name, "${");
        let spec = match &s.url {
            Some(url) => {
                let key = s.bearer.as_ref().map(|name| format!("Bearer {}", held(name)));
                let headers = key.map(|key| json!({ "Authorization": key }));
                json!({ "type": "http", "url": url, "headers": headers.unwrap_or(json!({})) })
            }
            None => {
                let env: Dict = s.env.iter().map(|n| (n.clone(), held(n).into())).collect();
                json!({ "type": "stdio", "command": s.command[0], "args": s.command[1..], "env": env })
            }
        };
        let mut args = words(&["mcp", "add-json", "--scope", "local", &s.name]);
        args.push(js::text(&spec));
        Some(args)
    }
    fn start(&self, s: &mut Making) -> Res<Made> {
        let (mut args, mut input) = (vec![], None);
        let (off, supply) = (&facts(Client::Claude).off, &s.supply);
        let mut gone: Vec<&str> = vec![];
        gone.extend(
            supply.ways.bash.then_some(&off.tools.names).into_iter().flatten().map(|n| &**n),
        );
        if supply.strict {
            gone.extend(off.strict.names.iter().map(|n| &**n));
            args.extend(off.strict.args.iter().cloned());
        }
        if !gone.is_empty() {
            args.extend(["--disallowedTools".into(), gone.join(",")]);
        }
        // These count for this session only, in addition to what the user has set.
        let mut set = Dict::new();
        if !supply.hidden.is_empty() {
            let of = |name: &String| json!({ "serverName": name });
            set.insert("deniedMcpServers".into(), supply.hidden.iter().map(of).collect());
        }
        // The user can still call one that is read on demand by its name.
        let of = |all: &[String], how: &str| -> Dict {
            all.iter().map(|name| (name.clone(), how.into())).collect()
        };
        let mut skills = of(&supply.hidden_skills, "user-invocable-only");
        skills.extend(of(&supply.unused_skills, "off"));
        if !skills.is_empty() {
            set.insert("skillOverrides".into(), skills.into());
        }
        if let Some(dir) = s.going.known.as_ref().and_then(|known| known.folder.as_deref()) {
            // A member has a memory of its own, and it is kept like the one of the project: with links, a
            // list, and without being asked. It tells the session that the folder is already there.
            std::fs::create_dir_all(dir)?;
            set.insert("autoMemoryEnabled".into(), true.into());
            set.insert("autoMemoryDirectory".into(), dir.into());
        } else if s.going.member.is_some() && !s.going.known.as_ref().is_some_and(|k| k.keeps) {
            // Fledgent keeps the notes of this member. A variable would turn the others off as well, but the
            // programs of the session get that too, and Fledgent would take it for the wish of the user.
            set.insert("autoMemoryEnabled".into(), false.into());
            if !never_notes(s.world) {
                // With another value than 1, it counts more than the setting.
                s.env.insert(NEVER_NOTES.into(), None);
            }
        }
        if let Some(file) = &s.inbox {
            set.insert("hooks".into(), inbox_hook(s.world, file));
        }
        if s.loader.as_ref().is_some_and(|bridge| bridge.tools.contains(&NOTES_TOOL)) {
            // It writes its own notes without a question, so it does not ask about this tool either.
            let notes = format!("mcp__{LOADER}__{NOTES_TOOL}");
            set.insert("permissions".into(), json!({ "allow": [notes] }));
        }
        if !set.is_empty() {
            args.extend(["--settings".into(), js::text(&set)]);
        }
        let mut servers = Dict::new();
        for (name, bridge) in [(FREEHAND, &s.bash), (LOADER, &s.loader)] {
            let Some(bridge) = bridge else { continue };
            // It hides MCP tools behind its tool search unless a server asks otherwise.
            let own = json!({ "command": bridge.command, "args": bridge.args, "alwaysLoad": true });
            servers.insert(name.into(), own);
        }
        // They come to those in its own settings.
        for d in &supply.direct {
            let mut server = json!({ "command": d.command, "args": d.args });
            if d.args == [crate::team::pass::START] {
                server["alwaysLoad"] = json!(true);
            }
            servers.insert(d.name.clone(), server);
        }
        if !servers.is_empty() {
            args.extend(["--mcp-config".into(), js::text(&json!({ "mcpServers": servers }))]);
        }
        if supply.ways.shelf {
            args.extend(["--plugin-dir".into(), shelf::folder(s.world, &s.a.id)]);
        }
        if let Some(model) = &s.options.model {
            args.extend(words(&["--model", model]));
        }
        if let Some(effort) = &s.options.effort {
            args.extend(words(&["--effort", effort]));
        }
        args.extend(["--append-system-prompt".into(), s.instructions.clone()]);
        match s.going.resume.as_deref() {
            Some("last") => args.push("--continue".into()),
            Some(id) => args.extend(words(&["--resume", id])),
            None => {}
        }
        if s.going.resume.is_some() && s.going.fork {
            args.push("--fork-session".into());
        }
        match &s.going.task {
            Some(task) if s.interactive => args.extend(words(&["--", task])),
            Some(task) => {
                args.push("-p".into());
                input = Some(task.clone());
            }
            None => {}
        }
        Ok((args, input))
    }
    /// It has an inbox, and only programs of the session itself know the way into it. One of them has
    /// been there since the session began, see `inbox_hook`.
    fn way_in(&self, to: &Letter) -> Option<WayIn> {
        let file = inbox(&join(&[&to.world.data, "terminals"]), &to.about.id);
        let tools = to.world.sibling("tools");
        if !crate::home::there(&file) {
            return None;
        }
        Some(Box::new(move |text| {
            let args = words(&["_inbox", "put", &file]);
            let mut job = Job::new(&tools, &args, Duration::from_secs(20));
            job.input = text.as_bytes();
            let code = run(job)?.code;
            // It has the text, but nobody knows whether the session has it.
            if code.is_none_or(|code| code == HALF) {
                return Err(fault!("askUnread"));
            }
            Ok(code == Some(0))
        }))
    }
    fn can_answer(&self, line: &[String], dir: &str) -> bool {
        super::question::advertises(
            line,
            dir,
            &["--help"],
            &[
                "--safe-mode",
                "--tools",
                "--strict-mcp-config",
                "--disable-slash-commands",
                "--no-session-persistence",
            ],
        )
    }
    fn ask(&self, q: Question) -> Res<Asking> {
        Ok(q.with(&ASK))
    }
}
/// Starts the program that puts messages of other sessions into this one. The client tells the variables
/// only to what it starts itself. It marks such a message as one that the user has not written.
fn inbox_hook(world: &World, file: &str) -> Value {
    let names = ["CLAUDE_CODE_MESSAGING_SOCKET", "CLAUDE_CODE_MESSAGING_TOKEN"];
    let lines = [
        json!({ "type": "auth", "token": "WORD" }),
        json!({ "type": "user", "message": { "role": "user", "content": "TEXT" } }),
    ];
    let args = ["_inbox", "open", file].into_iter().chain(names).map(str::to_owned);
    let args: Vec<String> = args.chain(lines.iter().map(js::text)).collect();
    let hook = json!({
        "type": "command", "command": world.sibling("tools"), "args": args, "timeout": 20
    });
    json!({ "SessionStart": [{ "hooks": [hook] }] })
}
/// What it knows about each project, with the MCP servers of the user.
fn state(world: &World) -> String {
    join(&[world.var("CLAUDE_CONFIG_DIR").unwrap_or(&world.home), ".claude.json"])
}
/// Its settings with rules, those of the user before those of the project. The first ones are of the
/// company that has set up this computer.
fn rule_files(world: &World, root: &str) -> [String; 4] {
    let company = match std::env::consts::OS {
        "windows" => r"C:\Program Files\ClaudeCode",
        "macos" => "/Library/Application Support/ClaudeCode",
        _ => "/etc/claude-code",
    };
    let of_project = |name| join(&[root, ".claude", name]);
    [
        join(&[company, "managed-settings.json"]),
        join(&[&Claude.home(world), "settings.json"]),
        of_project("settings.json"),
        of_project("settings.local.json"),
    ]
}
/// Where it puts what its programs in the background write.
fn scratch(world: &World) -> String {
    #[cfg(unix)]
    // SAFETY: this only asks for a number that every process has.
    let own = {
        let _ = world;
        format!("/tmp/claude-{}", unsafe { libc::getuid() })
    };
    #[cfg(not(unix))]
    let own = join(&[&world.temp(), "claude"]);
    own
}
const NEVER_NOTES: &str = "CLAUDE_CODE_DISABLE_AUTO_MEMORY";
fn never_notes(world: &World) -> bool {
    world.is(NEVER_NOTES, "1")
}
/// The folder that the user chose for all its notes.
fn memory_folder(world: &World, set: &Dict) -> Option<String> {
    let dir = set.get("autoMemoryDirectory")?.as_str().filter(|dir| !dir.is_empty())?;
    Some(below_home(world, dir))
}
/// The name of the folder of a project in its own folder.
fn dashes(path: &str) -> String {
    let sign =
        |c: char| if c.is_ascii_alphanumeric() { c.to_string() } else { "-".repeat(c.len_utf16()) };
    path.chars().map(sign).collect()
}
/// The list of what it noted about a project, unless the user turned that off.
fn memory(world: &World, root: &str, set: &Dict) -> Option<String> {
    if never_notes(world) || set.get("autoMemoryEnabled") == Some(&false.into()) {
        return None;
    }
    if let Some(dir) = memory_folder(world, set) {
        return Some(join(&[&dir, "MEMORY.md"]));
    }
    let repo = repo_of(root).unwrap_or_else(|_| root.to_owned());
    Some(join(&[&Claude.home(world), "projects", &dashes(&repo), "memory", "MEMORY.md"]))
}

/// Rules for certain files only come in when it opens such a file.
fn always(file: &str) -> bool {
    let text = read(file);
    let head = js::pattern!(r"^\uFEFF?---\r?\n([\s\S]*?)\r?\n---").captures(&text);
    let head = head.map_or("", |m| m.get(1).map_or("", |m| m.as_str()));
    let some = |line: &str| js::pattern!(r"^paths\s*:").is_match(line);
    !js::trim(&text).is_empty() && !js::rows(head).any(some)
}
fn guides(w: &World, root: &str) -> Vec<Found> {
    let own = Claude.home(w);
    let set = settings(&join(&[&own, "settings.json"]));
    let on = !w.is("CLAUDE_CODE_DISABLE_CLAUDE_MDS", "1");
    let mut found = vec![];
    let add = |found: &mut Vec<Found>, file: String, kind, scope| {
        if says(&file) {
            found.push(Found::new(file, kind, scope));
        }
    };
    let rules = |found: &mut Vec<Found>, dir: String, scope| {
        let list: Vec<String> = markdown(&dir).into_iter().filter(|f| always(f)).collect();
        if !list.is_empty() {
            found.push(Found { list: Some(list), ..Found::new(dir, Rules, scope) });
        }
    };
    let plugins = object(set.get("pluginConfigs"));
    let choice = ["cc-plugin-agents-md@builtin", "agents-md@builtin"].iter().find_map(|id| {
        let options = object(object(plugins.get(*id)).get("options"));
        options.get("instructionFiles")?.as_str().map(str::to_owned)
    });
    if on {
        let admin = match std::env::consts::OS {
            "windows" => r"C:\Program Files\ClaudeCode",
            "macos" => "/Library/Application Support/ClaudeCode",
            _ => "/etc/claude-code",
        };
        add(&mut found, join(&[admin, "CLAUDE.md"]), Usual, Machine);
    }
    if on && choice.as_deref() != Some("managed-only") {
        let user = join(&[&own, "CLAUDE.md"]);
        add(&mut found, user.clone(), Usual, User);
        rules(&mut found, join(&[&own, "rules"]), User);
        let mut folders = upward(root);
        folders.reverse();
        // What is in `~/.claude` is for all projects, and never counts as part of the home folder.
        let usual = join(&[&w.home, ".claude"]);
        let mine: Vec<Vec<String>> = folders
            .iter()
            .map(|dir| {
                let names = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];
                let files = names.iter().map(|name| join(&[dir, name]));
                files.filter(|f| *f != user && dirname(f) != usual && is_file(f)).collect()
            })
            .collect();
        let agents = match choice.as_deref() {
            Some("claude-md-and-agents-md") => true,
            Some("claude-md") => false,
            _ => mine.iter().all(Vec::is_empty),
        };
        for (dir, files) in folders.iter().zip(mine) {
            for file in files {
                let (personal, at) = (file.ends_with("CLAUDE.local.md"), found.len());
                add(&mut found, file, Usual, place(root, dir));
                found[at..].iter_mut().for_each(|x| x.personal = personal);
            }
            for name in ["AGENTS.md", ".claude/AGENTS.md"].iter().filter(|_| agents) {
                let file = join(&[dir, name]);
                if own == usual || dirname(&file) != usual {
                    add(&mut found, file, Usual, place(root, dir));
                }
            }
        }
        rules(&mut found, join(&[root, ".claude", "rules"]), Project);
        imported(w, root, &mut found);
    }
    if let Some(file) = memory(w, root, &set).filter(|_| on) {
        add(&mut found, file, Memory, Project);
    }
    found
}
/// The files that a CLAUDE.md or AGENTS.md names with `@path`, outside of code.
fn imports(file: &str, home: &str) -> Vec<String> {
    let text = without_code(&read(file));
    let named = js::pattern!(r"(?:^|\s)@((?:\\ |[^\s\\])+)");
    let path = |m: js::Captures| {
        let name = m[1].replace("\\ ", " ");
        let name = match name.strip_prefix("~/") {
            Some(rest) => format!("{home}/{rest}"),
            None => name,
        };
        resolve(&[&dirname(file), &name])
    };
    named.captures_iter(&text).map(path).filter(|file| is_file(file)).collect()
}
/// Up to four files deep. One from outside the project needs the user's approval in the client.
fn imported(w: &World, root: &str, found: &mut Vec<Found>) {
    let projects = object(settings(&state(w)).get("projects"));
    let same = |dir: &str| is_absolute(dir) && relative(root, dir).is_empty();
    let here = projects.iter().find(|(dir, _)| same(dir)).map(|(_, v)| v);
    let allowed = object(here).get("hasClaudeMdExternalIncludesApproved") == Some(&true.into());
    let mut known: HashSet<String> = found.iter().flat_map(Found::files).collect();
    let mut level = found.clone();
    for _ in 0..4 {
        let mut next = vec![];
        for from in &level {
            for file in from.files() {
                for name in imports(&file, &w.home) {
                    let fine = allowed || from.scope == User || inside(root, &name);
                    if fine && !known.contains(&name) && says(&name) {
                        known.insert(name.clone());
                        let by = Some(file.clone());
                        next.push(Found { by, ..Found::new(name, Import, from.scope) });
                    }
                }
            }
        }
        found.extend(next.iter().cloned());
        level = next;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        clients::{
            guides::tests::{desk, found},
            start::{
                plan,
                tests::{has, setup, task},
            },
        },
        testing::world,
    };
    #[test]
    fn a_session_gets_only_freehand() {
        let s = setup("claude", &[]);
        let p = plan(&s.w, &s.a, Client::Claude, &task("Do it"), false).unwrap();
        assert_eq!((p.input.as_deref(), p.cwd.as_str()), (Some("Do it"), &*s.a.root));
        assert!(p.run.contains(&"--strict-mcp-config".into()) && p.run.last().unwrap() == "-p");
        let at = p.run.iter().position(|w| w == "--mcp-config").unwrap();
        let config = js::parse(&p.run[at + 1]).unwrap();
        let args = config["mcpServers"][FREEHAND]["args"].as_array().unwrap();
        let own = [json!(s.w.app), json!("--tool=Bash"), json!("--on-demand=chosen")];
        assert_eq!(args[args.len() - 3..], own);
        assert_eq!(p.env["FLEDGENT_SESSION_AGENT"].as_deref(), Some(&*s.a.id));
        assert_eq!(p.env["FLEDGENT_MCP_PIPE"], None);
        let mut going = task("Go on");
        (going.resume, going.fork) = (Some("last".into()), true);
        let p = plan(&s.w, &s.a, Client::Claude, &going, true).unwrap();
        assert!(has(&p, &["--continue", "--fork-session", "--", "Go on"]) && p.input.is_none());
    }
    #[test]
    fn model_and_effort_are_session_options_even_on_continue() {
        let s = setup("claude-options", &[]);
        let mut going = task("Go on");
        going.options = Some(crate::types::RunOptions {
            model: Some("sonnet".into()),
            effort: Some("high".into()),
        });
        for interactive in [false, true] {
            going.resume = interactive.then(|| "last".into());
            let p = plan(&s.w, &s.a, Client::Claude, &going, interactive).unwrap();
            assert!(has(&p, &["--model", "sonnet", "--effort", "high"]));
            if interactive {
                assert!(has(&p, &["--continue", "--", "Go on"]));
            } else {
                assert_eq!(p.input.as_deref(), Some("Go on"));
            }
        }
    }
    #[test]
    fn a_file_from_outside_the_project_needs_an_approval() {
        let (desk, root) = desk(
            "imports",
            &[
                ("work/shop/CLAUDE.md", "@~/own.md @../my\\ notes.md @missing.md @CLAUDE.md"),
                ("own.md", "Own"),
                ("work/my notes.md", "@shop/deep.md"),
                ("work/shop/deep.md", "Deep"),
            ],
        );
        let w = world(&desk, &[]);
        assert_eq!(found(&w, &root).len(), 1);
        let approved = json!({
            "projects": { &root: { "hasClaudeMdExternalIncludesApproved": true } }
        });
        desk.write(".claude.json", &approved.to_string());
        let files = found(&w, &root);
        let by: Vec<_> = files.iter().map(|f| (&*f.label, f.by.as_deref())).collect();
        let wanted = [
            ("CLAUDE.md", None),
            ("~/own.md", Some("CLAUDE.md")),
            ("~/work/my notes.md", Some("CLAUDE.md")),
            ("deep.md", Some("~/work/my notes.md")),
        ];
        assert_eq!(by, wanted);
    }
    #[test]
    fn what_it_noted_is_read_too() {
        let (desk, root) = desk("memory", &[("mem/MEMORY.md", "Chosen")]);
        let own = join(&[".claude/projects", &dashes(&root), "memory/MEMORY.md"]);
        desk.write(&own, "Noted");
        let noted = |w: &World| {
            let files = found(w, &root);
            files.into_iter().find(|f| f.kind == Memory).map(|f| f.text)
        };
        assert_eq!(noted(&world(&desk, &[])).as_deref(), Some("Noted"));
        assert_eq!(noted(&world(&desk, &[("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")])), None);
        desk.write(".claude/settings.json", r#"{"autoMemoryDirectory":"~/mem"}"#);
        assert_eq!(noted(&world(&desk, &[])).as_deref(), Some("Chosen"));
        desk.write(".claude/settings.json", r#"{"autoMemoryEnabled":false}"#);
        assert_eq!(noted(&world(&desk, &[])), None);
        assert_eq!(dashes("C:\\Dự án\\x_1"), "C--D---n-x-1");
    }
}
