//! Which files a session has changed, and how much. A log has every single change, and a file that
//! was changed ten times would count ten times. So the changes of the session are taken back out of
//! the file as it is now: what is left was there before it, and the difference is its work. What
//! others did to the same file in the meantime is in both, and so it does not count.
use crate::rows::Line;
use fledgent_scan::results::changed_kind;
use serde::Serialize;
use similar::{capture_diff_slices, group_diff_ops, Algorithm, DiffOp, DiffTag};
use std::{borrow::Cow, collections::HashMap, fs, path::Path, time::SystemTime};

/// Limit for in-memory diffs. Larger project files can still be read a page at a time.
const MOST: u64 = 2 << 20;
/// Unchanged lines around a change.
const AROUND: usize = 3;
/// The same small change in this many files is one entry.
const SAME: usize = 4;
/// A change with more lines than this is not a small one.
const SMALL: usize = 6;

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum How {
    New,
    Changed,
    Gone,
}
/// One place in a file that was changed.
#[derive(Clone, Debug)]
pub struct Hunk {
    /// The line where it is now, starting with 1.
    pub at: usize,
    /// Its lines with a space, a minus or a plus before each.
    pub text: String,
}
/// One change of a file, as a log has it.
#[derive(Clone, Debug)]
pub struct Edit {
    pub at: i64,
    /// When the command began that did it. Other sessions can have changed files in that time, too.
    /// Absent when a tool for files did it, which is sure.
    pub from: Option<i64>,
    /// That command names the file.
    pub named: bool,
    pub how: How,
    /// Absent when the log only names the file.
    pub hunks: Option<Vec<Hunk>>,
}
impl Edit {
    fn time(&self) -> i64 {
        self.from.map_or(0, |from| self.at - from)
    }
    /// A tool for files did it, or the command names the file.
    pub fn sure(&self) -> bool {
        self.named || self.from.is_none()
    }
    /// Whether another session has done this, while a command of this one ran.
    pub fn is_of(&self, other: &Edit) -> bool {
        const LOOSE: i64 = 1500;
        let Some(from) = self.from else { return false };
        // Not even the command names it, and the other session works on this file for sure. Its log
        // can still lack the change, because a command is only written when it has ended.
        if !self.named && other.sure() {
            return true;
        }
        let start = other.from.unwrap_or(other.at);
        let meets = start <= self.at + LOOSE && other.at >= from - LOOSE;
        // Of two that name the file, both can have changed it. Of two that do not, it is more likely
        // the short one, because a long one sees everything that happens around it.
        let closer = match self.named {
            true => other.from.is_none(),
            false => self.time() > other.time(),
        };
        meets && closer
    }
}

/// The folders whose files count: the project, and its linked worktrees.
#[derive(Default)]
pub struct Roots {
    all: Vec<String>,
    /// Where a path without a folder begins. Without it that is the project.
    base: Option<String>,
}
fn plain(path: &str) -> Cow<'_, str> {
    if !cfg!(windows) {
        return path.into();
    }
    let path = path.trim_start_matches(r"\\?\").replace('\\', "/");
    // As Git Bash writes a drive.
    match path.as_bytes() {
        [b'/', drive, b'/', ..] if drive.is_ascii_alphabetic() => {
            format!("{}:{}", *drive as char, &path[2..]).into()
        }
        _ => path.into(),
    }
}
/// A path from `base` on, without the steps back in it.
fn straight(base: &str, path: &str) -> String {
    let whole = path.starts_with('/') || path.as_bytes().get(1) == Some(&b':');
    let path = if whole { path.to_owned() } else { format!("{base}{path}") };
    let mut parts: Vec<&str> = Vec::new();
    for (i, part) in path.split('/').enumerate() {
        match part {
            "" | "." if i > 0 => {}
            ".." if parts.len() > 1 => drop(parts.pop()),
            _ => parts.push(part),
        }
    }
    parts.join("/")
}
/// A folder as it is at the start of the whole path of a file.
pub fn start_of(folder: &Path) -> String {
    plain(&folder.to_string_lossy()).trim_end_matches('/').to_owned() + "/"
}
impl Roots {
    pub fn new<'a>(all: impl Iterator<Item = &'a Path>) -> Self {
        let mut all: Vec<String> = all.map(start_of).collect();
        // A worktree can be inside of the project. The deepest folder is meant.
        all.sort_by_key(|p| std::cmp::Reverse(p.len()));
        Roots { all, base: None }
    }
    /// For a session that works in `base`, also when it changes files in the other folders.
    pub fn within<'a>(all: impl Iterator<Item = &'a Path>, base: &Path) -> Self {
        Roots { base: Some(start_of(base)), ..Roots::new(all) }
    }
    pub fn has_base(&self) -> bool {
        self.base.is_some()
    }
    /// The whole path of a file, always written the same way, and the part that people see.
    pub fn place(&self, path: &str) -> Option<(String, String)> {
        let path = match &self.base {
            Some(base) => straight(base, &plain(path)).into(),
            None => plain(path),
        };
        let same = |a: &str, b: &str| a == b || cfg!(windows) && a.eq_ignore_ascii_case(b);
        let whole = path.starts_with('/') || path.as_bytes().get(1) == Some(&b':');
        let (root, rest) = if whole {
            let root = self.all.iter().find(|r| path.get(..r.len()).is_some_and(|p| same(p, r)))?;
            (root, &path[root.len()..])
        } else {
            (self.all.last()?, &*path)
        };
        let mut parts: Vec<&str> = Vec::new();
        for part in rest.split('/') {
            match part {
                "" | "." => {}
                ".." => drop(parts.pop()?),
                _ => parts.push(part),
            }
        }
        let shown = parts.join("/");
        (!shown.is_empty() && parts[0] != ".git").then(|| (format!("{root}{shown}"), shown))
    }
}

