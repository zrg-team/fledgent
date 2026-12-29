//! Reads files of the project, and nothing else: no way out through a link, no hidden or secret
//! files, and no folders with foreign code.
use crate::{
    js::{self, cut, ensure, object, Result, Wrong},
    pattern,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, DirEntry, File, FileType},
    io::Read,
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
};

pub const LARGE: u64 = 8 << 20;
const TEXT: u64 = 512_000;

fn excluded(name: &str) -> bool {
    pattern!(r"(?i)^(node_modules|vendor|target|build$|dist|__pycache__|venv|id_rsa|id_ed25519|credentials?|secrets?)(\.|$)|\.(pem|key|p12|env|crt|pfx|keystore)$")
        .is_match(name)
}
fn database(name: &str) -> bool {
    pattern!(r"(?i)\.(sqlite3?|db)$").is_match(name)
}
/// Source files that a search looks into.
pub fn is_code(file: &str) -> bool {
    pattern!(r"(?i)\.(jsx?|tsx?|[cm]js|vue|svelte|rb|php|py|go|rs|kt|java|cs|cpp|c|h|sql|swift|sh|dart|css|html)$")
        .is_match(file)
}
/// A path without the sign that Windows puts before a resolved one.
fn plain(path: PathBuf) -> PathBuf {
    let text = path.to_string_lossy();
    match text.strip_prefix(r"\\?\") {
        Some(rest) => match rest.strip_prefix(r"UNC\") {
            Some(share) => PathBuf::from(format!(r"\\{share}")),
            None => PathBuf::from(rest),
        },
        None => path,
    }
}
/// The folder that the program was started in is the project.
pub struct Repo {
    root: PathBuf,
}
impl Repo {
    pub fn new(root: &Path) -> Result<Self> {
        Ok(Repo { root: plain(fs::canonicalize(root)?) })
    }
    /// Where a file or folder of the project is, or nothing when it may not be read.
    fn place(&self, rel: &str, git: bool) -> Result<PathBuf> {
        ensure(!rel.is_empty() && !rel.starts_with('/') && !rel.contains([':', '\0']))?;
        ensure(!cfg!(windows) || !rel.starts_with('\\'))?;
        let parts: Vec<&str> = rel.split(['/', '\\']).collect();
        let mut file = self.root.clone();
        for (i, part) in parts.iter().enumerate() {
            let flows = *part == ".github" && parts.get(1) == Some(&"workflows");
            let internal = i == 0 && if git { *part == ".git" } else { flows };
            ensure(!part.is_empty() && !part.ends_with(['.', ' ']))?;
            ensure(internal || !part.starts_with('.') && !excluded(part))?;
            file.push(part);
        }
        Ok(file)
    }
    pub fn path(&self, rel: &str) -> Result<PathBuf> {
        self.path_in(rel, false)
    }
    fn path_in(&self, rel: &str, git: bool) -> Result<PathBuf> {
        let file = self.place(rel, git)?;
        // Any link on the way would lead to another name.
        ensure(plain(fs::canonicalize(&file)?).as_os_str() == file.as_os_str())?;
        Ok(file)
    }
    pub fn bytes(&self, rel: &str, limit: u64) -> Result<Vec<u8>> {
        self.bytes_in(rel, limit, false)
    }
    fn bytes_in(&self, rel: &str, limit: u64, git: bool) -> Result<Vec<u8>> {
        let path = self.place(rel, git)?;
        let file = opened(&path)?;
        let (about, names) = (file.metadata()?, names(&file)?);
        // Another name of the same file could be anywhere on the computer.
        ensure(about.is_file() && about.len() <= limit && names == 1)?;
        let mut out = Vec::with_capacity(about.len() as usize);
        file.take(about.len()).read_to_end(&mut out)?;
        ensure(out.len() as u64 == about.len())?;
        Ok(out)
    }
    pub fn read(&self, rel: &str) -> Result<String> {
        ensure(!database(rel))?;
        let bytes = self.bytes(rel, TEXT)?;
        ensure(!bytes.contains(&0))?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }
    /// Reads files and gives each to `work`, several at the same time. The answers are in the order
    /// of the files, without one for each that can not be read.
    pub fn each<T: Send>(
        &self,
        files: &[String],
        work: impl Fn(&str, &str) -> T + Sync,
    ) -> Vec<Option<T>> {
        self.many(files, |f| Some(work(f, &self.read(f).ok()?)))
    }
    fn many<T: Send>(&self, files: &[String], work: impl Fn(&String) -> T + Sync) -> Vec<T> {
        let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
        let threads = threads.min(8).min(files.len() / 8);
        if threads < 2 {
            return files.iter().map(work).collect();
        }
        let next = AtomicUsize::new(0);
        let some = || {
            let mut out = vec![];
            loop {
                let i = next.fetch_add(1, Relaxed);
                let Some(file) = files.get(i) else { return out };
                out.push((i, work(file)));
            }
        };
        let mut all: Vec<(usize, T)> = std::thread::scope(|s| {
            let own: Vec<_> = (0..threads).map(|_| s.spawn(some)).collect();
            own.into_iter().flat_map(|t| t.join().expect("a tool does not break")).collect()
        });
        all.sort_unstable_by_key(|x| x.0);
        all.into_iter().map(|x| x.1).collect()
    }
    pub fn files(&self) -> Vec<String> {
        self.files_in("")
    }
    pub fn files_in(&self, base: &str) -> Vec<String> {
        self.walk(base, |file, _| Some(file))
    }
    /// All files with their size, as it is written in their folder.
    pub fn sizes(&self) -> Vec<(String, u64)> {
        self.walk("", |file, entry| Some((file, entry.metadata().ok()?.len())))
    }
    fn walk<T>(&self, base: &str, keep: impl Fn(String, &DirEntry) -> Option<T>) -> Vec<T> {
        let git = base == ".git/refs/heads";
        let (mut queue, mut out) = (vec![base.to_owned()], Vec::new());
        let mut i = 0;
        while i < queue.len() && i < 1000 {
            let rel = queue[i].clone();
            i += 1;
            let dir = if rel.is_empty() { Ok(self.root.clone()) } else { self.path_in(&rel, git) };
            let Some(list) = dir.ok().and_then(|d| entries(&d)) else { continue };
            for (name, kind, about) in list {
                if name.starts_with('.') || excluded(&name) || kind.is_symlink() {
                    continue;
                }
                let entry = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
                if kind.is_dir() && queue.len() < 1000 {
                    queue.push(entry);
                } else if kind.is_file() && !database(&name) {
                    out.extend(keep(entry, &about));
                }
                if out.len() >= 12000 {
                    return out;
                }
            }
        }
        out
    }
    fn git(&self, name: &str) -> Result<String> {
        let bytes = self.bytes_in(&format!(".git/{name}"), TEXT, true)?;
        Ok(js::trim(&String::from_utf8_lossy(&bytes)).to_owned())
    }
    pub fn git_refs(&self) -> Result<Value> {
        let is_hash = |s: &str| pattern!("^[a-f0-9]{40,64}$").is_match(s);
        let head = self.git("HEAD")?;
        let branch = pattern!(r"^ref: refs/heads/(.+)$").captures(&head).map(|c| c[1].to_owned());
        let mut order: Vec<String> = Vec::new();
        let mut hashes: HashMap<String, String> = HashMap::new();
        let mut set = |name: &str, hash: &str| {
            if hashes.insert(name.to_owned(), hash.to_owned()).is_none() {
                order.push(name.to_owned());
            }
        };
        let packed = self.git("packed-refs").unwrap_or_default();
        for line in js::rows(&packed) {
            if let Some(c) = pattern!(r"^([a-f0-9]{40,64}) refs/heads/(.+)$").captures(line) {
                set(&c[2], &c[1]);
            }
        }
        for name in self.files_in(".git/refs/heads").iter().take(500) {
            let hash = self.git(&name[5..])?;
            if is_hash(&hash) {
                set(&name[16..], &hash);
            }
        }
        let commit = match &branch {
            Some(branch) => hashes.get(branch).map(|h| json!(h)),
            None => Some(if is_hash(&head) { json!(head) } else { Value::Null }),
        };
        Ok(js::row([
            ("branch", branch.map(Value::from)),
            ("commit", commit),
            ("branches", Some(json!(order))),
        ]))
    }
    /// The tools that go through all files of the project.
    pub fn scan(&self, tool: &str, query: &str) -> Value {
        let term = query.to_lowercase();
        if tool == "size_by_extension" {
            return sizes(self.sizes());
        }
        let all = self.files();
        match tool {
            "find_files" => {
                let found = all.into_iter().filter(|f| f.to_lowercase().contains(&term));
                json!(found.take(50).collect::<Vec<_>>())
            }
            "duplicate_files" => self.twins(&all),
            _ => json!(self.lines(tool, &term, all)),
        }
    }
    fn twins(&self, all: &[String]) -> Value {
        let mut groups: Vec<Vec<&String>> = Vec::new();
        let mut known: HashMap<[u8; 32], usize> = HashMap::new();
        let all = &all[..all.len().min(500)];
        let sums =
            self.many(all, |f| Some::<[u8; 32]>(Sha256::digest(self.bytes(f, TEXT).ok()?).into()));
        for (f, sum) in all.iter().zip(sums).filter_map(|(f, sum)| Some((f, sum?))) {
            let at = *known.entry(sum).or_insert(groups.len());
            if at == groups.len() {
                groups.push(vec![]);
            }
            groups[at].push(f);
        }
        groups.retain(|g| g.len() > 1);
        json!(groups)
    }
    fn lines(&self, tool: &str, term: &str, all: Vec<String>) -> Vec<String> {
        const MOST: usize = 50;
        let wanted = |f: &String| {
            if tool == "search_docs" {
                pattern!(r"(?i)\.mdx?$").is_match(f)
            } else {
                is_code(f)
            }
        };
        let hit = |line: &str| {
            if tool == "find_todos" {
                pattern!(r"\b(TODO|FIXME|HACK)\b").is_match(line)
            } else {
                line.to_lowercase().contains(term)
            }
        };
        let all: Vec<String> = all.into_iter().filter(wanted).take(300).collect();
        let mut out = Vec::new();
        // In parts, because the first files are often enough.
        for some in all.chunks(64) {
            let found = self.each(some, |f, text| {
                let own = text.split('\n').enumerate().filter(|(_, line)| hit(line));
                let own = own.map(|(i, line)| format!("{f}#L{} {}", i + 1, cut(line, 240)));
                own.take(MOST).collect::<Vec<_>>()
            });
            out.extend(found.into_iter().flatten().flatten());
            if out.len() >= MOST {
                break;
            }
        }
        out.truncate(MOST);
        out
    }
}
fn sizes(all: Vec<(String, u64)>) -> Value {
    let mut rows: Vec<(String, u64, u64)> = Vec::new();
    for (f, size) in &all {
        let end = Some(extension(f).to_lowercase()).filter(|e| !e.is_empty());
        let end = end.unwrap_or_else(|| "(no extension)".into());
        match rows.iter_mut().find(|r| r.0 == end) {
            Some(row) => (row.1, row.2) = (row.1 + 1, row.2 + size),
            None => rows.push((end, 1, *size)),
        }
    }
    rows.sort_by_key(|r| std::cmp::Reverse(r.2));
    object(rows.into_iter().map(|(end, n, size)| (end, json!({ "count": n, "bytes": size }))))
}
/// What is in a folder, in the order that Node gives.
fn entries(dir: &Path) -> Option<Vec<(String, FileType, DirEntry)>> {
    let mut out = Vec::new();
    for e in fs::read_dir(dir).ok()? {
        let e = e.ok()?;
        out.push((e.file_name().to_string_lossy().into_owned(), e.file_type().ok()?, e));
    }
    // Windows gives them in its own order, and other systems in none.
    if !cfg!(windows) {
        out.sort_by(|a, b| a.0.cmp(&b.0));
    }
    Some(out)
}
/// `path.extname`
pub fn extension(file: &str) -> &str {
    let name = file.rsplit('/').next().unwrap_or(file);
    match name.rfind('.') {
        Some(at) if at > 0 && name != ".." => &name[at..],
        _ => "",
    }
}
/// Opens a file that is really at this place. A link on the way would lead to another name, and
/// this is asked of the opened file, so nobody can put a link there in between.
#[cfg(windows)]
fn opened(path: &Path) -> Result<File> {
    use std::os::windows::{ffi::OsStringExt, io::AsRawHandle};
    use windows_sys::Win32::Storage::FileSystem::GetFinalPathNameByHandleW;
    let file = File::open(path)?;
    let mut name = vec![0u16; 1024];
    loop {
        let room = name.len() as u32;
        // SAFETY: the handle belongs to an open file, and the buffer has as much room as we say.
        let size =
            unsafe { GetFinalPathNameByHandleW(file.as_raw_handle(), name.as_mut_ptr(), room, 0) }
                as usize;
        ensure(size > 0)?;
        if size < name.len() {
            name.truncate(size);
            break;
        }
        name.resize(size + 1, 0);
    }
    let real = plain(std::ffi::OsString::from_wide(&name).into());
    ensure(real.as_os_str() == path.as_os_str())?;
    Ok(file)
}
#[cfg(unix)]
fn opened(path: &Path) -> Result<File> {
    ensure(
        fs::symlink_metadata(path)?.is_file()
            && fs::canonicalize(path)?.as_os_str() == path.as_os_str(),
    )?;
    Ok(File::open(path)?)
}
/// How many names a file has.
#[cfg(unix)]
fn names(file: &File) -> Result<u64> {
    use std::os::unix::fs::MetadataExt;
    Ok(file.metadata()?.nlink())
}
#[cfg(windows)]
fn names(file: &File) -> Result<u64> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
    };
    let mut about = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the handle belongs to an open file, and the place for the answer is ours.
    let ok = unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut about) };
    if ok == 0 {
        Err(Wrong)
    } else {
        Ok(about.nNumberOfLinks.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::Desk;
    #[test]
    fn only_files_of_the_project_are_read() {
        let d = Desk::new(
            "reader",
            &[
                ("src/a.ts", "x"),
                (".env", "x"),
                ("key.pem", "x"),
                ("node_modules/a.js", "x"),
                ("app.db", "x"),
                ("zero.txt", "a\0b"),
                (".github/workflows/ci.yml", "x"),
                ("Secrets.json", "x"),
                ("building/b.ts", "y"),
            ],
        );
        let r = &d.repo;
        assert_eq!(r.read("src/a.ts").as_deref(), Ok("x"));
        assert_eq!(r.read("src\\a.ts").is_ok(), true);
        assert!(r.read(".github/workflows/ci.yml").is_ok());
        for bad in [
            "",
            "/a",
            "../a",
            "src/../src/a.ts",
            "./src/a.ts",
            "src//a.ts",
            "src/a.ts.",
            "src/a.ts ",
            "C:/a",
            "src/a.ts:x",
            ".env",
            "key.pem",
            "node_modules/a.js",
            "app.db",
            "zero.txt",
            "Secrets.json",
            ".git/HEAD",
            "src",
            "none.ts",
        ] {
            assert!(r.read(bad).is_err(), "{bad}");
        }
        let mut all = r.files();
        all.sort();
        assert_eq!(all, ["building/b.ts", "src/a.ts", "zero.txt"]);
        assert_eq!(r.files_in(".github/workflows"), [".github/workflows/ci.yml"]);
    }
    #[test]
    fn a_second_name_of_a_file_is_not_followed() {
        let d = Desk::new("names", &[("a.txt", "x"), ("big.txt", &"x".repeat(600_000))]);
        fs::hard_link(d.dir.join("a.txt"), d.dir.join("b.txt")).unwrap();
        assert!(d.repo.read("a.txt").is_err() && d.repo.read("b.txt").is_err());
        assert!(d.repo.read("big.txt").is_err() && d.repo.bytes("big.txt", LARGE).is_ok());
    }
    #[test]
    fn branches_come_from_files_and_from_the_packed_list() {
        let (a, b) = ("a".repeat(40), "b".repeat(40));
        let d = Desk::new(
            "git",
            &[
                (".git/HEAD", "ref: refs/heads/main\n"),
                (
                    ".git/packed-refs",
                    &format!(
                        "# pack-refs\n{b} refs/heads/old\n{b} refs/heads/main\n{b} refs/tags/v1\n"
                    ),
                ),
                (".git/refs/heads/main", &a),
                (".git/refs/heads/fix/one", &b),
            ],
        );
        let v = d.repo.git_refs().unwrap();
        assert_eq!(
            v,
            json!({ "branch": "main", "commit": a, "branches": ["old", "main", "fix/one"] })
        );
        let d = Desk::new("detached", &[(".git/HEAD", &a)]);
        assert_eq!(d.repo.git_refs().unwrap(), json!({ "commit": a, "branches": [] }));
        assert!(Desk::new("no-git", &[]).repo.git_refs().is_err());
    }
    #[test]
    fn a_scan_finds_names_lines_twins_and_sizes() {
        let d = Desk::new(
            "scan",
            &[
                ("README.md", "# One\nInstall it"),
                ("a/copy.md", "# One\nInstall it"),
                ("b.ts", "let x // TODO: y\nlet install"),
                ("LICENSE", "abc"),
            ],
        );
        let ask = |tool, query| d.repo.scan(tool, query);
        assert_eq!(ask("find_files", "readme"), json!(["README.md"]));
        assert_eq!(
            ask("search_docs", "INSTALL"),
            json!(["README.md#L2 Install it", "a/copy.md#L2 Install it"])
        );
        assert_eq!(ask("search_code", "install"), json!(["b.ts#L2 let install"]));
        assert_eq!(ask("find_todos", ""), json!(["b.ts#L1 let x // TODO: y"]));
        assert_eq!(ask("duplicate_files", ""), json!([["README.md", "a/copy.md"]]));
        assert_eq!(
            js::text(&ask("size_by_extension", "")),
            r#"{".md":{"count":2,"bytes":32},".ts":{"count":1,"bytes":28},"(no extension)":{"count":1,"bytes":3}}"#
        );
    }
    #[test]
    fn extensions_are_those_of_node() {
        for (file, end) in [("a/b.test.ts", ".ts"), ("a.b/c", ""), (".gitignore", ""), ("a.", ".")]
        {
            assert_eq!(extension(file), end, "{file}");
        }
    }
}
