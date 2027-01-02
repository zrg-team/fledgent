//! Project files are only read over the authenticated app channel. The preview server keeps
//! its own allowlist, even when a file has both a source and a rendered view.
mod lines;
mod manage;
mod workspace;
pub(crate) use workspace::task_folder;

use super::{
    preview::files::{can_open, default_only, end_of, hidden, kind_of, Kind},
    told,
};
use crate::{
    fault,
    fault::Res,
    home::{random, World},
    project::hash,
    written::Choice,
};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::{
    collections::VecDeque,
    fs::{self, File, Metadata, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Arc,
    time::UNIX_EPOCH,
};

const EDIT: usize = 2 << 20;
const PAGE: usize = 1024;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum FilesAsk {
    FilesTaskSettings {
        mode: String,
        folder: Option<String>,
        #[serde(default)]
        agreed: Vec<String>,
    },
    FilesWorkspace { area: String, since: Option<String> },
    FilesWriteNote { area: String, path: String, name: String, revision: String, text: String },
    FilesAddImage { path: String, name: String, data: String },
    FilesRemoveImage { path: String, name: String },
    FilesRemoveTask { path: String, name: String, revision: String },
    FilesImage { src: String },
    FilesList { path: String, from: usize, around: Option<String>, fresh: Option<bool> },
    FilesStatus,
    FilesManage { action: manage::Action, path: String, target: Option<String> },
    FilesOpen { path: String },
    FilesChanges { items: Vec<Check> },
    FilesLines { path: String, stamp: String, from: Option<usize>, line: Option<usize> },
    FilesSave { path: String, revision: String, text: String },
}
#[derive(Deserialize)]
pub struct Check {
    path: String,
    stamp: String,
}

#[derive(Default)]
pub struct Files {
    folders: Mutex<VecDeque<Arc<Folder>>>,
    indexes: lines::Indexes,
    writing: Mutex<()>,
}
impl Files {
    /// `own` is where the instructions, rules and skills of the project are.
    pub fn ask(
        &self,
        world: &World,
        id: &str,
        root: &str,
        own: Choice,
        q: FilesAsk,
    ) -> Res<String> {
        if matches!(
            &q,
            FilesAsk::FilesTaskSettings { .. }
                | FilesAsk::FilesWorkspace { .. }
                | FilesAsk::FilesWriteNote { .. }
                | FilesAsk::FilesAddImage { .. }
                | FilesAsk::FilesRemoveImage { .. }
                | FilesAsk::FilesRemoveTask { .. }
                | FilesAsk::FilesImage { .. }
        ) {
            // A large image does not hold up what is saved meanwhile.
            let _guard = (!matches!(q, FilesAsk::FilesImage { .. })).then(|| self.writing.lock());
            return workspace::request(world, id, root, own, q);
        }
        if matches!(q, FilesAsk::FilesStatus) {
            return told(&super::source::file_status(world, root).unwrap_or_default());
        }
        let root = fs::canonicalize(root).map_err(|_| fault!("folderUnavailable"))?;
        match q {
            FilesAsk::FilesTaskSettings { .. }
            | FilesAsk::FilesWorkspace { .. }
            | FilesAsk::FilesWriteNote { .. }
            | FilesAsk::FilesAddImage { .. }
            | FilesAsk::FilesRemoveImage { .. }
            | FilesAsk::FilesRemoveTask { .. }
            | FilesAsk::FilesImage { .. } => unreachable!(),
            FilesAsk::FilesStatus => unreachable!(),
            FilesAsk::FilesManage { action, path, target } => {
                let _guard = self.writing.lock();
                let result = manage::apply(&root, action, &path, target.as_deref())?;
                self.folders.lock().clear();
                told(&result)
            }
            FilesAsk::FilesList { path, from, around, fresh } => {
                let (dir, meta) = resolve_project(&root, &path, true)?;
                let folder = self.folder(dir, stamp(&meta)?, fresh == Some(true))?;
                told(&folder.page(from, around.as_deref()))
            }
            FilesAsk::FilesOpen { path } => {
                let (file, meta) = resolve_project(&root, &path, false)?;
                told(&open(&path, &file, &meta, false)?)
            }
            FilesAsk::FilesChanges { items } => {
                let mut changed = vec![];
                for item in items {
                    let now = locate(&root, &item.path).and_then(|p| stamp(&fs::metadata(p)?));
                    if now.ok().as_ref() != Some(&item.stamp) {
                        changed.push(item.path);
                    }
                }
                told(&changed)
            }
            FilesAsk::FilesLines { path, stamp: expected, from, line } => {
                let (file, meta) = resolve_project(&root, &path, false)?;
                if stamp(&meta)? != expected {
                    return Err(fault!("fileChanged"));
                }
                self.indexes.read(file, expected, meta.len(), from, line)
            }
            FilesAsk::FilesSave { path, revision, text } => {
                let _guard = self.writing.lock();
                told(&save(&root, &path, &revision, &text)?)
            }
        }
    }

    /// Small directories go to the UI in full. Keep only the sorted names of large ones, so
    /// jumping to a distant row doesn't enumerate the same directory again.
    fn folder(&self, dir: PathBuf, stamp: String, fresh: bool) -> Res<Arc<Folder>> {
        if !fresh {
            let cache = self.folders.lock();
            if let Some(old) = cache.iter().find(|f| f.path == dir && f.stamp == stamp) {
                return Ok(old.clone());
            }
        }
        let mut folders = Vec::new();
        let mut files = Vec::new();
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let Ok(name) = entry.file_name().into_string() else { continue };
            if !valid_part(&name) {
                continue;
            }
            let Ok(kind) = entry.file_type() else { continue };
            if kind.is_dir() {
                folders.push(name);
            } else if kind.is_file() {
                files.push(name);
            }
        }
        folders.sort_by_cached_key(|s| s.to_lowercase());
        files.sort_by_cached_key(|s| s.to_lowercase());
        let count = folders.len();
        folders.extend(files);
        let next = Arc::new(Folder { path: dir, stamp, folders: count, names: folders });
        let mut cache = self.folders.lock();
        cache.retain(|f| f.path != next.path);
        if next.names.len() > PAGE {
            let mut total = next.names.len();
            cache.retain(|f| {
                total += f.names.len();
                total <= 500_000
            });
            cache.push_front(next.clone());
        }
        Ok(next)
    }
}

