//! Requests and background work of a whole app, in a home of its own. The clients and the other
//! programs are stand-ins, so nothing is asked and nothing leaves the computer.
use super::{learn::Noted, watch::Rest, Own, Service};
use crate::{
    clients::{
        profile::install,
        routes::{earlier_key, routing, Seen},
    },
    fault::Res,
    home::{there, World},
    learning::grow::wakeful,
    paths::{dirname, join},
    project::{hash, short},
    testing::{stand_in, Desk},
    types::{now, Agent, Client, DocumentPlace, Documents, Draft, Grow, Skill},
    written::When,
};
use fledgent_js as js;
use serde_json::{json, Value};
use std::{
    fs,
    sync::Arc,
    thread,
    time::{Duration, Instant, SystemTime},
};

const GENERATION: &str = "0123456789abcdef0123456789abcdef";
const OTHER: &str = "ffffffffffffffffffffffffffffffff";
struct Home {
    app: Arc<Service>,
    desk: Desk,
}
fn program(name: &str) -> String {
    format!("{name}{}", std::env::consts::EXE_SUFFIX)
}
/// A home with one project named "shop".
fn home(name: &str) -> Home {
    let desk = Desk::new(&format!("service-{name}"));
    stand_in(&desk.at(&program("bin/claude")));
    stand_in(&desk.at(&program("app/fledgent-app")));
    fs::create_dir(desk.at("temp")).unwrap();
    desk.write("shop/README.md", "# Shop\n\nRun `npm test` before a commit.\n");
    let var = |name: &str, dir: &str| (name.to_owned(), desk.at(dir));
    let mut vars = vec![var("PATH", "bin"), var("TEMP", "temp"), var("TMPDIR", "temp")];
    vars.extend(std::env::var("SystemRoot").map(|dir| ("SystemRoot".to_owned(), dir)));
    let mut world = World::new(desk.0.clone(), vars).unwrap();
    world.app = desk.at(&program("app/fledgent-app"));
    let app = Service::new(world).unwrap();
    app.add(&desk.at("shop"), "shop", Client::Claude, None).unwrap();
    Home { app, desk }
}
impl Home {
    fn agent(&self) -> Agent {
        self.app.pool.get().unwrap().list().unwrap().into_iter().next().unwrap()
    }
    fn change(&self, then: impl FnOnce(&mut Agent)) -> Agent {
        let id = self.agent().id;
        let done = self.app.commit(&id, |x| {
            then(x);
            Ok(())
        });
        done.unwrap().0
    }
    /// A request about the project as it is now.
    fn ask(&self, op: &str, more: Value) -> Res<Option<Own>> {
        let a = self.agent();
        let mut all = json!({ "op": op, "id": a.id, "version": a.version });
        all.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        self.app.apply(all)
    }
    /// The code of the problem that a request meets.
    fn problem(&self, op: &str, more: Value) -> String {
        let problem = self.ask(op, more).err().expect("it fails");
        problem.0.code().unwrap_or("none").to_owned()
    }
    fn events(&self) -> Vec<(String, String)> {
        self.agent().events.iter().map(|e| (e.kind.clone(), e.detail.clone())).collect()
    }
    fn last(&self) -> (String, String) {
        self.events().remove(0)
    }
    fn generation(&self) -> Option<String> {
        let store = self.app.pool.get().unwrap();
        store.worker(&self.agent().id).unwrap().map(|worker| worker.generation)
    }
    fn lease(&self, generation: &str) {
        self.app.pool.get().unwrap().lease(&self.agent().id, generation).unwrap();
    }
    /// The background process, in a thread. It has to end by itself.
    fn watch(&self, synced: f64) -> thread::JoinHandle<Res<()>> {
        let (app, id) = (self.app.clone(), self.agent().id);
        thread::spawn(move || app.watch(&id, GENERATION, synced))
    }
}
fn profile_file(a: &Agent) -> String {
    let dir = join(&[&a.root, ".claude", "agents"]);
    let file = fs::read_dir(&dir).unwrap().next().unwrap().unwrap().file_name();
    join(&[&dir, file.to_str().unwrap()])
}
fn until(what: &str, mut done: impl FnMut() -> bool) {
    let start = Instant::now();
    while !done() {
        assert!(start.elapsed() < Duration::from_secs(20), "{what}");
        thread::sleep(Duration::from_millis(20));
    }
}
fn skill(name: &str) -> Skill {
    let all = json!({
        "name": name, "description": "Makes tea", "body": format!("## Tea {name}\n- Wait."),
        "source_trajectories": ["README.md#L1"], "origin": "resource", "auto": true
    });
    serde_json::from_value(all).unwrap()
}
fn drafts(names: &[&str]) -> Documents {
    let problem = Some(crate::fault::message("clientNoReply"));
    let draft = |name: &&str| Draft {
        skill: skill(name),
        test: None,
        problem: problem.clone(),
        tried: Some(5.0),
    };
    Documents { drafts: names.iter().map(draft).collect(), ..Documents::default() }
}

#[test]
fn a_project_is_added_once_and_removed_without_its_folder() {
    let h = home("projects");
    let add = |root: &str, make: bool| {
        let mut all = json!({ "op": "create", "name": "new", "root": root, "client": "codex" });
        if make {
            all["make"] = json!({ "git": false });
        }
        h.app.apply(all).map(|_| ())
    };
    assert!(add(&h.desk.at("shop"), false).is_err());
    let gone = h.desk.at("gone");
    assert!(add(&gone, false).unwrap_err().to_string().contains("gone"));
    assert!(!there(&gone));
    // The user can start in a folder that the app makes.
    add(&gone, true).unwrap();
    assert!(there(&gone));
    let count = || h.app.pool.get().unwrap().list().unwrap().len();
    assert_eq!(count(), 2);
    let new = h.app.pool.get().unwrap().find(&gone).unwrap();
    h.app.apply(json!({ "op": "removeAgent", "id": new.id, "version": new.version })).unwrap();
    assert_eq!((count(), there(&gone)), (1, true));
}
#[test]
fn a_change_needs_the_version_that_the_user_has_seen() {
    let h = home("versions");
    let before = h.agent();
    h.ask("instructions", json!({ "text": "Use tabs." })).unwrap();
    let late =
        json!({ "op": "instructions", "id": before.id, "version": before.version, "text": "No." });
    assert!(h.app.apply(late).err().unwrap().is("versionChanged"));
    assert_eq!(h.agent().policy.instructions.as_deref(), Some("Use tabs."));
    let nobody = json!({ "op": "rollback", "id": format!("ra-{}", "0".repeat(24)), "version": 1 });
    assert!(h.app.apply(nobody).is_err());
    assert!(h.app.apply(json!({ "op": "nothing" })).is_err());
}
#[test]
fn project_instructions_are_scoped_and_restore_only_the_text() {
    let h = home("instructions-page");
    let file = h.desk.write("shop/CLAUDE.md", "Use npm for development.\n\nRun checks first.");
    h.desk.write("shop/AGENTS.md", "Use yarn for development.\n\nRun checks first.");
    let page = || h.app.instruction_book(&h.agent()).unwrap();
    assert!(page()["files"].as_array().unwrap().is_empty());
    h.ask("instructions", json!({"text":"One","previous":""})).unwrap();
    h.ask("instructions", json!({"text":"Two","previous":"One"})).unwrap();
    assert_eq!(page()["book"]["history"][0], "One");
    assert_eq!(
        h.problem("instructions", json!({"text":"Overwrite","previous":"One"})),
        "versionChanged"
    );
    h.change(|a| {
        a.scan.totals[Client::Claude] = 1.;
        a.scan.totals[Client::Codex] = 2.;
    });
    let data = page();
    assert!(data["files"]
        .as_array()
        .unwrap()
        .iter()
        .all(|f| !f["clients"].as_array().unwrap().contains(&json!("opencode"))));
    let gap = &data["book"]["gaps"][0];
    let id = &gap["id"];
    let side = &gap["sides"][0]["key"];
    let choose = json!({"picks":[{"gap":id,"side":side}],"separate":[],"reopen":[]});
    h.ask("instructions", json!({"text":"Two","previous":"Two","decisions":choose})).unwrap();
    assert_eq!(page()["book"]["gaps"][0]["status"], "solved");
    assert_eq!(page()["book"]["additions"]["codex"], h.app.told(&h.agent(), Client::Codex).whole);
    h.ask("instructions", json!({"text":"One","previous":"Two"})).unwrap();
    assert_eq!(page()["book"]["gaps"][0]["status"], "solved");
    let apart = json!({"picks":[],"separate":[id],"reopen":[]});
    h.ask("instructions", json!({"text":"One","decisions":apart})).unwrap();
    h.ask("syncAuto", json!({"rule":"claude","project":true})).unwrap();
    assert_eq!(page()["book"]["gaps"][0]["status"], "left");
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        "Use npm for development.\n\nRun checks first."
    );
    std::fs::write(file, "Everything has changed.").unwrap();
    assert_eq!(
        h.problem("instructions", json!({"text":"Stale","decisions":choose})),
        "syncChanged"
    );
    assert_eq!(h.agent().policy.instructions.as_deref(), Some("One"));
}

