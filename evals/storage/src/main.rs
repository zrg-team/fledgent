//! Where should Fledgent keep what a team has? Three ways for the members, three for the index of their
//! notes, and what vectors would cost beside the words. Everything in it is made up.
//!
//!     npm run eval storage                  all of it
//!     npm run eval storage -- team          only the members
mod index;
mod made;
mod team;
mod vectors;

use std::{fs, path::Path, time::Instant};

pub const PROJECTS: usize = 100;
pub const MEMBERS: usize = 100;

pub fn ms(from: Instant) -> f64 {
    from.elapsed().as_secs_f64() * 1000.
}
/// The one in the middle and the slowest.
pub fn middle(mut times: Vec<f64>) -> String {
    times.sort_by(f64::total_cmp);
    format!("{:.2} ms, slowest {:.1} ms", times[times.len() / 2], times[times.len() - 1])
}
/// Does something so many times, and says how long one took.
pub fn again(count: usize, mut act: impl FnMut(usize)) -> String {
    let one = |i| {
        let from = Instant::now();
        act(i);
        ms(from)
    };
    middle((0..count).map(one).collect())
}
pub fn say(what: &str, result: impl std::fmt::Display) {
    println!("  {what:52} {result}");
}
/// How many files a folder has, and how many MB they are.
pub fn size(dir: &Path) -> (usize, f64) {
    let mut all = (0, 0.);
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        let own = match path.is_dir() {
            true => size(&path),
            false => (1, entry.metadata().map_or(0., |m| m.len() as f64 / 1048576.)),
        };
        all = (all.0 + own.0, all.1 + own.1);
    }
    all
}

fn main() {
    let which: Vec<String> = std::env::args().skip(1).collect();
    let wants = |name: &str| which.is_empty() || which.iter().any(|w| w == name);
    rayon::ThreadPoolBuilder::new().num_threads(8).build_global().expect("threads");
    let root = std::env::temp_dir().join(format!("fledgent-storage-{}", std::process::id()));
    fs::create_dir_all(&root).expect("a folder for it");
    if wants("team") {
        team::run(&root.join("team"));
    }
    if wants("index") {
        index::run(&root.join("index"));
    }
    if wants("vectors") {
        vectors::run(&root.join("vectors"));
    }
    let _ = fs::remove_dir_all(&root);
}