/// When a file was changed, how long it is, and how many edits of the session count.
type Stamp = (Option<SystemTime>, u64, usize);
/// A file with all that a session did to it.
#[derive(Default)]
pub struct File {
    pub shown: String,
    pub edits: Vec<Edit>,
    /// What came out for a state of the file and a number of edits.
    known: Option<(Stamp, Option<Net>)>,
}
/// What is left of all changes to a file.
#[derive(Clone, Debug, PartialEq)]
pub struct Net {
    pub how: How,
    /// Lines that came and lines that went. Absent when only the name of the file is known.
    pub lines: Option<(usize, usize)>,
    /// A small change that other files can have as well.
    pub same: Option<String>,
    pub made: bool,
    /// The log only names the file, so this is everything since the last commit.
    pub commit: bool,
}
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub path: String,
    /// The linked worktree it is in. Absent for the folder of the project.
    pub tree: Option<String>,
    pub how: How,
    pub more: Option<usize>,
    pub less: Option<usize>,
    pub at: i64,
    /// A program wrote it, like a lock file or a build.
    pub made: bool,
    /// The log only names it, so its lines are counted since the last commit.
    pub since_commit: bool,
    pub same: Option<String>,
    /// The key of another session that has changed it as well.
    pub also: Option<String>,
}
impl File {
    fn stamp(&self, path: &str, edits: &[&Edit]) -> Stamp {
        let meta = fs::metadata(path).ok().filter(|m| m.is_file());
        let changed = meta.as_ref().and_then(|m| m.modified().ok());
        (changed, meta.map_or(0, |m| m.len()), edits.len())
    }
    /// Whether the last commit would help. `of` says which of the edits are really those of the
    /// session.
    pub fn wants_commit(&self, path: &str, of: impl Fn(&Edit) -> bool) -> bool {
        let edits: Vec<&Edit> = self.edits.iter().filter(|e| of(e)).collect();
        let stamp = || self.stamp(path, &edits);
        bare(&edits) && self.known.as_ref().is_none_or(|(then, _)| *then != stamp())
    }
    pub fn row(
        &mut self,
        path: &str,
        commit: Option<&str>,
        of: impl Fn(&Edit) -> bool,
    ) -> Option<Row> {
        let edits: Vec<&Edit> = self.edits.iter().filter(|e| of(e)).collect();
        let at = edits.iter().map(|e| e.at).max()?;
        let stamp = self.stamp(path, &edits);
        let net = match &self.known {
            Some((then, net)) if *then == stamp => net.clone(),
            _ => {
                let net = net(&self.shown, &edits, read(path), commit);
                self.known = Some((stamp, net.clone()));
                net
            }
        };
        let Net { how, lines, same, made, commit: since_commit } = net?;
        let path = self.shown.clone();
        let (more, less) = (lines.map(|l| l.0), lines.map(|l| l.1));
        let (tree, also) = (None, None);
        Some(Row { path, tree, how, more, less, at, made, since_commit, same, also })
    }
}

