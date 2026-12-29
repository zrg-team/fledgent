//! Reads the logs that changed since the last time, for every folder at once.
use crate::{
    fault::Result,
    store::{now, Kept, Log, Scan, Store},
    uses,
};
use fledgent_scan::{
    files::{stamp, walk},
    log::Client,
    progress,
    session::short,
};
use rayon::prelude::*;
use serde::Deserialize;
use std::{
    fs,
    panic::{catch_unwind, AssertUnwindSafe},
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
};

/// Change this when the same log would give another answer.
const EPOCH: &str = "skills-1";

/// Folders or databases of each client.
#[derive(Deserialize, Default)]
pub struct Logs {
    #[serde(default)]
    pub claude: Vec<String>,
    #[serde(default)]
    pub codex: Vec<String>,
    #[serde(default)]
    pub opencode: Vec<String>,
}

pub fn run(store: &mut Store, logs: &Logs) -> Result<()> {
    let known = store.stamps()?;
    let mut scan = Scan { at: now(), ..Default::default() };
    let mut files: Vec<(Client, PathBuf)> = Vec::new();
    for (client, dirs) in [(Client::Claude, &logs.claude), (Client::Codex, &logs.codex)] {
        let mut list = Vec::new();
        for dir in dirs.iter().map(Path::new) {
            if fs::symlink_metadata(dir).is_ok_and(|m| m.is_dir()) {
                walk(dir, &mut list, &mut 0);
            }
        }
        let oldest = list.par_iter().map(|p| uses::written(p)).min().unwrap_or(0);
        scan.logs.insert(client.name().into(), Kept { count: list.len(), oldest });
        files.extend(list.into_iter().map(|p| (client, p)));
    }
    let mut files: Vec<_> = files
        .into_par_iter()
        .filter_map(|(client, path)| stamp(EPOCH, &path).ok().map(|s| (client, path, s)))
        .collect();
    // Largest first, so that one huge log does not run alone at the end.
    files.sort_by_key(|f| std::cmp::Reverse(f.2 .0));
    progress::TOTAL.store(files.iter().map(|f| f.2 .0).sum(), Relaxed);
    progress::OF.store(files.len() as u64, Relaxed);
    let next = AtomicUsize::new(0);
    let mut fresh: Vec<Log> = rayon::broadcast(|_| {
        std::iter::from_fn(|| files.get(next.fetch_add(1, Relaxed)))
            .filter_map(|(client, path, (size, stamp))| {
                let key = short(&format!("{}{}", client.name(), path.to_string_lossy()));
                let old = known.get(&key) == Some(stamp);
                // One damaged file must not hide the others.
                let read = || uses::read(*client, path, *size);
                let found = if old {
                    progress::skip(*size);
                    None
                } else {
                    catch_unwind(AssertUnwindSafe(read)).ok().and_then(|r| r.ok())
                };
                progress::FILES.fetch_add(1, Relaxed);
                found.map(|uses| Log { client: client.name(), key, stamp: stamp.clone(), uses })
            })
            .collect::<Vec<_>>()
    })
    .into_iter()
    .flatten()
    .collect();
    for file in logs.opencode.iter().map(Path::new) {
        if !fs::symlink_metadata(file).is_ok_and(|m| m.is_file()) {
            continue;
        }
        if let Ok((uses, count, oldest)) = uses::opencode(file) {
            scan.logs.insert("opencode".into(), Kept { count, oldest });
            let key = short(&format!("opencode{}", file.to_string_lossy()));
            fresh.push(Log { client: "opencode", key, stamp: String::new(), uses });
        }
    }
    store.save(&fresh, &scan)
}
