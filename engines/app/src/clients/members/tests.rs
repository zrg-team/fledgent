use super::*;
use crate::{
    clients::{
        approval, badge,
        broker::{ask_session, claim},
        calls,
        profile::{compose, Known},
        routes::registry,
        start::{from_app, plan, tests::setup},
        vault::{self, Vault},
        ways::Ways,
    },
    store::Store,
    testing::{agent, world, Desk},
};
use parking_lot::Mutex;
use serde_json::{json, Value};
use std::{fs, sync::Arc, thread, time::Duration};

fn profile() -> Value {
    json!({
        "id":"m-lens","name":"Lens","role":"reviewer","title":"Reviewer","prompt":"Review every file.",
        "always":["Do not modify a file."],"memory":{"mode":"private"},
        "skills":{"project":false,"own":["own"],"off":[],"texts":{"own":"Review details","gone":"hidden"}},
        "servers":{"project":false,"own":["test","secret"],"off":[],"right":"ask",
            "rights":{},"tools":{"test":{"locked":false}}}
    })
}

fn save(w: &World, a: &Agent, m: &Value) {
    let s = Store::open(w).unwrap();
    s.db.execute(
        "INSERT OR REPLACE INTO members(agent,id,position,body) VALUES (?, ?, 0, ?)",
        rusqlite::params![a.id, m["id"].as_str().unwrap(), js::text(m)],
    )
    .unwrap();
}

#[test]
fn the_three_clients_get_the_role_while_ordinary_sessions_stay_ordinary() {
    let mut s = setup("member-plans", &[]);
    s.a.policy.instructions = Some("Project text".into());
    Store::open(&s.w).unwrap().add(&s.a).unwrap();
    save(&s.w, &s.a, &profile());
    let m = load(&s.w, &s.a.id, "m-lens").unwrap();
    assert_eq!(m.skills.own().collect::<Vec<_>>(), [("own", "Review details")]);
    assert!(!m.skills.from_project("other"));
    let going = Going { member: Some(m.id), task: Some("Check".into()), ..Going::default() };
    for client in Client::ALL.iter().copied() {
        let p = plan(&s.w, &s.a, client, &going, false).unwrap();
        assert_eq!(p.env[SESSION_MEMBER].as_deref(), Some("m-lens"));
        let text = if let Some(file) = p.guide.as_ref() {
            fs::read_to_string(file).unwrap()
        } else {
            p.run.join(" ")
        };
        assert!(
            text.find("Do not modify a file.").unwrap() < text.find("Review every file.").unwrap()
        );
        assert!(text.find("Review every file.").unwrap() < text.find("Project text").unwrap());
        assert!(text.contains("Member skill own") && text.contains("Lens (Reviewer)"));
        // All of them get the tool for notes, and none asks about it each time.
        let set = p.env.values().flatten().cloned().collect::<Vec<_>>().join(" ");
        let all = format!("{} {set}", p.run.join(" ")).replace('\\', "");
        assert!(text.contains("The memory tool of the fledgent_tools MCP server"), "{client}");
        assert!(all.contains("--notes"), "{client}");
        let free = match client {
            Client::Claude => r#""permissions":{"allow":["mcp__fledgent_tools__memory"]}"#,
            Client::Codex => r#"memory={approval_mode="approve"}"#,
            Client::Opencode => r#""fledgent_tools_memory":"allow""#,
        };
        assert!(all.contains(free), "{client}: {all}");
        if client == Client::Opencode {
            // It turns off every server of the user, and would turn off this one, too.
            let config = js::parse(p.env["OPENCODE_CONFIG_CONTENT"].as_deref().unwrap()).unwrap();
            let rules = config["policies"].as_array().unwrap();
            let last = |name: &str| {
                let mut of = rules.iter().filter(|r| r["resource"] == name || r["resource"] == "*");
                of.next_back().unwrap()["effect"].clone()
            };
            assert_eq!((last("fledgent_tools"), last("other")), ("allow".into(), "deny".into()));
        }
        let ordinary = plan(&s.w, &s.a, client, &Going::default(), true).unwrap();
        assert_eq!(ordinary.env[SESSION_MEMBER], None);
        assert!(!ordinary.run.join(" ").contains("m-lens"));
    }
    // Without Freehand nobody could open the skills of the member, so they are told.
    s.a.settings.freehand = Some(false);
    let text = plan(&s.w, &s.a, Client::Claude, &going, false).unwrap().run.join(" ");
    assert!(text.contains("[Member skill own]\nReview details\n[/Member skill]"));
    assert!(!text.contains("freehand skill own") && !text.contains("hidden"));
    let mut long = profile();
    long["skills"]["texts"]["own"] = "x".repeat(4000).into();
    long["skills"]["texts"]["more"] = "y".repeat(4000).into();
    long["skills"]["own"] = json!(["own", "more"]);
    save(&s.w, &s.a, &long);
    let text = plan(&s.w, &s.a, Client::Claude, &going, false).unwrap().run.join(" ");
    assert!(text.contains(&"y".repeat(4000)) != text.contains(&"x".repeat(4000)));
    save(&s.w, &s.a, &profile());
    s.a.settings.freehand = None;
    let forbidden = Going { optimize: true, ..going.clone() };
    assert!(plan(&s.w, &s.a, Client::Claude, &forbidden, true)
        .unwrap_err()
        .is("permissionChanged"));
    let removed = Going { member: Some("deleted".into()), ..going };
    assert!(plan(&s.w, &s.a, Client::Claude, &removed, true).unwrap_err().is("permissionChanged"));
}

