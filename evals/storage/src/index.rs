//! One index for all projects, one for each project, or one for each member. A note is a file first, and the
//! index only a copy that catches up. 100 projects with 200 notes of their own, and 10 for each member.
use crate::{
    again,
    made::{Dice, Words},
    middle, ms, say, size, MEMBERS, PROJECTS,
};
use rayon::prelude::*;
use rusqlite::{params, Connection, TransactionBehavior};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::Barrier,
    thread,
    time::{Duration, Instant, UNIX_EPOCH},
};

const SHARED: usize = 200;
const OWN: usize = 10;
const TABLES: &str = "
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = OFF;
    CREATE TABLE IF NOT EXISTS note(
        id INTEGER PRIMARY KEY, project TEXT, owner TEXT, path TEXT UNIQUE, at INTEGER, size INTEGER
    );
    CREATE VIRTUAL TABLE IF NOT EXISTS words USING fts5(
        title, body, project, content = '', contentless_delete = 1,
        tokenize = 'porter unicode61 remove_diacritics 2'
    );";

#[derive(Clone)]
struct Note {
    path: PathBuf,
    /// Nobody's own are the ones of the project.
    owner: String,
    at: i64,
    size: i64,
}
fn open(file: &Path) -> Connection {
    let db = Connection::open(file).expect("the index");
    db.busy_timeout(Duration::from_secs(5)).expect("a time to wait");
    db.execute_batch(TABLES).expect("tables");
    db
}
/// All notes of a project with their texts, as they would lie on the disk.
fn made(root: &Path, p: usize, words: &Words) -> Vec<(Note, String)> {
    let mut dice = Dice(7 + p as u64 * 977);
    let mut all = vec![];
    let own = root.join(format!("p{p}"));
    let members = (0..MEMBERS).map(|m| (own.join(format!("members/m{m}")), format!("m{m}"), OWN));
    for (dir, owner, count) in std::iter::once((own.clone(), String::new(), SHARED)).chain(members)
    {
        for i in 0..count {
            let (title, body) = (words.text(&mut dice, 5), words.text(&mut dice, 60));
            let text = format!("---\nname: n{i}\ndescription: \"{title}\"\n---\n\n{body}\n");
            let size = text.len() as i64;
            let path = dir.join(format!("n{i}.md"));
            all.push((Note { path, owner: owner.clone(), at: 0, size }, text));
        }
    }
    all
}
/// The names, times and sizes come with the listing of a folder. No file is opened for them.
fn list(dir: &Path) -> Vec<Note> {
    let mut all = vec![];
    let mut look = |dir: &Path, owner: &str| {
        for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
            if entry.path().extension().is_some_and(|end| end == "md") {
                let about = entry.metadata().unwrap();
                let at = about.modified().unwrap().duration_since(UNIX_EPOCH).unwrap();
                let (at, size) = (at.as_millis() as i64, about.len() as i64);
                all.push(Note { path: entry.path(), owner: owner.into(), at, size });
            }
        }
    };
    look(dir, "");
    for entry in fs::read_dir(dir.join("members")).into_iter().flatten().flatten() {
        look(&entry.path(), &entry.file_name().to_string_lossy());
    }
    all
}
/// Reads what is new or was changed. Answers with how many that were, or nothing when another program
/// writes at this moment: then the next search does it.
fn catch_up(
    db: &mut Connection,
    project: &str,
    notes: &[Note],
    read: impl Fn(&Note) -> String + Sync,
) -> Option<usize> {
    let all = db.transaction_with_behavior(TransactionBehavior::Immediate).ok()?;
    let known: HashMap<String, (i64, i64, i64)> = {
        let mut ask =
            all.prepare_cached("SELECT path, id, at, size FROM note WHERE project = ?").unwrap();
        let rows = ask.query_map([project], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?, r.get(3)?))));
        rows.unwrap().flatten().collect()
    };
    let old = |n: &&Note| known.get(&*n.path.to_string_lossy());
    let new: Vec<&Note> =
        notes.iter().filter(|n| old(n).is_none_or(|k| (k.1, k.2) != (n.at, n.size))).collect();
    let texts: Vec<String> = new.par_iter().map(|n| read(n)).collect();
    for (note, text) in new.iter().zip(&texts) {
        if let Some((id, ..)) = old(note) {
            all.execute("DELETE FROM words WHERE rowid = ?", [id]).unwrap();
            all.execute("DELETE FROM note WHERE id = ?", [id]).unwrap();
        }
        let title = text.lines().find_map(|l| l.strip_prefix("description: ")).unwrap_or_default();
        let body = text.splitn(3, "---").nth(2).unwrap_or_default();
        let own = params![project, note.owner, note.path.to_string_lossy(), note.at, note.size];
        let sql = "INSERT INTO note(project, owner, path, at, size) VALUES (?, ?, ?, ?, ?)";
        all.prepare_cached(sql).unwrap().execute(own).unwrap();
        let sql = "INSERT INTO words(rowid, title, body, project) VALUES (?, ?, ?, ?)";
        let own = params![all.last_insert_rowid(), title, body, project];
        all.prepare_cached(sql).unwrap().execute(own).unwrap();
    }
    all.commit().ok().map(|()| new.len())
}
/// The best twelve among the notes of the project and those of one member.
fn find(db: &Connection, project: &str, text: &str, every: bool) -> Vec<String> {
    let any: Vec<String> = text.split(' ').map(|w| format!("\"{w}\"*")).collect();
    let only = if every { format!("project : \"{project}\" AND ") } else { String::new() };
    let wanted = format!("{only}{{title body}} : ({})", any.join(" OR "));
    let sql = "SELECT n.path FROM words JOIN note n ON n.id = words.rowid
               WHERE words MATCH ?1 AND n.project = ?2 AND n.owner IN ('', 'm42')
               ORDER BY bm25(words, 3, 1, 0) LIMIT 12";
    let mut ask = db.prepare_cached(sql).unwrap();
    let rows = ask.query_map(params![wanted, project], |r| r.get(0)).unwrap();
    rows.flatten().collect()
}