#[test]
fn instructions_can_be_taken_back() {
    let h = home("instructions");
    h.ask("instructions", json!({ "text": "Use tabs." })).unwrap();
    assert_eq!(h.last(), ("instructions".into(), "set".into()));
    let set = h.agent();
    // The same text is no change, so it is no new version of the rules and no step back.
    h.ask("instructions", json!({ "text": "Use tabs." })).unwrap();
    let same = h.agent();
    assert_eq!((same.rev, same.events.len()), (set.rev, set.events.len()));
    assert!(h.app.pool.get().unwrap().can_undo(&same).unwrap());
    h.ask("instructions", json!({ "text": "" })).unwrap();
    assert_eq!(h.last(), ("instructions".into(), "cleared".into()));
    assert_eq!(h.agent().policy.instructions, None);
    h.ask("rollback", json!({})).unwrap();
    assert_eq!(h.agent().policy.instructions.as_deref(), Some("Use tabs."));
    // An optional feature is off at first.
    assert!(!h.agent().uses_freehand());
    h.ask("freehand", json!({ "enabled": true })).unwrap();
    assert_eq!((h.agent().uses_freehand(), h.last().0.as_str()), (true, "freehandOn"));
    h.ask("freehand", json!({ "enabled": false })).unwrap();
    assert_eq!((h.agent().uses_freehand(), h.last().0.as_str()), (false, "freehandOff"));
}
#[test]
fn a_skill_that_the_user_takes_away_stays_away() {
    let h = home("take-away");
    h.change(|x| {
        x.policy.skills = Some(vec![skill("tea"), skill("cake")]);
        x.documents = Some(Documents::default());
    });
    assert_eq!(h.problem("removeSkill", json!({ "name": "other" })), "skillNotFound");
    h.ask("removeSkill", json!({ "name": "tea" })).unwrap();
    let a = h.agent();
    let names = |a: &Agent| a.policy.skills().iter().map(|s| s.name.clone()).collect::<Vec<_>>();
    assert_eq!((names(&a), h.last()), (vec!["cake".into()], ("removeSkill".into(), "tea".into())));
    assert_eq!(a.documents.unwrap().dropped.len(), 1);
    h.ask("rollback", json!({})).unwrap();
    assert_eq!(names(&h.agent()), ["tea", "cake"]);
}
#[test]
fn drafts_wait_in_line_for_their_test() {
    let h = home("line");
    let test = |names: &[&str]| json!({ "names": names, "client": "claude" });
    assert_eq!(h.problem("testDrafts", test(&["one"])), "draftMissing");
    h.change(|x| x.documents = Some(drafts(&["one", "two", "three"])));
    assert_eq!(h.problem("testDrafts", test(&["none"])), "draftMissing");
    h.ask("testDrafts", test(&["two", "none"])).unwrap();
    h.ask("testDrafts", test(&["one", "two"])).unwrap();
    let d = h.agent().documents.unwrap();
    assert_eq!(d.queue.unwrap().names, ["two", "one"]);
    // What went wrong the last time no longer counts for those.
    let state: Vec<_> = d.drafts.iter().map(|x| (x.problem.is_some(), x.tried)).collect();
    assert_eq!(state, [(false, None), (false, None), (true, Some(5.0))]);
    // The tests run in the background.
    assert!(h.generation().is_some_and(|generation| generation.len() == 32));
    h.ask("stopTests", json!({})).unwrap();
    assert!(h.agent().documents.unwrap().queue.is_none());
    // A client that is not there cannot test anything.
    let other = json!({ "names": ["one"], "client": "opencode" });
    assert!(h.ask("testDrafts", other).is_err());
}
#[test]
fn learning_starts_and_ends_the_background_process() {
    let h = home("learning");
    let auto = |on: bool| json!({ "enabled": on, "interval": 900, "source": "claude" });
    h.ask("auto", auto(true)).unwrap();
    let a = h.agent();
    let set = (a.settings.enabled, a.settings.interval, a.settings.source.as_str());
    assert_eq!((set, h.last()), ((true, 900.0, "claude"), ("on".into(), "claude".into())));
    let first = h.generation().unwrap();
    assert_eq!(first.len(), 32);
    h.ask("auto", auto(false)).unwrap();
    assert_eq!((h.generation().unwrap().as_str(), h.last().0.as_str()), ("", "off"));
    h.ask("documents", json!({ "every": 3600 })).unwrap();
    let second = h.generation().unwrap();
    assert!(second.len() == 32 && second != first);
    assert_eq!(h.last(), ("schedule".into(), "3600".into()));
    h.ask("grow", json!({ "documents": true })).unwrap();
    let a = h.agent();
    assert!(wakeful(&a) && a.grow.unwrap().documents == Some(true));
}
#[test]
fn an_own_server_is_saved_turned_on_and_deleted() {
    let h = home("servers");
    let spec = json!({
        "name": "mine", "description": "", "transport": "stdio", "command": "npx",
        "args": ["-y", "mine"], "env": []
    });
    h.ask("saveMcp", json!({ "spec": spec, "enable": true })).unwrap();
    assert_eq!(h.last(), ("route".into(), "mine · on".into()));
    let on = h.agent().route_keys.unwrap();
    assert_eq!(on.len(), 1);
    h.ask("route", json!({ "key": on[0], "enabled": false })).unwrap();
    assert_eq!(h.last(), ("route".into(), "mine · off".into()));
    assert_eq!(h.agent().route_keys.unwrap_or_default().len(), 0);
    let shown: Value = js::parse(&h.app.rpc(json!({ "op": "list" }))).unwrap();
    let routes = shown["data"]["agents"][0]["freehand"]["routes"].as_array().unwrap();
    let own = routes.iter().find(|r| r["name"] == "mine").unwrap();
    // Something else saves right after the version was found to be right. The server is saved by then,
    // so it is also turned on.
    let mut other = spec.clone();
    other["name"] = "other".into();
    let a = h.agent();
    let ask =
        json!({ "op": "saveMcp", "id": a.id, "version": a.version, "spec": other, "enable": true });
    h.app.apply_when(ask, &|| drop(h.change(|x| x.name = "store".into()))).unwrap();
    assert_eq!(
        (h.last(), h.agent().name.as_str()),
        (("route".into(), "other · on".into()), "store")
    );
    h.ask("deleteMcp", json!({ "localId": own["localId"] })).unwrap();
    let again = json!({ "key": on[0], "enabled": true });
    assert!(h.ask("route", again).is_err());
}
#[test]
fn a_test_in_a_terminal_needs_a_draft() {
    let h = home("drive");
    assert_eq!(h.problem("drive", json!({ "client": "claude" })), "noPendingRun");
}
#[test]
fn the_list_is_only_sent_when_something_changed() {
    let h = home("list");
    let ask = |raw: Value| -> Value { js::parse(&h.app.rpc(raw)).unwrap() };
    let first = ask(json!({ "op": "list" }));
    let mark = first["data"]["mark"].clone();
    assert_eq!(
        (&first["ok"], first["data"]["agents"][0]["name"].as_str()),
        (&json!(true), Some("shop"))
    );
    let same = ask(json!({ "op": "list", "seen": mark }));
    assert_eq!(same, json!({ "ok": true, "data": { "unchanged": true } }));
    let a = h.agent();
    let icon = json!({ "op": "instructions", "id": a.id, "version": a.version, "text": "Hi." });
    assert_ne!(ask(icon)["data"]["mark"], mark);
    assert!(ask(json!({ "op": "list", "seen": mark }))["data"]["agents"].is_array());
    // A problem comes as a text, and with its code for the language of the user.
    let late = json!({ "op": "rollback", "id": a.id, "version": a.version });
    let problem = ask(late);
    assert_eq!(
        (&problem["ok"], &problem["message"]["code"]),
        (&json!(false), &json!("versionChanged"))
    );
}

