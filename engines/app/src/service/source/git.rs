//! What Git says about a checkout: what is changed in it, its last commits, and what of it is not on
//! the remote yet. Nothing here changes anything, and nothing asks the remote.
use super::{Commit, Doing, File, How, Line, Problem};
use crate::{
    control::Git,
    paths::shown,
    programs::Said,
    service::builds::{host_and_path, is_plain, Repo},
};
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::Read,
    path::{Component, Path, PathBuf},
    time::{Duration, SystemTime},
};

/// A large repository takes its time when it is read for the first time.
const PATIENCE: Duration = Duration::from_secs(20);
const MOST: usize = 4 << 20;
/// So many commits are listed, and so many that are not on the remote are counted.
const COMMITS: usize = 30;
const UNSENT: usize = 500;
/// Longer new files are not counted, and no more than so many of them.
const LONG: u64 = 512 << 10;
const NEW: usize = 300;
/// What a person still reads in one change.
const LINES: usize = 20_000;
const WIDE: usize = 2_000;

/// A checkout: the folder of the project, or one of its linked worktrees.
#[derive(Clone, PartialEq, Debug)]
pub struct Spot {
    /// Empty for the project itself. Otherwise the name that Git has for the worktree.
    pub id: String,
    /// Where the files are. For the project it can be a folder inside the repository.
    pub path: String,
    /// The same inside the repository, with a slash at its end, or empty.
    below: String,
    /// The folder with the data of Git for this checkout.
    pub data: PathBuf,
}
/// The checkouts of the repository around a folder, the folder itself first.
pub fn spots(root: &str) -> Vec<Spot> {
    let Some((top, data)) = Path::new(root).ancestors().find_map(|dir| Some((dir, data(dir)?)))
    else {
        return vec![];
    };
    let below = Path::new(root).strip_prefix(top).map(|p| p.to_string_lossy().replace('\\', "/"));
    let below = below.ok().filter(|p| !p.is_empty()).map(|p| p + "/").unwrap_or_default();
    let linked = data.join("worktrees");
    let whole = below.is_empty();
    let mut out = vec![Spot { id: String::new(), path: root.to_owned(), below, data }];
    // A project inside of a repository is only that folder.
    let all = fs::read_dir(linked).ok().filter(|_| whole).into_iter().flatten().flatten();
    let mut trees: Vec<Spot> = all
        .filter_map(|item| {
            let link = fs::read_to_string(item.path().join("gitdir")).ok()?;
            let path = item.path().join(link.trim()).parent()?.to_owned();
            let id = item.file_name().to_string_lossy().into_owned();
            let spot = Spot { id, path: shown(&path), below: String::new(), data: item.path() };
            path.is_dir().then_some(spot)
        })
        .collect();
    trees.sort_by(|a, b| a.id.cmp(&b.id));
    out.extend(trees);
    out
}
/// In a linked worktree, `.git` is a file that names the folder.
fn data(dir: &Path) -> Option<PathBuf> {
    let git = dir.join(".git");
    if git.is_dir() {
        return git.join("HEAD").is_file().then_some(git);
    }
    let text = fs::read_to_string(git).ok()?;
    Some(dir.join(text.trim().strip_prefix("gitdir:")?.trim()))
}
/// The folder that all checkouts of a repository share.
pub fn shared(data: &Path) -> PathBuf {
    let shared = fs::read_to_string(data.join("commondir"));
    shared.map_or_else(|_| data.to_owned(), |path| data.join(path.trim()))
}
/// What has been begun in a checkout and is not finished.
pub fn doing(data: &Path) -> Option<Doing> {
    let marks = [
        ("rebase-merge", Doing::Rebase),
        ("rebase-apply", Doing::Rebase),
        ("MERGE_HEAD", Doing::Merge),
        ("CHERRY_PICK_HEAD", Doing::CherryPick),
        ("REVERT_HEAD", Doing::Revert),
        ("BISECT_LOG", Doing::Bisect),
    ];
    marks.into_iter().find(|(name, _)| data.join(name).exists()).map(|(_, doing)| doing)
}

