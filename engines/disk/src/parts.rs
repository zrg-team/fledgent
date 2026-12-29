//! What the clients keep besides their sessions, and which of it nobody needs any more.
use crate::{
    claude::{beside, uuid},
    folder::{self, Size},
    model::{name, Done, Pick, Where},
    now, opencode,
};
use fledgent_scan::progress;
use rayon::prelude::*;
use serde::Serialize;
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::atomic::Ordering::Relaxed,
};

const DAY: i64 = 86_400_000;

#[derive(Clone, Serialize)]
pub struct Part {
    pub client: &'static str,
    pub id: &'static str,
    pub bytes: u64,
    pub files: u64,
    /// How much of it can go without a loss.
    pub free: u64,
    pub dirs: Vec<String>,
}
#[derive(Serialize)]
pub struct Parts {
    pub at: i64,
    /// Room on the disk that holds these folders.
    pub free: Option<u64>,
    pub total: Option<u64>,
    pub parts: Vec<Part>,
}
/// The names in the folder of a client, by what they are for. The rest is "other".
type Names = &'static [(&'static str, &'static [&'static str])];
const CLAUDE: Names = &[
    ("plugins", &["plugins"]),
    (
        "cache",
        &[
            "cache",
            "debug",
            "telemetry",
            "statsig",
            "shell-snapshots",
            "paste-cache",
            "image-cache",
        ],
    ),
    // These belong to the sessions, or are left over from them.
    ("", &["projects", "file-history", "session-env", "tasks", "todos"]),
];
const CODEX: Names = &[
    ("programs", &["packages", ".sandbox-bin", "bin"]),
    ("plugins", &["plugins", "vendor_imports", ".tmp"]),
    ("pictures", &["generated_images", "visualizations"]),
    ("database", &["sqlite"]),
    ("cache", &["cache", "tmp", "log", ".sandbox"]),
    ("", &["sessions", "archived_sessions"]),
];
const OPENCODE: Names = &[("undo", &["snapshot"]), ("cache", &["log", "bin"])];

/// Something that can go. `root` is a folder that it has to be in.
struct Spare {
    root: PathBuf,
    path: PathBuf,
    size: Size,
}