#[test]
fn the_app_starts_what_has_to_run_when_it_opens() {
    let h = home("resume");
    h.change(|x| x.settings.interval = 60.0);
    h.app.resume().unwrap();
    // Every minute was the old default. Nobody chose it.
    assert_eq!((h.agent().settings.interval, h.generation()), (3600.0, None));
    h.change(|x| {
        x.settings.interval = 60.0;
        x.settings.enabled = true;
    });
    h.app.resume().unwrap();
    assert_eq!(h.agent().settings.interval, 60.0);
    let first = h.generation().unwrap();
    assert_eq!(first.len(), 32);
    // It is still awake, so it does not get a second one.
    h.app.resume().unwrap();
    assert_eq!(h.generation().unwrap(), first);
}
#[test]
fn what_node_left_behind_is_brought_up_to_date_once() {
    let h = home("node");
    let a = h.agent();
    let shown = |a: &Agent| routing(&h.app.world, a, &mut Seen::default()).shown.routes;
    let row = |name: &str| shown(&h.agent()).into_iter().find(|r| r.name == name).unwrap();
    let (color, uuid) = (row("repo-color"), row("repo-uuid"));
    let node = if cfg!(windows) { "node.exe" } else { "node" };
    let [node, cli] = [node, "cli.mjs"].map(|name| join(&[&dirname(&h.app.world.app), name]));
    let earlier = earlier_key(&a.id, "repo-color", "repo-color", &node, &cli);
    let keys = vec!["0".repeat(32), earlier.clone()];
    h.change(|x| {
        x.route_keys = Some(keys.clone());
        install(&h.app.world, x, Client::Claude).unwrap();
        // The profile that Node wrote.
        fs::write(profile_file(x), "old").unwrap();
        x.profiles.insert(Client::Claude, hash("old"));
    });
    assert!(!row("repo-color").enabled);
    h.app.resume().unwrap();
    let done = h.agent();
    assert_eq!(done.route_keys, Some(vec!["0".repeat(32), color.key]));
    assert!(row("repo-color").enabled && !row("repo-uuid").enabled && uuid.key.len() == 32);
    let text = fs::read_to_string(profile_file(&done)).unwrap();
    assert!(text.len() > 100 && done.profiles[&Client::Claude] == hash(&text));
    // It happens once. What the user does afterwards stays.
    h.change(|x| x.route_keys = Some(vec![earlier.clone()]));
    h.app.resume().unwrap();
    assert_eq!(h.agent().route_keys, Some(vec![earlier]));
}
/// A home whose only client is OpenCode, with the program for memories.
fn library(name: &str) -> Home {
    let h = home(name);
    stand_in(&h.app.world.sibling("memory"));
    stand_in(&h.desk.at(&program("bin/opencode")));
    fs::remove_file(h.desk.at(&program("bin/claude"))).unwrap();
    h
}
/// What each run of Fledgent itself has written down.
fn ran(h: &Home) -> Vec<Vec<Value>> {
    let files = fs::read_dir(h.desk.at(".fledgent/runs")).into_iter().flatten().flatten();
    let mut all: Vec<Vec<Value>> = files
        .map(|file| fs::read_to_string(file.path()).unwrap())
        .map(|text| text.lines().map(|line| js::parse(line).unwrap()).collect())
        .collect();
    all.sort_by_key(|run| run[0]["at"].as_i64());
    all
}
fn memory(app: &Arc<Service>, raw: Value) -> Value {
    let reply: Value = js::parse(&app.rpc(raw)).unwrap();
    assert_eq!(reply["ok"], true, "{reply}");
    if reply["data"]["memory"].is_object() {
        reply["data"]["memory"].clone()
    } else {
        reply["data"].clone()
    }
}
#[test]
fn a_client_compares_memories_and_can_be_stopped() {
    let h = library("tidy");
    let id = h.agent().id;
    let look = json!({ "op": "memoryLook", "place": id, "language": "English" });
    // It works by itself here, so what needs nobody is made at once also when the user asks.
    h.desk.write(".fledgent/memory/tidy.json", &json!({ "auto": true }).to_string());
    let done = memory(&h.app, look.clone());
    assert_eq!(done, json!({ "id": null, "token": null, "found": 1, "made": 1 }));
    // The user has waited for it, so no other message says the same.
    assert_eq!(memory(&h.app, json!({ "op": "list" }))["tidied"], Value::Null);
    // The project has a run with everything that was asked and said.
    let run = ran(&h).remove(0);
    let first = [&run[0]["op"], &run[0]["agent"], &run[0]["root"], &run[0]["auto"]];
    let root = h.desk.at("shop");
    assert_eq!(first, [&json!("memoryLook"), &json!(id), &json!(root), &json!(false)]);
    let kinds: Vec<_> = run.iter().map(|x| x["kind"].as_str().unwrap()).collect();
    assert_eq!((kinds.len(), &kinds[..2], kinds[6]), (7, &["run", "plan"][..], "end"));
    assert_eq!((&run[1]["of"], &run[6]["how"]), (&json!(3), &json!("done")));
    // Nothing has changed since, so the page gets nothing.
    let page = |rev: &Value| {
        let mut q = json!({ "op": "memoryTidy", "place": id });
        if let Some(rev) = rev.as_str() {
            q["rev"] = rev.into();
        }
        memory(&h.app, q)
    };
    let first = page(&Value::Null);
    assert_eq!(
        (&first["run"], &first["problem"], &first["auto"]),
        (&json!(null), &json!(null), &json!(true))
    );
    assert_eq!(page(&first["rev"]), Value::Null);

    let hold = h.desk.write("bin/hold", "");
    let (app, again) = (h.app.clone(), look.clone());
    let work = thread::spawn(move || memory(&app, again));
    until("both questions are counted", || page(&Value::Null)["run"]["steps"] == 3);
    let run = page(&first["rev"])["run"].clone();
    assert_eq!(
        (&run["place"], &run["client"], &run["step"]),
        (&json!(id), &json!("opencode"), &json!(0))
    );
    // It leads to the run, and the progress does as well.
    assert_eq!(run["id"], ran(&h)[1][0]["id"]);
    assert_eq!(h.app.progress().unwrap()[0]["run"], run["id"]);
    let second: Value = js::parse(&h.app.rpc(look)).unwrap();
    assert_eq!(second["message"]["code"], "memoryLooking");
    memory(&h.app, json!({ "op": "memoryStop" }));
    let ended = work.join().unwrap();
    assert_eq!(ended, json!({ "id": null, "token": null, "found": 0, "stopped": true }));
    fs::remove_file(hold).unwrap();
    assert_eq!(page(&Value::Null)["run"], Value::Null);
    // Only a client that is here can do it.
    let other = json!({ "op": "memoryLook", "client": "codex", "language": "English" });
    assert!(h.app.apply(other).err().unwrap().is("clientNotFound"));
    // A place without a project belongs to the whole computer.
    memory(&h.app, json!({ "op": "memoryLook", "place": "cp-x", "language": "English" }));
    let last = ran(&h).pop().unwrap().remove(0);
    assert_eq!((&last["agent"], &last["root"]), (&Value::Null, &json!(h.desk.at(".fledgent"))));
}
/// How often each question of a run was asked, what it planned at last, and how it ended.
fn tries(run: &[Value]) -> (Vec<String>, Value, Value) {
    let of = |kind: &str| run.iter().filter(|x| x["kind"] == kind).cloned().collect::<Vec<_>>();
    let mut asked: Vec<_> =
        of("ask").iter().map(|x| x["text"].as_str().unwrap().to_owned()).collect();
    asked.sort();
    (asked, of("plan").pop().unwrap()["of"].clone(), run.last().unwrap()["how"].clone())
}
#[test]
fn a_question_without_an_answer_costs_only_itself() {
    let h = library("retry");
    h.desk.write(".fledgent/memory/tidy.json", &json!({ "auto": true }).to_string());
    let think = |all: Value| h.desk.write("app/think.json", &all.to_string());
    let look = |more: Value| {
        let mut q = json!({ "op": "memoryLook", "language": "English" });
        q.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        js::parse(&h.app.rpc(q)).unwrap()
    };
    let came = |reply: Value| reply["data"]["memory"].clone();
    // It is asked three times, and then the other answers have to do.
    think(json!({ "p": { "a": "say fine", "b": "refuse Overloaded", "c": "say What?" } }));
    let done = came(look(json!({ "place": "p" })));
    assert_eq!(done, json!({ "id": null, "token": null, "found": 1, "made": 1, "missed": 4 }));
    let (asked, of, how) = tries(&ran(&h)[0]);
    assert_eq!(
        asked,
        ["refuse Overloaded"; 3]
            .into_iter()
            .chain(["say What?"; 3])
            .chain(["say fine"])
            .collect::<Vec<_>>()
    );
    assert_eq!((of, how), (json!(8), json!("done")), "one more could have come after them");
    // Only what was left out is asked about again.
    think(json!({ "left": { "b": "say fine" } }));
    let done = came(look(json!({ "place": "p", "missed": true })));
    assert_eq!(done, json!({ "id": null, "token": null, "found": 1, "made": 1 }));
    assert_eq!(tries(ran(&h).last().unwrap()).0, ["say fine"]);

    // Without any answer it has failed, and the reason is that of the first one.
    think(json!({ "p": { "a": "refuse Overloaded", "b": "say What?" } }));
    assert_eq!(look(json!({ "place": "p" }))["message"]["code"], "clientNoReply");
    assert_eq!(tries(ran(&h).last().unwrap()).2, "failed");
    think(json!({ "p": { "a": "say What?" } }));
    assert_eq!(look(json!({ "place": "p" }))["message"]["code"], "tidyAnswer");
}
#[test]
fn a_place_without_an_answer_does_not_end_the_others() {
    let h = library("places");
    h.desk.write(".fledgent/memory/tidy.json", &json!({ "auto": true }).to_string());
    let look = || {
        let q = json!({ "op": "memoryLook", "language": "English" });
        js::parse(&h.app.rpc(q)).unwrap()
    };
    let no = json!({ "a": "refuse Overloaded" });
    let all = json!({ "p1": no, "p2": no, "p3": { "a": "say fine" }, "p4": no });
    h.desk.write("app/think.json", &all.to_string());
    let done = look()["data"]["memory"].clone();
    assert_eq!(done, json!({ "id": null, "token": null, "found": 1, "made": 1, "missed": 6 }));
    // None of these is a project, so only the last run is kept.
    let last = tries(ran(&h).last().unwrap());
    assert_eq!((last.0.len(), last.2), (3, json!("failed")), "it had answered in between");
    // One that has not answered at all is not asked three times again and again.
    h.desk.write("app/think.json", &json!({ "p1": no, "p2": no }).to_string());
    assert_eq!(look()["message"]["code"], "clientNoReply");
    assert_eq!(tries(ran(&h).last().unwrap()).0.len(), 1);
}
#[test]
fn what_was_answered_before_a_stop_is_kept() {
    let h = library("half");
    h.desk.write(".fledgent/memory/tidy.json", &json!({ "auto": true }).to_string());
    let id = h.agent().id;
    let beat = h.desk.at("beat");
    let all = json!({ &id: { "a": "say fine", "b": format!("work {beat}") } });
    h.desk.write("app/think.json", &all.to_string());
    let app = h.app.clone();
    let look = json!({ "op": "memoryLook", "place": id, "language": "English" });
    let work = thread::spawn(move || memory(&app, look));
    let step = || memory(&h.app, json!({ "op": "memoryTidy" }))["run"]["step"].clone();
    until("one answer", || step() == 1 && there(&beat));
    memory(&h.app, json!({ "op": "memoryStop" }));
    let done = work.join().unwrap();
    assert_eq!(
        done,
        json!({ "id": null, "token": null, "found": 1, "made": 1, "missed": 2, "stopped": true })
    );
    assert_eq!(tries(&ran(&h)[0]).2, "stopped");
}
#[test]
fn whoever_stops_an_automatic_look_is_left_alone() {
    let h = library("pause");
    let id = h.agent().id;
    let due = json!([{ "place": id, "client": "opencode", "near": true, "notes": [] }]);
    h.desk.write("app/due.json", &due.to_string());
    h.desk.write(".fledgent/memory/tidy.json", &json!({ "auto": true }).to_string());
    h.desk.write("bin/hold", "");
    let page = || memory(&h.app, json!({ "op": "memoryTidy", "place": id }));
    let asks = || until("it asks", || page()["run"]["id"].is_string());
    let app = h.app.clone();
    let work = thread::spawn(move || app.memory.tidy.tick(&app, None));
    asks();
    let run = page()["run"].clone();
    assert_eq!(run["auto"], true);
    // As with every other session in Terminals.
    h.app.runs.stop(run["id"].as_str().unwrap()).unwrap();
    work.join().unwrap();
    let last = ran(&h).remove(0).pop().unwrap();
    assert_eq!((&last["kind"], &last["how"]), (&json!("end"), &json!("stopped")));
    assert_eq!((&page()["run"], &page()["problem"]), (&Value::Null, &Value::Null));
    h.app.memory.tidy.tick(&h.app, None);
    assert_eq!(ran(&h).len(), 1);
    // It looks again when the user turns it on again. The answer already says so.
    memory(&h.app, json!({ "op": "memoryAuto", "place": id, "on": true, "language": "English" }));
    assert_eq!(page()["run"]["auto"], true);
    asks();
    // It ends with the app.
    h.app.hush();
    until("it has ended", || page()["run"].is_null());
    assert_eq!(ran(&h).pop().unwrap().pop().unwrap()["how"], "stopped");
}
#[test]
fn safe_changes_are_made_together_and_taken_back() {
    let h = library("safe");
    let id = h.agent().id;
    let done = memory(&h.app, json!({ "op": "memoryApply", "place": id }));
    // One of them is refused, and one needs the user.
    assert_eq!(done, json!({ "id": null, "token": "c3", "tokens": ["c1", "c3"] }));
    let one = memory(&h.app, json!({ "op": "memoryApply", "place": id, "change": "c2" }));
    assert_eq!(one, json!({ "id": "n", "token": "c2" }));
    let never = json!({ "op": "memoryApply", "place": id, "change": "never" });
    assert!(h.app.apply(never).err().unwrap().is("memoryGone"));
}
#[test]
fn memories_get_better_by_themselves_only_when_that_is_on() {
    let h = library("by-itself");
    let list = || memory(&h.app, json!({ "op": "list" }));
    let tick = |place| h.app.memory.tidy.tick(&h.app, place);
    // The program for memories keeps this file.
    let chosen = |all: Value| h.desk.write(".fledgent/memory/tidy.json", &all.to_string());
    tick(None);
    chosen(json!({ "auto": false, "places": { "p1": { "at": 5 } } }));
    tick(None);
    chosen(json!({ "auto": false, "places": { "p1": { "own": { "auto": true } } } }));
    tick(Some("p2"));
    assert_eq!(list()["tidied"], Value::Null);
    tick(None);
    let done = list()["tidied"].clone();
    assert_eq!((&done["place"], &done["count"]), (&json!("p1"), &json!(1)));
    // What did not work by itself waits for the user, and only there.
    let waits = |place: &str| {
        let page = memory(&h.app, json!({ "op": "memoryTidy", "place": place }));
        let all = page["places"][0]["changes"].as_array().unwrap().clone();
        let asks = all.into_iter().filter(|c| c["fate"] == "ask");
        asks.map(|c| c["id"].as_str().unwrap().to_owned()).collect::<Vec<_>>()
    };
    assert_eq!((waits("p1"), waits("p2")), (vec!["never".to_owned()], vec![]));
    h.app.close();
}
#[test]
fn each_project_says_whether_its_memories_get_better_by_themselves() {
    let h = library("auto");
    let id = h.agent().id;
    let shown = || memory(&h.app, json!({ "op": "list" }))["agents"][0]["memoryAuto"].clone();
    let own = |on: bool| json!({ &id: { "at": 5, "own": { "auto": on, "client": null } } });
    assert_eq!(shown(), Value::Null);
    for (all, place, there) in [
        (true, json!({}), json!(true)),
        (true, own(false), Value::Null),
        (false, own(true), json!(true)),
        (false, json!({}), Value::Null),
    ] {
        let text = json!({ "auto": all, "places": place }).to_string();
        h.desk.write(".fledgent/memory/tidy.json", &text);
        assert_eq!(shown(), there, "{text}");
    }
    // Whoever is asked stays the same until the user says something about it.
    let told = |more: Value| {
        let mut q = json!({ "op": "memoryAuto", "place": id, "on": false, "language": "English" });
        q.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        memory(&h.app, q);
        let mut all: Value =
            js::parse(&fs::read_to_string(h.desk.at("app/auto.json")).unwrap()).unwrap();
        all.as_object_mut().unwrap().retain(|name, _| matches!(&**name, "place" | "on" | "client"));
        all
    };
    assert_eq!(told(json!({})), json!({ "place": id, "on": false }));
    assert_eq!(
        told(json!({ "client": null })),
        json!({ "place": id, "on": false, "client": null })
    );
    assert_eq!(told(json!({ "client": "codex" }))["client"], "codex");
}
#[test]
fn a_project_that_is_turned_on_meanwhile_comes_next() {
    let h = library("turn");
    let id = h.agent().id;
    let turn_on = |place: &str| {
        let due = json!([{ "place": place, "client": "opencode", "near": true, "notes": [] }]);
        h.desk.write("app/due.json", &due.to_string());
        let q = json!({ "op": "memoryAuto", "place": place, "on": true, "language": "English" });
        memory(&h.app, q);
    };
    h.desk.write(".fledgent/memory/tidy.json", &json!({ "auto": true }).to_string());
    let hold = h.desk.write("bin/hold", "");
    turn_on(&id);
    until("the first one is asked about", || ran(&h).len() == 1);
    turn_on("p2");
    assert_eq!(ran(&h).len(), 1, "only one at a time");
    fs::remove_file(hold).unwrap();
    let ended = |run: &Vec<Value>| run.last().unwrap()["kind"] == "end";
    until("the second one had its turn", || ran(&h).get(1).is_some_and(ended));
    let first = |n: usize| ran(&h)[n][0]["agent"].clone();
    assert_eq!((first(0), first(1)), (json!(id), Value::Null), "p2 is no project here");
    h.app.close();
}
#[test]
fn a_problem_is_shown_where_it_was() {
    let h = library("problem");
    fs::remove_file(h.desk.at(&program("bin/opencode"))).unwrap();
    let due = json!([{ "place": "p2", "client": "opencode", "near": true, "notes": [] }]);
    h.desk.write("app/due.json", &due.to_string());
    h.desk.write(".fledgent/memory/tidy.json", &json!({ "auto": true }).to_string());
    h.app.memory.tidy.tick(&h.app, None);
    let page = |place: Value| {
        let mut q = json!({ "op": "memoryTidy" });
        if place.is_string() {
            q["place"] = place;
        }
        memory(&h.app, q)["problem"]["code"].clone()
    };
    assert_eq!(page(Value::Null), "memoryNobody");
    assert_eq!((page(json!("p2")), page(json!("p1"))), (json!("memoryNobody"), Value::Null));
}
#[test]
fn a_process_without_the_task_ends_at_once() {
    let h = home("task");
    let id = h.agent().id;
    h.change(|x| x.settings.enabled = true);
    assert!(h.app.watch(&id, "x", 0.0).unwrap_err().is("invalidInput"));
    h.lease(OTHER);
    h.app.watch(&id, GENERATION, 0.0).unwrap();
    assert_eq!((h.generation().unwrap().as_str(), h.agent().settings.poll), (OTHER, 0.0));
}
#[test]
fn a_process_with_nothing_to_do_gives_its_task_back() {
    let h = home("rest");
    h.lease(GENERATION);
    h.watch(0.0).join().unwrap().unwrap();
    assert_eq!(h.generation().unwrap(), "");
}
/// Windows does not let anybody delete a file that is in use.
#[cfg(unix)]
#[test]
fn a_process_ends_when_its_data_is_gone() {
    let h = home("gone");
    h.change(|x| x.settings.enabled = true);
    h.lease(GENERATION);
    let watching = h.watch(0.0);
    fs::remove_file(join(&[&h.app.pool.dir, "agents.db"])).unwrap();
    watching.join().unwrap().unwrap();
}
#[test]
fn documents_are_read_when_their_time_has_come() {
    let h = home("documents");
    h.change(|x| {
        let sources = vec![DocumentPlace { path: "README.md".into(), folder: false }];
        x.documents = Some(Documents { sources, every: 3600.0, ..Documents::default() });
    });
    h.lease(GENERATION);
    let start = now();
    let run = h.watch(0.0);
    until("the documents are read", || h.agent().documents.unwrap().at >= start);
    let d = h.agent().documents.unwrap();
    assert_eq!((d.files.len(), d.last.unwrap().files, d.error), (1, 1.0, None));
    // The user turned it off, or another process has it now.
    h.lease(OTHER);
    run.join().unwrap().unwrap();
    assert_eq!(h.generation().unwrap(), OTHER);
}
#[test]
fn sessions_that_cannot_be_read_are_told_and_tried_again_later() {
    let h = home("sessions");
    h.change(|x| x.settings.enabled = true);
    h.lease(GENERATION);
    // The program that reads sessions is not in this home.
    let run = h.watch(0.0);
    until("the problem is saved", || !h.agent().settings.error.is_empty());
    assert_eq!(h.agent().settings.error.code(), Some("scanFailed"));
    let saved = h.agent().version;
    h.lease(OTHER);
    run.join().unwrap().unwrap();
    assert_eq!(h.agent().version, saved);
}
#[test]
fn a_new_version_of_the_app_takes_over() {
    let h = home("update");
    // Its sessions were read just now, so it only waits.
    h.change(|x| x.settings.enabled = true);
    h.lease(GENERATION);
    let run = h.watch(now());
    let beats = || h.app.pool.get().unwrap().worker(&h.agent().id).unwrap().unwrap().pulse;
    let first = beats();
    until("it is at work", || beats() > first);
    let old = SystemTime::now() - Duration::from_secs(60);
    let file = fs::OpenOptions::new().write(true).open(&h.app.world.app).unwrap();
    file.set_modified(old).unwrap();
    drop(file);
    run.join().unwrap().unwrap();
    let next = h.generation().unwrap();
    assert!(next.len() == 32 && next != GENERATION);
}
#[test]
fn a_smaller_program_waits_in_its_place() {
    let h = home("small");
    let files = "mark".to_owned();
    let rest =
        Rest { agent: "hash".into(), built: 5.0, until: 9.0, synced: 7.5, files, root: None };
    let id = h.agent().id;
    assert!(!h.app.hand_over(&id, GENERATION, &rest, None));
    stand_in(&h.app.world.sibling("wait"));
    assert!(h.app.hand_over(&id, GENERATION, &rest, None));
    let app = &h.app.world.app;
    let task = h.app.errand(&id, GENERATION, &rest, Some(json!({ "every": 2 })));
    let wanted = json!({
        "id": id, "generation": GENERATION, "agent": "hash", "built": 5.0, "until": 9.0,
        "db": join(&[&h.app.pool.dir, "agents.db"]), "cli": app, "cwd": h.app.pool.dir,
        "run": [app, "_watch", id, GENERATION, "7.5"], "documents": { "every": 2 },
        "files": { "data": h.app.pool.dir, "mark": "mark", "root": null }
    });
    assert_eq!(task, wanted);
}

