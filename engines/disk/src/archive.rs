//! Compressed sessions of a client that has the files of each session on their own. Logs become
//! about four times smaller.
//!
//! The copy has the same folders as the original, so that the other programs can still read it.
//! A note beside the log says that the copy is complete. Without that note the original counts,
//! so a stop in the middle never loses a session. The client does not see these copies, which
//! also keeps them out of its own clean-up of old sessions.
use crate::{
    clients::own,
    folder::{self, millis},
    model::{Done, Item, Session, Where},
    now,
};
use fledgent_clients::{Client, Each};
use fledgent_scan::progress::{self, Counted};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, Write},
    path::{Component, Path, PathBuf},
    sync::atomic::Ordering::Relaxed,
};

const LEVEL: i32 = 6;
/// Logs repeat whole files over and over, often far apart. The readers accept no longer window.
const WINDOW: u32 = 27;
/// Room that has to stay free on the disk.
const SPARE: u64 = 512 << 20;

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Note {
    title: Option<String>,
    prompt: Option<String>,
    dir: Option<String>,
    branch: Option<String>,
    started: Option<i64>,
    used: i64,
    agents: usize,
    files: Vec<Kept>,
}
#[derive(Clone, Serialize, Deserialize)]
struct Kept {
    /// From the folder of the client.
    path: String,
    bytes: u64,
    packed: u64,
}

/// The ID and the key of a session, from the path of its log.
type Names = fn(&Path) -> Option<(String, String)>;
/// Where the compressed sessions of a client are. A copy and its note have the path that the log had
/// in the folder of the client.
pub struct Archive {
    client: Client,
    home: PathBuf,
    pub base: PathBuf,
    names: Names,
}
impl Archive {
    pub fn new(at: &Where, client: Client, home: PathBuf, names: Names) -> Self {
        Archive { client, home, base: at.own.join("archive").join(client.name()), names }
    }
    /// The sessions that are only here, by their notes in these folders.
    pub fn list(&self, folders: &[PathBuf]) -> Vec<Item> {
        let notes = folders.iter().flat_map(|d| folder::list(d)).map(|e| e.path());
        let notes: Vec<PathBuf> =
            notes.filter(|p| p.extension().is_some_and(|e| e == "json")).collect();
        notes.par_iter().filter_map(|path| self.packed(path)).collect()
    }
    fn packed(&self, path: &Path) -> Option<Item> {
        let (id, key) = (self.names)(path)?;
        let original = self.home.join(path.strip_prefix(&self.base).ok()?);
        if original.with_extension("jsonl").exists() {
            return None;
        }
        let note = read(path)?;
        let sum = |size: fn(&Kept) -> u64| note.files.iter().map(size).sum::<u64>();
        let session = Session {
            bytes: sum(|f| f.packed),
            full: sum(|f| f.bytes),
            title: note.title,
            prompt: note.prompt,
            dir: note.dir,
            branch: note.branch,
            started: note.started,
            used: note.used,
            agents: note.agents,
            packed: true,
            ..Session::new(self.client, id, key)
        };
        Some(Item { session, files: vec![path.to_owned()], written: 0 })
    }
    /// Where the note of a session is. For one that is compressed, it is the only file.
    fn note(&self, item: &Item) -> io::Result<PathBuf> {
        let log = item.files.first().ok_or(io::ErrorKind::InvalidInput)?;
        if item.session.packed {
            return Ok(log.clone());
        }
        let inside = log.strip_prefix(&self.home).map_err(|_| io::ErrorKind::InvalidInput)?;
        Ok(self.base.join(inside).with_extension("json"))
    }
}
fn read(note: &Path) -> Option<Note> {
    serde_json::from_slice(&fs::read(note).ok()?).ok()
}

/// Each large session needs the memory of its window, so only some run at the same time.
fn few() -> Result<rayon::ThreadPool, String> {
    let cores = std::thread::available_parallelism().map_or(2, |n| n.get());
    let pool = rayon::ThreadPoolBuilder::new().num_threads((cores / 2).clamp(1, 4)).build();
    pool.map_err(|e| e.to_string())
}
fn each(
    at: &Where,
    mut items: Vec<Item>,
    act: impl Fn(&Archive, &Item) -> io::Result<i64> + Sync,
) -> Result<Done, String> {
    let archives = Each::new(|client| own(client).archive(at));
    items.sort_by_key(|i| std::cmp::Reverse(i.session.bytes));
    progress::TOTAL.store(items.iter().map(|i| i.session.bytes).sum(), Relaxed);
    progress::OF.store(items.len() as u64, Relaxed);
    let one = |item: &Item| {
        let archive = archives[item.session.client].as_ref();
        let done = match archive.ok_or(io::ErrorKind::Unsupported.into()).and_then(|a| act(a, item))
        {
            Ok(freed) => Done { done: 1, freed, ..Default::default() },
            // It was used while it was read.
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => {
                Done { skipped: 1, ..Default::default() }
            }
            Err(_) => Done { failed: 1, ..Default::default() },
        };
        progress::FILES.fetch_add(1, Relaxed);
        done
    };
    let add = |mut a: Done, b: Done| {
        a.add(b);
        a
    };
    Ok(few()?.install(|| items.par_iter().with_max_len(1).map(one).reduce(Done::default, add)))
}