pub fn measure(at: &Where, busy: &HashSet<String>) -> Parts {
    let mut parts: Vec<Part> = Vec::new();
    parts.extend(split("claude", &at.claude, CLAUDE));
    parts.extend(split("codex", &at.codex, CODEX));
    let versions = Path::new(&at.home).join(".local").join("share").join("claude");
    parts.push(whole("claude", "programs", &[versions]));
    parts.push(whole("claude", "temp", std::slice::from_ref(&at.temp)));
    parts.push(whole("claude", "left", &[]));
    parts.extend(homes(at).into_iter().flat_map(|d| split("opencode", d, OPENCODE)));
    let own = |p: &&PathBuf| !p.parent().is_some_and(is_home);
    let other: Vec<PathBuf> = at.opencode.iter().filter(own).flat_map(|p| files(p)).collect();
    parts.push(whole("opencode", "database", &other));
    parts.push(whole("opencode", "cache", &at.opencode_cache));
    // The sessions are in this database too, and they are counted on their own.
    let sessions: u64 = opencode::list(at, &mut Default::default()).iter().map(|s| s.bytes).sum();
    if let Some(p) = parts.iter_mut().find(|p| p.client == "opencode" && p.id == "database") {
        p.bytes = p.bytes.saturating_sub(sessions);
    }
    let mut out: Vec<Part> = Vec::new();
    for part in parts {
        match out.iter_mut().find(|p| (p.client, p.id) == (part.client, part.id)) {
            Some(p) => {
                p.bytes += part.bytes;
                p.files += part.files;
                p.dirs.extend(part.dirs);
            }
            None => out.push(part),
        }
    }
    for part in &mut out {
        let spare = spare(at, part.client, part.id, busy);
        let size = spare.iter().fold(Size::default(), |a, s| a.add(s.size));
        part.free = size.bytes;
        // These were not in any folder above.
        if part.id == "left" {
            (part.bytes, part.files) = (size.bytes, size.files);
        }
    }
    out.retain(|p| p.bytes > 0);
    out.sort_by_key(|p| (p.client, std::cmp::Reverse(p.bytes)));
    let disk = folder::disk(&at.claude);
    Parts { at: now(), free: disk.map(|d| d.0), total: disk.map(|d| d.1), parts: out }
}
/// The user can put the database anywhere, and then the files around it are not of OpenCode.
fn is_home(dir: &Path) -> bool {
    dir.file_name().is_some_and(|n| n == "opencode")
}
fn homes(at: &Where) -> HashSet<&Path> {
    at.opencode.iter().filter_map(|p| p.parent()).filter(|d| is_home(d)).collect()
}
/// A database and what SQLite keeps beside it.
fn files(database: &Path) -> Vec<PathBuf> {
    let name = |end: &str| PathBuf::from(database.to_string_lossy().into_owned() + end);
    ["", "-wal", "-shm"].into_iter().map(name).collect()
}
fn whole(client: &'static str, id: &'static str, dirs: &[PathBuf]) -> Part {
    let size = dirs.par_iter().map(|d| folder::size(d)).reduce(Size::default, Size::add);
    let dirs = dirs.iter().filter(|d| d.exists()).map(|d| d.to_string_lossy().into_owned());
    Part { client, id, bytes: size.bytes, files: size.files, free: 0, dirs: dirs.collect() }
}
/// Every entry in the folder of a client counts once.
fn split(client: &'static str, root: &Path, names: Names) -> Vec<Part> {
    let kind = |path: &Path| {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let known = names.iter().find(|(_, list)| list.contains(&name.as_str()));
        match known {
            Some((id, _)) => *id,
            None if name.contains(".sqlite")
                || name.starts_with("opencode") && name.contains(".db") =>
            {
                "database"
            }
            None => "other",
        }
    };
    let entries: Vec<PathBuf> = folder::list(root).iter().map(|e| e.path()).collect();
    let mut groups: Vec<(&'static str, Vec<PathBuf>)> = Vec::new();
    for path in entries {
        let id = kind(&path);
        match groups.iter_mut().find(|(g, _)| *g == id) {
            Some((_, list)) => list.push(path),
            None => groups.push((id, vec![path])),
        }
    }
    let groups = groups.into_iter().filter(|(id, _)| !id.is_empty());
    let named = |id: &str| matches!(id, "other" | "database");
    groups
        .map(|(id, list)| {
            let part = whole(client, id, &list);
            // A long list of single files says less than their folder.
            let dirs =
                if named(id) { vec![root.to_string_lossy().into_owned()] } else { part.dirs };
            Part { dirs, ..part }
        })
        .collect()
}

/// What can go from one part. Only this list is ever removed.
fn spare(at: &Where, client: &str, id: &str, busy: &HashSet<String>) -> Vec<Spare> {
    let now = now();
    let one = |root: &Path, path: PathBuf| {
        let size = folder::size(&path);
        Spare { root: root.to_owned(), path, size }
    };
    let quiet = |s: &Spare, days: i64| now - s.size.newest > days * DAY;
    let logs = |dirs: &[PathBuf]| -> Vec<Spare> {
        let files =
            |d: &PathBuf| folder::files(d).into_iter().map(|f| one(d, f)).collect::<Vec<_>>();
        dirs.iter().flat_map(files).filter(|s| quiet(s, 7)).collect()
    };
    let runs = |id: &str| busy.contains(&name("claude", id));
    match (client, id) {
        ("claude", "temp") => {
            // A folder for each project, and in it one for each session.
            let sessions = folder::folders(&at.temp).into_iter().flat_map(|d| folder::folders(&d));
            let ours = sessions.filter(|p| {
                let name = p.file_name().and_then(|n| n.to_str()).unwrap_or_default();
                uuid(name) == Some(name) && !runs(name)
            });
            let list: Vec<PathBuf> = ours.collect();
            let list = list.into_par_iter().map(|p| one(&at.temp, p));
            list.filter(|s| quiet(s, 3)).collect()
        }
        ("claude", "cache") => logs(&["debug", "telemetry", "statsig"].map(|d| at.claude.join(d))),
        ("claude", "left") => left(at)
            .into_iter()
            .filter(|(id, _)| !runs(id))
            .map(|(_, p)| one(p.parent().unwrap_or(&p), p.clone()))
            .filter(|s| quiet(s, 1))
            .collect(),
        ("codex", "programs") => {
            let kinds = folder::folders(&at.codex.join("packages"));
            let old: Vec<PathBuf> = kinds.iter().flat_map(|d| releases(d)).collect();
            if old.is_empty() {
                return vec![];
            }
            let Some(used) = running() else { return vec![] };
            let free = |p: &PathBuf| {
                let real = fs::canonicalize(p).unwrap_or(p.clone());
                !used.iter().any(|exe| exe.starts_with(&real))
            };
            let old = old.into_iter().filter(free);
            old.map(|p| one(p.parent().unwrap_or(&p), p.clone())).collect()
        }
        ("codex", "cache") => {
            let mut list = logs(&[at.codex.join("log")]);
            let more = logs(&[at.codex.join(".sandbox")]).into_iter();
            list.extend(more.filter(|s| s.path.extension().is_some_and(|e| e == "log")));
            list
        }
        ("opencode", "cache") => {
            // The download of a new version stays here when it was not finished.
            let old = |p: &PathBuf| {
                let name = p.file_name().unwrap_or_default().to_string_lossy();
                name.starts_with("opencode-upgrade-")
            };
            let list = at.opencode_cache.iter().flat_map(|d| {
                let files = folder::list(d).into_iter().map(|e| e.path()).filter(old);
                files.map(|p| one(d, p)).collect::<Vec<_>>()
            });
            let mut list: Vec<Spare> = list.filter(|s| quiet(s, 1)).collect();
            let kept: Vec<PathBuf> = homes(at).into_iter().map(|d| d.join("log")).collect();
            list.extend(logs(&kept));
            list
        }
        _ => vec![],
    }
}
/// Folders of sessions whose log is gone.
fn left(at: &Where) -> Vec<(String, PathBuf)> {
    let mut known: HashSet<String> = HashSet::new();
    let mut own: Vec<(String, PathBuf)> = Vec::new();
    for project in folder::folders(&at.claude.join("projects")) {
        for entry in folder::list(&project) {
            let name = entry.file_name().to_string_lossy().into_owned();
            let Some(id) = uuid(&name).map(str::to_owned) else { continue };
            if name.ends_with(".jsonl") {
                known.insert(id);
            } else if name == id && entry.file_type().is_ok_and(|t| t.is_dir()) {
                own.push((id, entry.path()));
            }
        }
    }
    // Without any session the folder may be somewhere else, and then everything looks left over.
    if known.is_empty() {
        return vec![];
    }
    let beside = beside(&at.claude).into_iter();
    own.extend(beside.flat_map(|(id, list)| list.into_iter().map(move |p| (id.clone(), p))));
    own.retain(|(id, _)| !known.contains(id));
    own
}
/// The versions of Codex that are not in use any more. It never removes them itself.
fn releases(kind: &Path) -> Vec<PathBuf> {
    let all = kind.join("releases");
    let real = |p: &Path| fs::canonicalize(p).ok();
    let (Some(current), Some(home)) = (real(&kind.join("current")), real(&all)) else {
        return vec![];
    };
    // Right after an update the old version may have to come back.
    let settled = fs::metadata(&current).is_ok_and(|m| now() - folder::millis(&m) > DAY);
    if current.parent() != Some(&home) || !settled {
        return vec![];
    }
    let old = |p: &PathBuf| real(p).is_some_and(|p| p != current && p.parent() == Some(&home));
    folder::folders(&all).into_iter().filter(old).collect()
}
/// The files of all programs that run now. None when the system does not say.
fn running() -> Option<Vec<PathBuf>> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let mut system = System::new().ok()?;
    let kind = ProcessRefreshKind::nothing().with_exe(UpdateKind::Always);
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    let real = |p: &Path| fs::canonicalize(p).unwrap_or(p.to_owned());
    Some(system.processes().values().filter_map(|p| p.exe()).map(real).collect())
}