fn answer(said: crate::fault::Res<Said>) -> Result<String, Problem> {
    let said = said.map_err(|_| Problem::Missing)?;
    match said.code {
        Some(0) => Ok(said.out),
        None => Err(Problem::Slow),
        _ if said.errors.contains("dubious ownership") => Err(Problem::Denied),
        _ => Err(Problem::Failed),
    }
}
fn ask(git: &Git, args: &[&str]) -> Result<String, Problem> {
    answer(git.ask_long(args, PATIENCE, MOST))
}

/// Whether the name of a branch is one of this remote. Both can have slashes.
pub fn is_of(branch: &str, remote: &str) -> bool {
    branch.strip_prefix(remote).is_some_and(|rest| rest.starts_with('/'))
}

/// The first answer of Git. Most looks need no more than this.
#[derive(Default, PartialEq, Debug)]
pub struct Status {
    pub head: Option<String>,
    pub branch: Option<String>,
    pub upstream: Option<String>,
    /// How many commits are only here, and only there. Nothing when the upstream is gone.
    pub apart: Option<(usize, usize)>,
    pub stashed: usize,
    pub files: Vec<File>,
    ignored: Vec<String>,
}
impl Status {
    /// A branch can also follow another one on this computer. That says nothing about a remote.
    pub fn read(
        git: &Git,
        spot: &Spot,
        remotes: &[(String, Option<Web>)],
    ) -> Result<Self, Problem> {
        let mut args = vec![
            "status",
            "--porcelain=v2",
            "--branch",
            "--show-stash",
            "-z",
            "--ignore-submodules=dirty",
            "--untracked-files=all",
        ];
        if !spot.below.is_empty() {
            args.extend(["--", "."]);
        }
        let text = match ask(git, &args) {
            // So much is new that it is no list any more. Git then only names the folders.
            Err(Problem::Slow) => {
                args[6] = "--untracked-files=normal";
                ask(git, &args)?
            }
            other => other?,
        };
        let mut out = Self::of(&text, &spot.below);
        let is = |up: &str| remotes.iter().any(|(name, _)| is_of(up, name));
        if !out.upstream.as_deref().is_some_and(is) {
            (out.upstream, out.apart) = (None, None);
        }
        Ok(out)
    }
    fn of(text: &str, below: &str) -> Self {
        let mut out = Self::default();
        let mut parts = text.split('\0');
        let mut at = HashMap::new();
        let here = |path: &str| path.strip_prefix(below).unwrap_or(path).to_owned();
        while let Some(part) = parts.next() {
            let (kind, rest) = part.split_once(' ').unwrap_or((part, ""));
            // The path is the last one, and it can have spaces.
            let (marks, path, from) = match kind {
                "#" => {
                    out.head_line(rest);
                    continue;
                }
                "1" => (rest, rest.splitn(8, ' ').nth(7), None),
                "2" => (rest, rest.splitn(9, ' ').nth(8), parts.next()),
                "u" => (rest, rest.splitn(10, ' ').nth(9), None),
                "!" => {
                    out.ignored.push(here(rest.trim_end_matches('/')));
                    continue;
                }
                "?" => ("??", Some(rest), None),
                _ => continue,
            };
            let Some(path) = path.filter(|p| !p.is_empty()) else { continue };
            let mut marks = marks.chars();
            let (index, tree) = (marks.next().unwrap_or('.'), marks.next().unwrap_or('.'));
            let how = match (kind, index, tree) {
                ("u", ..) => How::Conflict,
                // It came and went without a commit.
                ("1", 'A' | 'C', 'D') => continue,
                (_, _, 'D') | ("1", 'D', _) => How::Gone,
                ("2", ..) => How::Moved,
                ("?", ..) | (_, 'A' | 'C', _) | (_, _, 'A') => How::New,
                _ => How::Changed,
            };
            let staged = !matches!(index, '.' | '?') && how != How::Conflict;
            let (path, from) = (here(path), from.filter(|_| how == How::Moved).map(here));
            let file = File { path, from, how, staged, more: None, less: None, at: None, by: None };
            // One that is gone from the index and there again is listed twice.
            match at.get(&file.path) {
                Some(i) => {
                    let old: &mut File = &mut out.files[*i];
                    old.how = How::Changed;
                }
                None => {
                    at.insert(file.path.clone(), out.files.len());
                    out.files.push(file);
                }
            }
        }
        out.files.sort_by(|a, b| a.path.cmp(&b.path));
        out
    }
    fn head_line(&mut self, line: &str) {
        let (name, value) = line.split_once(' ').unwrap_or((line, ""));
        let known = || Some(value.to_owned()).filter(|v| !v.starts_with('('));
        match name {
            "branch.oid" => self.head = known(),
            "branch.head" => self.branch = known(),
            "branch.upstream" => self.upstream = known(),
            "branch.ab" => {
                let mut counts = value.split(' ').map(|n| n.trim_start_matches(['+', '-']).parse());
                self.apart = counts.next().zip(counts.next()).and_then(|(a, b)| a.ok().zip(b.ok()));
            }
            "stash" => self.stashed = value.parse().unwrap_or(0),
            _ => {}
        }
    }
    /// When each file was changed, and how long it is. The same file can change again and again
    /// while its state stays the same.
    pub fn stamp(&mut self, spot: &Spot) -> Vec<Option<(SystemTime, u64)>> {
        let one = |file: &mut File| {
            let is = fs::metadata(Path::new(&spot.path).join(&file.path)).ok()?;
            let changed = is.modified().ok()?;
            let since = changed.duration_since(SystemTime::UNIX_EPOCH).ok()?;
            file.at = Some(since.as_millis() as i64);
            Some((changed, is.len()))
        };
        self.files.iter_mut().map(one).collect()
    }
}