struct Folder {
    path: PathBuf,
    stamp: String,
    folders: usize,
    names: Vec<String>,
}
#[derive(Serialize)]
struct Page<'a> {
    stamp: &'a str,
    total: usize,
    folders: usize,
    from: usize,
    names: &'a [String],
    #[serde(skip_serializing_if = "Option::is_none")]
    index: Option<usize>,
}
impl Folder {
    fn page(&self, start: usize, around: Option<&str>) -> Page<'_> {
        let total = self.names.len();
        let index = around.and_then(|name| {
            let key = name.to_lowercase();
            let find = |names: &[String]| {
                let at = names.partition_point(|s| s.to_lowercase() < key);
                (at..names.len())
                    .take_while(|i| names[*i].to_lowercase() == key)
                    .find(|i| names[*i] == name)
            };
            let (dirs, files) = self.names.split_at(self.folders);
            find(dirs).or_else(|| find(files).map(|i| self.folders + i))
        });
        let from = (index.unwrap_or(start) / PAGE * PAGE).min(total);
        Page {
            stamp: &self.stamp,
            total,
            folders: self.folders,
            from,
            names: &self.names[from..(from + PAGE).min(total)],
            index,
        }
    }
}

/// A single name in the Files tree. A leading dot is part of the name.
fn valid_part(part: &str) -> bool {
    !matches!(part, "" | "." | "..") && !part.contains([':', '\\', '\0'])
}

/// Compare the canonical name too. Never follow a link, junction or Windows short-name alias
/// to edit a different file. A verbatim Windows root needs native separators.
fn locate(root: &Path, name: &str) -> Res<PathBuf> {
    if name.is_empty() {
        return Ok(root.to_owned());
    }
    let mut file = root.to_owned();
    for part in name.split('/') {
        if !valid_part(part) {
            return Err(fault!("resultGone"));
        }
        file.push(part);
    }
    if fs::canonicalize(&file).ok().as_ref() != Some(&file) {
        return Err(fault!("resultGone"));
    }
    Ok(file)
}