pub fn clear(at: &Where, picks: &[Pick], busy: &HashSet<String>) -> Done {
    let lists: Vec<Vec<Spare>> = picks.iter().map(|p| spare(at, &p.client, &p.id, busy)).collect();
    let all = || lists.iter().flatten();
    progress::TOTAL.fetch_add(all().map(|s| s.size.bytes).sum(), Relaxed);
    progress::OF.fetch_add(all().count() as u64, Relaxed);
    let mut done = Done::default();
    for list in &lists {
        let one = |s: &Spare| {
            let ok = folder::clear(&s.root, &s.path).is_ok();
            progress::FILES.fetch_add(1, Relaxed);
            progress::BYTES.fetch_add(s.size.bytes, Relaxed);
            if ok {
                Ok(s.size.bytes)
            } else {
                Err(())
            }
        };
        let (ok, bad): (Vec<_>, Vec<_>) =
            list.par_iter().map(one).collect::<Vec<_>>().into_iter().partition(Result::is_ok);
        done.freed += ok.into_iter().flatten().sum::<u64>() as i64;
        done.failed += bad.len();
    }
    done
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::archive::tests::{age, world};
    const OLD: &str = "143d2f56-6a67-42f7-a93e-994e4548f835";

    fn put(path: PathBuf, days: u64) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "12345").unwrap();
        age(&path, days);
    }
    #[test]
    fn only_what_nobody_needs_is_free() {
        let (base, mut at) = world("parts");
        at.temp = base.join("temp");
        at.codex = base.join("codex");
        at.opencode = vec![base.join("opencode/opencode.db"), base.join("custom/my.db")];
        at.opencode_cache = vec![base.join("occ")];
        let known = "043d2f56-6a67-42f7-a93e-994e4548f835";
        put(at.temp.join(format!("0a/{OLD}/scratch/x")), 9);
        put(at.temp.join(format!("0a/{known}/scratch/x")), 9);
        put(at.temp.join("0a/work/x"), 9);
        put(at.temp.join("0a/143d2f56-6a67-42f7-a93e-994e4548f836/x"), 0);
        put(at.claude.join(format!("file-history/{OLD}/x")), 9);
        put(at.claude.join(format!("projects/-work-app/{OLD}/tool-results/x")), 9);
        put(at.claude.join("debug/a.txt"), 9);
        put(at.claude.join("debug/b.txt"), 0);
        put(at.claude.join("plugins/p"), 99);
        put(at.claude.join("settings.json"), 99);
        put(at.codex.join("packages/standalone/releases/1.0/codex"), 9);
        put(at.codex.join("generated_images/x.png"), 99);
        put(at.codex.join("state_5.sqlite-wal"), 99);
        put(base.join("occ/opencode-upgrade-1.exe"), 9);
        put(base.join("occ/bin/rg"), 9);
        put(base.join("opencode/log/a.log"), 9);
        // The user chose this folder, so only the database in it belongs to OpenCode.
        put(base.join("custom/log/b.log"), 9);
        put(base.join("custom/my.db-wal"), 9);
        let busy = HashSet::from([name("claude", known)]);
        let list = measure(&at, &busy).parts;
        let free: Vec<_> =
            list.iter().filter(|p| p.free > 0).map(|p| (p.client, p.id, p.free)).collect();
        assert_eq!(
            free,
            [
                ("claude", "cache", 5),
                ("claude", "left", 10),
                ("claude", "temp", 5),
                ("opencode", "cache", 10)
            ]
            .into_iter()
            .collect::<Vec<_>>()
            .tap_sort(&free)
        );
        let size = |client: &str, id: &str| {
            list.iter().find(|p| (p.client, p.id) == (client, id)).map_or(0, |p| p.bytes)
        };
        assert_eq!((size("claude", "temp"), size("claude", "other")), (20, 5));
        assert_eq!((size("codex", "pictures"), size("codex", "database")), (5, 5));
        assert_eq!((size("opencode", "database"), size("opencode", "other")), (5, 0));
        // Without a link to the current version, no version is known to be old.
        assert_eq!(size("codex", "programs"), 5);

        let pick = |client: &str, id: &str| Pick { client: client.into(), id: id.into() };
        let all = [
            pick("claude", "temp"),
            pick("claude", "left"),
            pick("codex", "programs"),
            pick("claude", "plugins"),
            pick("opencode", "cache"),
        ];
        let done = clear(&at, &all, &busy);
        assert_eq!((done.freed, done.failed), (25, 0));
        assert!(base.join("custom/log/b.log").exists() && base.join("occ/bin/rg").exists());
        assert!(!at.temp.join(format!("0a/{OLD}")).exists());
        assert!(at.temp.join(format!("0a/{known}/scratch/x")).exists());
        assert!(at.temp.join("0a/work/x").exists() && at.claude.join("plugins/p").exists());
        assert!(at.claude.join(format!("file-history/{known}")).exists());
        fs::remove_dir_all(base).unwrap();
    }
    trait Sorted {
        fn tap_sort(self, like: &Self) -> Self;
    }
    impl Sorted for Vec<(&'static str, &'static str, u64)> {
        /// Parts of the same size have no fixed order.
        fn tap_sort(mut self, like: &Self) -> Self {
            self.sort_by_key(|x| like.iter().position(|y| y == x));
            self
        }
    }
    #[test]
    #[cfg(unix)]
    fn keeps_the_current_version() {
        let base = crate::archive::tests::folder("versions");
        for v in ["1.0", "2.0"] {
            fs::create_dir_all(base.join("releases").join(v)).unwrap();
        }
        std::os::unix::fs::symlink(base.join("releases/2.0"), base.join("current")).unwrap();
        assert!(releases(&base).is_empty(), "just updated");
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3 * 86400);
        fs::File::open(base.join("releases/2.0")).unwrap().set_modified(old).unwrap();
        assert_eq!(releases(&base), [base.join("releases/1.0")]);
        fs::remove_dir_all(base).unwrap();
    }
}