/// One local Git read for the whole Files tree. Ignored directories come back as one entry.
pub fn file_status(world: &crate::home::World, root: &str) -> Option<Vec<(String, &'static str)>> {
    let top = Path::new(root).ancestors().find(|dir| dir.join(".git").exists())?;
    let below = Path::new(root).strip_prefix(top).ok()?.to_string_lossy().replace('\\', "/");
    let below = if below.is_empty() { below } else { below + "/" };
    let git = Git::open(world, root).ok()?;
    let args = [
        "status",
        "--porcelain=v2",
        "-z",
        "--ignore-submodules=dirty",
        "--untracked-files=all",
        "--ignored=matching",
        "--",
        ".",
    ];
    let text = answer(git.ask_long(&args, Duration::from_secs(5), MOST)).ok()?;
    let status = Status::of(&text, &below);
    let ignored = status.ignored.into_iter().map(|path| (path, "ignored"));
    let files = status.files.into_iter().map(|file| {
        let mark = match file.how {
            How::Conflict => "conflict",
            How::Gone => "deleted",
            How::Moved => "renamed",
            How::New if file.staged => "added",
            How::New => "untracked",
            How::Changed if file.staged => "staged",
            How::Changed => "modified",
        };
        (file.path, mark)
    });
    Some(ignored.chain(files).collect())
}

