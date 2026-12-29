//! The files of the projects, by their names. A list is made when somebody looks for something, and
//! again in the background while they go on. Until the first one is there, the answer says so.
use crate::fit::{best, settle, Fit, Query, Side};
use fledgent_js::words::Marks;
use fledgent_scan::results::changed_kind;
use ignore::{WalkBuilder, WalkState};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{mpsc::channel, Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

/// More files than this are not from one project.
const MOST: usize = 300_000;
/// A list is made again when it is older, so a new file is found a moment later.
const FRESH: Duration = Duration::from_secs(3);
/// So long an answer waits for the first list. A small project is ready by then.
const PATIENCE: Duration = Duration::from_millis(60);
/// Packages and what programs keep for themselves. Most projects name them in `.gitignore` as well.
const SKIPPED: [&str; 5] =
    ["node_modules", "bower_components", "__pycache__", "site-packages", "venv"];

#[derive(Deserialize, Clone)]
pub struct Root {
    /// The ID of the project.
    pub id: String,
    pub path: PathBuf,
}
#[derive(Deserialize)]
pub struct Ask {
    pub text: String,
    pub roots: Vec<Root>,
    pub count: usize,
}
pub struct Entry {
    /// Below the project, with `/` on every system.
    pub path: Box<str>,
    /// Where its name starts.
    name: u32,
    pub size: u64,
    /// When it was changed, in milliseconds.
    pub at: u64,
}
impl Entry {
    pub fn name(&self) -> &str {
        &self.path[self.name as usize..]
    }
    pub fn end(&self) -> &str {
        self.name().rsplit_once('.').map_or("", |x| x.1)
    }
}
/// One file as the page shows it.
#[derive(Serialize)]
pub struct Shown {
    /// The ID of its project.
    pub project: String,
    pub path: String,
    pub kind: &'static str,
    pub size: u64,
    pub at: u64,
    pub score: f32,
    /// Only with a typo.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub loose: bool,
    pub marks: Marks,
}
impl Shown {
    pub fn new(root: &Root, x: &Entry, Fit { score, loose, .. }: Fit, marks: Marks) -> Self {
        let kind = changed_kind(x.name()).unwrap_or("file");
        let (project, path) = (root.id.clone(), x.path.to_string());
        Shown { project, path, kind, size: x.size, at: x.at, score, loose, marks }
    }
}
#[derive(Serialize)]
pub struct Found {
    list: Vec<Item>,
    /// How many there are in all.
    total: usize,
    /// Not every project has its list yet, so there can be more in a moment.
    reading: bool,
}
#[derive(Serialize)]
struct Item {
    #[serde(flatten)]
    file: Shown,
    /// How many others have the same name except for a number, like the pictures of a film.
    like: usize,
}

type List = Arc<Vec<Entry>>;
#[derive(Default)]
struct Folder {
    list: Option<List>,
    /// When the last list was ready.
    done: Option<Instant>,
    walking: bool,
}
/// The lists of all projects that somebody has looked into.
#[derive(Default, Clone)]
pub struct Files(Arc<Mutex<HashMap<PathBuf, Folder>>>);
impl Files {
    /// What is known of these projects, and whether some are read for the first time right now.
    pub fn of(&self, roots: &[Root]) -> (Vec<(Root, List)>, bool) {
        let (send, ready) = channel();
        let mut waits = 0;
        for root in roots {
            let mut all = self.0.lock().unwrap();
            let folder = all.entry(root.path.clone()).or_default();
            waits += usize::from(folder.list.is_none());
            if folder.walking || folder.done.is_some_and(|at| at.elapsed() < FRESH) {
                continue;
            }
            folder.walking = true;
            let (own, path, send) = (self.clone(), root.path.clone(), send.clone());
            thread::spawn(move || {
                let list = Arc::new(walk(&path));
                let mut all = own.0.lock().unwrap();
                let folder = all.entry(path).or_default();
                (folder.list, folder.done, folder.walking) =
                    (Some(list), Some(Instant::now()), false);
                let _ = send.send(());
            });
        }
        let end = Instant::now() + PATIENCE;
        let known = || {
            let all = self.0.lock().unwrap();
            let one = |r: &Root| Some((r.clone(), all.get(&r.path)?.list.clone()?));
            roots.iter().filter_map(one).collect::<Vec<_>>()
        };
        let mut lists = known();
        while waits > 0 && lists.len() < roots.len() {
            let left = end.saturating_duration_since(Instant::now());
            // Somebody else can have started it, and then nothing is sent here.
            let some = ready.recv_timeout(left.min(Duration::from_millis(10)));
            lists = known();
            if some.is_err() && left.is_zero() {
                break;
            }
        }
        let reading = lists.len() < roots.len();
        (lists, reading)
    }
    pub fn find(&self, q: &Ask) -> Found {
        let (lists, reading) = self.of(&q.roots);
        let Some(query) = Query::new(&q.text) else { return newest(&lists, q.count, reading) };
        let now = now();
        // Where each hit is: its project, and its place in the list of that one.
        let mut places: Vec<(usize, u32)> = vec![];
        let mut all: Vec<Fit> = vec![];
        for (n, (_, list)) in lists.iter().enumerate() {
            for x in fits(&query, list, now) {
                all.push(Fit { at: places.len() as u32, ..x });
                places.push((n, x.at));
            }
        }
        settle(&mut all);
        let total = all.len();
        let entry = |i: u32| &lists[places[i as usize].0].1[places[i as usize].1 as usize];
        let near = |i: u32| (entry(i).path.len(), &entry(i).path);
        // Some can take one place together, so more than needed are looked at.
        let order = best(all, total.min(2000), near).into_iter();
        let items = order.map(|x| (&lists[places[x.at as usize].0].0, entry(x.at), x));
        let marks = |x: &Entry| query.marks(&x.path, true);
        Found { list: together(items, q.count, marks), total, reading }
    }
}
/// Nobody has typed a word yet, so these are the files that were changed last.
fn newest(lists: &[(Root, List)], count: usize, reading: bool) -> Found {
    let none = Fit { at: 0, score: 0.0, loose: false };
    let every = lists.iter().flat_map(|(root, list)| list.iter().map(move |x| (root, x, none)));
    let mut all: Vec<(&Root, &Entry, Fit)> = every.collect();
    let (total, some) = (all.len(), count * 40);
    if count > 0 && total > some {
        all.select_nth_unstable_by_key(some, |x| std::cmp::Reverse(x.1.at));
        all.truncate(some);
    }
    all.sort_by_key(|x| std::cmp::Reverse(x.1.at));
    Found { list: together(all.into_iter(), count, |_| vec![]), total, reading }
}
/// The first ones. Those that only differ by a number take one place.
fn together<'a>(
    all: impl Iterator<Item = (&'a Root, &'a Entry, Fit)>,
    count: usize,
    marks: impl Fn(&Entry) -> Marks,
) -> Vec<Item> {
    let (mut names, mut list): (Vec<String>, Vec<Item>) = (vec![], vec![]);
    for (root, x, fit) in all {
        let own = format!("{} {}", root.id, unnumbered(&x.path));
        if let Some(same) = names.iter().position(|n| *n == own) {
            list[same].like += 1;
        } else if list.len() < count {
            names.push(own);
            list.push(Item { file: Shown::new(root, x, fit, marks(x)), like: 0 });
        }
    }
    list
}
/// A path with one sign for each number in its name.
fn unnumbered(path: &str) -> String {
    let name = path.rfind('/').map_or(0, |i| i + 1);
    let mut out = path[..name].to_owned();
    for c in path[name..].chars() {
        match c.is_ascii_digit() {
            true if out.ends_with('#') => {}
            true => out.push('#'),
            false => out.push(c),
        }
    }
    out
}
pub fn now() -> u64 {
    UNIX_EPOCH.elapsed().map_or(0, |d| d.as_millis() as u64)
}
/// What was changed today is more likely meant than what was not touched for years.
pub fn recent(at: u64, now: u64) -> f32 {
    match now.saturating_sub(at) / 3_600_000 {
        0..=1 => 0.06,
        2..=24 => 0.05,
        25..=168 => 0.035,
        169..=720 => 0.015,
        _ => 0.0,
    }
}
fn fits(query: &Query, list: &[Entry], now: u64) -> Vec<Fit> {
    let sides = [
        Side::new(list.iter().map(|x| x.name()), 1.0, true),
        Side::new(list.iter().map(|x| &*x.path), 0.8, true),
    ];
    let mut fits = query.fits(&sides);
    for Fit { at, score, .. } in &mut fits {
        let x = &list[*at as usize];
        *score += recent(x.at, now);
        // Pictures and data come in hundreds. Whoever wants one says so.
        let many = matches!(changed_kind(x.name()), Some("picture" | "sound" | "model"));
        if (many || x.end() == "json") && !query.says(&x.end().to_lowercase()) {
            *score -= 0.06;
        }
    }
    fits
}