impl Home {
    fn file(&self, name: &str) -> String {
        join(&[&self.app.pool.dir, "projects", &self.agent().id, "files", name])
    }
    fn write(&self, name: &str, text: &str) {
        fs::create_dir_all(dirname(&self.file(name))).unwrap();
        fs::write(self.file(name), text).unwrap();
    }
    /// A profile in the project, as every client had one before the files had a place.
    fn with_profile(&self) {
        let world = self.app.world.clone();
        self.change(|x| install(&world, x, Client::Claude).unwrap());
    }
    /// A draft of a skill that waits for its test.
    fn draft(&self) {
        let rev = self.agent().rev;
        let trial = json!({ "state": "review", "mode": "sleep", "rev": rev, "round": 1, "train": [],
            "validation": [], "requests": [], "examples": [], "answers": {} });
        self.change(|x| x.trial = Some(serde_json::from_value(trial).unwrap()));
    }
}
#[test]
fn an_edit_in_a_file_is_told_to_the_clients_and_makes_a_draft_outdated() {
    let h = home("edit");
    h.with_profile();
    h.draft();
    let (before, id) = (h.agent(), h.agent().id);
    h.write("instructions.md", "Answer in Vietnamese.\n");
    assert!(h.app.look_at_files(&id, When::Now).unwrap());
    let now = h.agent();
    assert_eq!(now.policy.instructions.as_deref(), Some("Answer in Vietnamese."));
    assert_eq!((now.rev, h.last()), (before.rev + 1.0, ("files".into(), "instructions.md".into())));
    // The draft was made for the project as it was.
    assert_ne!(now.trial.unwrap().rev, now.rev);
    assert_ne!(now.profiles, before.profiles);
    let profile = fs::read_to_string(h.desk.at("shop/.claude/agents/shop.md")).unwrap();
    assert!(profile.contains("Answer in Vietnamese."));
    // Undo is the same button as always.
    assert!(!h.app.look_at_files(&id, When::Now).unwrap());
    h.ask("rollback", json!({})).unwrap();
    assert_eq!(h.agent().policy.instructions, None);
    assert_eq!(fs::read_to_string(h.file("instructions.md")).unwrap(), "");
}
#[test]
fn only_the_project_on_the_screen_is_looked_at() {
    let h = home("screen");
    let id = h.agent().id;
    let list = |more: Value| {
        let mut all = json!({ "op": "list" });
        all.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        js::parse(&h.app.rpc(all)).unwrap()
    };
    h.write("rules.md", "- Always use tabs\n");
    thread::sleep(Duration::from_millis(2100));
    // The list of all projects never looks at a file.
    assert!(list(json!({}))["ok"] == true && !h.app.look_at_screen().unwrap());
    assert!(h.agent().policy.rules.is_empty());
    assert!(list(json!({ "open": id }))["ok"] == true);
    assert!(h.app.look_at_screen().unwrap());
    assert_eq!(h.agent().policy.rules[0].text, "Always use tabs");
    assert!(!h.app.look_at_screen().unwrap(), "nothing is new");
    // Somebody is still writing.
    h.write("rules.md", "- Always use sp");
    assert!(!h.app.look_at_screen().unwrap());
    h.write("rules.md", "- Always use spaces\n");
    thread::sleep(Duration::from_millis(2100));
    assert!(h.app.look_at_screen().unwrap());
    assert_eq!(h.agent().policy.rules[0].text, "Always use spaces");
    assert!(list(json!({ "open": "other" }))["ok"] == false);
}
#[test]
fn a_change_on_the_page_is_joined_with_the_one_in_a_file() {
    let h = home("page");
    h.ask("instructions", json!({ "text": "Build first.\n\nAnswer briefly.\n\nTest last." }))
        .unwrap();
    let text = fs::read_to_string(h.file("instructions.md")).unwrap();
    h.write("instructions.md", &text.replace("Build first.", "Build and lint first."));
    h.ask("instructions", json!({ "text": "Build first.\n\nAnswer briefly.\n\nTest at the end." }))
        .unwrap();
    let both = "Build and lint first.\n\nAnswer briefly.\n\nTest at the end.";
    assert_eq!(h.agent().policy.instructions.as_deref(), Some(both));
    assert_eq!(fs::read_to_string(h.file("instructions.md")).unwrap(), format!("{both}\n"));
}

