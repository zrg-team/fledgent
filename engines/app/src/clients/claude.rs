//! Claude Code. Sources: code.claude.com/docs/en/memory, and what version 2.1.358 reads and writes.
use super::{
    guides::{
        below_home, is_file, markdown, place, read, says, upward, without_code, Found, Kind::*,
        Scope::*,
    },
    question::{Asking, Question},
    routes::Collector,
    settings::{object, settings, strings, Dict},
    start::{words, Made, Making},
    Own,
};
use crate::{
    contracts::{facts, FREEHAND},
    fault::Res,
    helpers::fields,
    home::World,
    paths::{dirname, inside, is_absolute, join, relative, resolve},
    project::repo_of,
    types::Client,
};
use fledgent_js as js;
use serde_json::{json, Value};
use std::collections::HashSet;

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

pub struct Claude;
impl Own for Claude {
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
        let project = object(own.get("projects").and_then(|all| all.get(&root)));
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
    fn profile(&self, name: &str) -> (String, String) {
        (format!(".claude/agents/{name}.md"), format!("name: {name}"))
    }
    fn package(&self) -> Option<&'static str> {
        Some("@anthropic-ai/claude-code")
    }
    fn start(&self, s: &mut Making) -> Res<Made> {
        let (mut args, mut input) = (vec![], None);
        if let Some(bridge) = &s.bridge {
            args.extend(facts(Client::Claude).off.args.iter().cloned());
            // It hides MCP tools behind its tool search unless a server asks otherwise.
            let own = json!({ "command": bridge.command, "args": bridge.args, "alwaysLoad": true });
            args.extend([
                "--mcp-config".into(),
                js::text(&json!({ "mcpServers": { FREEHAND: own } })),
            ]);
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
    fn ask(&self, q: Question) -> Res<Asking> {
        Ok(q.with(&ASK))
    }
}

/// What it knows about each project, with the MCP servers of the user.
fn state(world: &World) -> String {
    join(&[world.var("CLAUDE_CONFIG_DIR").unwrap_or(&world.home), ".claude.json"])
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
fn never_notes(world: &World) -> bool {
    world.is("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")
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
        assert_eq!(args[args.len() - 2..], [json!(s.w.app), json!("--tool=Bash")]);
        assert_eq!(p.env["FLEDGENT_SESSION_AGENT"].as_deref(), Some(&*s.a.id));
        assert_eq!(p.env["FLEDGENT_MCP_PIPE"], None);
        let mut going = task("Go on");
        (going.resume, going.fork) = (Some("last".into()), true);
        let p = plan(&s.w, &s.a, Client::Claude, &going, true).unwrap();
        assert!(has(&p, &["--continue", "--fork-session", "--", "Go on"]) && p.input.is_none());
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