pub fn pack(at: &Where, items: Vec<Item>, busy: &HashSet<String>) -> Result<Done, String> {
    let now = now();
    let (items, rest): (Vec<_>, Vec<_>) =
        items.into_iter().partition(|i| i.session.packs && i.rests(busy, now));
    let mut done = each(at, items, pack_one)?;
    done.skipped += rest.len();
    Ok(done)
}
fn stamp(path: &Path) -> io::Result<(u64, i64)> {
    let m = fs::metadata(path)?;
    Ok((m.len(), millis(&m)))
}
fn pack_one(archive: &Archive, item: &Item) -> io::Result<i64> {
    let s = &item.session;
    let log = item.files.first().ok_or(io::ErrorKind::InvalidInput)?;
    let mut kept: Vec<Kept> = Vec::new();
    let mut stamps = Vec::new();
    let made = (|| {
        for path in
            item.files
                .iter()
                .flat_map(|p| if p.is_dir() { folder::files(p) } else { vec![p.clone()] })
        {
            let inside =
                path.strip_prefix(&archive.home).map_err(|_| io::ErrorKind::InvalidInput)?;
            let name = inside.to_str().ok_or(io::ErrorKind::InvalidInput)?.replace('\\', "/");
            let before = stamp(&path)?;
            let packed = compress(&path, before.0, &copy(&archive.base, &name)?)?;
            kept.push(Kept { path: name, bytes: before.0, packed });
            stamps.push((path, before));
        }
        // A client that went on with this session in the meantime keeps it.
        if stamps.iter().any(|(p, s)| stamp(p).ok().as_ref() != Some(s)) {
            return Err(io::ErrorKind::WouldBlock.into());
        }
        let note = Note {
            title: s.title.clone(),
            prompt: s.prompt.clone(),
            dir: s.dir.clone(),
            branch: s.branch.clone(),
            started: s.started,
            used: s.used,
            agents: s.agents,
            files: kept.clone(),
        };
        write(&archive.note(item)?, |f| f.write_all(&serde_json::to_vec(&note)?))?;
        // From here on the copy counts, if the original can be removed.
        fs::remove_file(log)
    })();
    if let Err(e) = made {
        forget(archive, item, &kept);
        return Err(e);
    }
    for path in &item.files[1..] {
        let _ = path.parent().map(|dir| folder::clear(dir, path));
    }
    Ok(kept.iter().map(|f| f.bytes as i64 - f.packed as i64).sum())
}
/// The copy of a file. A path from a note never leads out of the folder.
fn copy(base: &Path, name: &str) -> io::Result<PathBuf> {
    Ok(base.join(inside(name)?.to_owned() + ".zst"))
}
fn inside(name: &str) -> io::Result<&str> {
    let plain = Path::new(name).components().all(|c| matches!(c, Component::Normal(_)));
    let ok = plain && !name.is_empty() && !(cfg!(windows) && name.contains(':'));
    ok.then_some(name).ok_or(io::ErrorKind::InvalidInput.into())
}
/// Removes the copy of a session, its note first.
fn forget(archive: &Archive, item: &Item, kept: &[Kept]) {
    let base = &archive.base;
    if let Ok(note) = archive.note(item) {
        let _ = fs::remove_file(note);
    }
    for path in kept.iter().filter_map(|f| copy(base, &f.path).ok()) {
        let _ = fs::remove_file(&path);
        // Only folders that are empty now go away.
        let up = path.ancestors().skip(1).take_while(|d| d != base);
        for dir in up {
            if fs::remove_dir(dir).is_err() {
                break;
            }
        }
    }
}
/// Writes a file under another name first, so that half a file never has the right name.
fn write(to: &Path, fill: impl FnOnce(&mut File) -> io::Result<()>) -> io::Result<()> {
    let dir = to.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(dir)?;
    let name = to.file_name().ok_or(io::ErrorKind::InvalidInput)?.to_string_lossy();
    let part = dir.join(format!(".{name}.part"));
    let done = File::create(&part).and_then(|mut f| {
        fill(&mut f)?;
        f.sync_all()
    });
    let done = done.and_then(|_| fs::rename(&part, to));
    if done.is_err() {
        let _ = fs::remove_file(&part);
    }
    done
}
fn compress(from: &Path, size: u64, to: &Path) -> io::Result<u64> {
    write(to, |out| {
        let mut e = zstd::Encoder::new(out, LEVEL)?;
        e.set_pledged_src_size(Some(size))?;
        e.include_checksum(true)?;
        if size > 8 << 20 {
            e.long_distance_matching(true)?;
            e.window_log(WINDOW)?;
        }
        io::copy(&mut Counted::new(File::open(from)?, size), &mut e)?;
        e.finish().map(|_| ())
    })?;
    // Reads it back before the original goes away. The checksum in it covers every byte.
    let back = io::copy(&mut zstd::Decoder::new(File::open(to)?)?, &mut io::sink());
    if back.as_ref().ok() != Some(&size) {
        let _ = fs::remove_file(to);
        return Err(back.err().unwrap_or(io::ErrorKind::WouldBlock.into()));
    }
    Ok(fs::metadata(to)?.len())
}