fn from_disk(note: &Note) -> String {
    fs::read_to_string(&note.path).unwrap_or_default()
}
fn name(p: usize) -> String {
    format!("p{p}")
}

pub fn run(root: &Path) {
    let words = Words::new();
    let notes = root.join("notes");
    // Only the project that is looked at has real files. For the others it is the size that counts.
    let all: Vec<(Vec<Note>, HashMap<PathBuf, String>)> = (0..PROJECTS)
        .into_par_iter()
        .map(|p| {
            let all = made(&notes, p, &words);
            let texts = all.iter().map(|(n, text)| (n.path.clone(), text.clone())).collect();
            (all.into_iter().map(|(n, _)| n).collect(), texts)
        })
        .collect();
    let dir = notes.join("p17");
    for (path, text) in &all[17].1 {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }
    let count: usize = all.iter().map(|(n, _)| n.len()).sum();
    println!("\nThe index: {count} notes in {PROJECTS} projects");
    let mut dice = Dice(99);
    let asks: Vec<String> = (0..60).map(|_| words.text(&mut dice, 4)).collect();
    let fill = |file: &Path, p: usize, notes: &[Note]| {
        catch_up(&mut open(file), &name(p), notes, |n| all[p].1[&n.path].clone());
    };

    let one = root.join("one");
    fs::create_dir_all(&one).unwrap();
    let from = Instant::now();
    (0..PROJECTS).for_each(|p| fill(&one.join("all.db"), p, &all[p].0));
    say("one for everything", format!("{:.0} MB, made in {:.1} s", size(&one).1, ms(from) / 1000.));
    let db = open(&one.join("all.db"));
    say("  a search in one project", again(60, |i| _ = find(&db, "p17", &asks[i], true)));
    drop(db);

    let each = root.join("project");
    fs::create_dir_all(&each).unwrap();
    let from = Instant::now();
    (0..PROJECTS).into_par_iter().for_each(|p| fill(&each.join(name(p) + ".db"), p, &all[p].0));
    let (files, mb) = size(&each);
    let made = ms(from) / 1000.;
    say("one for each project", format!("{mb:.0} MB in {files} files, made in {made:.1} s"));
    let file = each.join("p17.db");
    let db = open(&file);
    say("  a search in one project", again(60, |i| _ = find(&db, "p17", &asks[i], false)));
    let start = |i: usize| {
        let mut db = open(&file);
        catch_up(&mut db, "p17", &list(&dir), from_disk);
        find(&db, "p17", &asks[i], false);
    };
    start(0);
    say("  open it, look for new notes, and search", again(20, start));

    // Many members write a note and search at the same moment. The file comes first, so none can get lost.
    let count = 40;
    let gate = Barrier::new(count);
    let one = |i: usize| {
        let mut db = Connection::open(&file).unwrap();
        db.busy_timeout(Duration::ZERO).unwrap();
        gate.wait();
        let step = |k: usize| {
            let from = Instant::now();
            let text = format!("---\ndescription: \"{}\"\n---\n{}\n", asks[i], asks[k]);
            fs::write(dir.join(format!("members/m{i}/new{k}.md")), text).unwrap();
            catch_up(&mut db, "p17", &list(&dir), from_disk);
            find(&db, "p17", &asks[k], false);
            ms(from)
        };
        (0..3).map(step).collect::<Vec<_>>()
    };
    let times: Vec<f64> = thread::scope(|s| {
        let one = &one;
        let own: Vec<_> = (0..count).map(|i| s.spawn(move || one(i))).collect();
        own.into_iter().flat_map(|t| t.join().unwrap()).collect()
    });
    say(&format!("  {count} members write a note and search at once"), middle(times));
    let mut db = open(&file);
    catch_up(&mut db, "p17", &list(&dir), from_disk);
    let sql = "SELECT count(*) FROM note WHERE path LIKE '%new%'";
    let there: i64 = db.query_row(sql, [], |r| r.get(0)).unwrap();
    say("  of their notes, the index then has", format!("{there} of {}", count * 3));

    const PART: usize = 4;
    let member = root.join("member");
    let from = Instant::now();
    (0..PART).for_each(|p| {
        let dir = member.join(name(p));
        fs::create_dir_all(&dir).unwrap();
        let owners = std::iter::once(String::new()).chain((0..MEMBERS).map(|m| format!("m{m}")));
        for owner in owners {
            let mine: Vec<Note> = all[p].0.iter().filter(|n| n.owner == owner).cloned().collect();
            fill(&dir.join(format!("i{owner}.db")), p, &mine);
        }
    });
    let ((files, mb), share) = (size(&member), PROJECTS / PART);
    let made = ms(from) / 1000. * share as f64;
    let what = format!("one for each member ({PART} projects, times {share})");
    say(
        &what,
        format!("{:.0} MB in {} files, made in {made:.0} s", mb * share as f64, files * share),
    );
}