/// Other callers, including generated previews and team attachments, exclude hidden paths.
pub(super) fn resolve(root: &Path, name: &str, folder: bool) -> Res<(PathBuf, Metadata)> {
    if name.split('/').any(hidden) {
        return Err(fault!("resultGone"));
    }
    resolve_project(root, name, folder)
}

pub(super) fn resolve_project(root: &Path, name: &str, folder: bool) -> Res<(PathBuf, Metadata)> {
    let path = locate(root, name)?;
    let meta = fs::symlink_metadata(&path)?;
    if !(if folder { meta.is_dir() } else { meta.is_file() }) {
        return Err(fault!("resultGone"));
    }
    Ok((path, meta))
}
fn stamp(meta: &Metadata) -> Res<String> {
    let time = meta.modified()?.duration_since(UNIX_EPOCH).unwrap_or_default();
    Ok(format!("{}-{}", meta.len(), time.as_nanos()))
}

#[derive(Serialize)]
pub(super) struct Opened<'a> {
    path: &'a str,
    kind: &'static str,
    size: u64,
    at: u128,
    stamp: String,
    external: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    source: Option<Source>,
}
#[derive(Serialize)]
#[serde(untagged)]
enum Source {
    Small { text: String, revision: String },
    Large { paged: bool },
}
fn bytes(file: &Path, limit: usize) -> Res<Vec<u8>> {
    let mut data = Vec::new();
    File::open(file)?.take(limit as u64).read_to_end(&mut data)?;
    Ok(data)
}
/// Use the same path checks, paging and default-app rules in Running as in Files.
/// An inline diff already includes the source, so don't read or send it twice.
pub(super) fn changed<'a>(root: &str, path: &'a str, inline: bool) -> Res<Opened<'a>> {
    let (file, meta) = resolve(&fs::canonicalize(root)?, path, false)?;
    open(path, &file, &meta, inline)
}

/// How a text file starts that the user has chosen for a question.
/// At least `most` characters, or all of it. Also says whether it goes on.
pub fn start_of(root: &str, path: &str, most: usize) -> Res<(String, bool)> {
    let (file, _) = resolve(&fs::canonicalize(root)?, path, false)?;
    let limit = most * 4 + 4;
    let data = bytes(&file, limit)?;
    let text = match std::str::from_utf8(&data) {
        Ok(text) => text,
        // It was cut in the middle of a character.
        Err(e) if data.len() == limit && e.error_len().is_none() => {
            std::str::from_utf8(&data[..e.valid_up_to()]).unwrap_or_default()
        }
        Err(_) => return Err(fault!("fileNotText")),
    };
    if text.contains('\0') {
        return Err(fault!("fileNotText"));
    }
    Ok((text.strip_prefix('\u{feff}').unwrap_or(text).to_owned(), data.len() == limit))
}

fn open<'a>(path: &'a str, file: &Path, meta: &Metadata, inline: bool) -> Res<Opened<'a>> {
    let kind = kind_of(path);
    let mut source = None;
    let size = meta.len();
    if !inline
        && (matches!(kind, None | Some(Kind::Text | Kind::Page))
            || matches!(end_of(path).as_str(), "svg" | "obj" | "gltf"))
    {
        let large = size > EDIT as u64;
        let data = bytes(file, if large { 8192 } else { EDIT + 1 })?;
        if !large && data.len() as u64 != size {
            return Err(fault!("fileChanged"));
        }
        if !data.contains(&0) {
            source = match std::str::from_utf8(&data) {
                // A sample can end in the middle of a character.
                Err(error) if large && error.error_len().is_none() => {
                    Some(Source::Large { paged: true })
                }
                Err(_) => None,
                Ok(_)
                    if large
                        || memchr::memchr_iter(b'\n', &data).nth(100_000).is_some()
                        || memchr::memchr_iter(b'\r', &data).nth(100_000).is_some() =>
                {
                    Some(Source::Large { paged: true })
                }
                Ok(text) => Some(Source::Small {
                    revision: hash(&data),
                    text: text.strip_prefix('\u{feff}').unwrap_or(text).to_owned(),
                }),
            };
        }
    }
    // Hidden paths stay off the preview server. Show source or the local file actions instead.
    let kind = if path.split('/').any(hidden) { None } else { kind };
    let kind = match kind {
        Some(Kind::Text) => "text",
        Some(Kind::Page) => "page",
        Some(Kind::Pdf) => "pdf",
        Some(Kind::Picture) => "picture",
        Some(Kind::Model) => "model",
        Some(Kind::Video) => "video",
        Some(Kind::Sound) => "sound",
        None if default_only(path) => "file",
        None if inline || source.is_some() => "code",
        None => "file",
    };
    let at = meta.modified()?.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    Ok(Opened { path, kind, size, at, stamp: stamp(meta)?, external: can_open(path), source })
}