/// Fills in how many lines came and went. Before the first commit, all lines are new.
pub fn count(git: &Git, spot: &Spot, has_commit: bool, files: &mut [File]) {
    let mut lines = HashMap::new();
    if has_commit && files.iter().any(|f| f.staged || f.how != How::New) {
        let mut args = vec!["diff", "--numstat", "-z", "-M", "--no-ext-diff", "--no-textconv"];
        args.extend(["--ignore-submodules=dirty", "HEAD"]);
        if !spot.below.is_empty() {
            args.extend(["--", "."]);
        }
        if let Ok(text) = ask(git, &args) {
            lines = numbers(&text, &spot.below);
        }
    }
    let mut left = NEW;
    for file in files {
        if let Some((more, less)) = lines.get(&file.path) {
            (file.more, file.less) = (*more, *less);
        } else if file.how == How::New && left > 0 {
            left -= 1;
            let found = text(&Path::new(&spot.path).join(&file.path), LONG);
            file.more = found.map(|text| text.lines().count());
            file.less = file.more.map(|_| 0);
        }
    }
}
type Counts = (Option<usize>, Option<usize>);
/// Two numbers and a path. Of a moved file, both paths are in parts of their own.
fn numbers(text: &str, below: &str) -> HashMap<String, Counts> {
    let mut out = HashMap::new();
    let mut parts = text.split('\0');
    while let Some(part) = parts.next() {
        let mut row = part.splitn(3, '\t');
        let (Some(more), Some(less), Some(path)) = (row.next(), row.next(), row.next()) else {
            continue;
        };
        let path = if path.is_empty() { parts.nth(1).unwrap_or_default() } else { path };
        let path = path.strip_prefix(below).unwrap_or(path);
        // A picture has a minus in place of a number.
        out.insert(path.to_owned(), (more.parse().ok(), less.parse().ok()));
    }
    out
}
/// Nothing for a folder, a picture or a file that is too long.
fn text(path: &Path, most: u64) -> Option<String> {
    let is = fs::symlink_metadata(path).ok()?;
    if !is.is_file() || is.len() > most {
        return None;
    }
    let mut bytes = vec![];
    fs::File::open(path).ok()?.take(most).read_to_end(&mut bytes).ok()?;
    (!bytes[..bytes.len().min(8000)].contains(&0))
        .then(|| String::from_utf8_lossy(&bytes).into_owned())
}

/// Where the commits of a remote can be seen in a browser.
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Web {
    name: &'static str,
    /// The ID of a commit comes after it.
    commit: String,
}
impl Web {
    fn of(address: &str) -> Option<Self> {
        if let Some(site) = Repo::site(address) {
            return Some(Web { name: "GitHub", commit: format!("{site}/commit/") });
        }
        let (host, path) = host_and_path(address)?;
        let (name, way) = match &*host {
            "bitbucket.org" => ("Bitbucket", "commits"),
            "codeberg.org" => ("Codeberg", "commit"),
            host if host.split('.').any(|part| part == "gitlab") => ("GitLab", "-/commit"),
            _ => return None,
        };
        let fits = is_plain(&host) && path.contains('/') && path.split('/').all(is_plain);
        fits.then(|| Web { name, commit: format!("https://{host}/{path}/{way}/") })
    }
}
/// The remotes by their names.
pub fn remotes(git: &Git) -> Vec<(String, Option<Web>)> {
    let text = ask(git, &["remote", "-v"]).unwrap_or_default();
    let mut out: Vec<(String, Option<Web>)> = vec![];
    for line in text.lines() {
        let Some((name, address)) = line.split_once('\t') else { continue };
        if !out.iter().any(|(known, _)| known == name) {
            out.push((name.to_owned(), Web::of(address.split(' ').next().unwrap_or_default())));
        }
    }
    // The first one is asked when the branch names none.
    out.sort_by_key(|(name, _)| name != "origin");
    out
}

