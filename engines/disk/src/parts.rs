//! What the clients keep besides their sessions, and which of it nobody needs any more.
use crate::{
    clients::own,
    folder::{self, Size},
    model::{Done, Pick, Where},
    now,
};
use fledgent_clients::Client;
use fledgent_scan::progress;
use rayon::prelude::*;
use serde::Serialize;
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::atomic::Ordering::Relaxed,
};

pub const DAY: i64 = 86_400_000;

#[derive(Clone, Serialize)]
pub struct Part {
    pub client: Client,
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
pub type Names = &'static [(&'static str, &'static [&'static str])];
/// Something that can go. `root` is a folder that it has to be in.
pub struct Spare {
    root: PathBuf,
    pub path: PathBuf,
    size: Size,
}
impl Spare {
    pub fn new(root: &Path, path: PathBuf) -> Self {
        let size = folder::size(&path);
        Spare { root: root.to_owned(), path, size }
    }
    /// A file or a folder where it is.
    pub fn at(path: PathBuf) -> Self {
        Self::new(path.parent().unwrap_or(&path), path.clone())
    }
    /// Nothing in it was written for so many days.
    pub fn quiet(&self, days: i64) -> bool {
        now() - self.size.newest > days * DAY
    }
}
/// The files in these folders that nobody has written for a week.
pub fn logs(dirs: &[PathBuf]) -> Vec<Spare> {
    let files =
        |d: &PathBuf| folder::files(d).into_iter().map(|f| Spare::new(d, f)).collect::<Vec<_>>();
    dirs.iter().flat_map(files).filter(|s| s.quiet(7)).collect()
}

pub fn measure(at: &Where, busy: &HashSet<String>) -> Parts {
    let mut out: Vec<Part> = Vec::new();
    for part in Client::ALL.iter().flat_map(|c| own(*c).parts(at)) {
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
        let spare = own(part.client).spare(at, part.id, busy);
        let size = spare.iter().fold(Size::default(), |a, s| a.add(s.size));
        part.free = size.bytes;
        // It names no folder, because it is only what can go from several of them.
        if part.dirs.is_empty() {
            (part.bytes, part.files) = (size.bytes, size.files);
        }
    }
    out.retain(|p| p.bytes > 0);
    out.sort_by_key(|p| (p.client, std::cmp::Reverse(p.bytes)));
    let disk = folder::disk(Path::new(&at.home));
    Parts { at: now(), free: disk.map(|d| d.0), total: disk.map(|d| d.1), parts: out }
}
/// One part that consists of these files and folders.
pub fn whole(client: Client, id: &'static str, dirs: &[PathBuf]) -> Part {
    let size = dirs.par_iter().map(|d| folder::size(d)).reduce(Size::default, Size::add);
    let dirs = dirs.iter().filter(|d| d.exists()).map(|d| d.to_string_lossy().into_owned());
    Part { client, id, bytes: size.bytes, files: size.files, free: 0, dirs: dirs.collect() }
}
/// Every entry in the folder of a client counts once. `database` says which other files belong to one.
pub fn split(client: Client, root: &Path, names: Names, database: fn(&str) -> bool) -> Vec<Part> {
    let kind = |path: &Path| {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let known = names.iter().find(|(_, list)| list.contains(&name.as_str()));
        match known {
            Some((id, _)) => *id,
            None if database(&name) => "database",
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

pub fn clear(at: &Where, picks: &[Pick], busy: &HashSet<String>) -> Done {
    let lists: Vec<Vec<Spare>> =
        picks.iter().map(|p| own(p.client).spare(at, &p.id, busy)).collect();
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
    use crate::{
        archive::tests::{age, world},
        model::name,
    };
    use std::fs;
    use Client::{Claude, Codex, Opencode};
    const OLD: &str = "143d2f56-6a67-42f7-a93e-994e4548f835";

    fn put(path: PathBuf, days: u64) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "12345").unwrap();
        age(&path, days);
    }
    #[test]
    fn only_what_nobody_needs_is_free() {
        let (base, at) = world("parts");
        let (temp, claude, codex) = (base.join("temp"), base.join("claude"), base.join("codex"));
        let known = "043d2f56-6a67-42f7-a93e-994e4548f835";
        put(temp.join(format!("0a/{OLD}/scratch/x")), 9);
        put(temp.join(format!("0a/{known}/scratch/x")), 9);
        put(temp.join("0a/work/x"), 9);
        put(temp.join("0a/143d2f56-6a67-42f7-a93e-994e4548f836/x"), 0);
        put(claude.join(format!("file-history/{OLD}/x")), 9);
        put(claude.join(format!("projects/-work-app/{OLD}/tool-results/x")), 9);
        put(claude.join("debug/a.txt"), 9);
        put(claude.join("debug/b.txt"), 0);
        put(claude.join("plugins/p"), 99);
        put(claude.join("settings.json"), 99);
        put(codex.join("packages/standalone/releases/1.0/codex"), 9);
        put(codex.join("generated_images/x.png"), 99);
        put(codex.join("state_5.sqlite-wal"), 99);
        put(base.join("occ/opencode-upgrade-1.exe"), 9);
        put(base.join("occ/bin/rg"), 9);
        put(base.join("opencode/log/a.log"), 9);
        // The user chose this folder, so only the database in it belongs to OpenCode.
        put(base.join("custom/log/b.log"), 9);
        put(base.join("custom/my.db-wal"), 9);
        let busy = HashSet::from([name(Claude, known)]);
        let list = measure(&at, &busy).parts;
        let free: Vec<_> =
            list.iter().filter(|p| p.free > 0).map(|p| (p.client, p.id, p.free)).collect();
        assert_eq!(
            free,
            [
                (Claude, "cache", 5),
                (Claude, "left", 10),
                (Claude, "temp", 5),
                (Opencode, "cache", 10)
            ]
            .into_iter()
            .collect::<Vec<_>>()
            .tap_sort(&free)
        );
        let size = |client: Client, id: &str| {
            list.iter().find(|p| (p.client, p.id) == (client, id)).map_or(0, |p| p.bytes)
        };
        assert_eq!((size(Claude, "temp"), size(Claude, "other")), (20, 5));
        assert_eq!((size(Codex, "pictures"), size(Codex, "database")), (5, 5));
        assert_eq!((size(Opencode, "database"), size(Opencode, "other")), (5, 0));
        // Without a link to the current version, no version is known to be old.
        assert_eq!(size(Codex, "programs"), 5);

        let pick = |client, id: &str| Pick { client, id: id.into() };
        let all = [
            pick(Claude, "temp"),
            pick(Claude, "left"),
            pick(Codex, "programs"),
            pick(Claude, "plugins"),
            pick(Opencode, "cache"),
        ];
        let done = clear(&at, &all, &busy);
        assert_eq!((done.freed, done.failed), (25, 0));
        assert!(base.join("custom/log/b.log").exists() && base.join("occ/bin/rg").exists());
        assert!(!temp.join(format!("0a/{OLD}")).exists());
        assert!(temp.join(format!("0a/{known}/scratch/x")).exists());
        assert!(temp.join("0a/work/x").exists() && claude.join("plugins/p").exists());
        assert!(claude.join(format!("file-history/{known}")).exists());
        fs::remove_dir_all(base).unwrap();
    }
    trait Sorted {
        fn tap_sort(self, like: &Self) -> Self;
    }
    impl Sorted for Vec<(Client, &'static str, u64)> {
        /// Parts of the same size have no fixed order.
        fn tap_sort(mut self, like: &Self) -> Self {
            self.sort_by_key(|x| like.iter().position(|y| y == x));
            self
        }
    }
}