/// Whether the log leaves out what one of these has changed.
fn bare(edits: &[&Edit]) -> bool {
    let new = edits.first().is_some_and(|e| e.how == How::New);
    !new && edits.iter().any(|e| e.hunks.is_none())
}
/// The project reader takes paths relative to the primary checkout. A linked worktree
/// can have a completely different file at the same relative path.
pub fn in_project(project: &Path, whole: &str, path: &str) -> bool {
    plain(&project.join(path).to_string_lossy()) == whole
}

/// A file as it is now.
enum Now {
    Text(String),
    /// Too long, or no text.
    Data,
    Gone,
}
fn read(path: &str) -> Now {
    let Ok(meta) = fs::metadata(path) else { return Now::Gone };
    if meta.len() > MOST
        || !meta.is_file()
        || matches!(changed_kind(path), Some("pdf" | "video" | "sound"))
    {
        return Now::Data;
    }
    match fs::read_to_string(path) {
        Ok(text) if !text.contains('\0') => Now::Text(text),
        _ => Now::Data,
    }
}
fn split(text: &str) -> Vec<&str> {
    text.lines().map(|l| l.trim_end_matches('\r')).collect()
}
fn net(shown: &str, edits: &[&Edit], now: Now, commit: Option<&str>) -> Option<Net> {
    let new = edits.first()?.how == How::New;
    let none = |how| Net { how, lines: None, same: None, made: made(shown, ""), commit: false };
    let text = match now {
        // It made the file and threw it away again.
        Now::Gone if new => return None,
        Now::Gone => {
            // Some logs keep the text of a deleted file.
            let last =
                edits.iter().rev().find(|e| e.how == How::Gone).and_then(|e| e.hunks.as_ref());
            let less = last.map(|h| h.iter().map(|h| h.text.lines().count()).sum());
            let lines = less.or(commit.map(|c| c.lines().count())).map(|n| (0, n));
            return Some(Net { lines, commit: less.is_none(), ..none(How::Gone) });
        }
        Now::Data => return Some(none(if new { How::New } else { How::Changed })),
        Now::Text(text) => text,
    };
    let now = split(&text);
    let made = made(shown, &text);
    if new {
        return Some(Net { lines: Some((now.len(), 0)), made, ..none(How::New) });
    }
    let commit = commit.filter(|_| bare(edits));
    if commit.is_none() && edits.iter().all(|e| e.hunks.is_none()) {
        return Some(Net { made, ..none(How::Changed) });
    }
    let before = commit.map_or_else(|| before(edits, &now), split);
    let ops = capture_diff_slices(Algorithm::Myers, &before, &now);
    let (mut more, mut less) = (0, 0);
    for op in ops.iter().filter(|op| op.tag() != DiffTag::Equal) {
        more += op.new_range().len();
        less += op.old_range().len();
    }
    // It took its own changes back, or they are in the last commit.
    if more + less == 0 {
        return None;
    }
    let same = small(&ops, &before, &now);
    let commit = commit.is_some();
    Some(Net { how: How::Changed, lines: Some((more, less)), same, made, commit })
}

