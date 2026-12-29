//! Deletes sessions for good. A client that keeps them in a database deletes its own, because only
//! it knows what else belongs to a session there.
use crate::{
    clients::own,
    folder,
    model::{Done, Item, Where},
    now,
};
use fledgent_clients::{Client, Each};
use fledgent_scan::progress;
use std::{
    collections::HashSet, fs, io, path::Path, sync::atomic::Ordering::Relaxed, time::Duration,
};

/// A session with many sub-agents takes a while.
pub const PATIENCE: Duration = Duration::from_secs(60);

pub fn sessions(
    at: &Where,
    items: Vec<Item>,
    busy: &HashSet<String>,
    run: &Each<Vec<String>>,
) -> Done {
    let now = now();
    let (items, rest): (Vec<_>, Vec<_>) = items.into_iter().partition(|i| i.rests(busy, now));
    let mut done = Done { skipped: rest.len(), ..Default::default() };
    progress::TOTAL.store(items.iter().map(|i| i.session.bytes).sum(), Relaxed);
    progress::OF.store(items.len() as u64, Relaxed);
    for client in Client::ALL.iter().copied() {
        let list: Vec<&Item> = items.iter().filter(|i| i.session.client == client).collect();
        if !list.is_empty() {
            let run = Some(&*run[client]).filter(|run| !run.is_empty());
            own(client).remove(at, run, &list, &mut done);
        }
    }
    done
}
pub fn count(done: &mut Done, item: &Item, freed: Option<i64>) {
    progress::FILES.fetch_add(1, Relaxed);
    progress::BYTES.fetch_add(item.session.bytes, Relaxed);
    match freed {
        Some(freed) => {
            done.done += 1;
            done.freed += freed;
        }
        None => done.failed += 1,
    }
}
/// Deletes the files of a session, its log first. Without it, the client does not know the session
/// any more.
pub fn files(item: &Item) -> io::Result<i64> {
    let (log, rest) = item.files.split_first().ok_or(io::ErrorKind::InvalidInput)?;
    let clear = |p: &Path| folder::clear(p.parent().unwrap_or(p), p);
    let mut freed = fs::symlink_metadata(log)?.len();
    clear(log)?;
    for path in rest {
        let size = folder::size(path).bytes;
        if clear(path).is_ok() {
            freed += size;
        }
    }
    Ok(freed as i64)
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::archive::{
        self,
        tests::{items, world},
    };
    #[test]
    fn deletes_a_session_and_everything_of_it() {
        for packed in [false, true] {
            let (base, at) = world(if packed { "remove-packed" } else { "remove" });
            // Something of another session stays.
            let other = base.join("claude/file-history/143d2f56-6a67-42f7-a93e-994e4548f835/x");
            fs::create_dir_all(other.parent().unwrap()).unwrap();
            fs::write(&other, "x").unwrap();
            if packed {
                archive::pack(&at, items(&at), &HashSet::new()).unwrap();
            }
            let list = items(&at);
            let size = list[0].session.bytes as i64;
            let done = sessions(&at, list, &HashSet::new(), &Each::default());
            assert_eq!((done.done, done.freed), (1, size), "{done:?}");
            assert_eq!(folder::files(&base.join("claude")), [other]);
            assert!(folder::files(&at.own).is_empty() && items(&at).is_empty());
            fs::remove_dir_all(base).unwrap();
        }
    }
    #[test]
    fn keeps_a_session_that_runs() {
        let (base, at) = world("remove-busy");
        let busy = HashSet::from([crate::model::name(Client::Claude, &items(&at)[0].session.key)]);
        let done = sessions(&at, items(&at), &busy, &Each::default());
        assert_eq!((done.done, done.skipped), (0, 1));
        assert_eq!(items(&at).len(), 1);
        fs::remove_dir_all(base).unwrap();
    }
}