/// Puts sessions back where their client finds them.
pub fn unpack(at: &Where, items: Vec<Item>) -> Result<Done, String> {
    let (items, rest): (Vec<_>, Vec<_>) = items.into_iter().partition(|i| i.session.packed);
    let need: u64 = items.iter().map(|i| i.session.full).sum();
    let homes = Client::ALL.iter().filter(|c| items.iter().any(|i| i.session.client == **c));
    for home in homes.filter_map(|c| Some(own(*c).archive(at)?.home)) {
        if folder::disk(&home).is_some_and(|(free, _)| free < need + SPARE) {
            return Err("space".into());
        }
    }
    let mut done = each(at, items, unpack_one)?;
    done.skipped += rest.len();
    Ok(done)
}
fn unpack_one(archive: &Archive, item: &Item) -> io::Result<i64> {
    let note = read(&item.files[0]).ok_or(io::ErrorKind::InvalidData)?;
    // The log comes last. Until then the session is still a compressed one.
    for f in note.files.iter().rev() {
        let from = copy(&archive.base, &f.path)?;
        // The new time keeps it from the clean-up of a client that removes old sessions.
        write(&archive.home.join(inside(&f.path)?), |out| {
            let read = Counted::new(File::open(&from)?, f.packed);
            let bytes = io::copy(&mut zstd::Decoder::new(read)?, out)?;
            if bytes == f.bytes {
                Ok(())
            } else {
                Err(io::ErrorKind::InvalidData.into())
            }
        })?;
    }
    forget(archive, item, &note.files);
    Ok(note.files.iter().map(|f| f.packed as i64 - f.bytes as i64).sum())
}
/// Deletes a compressed session.
pub fn remove(archive: &Archive, item: &Item) -> io::Result<i64> {
    let note = read(&item.files[0]).ok_or(io::ErrorKind::InvalidData)?;
    fs::remove_file(&item.files[0])?;
    forget(archive, item, &note.files);
    Ok(item.session.bytes as i64)
}

#[cfg(test)]
pub mod tests {
    use super::*;
    use crate::{index::Index, model::Query};
    const ID: &str = "043d2f56-6a67-42f7-a93e-994e4548f835";

