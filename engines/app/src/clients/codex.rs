//! Codex. Sources: developers.openai.com/codex/guides/agents-md, and
//! learn.chatgpt.com/docs/customization/memories with the source of version 0.180.0. Its rules were
//! also checked with that version itself.
mod asks;
mod browser;

use super::{
    dialog::{Answer, Asks, Desk, Dialog, Screen},
    direct::SECONDS,
    guides::{is_file, place, project_of, says, size_of, texts, upward, Found, Kind::*, Scope::*},
    held::Held,
    install::Plain,
    own,
    question::{Asking, Question},
    routes::Collector,
    settings::{object, settings, text_of, Dict},
    start::{asked, executable, words, Made, Making, FREE},
    Own, RunModel,
};
use crate::{
    contracts::{facts, FREEHAND, LOADER, OWN_SERVERS},
    fault,
    fault::Res,
    helpers::fields,
    home::{there, World},
    messages::{Letter, WayIn},
    paths::{inside, join},
    programs::{run, Job},
    terminal::clean,
    types::Client,
};
use fledgent_js as js;
use serde_json::{json, Value};
use std::time::Duration;

const ASK: [&str; 13] = [
    "exec",
    "--json",
    "--ephemeral",
    "--skip-git-repo-check",
    "--ignore-user-config",
    "--ignore-rules",
    "--sandbox",
    "read-only",
    "--disable",
    "shell_tool",
    "-c",
    "web_search=\"disabled\"",
    "-",
];
/// It passes only the variables on that a server names. These are for Freehand.
const FOR_FREEHAND: [&str; 8] = [
    "FLEDGENT_MCP_PIPE",
    "FLEDGENT_HOME",
    "FLEDGENT_PYTHON",
    "FREEHAND_BASH",
    "CHERE_INVOKING",
    "FREEHAND_HOME",
    "FLEDGENT_TERMINAL",
    crate::messages::PROOF,
];