/// The last commits of a checkout, and those that are only on one side.
#[derive(Default)]
pub struct Commits {
    pub list: Vec<Commit>,
    pub incoming: Vec<Commit>,
    pub unsent: usize,
}
pub fn commits(
    git: &Git,
    spot: &Spot,
    status: &Status,
    remotes: &[(String, Option<Web>)],
) -> Commits {
    let Some(head) = &status.head else { return Commits::default() };
    let most = format!("--max-count={COMMITS}");
    let list = |range: &str| {
        let args = ["log", &most, "--no-show-signature", "--no-color", FORM, range, "--"];
        ask(git, &args).map(|text| rows(&text)).unwrap_or_default()
    };
    let mut out = Commits { list: list(head), ..Commits::default() };
    if remotes.is_empty() {
        return out;
    }
    let (ahead, behind) = status.apart.unwrap_or((1, 0));
    let mut unsent = HashSet::new();
    if ahead > 0 {
        let most = format!("--max-count={UNSENT}");
        // A branch that follows none can still be on a remote, as a part of another one.
        let there = if status.apart.is_some() { "@{upstream}" } else { "--remotes" };
        if let Ok(text) = ask(git, &["rev-list", &most, head, "--not", there, "--"]) {
            unsent = text.lines().map(str::to_owned).collect();
        }
    }
    for commit in &mut out.list {
        commit.sent = Some(!unsent.contains(&commit.id));
    }
    out.unsent = status.apart.map_or(unsent.len(), |_| ahead);
    if status.apart.is_none() && !unsent.is_empty() && !spot.id.is_empty() {
        // Most worktrees begin at a commit of the project. What it has to send is not their work.
        let own = ["rev-list", "--count", head, "--not", "--remotes", "main-worktree/HEAD", "--"];
        out.unsent = ask(git, &own).ok().and_then(|n| n.trim().parse().ok()).unwrap_or(0);
    }
    if behind > 0 {
        out.incoming = list(&format!("{head}..@{{upstream}}"));
        out.incoming.iter_mut().for_each(|c| c.sent = Some(true));
    }
    out
}
const FORM: &str = "--format=%H%x09%at%x09%an%x09%s";
fn rows(text: &str) -> Vec<Commit> {
    let one = |line: &str| {
        let mut parts = line.splitn(4, '\t');
        let (id, at, author) = (parts.next()?, parts.next()?.parse::<i64>().ok()?, parts.next()?);
        let title = parts.next()?.chars().take(200).collect();
        Some(Commit { id: id.into(), title, author: author.into(), at: at * 1000, sent: None })
    };
    text.lines().filter_map(one).collect()
}

/// What one commit has changed, against the one before it.
#[derive(Serialize, Debug)]
pub struct Whole {
    /// The text below its title.
    body: String,
    files: Vec<File>,
    /// So many more files are not listed.
    left: usize,
}
const LISTED: usize = 500;
/// Only the ID of a commit, never an option or the name of something else.
fn is_id(commit: &str) -> bool {
    (7..=64).contains(&commit.len()) && commit.bytes().all(|b| b.is_ascii_hexdigit())
}
pub fn whole(git: &Git, commit: &str) -> Result<Whole, Problem> {
    if !is_id(commit) {
        return Err(Problem::Failed);
    }
    let show = ["show", "--no-show-signature", "--no-color", "--no-ext-diff", "--no-textconv"];
    let more = |rest: &[&str]| ask(git, &[&show[..], rest].concat());
    let body = more(&["--no-patch", "--format=%b", commit, "--"])?;
    // A merge is compared with the branch that it was made on.
    let parts = ["-m", "--first-parent", "--format=", "-M", "-z"];
    let names = more(&[&parts[..], &["--name-status", commit, "--"]].concat())?;
    let lines = numbers(&more(&[&parts[..], &["--numstat", commit, "--"]].concat())?, "");
    let mut files = named(&names);
    for file in &mut files {
        (file.more, file.less) = lines.get(&file.path).copied().unwrap_or_default();
    }
    let left = files.len().saturating_sub(LISTED);
    files.truncate(LISTED);
    Ok(Whole { body: body.trim().chars().take(20_000).collect(), files, left })
}
/// A letter and a path, each in a part of its own. A moved file has two paths.
fn named(text: &str) -> Vec<File> {
    let mut parts = text.trim_start_matches(['\n', '\0']).split('\0');
    let mut out = vec![];
    while let Some(letter) = parts.next().filter(|p| !p.trim().is_empty()) {
        let Some(first) = parts.next() else { break };
        let (how, from) = match letter.trim().chars().next() {
            Some('A') => (How::New, None),
            Some('D') => (How::Gone, None),
            Some('R') => (How::Moved, Some(first.to_owned())),
            Some('C') => (How::New, Some(first.to_owned())),
            _ => (How::Changed, None),
        };
        let path = if from.is_some() { parts.next().unwrap_or(first) } else { first };
        let from = from.filter(|_| how == How::Moved);
        let (path, staged) = (path.to_owned(), false);
        out.push(File { path, from, how, staged, more: None, less: None, at: None, by: None });
    }
    out
}

