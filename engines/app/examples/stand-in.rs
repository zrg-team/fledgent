//! Takes the place of our other programs, and of the clients, in the tests of this one.
use serde_json::{json, Value};
use std::{
    io::{self, BufRead, BufReader, Read, Write},
    net::TcpListener,
};

const SKILLS: &str = if cfg!(windows) { "fledgent-skills.exe" } else { "fledgent-skills" };
/// The program for skills. It opens the first one of the agent, and knows no others.
fn skills(request: &Value) -> Value {
    let skill = &request["agent"]["learned"][0];
    let data = match request["op"].as_str() {
        Some("open") => json!({
            "id": "1", "name": skill["name"], "description": skill["description"],
            "text": skill["body"], "dir": "", "hash": "h", "files": 1
        }),
        Some("names") => json!([]),
        _ => Value::Null,
    };
    json!({ "data": data })
}
/// The program for memories. It has two questions about each place, and with their answers it has found
/// a change. It says no to the change "never". What it wants to compare by itself is in the file
/// `due.json` beside it, and `auto.json` gets what it was told about that. `think.json` has other
/// questions for some places. The answer "What?" is none, and each one that is left out costs two memories.
fn memories(q: &Value) -> Value {
    let read = |name: &str| -> Option<Value> {
        let file = std::env::current_exe().ok()?.with_file_name(name);
        serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()
    };
    let think = || {
        let place = q["place"].as_str().unwrap_or_default();
        let own = read("think.json").and_then(|all| all.get(place).cloned());
        let all = own.unwrap_or_else(|| json!({ "a": "one", "b": "two" }));
        let skipped = q["skipped"].as_array().map(Vec::as_slice).unwrap_or_default();
        let is_open = |id: &str| {
            let said = q["answers"][id].as_str().filter(|said| *said != "What?");
            said.is_none() && !skipped.contains(&json!(id))
        };
        let open = all.as_object().unwrap().iter().filter(|(id, _)| is_open(id));
        let open: Vec<_> = open.map(|(id, text)| json!({ "id": id, "prompt": text })).collect();
        if !open.is_empty() {
            return json!({ "requests": open, "more": 1 });
        }
        let came = q["answers"].as_object().is_some_and(|all| !all.is_empty());
        let make = if came { json!(["c1"]) } else { json!([]) };
        json!({ "found": usize::from(came), "make": make, "missed": skipped.len() * 2 })
    };
    if q["op"] == "auto" {
        let file = std::env::current_exe().unwrap().with_file_name("auto.json");
        std::fs::write(file, q.to_string()).unwrap();
    }
    let data = match q["op"].as_str() {
        Some("look") => {
            // What was left out before is only one of the questions.
            let place = if q["missed"] == true { json!("left") } else { q["place"].clone() };
            let task =
                |place| json!({ "place": place, "client": "opencode", "near": true, "notes": [] });
            let all = read("think.json").filter(|_| place.is_null());
            let all =
                all.map(|all| all.as_object().unwrap().keys().map(|id| task(json!(id))).collect());
            Value::Array(all.unwrap_or_else(|| vec![task(place)]))
        }
        Some("think") if q["near"] == true => think(),
        Some("due") => json!({
            "make": [["p1", "c1"], ["p1", "never"]], "language": "English",
            "ask": read("due.json").unwrap_or_else(|| json!([]))
        }),
        Some("tidy") if q["rev"] == "r1" => Value::Null,
        Some("tidy") => {
            json!({ "rev": "r1", "auto": true, "places": [{ "id": q["place"], "changes": [
            { "id": "c1", "safe": true }, { "id": "c2", "safe": false }, { "id": "never", "safe": true },
            { "id": "c3", "safe": true }
        ] }] })
        }
        Some("apply") if q["change"] == "never" => return json!({ "error": "gone" }),
        Some("apply") => json!({ "id": "n", "token": q["change"], "tell": [], "untell": [] }),
        _ => Value::Null,
    };
    json!({ "data": data })
}
/// The number of the program that does the work.
#[cfg(unix)]
static WORKER: std::sync::atomic::AtomicI32 = std::sync::atomic::AtomicI32::new(0);
/// Starts the program that does the work and waits for it. The scripts of npm tell it when they have
/// to end, and so does this.
fn pass_work(own: &std::path::Path, file: &str) -> io::Result<std::process::ExitStatus> {
    let mut child = std::process::Command::new(own).args(["works", file]).spawn()?;
    #[cfg(unix)]
    {
        extern "C" fn tell(signal: i32) {
            unsafe { libc::kill(WORKER.load(std::sync::atomic::Ordering::Relaxed), signal) };
        }
        WORKER.store(child.id() as i32, std::sync::atomic::Ordering::Relaxed);
        unsafe { libc::signal(libc::SIGTERM, tell as extern "C" fn(i32) as libc::sighandler_t) };
    }
    child.wait()
}
/// `fledgent-term` with a program that says again what it hears. "many" makes it say very much, and
/// "ends" ends it with the code 3.
fn terminal() -> io::Result<()> {
    let mut lines = String::new();
    io::stdin().lock().read_line(&mut lines)?;
    let task: Value = serde_json::from_str(&lines)?;
    if task["run"][0] == "missing" {
        println!("{}", json!({ "error": "not found" }));
        return Ok(());
    }
    let server = TcpListener::bind("127.0.0.1:0")?;
    println!("{}", json!({ "port": server.local_addr()?.port(), "v": 1 }));
    let mut size = json!({ "cols": task["cols"], "rows": task["rows"] });
    let mut said = format!(
        "{} {}",
        task["run"][0].as_str().unwrap(),
        std::env::var("FLEDGENT_TERMINAL").is_ok()
    );
    for client in server.incoming() {
        let mut client = client?;
        let (mut looks, mut lines) = (false, BufReader::new(client.try_clone()?).lines());
        if lines.next().transpose()? != Some(format!("{} 1", task["key"].as_str().unwrap())) {
            continue;
        }
        writeln!(client, "{}", json!({ "proof": task["proof"] }))?;
        for line in lines.map_while(Result::ok) {
            let asked: Value = serde_json::from_str(&line)?;
            if let Some(look) = asked["look"].as_bool() {
                looks = look;
                if look {
                    let screen =
                        json!({ "screen": said, "cols": size["cols"], "rows": size["rows"] });
                    writeln!(client, "{screen}")?;
                }
            } else if asked["write"] == "ends" || asked == "stop" {
                let code = if asked == "stop" { 1 } else { 3 };
                writeln!(client, "{}", json!({ "exit": code }))?;
                return Ok(());
            } else if let Some(text) = asked["write"].as_str() {
                let parts = if text == "many" { 2000 } else { 1 };
                for _ in 0..parts {
                    let part = text.repeat(if parts > 1 { 256 } else { 1 });
                    said = part.clone();
                    if looks {
                        writeln!(client, "{}", json!({ "data": part }))?;
                    }
                }
            } else if asked["resize"].is_object() {
                size = asked["resize"].clone();
                if looks {
                    writeln!(client, "{size}")?;
                }
            }
        }
    }
    Ok(())
}
fn main() -> io::Result<()> {
    if std::env::current_exe()?.file_stem().is_some_and(|name| name == "fledgent-term") {
        return terminal();
    }
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut out = io::stdout();
    if std::env::current_exe()?.file_stem().is_some_and(|name| name == "fledgent-memory") {
        for line in io::stdin().lock().lines() {
            writeln!(out, "{}", memories(&serde_json::from_str(&line?)?))?;
            out.flush()?;
        }
        return Ok(());
    }
    if args.last().is_some_and(|last| last == "--help") {
        let mut file = std::env::current_exe()?.into_os_string();
        file.push(".help");
        return writeln!(out, "{}", std::fs::read_to_string(file).unwrap_or_default());
    }
    if args.last().is_some_and(|last| last == "--check") {
        return writeln!(out, "0.2.0");
    }
    match args.first().map(String::as_str) {
        Some("lines") => {
            for line in io::stdin().lock().lines() {
                writeln!(out, "{{\"data\":{},\"pid\":{}}}", line?, std::process::id())?;
                out.flush()?;
            }
        }
        Some("fails") => {
            eprintln!("{{\"files\":3}}\nwrong");
            std::process::exit(2);
        }
        Some("hangs") => std::thread::sleep(std::time::Duration::from_secs(60)),
        // A skill test of this app itself, which can fail.
        Some("sleep") => {
            let mut file = std::env::current_exe()?.into_os_string();
            file.push(".says");
            if let Ok(problem) = std::fs::read_to_string(file) {
                eprintln!("more\n{problem}");
                std::process::exit(1);
            }
        }
        // What Codex and OpenCode say about themselves.
        Some("mcp") => {
            let rows = r#"[{"name":"other","enabled":true},{"name":"off","enabled":false}]"#;
            // A test can say what else is in the settings.
            let own = std::env::current_exe().unwrap().with_file_name("mcp.json");
            let own = std::fs::read_to_string(own);
            let rows = own.as_deref().unwrap_or(rows);
            writeln!(out, "{rows}")?;
        }
        Some("--version") => {
            let mut file = std::env::current_exe()?.into_os_string();
            file.push(".version");
            let own = std::fs::read_to_string(file).unwrap_or("opencode v2.0.1".into());
            writeln!(out, "{own}")?;
        }
        // OpenCode, which says where it runs. With a file beside it, it waits until that is gone.
        // The first word of a question can ask for something else.
        Some("run") => {
            let own = std::env::current_exe()?;
            while own.with_file_name("hold").exists() {
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            let mut text = String::new();
            io::stdin().lock().read_to_string(&mut text)?;
            let var = |name: &str| std::env::var(name).unwrap_or_default();
            let said = json!({
                "args": args, "text": text, "config": var("OPENCODE_CONFIG_CONTENT"),
                "alone": var("OPENCODE_DISABLE_CLAUDE_CODE")
            });
            std::fs::write(own.with_file_name("asked.json"), said.to_string())?;
            let says = |text: &str| json!({ "type": "text", "part": { "text": text } });
            let said = match text.split_once(' ') {
                Some(("say", words)) => says(words),
                Some(("refuse", words)) => {
                    let words = format!("\x1b[31m{words}\x1b[0m");
                    let error = json!({ "name": "Limit", "data": { "message": words } });
                    println!("{}\n{}", says("Hm"), json!({ "type": "error", "error": error }));
                    std::process::exit(1);
                }
                // Another program does the work, as with a client that came with npm.
                Some(("work", file)) => {
                    let done = pass_work(&own, file)?;
                    says(&done.to_string())
                }
                _ => says(&std::env::current_dir()?.to_string_lossy()),
            };
            writeln!(out, "{said}")?;
        }
        // Shows for a minute that it is still there.
        Some("works") => {
            for n in 0..3000 {
                std::fs::write(&args[1], n.to_string())?;
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
        }
        Some("ends") => _ = io::stdin().lock().read_line(&mut String::new())?,
        _ => {
            let mut all = vec![];
            io::stdin().lock().read_to_end(&mut all)?;
            if std::env::current_exe()?.ends_with(SKILLS) {
                return writeln!(out, "{}", skills(&serde_json::from_slice(&all)?));
            }
            out.write_all(&all)?;
        }
    }
    Ok(())
}