    pub fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("fl-disk-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        fs::canonicalize(dir).unwrap()
    }
    /// Every client has a folder in this one, as the app would send it.
    pub fn at(base: &Path) -> Where {
        let clients = serde_json::json!({
            "claude": base.join("claude"), "temp": base.join("temp"), "codex": base.join("codex"),
            "opencode": [base.join("opencode/opencode.db"), base.join("custom/my.db")],
            "opencodeCache": [base.join("occ")],
        });
        let clients = clients.as_object().unwrap().clone();
        Where { own: base.join("own"), clients, ..Default::default() }
    }
    /// A place with one session of Claude Code that has everything a session can have.
    pub fn world(name: &str) -> (PathBuf, Where) {
        let base = folder(name);
        let at = at(&base);
        let row = |i: usize| {
            format!("{{\"type\":\"user\",\"cwd\":\"/work/app\",\"timestamp\":\"2026-01-01T00:00:0{}Z\",\"message\":{{\"content\":\"line {i} of the work\"}}}}\n", i % 10)
        };
        let text = |n: usize| (0..n).map(row).collect::<String>();
        for (path, data) in [
            (format!("projects/-work-app/{ID}.jsonl"), text(3000)),
            (format!("projects/-work-app/{ID}/subagents/agent-a1.jsonl"), text(200)),
            (format!("projects/-work-app/{ID}/tool-results/x.txt"), "result".into()),
            (format!("file-history/{ID}/abc@v1"), String::new()),
        ] {
            let path = base.join("claude").join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(&path, data).unwrap();
            age(&path, 1);
        }
        (base, at)
    }
    pub fn age(path: &Path, days: u64) {
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(days * 86400);
        File::options().write(true).open(path).unwrap().set_modified(old).unwrap();
    }
    pub fn items(at: &Where) -> Vec<Item> {
        let mut index = Index::default();
        index.read(at);
        let ids = index.ids(&Query::default()).ids;
        index.pick(&ids)
    }
    fn content(base: &Path) -> Vec<(PathBuf, Vec<u8>)> {
        let mut all: Vec<_> = folder::files(&base.join("claude"))
            .into_iter()
            .map(|p| (p.clone(), fs::read(p).unwrap()))
            .collect();
        all.sort();
        all
    }
    #[test]
    fn comes_back_byte_for_byte() {
        let (base, at) = world("pack");
        let before = content(&base);
        let one = items(&at).remove(0);
        assert_eq!((one.session.agents, one.session.packs), (1, true));
        assert_eq!(one.session.dir.as_deref(), Some("/work/app"));
        let size: usize = before.iter().map(|(_, b)| b.len()).sum();
        assert_eq!(one.session.bytes, size as u64);

        let done = pack(&at, vec![one], &HashSet::new()).unwrap();
        assert_eq!((done.done, done.failed, done.skipped), (1, 0, 0), "{done:?}");
        assert!(done.freed > size as i64 / 2);
        assert!(content(&base).is_empty());
        let packed = items(&at).remove(0);
        let s = &packed.session;
        assert_eq!((s.packed, s.full, s.agents), (true, size as u64, 1));
        assert_eq!(s.full - s.bytes, done.freed as u64);
        assert_eq!(s.prompt.as_deref(), Some("line 0 of the work"));
        // The other programs still read it as a log.
        let mut logs = vec![];
        fledgent_scan::files::walk(&base.join("own/archive/claude/projects"), &mut logs, &mut 0);
        assert_eq!(logs.len(), 2);

        let back = unpack(&at, vec![packed]).unwrap();
        assert_eq!((back.done, back.freed), (1, -done.freed));
        assert_eq!(content(&base), before);
        assert!(folder::files(&at.own).is_empty());
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn leaves_a_session_that_runs_or_was_used_just_now() {
        let (base, at) = world("busy");
        let before = content(&base);
        let busy = HashSet::from([format!("claude:{ID}")]);
        assert_eq!(pack(&at, items(&at), &busy).unwrap().skipped, 1);
        fs::write(base.join(format!("claude/projects/-work-app/{ID}/new")), "x").unwrap();
        assert_eq!(pack(&at, items(&at), &HashSet::new()).unwrap().skipped, 1);
        assert_eq!(content(&base).len(), before.len() + 1);
        assert!(folder::files(&at.own).is_empty());
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn a_broken_copy_is_not_taken_for_a_session() {
        let (base, at) = world("broken");
        pack(&at, items(&at), &HashSet::new()).unwrap();
        let log = base.join(format!("own/archive/claude/projects/-work-app/{ID}.jsonl.zst"));
        let mut bytes = fs::read(&log).unwrap();
        let middle = bytes.len() / 2;
        bytes[middle] ^= 0xff;
        fs::write(&log, bytes).unwrap();
        let done = unpack(&at, items(&at)).unwrap();
        assert_eq!((done.done, done.failed), (0, 1));
        // Nothing is lost: the copy stays, and Claude Code gets no half log.
        assert!(log.exists() && items(&at)[0].session.packed);
        assert!(!base.join(format!("claude/projects/-work-app/{ID}.jsonl")).exists());
        fs::remove_dir_all(base).unwrap();
    }
    #[test]
    fn a_note_leads_only_into_its_folders() {
        for bad in ["../x", "/x", "", "a/../../x", "./x"] {
            assert!(inside(bad).is_err(), "{bad}");
        }
        assert!(inside("projects/a/b.jsonl").is_ok());
        #[cfg(windows)]
        assert!(inside("C:/x").is_err() && inside("a:b").is_err());
    }
}
