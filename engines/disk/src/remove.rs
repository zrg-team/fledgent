//! Deletes sessions for good. Codex and OpenCode delete their own, because only they know what
//! else belongs to a session in their databases.
use crate::{
    archive, folder,
    model::{Done, Item, Where},
    now, opencode,
};
use fledgent_scan::{
    progress,
    run::{command, end, listen, Codex},
};
use serde_json::json;
use std::{
    collections::{HashMap, HashSet},
    fs, io,
    path::Path,
    process::Stdio,
    sync::atomic::Ordering::Relaxed,
    time::Duration,
};

/// A session with many sub-agents takes a while.
const PATIENCE: Duration = Duration::from_secs(60);

pub fn sessions(
    at: &Where,
    items: Vec<Item>,
    busy: &HashSet<String>,
    run: &HashMap<String, Vec<String>>,
) -> Done {
    let now = now();
    let (items, rest): (Vec<_>, Vec<_>) = items.into_iter().partition(|i| i.rests(busy, now));
    let mut done = Done { skipped: rest.len(), ..Default::default() };
    progress::TOTAL.store(items.iter().map(|i| i.session.bytes).sum(), Relaxed);
    progress::OF.store(items.len() as u64, Relaxed);
    let of = |client: &str| items.iter().filter(|i| i.session.client == client).collect::<Vec<_>>();
    for item in of("claude") {
        let freed = if item.session.packed { archive::remove(at, item) } else { files(item) };
        count(&mut done, item, freed.ok());
    }
    let run = |client: &str| run.get(client).filter(|r| !r.is_empty());
    let list = of("codex");
    match run("codex") {
        Some(run) if !list.is_empty() => codex(at, run, &list, &mut done),
        _ => done.failed += list.len(),
    }
    let list = of("opencode");
    match run("opencode") {
        Some(run) if !list.is_empty() => other(at, run, &list, &mut done),
        _ => done.failed += list.len(),
    }
    done
}
fn count(done: &mut Done, item: &Item, freed: Option<i64>) {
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
/// The log goes first. Without it, the client does not know the session any more.
fn files(item: &Item) -> io::Result<i64> {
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
fn codex(at: &Where, run: &[String], items: &[&Item], done: &mut Done) {
    // Only what is gone afterwards counts, whatever the answers were.
    let sizes = || {
        let list = crate::codex::list(at, &mut Default::default());
        list.into_iter().map(|s| (s.key, s.bytes)).collect::<HashMap<_, _>>()
    };
    let talked = Codex::talk(run, &at.own, |server| {
        for (i, item) in items.iter().enumerate() {
            let id = i as u64 + 1;
            server.ask(id, "thread/delete", json!({ "threadId": item.session.key }))?;
            server.reply(id, PATIENCE)?;
            progress::FILES.fetch_add(1, Relaxed);
            progress::BYTES.fetch_add(item.session.bytes, Relaxed);
        }
        Some(())
    });
    let left = if talked.is_none() && progress::FILES.load(Relaxed) == 0 {
        items.iter().map(|i| (i.session.key.clone(), i.session.bytes)).collect()
    } else {
        sizes()
    };
    for item in items {
        if left.contains_key(&item.session.key) {
            done.failed += 1;
        } else {
            done.done += 1;
            done.freed += item.session.bytes as i64;
        }
    }
}
/// Version 1 says only its number, and version 2 "opencode v2.6.7".
fn major(version: &str) -> Option<u32> {
    let number = version.split_whitespace().next_back()?;
    number.trim_start_matches('v').split('.').next()?.parse().ok()
}
/// Whether OpenCode has to bring its own server for a command. Version 2 would otherwise start one
/// that stays. One that runs already is asked, because it knows the sessions that it has open.
fn alone(at: &Where, run: &[String]) -> bool {
    let says = |args: &[&str]| {
        let mut child = command(run, args, &at.own)?.stdin(Stdio::null()).spawn().ok()?;
        let lines = listen(&mut child);
        end(child, Duration::from_secs(10)).then(|| lines.recv().ok()).flatten()
    };
    let version = says(&["--version"]);
    version.as_deref().and_then(major).is_some_and(|n| n > 1)
        && !says(&["service", "status"]).is_some_and(|s| s.starts_with("http"))
}
fn other(at: &Where, run: &[String], items: &[&Item], done: &mut Done) {
    let size = || at.opencode.iter().map(|p| opencode::stamp(p).0).sum::<u64>() as i64;
    let before = size();
    let own: &[&str] = if alone(at, run) { &["--standalone"] } else { &[] };
    for item in items {
        let args = [&["session", "delete", &item.session.key], own].concat();
        let ended = command(run, &args, &at.own)
            .and_then(|mut c| c.stdin(Stdio::null()).spawn().ok())
            .map(|mut child| {
                // Its output is not needed, but a full pipe would stop it.
                let _out = listen(&mut child);
                end(child, PATIENCE)
            });
        count(done, item, (ended == Some(true)).then_some(0));
    }
    // The database keeps the room for new sessions. It only counts when the file got smaller.
    done.freed += (before - size()).max(0);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::archive::tests::{items, world};
    #[test]
    fn reads_the_version_of_opencode() {
        let all = ["opencode v2.6.7", "1.1.53", "v2.0.0-beta.1", "", "unknown"];
        assert_eq!(all.map(major), [Some(2), Some(1), Some(2), None, None]);
    }
    #[test]
    fn deletes_a_session_and_everything_of_it() {
        for packed in [false, true] {
            let (base, at) = world(if packed { "remove-packed" } else { "remove" });
            // Something of another session stays.
            let other = at.claude.join("file-history/143d2f56-6a67-42f7-a93e-994e4548f835/x");
            fs::create_dir_all(other.parent().unwrap()).unwrap();
            fs::write(&other, "x").unwrap();
            if packed {
                archive::pack(&at, items(&at), &HashSet::new()).unwrap();
            }
            let list = items(&at);
            let size = list[0].session.bytes as i64;
            let done = sessions(&at, list, &HashSet::new(), &HashMap::new());
            assert_eq!((done.done, done.freed), (1, size), "{done:?}");
            assert_eq!(folder::files(&at.claude), [other]);
            assert!(folder::files(&at.own).is_empty() && items(&at).is_empty());
            fs::remove_dir_all(base).unwrap();
        }
    }
    #[test]
    fn keeps_a_session_that_runs() {
        let (base, at) = world("remove-busy");
        let busy = HashSet::from([crate::model::name("claude", &items(&at)[0].session.key)]);
        let done = sessions(&at, items(&at), &busy, &HashMap::new());
        assert_eq!((done.done, done.skipped), (0, 1));
        assert_eq!(items(&at).len(), 1);
        fs::remove_dir_all(base).unwrap();
    }
}