/// All files that belong to the project itself, in the order of their paths. What is hidden or named
/// in `.gitignore` is left out.
fn walk(root: &Path) -> Vec<Entry> {
    let cores = thread::available_parallelism().map_or(4, |n| n.get());
    let walk = WalkBuilder::new(root)
        // Also in a folder without Git.
        .require_git(false)
        .follow_links(false)
        .threads((cores / 2).clamp(1, 8))
        .filter_entry(|e| {
            let name = e.file_name().to_str().unwrap_or_default();
            let folder = e.file_type().is_some_and(|t| t.is_dir());
            // Cargo marks its folder this way.
            let built = || name == "target" && e.path().join("CACHEDIR.TAG").exists();
            e.depth() == 0 || !(folder && (SKIPPED.contains(&name) || built()))
        })
        .build_parallel();
    let (send, found) = channel::<Vec<Entry>>();
    struct Own {
        list: Vec<Entry>,
        send: std::sync::mpsc::Sender<Vec<Entry>>,
    }
    impl Drop for Own {
        fn drop(&mut self) {
            let _ = self.send.send(std::mem::take(&mut self.list));
        }
    }
    let count = std::sync::atomic::AtomicUsize::new(0);
    walk.run(|| {
        let mut own = Own { list: vec![], send: send.clone() };
        let count = &count;
        Box::new(move |e| {
            let Ok(e) = e else { return WalkState::Continue };
            if !e.file_type().is_some_and(|t| t.is_file()) {
                return WalkState::Continue;
            }
            let Some(x) = entry(root, &e) else { return WalkState::Continue };
            own.list.push(x);
            match count.fetch_add(1, std::sync::atomic::Ordering::Relaxed) < MOST {
                true => WalkState::Continue,
                false => WalkState::Quit,
            }
        })
    });
    drop(send);
    let mut all: Vec<Entry> = found.iter().flatten().collect();
    all.sort_unstable_by(|a, b| a.path.cmp(&b.path));
    all
}
fn entry(root: &Path, e: &ignore::DirEntry) -> Option<Entry> {
    let is = e.metadata().ok()?;
    let short = e.path().strip_prefix(root).ok()?.to_str()?;
    let path = if cfg!(windows) { short.replace('\\', "/") } else { short.to_owned() };
    let since = |t: SystemTime| t.duration_since(UNIX_EPOCH).ok();
    let at = is.modified().ok().and_then(since).map_or(0, |d| d.as_millis() as u64);
    let name = path.rfind('/').map_or(0, |i| i + 1) as u32;
    Some(Entry { path: path.into(), name, size: is.len(), at })
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use std::fs;
    /// A project that is gone after the test.
    pub struct Desk(pub PathBuf);
    impl Desk {
        pub fn new(name: &str, files: &[(&str, &str)]) -> Self {
            let own = format!("fledgent-find-{}-{name}", std::process::id());
            let dir = std::env::temp_dir().join(own);
            let _ = fs::remove_dir_all(&dir);
            for (file, text) in files {
                let file = dir.join(file);
                fs::create_dir_all(file.parent().unwrap()).unwrap();
                fs::write(file, text).unwrap();
            }
            Desk(dir)
        }
        pub fn roots(&self) -> Vec<Root> {
            vec![Root { id: "p".into(), path: self.0.clone() }]
        }
        pub fn ready(&self, files: &Files) {
            while files.of(&self.roots()).1 {}
        }
    }
    impl Drop for Desk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    fn paths(files: &Files, desk: &Desk, text: &str) -> Vec<String> {
        desk.ready(files);
        let found = files.find(&Ask { text: text.into(), roots: desk.roots(), count: 9 });
        found.list.into_iter().map(|x| x.file.path).collect()
    }
    #[test]
    fn only_files_of_the_project_itself_are_found() {
        let desk = Desk::new(
            "own",
            &[
                (".gitignore", "out/\n"),
                (".env", "KEY"),
                ("src/app.ts", ""),
                ("src/deep/app.test.ts", ""),
                ("out/app.js", ""),
                ("node_modules/app/app.js", ""),
                ("target/CACHEDIR.TAG", ""),
                ("target/app.exe", ""),
                ("kit/target/app.md", ""),
            ],
        );
        let files = Files::default();
        assert_eq!(
            paths(&files, &desk, "app"),
            ["src/app.ts", "kit/target/app.md", "src/deep/app.test.ts"]
        );
        assert!(paths(&files, &desk, "env").is_empty());
    }
    #[test]
    fn the_name_counts_more_than_the_folder() {
        let desk = Desk::new(
            "name",
            &[
                ("search/readme.md", ""),
                ("search/other.ts", ""),
                ("app/Search.tsx", ""),
                ("lang/vi/search.ts", ""),
                ("lang/en/search.ts", ""),
            ],
        );
        let files = Files::default();
        assert_eq!(paths(&files, &desk, "search.tsx")[0], "app/Search.tsx");
        assert_eq!(paths(&files, &desk, "vi search")[0], "lang/vi/search.ts");
        assert_eq!(paths(&files, &desk, r"en\search"), ["lang/en/search.ts"]);
        assert_eq!(paths(&files, &desk, "search").len(), 5);
        assert_eq!(paths(&files, &desk, "search other"), ["search/other.ts"]);
    }
    #[test]
    fn files_that_differ_by_a_number_take_one_place() {
        let pictures: Vec<String> = (0..30).map(|i| format!("art/walk-{i:03}.png")).collect();
        let mut all: Vec<(&str, &str)> = pictures.iter().map(|p| (&**p, "")).collect();
        all.push(("src/walk.ts", ""));
        let (desk, files) = (Desk::new("like", &all), Files::default());
        desk.ready(&files);
        let ask = |text: &str| Ask { text: text.into(), roots: desk.roots(), count: 9 };
        let found = files.find(&ask("walk"));
        let of = |f: &Found| f.list.iter().map(|x| x.like).collect::<Vec<_>>();
        assert_eq!(
            (found.total, &*found.list[0].file.path, of(&found)),
            (31, "src/walk.ts", vec![0, 29])
        );
        assert_eq!(files.find(&ask("walk png")).list[0].file.kind, "picture");
        let newest = files.find(&ask(" "));
        assert_eq!((newest.total, newest.list.len()), (31, 2));
    }
    #[test]
    fn a_new_file_is_found_a_moment_later() {
        let (desk, files) = (Desk::new("new", &[("a.ts", "")]), Files::default());
        assert_eq!(paths(&files, &desk, "a.ts"), ["a.ts"]);
        fs::write(desk.0.join("fresh.ts"), "").unwrap();
        let start = Instant::now();
        while paths(&files, &desk, "fresh").is_empty() {
            assert!(start.elapsed() < Duration::from_secs(20));
            thread::sleep(Duration::from_millis(50));
        }
        let gone = [Root { id: "x".into(), path: desk.0.join("gone") }];
        while files.of(&gone).1 {}
        assert!(files.of(&gone).0[0].1.is_empty(), "a folder that is gone has no files");
    }
}
