//! 100 projects with 100 members each: a table in the database of the app, one JSON file for each
//! project, or one Markdown file for each member.
use crate::{
    again,
    made::{member, Dice},
    middle, ms, say, size, MEMBERS, PROJECTS,
};
use rusqlite::{params, Connection};
use serde_json::Value;
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::Path,
    sync::Barrier,
    thread,
    time::{Duration, Instant},
};

fn open(file: &Path) -> Connection {
    let db = Connection::open(file).expect("the database");
    db.busy_timeout(Duration::from_secs(5)).expect("a time to wait");
    db.query_row("PRAGMA journal_mode = WAL", [], |_| Ok(())).expect("a log of its own");
    db
}
fn id(number: usize) -> String {
    format!("m-{number:04x}")
}
fn read(body: String) -> Value {
    serde_json::from_str(&body).expect("a member")
}
/// What the app does when a page shows a team.
fn team(db: &Connection, project: usize) -> Vec<Value> {
    let sql = "SELECT body FROM members WHERE agent = ? ORDER BY place";
    let mut ask = db.prepare_cached(sql).expect("a question");
    let rows = ask.query_map([format!("p{project}")], |row| row.get(0)).expect("rows");
    rows.map(|body| read(body.expect("a row"))).collect()
}
fn rename(db: &Connection, project: usize, member: usize, name: &str) -> bool {
    let sql = "UPDATE members SET body = json_set(body, '$.name', ?) WHERE agent = ? AND id = ?";
    db.execute(sql, params![name, format!("p{project}"), id(member)]).is_ok()
}

fn table(dir: &Path, teams: &[Vec<Value>]) {
    let file = dir.join("agents.db");
    let mut db = open(&file);
    db.execute_batch(
        "CREATE TABLE agents(id TEXT PRIMARY KEY, root TEXT, body TEXT NOT NULL);
         CREATE TABLE members(
             agent TEXT NOT NULL REFERENCES agents(id), id TEXT NOT NULL,
             place INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(agent, id)
         );",
    )
    .expect("tables");
    let from = Instant::now();
    let all = db.transaction().expect("one change");
    for (p, team) in teams.iter().enumerate() {
        // A project of the app has about 20 KB of its own in the same database.
        let own = params![format!("p{p}"), format!("C:/work/p{p}"), "x".repeat(20_000)];
        all.execute("INSERT INTO agents VALUES (?, ?, ?)", own).expect("a project");
        for (i, member) in team.iter().enumerate() {
            let own = params![format!("p{p}"), id(i), i as i64, member.to_string()];
            all.execute("INSERT INTO members VALUES (?, ?, ?, ?)", own).expect("a member");
        }
    }
    all.commit().expect("all of them");
    let made = ms(from);
    db.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)").expect("one file");
    println!(
        "\nA table in the database of the app: {:.1} MB, written in {made:.0} ms",
        size(dir).1
    );
    say("open the database and read one team", again(40, |i| _ = team(&open(&file), i)));
    say("read one team", again(100, |i| assert_eq!(team(&db, i).len(), MEMBERS)));
    let count = |_| {
        let mut ask =
            db.prepare_cached("SELECT agent, count(*) FROM members GROUP BY agent").unwrap();
        let rows = ask.query_map([], |row| Ok((row.get(0)?, row.get(1)?))).unwrap();
        assert_eq!(rows.flatten().collect::<HashMap<String, i64>>().len(), PROJECTS);
    };
    say("count the members of all projects", again(100, count));
    let faces = |i: usize| {
        let sql = "SELECT json_extract(body, '$.name'), json_extract(body, '$.look')
                   FROM members WHERE agent = ? AND id = ?";
        let mut ask = db.prepare_cached(sql).unwrap();
        for k in 0..40 {
            let whom = params![format!("p{}", (i + k * 7) % PROJECTS), id(k)];
            ask.query_row(whom, |r| Ok((r.get(0)?, r.get(1)?)))
                .map(|_: (String, String)| ())
                .unwrap();
        }
    };
    say("names and looks for 40 sessions", again(100, faces));
    say("change one member", again(60, |i| assert!(rename(&db, i, 3, "New"))));
    for count in [3, 10, 30] {
        let gate = Barrier::new(count);
        let one = |i: usize| {
            let db = open(&file);
            gate.wait();
            let from = Instant::now();
            let fine = rename(&db, i % 3, i, "Crowd");
            (ms(from), fine)
        };
        let all: Vec<(f64, bool)> = thread::scope(|s| {
            let one = &one;
            let own: Vec<_> = (0..count).map(|i| s.spawn(move || one(i))).collect();
            own.into_iter().map(|t| t.join().unwrap()).collect()
        });
        let lost = all.iter().filter(|(_, fine)| !fine).count();
        let times = middle(all.iter().map(|(time, _)| *time).collect());
        say(
            &format!("{count} programs change one at the same moment"),
            format!("{times}, {lost} lost"),
        );
    }
}