pub struct Codex;
impl Own for Codex {
    fn dialog(&self, screen: &Screen) -> Option<Dialog> {
        asks::dialog(screen)
    }
    fn waits_silently(&self) -> bool {
        true
    }
    fn answer(&self, desk: &dyn Desk, asks: &Asks, answers: &[Answer]) -> Res<()> {
        asks::answer(desk, asks, answers)
    }
    fn home(&self, world: &World) -> String {
        world.folder("CODEX_HOME", ".codex")
    }
    fn variables(&self) -> &'static [&'static str] {
        &["CODEX_HOME"]
    }
    fn leaves(&self, variable: &str) -> bool {
        js::pattern!(r"^CODEX_(?:THREAD_ID|INTERNAL_\w+|SANDBOX\w*|CI|MANAGED_\w+)$")
            .is_match(variable)
    }
    fn neutral(&self, world: &World) -> Vec<String> {
        vec![self.home(world)]
    }
    fn logs(&self, world: &World) -> Vec<String> {
        ["sessions", "archived_sessions"].map(|name| join(&[&self.home(world), name])).to_vec()
    }
    fn models(&self, world: &World) -> Vec<RunModel> {
        let path = join(&[&self.home(world), "models_cache.json"]);
        let Some(text) = text_of(&path, 4 << 20) else { return vec![] };
        let Ok(cache) = serde_json::from_str::<Value>(&text) else { return vec![] };
        let Some(models) = cache["models"].as_array() else { return vec![] };
        models
            .iter()
            .filter(|m| m["visibility"] == "list")
            .filter_map(|m| {
                let model = m["slug"].as_str()?.to_owned();
                let efforts = m["supported_reasoning_levels"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|level| level["effort"].as_str().map(str::to_owned))
                    .collect();
                Some(RunModel { model, efforts })
            })
            .collect()
    }
    fn generated_images(&self) -> Option<&'static str> {
        Some("generated_images")
    }
    fn sessions(&self, world: &World) -> Dict {
        fields(json!({ "codex": self.home(world) }))
    }
    fn memory(&self, world: &World, _projects: &mut [Dict]) -> Dict {
        let home = self.home(world);
        let set = settings(&join(&[&home, "config.toml"]));
        let version = object(set.get("memories")).get("version").map(|v| js::name(Some(v)));
        let version = version.filter(|v| v != "null").unwrap_or_default().replacen('v', "", 1);
        let first = join(&[&home, "memories"]);
        // A new installation starts with version 2, and an old one keeps what it has.
        let old = if version.is_empty() { there(&first) } else { version == "1" };
        let dir = if old { first } else { join(&[&home, "memories_v2"]) };
        let on = object(set.get("features")).get("memories") == Some(&true.into());
        fields(json!({ "codex": home, "codexDir": dir, "codexOn": on }))
    }
    fn remember(&self, on: bool) -> Option<[&'static str; 3]> {
        Some(["features", if on { "enable" } else { "disable" }, "memories"])
    }
    fn session_name(&self) -> Option<&'static str> {
        Some("CODEX_THREAD_ID")
    }
    fn guides(&self, world: &World, root: &str) -> Vec<Found> {
        let own = self.home(world);
        let set = settings(&join(&[&own, "config.toml"]));
        let names = ["AGENTS.override.md", "AGENTS.md"].map(str::to_owned);
        let mut found = vec![];
        if let Some(first) = names.iter().map(|name| join(&[&own, name])).find(|f| says(f)) {
            found.push(Found::new(first, Usual, User));
        }
        let more = texts(set.get("project_doc_fallback_filenames"));
        let marks = match set.get("project_root_markers") {
            Some(v) if v.is_array() => texts(Some(v)),
            _ => vec![".git".to_owned()],
        };
        let top = project_of(root, &marks).unwrap_or_else(|| root.to_owned());
        // Whatever comes after this many bytes is not read any more.
        let most = set.get("project_doc_max_bytes").and_then(Value::as_f64);
        let mut left = most.unwrap_or(32768.0);
        for dir in upward(root).iter().filter(|dir| inside(&top, dir)).rev() {
            // One file of each folder. An empty one also keeps the next name from being read.
            let there_is = |name: &&String| is_file(&join(&[dir, name]));
            let Some(name) = names.iter().chain(&more).find(there_is) else { continue };
            let file = join(&[dir, name]);
            if !says(&file) || left <= 0.0 {
                continue;
            }
            let size = size_of(&file).unwrap_or_default() as f64;
            let stops = (size > left).then_some(left as u64);
            left -= size;
            let kind = if names.contains(name) { Usual } else { Named };
            found.push(Found { stops, ..Found::new(file, kind, place(root, dir)) });
        }
        found
    }
    fn only(&self) -> &'static [&'static str] {
        &[".codex/", "CODEX_HOME", "codex exec", "codex mcp"]
    }
    fn is_browser(&self, name: &str, spec: &Dict) -> bool {
        browser::is_it(name, spec)
    }
    fn current_browser(&self, spec: &Dict) -> Option<Dict> {
        browser::current(spec)
    }
    fn about_browser(&self, world: &World, spec: &Dict) -> Option<String> {
        browser::about(&self.home(world), spec)
    }
    fn servers(&self, c: &mut Collector, of_project: bool) {
        let (file, scope) = match of_project {
            true => (join(&[c.root, ".codex", "config.toml"]), "repo"),
            false => (join(&[&self.home(c.world), "config.toml"]), "user"),
        };
        let servers = c.read(&file);
        c.add("codex", &file, servers.get("mcp_servers"), scope, &[]);
    }
    fn held(&self, c: &mut Collector) -> Held {
        let mut held = Held::default();
        for dir in [self.home(c.world), join(&[c.root, ".codex"])] {
            let set = c.read(&join(&[&dir, "config.toml"]));
            let skills = object(set.get("skills"));
            for x in skills.get("config").and_then(Value::as_array).into_iter().flatten() {
                let path = x["path"].as_str().map(|p| p.replace('\\', "/"));
                let path = path.map(|p| p.trim_end_matches("/SKILL.md").to_owned());
                let folder = path.as_deref().and_then(|p| p.rsplit('/').next());
                held.skills.extend(x["name"].as_str().or(folder).map(str::to_owned));
            }
            let hooks = c.read(&join(&[&dir, "hooks.json"]));
            [set.get("hooks").map(js::text), Some(js::text(&*hooks))]
                .iter()
                .flatten()
                .for_each(|text| held.mentions(text));
        }
        held
    }
    /// It has no profiles, so an agent is a skill there.
    fn profile(&self, name: &str) -> (String, String) {
        (format!(".agents/skills/{name}/SKILL.md"), format!("name: {name}"))
    }
    fn package(&self) -> Option<&'static str> {
        Some("@openai/codex")
    }
    /// It only has one list, for all projects. The value of a variable would stand in its file.
    fn takes_server(&self, s: &Plain) -> Option<Vec<String>> {
        let mut args = words(&["mcp", "add", &s.name]);
        match &s.url {
            Some(url) => {
                args.extend(words(&["--url", url]));
                let key = s.bearer.iter().flat_map(|name| words(&["--bearer-token-env-var", name]));
                args.extend(key);
            }
            None if !s.env.is_empty() => return None,
            None => {
                args.push("--".into());
                args.extend(s.command.iter().cloned());
            }
        }
        Some(args)
    }
    fn start(&self, s: &mut Making) -> Res<Made> {
        let resume = s.going.resume.as_deref();
        let mut args = vec![];
        if !s.interactive {
            args.push("exec".into());
        } else if resume.is_some() {
            args.push(if s.going.fork { "fork" } else { "resume" }.into());
        }
        let (off, supply) = (&facts(Client::Codex).off, &s.supply);
        if supply.strict {
            args.extend(isolation(&s.line, &s.cwd, supply.browser.as_ref())?);
        }
        args.extend(supply.browser.iter().flat_map(browser::mended));
        for (name, bridge, keys) in
            [(FREEHAND, &s.bash, vec![]), (LOADER, &s.loader, supply.variables())]
        {
            let Some(bridge) = bridge else { continue };
            // The user answers for a call. Looking something up and taking notes needs no answer.
            let free = bridge.tools.iter().filter(|tool| FREE.contains(tool));
            let free: Vec<_> =
                free.map(|tool| format!(r#"{tool}={{approval_mode="approve"}}"#)).collect();
            let more = match free.is_empty() {
                true => String::new(),
                false => format!(",tools={{{}}}", free.join(",")),
            };
            let tools = js::text(&bridge.tools);
            let (command, list) = (js::text(&bridge.command), js::text(&bridge.args));
            let cwd = js::text(&s.cwd);
            let moved = Client::ALL.iter().flat_map(|c| own(*c).variables());
            let passed = FOR_FREEHAND.iter().chain(moved).copied();
            let passed = js::text(&passed.chain(keys.iter().map(|k| &**k)).collect::<Vec<_>>());
            args.extend(["-c".into(), format!(
                r#"mcp_servers.{name}={{command={command},args={list},cwd={cwd},required=true,enabled_tools={tools},default_tools_approval_mode="prompt",tool_timeout_sec=3610,env_vars={passed}{more}}}"#
            )]);
        }
        if supply.ways.bash {
            args.extend(off.tools.args.iter().cloned());
        }
        if supply.strict {
            args.extend(off.strict.args.iter().cloned());
        }
        // These count for this session only, in addition to what the user has set.
        for name in &supply.hidden {
            args.extend(["-c".into(), format!("mcp_servers.{name}.enabled=false")]);
        }
        let mut skills = supply.hidden_skills.iter().chain(&supply.unused_skills).peekable();
        if skills.peek().is_some() {
            let of = |name: &String| format!("{{name={},enabled=false}}", js::text(name));
            let all: Vec<String> = skills.map(of).collect();
            args.extend(["-c".into(), format!("skills.config=[{}]", all.join(","))]);
        }
        for d in &supply.direct {
            let (command, list) = (js::text(&d.command), js::text(&d.args));
            let passed = js::text(&d.variables);
            args.extend(["-c".into(), format!(
                "mcp_servers.{}={{command={command},args={list},env_vars={passed},startup_timeout_sec={SECONDS}}}",
                d.name
            )]);
        }
        if s.going.member.is_some() {
            args.extend(words(&["-c", "features.memories=false"]));
        }
        if let Some(model) = &s.options.model {
            args.extend(words(&["--model", model]));
        }
        // The interactive client, including resume and fork, has no --effort flag.
        if let Some(effort) = &s.options.effort {
            args.extend(["-c".into(), format!("model_reasoning_effort={}", js::text(effort))]);
        }
        let told = format!("developer_instructions={}", js::text(&s.instructions));
        args.extend(["-c".into(), told]);
        if !s.interactive {
            args.push("-".into());
            return Ok((args, s.going.task.clone()));
        }
        args.extend(resume.map(|id| if id == "last" { "--last" } else { id }.to_owned()));
        if let Some(task) = &s.going.task {
            args.extend(words(&["--", task]));
        }
        Ok((args, None))
    }
    /// It keeps messages for a session, and the session takes the next one when it is free.
    fn way_in(&self, to: &Letter) -> Option<WayIn> {
        let key = to.key?.to_owned();
        let cwd = to.about.dir.clone().unwrap_or_else(|| to.root.to_owned());
        let line = executable(to.world, to.root, Client::Codex, &cwd).ok()?;
        let env = clean(to.world);
        Some(Box::new(move |text| {
            let (file, args) = line.split_first().expect("it has a program");
            let more = ["queue", "--thread", &key, "--message", text].map(str::to_owned);
            let args: Vec<String> = args.iter().cloned().chain(more).collect();
            let mut job = Job::new(file, &args, Duration::from_secs(30));
            (job.dir, job.env) = (Some(cwd.as_str()), Some(env));
            // An older version has no such command, and says so before it does anything.
            Ok(run(job)?.ok())
        }))
    }
    fn can_answer(&self, line: &[String], dir: &str) -> bool {
        super::question::advertises(
            line,
            dir,
            &["exec", "--help"],
            &[
                "--sandbox",
                "read-only",
                "--disable",
                "--ephemeral",
                "--ignore-user-config",
                "--ignore-rules",
            ],
        )
    }
    fn ask(&self, q: Question) -> Res<Asking> {
        if !q.team {
            return Ok(q.with(&ASK));
        }
        let mut options = ASK[..ASK.len() - 1].to_vec();
        options.extend([
            "--disable",
            "unified_exec",
            "-c",
            "features.plugins=false",
            "-c",
            "features.memories=false",
            "-",
        ]);
        Ok(q.with(&options))
    }
}
/// It merges the servers of all its settings. The others are turned off for this session only, and
/// nobody gets their arguments or keys. The list is asked for with the options of the session. A
/// server of a plugin would be in it otherwise, and turning off a server that the session does not
/// have stops Codex at its start. Its own browser stays on.
fn isolation(line: &[String], cwd: &str, browser: Option<&Dict>) -> Res<Vec<String>> {
    let options = ["mcp", "list", "--json"].into_iter();
    let off = &facts(Client::Codex).off;
    let more = off.tools.args.iter().chain(&off.strict.args);
    let options: Vec<&str> = options.chain(more.map(|o| &**o)).collect();
    let list = || -> Option<Vec<String>> {
        let rows = js::parse(&asked(line, &options, cwd)?).ok()?;
        let mut off = vec![];
        for row in rows.as_array()? {
            let name = row["name"].as_str()?;
            if !js::pattern!("^[a-zA-Z0-9_-]+$").is_match(name) || OWN_SERVERS.contains(&name) {
                return None;
            }
            let stays = browser.is_some_and(|spec| browser::is_same(row, spec));
            if row["enabled"] != false && !stays {
                off.extend(["-c".to_owned(), format!("mcp_servers.{name}.enabled=false")]);
            }
        }
        Some(off)
    };
    list().ok_or_else(|| fault!("codexMcpUnchecked"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        clients::{
            guides::{guides, tests::desk},
            memory::setup as memories,
            start::{
                plan,
                tests::{has, setup, task},
                Going,
            },
        },
        testing::{world, Desk},
        types::OnDemand,
    };
    #[test]
    fn its_other_servers_are_off() {
        let s = setup("codex", &[]);
        let p = plan(&s.w, &s.a, Client::Codex, &task("Do it"), false).unwrap();
        assert!(has(&p, &["exec", "-c", "mcp_servers.other.enabled=false", "-c"]));
        let all = p.run.join(" ");
        assert!(!all.contains("mcp_servers.off"));
        // Freehand has to find the settings of every client in the session.
        for name in ["FREEHAND_HOME", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "XDG_CONFIG_HOME"] {
            assert!(all.contains(&format!("\"{name}\"")), "{name}");
        }
        // Without this, a message for OpenCode that Codex sends is not found there.
        assert!(all.contains(r#""XDG_DATA_HOME","OPENCODE_DB""#));
        assert_eq!(p.input.as_deref(), Some("Do it"));
        assert!(all.contains("developer_instructions="));
        let going = Going { resume: Some("abc-1".into()), ..Going::default() };
        let p = plan(&s.w, &s.a, Client::Codex, &going, true).unwrap();
        assert_eq!((&*p.run[1], &**p.run.last().unwrap()), ("resume", "abc-1"));
    }
    #[test]
    fn its_own_browser_stays_in_every_mode() {
        let mut s = setup("codex-keeps", &[]);
        let config = join(&[&s.w.home, ".codex", "config.toml"]);
        let server = "[mcp_servers.node_repl]\ncommand = 'node_repl'\nargs = []\n[mcp_servers.node_repl.env]\nBROWSER_USE_AVAILABLE_BACKENDS = 'chrome'\n[mcp_servers.x]\ncommand = 'x'\n";
        std::fs::create_dir_all(join(&[&s.w.home, ".codex"])).unwrap();
        std::fs::write(&config, server).unwrap();
        let env = json!({ "BROWSER_USE_AVAILABLE_BACKENDS": "chrome" });
        let own = json!({ "type": "stdio", "command": "node_repl", "args": [], "env": env });
        let rows = json!([{ "name": "node_repl", "enabled": true, "transport": own }, { "name": "x", "enabled": true }]);
        std::fs::write(join(&[&s.w.home, "bin", "mcp.json"]), js::text(&rows)).unwrap();
        let of = |a: &crate::types::Agent, w: &World| {
            let plan = plan(w, a, Client::Codex, &task("Look"), false).unwrap();
            plan.run.join(" ")
        };
        const OFF: &str = "mcp_servers.node_repl.enabled=false";
        for set in [OnDemand::Chosen, OnDemand::All, OnDemand::Off] {
            s.a.settings.on_demand = Some(set);
            let all = of(&s.a, &s.w);
            assert!(!all.contains(OFF), "{set:?}: {all}");
            // The other servers and the plugins of such a project are off as before.
            let strict = set == OnDemand::Chosen;
            assert_eq!(all.contains("features.plugins=false"), strict, "{set:?}");
            assert!(!strict || all.contains("mcp_servers.x.enabled=false"), "{all}");
            // The project can still go without it.
            let routes = crate::clients::routes::registry(&s.w, &s.a).routes;
            let view = routes.into_iter().find(|e| e.raw == "node_repl").unwrap().view;
            assert_eq!(view.used, Some(true), "{set:?}");
            assert_eq!(view.native.unwrap().code(), Some("nativePart"));
            let mut without = s.a.clone();
            crate::clients::routes::use_own(&s.w, &mut without, &view.key, false).unwrap();
            assert!(of(&without, &s.w).contains(OFF), "{set:?}");
        }
    }
    #[test]
    fn model_and_effort_precede_the_prompt_or_resume_id() {
        let s = setup("codex-options", &[]);
        let mut going = task("Go on");
        going.options = Some(crate::types::RunOptions {
            model: Some("gpt-6".into()),
            effort: Some("high".into()),
        });
        for interactive in [false, true] {
            going.resume = interactive.then(|| "abc-1".into());
            let p = plan(&s.w, &s.a, Client::Codex, &going, interactive).unwrap();
            assert!(has(&p, &["--model", "gpt-6", "-c", r#"model_reasoning_effort="high""#]));
            if interactive {
                assert!(has(&p, &["abc-1", "--", "Go on"]));
            } else {
                assert_eq!(p.run[1], "exec");
                assert_eq!(p.input.as_deref(), Some("Go on"));
            }
        }
    }
    #[test]
    fn only_visible_models_and_their_efforts_come_from_the_cache() {
        let desk = Desk::new("codex-models");
        let w = world(&desk, &[("CODEX_HOME", &desk.at("custom"))]);
        let path = "custom/models_cache.json";
        assert!(Codex.models(&w).is_empty());
        desk.write(path, "{");
        assert!(Codex.models(&w).is_empty());
        desk.write(
            path,
            r#"{"models":[
            {"visibility":"hide","slug":"internal"},
            {"visibility":"list","slug":"first","supported_reasoning_levels":[
                {"effort":"low","description":"not a name"},null,{"effort":"high"}
            ]},
            {"visibility":"list","slug":false},
            {"slug":"no-visibility"},
            {"visibility":"list","slug":"second"}
        ]}"#,
        );
        let got = Codex.models(&w);
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].model, "first");
        assert_eq!(got[0].efforts, ["low", "high"]);
        assert_eq!(got[1].model, "second");
        assert!(got[1].efforts.is_empty());
    }
    #[test]
    fn it_reads_one_file_of_each_folder_up_to_a_limit() {
        let config = "project_doc_fallback_filenames = ['NOTES.md']\nproject_doc_max_bytes = 5\n";
        let (desk, root) = desk(
            "codex-guides",
            &[
                (".codex/AGENTS.override.md", "Override"),
                (".codex/AGENTS.md", "Not this"),
                ("work/shop/AGENTS.md", "First"),
                ("work/shop/NOTES.md", "Not this"),
                ("work/shop/app/NOTES.md", "Second"),
                (".codex/config.toml", config),
            ],
        );
        let w = world(&desk, &[]);
        let read = || {
            let files = guides(&w, &join(&[&root, "app"])).files;
            files
                .into_iter()
                .filter(|f| f.clients.contains(&Client::Codex))
                .map(|f| f.text)
                .collect::<Vec<_>>()
        };
        assert_eq!(read(), ["First", "Override"]);
        desk.write(".codex/config.toml", &config.replace('5', "50"));
        assert_eq!(read(), ["Second", "First", "Override"]);
    }
    #[test]
    fn its_memory_keeps_the_version_that_it_started_with() {
        let desk = Desk::new("codex-memory");
        let of = || memories(&world(&desk, &[]), []);
        let (first, second) = (desk.at(".codex/memories"), desk.at(".codex/memories_v2"));
        assert_eq!(of()["codexDir"], *second);
        std::fs::create_dir_all(&first).unwrap();
        assert_eq!(of()["codexDir"], *first);
        for (version, wanted) in [("2", &second), ("'v1'", &first), ("'v2'", &second)] {
            let config = format!("[features]\nmemories = true\n[memories]\nversion = {version}\n");
            desk.write(".codex/config.toml", &config);
            assert_eq!(of()["codexDir"], **wanted, "{version}");
        }
        assert_eq!(of()["codexOn"], true);
    }
}