#[test]
fn long_work_is_shown_while_it_runs() {
    let h = home("progress");
    let id = h.agent().id;
    let rows = |app: &Service| {
        let all = app.progress().unwrap();
        all.iter().map(|w| (js::name(w.get("op")), w["files"].as_f64())).collect::<Vec<_>>()
    };
    let other = Service::new((*h.app.world).clone()).unwrap();
    let done = h.app.follow("scan", Some(&id), false, |report| {
        report(json!({ "files": 3 }).as_object().unwrap().clone());
        assert_eq!(rows(&h.app), [("scan".to_owned(), Some(3.0))]);
        assert!(h.app.works.is_busy(&id) && !h.app.works.is_busy("x"));
        // Another program of this app sees it too, but not at once.
        assert!(rows(&other).is_empty());
        until("it is shared", || !rows(&other).is_empty());
        Ok(5)
    });
    assert_eq!((done.unwrap(), rows(&h.app).len(), rows(&other).len()), (5, 0, 0));
    h.app
        .follow("drive", Some(&id), false, |_| {
            // A test saves its answers as one of its own steps.
            h.app.follow("answers", Some(&id), false, |_| Ok(assert_eq!(rows(&h.app).len(), 1)))
        })
        .unwrap();
    other.close();
}
#[test]
fn a_file_of_the_project_can_name_conventions() {
    let h = home("resource");
    let file = h.desk.write(
        "shop/RULES.md",
        "# Rules\n- Rule: Always use tabs\nquy ước: Luôn dùng pnpm\r\nRule: no\nAlways use bun\n",
    );
    h.app.resource(&h.agent(), &file).unwrap();
    let a = h.agent();
    let texts: Vec<_> = a.pending.iter().map(|n| &*n.text).collect();
    assert_eq!(texts, ["Always use tabs", "Luôn dùng pnpm"]);
    assert_eq!(a.pending[0].resource.as_deref(), Some("RULES.md"));
    assert_eq!(h.last(), ("resource".into(), "RULES.md · 2".into()));
    let outside = h.desk.write("other/RULES.md", "Rule: Always use tabs");
    assert!(h.app.resource(&a, &outside).unwrap_err().is("resourceInvalid"));
    let program = h.desk.write("shop/run.js", "Rule: Always use tabs");
    assert!(h.app.resource(&a, &program).unwrap_err().is("resourceInvalid"));
}
#[test]
fn an_agent_can_note_a_convention_when_it_may_learn() {
    let h = home("note");
    assert!(h.app.note(&h.agent(), "Always use tabs").unwrap_err().is("learningRequired"));
    let a = h.change(|a| a.settings.enabled = true);
    assert_eq!(h.app.note(&a, "Always use tabs").unwrap(), Noted::Waits);
    // The user has decided about it, so it is not asked again.
    h.change(|a| a.policy.blocked = vec![a.pending.remove(0).id]);
    assert_eq!(h.app.note(&a, "Always use tabs").unwrap(), Noted::Known);
}
#[test]
fn what_needs_no_question_is_there_at_once() {
    let h = home("alone");
    let texts = |a: &Agent| a.policy.rules.iter().map(|n| n.text.clone()).collect::<Vec<_>>();
    let a = h.change(|a| a.settings.enabled = true);
    assert_eq!(h.app.note(&a, "Always use tabs").unwrap(), Noted::Waits);
    let grow = |sessions, documents| {
        move |a: &mut Agent| {
            a.grow = Some(Grow {
                sessions: Some(sessions),
                documents: Some(documents),
                ..Grow::default()
            })
        }
    };
    let a = h.change(grow(true, false));
    // It also takes along what has waited.
    assert_eq!(h.app.note(&a, "Always use bun").unwrap(), Noted::Published);
    assert_eq!(texts(&h.agent()), ["Always use tabs", "Always use bun"]);
    // What goes against a convention of the user waits, and the interface can say why.
    h.change(|a| a.policy.rules[0].auto = None);
    assert_eq!(h.app.note(&h.agent(), "Never use tabs").unwrap(), Noted::Waits);
    let a = h.agent();
    let view = fledgent_js::parse(&h.app.snapshot(std::slice::from_ref(&a)).unwrap()).unwrap();
    let (new, old) = (&*a.pending[0].id, &*a.policy.rules[0].id);
    assert_eq!(view["agents"][0]["against"], serde_json::json!({ new: old }));
    let file = h.desk.write("shop/RULES.md", "Rule: Always lint first\n");
    h.app.resource(&a, &file).unwrap();
    assert_eq!((h.agent().pending.len(), h.agent().policy.rules.len()), (2, 2));
    h.change(grow(true, true));
    h.app.resource(&h.agent(), &file).unwrap();
    assert_eq!(texts(&h.agent())[2], "Always lint first");
}
#[test]
fn an_agent_of_the_first_version_is_taken_over() {
    let h = home("migrate");
    let root = h.desk.at("old");
    fs::create_dir(&root).unwrap();
    assert!(h.app.migrate(&root).is_err());
    let old = |root: &str| {
        json!({
            "root": root, "name": "Not a name", "client": "codex", "revision": 4,
            "approved": { "x": { "command": "npm test" }, "y": { "command": "rm -rf /" } },
            "adopted": { "a": { "text": "Always use tabs" }, "b": { "text": "no" } },
            "pending": { "c": { "text": "Always use bun" } }, "blocked_checks": [short("z")]
        })
    };
    h.desk.write(".repoagent/0123456789abcdef.json", &old(&h.desk.at("elsewhere")).to_string());
    let e = h.app.migrate(&root).unwrap_err();
    assert!(e.is("legacyMissing"), "{e}");
    h.desk.write(".repoagent/1123456789abcdef.json", &old(&root).to_string());
    let a = h.app.migrate(&root).unwrap();
    assert!(a.name.starts_with("repo-") && a.client == Client::Codex && a.rev == 4.0);
    assert_eq!((a.policy.checks.len(), &*a.policy.checks[0].command), (1, "npm test"));
    assert_eq!((a.policy.rules.len(), a.pending.len()), (1, 1));
    assert_eq!((&a.policy.blocked, &*a.events[0].detail), (&vec![short("z")], "v0.4"));
    assert_eq!(h.app.pool.get().unwrap().find(&root).unwrap().id, a.id);
}
#[test]
fn a_request_says_when_the_next_one_can_begin() {
    let h = home("begun");
    let a = h.agent();
    let count = std::cell::Cell::new(0);
    let begun = || count.set(count.get() + 1);
    let mut raw = json!({ "op": "setIcon", "id": a.id, "version": a.version + 1.0, "icon": null });
    assert!(h.app.apply_when(raw.clone(), &begun).err().unwrap().is("versionChanged"));
    assert_eq!(count.get(), 0);
    raw["version"] = a.version.into();
    h.app.apply_when(raw, &begun).unwrap();
    assert_eq!(count.get(), 1);
}

