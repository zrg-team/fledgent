//! What somebody works on one by one in a project: its pictures, its videos or its texts, each with its
//! versions. A message about one of them keeps the version and the place that were on the screen, and its
//! answer says what came of it. Nothing here writes into the folder of the project, except for the way back.
//!
//! Everything that the user decides here is in files: the versions are files of the project, `project.json`
//! says which of them is approved, and the chat keeps what each message was about.
use super::{
    asks::ResultSession,
    preview::files::{end_of, kind_of, text_of, within, Found, Kind as Shown},
    Service,
};
use crate::{
    contracts::{limit, ALL},
    fault,
    fault::Res,
    helpers::{ask, fields},
    home::{private, World},
    paths::join,
    project::hash,
    store::Store,
    types::{Agent, ApprovedWork},
};
use fledgent_files as files;
use fledgent_js as js;
use parking_lot::Mutex;
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{ErrorKind, Read},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

/// The main agent of a project in a chat about a work, see `packages/contracts/team.ts`.
pub(crate) const MAIN: &str = "_main";
/// So many works are listed. More than these are parts of something else.
const LISTED: usize = 300;
/// A larger file gets no private copy.
const KEPT: u64 = 200 << 20;
/// So many new files are linked to one answer.
const MADE: usize = 12;

#[derive(Deserialize, Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Picture,
    Video,
    Text,
}
impl Kind {
    fn of(file: &str) -> Option<Self> {
        Some(match kind_of(file)? {
            Shown::Picture => Kind::Picture,
            Shown::Video => Kind::Video,
            // Tables and subtitles belong to something else.
            Shown::Text if matches!(&*end_of(file), "md" | "markdown" | "txt") => Kind::Text,
            _ => return None,
        })
    }
}
#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum WorkAsk {
    WorkLook { kind: Kind },
    WorkApprove { kind: Kind, item: String, file: String, stamp: String, on: bool },
    WorkBack { key: String },
}

