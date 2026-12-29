//! Reads the logs that changed since the last time, for every folder at once.
use crate::{
    clients::own,
    fault::Result,
    store::{now, Kept, Log, Scan, Store},
    uses,
};
use fledgent_clients::{Client, Each};
use fledgent_scan::{
    files::{stamp, walk},
    progress,
    session::short,
};
use rayon::prelude::*;
use std::{
    fs,
    panic::{catch_unwind, AssertUnwindSafe},
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
};

/// Change this when the same log would give another answer.
const EPOCH: &str = "skills-1";

/// The folders with the logs of each client, or its databases.
pub type Logs = Each<Vec<String>>;

pub fn run(store: &mut Store, logs: &Logs) -> Result<()> {
    let known = store.stamps()?;
    let mut scan = Scan { at: now(), ..Default::default() };
    let mut files: Vec<(Client, PathBuf)> = Vec::new();
    let mut fresh: Vec<Log> = Vec::new();
    for (client, places) in logs.iter() {
        let mut list = Vec::new();
        for place in places.iter().map(Path::new) {
            let Ok(kind) = fs::symlink_metadata(place) else { continue };
            if kind.is_dir() {
                walk(place, &mut list, &mut 0);
            } else if kind.is_file() {
                let Some((uses, kept)) = own(client).database(place) else { continue };
                scan.logs.insert(client.name().into(), kept);
                // It is read again every time, because its file always changes.
                let (key, stamp) = (key(client, place), String::new());
                fresh.push(Log { client, key, stamp, uses });
            }
        }
        if !list.is_empty() {
            let oldest = list.par_iter().map(|p| uses::written(p)).min().unwrap_or(0);
            scan.logs.insert(client.name().into(), Kept { count: list.len(), oldest });
            files.extend(list.into_iter().map(|p| (client, p)));
        }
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
    let read: Vec<Log> = rayon::broadcast(|_| {
        std::iter::from_fn(|| files.get(next.fetch_add(1, Relaxed)))
            .filter_map(|(client, path, (size, stamp))| {
                let key = key(*client, path);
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
                found.map(|uses| Log { client: *client, key, stamp: stamp.clone(), uses })
            })
            .collect::<Vec<_>>()
    })
    .into_iter()
    .flatten()
    .collect();
    fresh.extend(read);
    store.save(&fresh, &scan)
}
fn key(client: Client, path: &Path) -> String {
    short(&format!("{client}{}", path.to_string_lossy()))
}
