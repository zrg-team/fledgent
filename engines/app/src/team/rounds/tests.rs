use super::*;
use crate::testing::{agent, world, Desk};
use std::fs;
use std::time::{Duration, Instant};

fn rpc(app: &Arc<Service>, request: Value) -> Value {
    let reply = js::parse(&app.rpc(request)).unwrap();
    assert_eq!(reply["ok"], true, "{reply}");
    reply["data"].clone()
}
fn until(done: impl Fn() -> bool) {
    let start = Instant::now();
    while !done() {
        assert!(start.elapsed() < Duration::from_secs(20));
        thread::sleep(Duration::from_millis(15));
    }
}
fn question(a: &Agent, key: &str, mode: &str, ids: Value) -> Value {
    json!({"op":"teamAsk","id":a.id,"key":key,"text":"Check the change","locale":"en","mode":mode,"members":ids})
}

#[test]
fn setup_stays_in_a_project_chat_without_a_saved_teammate() {
    let desk = Desk::new("team-setup");
    let a = agent(&desk);
    let app = Service::new(world(&desk, &[])).unwrap();
    let s = app.pool.get().unwrap();
    s.add(&a).unwrap();
    let mut request = question(&a, "q-first", "describe", json!([]));
    request["draft"] = json!({
        "choices": {"clients":["opencode"],"roles":["tester"],"look":{"hat":["cap"]},
            "lessons":["repeat-a-bug"],"skills":[],"servers":[{"name":"docs","tools":["read"]}]},
    });
    let mut ordinary = question(&a, "q-invalid", "ask", json!(["m-1"]));
    ordinary["draft"] = request["draft"].clone();
    assert!(handle(&app, &s, &a, &ordinary).is_err());
    rpc(&app, request.clone());
    until(|| !active(&app, &a.id));
    let read = || rpc(&app, json!({"op":"teamRead","id":a.id,"history":true}));
    let row = read();
    assert_eq!(row["members"], json!([]));
    let result = &row["questions"][0];
    assert_eq!(result["live"], true);
    assert_eq!(result["answers"][0]["state"], "skipped");
    assert!(result["answers"][0].get("run").is_none());
    assert!(result.get("draft").is_none());
    assert!(result.get("setup").is_none());
    let mut follow = request;
    follow["key"] = json!("q-next");
    follow["parent"] = json!("q-first");
    rpc(&app, follow);
    until(|| !active(&app, &a.id));
    assert_eq!(Chat::read(&s, &a.id, "q-first").unwrap().messages.len(), 2);
    rpc(&app, json!({"op":"teamForget","id":a.id,"key":"q-first"}));
    assert_eq!(read()["questions"], json!([]));
    app.hush();
}

#[test]
fn one_hundred_members_load_by_project_and_an_unsupported_client_never_starts() {
    let desk = Desk::new("team-rounds");
    let a = agent(&desk);
    let app = Service::new(world(&desk, &[])).unwrap();
    let s = app.pool.get().unwrap();
    s.add(&a).unwrap();
    let list:Vec<_>=(0..100).map(|n|json!({
        "name":format!("Lens {n}"),"id":format!("m-{n}"),"title":"Reviewer","role":"reviewer","defaults":"reviewer@1",
        "look":{"hat":"hat"},"memory":{"project":true},"prompt":"Look","always":["Check"],
        "skills":{"project":true,"own":["read"],"off":[],"texts":{"read":"Read the diff."}},
        "servers":{"project":true,"own":[],"off":[],"right":"ask","rights":{},"tools":{}}
    })).collect();
    let saved = rpc(&app, json!({"op":"teamSave","members":list,"revision":0,"id":a.id}));
    assert_eq!(saved["members"], json!(list));
    let mut ask = question(&a, "q-review", "ask", json!(["m-1", "m-8"]));
    ask["skipped"] = json!(["m-8"]);
    rpc(&app, ask);
    until(|| !active(&app, &a.id));
    assert_eq!(rpc(&app, json!({"op":"teamRead","id":a.id}))["questions"], json!([]));
    // A final poll only needs the changed round. The client already has the roster.
    let delta = rpc(&app, json!({"op":"teamRead","id":a.id,"pending":["q-review"],"revision":1}));
    assert_eq!(delta["members"], json!([]));
    assert_eq!(delta["questions"][0]["id"], "q-review");
    let idle = rpc(&app, json!({"op":"teamRead","id":a.id,"pending":[],"revision":1}));
    assert_eq!(idle["questions"], json!([]));
    let answers = one(&s, &a.id, "q-review").unwrap()["answers"].clone();
    for (i, name) in ["Lens 1", "Lens 8"].into_iter().enumerate() {
        assert_eq!(answers[i]["name"], name);
        assert_eq!(answers[i]["state"], "skipped");
        assert!(answers[i].get("run").is_none());
    }
    assert!(handle(&app, &s, &a, &question(&a, "q-dupe", "ask", json!(["m-0", "m-0"]))).is_err());
    assert_eq!(history(&s, &a.id).unwrap().len(), 1);
    s.remove(&a.id).unwrap();
    assert!(history(&s, &a.id).unwrap().is_empty());
    app.hush();
}

#[test]
fn chosen_files_go_with_a_question_and_never_leave_the_project() {
    let desk = Desk::new("team-evidence");
    let a = agent(&desk);
    let long = format!("{}é{}", "a".repeat(40_000), "b".repeat(90_000));
    desk.write("project/src/long.js", &long);
    desk.write("project/src/short.js", "\u{feff}export const tax = 7");
    desk.write("project/.env", "KEY=secret");
    desk.write("other.txt", "outside");
    fs::write(desk.at("project/picture.bin"), [0, 159, 146]).unwrap();
    for name in ["src/long.js", "src/short.js"] {
        assert!(files::start_of(&a.root, name, 1).is_ok());
    }
    for name in [
        "",
        ".env",
        "../other.txt",
        "src",
        "src/../.env",
        "picture.bin",
        "gone.md",
        "src\\short.js",
    ] {
        assert!(files::start_of(&a.root, name, 1).is_err(), "{name}");
    }
    let app = Service::new(world(&desk, &[])).unwrap();
    app.pool.get().unwrap().add(&a).unwrap();
    let mut ask = question(&a, "q-files", "describe", json!([]));
    ask["files"] = json!(["src/short.js"]);
    assert_eq!(js::parse(&app.rpc(ask)).unwrap()["ok"], false);
    app.hush();
}