#[test]
fn questions_at_the_same_time_share_one_list() {
    let home = home("listing");
    let since = Instant::now();
    let ask = |app: Arc<Service>| thread::spawn(move || app.listing(since).unwrap());
    let asked: Vec<_> = (0..6).map(|_| ask(home.app.clone())).collect();
    let all: Vec<_> = asked.into_iter().map(|one| one.join().unwrap()).collect();
    assert!(all.iter().all(|one| Arc::ptr_eq(one, &all[0])));
    assert!(all[0].text.contains("\"name\":\"shop\""));
    // Who asks after a change never gets the list from before it.
    home.change(|a| a.name = "store".into());
    let next = home.app.listing(Instant::now()).unwrap();
    assert!(next.text.contains("\"name\":\"store\"") && next.mark != all[0].mark);
}

#[test]
fn release_one_older_writes_go_on_top_of_stored_steps() {
    let h = home("older-writes");
    for i in 1..=9 {
        h.ask("instructions", json!({"text":format!("Step {i}")})).unwrap();
    }
    let mut old = h.agent();
    assert!(old.undo.is_empty());
    for i in 10..=11 {
        old.checkpoint();
        old.policy.instructions = Some(format!("Step {i}"));
        old.version += 1.0;
    }
    let store = h.app.pool.get().unwrap();
    store.db.execute("UPDATE agents SET body=? WHERE id=?", [&js::text(&old), &old.id]).unwrap();
    h.ask("instructions", json!({"text":"Step 12"})).unwrap();
    assert!(h.agent().undo.is_empty());
    for i in (2..=11).rev() {
        h.ask("rollback", json!({})).unwrap();
        assert_eq!(h.agent().policy.instructions, Some(format!("Step {i}")));
    }
    assert_eq!(h.problem("rollback", json!({})), "noPreviousVersion");
}
#[test]
fn release_one_unreadable_projects_do_not_hide_the_rest() {
    let h = home("unreadable");
    let store = h.app.pool.get().unwrap();
    let good = h.agent();
    let add = |name| {
        let root = h.desk.at(name);
        fs::create_dir(&root).unwrap();
        let a = crate::agent::create(&root, name, Client::Codex).unwrap();
        store.add(&a).unwrap();
        a
    };
    let (bad, partial, large, last) = (add("bad"), add("partial"), add("large"), add("last"));
    let mut wrong = bad.clone();
    wrong.name = "Wrong name".into();
    let mut many = large.clone();
    many.policy.skills = Some((0..13).map(|i| skill(&format!("s-{i}"))).collect());
    for (id, body) in [
        (&bad.id, js::text(&wrong)),
        (&partial.id, r#"{"name":"archive","settings":{"#.into()),
        (&large.id, js::text(&many)),
    ] {
        store.db.execute("UPDATE agents SET body=? WHERE id=?", [&body, id]).unwrap();
    }
    let reply = js::parse(&h.app.rpc(json!({"op":"list"}))).unwrap();
    let data = &reply["data"];
    assert_eq!(data["agents"][0]["id"], good.id, "{reply}");
    assert_eq!(data["agents"][1]["policy"]["skills"].as_array().unwrap().len(), 13);
    assert_eq!(data["agents"][2]["id"], last.id);
    let issues = data["unreadable"].as_array().unwrap();
    assert_eq!(issues.len(), 2);
    assert_eq!(issues[0]["name"], "Wrong name");
    assert_eq!(issues[0]["root"], bad.root);
    assert_eq!(issues[1]["name"], "archive");
    assert_eq!(issues[1]["root"], partial.root);
    assert_eq!(issues[0]["problem"]["code"], "projectName");
    assert_eq!(issues[1]["problem"]["code"], "projectJson");
    assert!(store.find(&bad.root).is_err());
    assert!(store.commit(&bad.id, |_| Ok(())).is_err());
    store.commit(&last.id, |x| Ok(x.name = "changed".into())).unwrap();
    assert_eq!(store.find(&last.root).unwrap().name, "changed");
    store.db.execute("UPDATE agents SET body=? WHERE id=?", [&js::text(&bad), &bad.id]).unwrap();
    let restored = js::parse(&h.app.projects().unwrap()).unwrap();
    assert_eq!(restored["agents"][1]["name"], "bad");
    assert_eq!(restored["unreadable"].as_array().unwrap().len(), 1);
}
#[test]
fn release_one_twenty_four_skills_reach_the_page() {
    let h = home("many-skills");
    let a = h.change(|a| {
        a.policy.skills = Some(
            (0..24)
                .map(|i| {
                    let mut s = skill(&format!("s-{i}"));
                    s.auto = (i < 12).then_some(true);
                    s
                })
                .collect(),
        )
    });
    let shown = js::parse(&h.app.snapshot(&[h.agent()]).unwrap()).unwrap();
    assert_eq!(shown["agents"][0]["policy"]["skills"], json!(a.policy.skills));
}
#[test]
fn release_one_written_rules_reach_clients_but_are_never_mined() {
    let h = home("written-rules");
    let rule = "Always use `npm test` for {project} per https://example.org/checks";
    let file = h.desk.write("shop/conventions.md", &format!("Rule: {rule}\n"));
    h.app.resource(&h.agent(), &file).unwrap();
    let key = h.agent().pending[0].id.clone();
    h.ask("review", json!({"action":"adopt","key":key})).unwrap();
    for &c in Client::ALL {
        assert!(crate::clients::profile::guide(&h.app.world, &h.agent(), false, Some(c), None)
            .contains(rule));
    }
    assert!(crate::rules::correction(rule).is_none());
    assert!(h.agent().propose(rule, crate::types::NoteSource::Agent, &[], None).is_err());
}

#[test]
fn skill_thirteen_waits_for_the_warning_even_for_batches_and_background_work() {
    let h = home("skill-warning");
    let a = h.change(|a| {
        a.policy.skills =
            Some((0..11).map(|i| Skill { auto: None, ..skill(&format!("s{i}")) }).collect());
        a.documents = Some(drafts(&["tea", "coffee"]));
    });
    let request = json!({"names":["tea","coffee"],"accept":true});
    assert_eq!(h.problem("documentDraft", request.clone()), "skillCompatibility");
    assert_eq!(h.agent(), a);
    h.ask("documentDraft", json!({"names":["tea"],"accept":true})).unwrap();
    let mut full = h.agent();
    assert_eq!(full.policy.skills().len(), 12);
    use crate::learning::documents::apply;
    apply(&mut full, &skill("tea"), None).unwrap();
    assert!(apply(&mut full, &skill("coffee"), None).unwrap_err().is("skillCompatibility"));
    assert_eq!(
        h.problem("testDrafts", json!({"names":["coffee"],"client":"claude"})),
        "skillCompatibility"
    );
    h.ask("allowMoreSkills", json!({})).unwrap();
    h.ask("documentDraft", request).unwrap();
    assert_eq!(h.agent().policy.skills().len(), 13);
    h.ask("removeSkill", json!({"name":"coffee"})).unwrap();
    assert_eq!(h.agent().policy.skills().len(), 12);
    assert_eq!(h.problem("rollback", json!({})), "skillCompatibility");
    h.ask("allowMoreSkills", json!({})).unwrap();
    h.ask("rollback", json!({})).unwrap();
    assert_eq!(h.agent().policy.skills().len(), 13);
}
#[test]
fn an_unchanged_list_still_detects_usage_workers_and_external_edits() {
    let h = home("warm-list");
    let a = h.change(|a| a.policy.skills = Some(vec![skill("tea")]));
    let list = |seen: &str| {
        js::parse(&h.app.rpc(json!({"op":"list","seen":seen}))).unwrap()["data"].take()
    };
    let first = list("");
    let mark = first["mark"].as_str().unwrap();
    assert_eq!(list(""), first);
    // A second window without a mark still gets exactly the complete current answer.
    let plain = js::parse(&h.app.projects().unwrap()).unwrap();
    assert_eq!(plain["agents"], first["agents"]);
    assert_eq!(mark, short(&h.app.projects().unwrap()));
    assert_eq!(list(mark), json!({"unchanged":true}));
    let other = crate::store::Store::open_in(&h.app.pool.dir).unwrap();
    other.lease(&a.id, GENERATION).unwrap();
    let awake = list(mark);
    assert_eq!(awake["agents"][0]["awake"], true);
    other.count(&a.id, &[crate::store::skill_version(&skill("tea"))], "loaded", "cli").unwrap();
    let used = list(awake["mark"].as_str().unwrap());
    assert_eq!(used["agents"][0]["usage"][0]["count"], 1);
    other.commit(&a.id, |x| Ok(x.name = "changed".into())).unwrap();
    assert_eq!(list(used["mark"].as_str().unwrap())["agents"][0]["name"], "changed");
    other.db.execute("UPDATE agents SET body='{' WHERE id=?", [&a.id]).unwrap();
    assert_eq!(list("")["unreadable"][0]["problem"]["code"], "projectJson");
}

#[test]
fn recovery_missing_project_keeps_identity_and_checks_overlap() {
    let h = home("relocate");
    let original = h.agent();
    let root = h.desk.at("moved");
    fs::create_dir(&root).unwrap();
    assert_eq!(h.problem("relocateProject", json!({"root":root})), "folderChanged");
    fs::rename(&original.root, h.desk.at("backup")).unwrap();
    h.app.add(&h.desk.at("backup"), "other", Client::Claude, None).unwrap();
    let change = |root: &str| {
        h.app.apply(json!({
            "op":"relocateProject","id":original.id,"version":original.version,"root":root
        }))
    };
    assert!(change(&h.desk.at("backup")).err().unwrap().is("folderOverlap"));
    assert_eq!(h.app.agent(&original.id).unwrap().root, original.root);
    change(&root).unwrap();
    let moved = h.app.pool.get().unwrap().find(&root).unwrap();
    assert_eq!(moved.id, original.id);
    assert_eq!(moved.name, original.name);
    assert!(change(&root).err().unwrap().is("versionChanged"));
}

#[test]
fn recovery_profile_requires_exact_review_and_preserves_edits() {
    let h = home("restore");
    h.with_profile();
    let a = h.agent();
    let path = crate::clients::profile::status(&h.app.world, &a, Client::Claude).path;
    let file = join(&[&a.root, &path]);
    let read = || {
        let reply = h.app.rpc(json!({"op":"profileReview","id":a.id,"client":"claude"}));
        serde_json::from_str::<Value>(&reply).unwrap()["data"].clone()
    };
    let restore = |v: &Value| json!({"client":"claude","revision":v["revision"]});
    fs::write(&file, "first edit").unwrap();
    let first = read();
    assert_eq!(first["current"], "first edit");
    fs::write(&file, "new edit").unwrap();
    assert_eq!(h.problem("restoreProfile", restore(&first)), "profileJustChanged");
    let latest = read();
    h.ask("restoreProfile", restore(&latest)).unwrap();
    assert_eq!(fs::read_to_string(&file).unwrap(), latest["replacement"]);
    let backup = join(&[&a.root, latest["backup"].as_str().unwrap()]);
    assert_eq!(fs::read_to_string(&backup).unwrap(), "new edit");
    fs::write(&file, "new edit").unwrap();
    let next = read();
    assert_ne!(next["backup"], latest["backup"]);
    assert_eq!(h.problem("restoreProfile", restore(&latest)), "profileJustChanged");
    h.ask("restoreProfile", restore(&next)).unwrap();
    assert_eq!(fs::read_to_string(&backup).unwrap(), "new edit");
    assert_eq!(
        crate::clients::profile::status(&h.app.world, &h.agent(), Client::Claude).state,
        "ready"
    );
}