/// The file without the changes of the session, the newest taken out first.
fn before<'a>(edits: &[&'a Edit], now: &[&'a str]) -> Vec<&'a str> {
    let mut text = now.to_vec();
    for edit in edits.iter().rev() {
        for hunk in edit.hunks.iter().flatten().rev() {
            undo(&mut text, hunk);
        }
    }
    text
}
/// Puts the old lines back. When they are not there any more, somebody has changed them since.
fn undo<'a>(text: &mut Vec<&'a str>, hunk: &'a Hunk) {
    let lines: Vec<(u8, &str)> = hunk
        .text
        .lines()
        .map(|l| l.trim_end_matches('\r'))
        // A note such as "No newline at end of file" is not a line of the file.
        .filter(|l| !l.starts_with('\\'))
        .map(|l| (l.bytes().next().unwrap_or(b' '), l.get(1..).unwrap_or("")))
        .collect();
    let is_kept = |l: &&(u8, &str)| l.0 != b'+' && l.0 != b'-';
    let head = lines.iter().take_while(is_kept).count();
    let tail = lines.iter().rev().take_while(is_kept).count().min(lines.len() - head);
    if head + tail >= lines.len() {
        return;
    }
    // With all lines around the change, and with fewer when others have changed those.
    for around in (0..=head.max(tail)).rev() {
        let (skip, end) = (head.saturating_sub(around), lines.len() - tail.saturating_sub(around));
        let part = &lines[skip..end];
        let new: Vec<&str> = part.iter().filter(|l| l.0 != b'-').map(|l| l.1).collect();
        if new.is_empty() {
            break;
        }
        // A short line such as `}` alone could be any other one, unless it is where it should be.
        let sure = around > 0 || new.iter().any(|l| l.trim().len() > 8);
        let near = (hunk.at + skip).saturating_sub(1);
        if let Some(at) = find(text, &new, near).filter(|at| sure || *at == near) {
            let old = part.iter().filter(|l| l.0 != b'+').map(|l| l.1);
            text.splice(at..at + new.len(), old);
            return;
        }
    }
}
/// The place of these lines that is nearest to where they should be.
fn find(text: &[&str], part: &[&str], near: usize) -> Option<usize> {
    let last = text.len().checked_sub(part.len())?;
    // Some logs write a tab as spaces.
    let same = |a: &&str, b: &&str| a == b || a.trim() == b.trim() && a.contains('\t');
    let fits = |at: usize| text[at..at + part.len()].iter().zip(part).all(|(a, b)| same(a, b));
    let near = near.min(last);
    (0..=near.max(last - near)).find_map(|far| {
        let below = near.checked_sub(far).filter(|at| fits(*at));
        below.or_else(|| Some(near + far).filter(|at| *at <= last && fits(*at)))
    })
}
/// The one small thing that was changed, such as a name that is a different one now.
fn small(ops: &[DiffOp], before: &[&str], now: &[&str]) -> Option<String> {
    let mut found: Option<String> = None;
    for op in ops.iter().filter(|op| op.tag() != DiffTag::Equal) {
        let (old, new) = (&before[op.old_range()], &now[op.new_range()]);
        let one = if old.len() == new.len() {
            let mut all = old.iter().zip(new).map(|(a, b)| swap(a, b));
            let first = all.next()??;
            all.all(|x| x.as_ref() == Some(&first)).then_some(first)?
        } else if old.len() + new.len() <= SMALL {
            let text = |list: &[&str]| list.iter().map(|l| l.trim()).collect::<Vec<_>>().join(" ");
            format!("{} → {}", text(old), text(new)).trim().to_owned()
        } else {
            return None;
        };
        if found.as_ref().is_some_and(|f| *f != one) {
            return None;
        }
        found = Some(one);
    }
    found.map(|text| crate::text::short(&text, 90))
}
/// The words that are different in two lines.
fn swap(old: &str, new: &str) -> Option<String> {
    let is_word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
    let mut head = old
        .char_indices()
        .zip(new.chars())
        .find(|((_, a), b)| a != b)
        .map_or_else(|| old.len().min(new.len()), |((at, _), _)| at);
    // Back to the start of the word.
    while let Some(c) = old[..head].chars().next_back().filter(|c| is_word(*c)) {
        head -= c.len_utf8();
    }
    let (a, b) = (&old[head..], &new[head..]);
    let mut tail: usize = a
        .chars()
        .rev()
        .zip(b.chars().rev())
        .take_while(|(a, b)| a == b)
        .map(|(a, _)| a.len_utf8())
        .sum();
    while let Some(c) = a[a.len() - tail..].chars().next().filter(|c| is_word(*c)) {
        tail -= c.len_utf8();
    }
    let (a, b) = (a[..a.len() - tail].trim(), b[..b.len() - tail].trim());
    (a.len() + b.len() > 0).then(|| format!("{a} → {b}").trim().to_owned())
}
/// Keeps the small change only where many files have it.
pub fn alike(rows: &mut [Row]) {
    let mut count: HashMap<String, usize> = HashMap::new();
    for same in rows.iter().filter(|r| !r.made).filter_map(|r| r.same.clone()) {
        *count.entry(same).or_default() += 1;
    }
    for row in rows {
        row.same = row.same.take().filter(|s| !row.made && count[s] >= SAME);
    }
}

