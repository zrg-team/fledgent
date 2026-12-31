//! What vectors would cost beside the words: one row of 384 small numbers for each note, in a plain table or in
//! sqlite-vec. A model is not part of it, see `evals/memory-search/vectors.py`.
use crate::{
    again,
    made::{Dice, Words},
    ms, say, size, MEMBERS, PROJECTS,
};
use rayon::prelude::*;
use rusqlite::{
    auto_extension::{register_auto_extension, RawAutoExtension},
    params, Connection,
};
use std::{fs, path::Path, time::Instant};

/// Each project has 200 notes of its own and 10 for each member.
const NOTES: usize = 200 + MEMBERS * 10;

#[derive(Clone, Copy, PartialEq)]
enum Way {
    Words,
    Table,
    Extension,
}
impl Way {
    fn name(self) -> &'static str {
        match self {
            Way::Words => "words alone",
            Way::Table => "words, and vectors in a plain table",
            Way::Extension => "words, and vectors in sqlite-vec",
        }
    }
    fn table(self) -> &'static str {
        match self {
            Way::Words => "",
            Way::Table => "CREATE TABLE meaning(note INTEGER PRIMARY KEY, numbers BLOB NOT NULL)",
            Way::Extension => {
                "CREATE VIRTUAL TABLE meaning USING vec0(
                     note INTEGER PRIMARY KEY, owner TEXT, numbers int8[384]
                 )"
            }
        }
    }
}
/// One byte for each number is as good as four, see the README.
fn small(vector: &[f32]) -> Vec<u8> {
    vector.iter().map(|x| (x * 127. / 0.25).round().clamp(-127., 127.) as i8 as u8).collect()
}
fn near(a: &[u8], b: &[u8]) -> i32 {
    a.iter().zip(b).map(|(x, y)| i32::from(*x as i8 as i16 * *y as i8 as i16)).sum()
}
/// Whose the note is: one of the project has nobody's name.
fn owner(i: usize) -> String {
    i.checked_sub(200).map_or(String::new(), |i| format!("m{}", i / 10))
}
fn fill(file: &Path, way: Way, seed: usize, count: usize, words: Option<&Words>) {
    let mut db = Connection::open(file).unwrap();
    db.execute_batch(
        "PRAGMA synchronous = OFF;
         CREATE TABLE note(id INTEGER PRIMARY KEY, owner TEXT NOT NULL, name TEXT);
         CREATE VIRTUAL TABLE words USING fts5(
             title, body, content = '', contentless_delete = 1,
             tokenize = 'porter unicode61 remove_diacritics 2'
         );",
    )
    .unwrap();
    db.execute_batch(way.table()).unwrap();
    let all = db.transaction().unwrap();
    for i in 0..count {
        let mut dice = Dice(1 + (seed * 1_000_003 + i) as u64 * 7_919);
        let id = i as i64 + 1;
        let own = if words.is_some() { owner(i) } else { String::new() };
        let sql = "INSERT INTO note VALUES (?, ?, ?)";
        all.prepare_cached(sql).unwrap().execute(params![id, own, format!("n{i}")]).unwrap();
        if let Some(words) = words {
            let sql = "INSERT INTO words(rowid, title, body) VALUES (?, ?, ?)";
            let text = params![id, words.text(&mut dice, 5), words.text(&mut dice, 60)];
            all.prepare_cached(sql).unwrap().execute(text).unwrap();
        }
        let numbers = small(&dice.vector());
        match way {
            Way::Words => 0,
            Way::Table => {
                let sql = "INSERT INTO meaning VALUES (?, ?)";
                all.prepare_cached(sql).unwrap().execute(params![id, numbers]).unwrap()
            }
            Way::Extension => {
                let sql = "INSERT INTO meaning(note, owner, numbers) VALUES (?, ?, vec_int8(?))";
                all.prepare_cached(sql).unwrap().execute(params![id, own, numbers]).unwrap()
            }
        };
    }
    all.commit().unwrap();
}
/// The best twelve among the notes of the project and those of one member.
fn find(db: &Connection, way: Way, vector: &[f32]) -> usize {
    let asked = small(vector);
    let mut best: Vec<(i64, i64)> = vec![];
    match way {
        Way::Words => {
            let sql = "SELECT n.id FROM words JOIN note n ON n.id = words.rowid
                       WHERE words MATCH '\"relea\"* OR \"deplo\"* OR \"map\"*' AND n.owner IN ('', 'm42')
                       ORDER BY bm25(words, 3, 1) LIMIT 12";
            let mut ask = db.prepare_cached(sql).unwrap();
            return ask.query_map([], |r| r.get::<_, i64>(0)).unwrap().count();
        }
        Way::Table => {
            let sql = "SELECT m.note, m.numbers FROM note n JOIN meaning m ON m.note = n.id
                       WHERE n.owner IN ('', 'm42')";
            let mut ask = db.prepare_cached(sql).unwrap();
            let mut rows = ask.query([]).unwrap();
            while let Some(row) = rows.next().unwrap() {
                let score = near(row.get_ref(1).unwrap().as_blob().unwrap(), &asked);
                best.push((-i64::from(score), row.get(0).unwrap()));
            }
        }
        Way::Extension => {
            for own in ["", "m42"] {
                let sql = "SELECT note, distance FROM meaning
                           WHERE numbers MATCH vec_int8(?) AND k = 12 AND owner = ?";
                let mut ask = db.prepare_cached(sql).unwrap();
                let far = |r: &rusqlite::Row| Ok(((r.get::<_, f64>(1)? * 1000.) as i64, r.get(0)?));
                best.extend(ask.query_map(params![asked, own], far).unwrap().map(Result::unwrap));
            }
        }
    }
    best.sort_unstable();
    best.truncate(12);
    best.len()
}

pub fn run(root: &Path) {
    // SAFETY: this is how the package says that it is added to every connection.
    let init = unsafe {
        std::mem::transmute::<*const (), RawAutoExtension>(
            sqlite_vec::sqlite3_vec_init as *const (),
        )
    };
    unsafe { register_auto_extension(init) }.expect("sqlite-vec");
    println!(
        "\nVectors: {PROJECTS} projects with {NOTES} notes each, and one that has far too many"
    );
    let words = Words::new();
    let mut dice = Dice(77);
    let asks: Vec<Vec<f32>> = (0..60).map(|_| dice.vector()).collect();
    for way in [Way::Words, Way::Table, Way::Extension] {
        let dir = root.join(format!("way{}", way as u8));
        fs::create_dir_all(&dir).unwrap();
        let from = Instant::now();
        let file = |p: usize| dir.join(format!("p{p}.db"));
        (0..PROJECTS).into_par_iter().for_each(|p| fill(&file(p), way, p, NOTES, Some(&words)));
        say(way.name(), format!("{:.0} MB, made in {:.1} s", size(&dir).1, ms(from) / 1000.));
        let db = Connection::open(file(17)).unwrap();
        say("  a search in one project", again(60, |i| assert_eq!(find(&db, way, &asks[i]), 12)));
        let every = |i: usize| {
            (0..PROJECTS).into_par_iter().for_each(|p| {
                find(&Connection::open(file(p)).unwrap(), way, &asks[i]);
            });
        };
        say("  a search in all projects at once", again(10, every));
        if way != Way::Words {
            let big = root.join(format!("big{}.db", way as u8));
            fill(&big, way, 1, 50_000, None);
            let db = Connection::open(&big).unwrap();
            say(
                "  a search in one project with 50,000 notes",
                again(10, |i| _ = find(&db, way, &asks[i])),
            );
        }
    }
}