#[test]
fn an_unprotected_project_still_checks_members_and_live_locks() {
    let desk = Desk::new("member-ticket");
    let w = world(&desk, &[]);
    let mut a = agent(&desk);
    let body = json!({"mcpServers":{"test":{"command":"x"},"other":{"command":"x"}}});
    desk.write("project/.mcp.json", &js::text(&body));
    a.route_keys = Some(registry(&w, &a).routes.into_iter().map(|r| r.view.key).collect());
    let store = Store::open(&w).unwrap();
    store.add(&a).unwrap();
    let mut value = profile();
    save(&w, &a, &value);
    let vault = Arc::new(Mutex::new(Vault::default()));
    let m = load(&w, &a.id, "m-lens").unwrap();
    let current = a.clone();
    let ticket = from_app(
        &w,
        &a,
        Client::Codex,
        Box::new(move || Ok(current.clone())),
        &vault,
        (false, Some(&m)),
        |ticket| Ok(ticket.unwrap().to_owned()),
    )
    .unwrap();
    assert!(claim(&ticket, &a.id, "codex", None).is_err());
    let s = claim(&ticket, &a.id, "codex", Some("m-lens")).unwrap();
    let mut session = w.clone();
    session.set("FLEDGENT_SESSION_AGENT", a.id.clone());
    session.set("FLEDGENT_SESSION_CLIENT", "codex".into());
    session.set("FLEDGENT_MCP_PIPE", s.capability.clone());
    session.set(SESSION_MEMBER, "m-lens".into());
    assert_eq!(ask_session(&session, &[]).unwrap().text, "[\"test\"]\n");
    let known = || badge::shown(&session, &store).unwrap().is_some();
    assert!(known());
    assert!(
        ask_session(&session, &["call".into(), "test".into(), "locked".into()]).unwrap().failed
    );
    value["servers"]["off"] = json!(["test"]);
    save(&w, &a, &value);
    assert_eq!(ask_session(&session, &[]).unwrap().text, "[]\n");
    let mut wrong = session.clone();
    wrong.set(SESSION_MEMBER, "m-other".into());
    assert!(ask_session(&wrong, &[]).unwrap().failed);
    store.db.execute("DELETE FROM members WHERE agent=?", [&a.id]).unwrap();
    assert!(ask_session(&session, &[]).unwrap().failed);
    // The client ends.
    assert!(known());
    drop(s);
    let end = std::time::Instant::now() + Duration::from_secs(10);
    while known() {
        assert!(std::time::Instant::now() < end, "the badge is still there");
        thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn a_member_has_one_memory_and_the_programs_of_its_session_do_not_hear_of_it() {
    const NEVER: &str = "CLAUDE_CODE_DISABLE_AUTO_MEMORY";
    for (name, set) in [("unset", None), ("on", Some("0")), ("never", Some("1"))] {
        let vars: Vec<_> = set.iter().map(|v| (NEVER, *v)).collect();
        let s = setup(&format!("member-memory-{name}"), &vars);
        Store::open(&s.w).unwrap().add(&s.a).unwrap();
        save(&s.w, &s.a, &profile());
        let with = |member: Option<&str>| {
            let going = Going { member: member.map(str::to_owned), ..Going::default() };
            plan(&s.w, &s.a, Client::Claude, &going, false).unwrap()
        };
        let p = with(Some("m-lens"));
        let at = p.run.iter().position(|arg| arg == "--settings").unwrap();
        assert_eq!(js::parse(&p.run[at + 1]).unwrap()["autoMemoryEnabled"], false);
        // A 0 would count more than the setting, and a 1 is the wish of the user.
        let gone = p.env.get(NEVER) == Some(&None);
        assert_eq!(gone, set != Some("1"), "{name}");
        // With a folder for the member, it keeps the notes itself.
        let folder = crate::paths::join(&[&s.w.data, "m-lens"]);
        let known = Known { keeps: true, folder: Some(folder.clone()), ..Known::default() };
        let (member, known) = (Some("m-lens".to_owned()), Some(known));
        let going = Going { member, known, ..Going::default() };
        let p = plan(&s.w, &s.a, Client::Claude, &going, false).unwrap();
        let at = p.run.iter().position(|arg| arg == "--settings").unwrap();
        let set = js::parse(&p.run[at + 1]).unwrap();
        assert_eq!(
            (&set["autoMemoryEnabled"], &set["autoMemoryDirectory"]),
            (&json!(true), &json!(folder))
        );
        assert!(std::path::Path::new(&folder).is_dir());
        let ordinary = with(None);
        assert!(!ordinary.env.contains_key(NEVER));
        assert!(!ordinary.run.join(" ").contains("autoMemory"));
    }
}

#[test]
fn a_member_hears_what_it_remembers_and_when_to_write_something_down() {
    let mut s = setup("member-told", &[]);
    let known = |lines: &[&str]| Known {
        lines: lines.iter().map(|l| l.to_string()).collect(),
        more: 0,
        ..Known::default()
    };
    let told = |a: &Agent, mode: &str, k: &Known| {
        let mut body = profile();
        body["memory"]["mode"] = mode.into();
        save(&s.w, a, &body);
        let m = load(&s.w, &a.id, "m-lens").unwrap();
        compose(&s.w, a, false, Ways::of(a, false), Some(Client::Claude), Some(k), Some(&m))
    };
    Store::open(&s.w).unwrap().add(&s.a).unwrap();
    // The first note is the one that nobody writes without being told.
    let first = told(&s.a, "private", &known(&[]));
    assert!(first.contains("[Member memory]\nYou have a memory of your own"));
    assert!(first.contains("It has no notes yet.") && first.contains("without being asked"));
    assert!(!first.contains("Notes of the project"));
    s.a.sync = Some(crate::types::SyncState { share: Some(true), ..Default::default() });
    let both = known(&["- own/a — Mine", "- b — Ours"]);
    let text = told(&s.a, "reads", &both);
    assert!(text.contains("no other member reads:\n- own/a — Mine\nNotes of the project"));
    assert!(text.contains("which everybody reads:\n- b — Ours\n"));
    assert!(text.contains("write [[NAME]]") && text.contains("without being asked"));
    assert!(text.contains("You only read the notes of the project."));
    // A client that keeps the notes itself knows how to write them, and only hears of the others.
    let mut own = known(&["- own/a — Mine", "- b — Ours"]);
    own.keeps = true;
    let text = told(&s.a, "reads", &own);
    assert!(text.contains("belongs to you alone") && text.contains("the line search: WORDS"));
    assert!(text.contains("does not have these notes of yours yet:\n- own/a — Mine\nNotes of"));
    assert!(!text.contains("without being asked. Add") && text.contains("The memory tool"));
    // With its own notes alone there is nothing to ask Fledgent for.
    let text = told(&s.a, "private", &own);
    assert!(text.contains("belongs to you alone") && !text.contains("The memory tool"));
    // It works with the notes of the project, and has none of its own.
    let ours = known(&["- b — Ours"]);
    let text = told(&s.a, "project", &ours);
    assert!(text.contains("which everybody reads:\n- b — Ours\n"));
    assert!(text.contains("Keep this memory without being asked"));
    assert!(!text.contains("no other member reads") && !text.contains("You only read"));
    assert!(told(&s.a, "project", &known(&[])).contains("It has no notes yet."));
    assert!(!told(&s.a, "off", &ours).contains("[Member memory]"));
    let mut plain = s.a.clone();
    (plain.settings.freehand, plain.settings.on_demand) =
        (Some(false), Some(crate::types::OnDemand::Off));
    let text = told(&plain, "reads", &own);
    assert!(text.contains("belongs to you alone") && !text.contains("The memory tool"));
    assert!(!told(&plain, "reads", &both).contains("[Member memory]"));
    // Without a shared memory there is nothing of the project.
    s.a.sync = None;
    assert!(!told(&s.a, "project", &known(&[])).contains("[Member memory]"));
}

#[test]
fn a_member_from_before_the_modes_keeps_what_it_had() {
    for (old, new) in [
        (json!({ "project": true }), "reads"),
        (json!({ "project": false }), "private"),
        (json!({ "mode": "off" }), "off"),
    ] {
        let mut memory = old;
        renewed(&mut memory);
        assert_eq!(memory, json!({ "mode": new }));
        // A version from before finds its switch, and this one finds the same mode again.
        for_earlier(&mut memory);
        assert_eq!(memory["project"], new == "reads");
        renewed(&mut memory);
        assert_eq!(memory, json!({ "mode": new }));
    }
    let desk = Desk::new("member-modes");
    let (w, a) = (world(&desk, &[]), agent(&desk));
    Store::open(&w).unwrap().add(&a).unwrap();
    let mut body = profile();
    body["memory"] = json!({ "project": true });
    save(&w, &a, &body);
    assert_eq!(load(&w, &a.id, "m-lens").unwrap().memory.mode, Mode::Reads);
}

/// A real local MCP server records only actual calls. No model or network service is used.
const SERVER: &str = r#"import sys, json
for line in sys.stdin:
    req = json.loads(line)
    if 'id' not in req: continue
    data = {}
    if req['method'] == 'tools/list':
        data = {'tools': [
            {'name':'read','annotations':{'readOnlyHint':True}},
            {'name':'write','annotations':{'readOnlyHint':False}},
            {'name':'unknown'}, {'name':'locked'}, {'name':'bad','annotations':{'readOnlyHint':'true'}}
        ]}
    if req['method'] == 'tools/call':
        name = req['params']['name']
        with open(__file__+'.log','a') as out: print(name,file=out)
        data = {'content':[{'type':'text','text':name}]}
    print(json.dumps({'jsonrpc':'2.0','id':req['id'],'result':data}),flush=True)
"#;

#[test]
fn only_approved_changes_reach_the_router_with_or_without_a_key() {
    // Exercise the actual Python adapter where Python is installed.
    let Some(python) = ["python3", "python"].into_iter().find_map(|p| {
        let out = std::process::Command::new(p)
            .args(["-ISB", "-c", "import sys; print(sys.executable)"])
            .output()
            .ok()?;
        out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_owned())
    }) else {
        return;
    };
    let desk = Desk::new("member-rights");
    let mut w = world(&desk, &[("FLEDGENT_PYTHON", &python)]);
    if let Ok(root) = std::env::var("SystemRoot") {
        w.set("SystemRoot", root);
    }
    let mut a = agent(&desk);
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../freehand");
    desk.write(
        "app/freehand.pyz",
        &format!(
            "import sys\nsys.path.insert(0, {})\nfrom router import serve\nsys.exit(serve())\n",
            js::text(&dir)
        ),
    );
    let file = desk.write("server.py", SERVER);
    let body = json!({"mcpServers":{"test":{"command":python,"args":[file]}}});
    desk.write("project/.mcp.json", &js::text(&body));
    Store::open(&w).unwrap().add(&a).unwrap();
    let secret =
        json!({"name":"secret","transport":"stdio","command":python,"args":[file],"env":["TOKEN"]});
    let protect =
        json!({"consent":true,"variable":"TOKEN","secret":"example","passphrase":"a passcode"});
    let vault = Arc::new(Mutex::new(Vault::default()));
    vault::write(&w, Some(&secret), None, Some(&protect), Some(&mut vault.lock())).unwrap();
    a.route_keys = Some(
        registry(&w, &a)
            .routes
            .into_iter()
            .filter(|r| matches!(r.view.name.as_str(), "test" | "secret"))
            .map(|r| r.view.key)
            .collect(),
    );
    let mut value = profile();
    save(&w, &a, &value);
    let m = load(&w, &a.id, "m-lens").unwrap();
    let current = a.clone();
    let ticket = from_app(
        &w,
        &a,
        Client::Claude,
        Box::new(move || Ok(current.clone())),
        &vault,
        (false, Some(&m)),
        |ticket| Ok(ticket.unwrap().to_owned()),
    )
    .unwrap();
    let s = claim(&ticket, &a.id, "claude", Some("m-lens")).unwrap();
    let mut session = w.clone();
    session.set("FLEDGENT_SESSION_AGENT", a.id.clone());
    session.set("FLEDGENT_SESSION_CLIENT", "claude".into());
    session.set("FLEDGENT_MCP_PIPE", s.capability.clone());
    session.set(SESSION_MEMBER, "m-lens".into());
    let invoke = |server: &str, tool: &str| {
        let line = ["call".into(), server.into(), tool.into()];
        calls::execute(&session, &a, &line, None, (Client::Claude, crate::types::OnDemand::Chosen))
            .unwrap()
    };
    for server in ["test", "secret"] {
        assert!(!invoke(server, "read").failed);
        for (tool, yes) in [("unknown", false), ("bad", false), ("write", true), ("write", false)] {
            thread::scope(|scope| {
                let pending = scope.spawn(|| invoke(server, tool));
                for _ in 0..500 {
                    if let Some(row) = approval::pending().into_iter().find(|r| r["agent"] == a.id)
                    {
                        assert_eq!(row["tool"], tool);
                        assert_eq!(row["server"], server);
                        approval::resolve(row["id"].as_str().unwrap(), yes).unwrap();
                        break;
                    }
                    assert!(!pending.is_finished(), "no approval for {server} {tool}");
                    thread::sleep(Duration::from_millis(15));
                }
                assert_eq!(pending.join().unwrap().failed, !yes);
            });
        }
    }
    value["servers"]["right"] = json!("look");
    save(&w, &a, &value);
    let tools = ask_session(&session, &["tools".into(), "test".into()]).unwrap();
    assert!(tools.text.contains("read") && !tools.text.contains("write"));
    assert!(invoke("test", "write").failed);
    value["servers"]["right"] = json!("all");
    save(&w, &a, &value);
    assert!(invoke("test", "locked").failed);
    assert!(!invoke("test", "unknown").failed);
    let log = fs::read_to_string(format!("{file}.log")).unwrap();
    assert_eq!(log.lines().collect::<Vec<_>>(), ["read", "write", "read", "write", "unknown"]);
}

#[test]
fn a_round_requires_advertised_and_enforced_read_only_options() {
    use crate::clients::{own, question::Question, start::executable};
    let s = setup("team-probe", &[]);
    let w = &s.w;
    fs::create_dir_all(&w.data).unwrap();
    let question = |c: Client| {
        let line = executable(w, &s.a.root, c, &s.a.root).unwrap();
        own(c).ask(Question {
            world: w,
            root: &s.a.root,
            line,
            room: &w.data,
            prompt: "Check",
            team: true,
        })
    };
    for (c,help) in [
        (Client::Claude,"--safe-mode --tools --strict-mcp-config --disable-slash-commands --no-session-persistence"),
        (Client::Codex,"--sandbox read-only --disable --ephemeral --ignore-user-config --ignore-rules"),
        (Client::Opencode,"--standalone --archived --agent --format")
    ] {
        let line=executable(w,&s.a.root,c,&s.a.root).unwrap();
        assert!(!own(c).can_answer(&line,&w.data));
        fs::write(format!("{}.help",&line[0]),help).unwrap();
        assert!(can_answer(w,&s.a,c));
        let q=question(c).unwrap();
        assert_eq!(q.input,"Check");
        assert!(!q.line.join(" ").contains("freehand.pyz"));
        let has=|name:&str|q.line.iter().any(|arg|arg==name);
        let pair=|a:&str,b:&str|q.line.windows(2).any(|part|part==[a,b]);
        match c {
            Client::Claude=>{
                assert!(has("--safe-mode") && pair("--tools","") && has("--strict-mcp-config"));
                assert!(has("--disable-slash-commands") && has("--no-session-persistence"));
            }
            Client::Codex=>{
                assert!(pair("--sandbox","read-only") && pair("--disable","shell_tool"));
                assert!(pair("--disable","unified_exec") && has("features.plugins=false"));
                assert!(has("--ignore-user-config") && has("--ignore-rules"));
            }
            Client::Opencode=>{
                assert!(has("--standalone") && pair("--agent","fledgent-ask"));
                let vars=q.env.unwrap();
                let cfg=vars.iter().find(|p|p.0=="OPENCODE_CONFIG_CONTENT").unwrap();
                let config=js::parse(&cfg.1).unwrap();
                assert_eq!(config["permission"],json!({"*":"deny"}));
                assert_eq!(config["agent"]["fledgent-ask"]["permission"],json!({"*":"deny"}));
                assert!(config["policies"].as_array().unwrap().iter().all(|p|p["effect"]=="deny"));
                // Even if a legacy program advertises the options, skip it.
                fs::write(format!("{}.version",&line[0]),"1.19.6").unwrap();
                assert!(!own(c).can_answer(&line,&w.data));
                assert!(question(c).is_err());
            }
        }
    }
}

/// Claude in Chrome uploads a file to a page only when the session may read it, and a tool that is taken
/// away counts as forbidden. That broke every upload once, so nothing that starts a session may do it.
#[test]
fn a_session_of_claude_code_can_always_upload_a_file_in_the_browser() {
    use crate::types::OnDemand;
    const OWN: &str = "claude-in-chrome";
    let mut s = setup("browser-upload", &[]);
    Store::open(&s.w).unwrap().add(&s.a).unwrap();
    save(&s.w, &s.a, &profile());
    for (on_demand, bash, member) in [OnDemand::Chosen, OnDemand::All, OnDemand::Off]
        .into_iter()
        .flat_map(|set| [(set, true, None), (set, false, None), (set, true, Some("m-lens"))])
    {
        (s.a.settings.on_demand, s.a.settings.freehand) = (Some(on_demand), Some(bash));
        let going = Going { member: member.map(str::to_owned), ..Going::default() };
        let run = plan(&s.w, &s.a, Client::Claude, &going, true).unwrap().run;
        let about = format!("{on_demand:?}, Bash {bash}, {member:?}: {run:?}");
        let after =
            |flag: &str| run.iter().position(|word| word == flag).map(|at| run[at + 1].as_str());
        let set = js::parse(after("--settings").unwrap_or("{}")).unwrap();
        let denied = set["permissions"]["deny"].as_array().into_iter().flatten();
        let gone = after("--disallowedTools").unwrap_or_default().split([',', ' ']);
        let gone: Vec<&str> = denied.filter_map(Value::as_str).chain(gone).collect();
        let stops = |rule: &&str| *rule == "*" || rule.starts_with("Read") || rule.contains(OWN);
        assert!(!gone.iter().any(stops), "{about}");
        assert!(!set["deniedMcpServers"].to_string().contains(OWN), "{about}");
        // Each of these would take away the tool or the browser.
        for flag in ["--tools", "--no-chrome", "--safe-mode", "--bare"] {
            assert!(!run.iter().any(|word| word == flag), "{flag}: {about}");
        }
        // The other tools still make room for Bash, or this would look at nothing.
        assert_eq!(gone.contains(&"Edit"), bash, "{about}");
    }
}