/// Writes a new file and puts it in the place of the old one, so nobody ever reads half of it.
fn replace(file: &Path, new: &Path, text: &str) {
    let mut to = fs::File::create(new).unwrap();
    to.write_all(text.as_bytes()).unwrap();
    to.sync_all().unwrap();
    drop(to);
    // On Windows this fails for a moment while another program reads the old one.
    for _ in 0..200 {
        if fs::rename(new, file).is_ok() {
            return;
        }
        thread::sleep(Duration::from_millis(2));
    }
}
fn json(dir: &Path, teams: &[Vec<Value>]) {
    let file = |p: usize| dir.join(format!("p{p}.json"));
    for (p, team) in teams.iter().enumerate() {
        fs::write(file(p), serde_json::to_string(team).unwrap()).unwrap();
    }
    let team = |p: usize| -> Vec<Value> {
        serde_json::from_str(&fs::read_to_string(file(p)).unwrap()).unwrap()
    };
    println!("\nOne JSON file for each project: {:.1} MB in {} files", size(dir).1, size(dir).0);
    say("read one team", again(100, |i| assert_eq!(team(i).len(), MEMBERS)));
    say("count the members of all projects", again(5, |_| (0..PROJECTS).for_each(|p| _ = team(p))));
    let change = |i: usize| {
        let mut all = team(i);
        all[3]["name"] = "New".into();
        replace(&file(i), &dir.join("new"), &serde_json::to_string(&all).unwrap());
    };
    say("change one member", again(60, change));
    // Each one reads the whole team, changes its member and writes the whole team.
    const CROWD: usize = 20;
    let gate = Barrier::new(CROWD);
    thread::scope(|s| {
        for i in 0..CROWD {
            let (gate, file, dir) = (&gate, &file, &dir);
            s.spawn(move || {
                gate.wait();
                let read = || serde_json::from_str(&fs::read_to_string(file(0)).ok()?).ok();
                let mut all: Vec<Value> = std::iter::repeat_with(read).flatten().next().unwrap();
                all[i]["name"] = "Changed".into();
                replace(
                    &file(0),
                    &dir.join(format!("new{i}")),
                    &serde_json::to_string(&all).unwrap(),
                );
            });
        }
    });
    let kept = team(0).iter().filter(|m| m["name"] == "Changed").count();
    say(
        "20 programs change one at the same moment",
        format!("{} of 20 changes are lost", CROWD - kept),
    );
}

fn markdown(dir: &Path, teams: &[Vec<Value>]) {
    let folder = |p: usize| dir.join(format!("p{p}"));
    for (p, team) in teams.iter().enumerate() {
        fs::create_dir_all(folder(p)).unwrap();
        for (i, member) in team.iter().enumerate() {
            let mut text = String::from("---\n");
            for (key, value) in
                member.as_object().unwrap().iter().filter(|(key, _)| *key != "prompt")
            {
                text += &format!("{key}: {value}\n");
            }
            text += &format!("---\n\n{}\n", member["prompt"].as_str().unwrap());
            fs::write(folder(p).join(format!("{}.md", id(i))), text).unwrap();
        }
    }
    let member = |text: String| {
        let (head, prompt) = text.trim_start_matches("---\n").split_once("---\n").unwrap();
        let line = |l: &str| l.split_once(": ").map(|(k, v)| (k.to_owned(), read(v.to_owned())));
        let mut all: serde_json::Map<_, _> = head.lines().filter_map(line).collect();
        all.insert("prompt".into(), prompt.trim().into());
        Value::Object(all)
    };
    let team = |p: usize| -> Vec<Value> {
        let files = fs::read_dir(folder(p)).unwrap().flatten();
        files.map(|e| member(fs::read_to_string(e.path()).unwrap())).collect()
    };
    println!("\nOne Markdown file for each member: {:.1} MB in {} files", size(dir).1, size(dir).0);
    say("read one team", again(100, |i| assert_eq!(team(i).len(), MEMBERS)));
    let count = |_| {
        (0..PROJECTS).for_each(|p| assert_eq!(fs::read_dir(folder(p)).unwrap().count(), MEMBERS))
    };
    say("count the members of all projects", again(10, count));
}

pub fn run(root: &Path) {
    println!("The team: {PROJECTS} projects with {MEMBERS} members each");
    let mut dice = Dice(5);
    let mut team = || (0..MEMBERS).map(|i| member(&mut dice, i)).collect();
    let teams: Vec<Vec<Value>> = (0..PROJECTS).map(|_| team()).collect();
    for (name, act) in
        [("table", table as fn(&Path, &[Vec<Value>])), ("json", json), ("markdown", markdown)]
    {
        let dir = root.join(name);
        fs::create_dir_all(&dir).unwrap();
        act(&dir, &teams);
    }
}
