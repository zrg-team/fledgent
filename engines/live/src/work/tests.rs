use super::*;
use std::{fs, io::Write};

/// A folder with a project and the logs of the clients.
struct Place(PathBuf);
impl Place {
    fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("fl-work-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("project/src")).unwrap();
        fs::create_dir_all(dir.join("claude/projects/p")).unwrap();
        Place(dir)
    }
    fn put(&self, path: &str, text: &str) {
        let path = self.0.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    fn add(&self, path: &str, lines: &[String]) {
        let path = self.0.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut file = fs::OpenOptions::new().create(true).append(true).open(path).unwrap();
        file.write_all((lines.join("\n") + "\n").as_bytes()).unwrap();
    }
    fn file(&self, path: &str) -> String {
        self.0.join("project").join(path).to_string_lossy().replace('\\', "/")
    }
    fn ask(&self, client: &str, keys: &[&str], more: Value) -> Ask {
        let of = |key: &&str| serde_json::json!({ "client": client, "key": key });
        let mut q = serde_json::json!({
            "work": keys.iter().map(of).collect::<Vec<_>>(),
            "root": self.0.join("project"),
            "claude": self.0.join("claude"),
            "archive": self.0.join("archive"),
            "codex": self.0.join("codex"),
            "opencode": [self.0.join("opencode.db")],
        });
        q.as_object_mut().unwrap().extend(more.as_object().cloned().unwrap_or_default());
        serde_json::from_value(q).unwrap()
    }
}
impl Drop for Place {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
/// Seconds after the start of the day.
fn time(s: i64) -> String {
    format!("2026-01-01T{:02}:{:02}:{:02}.000Z", s / 3600, s / 60 % 60, s % 60)
}
const DAY: i64 = 1_767_225_600_000;
fn all(answer: Answer) -> Vec<Option<Told>> {
    let Answer::All { sessions, more } = answer else { panic!("a file") };
    assert!(!more);
    sessions
}
fn one(answer: Answer) -> Told {
    all(answer).remove(0).unwrap()
}
fn claude(at: i64, kind: &str, rest: &str) -> String {
    format!(r#"{{"type":"{kind}","timestamp":"{}",{rest}}}"#, time(at))
}
fn says(at: i64, text: &str) -> String {
    claude(at, "user", &format!(r#""message":{{"content":"{text}"}}"#))
}
fn calls(at: i64, id: &str, tool: &str, input: &str, out: u64) -> String {
    let usage = format!(
        r#"{{"input_tokens":10,"output_tokens":{out},"cache_read_input_tokens":1000,"cache_creation_input_tokens":100,"output_tokens_details":{{"thinking_tokens":5}}}}"#
    );
    let block = format!(r#"{{"type":"tool_use","id":"{id}","name":"{tool}","input":{input}}}"#);
    claude(
        at,
        "assistant",
        &format!(
            r#""message":{{"id":"m-{id}","model":"claude-opus-5-6","usage":{usage},"content":[{block}]}}"#
        ),
    )
}
fn answers(at: i64, id: &str, failed: bool, result: &str) -> String {
    claude(
        at,
        "user",
        &format!(
            r#""message":{{"content":[{{"type":"tool_result","tool_use_id":"{id}","is_error":{failed},"content":"x"}}]}},"toolUseResult":{result}"#
        ),
    )
}
fn ends(at: i64) -> String {
    claude(
        at,
        "assistant",
        r#""message":{"stop_reason":"end_turn","content":[{"type":"thinking"},{"type":"text","text":"Done"}]}"#,
    )
}

#[test]
fn counts_the_work_of_a_session() {
    let place = Place::new("claude");
    let log = "claude/projects/p/one.jsonl";
    place.add(
        log,
        &[
            says(0, "Please build it"),
            // The client writes an answer in parts, each with the counts so far.
            calls(10, "a", "Bash", r#"{"command":"npm  test"}"#, 7),
            calls(10, "a", "Bash", r#"{"command":"npm  test"}"#, 40),
            // Half an hour without a word, but the command ran.
            answers(1810, "a", true, "\"Error\""),
            ends(1820),
            // An hour of rest, and then something the client says in the name of the user.
            claude(5420, "user", r#""isMeta":true,"message":{"content":"<note>"}"#),
            says(5430, "And now the other one"),
            calls(5440, "q", "AskUserQuestion", "{}", 1),
            // The user thinks for twenty minutes.
            answers(6640, "q", false, "{}"),
            calls(6650, "b", "Bash", r#"{"command":"npm test"}"#, 1),
            answers(6660, "b", false, "{}"),
            ends(6670),
        ],
    );
    place.add(
        "claude/projects/p/one/subagents/agent-x.jsonl",
        &[
            says(20, "Look for it"),
            calls(30, "s", "Read", "{}", 60),
            answers(9999, "s", true, "{}"),
        ],
    );
    let mut works = Works::default();
    let ask = |more| place.ask("claude", &["one"], more);
    let told = one(works.tell(&ask(serde_json::json!({})), 0));
    let w = &told.work;
    assert_eq!((w.turns, w.thinking, w.failed, w.helpers), (2, Some(2), Some(2), 1));
    assert_eq!(w.active, (1820 + 10 + 10 + 30) * 1000);
    assert_eq!((w.fresh, w.written, w.read, w.out), (40, 400, 4000, 102));
    assert_eq!((w.helped, w.thought), (10 + 100 + 60, Some(20)));
    // By the list prices: 4, 20, 0.2 and 5 dollars for a million tokens.
    let usd = (40.0 * 4.0 + 102.0 * 20.0 + 4000.0 * 0.2 + 400.0 * 5.0) / 1e6;
    assert!((w.usd.unwrap() - usd).abs() < 1e-12, "{:?} {usd}", w.usd);
    // Only what is new is read, and the time until now counts while the client works.
    place.add(log, &[says(7000, "One more"), calls(7010, "c", "Bash", r#"{"command":"x"}"#, 1)]);
    let mut q = ask(serde_json::json!({}));
    q.work[0].runs = true;
    let later = one(works.tell(&q, DAY + 8010 * 1000));
    assert_eq!((later.work.turns, later.work.active - w.active), (3, 1010 * 1000));
    // Another price is asked for, so everything is worked out again.
    let rates = serde_json::json!({ "rates": [{ "client": "claude", "model": "claude-opus-5-6",
        "input": 0.0, "output": 1e6, "read": 0.0, "write": 0.0 }] });
    assert_eq!(one(works.tell(&ask(rates), 0)).work.usd, Some(103.0));
    // A session without a log has no answer.
    assert!(all(works.tell(&place.ask("claude", &["none"], serde_json::json!({})), 0))[0].is_none());
}
#[test]
fn warns_about_a_command_that_fails_again_and_again() {
    let place = Place::new("loop");
    let run = |n: i64, command: &str, failed: bool| {
        let (id, input) = (n.to_string(), format!(r#"{{"command":"{command}"}}"#));
        [calls(n * 10, &id, "Bash", &input, 1), answers(n * 10 + 5, &id, failed, "{}")]
    };
    let log = "claude/projects/p/one.jsonl";
    place.add(log, &[says(0, "Go")]);
    let mut works = Works::default();
    let mut look = |at: i64| {
        let q = place.ask("claude", &["one"], serde_json::json!({}));
        let told = one(works.tell(&q, DAY + at * 1000));
        told.signs.into_iter().next().map(|s| serde_json::to_value(s).unwrap())
    };
    for n in 1..3 {
        place.add(log, &run(n, "npm test", true));
    }
    // Another command in between says nothing about this one.
    place.add(log, &run(3, "ls", false));
    assert_eq!(look(40), None);
    place.add(log, &run(4, "npm test", true));
    let sign = serde_json::json!({ "kind": "loop", "what": "npm test", "count": 3 });
    assert_eq!(look(50), Some(sign));
    assert_eq!(look(50 + 3600), None);
    place.add(log, &run(5, "npm test", false));
    assert_eq!(look(60), None);
}
#[test]
fn lists_what_each_session_has_changed() {
    let place = Place::new("files");
    place.put("project/src/a.ts", "one\nTWO\nthree\n");
    place.put("project/src/new.ts", "a\nb\nc\n");
    place.put("project/package-lock.json", "{}\n");
    place.put("project/src/theirs.ts", "x\n");
    let (a, new, theirs) =
        (place.file("src/a.ts"), place.file("src/new.ts"), place.file("src/theirs.ts"));
    let lock = place.file("package-lock.json");
    let patch = |at: usize, lines: &str| format!(r#"[{{"newStart":{at},"lines":{lines}}}]"#);
    let edit = |s: i64, id: &str, path: &str, kind: &str, patch: String| {
        let result =
            format!(r#"{{"type":"{kind}","filePath":"{path}","structuredPatch":{patch}}}"#);
        [
            calls(s, id, "Edit", &format!(r#"{{"file_path":"{path}"}}"#), 1),
            answers(s + 1, id, false, &result),
        ]
    };
    let one_log = "claude/projects/p/one.jsonl";
    place.add(one_log, &[says(0, "Go")]);
    place
        .add(one_log, &edit(10, "a", &a, "update", patch(1, r#"[" one","-two","+TWO"," three"]"#)));
    place.add(one_log, &edit(20, "b", &new, "create", "[]".into()));
    // Outside of the project, and one that was refused.
    place.add(one_log, &edit(30, "c", "/elsewhere/x.ts", "create", "[]".into()));
    place.add(one_log, &[
        calls(40, "d", "Edit", &format!(r#"{{"file_path":"{theirs}"}}"#), 1),
        answers(41, "d", true, "\"Error\""),
        // A long command, while the other session worked in the same folder.
        calls(100, "e", "Bash", r#"{"command":"npm install && npm run build"}"#, 1),
        answers(200, "e", false, &format!(
            r#"{{"stdout":"","bashEditDiff":{{"files":[{{"filePath":"{theirs}","hunks":{}}}],"moreFiles":1,"changedFiles":["{theirs}","{lock}"],"createdFiles":["{lock}"]}}}}"#,
            patch(1, r#"["-y","+x"]"#)
        )),
    ]);
    let two_log = "claude/projects/p/two.jsonl";
    place.add(two_log, &[says(0, "Go")]);
    place.add(two_log, &edit(150, "t", &theirs, "update", patch(1, r#"["-y","+x"]"#)));
    place.add(two_log, &edit(160, "u", &a, "update", patch(1, r#"["+zero"," one"]"#)));
    let mut works = Works::default();
    let q = place.ask("claude", &["one", "two"], serde_json::json!({}));
    let told: Vec<Told> = all(works.tell(&q, DAY + 300_000)).into_iter().flatten().collect();
    let rows = |t: &Told| -> Vec<String> {
        let row = |f: &Row| {
            format!("{} {:?} {:?} {:?} {} {:?}", f.path, f.how, f.more, f.less, f.made, f.also)
        };
        t.files.as_ref().unwrap().iter().map(row).collect()
    };
    assert_eq!(
        rows(&told[0]),
        [
            "package-lock.json New Some(1) Some(0) true None",
            "src/a.ts Changed Some(1) Some(1) false Some(\"two\")",
            "src/new.ts New Some(3) Some(0) false None",
        ]
    );
    assert_eq!(told[0].changed, 2);
    // The other session's line is not there any more, so only this file is left of its work.
    assert_eq!(rows(&told[1]), ["src/theirs.ts Changed Some(1) Some(1) false None"]);
    let signs = serde_json::to_value(&told[0].signs).unwrap();
    assert_eq!(signs, serde_json::json!([{ "kind": "clash", "what": "src/a.ts", "other": "two" }]));
    // One of the files to read, and one that is not its own.
    let mut file = |path: &str| {
        let q = place.ask("claude", &["one"], serde_json::json!({ "file": path }));
        serde_json::to_value(works.tell(&q, 0)).unwrap()["file"].clone()
    };
    let shown = file("src/a.ts");
    assert_eq!(shown["text"], "one\nTWO\nthree\n");
    assert_eq!(
        shown["patch"],
        serde_json::json!([[1, " one"], [2, "-two"], [2, "+TWO"], [3, " three"]])
    );
    assert_eq!(file("src/new.ts")["patch"][2], serde_json::json!([3, "+c"]));
    assert!(file("../secret").is_null());
}
#[test]
fn offers_project_views_only_for_the_sessions_own_checkout() {
    let place = Place::new("views");
    let other = place.0.join("other");
    place.put("project/.git/worktrees/other/gitdir", &other.join(".git").to_string_lossy());
    place.put("other/image.png", "\0other");
    place.put("project/image.png", "\0primary");
    place.put("project/large.html", &format!("<!doctype html>\n{}", "x".repeat(3 << 20)));
    place.put("project/diagram.svg", "<svg/>");
    place.put("project/paper.pdf", "%PDF-1.7\n");
    place.put("project/data.bin", "data\0more");
    let log = "claude/projects/p/one.jsonl";
    place.add(log, &[says(0, "Go")]);
    for name in ["large.html", "diagram.svg", "paper.pdf", "data.bin", "image.png"] {
        let file = if name == "image.png" {
            other.join(name).to_string_lossy().replace('\\', "/")
        } else {
            place.file(name)
        };
        let input = format!(r#"{{"file_path":"{file}"}}"#);
        let result = format!(r#"{{"type":"create","filePath":"{file}","structuredPatch":[]}}"#);
        place.add(log, &[calls(1, name, "Edit", &input, 1), answers(2, name, false, &result)]);
    }
    let mut works = Works::default();
    // Each file says in which checkout it is, because both can have one with the same name.
    let told = works.tell(&place.ask("claude", &["one"], serde_json::json!({})), 0);
    let told = serde_json::to_value(told).unwrap();
    let files = told["sessions"][0]["files"].as_array().unwrap();
    let tree = |name: &str| files.iter().find(|f| f["path"] == name).unwrap()["tree"].clone();
    assert_eq!((tree("image.png"), tree("diagram.svg")), ("other".into(), Value::Null));
    let mut read = |path: &str| {
        let q = place.ask("claude", &["one"], serde_json::json!({ "file": path }));
        serde_json::to_value(works.tell(&q, 0)).unwrap()
    };
    for name in ["large.html", "paper.pdf", "data.bin"] {
        assert_eq!(read(name), serde_json::json!({"file": null, "project": true}));
    }
    let svg = read("diagram.svg");
    assert_eq!(svg["project"], true);
    assert_eq!(svg["file"]["patch"][0], serde_json::json!([1, "+<svg/>"]));
    assert_eq!(read("image.png"), serde_json::json!({"file": null, "project": false}));
    place.put("project/unrelated.html", "<html/>");
    assert_eq!(read("unrelated.html"), serde_json::json!({"file": null, "project": false}));
}

#[test]
fn counts_the_work_of_codex() {
    let place = Place::new("codex");
    fs::create_dir_all(place.0.join("codex")).unwrap();
    let db = rusqlite::Connection::open(place.0.join("codex/state_5.sqlite")).unwrap();
    db.execute_batch(
        "CREATE TABLE threads(id TEXT,rollout_path TEXT);
         CREATE TABLE thread_spawn_edges(parent_thread_id TEXT,child_thread_id TEXT);
         INSERT INTO thread_spawn_edges VALUES('main','child');",
    )
    .unwrap();
    for id in ["main", "child"] {
        let path = place.0.join(format!("{id}.jsonl")).to_string_lossy().into_owned();
        db.execute("INSERT INTO threads VALUES(?,?)", (id, path)).unwrap();
    }
    drop(db);
    place.put("project/src/a.ts", "one\nTWO\n");
    let line = |at: i64, kind: &str, payload: &str| {
        format!(r#"{{"timestamp":"{}","type":"{kind}","payload":{payload}}}"#, time(at))
    };
    let used = |at: i64, total: u64, input: u64, out: u64| {
        let all = |i: u64, o: u64| {
            format!(
                r#"{{"input_tokens":{i},"cached_input_tokens":50,"cache_write_input_tokens":0,"output_tokens":{o},"reasoning_output_tokens":3}}"#
            )
        };
        line(
            at,
            "event_msg",
            &format!(
                r#"{{"type":"token_count","info":{{"total_token_usage":{},"last_token_usage":{}}}}}"#,
                all(total, total),
                all(input, out)
            ),
        )
    };
    let done = |at: i64, item: &str| {
        line(at, "event_msg", &format!(r#"{{"type":"item_completed","item":{item}}}"#))
    };
    place.add("main.jsonl", &[
        line(0, "turn_context", r#"{"model":"gpt-6.2-sol"}"#),
        line(1, "event_msg", r#"{"type":"task_started"}"#),
        done(2, r#"{"type":"UserMessage","id":"u"}"#),
        line(3, "response_item", r#"{"type":"reasoning"}"#),
        used(4, 100, 100, 10),
        used(5, 100, 100, 10),
        line(6, "response_item", r#"{"type":"function_call","name":"exec_command","call_id":"c","arguments":"{}"}"#),
        line(906, "response_item", r#"{"type":"function_call_output","call_id":"c","output":"x"}"#),
        done(907, r#"{"type":"CommandExecution","id":"c","command":["bash","-lc","npm test"],"exit_code":1,"status":"failed"}"#),
        done(908, r#"{"type":"FileChange","id":"f","status":"completed","changes":{"src/a.ts":{"type":"update","unified_diff":"@@ -1,2 +1,2 @@\n one\n-two\n+TWO\n","move_path":null}}}"#),
        used(909, 260, 160, 20),
        line(910, "event_msg", r#"{"type":"task_complete"}"#),
    ]);
    place.add(
        "child.jsonl",
        &[
            line(5, "event_msg", r#"{"type":"task_started"}"#),
            done(6, r#"{"type":"UserMessage","id":"u"}"#),
            used(7, 80, 80, 5),
        ],
    );
    let told = one(Works::default().tell(&place.ask("codex", &["main"], serde_json::json!({})), 0));
    let w = &told.work;
    assert_eq!((w.turns, w.thinking, w.failed, w.helpers), (1, Some(1), Some(1), 1));
    assert_eq!((w.active, w.fresh, w.read, w.out), (909_000, 50 + 110 + 30, 150, 35));
    assert_eq!((w.helped, w.thought), (35, Some(9)));
    // The sub-agent does not say which model it used, so there is no price for all of it.
    assert_eq!(w.usd, None);
    let files = told.files.unwrap();
    assert_eq!(
        (files[0].path.as_str(), files[0].more, files[0].less),
        ("src/a.ts", Some(1), Some(1))
    );
}
#[test]
fn counts_the_work_of_opencode() {
    let place = Place::new("opencode");
    place.put("project/src/a.ts", "one\nTWO\n");
    let db = rusqlite::Connection::open(place.0.join("opencode.db")).unwrap();
    db.execute_batch(
        "CREATE TABLE session(id TEXT,parent_id TEXT);
         CREATE TABLE message(id TEXT,session_id TEXT,time_created INT,time_updated INT,data TEXT);
         CREATE TABLE part(id TEXT,message_id TEXT,session_id TEXT,time_created INT,time_updated INT,data TEXT);
         INSERT INTO session VALUES('s',NULL),('k','s');",
    )
    .unwrap();
    let message = |id: &str, session: &str, at: i64, data: &str| {
        db.execute("INSERT INTO message VALUES(?,?,?,?,?)", (id, session, at, at, data)).unwrap();
    };
    let part = |id: &str, message: &str, data: &str| {
        db.execute("INSERT INTO part VALUES(?,?,'s',1,1,?)", (id, message, data)).unwrap();
    };
    message("1", "s", 1000, r#"{"role":"user"}"#);
    message(
        "2",
        "s",
        2000,
        r#"{"role":"assistant","providerID":"anthropic","modelID":"claude-opus-5-6","cost":0.5,"tokens":{"input":10,"output":20,"reasoning":4,"cache":{"read":7,"write":3}},"time":{"created":2000,"completed":9000}}"#,
    );
    message(
        "3",
        "k",
        3000,
        r#"{"role":"assistant","cost":0.25,"tokens":{"input":1,"output":2,"reasoning":0,"cache":{"read":0,"write":0}},"time":{"created":3000,"completed":4000}}"#,
    );
    part("a", "2", r#"{"type":"reasoning","text":"x"}"#);
    part(
        "b",
        "2",
        r#"{"type":"tool","tool":"bash","state":{"status":"completed","input":{"command":"npm test"},"metadata":{"exit":1},"time":{"start":3000,"end":5000}}}"#,
    );
    let diff = r"Index: a.ts\n@@ -1,2 +1,2 @@\n one\n-two\n+TWO\n";
    part(
        "c",
        "2",
        &format!(
            r#"{{"type":"tool","tool":"edit","state":{{"status":"completed","input":{{"filePath":"{}"}},"metadata":{{"diff":"{diff}"}},"time":{{"start":5000,"end":6000}}}}}}"#,
            place.file("src/a.ts")
        ),
    );
    let mut works = Works::default();
    let q = place.ask("opencode", &["s"], serde_json::json!({}));
    for _ in 0..2 {
        let told = one(works.tell(&q, 0));
        let w = &told.work;
        assert_eq!((w.turns, w.thinking, w.failed, w.helpers), (1, Some(1), Some(1), 1));
        assert_eq!((w.active, w.fresh, w.written, w.read, w.out), (7000, 11, 3, 7, 26));
        assert_eq!((w.helped, w.usd), (3, Some(0.75)));
        assert_eq!(told.files.unwrap()[0].more, Some(1));
    }
}
#[test]
fn stops_in_time_and_goes_on_from_there() {
    let place = Place::new("part");
    let path = place.0.join("long");
    let line = "x".repeat(99) + "\n";
    fs::write(&path, line.repeat(50_000)).unwrap();
    let (mut tail, mut count, mut rounds) = (Tail::default(), 0, 0);
    loop {
        rounds += 1;
        match tail.read_until(&path, Some(Instant::now()), |_| count += 1).unwrap() {
            Read::Whole => break,
            Read::Part => {}
            Read::Replaced => panic!(),
        }
    }
    assert_eq!(count, 50_000);
    assert!(rounds > 2);
}
