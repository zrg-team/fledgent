//! Reads a file again only when it has changed, and writes one without a moment when it is broken.
use rayon::prelude::*;
use std::{
    collections::BTreeMap,
    collections::HashMap,
    fs, io,
    path::{Path, PathBuf},
    sync::Arc,
    time::UNIX_EPOCH,
};

/// No memory is this large. Reading one would only take time.
const MOST: u64 = 2 << 20;

#[derive(Clone)]
pub struct Text {
    pub text: Arc<str>,
    pub at: i64,
    size: u64,
}
/// How large a file is and when it was written, as the list of its folder says.
pub type Stamp = Option<(u64, i64)>;
#[derive(Default)]
pub struct Files {
    known: HashMap<PathBuf, Text>,
}
pub fn millis(m: &fs::Metadata) -> i64 {
    let since = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok());
    since.map_or(0, |d| d.as_millis() as i64)
}
impl Files {
    /// Reads all of these at once and forgets the others. Tells what they are, for a comparison.
    /// One whose folder says that it is as before is not opened, which costs far more than the list.
    pub fn look(&mut self, paths: BTreeMap<PathBuf, Stamp>) -> Vec<(PathBuf, u64, i64)> {
        let mut old = std::mem::take(&mut self.known);
        let mut open = Vec::new();
        for (path, stamp) in paths {
            match stamp.zip(old.get(&path)).is_some_and(|(s, t)| s == (t.size, t.at)) {
                true => self.known.extend(old.remove_entry(&path)),
                false => open.push(path),
            }
        }
        let read = |path: PathBuf| {
            let m = fs::metadata(&path).ok().filter(|m| m.is_file() && m.len() <= MOST)?;
            let (size, at) = (m.len(), millis(&m));
            let same = old.get(&path).filter(|t| t.size == size && t.at == at);
            let text = match same {
                Some(t) => t.clone(),
                None => {
                    let bytes = fs::read(&path).ok()?;
                    Text { text: String::from_utf8_lossy(&bytes).into(), at, size }
                }
            };
            Some((path, text))
        };
        // A few files are read faster than other threads wake up.
        if open.len() < 32 {
            self.known.extend(open.into_iter().filter_map(read));
        } else {
            self.known.par_extend(open.into_par_iter().filter_map(read));
        }
        let mut all: Vec<_> = self.known.iter().map(|(p, t)| (p.clone(), t.size, t.at)).collect();
        all.sort_unstable();
        all
    }
    pub fn get(&self, path: &Path) -> Option<&Text> {
        self.known.get(path)
    }
    pub fn text(&self, path: &Path) -> &str {
        self.get(path).map_or("", |t| &t.text)
    }
    pub fn has(&self, path: &Path) -> bool {
        self.known.contains_key(path)
    }
}
/// A Markdown file somewhere below a folder, as the lists of the folders say.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct File {
    /// Its path from there.
    pub name: PathBuf,
    pub size: u64,
    pub at: i64,
}
/// The Markdown files in a folder, a few levels deep, without opening any of them.
pub fn listing(dir: &Path, links: bool, deep: usize) -> Vec<File> {
    let mut out = Vec::new();
    list_into(&mut out, dir, Path::new(""), links, deep, false);
    out
}
/// Member folders are a separate source, never a part of project memory.
pub fn project_notes(dir: &Path) -> Vec<File> {
    let mut out = Vec::new();
    list_into(&mut out, dir, Path::new(""), false, 2, true);
    out
}
fn list_into(
    out: &mut Vec<File>,
    dir: &Path,
    below: &Path,
    links: bool,
    deep: usize,
    project: bool,
) {
    let Ok(list) = fs::read_dir(dir) else { return };
    let mut all: Vec<_> = list.flatten().map(|e| (e.file_name(), e)).collect();
    all.sort_unstable_by(|a, b| a.0.cmp(&b.0));
    for (own, e) in all {
        if project && own.eq_ignore_ascii_case("members") {
            continue;
        }
        let Ok(kind) = e.file_type() else { continue };
        let is_link = kind.is_symlink();
        if is_link && !links {
            continue;
        }
        let is_note = Path::new(&own).extension().is_some_and(|e| e.eq_ignore_ascii_case("md"));
        if !(is_note || is_link || kind.is_dir()) {
            continue;
        }
        // What a link leads to can change without a sign in this folder.
        let about = if is_link { fs::metadata(e.path()) } else { e.metadata() };
        let Ok(m) = about else { continue };
        if m.is_dir() {
            if deep > 0 {
                list_into(out, &e.path(), &below.join(own), links, deep - 1, false);
            }
        } else if is_note && m.is_file() && m.len() <= MOST {
            out.push(File { name: below.join(own), size: m.len(), at: millis(&m) });
        }
    }
}
/// What these files say, in the same order.
pub fn open_all(paths: Vec<PathBuf>) -> Vec<Option<String>> {
    let read = |path: PathBuf| Some(String::from_utf8_lossy(&fs::read(path).ok()?).into_owned());
    // A few files are read faster than other threads wake up.
    if paths.len() < 32 {
        return paths.into_iter().map(read).collect();
    }
    paths.into_par_iter().map(read).collect()
}
/// The folders in a folder. `links` also counts the ones that are only linked.
pub fn folders(dir: &Path, links: bool) -> Vec<PathBuf> {
    entries(dir, links).into_iter().filter(|e| e.1).map(|e| e.0).collect()
}
/// All Markdown files in a folder, a few levels deep.
pub fn markdown(dir: &Path, links: bool, deep: usize) -> Vec<(PathBuf, Stamp)> {
    let mut out = Vec::new();
    for (path, is_dir, stamp) in entries(dir, links) {
        if is_dir {
            if deep > 0 {
                out.extend(markdown(&path, links, deep - 1));
            }
        } else if path.extension().is_some_and(|e| e.eq_ignore_ascii_case("md")) {
            out.push((path, stamp));
        }
    }
    out
}
fn entries(dir: &Path, links: bool) -> Vec<(PathBuf, bool, Stamp)> {
    let Ok(list) = fs::read_dir(dir) else { return vec![] };
    let mut out: Vec<_> = list
        .flatten()
        .filter_map(|e| {
            let kind = e.file_type().ok()?;
            let path = e.path();
            if kind.is_symlink() {
                // What it leads to can change without a sign in this folder.
                return links.then(|| {
                    (path.is_dir() || path.is_file()).then(|| (path.clone(), path.is_dir(), None))
                })?;
            }
            let stamp = e.metadata().ok().map(|m| (m.len(), millis(&m)));
            Some((path, kind.is_dir(), stamp))
        })
        .collect();
    out.sort_unstable();
    out
}
/// Several running clients use distinct memory processes. Atomic file replacement
/// protects readers, and a short OS lock prevents concurrent read-modify-write loss.
pub fn change_lock(dir: &Path) -> Result<fs::File, String> {
    let lock = || -> io::Result<fs::File> {
        fs::create_dir_all(dir)?;
        let file = fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .read(true)
            .open(dir.join("changes.lock"))?;
        file.lock()?;
        Ok(file)
    };
    lock().map_err(|e| format!("write {}", e.kind()))
}
/// The text of a file now, or None when there is none.
pub fn now(path: &Path) -> io::Result<Option<String>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(String::from_utf8_lossy(&bytes).into_owned())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}
/// Writes a new file beside the old one and then puts it in its place.
pub fn write(path: &Path, text: &str) -> io::Result<()> {
    // Behind a link is the file that the user keeps somewhere else. The link stays.
    let real = fs::canonicalize(path).unwrap_or_else(|_| path.to_owned());
    let (Some(dir), Some(name)) = (real.parent(), real.file_name()) else {
        return Err(io::ErrorKind::InvalidInput.into());
    };
    fs::create_dir_all(dir)?;
    let temp = dir.join(format!(".{}.{}.tmp", name.to_string_lossy(), std::process::id()));
    let done = fs::write(&temp, text)
        .and_then(|()| match fs::metadata(&real) {
            Ok(old) => fs::set_permissions(&temp, old.permissions()),
            Err(_) => Ok(()),
        })
        .and_then(|()| put(&temp, &real));
    if done.is_err() {
        let _ = fs::remove_file(&temp);
    }
    done
}
/// Puts a new file in the place of an old one. On Windows, a virus scanner can still hold one that was
/// written a moment ago, so it is tried again for about a second.
fn put(temp: &Path, real: &Path) -> io::Result<()> {
    let mut wait = 10;
    loop {
        match fs::rename(temp, real) {
            Err(e) if cfg!(windows) && matches!(e.raw_os_error(), Some(5 | 32)) && wait <= 640 => {
                std::thread::sleep(std::time::Duration::from_millis(wait));
                wait *= 2;
            }
            done => return done,
        }
    }
}
/// A path without the sign that Windows puts before a resolved one.
pub fn shown(path: &Path) -> String {
    let text = path.to_string_lossy();
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_file_is_only_opened_when_its_folder_says_that_it_changed() {
        let dir = std::env::temp_dir().join(format!("fl-memory-files-{}", std::process::id()));
        fs::create_dir_all(dir.join("deep")).unwrap();
        fs::write(dir.join("a.md"), "one").unwrap();
        fs::write(dir.join("deep/b.MD"), "two").unwrap();
        fs::write(dir.join("c.txt"), "three").unwrap();
        let list = |deep| markdown(&dir, false, deep).into_iter().collect::<BTreeMap<_, _>>();
        assert_eq!((list(0).len(), list(1).len()), (1, 2));
        let mut files = Files::default();
        let before = list(1);
        let first = files.look(before.clone());
        assert_eq!(files.text(&dir.join("deep/b.MD")), "two");
        // The size and time of the folder are those of the file itself.
        let own: Vec<_> =
            before.iter().map(|(p, s)| (p.clone(), s.unwrap().0, s.unwrap().1)).collect();
        assert_eq!(first, own);
        // Nobody opens it, so nobody notices that it is gone. Only the folder tells that.
        fs::remove_file(dir.join("a.md")).unwrap();
        assert_eq!(files.look(before), first);
        assert_eq!(files.look(list(1)).len(), 1);
        fs::write(dir.join("deep/b.MD"), "longer").unwrap();
        files.look(list(1));
        assert_eq!(files.text(&dir.join("deep/b.MD")), "longer");
        fs::remove_dir_all(&dir).unwrap();
    }
}