#[derive(Serialize)]
struct Version {
    size: usize,
    stamp: String,
    revision: String,
}
/// Replace an existing text only. Never write through a link or truncate the original on a
/// failed save. Check the bytes as two writers can have the same size and modification time.
fn save(root: &Path, path: &str, revision: &str, text: &str) -> Res<Version> {
    let (file, meta) = resolve_project(root, path, false)?;
    if meta.len() > EDIT as u64 || meta.permissions().readonly() || text.contains('\0') {
        return Err(fault!("fileCannotSave"));
    }
    let old = bytes(&file, EDIT + 1)?;
    if hash(&old) != revision {
        return Err(fault!("fileChanged"));
    }
    if old.contains(&0) || std::str::from_utf8(&old).is_err() {
        return Err(fault!("fileNotText"));
    }
    let bom = if old.starts_with(b"\xef\xbb\xbf") { "\u{feff}" } else { "" };
    let data = [bom, text].concat();
    if data.len() > EDIT {
        return Err(fault!("fileCannotSave"));
    }
    let temp = file.with_file_name(format!(".fledgent-{}", random(12)));
    let mut opts = OpenOptions::new();
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let mut out = opts.write(true).create_new(true).open(&temp)?;
    let result = (|| {
        out.write_all(data.as_bytes())?;
        out.set_permissions(meta.permissions())?;
        out.sync_all()?;
        drop(out);
        // Windows can briefly deny replacement just after a file is created.
        // Check both identity and content again after every wait.
        let mut delay = 10;
        loop {
            let (current, now) = resolve_project(root, path, false)?;
            if file != current || stamp(&now)? != stamp(&meta)? || bytes(&current, EDIT + 1)? != old
            {
                return Err(fault!("fileChanged"));
            }
            match fs::rename(&temp, &file) {
                Ok(()) => break,
                Err(e)
                    if cfg!(windows)
                        && matches!(e.raw_os_error(), Some(5 | 32))
                        && delay <= 640 =>
                {
                    std::thread::sleep(std::time::Duration::from_millis(delay));
                    delay *= 2;
                }
                Err(e) => return Err(e.into()),
            }
        }
        Ok(Version { size: data.len(), stamp: stamp(&fs::metadata(file)?)?, revision: hash(data) })
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;

    #[test]
    fn page_a_large_directory_and_locate_a_search_hit() {
        let names = (0..100_000).map(|n| format!("name-{n:06}")).collect();
        let dir = Folder { path: PathBuf::new(), stamp: String::new(), folders: 4000, names };
        assert_eq!(dir.page(0, None).names.len(), PAGE);
        let page = dir.page(0, Some("name-098765"));
        assert_eq!(page.index, Some(98_765));
        assert_eq!(page.names[98_765 - page.from], "name-098765");
        assert!(dir.page(usize::MAX, None).names.is_empty());
    }

    #[test]
    fn a_link_cannot_change_the_destination_of_an_edit() {
        let desk = Desk::new("file-link");
        desk.write("project/test.txt", "text");
        let outside = desk.write("other/test.txt", "text");
        crate::testing::link(&desk.at("other"), &desk.at("project/link"));
        let root = fs::canonicalize(desk.at("project")).unwrap();
        for path in ["../other/test.txt", "link/test.txt", "/test.txt", "test.txt:stream"] {
            assert!(save(&root, path, &hash("text"), "new").is_err(), "{path}");
        }
        assert_eq!(fs::read_to_string(outside).unwrap(), "text");
    }
}