/// Whether a program writes this file. `text` can be empty.
pub fn made(path: &str, text: &str) -> bool {
    const FOLDERS: [&str; 12] = [
        "node_modules",
        "dist",
        "build",
        "out",
        "target",
        "coverage",
        "vendor",
        "__pycache__",
        ".next",
        ".nuxt",
        ".svelte-kit",
        ".turbo",
    ];
    const LOCKS: [&str; 9] = [
        "package-lock.json",
        "npm-shrinkwrap.json",
        "pnpm-lock.yaml",
        "bun.lock",
        "bun.lockb",
        "go.sum",
        "packages.lock.json",
        "gradle.lockfile",
        "flake.lock",
    ];
    let (folder, name) = path.rsplit_once('/').unwrap_or(("", path));
    let end = |list: &[&str]| list.iter().any(|e| name.ends_with(e));
    if folder.split('/').any(|f| FOLDERS.contains(&f))
        || LOCKS.contains(&name)
        || end(&[".lock", ".min.js", ".min.css", ".map", ".snap", ".pyc"])
        || [".gen.", ".generated.", "_pb2.", ".pb."].iter().any(|m| name.contains(m))
    {
        return true;
    }
    let says = |l: &str| {
        let l = l.to_ascii_lowercase();
        l.contains("@generated") || l.contains("do not edit") || l.contains("autogenerated")
    };
    text.lines().take(5).any(says)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shown {
    /// The changes with a few lines around them, and `…` between two places. Absent when the log only
    /// names the file.
    pub patch: Option<Vec<Line>>,
    /// The changes are all since the last commit.
    pub since_commit: bool,
    pub text: String,
}
/// What a session has changed in a file small enough for a text diff.
pub fn shown(
    path: &str,
    edits: &[&Edit],
    commit: impl FnOnce() -> Option<String>,
) -> Option<Shown> {
    let new = edits.first()?.how == How::New;
    let gone = |edits: &[&Edit]| {
        let last = edits.iter().rev().find(|e| e.how == How::Gone)?;
        let lines = last.hunks.iter().flatten().flat_map(|h| h.text.lines());
        Some((1..).zip(lines).map(|(n, l)| Line(Some(n), l.to_owned())).collect())
    };
    let text = match read(path) {
        Now::Text(text) => text,
        Now::Data => return None,
        Now::Gone => {
            let whole = |text: String| {
                let one = |(n, l): (i64, &str)| Line(Some(n), format!("-{l}"));
                (1..).zip(text.lines()).map(one).collect()
            };
            let patch = gone(edits).or_else(|| commit().map(whole));
            return Some(Shown { patch, since_commit: false, text: String::new() });
        }
    };
    let now = split(&text);
    let mut patch = Vec::new();
    let commit = Some(edits).filter(|e| bare(e)).and_then(|_| commit());
    if new {
        patch.extend((1..).zip(&now).map(|(n, l)| Line(Some(n), format!("+{l}"))));
    } else if commit.is_none() && edits.iter().all(|e| e.hunks.is_none()) {
        return Some(Shown { patch: None, since_commit: false, text });
    } else {
        let before = commit.as_deref().map_or_else(|| before(edits, &now), split);
        for part in group_diff_ops(capture_diff_slices(Algorithm::Myers, &before, &now), AROUND) {
            if !patch.is_empty() {
                patch.push(Line(None, " …".into()));
            }
            for op in part {
                let line =
                    |sign: char, n: usize, l: &str| Line(Some(n as i64 + 1), format!("{sign}{l}"));
                if op.tag() == DiffTag::Equal {
                    patch.extend(op.new_range().map(|n| line(' ', n, now[n])));
                    continue;
                }
                patch.extend(op.old_range().map(|n| line('-', n, before[n])));
                patch.extend(op.new_range().map(|n| line('+', n, now[n])));
            }
        }
    }
    let since_commit = commit.is_some();
    Some(Shown { patch: Some(patch), since_commit, text })
}

/// Reads a unified diff.
pub fn hunks(diff: &str) -> Vec<Hunk> {
    let mut out: Vec<Hunk> = Vec::new();
    let mut inside = false;
    for line in diff.lines() {
        if line.starts_with("@@") {
            // @@ -12,7 +14,9 @@
            let new = line.split('+').nth(1).and_then(|n| n.split([',', ' ']).next()?.parse().ok());
            out.push(Hunk { at: new.unwrap_or(1), text: String::new() });
            inside = true;
        } else if line.starts_with("diff ") || line.starts_with("Index: ") {
            inside = false;
        } else if let (true, Some(hunk)) = (inside, out.last_mut()) {
            hunk.text += line;
            hunk.text += "\n";
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edit(at: i64, hunks: &[(usize, &str)]) -> Edit {
        let hunks = hunks.iter().map(|(at, text)| Hunk { at: *at, text: text.to_string() });
        Edit { at, from: None, named: false, how: How::Changed, hunks: Some(hunks.collect()) }
    }
    fn lines(edits: &[&Edit], now: &str) -> Option<(usize, usize)> {
        net("a.ts", edits, Now::Text(now.into()), None)?.lines
    }
    #[test]
    fn counts_what_is_left_of_many_changes() {
        let one = edit(1, &[(1, " first line\n-old words\n+new words\n last line")]);
        let two = edit(2, &[(1, " first line\n-new words\n+newer words\n last line")]);
        // Twice the same place is one change.
        assert_eq!(lines(&[&one, &two], "first line\nnewer words\nlast line\n"), Some((1, 1)));
        // Lines that others put before it move it down, and are not its own.
        let moved = "added\nadded too\nfirst line\r\nnewer words\r\nlast line\r\n";
        assert_eq!(lines(&[&one, &two], moved), Some((1, 1)));
        // Others changed the line after it, so there is one line less around the change.
        assert_eq!(lines(&[&one], "first line\nnew words\nother end\n"), Some((1, 1)));
        // Its own work was replaced, or it took it back itself.
        assert_eq!(lines(&[&one], "first line\nsomething else\nlast line\n"), None);
        let back = edit(3, &[(1, " first line\n-newer words\n+old words\n last line")]);
        assert_eq!(lines(&[&one, &two, &back], "first line\nold words\nlast line\n"), None);
    }
    #[test]
    fn a_line_that_could_be_anywhere_is_left_alone() {
        let one = edit(1, &[(40, "-a\n+}")]);
        let mut text = vec!["}", "x", "}"];
        undo(&mut text, &one.hunks.as_ref().unwrap()[0]);
        assert_eq!(text, ["}", "x", "}"]);
        // Only lines went away: the ones around it say where.
        let gone = edit(1, &[(1, " start here\n-went away\n end here")]);
        let mut text = vec!["start here", "end here"];
        undo(&mut text, &gone.hunks.as_ref().unwrap()[0]);
        assert_eq!(text, ["start here", "went away", "end here"]);
    }
    #[test]
    fn knows_new_and_deleted_files() {
        let new = Edit { how: How::New, hunks: None, ..edit(1, &[]) };
        let change = edit(2, &[(1, "-a\n+b")]);
        let of = |edits: &[&Edit], now| net("a.ts", edits, now, None).map(|n| (n.how, n.lines));
        let text = || Now::Text("one\ntwo\n".into());
        assert_eq!(of(&[&new, &change], text()), Some((How::New, Some((2, 0)))));
        assert_eq!(of(&[&new, &change], Now::Gone), None);
        assert_eq!(of(&[&change], Now::Gone), Some((How::Gone, None)));
        let gone = Edit { how: How::Gone, ..edit(3, &[(1, "-a\n-b\n-c")]) };
        assert_eq!(of(&[&gone], Now::Gone), Some((How::Gone, Some((0, 3)))));
        assert_eq!(of(&[&change], Now::Data), Some((How::Changed, None)));
        let named = Edit { hunks: None, ..edit(4, &[]) };
        assert_eq!(of(&[&named], text()), Some((How::Changed, None)));
        // The last commit says more than the name alone, and only then it is used.
        let commit = |edits: &[&Edit]| {
            let net = net("a.ts", edits, text(), Some("one\n")).unwrap();
            (net.lines, net.commit)
        };
        assert_eq!(commit(&[&change, &named]), (Some((1, 0)), true));
        let own = edit(2, &[(1, " one\n-2\n+two")]);
        assert_eq!(commit(&[&own]), (Some((1, 1)), false));
    }
    #[test]
    fn finds_the_same_small_change() {
        assert_eq!(
            swap("  const x = useOne(a)", "  const x = useOther(a)").unwrap(),
            "useOne → useOther"
        );
        assert_eq!(swap("import { b }", "import { b, c }").unwrap(), "b → b, c");
        let one = edit(
            1,
            &[(1, "-call(useOne)\n+call(useOther)\n keep this line\n-useOne()\n+useOther()")],
        );
        let now = "call(useOther)\nkeep this line\nuseOther()\n";
        let same = net("a.ts", &[&one], Now::Text(now.into()), None).unwrap().same;
        assert_eq!(same.as_deref(), Some("useOne → useOther"));
        let row = |n: usize, same: &str| Row {
            path: n.to_string(),
            tree: None,
            how: How::Changed,
            more: Some(1),
            less: Some(1),
            at: 0,
            made: false,
            since_commit: false,
            same: Some(same.into()),
            also: None,
        };
        let mut rows: Vec<Row> = (0..4).map(|n| row(n, "a → b")).chain([row(9, "c → d")]).collect();
        alike(&mut rows);
        assert_eq!(rows.iter().filter(|r| r.same.is_some()).count(), 4);
    }
    #[test]
    fn knows_what_programs_write() {
        for path in
            ["a/package-lock.json", "Cargo.lock", "web/dist/app.js", "x/api.gen.ts", "app.min.js"]
        {
            assert!(made(path, ""), "{path}");
        }
        assert!(made("types.ts", "// Code generated by x. DO NOT EDIT.\nexport {}"));
        assert!(!made("src/building/lock.ts", "export const lock = 1"));
    }
    #[test]
    fn finds_the_place_of_a_file() {
        let roots = ["/repo", "/repo/.trees/fix", "/other/tree"].map(Path::new);
        let roots = Roots::new(roots.into_iter());
        let shown = |path: &str| roots.place(path).map(|p| p.1);
        assert_eq!(shown("/repo/src/a.ts").as_deref(), Some("src/a.ts"));
        assert_eq!(shown("/repo/.trees/fix/src/a.ts").as_deref(), Some("src/a.ts"));
        assert_eq!(roots.place("/other/tree/./b/../a.ts").unwrap().0, "/other/tree/a.ts");
        assert_eq!(shown("src/a.ts").as_deref(), Some("src/a.ts"));
        assert_eq!(shown("/tmp/a.ts"), None);
        assert_eq!(shown("/repo/.git/index"), None);
        assert_eq!(shown("/repo-2/a.ts"), None);
        if cfg!(windows) {
            let roots = Roots::new([Path::new(r"\\?\C:\Repo")].into_iter());
            let place = |path: &str| roots.place(path).unwrap().0;
            assert_eq!(place(r"c:\repo\src\a.ts"), "C:/Repo/src/a.ts");
            assert_eq!(place("/c/Repo/src/a.ts"), "C:/Repo/src/a.ts");
        }
    }
    #[test]
    fn long_commands_do_not_take_the_work_of_others() {
        let by = |from: Option<i64>, at: i64| Edit { from, ..edit(at, &[]) };
        let build = by(Some(10_000), 90_000);
        // Another session used its own tool, or a short command, while the build ran.
        assert!(build.is_of(&by(None, 50_000)));
        assert!(build.is_of(&by(Some(49_000), 50_000)));
        assert!(!by(Some(49_000), 50_000).is_of(&build));
        assert!(!by(None, 50_000).is_of(&build));
        assert!(!build.is_of(&by(Some(94_000), 95_000)));
        // It works on that file, so the change is its own, whatever the time.
        assert!(build.is_of(&by(None, 95_000)));
        // The one that names the file has changed it, however long it ran.
        let named = Edit { named: true, ..by(Some(10_000), 90_000) };
        let short = by(Some(49_000), 50_000);
        assert!(short.is_of(&named) && !named.is_of(&short));
        assert!(named.is_of(&by(None, 50_000)));
        let both = Edit { named: true, ..short };
        assert!(!both.is_of(&named) && !named.is_of(&both));
    }
    #[test]
    fn reads_unified_diffs() {
        let text = "Index: a.ts\n--- a.ts\n+++ a.ts\n@@ -1,2 +1,2 @@\n a\n-b\n+c\n@@ -9 +10,2 @@\n x\n+y\n\\ No newline at end of file\n";
        let found = hunks(text);
        assert_eq!(found.iter().map(|h| h.at).collect::<Vec<_>>(), [1, 10]);
        assert_eq!(found[0].text, " a\n-b\n+c\n");
        // Those of Codex have no names before them, and can have no numbers.
        assert_eq!(hunks("@@\n-a\n+b\n")[0].at, 1);
    }
}