/// The changes in one file.
#[derive(Serialize, Debug, Default)]
pub struct Diff {
    /// Nothing when it is no text, or too long.
    patch: Option<Vec<Line>>,
    /// There is more than is shown.
    cut: bool,
}
/// Which file. One that was moved has the path `from` before.
pub struct Which<'a> {
    pub path: &'a str,
    pub from: Option<&'a str>,
    /// Without one, it is about the changes since the last commit.
    pub commit: Option<&'a str>,
}
pub fn diff(git: &Git, spot: &Spot, which: &Which) -> Result<Diff, Problem> {
    let Which { path, from, commit } = *which;
    let inside = |path: &str| {
        !path.is_empty() && Path::new(path).components().all(|c| matches!(c, Component::Normal(_)))
    };
    if !inside(path) || from.is_some_and(|p| !inside(p)) || commit.is_some_and(|id| !is_id(id)) {
        return Err(Problem::Failed);
    }
    // Every character of a path means itself. Those of a commit begin at the repository.
    let only = |path: &str| match commit {
        Some(_) => format!(":(top,literal){path}"),
        None => format!(":(literal){path}"),
    };
    let before = only(from.unwrap_or(path));
    let only = only(path);
    let paths = ["--", &only, &before];
    let form = ["--no-color", "--no-ext-diff", "--no-textconv", "-M", "-U3"];
    let text = match commit {
        Some(id) => {
            let show = ["show", "--no-show-signature", "-m", "--first-parent", "--format=", id];
            ask(git, &[&show[..1], &form, &show[1..], &paths].concat())?
        }
        None => {
            let new = ["ls-files", "--others", "--exclude-standard", "-z", "--", &only];
            let is_new = ask(git, &new)?.split('\0').any(|name| !name.is_empty());
            // Before the first commit there is nothing to compare it with.
            if is_new || ask(git, &["rev-parse", "--verify", "-q", "HEAD"]).is_err() {
                return Ok(added(&Path::new(&spot.path).join(path)));
            }
            ask(git, &[&["diff"], &form[..], &["HEAD"], &paths].concat())?
        }
    };
    Ok(patch(&text))
}
fn added(path: &Path) -> Diff {
    let Some(text) = text(path, MOST as u64) else { return Diff::default() };
    let line = |(n, l): (usize, &str)| Line(Some(n), format!("+{}", narrow(l)));
    let patch = (1..).zip(text.lines()).take(LINES).map(line).collect();
    Diff { patch: Some(patch), cut: text.lines().count() > LINES }
}
fn narrow(line: &str) -> &str {
    line.char_indices().nth(WIDE).map_or(line, |(end, _)| &line[..end])
}
/// A difference as Git writes it, with the number of each line.
fn patch(text: &str) -> Diff {
    let (mut out, mut inside) = (vec![], false);
    let (mut old, mut new) = (0, 0);
    for line in text.lines() {
        if out.len() >= LINES {
            return Diff { patch: Some(out), cut: true };
        }
        if let Some(head) = line.strip_prefix("@@ -") {
            let start = |part: &str| part.split([',', ' ']).next()?.parse::<usize>().ok();
            let (from, to) = head.split_once(" +").unwrap_or((head, ""));
            (old, new) = (start(from).unwrap_or(0), start(to).unwrap_or(0));
            if inside {
                out.push(Line(None, " …".into()));
            }
            inside = true;
            continue;
        }
        if !inside {
            continue;
        }
        let number = match line.chars().next() {
            Some('+') => &mut new,
            Some('-') => &mut old,
            Some(' ') | None => {
                old += 1;
                &mut new
            }
            // The last line has no end, which nobody has to know.
            _ => continue,
        };
        let text = if line.is_empty() { " " } else { narrow(line) };
        out.push(Line(Some(*number), text.to_owned()));
        *number += 1;
    }
    // Without a part there is only a picture, or a file without any text.
    let empty = text.is_empty() || !text.contains("Binary files ");
    Diff { patch: (inside || empty).then_some(out), cut: false }
}

#[cfg(test)]
mod tests;