/// The work that a file belongs to, and which version of it that is: `cover-v3.png` is the third of
/// `cover.png`. `mark` is what stands before the number.
struct Name<'a> {
    key: String,
    base: &'a str,
    mark: &'a str,
    n: Option<u32>,
    end: &'a str,
}
fn name_of(file: &str) -> Name<'_> {
    let (folder, name) = file.rsplit_once('/').map_or(("", file), |(folder, name)| (folder, name));
    let (stem, end) = name.rsplit_once('.').unwrap_or((name, ""));
    let found = js::pattern!(r"^(.+?)([-_. ]?[vV])(\d{1,4})$").captures(stem);
    let part = |n: usize| found.as_ref().and_then(|c| c.get(n)).map(|m| m.as_str());
    // A word that only ends with a letter and a number, such as `mpv2`, is no version.
    let marked = part(2).filter(|mark| mark.len() > 1);
    let (base, mark, n) = match marked {
        Some(mark) => (part(1).unwrap_or(stem), mark, part(3).and_then(|n| n.parse().ok())),
        None => (stem, "-v", None),
    };
    let key = [folder, if folder.is_empty() { "" } else { "/" }, base, ".", end].concat();
    Name { key, base, mark, n, end }
}
fn stamp(is: &fs::Metadata) -> String {
    let at = is.modified().ok().and_then(|at| at.duration_since(UNIX_EPOCH).ok());
    format!("{}-{}", at.map_or(0, |at| at.as_millis()), is.len())
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Version {
    file: String,
    n: u32,
    at: u64,
    size: u64,
    stamp: String,
}
#[derive(Serialize, Debug, PartialEq)]
struct Approved {
    file: String,
    same: bool,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Item {
    key: String,
    name: String,
    versions: Vec<Version>,
    #[serde(skip_serializing_if = "Option::is_none")]
    approved: Option<Approved>,
}
#[derive(Serialize, Debug)]
pub struct List {
    items: Vec<Item>,
    more: usize,
}
#[derive(Deserialize)]
struct Seen {
    path: String,
    size: u64,
    at: u64,
}

/// Puts the versions of each work together. The work that was changed last comes first.
fn grouped(files: Vec<Seen>) -> Vec<Item> {
    let mut all: Vec<Item> = vec![];
    let mut known: HashMap<String, usize> = HashMap::new();
    for Seen { path, size, at } in files {
        let name = name_of(&path);
        let place = *known.entry(name.key.clone()).or_insert_with(|| {
            let base = name.base.to_owned();
            all.push(Item { key: name.key.clone(), name: base, versions: vec![], approved: None });
            all.len() - 1
        });
        let (n, stamp) = (name.n.unwrap_or(1), format!("{at}-{size}"));
        all[place].versions.push(Version { file: path, n, at, size, stamp });
    }
    for item in &mut all {
        item.versions.sort_by(|a, b| a.n.cmp(&b.n).then(a.at.cmp(&b.at)));
    }
    let last = |item: &Item| item.versions.iter().map(|v| v.at).max();
    all.sort_by(|a, b| last(b).cmp(&last(a)).then_with(|| a.key.cmp(&b.key)));
    all
}
fn found(world: &World, root: &str, kind: Kind) -> Res<Vec<Item>> {
    let mut files: Vec<Seen> =
        ask(world, "scan", fields(json!({ "works": root, "kind": kind })), None)?;
    if kind == Kind::Text {
        // What the clients are told is no work. The page with the instructions has it.
        let told = |path: &str| {
            let name = path.rsplit('/').next().unwrap_or(path);
            ALL.clients.values().any(|c| c.guides.iter().any(|guide| guide == name))
        };
        files.retain(|file| !told(&file.path));
    }
    Ok(grouped(files))
}
/// What is in files that were approved and have another time by now, such as after a checkout. Each is read
/// once, by its place and its stamp.
#[derive(Default)]
pub(super) struct Sums(Mutex<HashMap<String, String>>);
impl Sums {
    fn of(&self, kind: Kind, file: &str, stamp: &str) -> Res<String> {
        let key = format!("{stamp} {file}");
        if let Some(sum) = self.0.lock().get(&key) {
            return Ok(sum.clone());
        }
        let sum = sum(kind, file)?;
        let mut all = self.0.lock();
        if all.len() >= limit("maxApproved") {
            all.clear();
        }
        all.insert(key, sum.clone());
        Ok(sum)
    }
}
/// The same on every computer. Source control can change the ends of the lines of a text, so they do not
/// count there.
fn sum(kind: Kind, file: &str) -> Res<String> {
    if kind == Kind::Text {
        let text = fs::read(file)?;
        let ends = |n: usize| text[n] == b'\r' && text.get(n + 1) == Some(&b'\n');
        return Ok(hash(
            (0..text.len()).filter(|n| !ends(*n)).map(|n| text[n]).collect::<Vec<_>>(),
        ));
    }
    let (mut from, mut sum) = (fs::File::open(file)?, Sha256::new());
    let mut part = vec![0; 1 << 20];
    loop {
        match from.read(&mut part) {
            Ok(0) => return Ok(crate::home::hex(&sum.finalize())),
            Ok(n) => sum.update(&part[..n]),
            Err(e) if e.kind() == ErrorKind::Interrupted => {}
            Err(e) => return Err(e.into()),
        }
    }
}
/// Adds what the user has approved. A file that says something else than then is marked as changed. When
/// two people have approved different versions of one work, the later version counts.
fn marked(app: &Service, a: &Agent, kind: Kind, items: &mut [Item]) {
    for own in a.approved.iter().flatten() {
        let key = name_of(&own.file).key;
        let Some(item) = items.iter_mut().find(|x| x.key == key) else { continue };
        let at = |file: &str| item.versions.iter().position(|v| v.file == file);
        let Some(place) = at(&own.file) else { continue };
        if item.approved.as_ref().is_some_and(|other| at(&other.file) > Some(place)) {
            continue;
        }
        let version = &item.versions[place];
        let size = |stamp: &str| stamp.rsplit('-').next().map(str::to_owned);
        let same = match &own.stamp {
            Some(was) if *was == version.stamp => true,
            // No need to read a large file again and again while it is written.
            Some(was) if kind != Kind::Text && size(was) != size(&version.stamp) => false,
            _ => within(&a.root, &own.file)
                .and_then(|found| app.sums.of(kind, &found.file, &version.stamp).ok())
                .is_some_and(|sum| sum == own.sha256),
        };
        item.approved = Some(Approved { file: own.file.clone(), same });
    }
}
fn look(app: &Service, a: &Agent, kind: Kind) -> Res<List> {
    let mut items = found(&app.world, &a.root, kind)?;
    let more = items.len().saturating_sub(LISTED);
    items.truncate(LISTED);
    marked(app, a, kind, &mut items);
    Ok(List { items, more })
}
/// Keeps in the project which version of a work counts, and so in its `project.json`. Without a version
/// it is none.
fn approve(app: &Service, a: &Agent, item: &str, own: Option<ApprovedWork>) -> Res<Agent> {
    let (a, ()) = app.pool.get()?.commit(&a.id, |x| {
        let all = x.approved.get_or_insert_default();
        all.retain(|other| name_of(&other.file).key != item);
        if let Some(own) = own {
            let most = limit("maxApproved");
            if all.len() >= most {
                return Err(fault!("workFull", count = most));
            }
            // In the order of their paths, so that two people who approve something rarely meet.
            let at = all.iter().position(|other| other.file > own.file).unwrap_or(all.len());
            all.insert(at, own);
        }
        // An empty list stays here, because without one it is an older Fledgent that has left it out.
        Ok(())
    })?;
    Ok(a)
}
/// A version as the user has it on the screen. Nothing that changed meanwhile goes along unseen.
fn seen(root: &str, item: &str, file: &str, was: &str) -> Res<Found> {
    js::ensure(name_of(file).key == item)?;
    let found = within(root, file).filter(|x| x.is.is_file()).ok_or_else(|| fault!("workGone"))?;
    if stamp(&found.is) != was {
        return Err(fault!("workChanged"));
    }
    Ok(found)
}

pub(super) fn request(app: &Service, a: &Agent, q: WorkAsk) -> Res<Value> {
    match q {
        WorkAsk::WorkLook { kind } => Ok(serde_json::to_value(look(app, a, kind)?)?),
        WorkAsk::WorkApprove { kind, item, file, stamp, on } => {
            let own = match on {
                false => None,
                true => {
                    js::ensure(Kind::of(&file) == Some(kind))?;
                    let sha256 = sum(kind, &seen(&a.root, &item, &file, &stamp)?.file)?;
                    // Somebody can have written it while it was read.
                    seen(&a.root, &item, &file, &stamp)?;
                    Some(ApprovedWork { file, sha256, stamp: Some(stamp) })
                }
            };
            let a = approve(app, a, &item, own)?;
            let all = look(app, &a, kind)?.items;
            Ok(json!(all.into_iter().find(|x| x.key == item).ok_or_else(|| fault!("workGone"))?))
        }
        WorkAsk::WorkBack { key } => Ok(json!(back(app, a, &key)?)),
    }
}

/// A point, a time or a passage. `packages/contracts/work.ts` has the same.
#[derive(Deserialize, Serialize, Clone)]
#[serde(tag = "kind", rename_all = "lowercase")]
enum Place {
    Point {
        x: f64,
        y: f64,
    },
    Time {
        from: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        to: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        name: Option<String>,
    },
    Text {
        start: usize,
        end: usize,
        text: String,
    },
}
/// What a message is about, as it is kept with it.
#[derive(Deserialize, Serialize, Clone)]
pub(crate) struct About {
    pub item: String,
    pub file: String,
    pub stamp: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    place: Option<Place>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<Kind>,
    /// Where a changed version goes.
    #[serde(default)]
    pub next: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub kept: bool,
}

/// The private folder of the project, and not the one with its files: nobody else needs these copies.
fn folder(s: &Store, project: &str) -> PathBuf {
    files::Place::managed(Path::new(&s.dir), project).private().join("copies")
}
/// People can tell by its name what it is. The rest of the name belongs to the folder and the version.
fn copy_of(s: &Store, project: &str, about: &About) -> PathBuf {
    let name = about.file.rsplit('/').next().unwrap_or(&about.file);
    let stem: String =
        name.rsplit_once('.').map_or(name, |(stem, _)| stem).chars().take(80).collect();
    let own = &hash(format!("{}\0{}", about.file, about.stamp))[..12];
    folder(s, project).join(format!("{stem}.{own}.{}", end_of(&about.file)))
}
/// A private copy of the version, so that an agent that writes over it takes nothing away.
fn keep(s: &Store, project: &str, about: &About, found: &Found) -> Res<bool> {
    if found.is.len() > KEPT {
        return Ok(false);
    }
    let to = copy_of(s, project, about);
    if to.is_file() {
        return Ok(true);
    }
    let dir = folder(s, project);
    fs::create_dir_all(&dir)?;
    private(dir.to_str().ok_or(js::Wrong)?, 0o700)?;
    let part = dir.join(format!("{}.part", crate::home::random(8)));
    let done = fs::copy(&found.file, &part).and_then(|_| fs::rename(&part, &to));
    if done.is_err() {
        let _ = fs::remove_file(&part);
    }
    Ok(done.is_ok())
}
/// Takes away the copies that no message needs any more.
pub(crate) fn tidy(s: &Store, project: &str) -> Res<()> {
    let Ok(list) = fs::read_dir(folder(s, project)) else { return Ok(()) };
    let sql = "SELECT json_extract(body,'$.work') FROM team_questions
         WHERE agent=? AND json_type(body,'$.work')='object'";
    let used: Vec<PathBuf> = s
        .rows(sql, [project], |r| r.get::<_, String>(0))?
        .iter()
        .filter_map(|text| serde_json::from_str::<About>(text).ok())
        .map(|about| copy_of(s, project, &about))
        .collect();
    for file in list.flatten().map(|e| e.path()).filter(|file| !used.contains(file)) {
        let _ = fs::remove_file(file);
    }
    Ok(())
}

/// A name for the next version, that no file has and that no open request was given.
fn free(s: &Store, project: &str, root: &str, file: &str) -> Res<String> {
    let name = name_of(file);
    let place = file.rsplit_once('/').map_or("", |(place, _)| place);
    let dir = within(root, place).ok_or_else(|| fault!("workGone"))?.file;
    let path = |name: String| if place.is_empty() { name } else { format!("{place}/{name}") };
    let mut last = name.n.unwrap_or(1);
    for entry in fs::read_dir(dir)?.flatten() {
        let other = path(entry.file_name().to_string_lossy().into_owned());
        let other = name_of(&other);
        if other.key.eq_ignore_ascii_case(&name.key) {
            last = last.max(other.n.unwrap_or(1));
        }
    }
    let sql = "SELECT json_extract(q.body,'$.work.next') FROM team_questions q
         WHERE q.agent=? AND json_extract(q.body,'$.work.item')=? AND EXISTS(
           SELECT 1 FROM json_each(q.body,'$.answers') a
           WHERE json_extract(a.value,'$.state') IN ('sending','queued','working'))";
    for next in
        s.rows(sql, [project, &name.key], |r| r.get::<_, Option<String>>(0))?.iter().flatten()
    {
        last = last.max(name_of(next).n.unwrap_or(1));
    }
    Ok(path(format!("{}{}{}.{}", name.base, name.mark, last + 1, name.end)))
}

/// Checks that what the message is about is there as the user saw it. Otherwise nothing is sent.
pub(crate) fn about(s: &Store, a: &Agent, q: &Value) -> Res<About> {
    let mut about: About = serde_json::from_value(q.clone())?;
    let found = seen(&a.root, &about.item, &about.file, &about.stamp)?;
    let kind = Kind::of(&about.file).ok_or_else(|| fault!("workUnsupported"))?;
    if fs::File::open(&found.file).is_err() {
        return Err(fault!("workUnreadable"));
    }
    match &about.place {
        None => {}
        Some(Place::Point { .. }) => js::ensure(kind == Kind::Picture)?,
        Some(Place::Time { from, to, .. }) => {
            js::ensure(kind == Kind::Video && to.is_none_or(|to| to >= *from))?
        }
        Some(Place::Text { start, end, text }) => {
            js::ensure(kind == Kind::Text)?;
            let whole: Vec<u16> = written(&found.file)?.encode_utf16().collect();
            let part = (start < end).then(|| whole.get(*start..*end)).flatten();
            if !part.is_some_and(|part| part.iter().copied().eq(text.encode_utf16())) {
                return Err(fault!("workPlaceGone"));
            }
        }
    }
    about.kind = Some(kind);
    about.next = free(s, &a.id, &a.root, &about.file)?;
    about.kept = keep(s, &a.id, &about, &found)?;
    Ok(about)
}
fn written(file: &str) -> Res<String> {
    let said = text_of(file)?.ok_or_else(|| fault!("workUnreadable"))?;
    Ok(said.text().to_owned())
}
fn clock(seconds: f64) -> String {
    let tenths = (seconds * 10.0).round() as u64;
    let (hours, rest) = (tenths / 36_000, tenths % 36_000);
    let text = format!("{:02}:{:02}.{}", rest / 600, rest % 600 / 10, rest % 10);
    if hours == 0 {
        text
    } else {
        format!("{hours}:{text}")
    }
}
/// The same for the client, which has the file but not the screen of the user.
pub(crate) fn told(root: &str, about: &About) -> Res<String> {
    let About { file, next, .. } = about;
    let mut lines = vec![format!("This is about the project file {file}.")];
    match &about.place {
        None => lines.push("No part of it is selected, so the whole file is meant.".into()),
        Some(Place::Point { x, y }) => lines.push(format!(
            "Selected point: {:.1}% of the width from the left, {:.1}% of the height from the top.",
            x * 100.0,
            y * 100.0
        )),
        Some(Place::Time { from, to, name }) => {
            let name = name.as_ref().map_or(String::new(), |name| format!("{name}, "));
            lines.push(match to {
                Some(to) => format!("Selected time: {name}{} to {}.", clock(*from), clock(*to)),
                None => format!("Selected time: {name}{}.", clock(*from)),
            });
        }
        Some(Place::Text { start, end, text }) => {
            let whole = written(&within(root, file).ok_or_else(|| fault!("workGone"))?.file)?;
            let units: Vec<u16> = whole.encode_utf16().collect();
            let line =
                |at: usize| units[..at.min(units.len())].iter().filter(|c| **c == 10).count() + 1;
            let (first, last) = (line(*start), line(end.saturating_sub(1)));
            let lined = if first == last {
                format!("line {first}")
            } else {
                format!("lines {first} to {last}")
            };
            let sought: Vec<u16> = text.encode_utf16().collect();
            let at: Vec<usize> = units
                .windows(sought.len())
                .enumerate()
                .filter(|(_, part)| *part == sought.as_slice())
                .map(|(at, _)| at)
                .collect();
            let which = match at.iter().position(|at| at == start) {
                Some(n) if at.len() > 1 => {
                    format!(
                        " This text stands there {} times, and number {} is meant.",
                        at.len(),
                        n + 1
                    )
                }
                _ => String::new(),
            };
            lines.push(format!("Selected text in {lined}: {}{which}", js::text(text)));
        }
    }
    lines.push(format!(
        "If I ask a question, answer it and change no files. If I ask for a change, save the result as {next} and leave {file} as it is."
    ));
    Ok(lines.join("\n"))
}

/// What came of a message: the version that it asked for, and what else of this kind its session made
/// since. The second answer says whether the file that it was about is still the same.
pub(crate) fn made(
    app: &Service,
    a: &Agent,
    about: &About,
    since: i64,
    session: Option<Value>,
) -> (Vec<Value>, bool) {
    let root = &a.root;
    let mut all: Vec<Value> = vec![];
    let add = |file: &str, all: &mut Vec<Value>| {
        if file == about.file || all.len() >= MADE || all.iter().any(|x| x["file"] == file) {
            return;
        }
        if let Some(found) = within(root, file).filter(|x| x.is.is_file()) {
            all.push(json!({ "file": file, "stamp": stamp(&found.is) }));
        }
    };
    add(&about.next, &mut all);
    let session: Option<ResultSession> = session.and_then(|x| serde_json::from_value(x).ok());
    if let Some(session) = session {
        // Its log says what it has written, also under another name. Without a log only the first counts.
        let list = app.previews.made_by(a, session).unwrap_or_default();
        let files = list.get("files").and_then(Value::as_array).into_iter().flatten();
        for file in files.filter(|x| x["at"].as_f64().is_some_and(|at| at >= since as f64)) {
            if let Some(path) = file["path"].as_str().filter(|path| Kind::of(path) == about.kind) {
                add(path, &mut all);
            }
        }
    }
    let same = within(root, &about.file).is_some_and(|x| stamp(&x.is) == about.stamp);
    (all, !same)
}

/// Writes the version that a message was about beside what is there now.
fn back(app: &Service, a: &Agent, key: &str) -> Res<String> {
    let s = app.pool.get()?;
    let body: Option<Option<String>> = s
        .sql("SELECT json_extract(body,'$.work') FROM team_questions WHERE agent=? AND id=?")?
        .query_row([&a.id, key], |r| r.get(0))
        .optional()?;
    let about: About = serde_json::from_str(&body.flatten().ok_or_else(|| fault!("workNotKept"))?)?;
    let from = copy_of(&s, &a.id, &about);
    if !about.kept || !from.is_file() {
        return Err(fault!("workNotKept"));
    }
    let next = free(&s, &a.id, &a.root, &about.file)?;
    let place = next.rsplit_once('/').map_or("", |(place, _)| place);
    let dir = within(&a.root, place).ok_or_else(|| fault!("workGone"))?.file;
    let to = join(&[&dir, next.rsplit('/').next().unwrap_or(&next)]);
    let mut out = fs::OpenOptions::new().write(true).create_new(true).open(&to)?;
    std::io::copy(&mut fs::File::open(from)?, &mut out)?;
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};
    use rusqlite::params;

    #[test]
    fn a_name_says_the_work_and_its_version() {
        let of = |file: &str| {
            let Name { key, n, mark, .. } = name_of(file);
            (key, n, mark.to_owned())
        };
        assert_eq!(of("art/cover.png"), ("art/cover.png".into(), None, "-v".into()));
        assert_eq!(of("art/cover-v2.png"), ("art/cover.png".into(), Some(2), "-v".into()));
        assert_eq!(of("art/cover_V12.png"), ("art/cover.png".into(), Some(12), "_V".into()));
        assert_eq!(of("Chương 1 v3.md"), ("Chương 1.md".into(), Some(3), " v".into()));
        for file in ["mpv2.md", "v2.png", "cover-v20255.png", "nov5"] {
            assert_eq!(of(file).1, None, "{file}");
        }
    }
    #[test]
    fn a_text_is_the_same_with_other_line_ends_and_a_picture_is_not() {
        let desk = Desk::new("sums");
        let of = |kind, text: &str| sum(kind, &desk.write("one", text)).unwrap();
        assert_eq!(of(Kind::Text, "a\r\nb\r\n"), of(Kind::Text, "a\nb\n"));
        assert_eq!(of(Kind::Text, "a\nb"), hash("a\nb"));
        for other in ["a\rb", "a\n\nb", "a\nb\r"] {
            assert_ne!(of(Kind::Text, other), hash("a\nb"), "{other:?}");
        }
        assert_ne!(of(Kind::Picture, "a\r\nb"), of(Kind::Picture, "a\nb"));
        let large = "0123456789".repeat(200_000);
        assert_eq!(of(Kind::Video, &large), hash(&large));
    }
    #[test]
    fn versions_stand_together_and_the_newest_work_first() {
        let file = |path: &str, at| Seen { path: path.into(), size: 5, at };
        let all = grouped(vec![
            file("b-v2.png", 4),
            file("a.png", 9),
            file("b.png", 2),
            file("x/b.png", 1),
            file("b.webp", 3),
        ]);
        let keys: Vec<_> = all.iter().map(|x| (&*x.key, x.versions.len())).collect();
        assert_eq!(keys, [("a.png", 1), ("b.png", 2), ("b.webp", 1), ("x/b.png", 1)]);
        let files: Vec<_> = all[1].versions.iter().map(|v| (v.n, &*v.file, &*v.stamp)).collect();
        assert_eq!(files, [(1, "b.png", "2-5"), (2, "b-v2.png", "4-5")]);
    }
    fn desk(name: &str) -> (Desk, Agent, Store) {
        let desk = Desk::new(name);
        let a = agent(&desk);
        let s = Store::open(&world(&desk, &[])).unwrap();
        s.add(&a).unwrap();
        (desk, a, s)
    }
    fn code(done: Res<About>) -> String {
        let e = done.err().expect("it is refused");
        e.0.code().unwrap_or("other").to_owned()
    }
    #[test]
    fn a_message_only_goes_with_what_the_user_saw() {
        let (desk, a, s) = desk("work-about");
        // The same sentence twice, in a language with letters of several bytes, and the line ends of Windows.
        let text = "# Đảo\r\n\r\nCó một lá thư.\r\nCó một lá thư.\r\n";
        let file = desk.write("project/thư.md", text);
        let was = stamp(&fs::metadata(&file).unwrap());
        let start = text.encode_utf16().count() - "Có một lá thư.\r\n".encode_utf16().count();
        let end = start + "Có một lá thư.".encode_utf16().count();
        let place = json!({"kind":"text","start":start,"end":end,"text":"Có một lá thư."});
        let q = json!({"item":"thư.md","file":"thư.md","stamp":was,"place":place});
        let found = about(&s, &a, &q).unwrap();
        assert_eq!((found.next.as_str(), found.kept), ("thư-v2.md", true));
        let said = told(&a.root, &found).unwrap();
        assert!(said.contains("in line 4: \"Có một lá thư.\" This text stands there 2 times, and number 2 is meant."), "{said}");
        assert!(said.contains("save the result as thư-v2.md and leave thư.md as it is"), "{said}");

        let with = |key: &str, value: Value| {
            let mut q = q.clone();
            q[key] = value;
            about(&s, &a, &q)
        };
        let moved = json!({"kind":"text","start":start-1,"end":end-1,"text":"Có một lá thư."});
        assert_eq!(code(with("place", moved)), "workPlaceGone");
        assert_eq!(code(with("stamp", json!("1-2"))), "workChanged");
        assert!(with("place", json!({"kind":"point","x":0.5,"y":0.5})).is_err());
        assert!(with("item", json!("other.md")).is_err());
        let gone = json!({"item":"no.md","file":"no.md","stamp":was});
        assert_eq!(code(about(&s, &a, &gone)), "workGone");
        desk.write("secret.md", "x");
        let out = json!({"item":"../secret.md","file":"../secret.md","stamp":was});
        assert_eq!(code(about(&s, &a, &out)), "workGone");
        let code_file = desk.write("project/a.ts", "x");
        let was = stamp(&fs::metadata(code_file).unwrap());
        assert_eq!(
            code(about(&s, &a, &json!({"item":"a.ts","file":"a.ts","stamp":was}))),
            "workUnsupported"
        );
    }
    #[test]
    fn a_point_and_a_time_are_said_in_words() {
        let of = |place: Value| {
            let about = json!({"item":"a.mp4","file":"a.mp4","stamp":"1-1","next":"a-v2.mp4","place":place});
            told("", &serde_json::from_value(about).unwrap()).unwrap()
        };
        assert!(of(json!({"kind":"point","x":0.42,"y":0.3149}))
            .contains("42.0% of the width from the left, 31.5% of the height from the top"));
        assert!(of(json!({"kind":"time","from":23,"to":27.46,"name":"Shot 4"}))
            .contains("Selected time: Shot 4, 00:23.0 to 00:27.5."));
        assert!(of(json!({"kind":"time","from":3725.96})).contains("1:02:06.0."));
        assert!(of(Value::Null).contains("the whole file is meant"));
    }
    #[test]
    fn the_next_version_has_a_free_name() {
        let (desk, a, s) = desk("work-free");
        for name in ["art/cover.png", "art/cover_v2.png", "art/cover_v7.png", "art/other-v9.png"] {
            desk.write(&format!("project/{name}"), "x");
        }
        let next = |file: &str| free(&s, &a.id, &a.root, file).unwrap();
        assert_eq!(next("art/cover.png"), "art/cover-v8.png");
        assert_eq!(next("art/cover_v2.png"), "art/cover_v8.png");
        let open = |key: &str, state: &str, next: &str| {
            let body = json!({"id":key,"work":{"item":"art/cover.png","next":next},"answers":[{"state":state}]});
            let sql = "INSERT INTO team_questions(agent,id,at,body) VALUES(?,?,1,?)";
            s.db.execute(sql, params![a.id, key, js::text(&body)]).unwrap();
        };
        open("q-done", "done", "art/cover-v20.png");
        open("q-open", "working", "art/cover-v8.png");
        assert_eq!(next("art/cover.png"), "art/cover-v9.png");
    }
}
