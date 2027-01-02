//! The way into the folder of a project. Somebody else can have made what is in it, so it follows no
//! link and reads nothing that is too large or no text.
use crate::{
    form::{about, onto, prose, rules, same},
    project::{path_of, Problem, Project, Texts, Why},
};
use std::{
    fs::{self, File, Metadata, OpenOptions},
    io::{self, ErrorKind, Read},
    path::{Path, PathBuf},
    thread::sleep,
    time::{Duration, SystemTime},
};

/// As for tasks. A project needs a few kilobytes.
pub const LIMIT: usize = 512 << 10;
/// More folders than this are no skills of a project.
const MOST: usize = 1000;
/// An editor can empty a file before it writes the new text. Then the text is there soon.
const EMPTY: [u64; 3] = [5, 15, 30];
/// What the folder in a project is called.
pub const FOLDER: &str = ".fledgent";

/// Where the files of a project are.
#[derive(Clone, Debug)]
pub struct Place {
    /// Links are not followed from here on. What is above belongs to the computer.
    top: PathBuf,
    /// The folder with the files, from there.
    way: Vec<String>,
    /// The data folder of Fledgent, and the folder in it that has what is for nobody else.
    data: PathBuf,
    own: [String; 2],
}
impl Place {
    /// In the data folder of Fledgent, for people who want no new files in their project.
    pub fn managed(data: &Path, id: &str) -> Self {
        let way = ["projects", id, "files"].map(str::to_owned).into();
        let own = ["projects", id].map(str::to_owned);
        Place { top: data.to_owned(), way, data: data.to_owned(), own }
    }
    /// In the folder of the project itself, where people and their other programs find them.
    pub fn in_project(data: &Path, id: &str, root: &Path) -> Self {
        let way = vec![FOLDER.to_owned()];
        Place { top: root.to_owned(), way, ..Self::managed(data, id) }
    }
    /// The folder is somewhere that this program does not look after: another branch can lack it, and
    /// its drive can be away. So nothing makes it again without being asked.
    pub fn is_outside(&self) -> bool {
        self.top != self.data
    }
    /// What is above the files is not there either.
    pub fn is_away(&self) -> bool {
        self.is_outside() && !self.top.is_dir()
    }
    pub fn files(&self) -> PathBuf {
        self.way.iter().fold(self.top.clone(), |dir, part| dir.join(part))
    }
    /// Where this computer keeps what is for nobody else.
    pub fn private(&self) -> PathBuf {
        self.data.join(&self.own[0]).join(&self.own[1])
    }
    /// Where the files of a deleted project stay for a time.
    pub(crate) fn removed(&self, name: &str) -> PathBuf {
        self.data.join("removed").join(name)
    }
    pub(crate) fn make_removed(&self, to: &Path) -> Result<(), Why> {
        let name = to.file_name().unwrap_or_default().to_string_lossy();
        walk(&self.data, ["removed", &*name].into_iter(), true).map(|_| ())
    }
    /// When somebody has written a file last.
    pub fn written_at(&self, path: &str) -> Option<SystemTime> {
        fs::symlink_metadata(self.file(path)).ok()?.modified().ok()
    }
    pub(crate) fn file(&self, path: &str) -> PathBuf {
        path.split('/').fold(self.files(), |dir, part| dir.join(part))
    }
    /// New files are made here, because only a file on the same drive can take the place of another
    /// one at once.
    pub(crate) fn tmp(&self) -> PathBuf {
        self.files().join("tmp")
    }
    /// Checks every folder on the way to a file. With `make`, the missing ones are made.
    pub(crate) fn way_to(&self, folders: &[&str], make: bool) -> Result<bool, Why> {
        walk(&self.top, self.way.iter().map(String::as_str).chain(folders.iter().copied()), make)
    }
    /// Makes a folder for this computer alone.
    pub(crate) fn own_folder(&self, folders: &[&str]) -> Result<(), Why> {
        let own = self.own.iter().map(String::as_str).chain(folders.iter().copied());
        walk(&self.data, own, true).map(|_| ())
    }
}
fn walk<'a>(top: &Path, parts: impl Iterator<Item = &'a str>, make: bool) -> Result<bool, Why> {
    let mut dir = top.to_owned();
    for part in parts {
        dir.push(part);
        let found = match fs::symlink_metadata(&dir) {
            Ok(found) => found,
            Err(e) if e.kind() == ErrorKind::NotFound && make => {
                match fs::create_dir(&dir) {
                    Ok(()) => private(&dir, 0o700),
                    Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
                    Err(e) => return Err(said(&e)),
                }
                fs::symlink_metadata(&dir).map_err(|e| said(&e))?
            }
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(false),
            Err(e) => return Err(said(&e)),
        };
        if found.is_symlink() {
            return Err(Why::Link);
        }
        if !found.is_dir() {
            return Err(Why::Folder);
        }
    }
    Ok(true)
}
/// Only for the user. Windows gives a folder in the home folder these rights by itself, and some
/// drives know no rights.
pub(crate) fn private(path: &Path, mode: u32) {
    #[cfg(unix)]
    {
        let rights = std::os::unix::fs::PermissionsExt::from_mode(mode);
        let _ = fs::set_permissions(path, rights);
    }
    #[cfg(not(unix))]
    let _ = (path, mode);
}
/// What an error of the system means here.
pub(crate) fn said(e: &io::Error) -> Why {
    match (e.kind(), e.raw_os_error()) {
        // Somebody has the file open, or a part of it.
        (_, Some(32 | 33)) if cfg!(windows) => Why::Held,
        (ErrorKind::ResourceBusy, _) => Why::Held,
        (ErrorKind::StorageFull | ErrorKind::QuotaExceeded, _) => Why::Full,
        (ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem, _) => Why::Denied,
        (ErrorKind::NotFound, _) => Why::Missing,
        (ErrorKind::NotADirectory | ErrorKind::IsADirectory, _) => Why::Folder,
        _ => Why::Other(e.to_string()),
    }
}
fn open(file: &Path) -> io::Result<File> {
    let mut way = OpenOptions::new();
    way.read(true);
    // Somebody can put a link there after it was checked.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::custom_flags(&mut way, libc::O_NOFOLLOW | libc::O_NONBLOCK);
    way.open(file)
}
fn is_file(found: &Metadata) -> Result<(), Why> {
    if found.is_symlink() {
        Err(Why::Link)
    } else if !found.is_file() {
        Err(Why::Folder)
    } else {
        Ok(())
    }
}
/// What is in a file, or None when there is none.
pub(crate) fn bytes(file: &Path) -> Result<Option<Vec<u8>>, Why> {
    let mut pause = [5u64, 20, 50].into_iter();
    loop {
        let read = || -> io::Result<Result<Vec<u8>, Why>> {
            if let Err(why) = is_file(&fs::symlink_metadata(file)?) {
                return Ok(Err(why));
            }
            let mut text = vec![];
            let from = open(file)?;
            if let Err(why) = is_file(&from.metadata()?) {
                return Ok(Err(why));
            }
            from.take(LIMIT as u64 + 1).read_to_end(&mut text)?;
            Ok(if text.len() > LIMIT { Err(Why::Large) } else { Ok(text) })
        };
        match read() {
            Ok(text) => return text.map(Some),
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
            // An editor or a virus scanner has it for a moment.
            Err(e) => match (said(&e), pause.next()) {
                (Why::Held, Some(pause)) => sleep(Duration::from_millis(pause)),
                (why, _) => return Err(why),
            },
        }
    }
}
/// The text in some bytes, or the line where they are none.
pub(crate) fn text(bytes: Vec<u8>) -> Result<String, (Why, usize)> {
    let line = |bytes: &[u8]| (Why::NotText, bytes.iter().filter(|b| **b == b'\n').count() + 1);
    if let Some(at) = bytes.iter().position(|b| *b == 0) {
        return Err(line(&bytes[..at]));
    }
    String::from_utf8(bytes).map_err(|e| line(&e.as_bytes()[..e.utf8_error().valid_up_to()]))
}
/// What lies in the folder with the skills, or None when there is no such folder.
pub(crate) fn skills(place: &Place) -> Result<Option<Vec<String>>, Why> {
    if !place.way_to(&["skills"], false)? {
        return Ok(None);
    }
    let list = fs::read_dir(place.file("skills")).map_err(|e| said(&e))?;
    let names = list.flatten().filter_map(|e| e.file_name().into_string().ok());
    let mut names: Vec<String> = names.take(MOST).collect();
    names.sort_unstable();
    Ok(Some(names))
}
/// What is in the folder of a project.
#[derive(Debug, Default)]
pub struct Found {
    pub texts: Texts,
    pub problems: Vec<Problem>,
    /// The folder is not there. That does not mean that somebody has deleted anything: its drive can
    /// be away, and cleaning up with a source control takes it too.
    pub missing: bool,
}
pub fn read(place: &Place) -> Found {
    let mut found = Found::default();
    let mut wrong = |file: &str, line: usize, why: Why| {
        found.problems.push(Problem { file: file.to_owned(), line, why });
    };
    match place.way_to(&[], false) {
        Ok(true) => {}
        Ok(false) => return Found { missing: true, ..found },
        Err(why) => {
            wrong("", 0, why);
            return found;
        }
    }
    let mut paths: Vec<String> = [prose::PATH, about::PATH, rules::PATH].map(str::to_owned).into();
    match skills(place) {
        Ok(None) => {}
        Err(why) => wrong("skills", 0, why),
        Ok(Some(names)) => {
            for name in names {
                match place.way_to(&["skills", &name], false) {
                    Ok(true) => paths.push(format!("skills/{name}/SKILL.md")),
                    // A file beside the skills is no skill.
                    Ok(false) | Err(Why::Folder) => {}
                    Err(why) => wrong(&format!("skills/{name}"), 0, why),
                }
            }
        }
    }
    for path in paths {
        match bytes(&place.file(&path)).map(|all| all.map(text)) {
            Ok(None) => {}
            Ok(Some(Ok(text))) => drop(found.texts.insert(path, text)),
            Ok(Some(Err((why, line)))) => wrong(&path, line, why),
            Err(why) => wrong(&path, 0, why),
        }
    }
    found.problems.sort_by(|a, b| a.file.cmp(&b.file));
    found
}
/// Reads a file again that was empty or not there, because an editor may be about to write it.
pub(crate) fn settled(place: &Place, path: &str, text: Option<&String>) -> Option<String> {
    let mut now = text.cloned();
    for pause in EMPTY {
        if now.as_ref().is_some_and(|text| !text.trim().is_empty()) {
            break;
        }
        sleep(Duration::from_millis(pause));
        now = bytes(&place.file(path)).ok().flatten().and_then(|all| self::text(all).ok());
    }
    now
}
/// Whether one of the problems is about this file, or about a folder that it lies in.
fn named(path: &str, problems: &[Problem]) -> bool {
    let inside = |file: &str| {
        let rest = path.strip_prefix(file);
        file.is_empty() || rest.is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
    };
    problems.iter().any(|p| inside(&p.file))
}
/// What somebody has changed in the files since the app has seen them.
#[derive(Debug, Default)]
pub struct News {
    /// The files with another text, as they are now.
    pub changed: Texts,
    /// Those that had something and are not there any more.
    pub gone: Vec<String>,
    /// What can not be read at all.
    pub problems: Vec<Problem>,
    /// See `Found`.
    pub missing: bool,
}
pub fn news(place: &Place, seen: &Texts) -> News {
    let Found { texts, problems, missing } = read(place);
    let mut news = News { problems, missing, ..News::default() };
    if missing {
        return news;
    }
    let blank = |text: Option<&String>| text.is_none_or(|text| text.trim().is_empty());
    for path in texts.keys().chain(seen.keys().filter(|path| !texts.contains_key(*path))) {
        let (now, before) = (texts.get(path), seen.get(path));
        let equal = match (now, before) {
            (Some(now), Some(before)) => same(path, before, now),
            _ => blank(now) && blank(before),
        };
        if equal || named(path, &news.problems) {
            continue;
        }
        // An editor can be about to write it.
        let now = if blank(now) { settled(place, path, now) } else { now.cloned() };
        match now {
            Some(now) if before.is_some_and(|before| same(path, before, &now)) => {}
            Some(now) => drop(news.changed.insert(path.clone(), now)),
            None => news.gone.push(path.clone()),
        }
    }
    news
}
/// Where the files say something else than the app. The line is the first one that is different.
pub fn compare(place: &Place, wanted: &Texts) -> Vec<Problem> {
    let found = read(place);
    let at = |file: &str, line: usize, why: Why| Problem { file: file.to_owned(), line, why };
    if found.missing {
        let all = (!wanted.is_empty()).then(|| at("", 0, Why::Missing));
        return all.into_iter().collect();
    }
    let mut problems = found.problems;
    let (_, broken) = Project::read(&found.texts);
    problems.extend(broken);
    let mut more = vec![];
    for (path, text) in wanted {
        if named(path, &problems) {
            continue;
        }
        let now = found.texts.get(path);
        if now.is_some_and(|now| same(path, now, text)) {
            continue;
        }
        let now = settled(place, path, now);
        match now {
            None => more.push(at(path, 0, Why::Missing)),
            Some(now) if same(path, &now, text) => {}
            Some(now) => {
                // What would be written is the same file with the text of the app.
                let own = onto(path, &now, text).unwrap_or_else(|_| text.clone());
                let (now, own) = (prose::lines(&now), prose::lines(&own));
                let equal = now.lines().zip(own.lines()).take_while(|(a, b)| a == b).count();
                more.push(at(path, equal + 1, Why::Changed));
            }
        }
    }
    for (path, text) in &found.texts {
        let extra = !wanted.contains_key(path) && !text.trim().is_empty();
        // Small and capital letters can lead to the same folder.
        let known = wanted.keys().any(|own| own.eq_ignore_ascii_case(path));
        if extra && !known && !named(path, &problems) {
            more.push(at(path, 0, Why::Added));
        }
    }
    problems.extend(more);
    problems.sort_by(|a, b| a.file.cmp(&b.file));
    problems
}
/// Whether a file of a project can have this path, so that no other file is ever written.
pub(crate) fn is_path(path: &str) -> bool {
    let own = crate::project::folder_of(path);
    match own {
        Some(folder) => {
            let name = folder.strip_suffix('_').unwrap_or(folder);
            crate::project::is_name(name) && path_of(name) == path
        }
        None => [prose::PATH, about::PATH, rules::PATH].contains(&path),
    }
}
