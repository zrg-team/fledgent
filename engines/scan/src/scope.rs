//! Decides which project folder a path belongs to.
use regex::Regex;
use std::{
    fs,
    path::{Component, Path, PathBuf},
    sync::LazyLock,
};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Place {
    Inside,
    /// The client's own scratch and memory folders. Using them says nothing about the project.
    Neutral,
    Outside,
}
pub struct Scope {
    root: PathBuf,
    worktrees: PathBuf,
    neutral: Vec<PathBuf>,
    home: Option<PathBuf>,
    /// Accepts every folder. Used for the cost report, which never learns anything.
    pub any: bool,
}
impl Scope {
    pub fn any(home: &str) -> Self {
        Scope {
            root: PathBuf::new(),
            worktrees: PathBuf::new(),
            neutral: vec![],
            home: (!home.is_empty()).then(|| home.into()),
            any: true,
        }
    }
    pub fn new(root: &str, neutral: &[String], home: &str) -> std::io::Result<Self> {
        let root = fs::canonicalize(root)?;
        Ok(Scope {
            worktrees: real(&root.join(".git").join("worktrees")),
            neutral: neutral.iter().map(|p| real(Path::new(p))).collect(),
            home: (!home.is_empty()).then(|| home.into()),
            root,
            any: false,
        })
    }
    /// Expands shell spellings. None when the target is only known at run time.
    pub fn expand(&self, base: &Path, text: &str) -> Option<PathBuf> {
        let mut text = match text.strip_prefix("file://") {
            Some(uri) => decode(uri)?,
            None => text.to_owned(),
        };
        let homes = ["~", "$HOME", "${HOME}", "$env:USERPROFILE", "%USERPROFILE%"];
        for name in homes {
            let head = text.get(..name.len()).is_some_and(|s| s.eq_ignore_ascii_case(name));
            if head && matches!(text.as_bytes().get(name.len()), None | Some(b'/' | b'\\')) {
                text = self.home.as_ref()?.to_string_lossy().into_owned() + &text[name.len()..];
                break;
            }
        }
        if text.is_empty() || text.contains(['$', '%', '`', '*', '?', '\0', '\n']) {
            return None;
        }
        if cfg!(windows) {
            text = windows(text);
            // Not a path, for example a web address.
            if text.char_indices().any(|(i, c)| c == ':' && i != 1) {
                return None;
            }
        }
        Some(clean(&base.join(text)))
    }
    pub fn is_root(&self, dir: &Path) -> bool {
        real(dir) == self.root
    }
    pub fn place(&self, dir: &Path) -> Place {
        if self.any {
            return Place::Inside;
        }
        let dir = real(dir);
        if self.belongs(&dir) {
            Place::Inside
        } else if self.neutral.iter().any(|n| {
            // A repository cloned into a scratch folder is still another project.
            let mut below = dir.ancestors().take_while(|d| d != n);
            dir.starts_with(n) && !below.any(|d| d.join(".git").exists())
        }) {
            Place::Neutral
        } else {
            Place::Outside
        }
    }
    /// The nearest repository decides. Another repository nested in this folder is a
    /// different project, while a linked worktree of this one is the same project.
    fn belongs(&self, dir: &Path) -> bool {
        for d in dir.ancestors() {
            if d == self.root {
                return true;
            }
            if let Some(link) = repo(d) {
                return self.linked(link.as_deref());
            }
        }
        false
    }
    fn linked(&self, link: Option<&Path>) -> bool {
        link.is_some_and(|p| p != self.worktrees && p.starts_with(&self.worktrees))
    }
    /// The same as `place` with the answer `Inside`, for a folder that was looked at before.
    pub fn holds(&self, around: &Around) -> bool {
        self.any || around.up.contains(&self.root) || self.linked(around.link.as_deref())
    }
}
/// What decides about a folder. It is looked up once, however many projects are asked for it.
pub struct Around {
    /// The folder and those around it, up to the nearest repository.
    up: Vec<PathBuf>,
    link: Option<PathBuf>,
}
impl Around {
    pub fn new(dir: &Path) -> Self {
        let (mut up, mut link) = (vec![], None);
        for d in real(dir).ancestors() {
            up.push(d.to_owned());
            if let Some(found) = repo(d) {
                link = found;
                break;
            }
        }
        Around { up, link }
    }
}
/// Whether this folder is a repository, and where a linked worktree really belongs to.
fn repo(d: &Path) -> Option<Option<PathBuf>> {
    let git = d.join(".git");
    let meta = fs::symlink_metadata(&git).ok()?;
    let text = meta.is_file().then(|| fs::read_to_string(&git).ok()).flatten();
    let link = text.as_deref().and_then(|s| s.trim().strip_prefix("gitdir:"));
    Some(link.map(|p| real(&clean(&d.join(p.trim())))))
}
/// The path of a file address, without its host. Codex stores folders this way.
fn decode(uri: &str) -> Option<String> {
    let path = &uri[uri.find('/')?..];
    let mut out = Vec::with_capacity(path.len());
    let mut rest = path.bytes();
    while let Some(b) = rest.next() {
        out.push(if b == b'%' {
            let hex = [rest.next()?, rest.next()?];
            u8::from_str_radix(std::str::from_utf8(&hex).ok()?, 16).ok()?
        } else {
            b
        });
    }
    String::from_utf8(out).ok()
}
/// Git Bash writes C:\x as /c/x, and its /tmp is the user's temp folder.
fn windows(text: String) -> String {
    let b = text.as_bytes();
    if b.len() > 2 && b[0] == b'/' && b[1].is_ascii_alphabetic() && b[2] == b':' {
        return text[1..].to_owned();
    }
    for prefix in ["/", "/cygdrive/", "/mnt/"] {
        let n = prefix.len();
        if text.starts_with(prefix)
            && b.get(n).is_some_and(u8::is_ascii_alphabetic)
            && matches!(b.get(n + 1), None | Some(b'/'))
        {
            return format!("{}:/{}", &text[n..n + 1], text.get(n + 2..).unwrap_or(""));
        }
    }
    if text == "/tmp" || text.starts_with("/tmp/") {
        return std::env::temp_dir().to_string_lossy().into_owned() + &text[4..];
    }
    text
}
fn clean(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            c => out.push(c),
        }
    }
    out
}
/// Resolves links in the part that exists. Folders are often deleted after a session,
/// so the missing part is kept as written.
fn real(p: &Path) -> PathBuf {
    for a in p.ancestors() {
        if let Ok(found) = fs::canonicalize(a) {
            return match p.strip_prefix(a) {
                Ok(rest) if !rest.as_os_str().is_empty() => found.join(rest),
                _ => found,
            };
        }
    }
    p.to_owned()
}

/// The command itself, without a move to the folder it was already in and without
/// redirections. Neither changes what ran or its exit code.
pub fn bare(command: &str, is_root: impl Fn(&str) -> bool) -> &str {
    static LEAD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)^\s*(?:cd|pushd|chdir|set-location)[ \t]+",
            r"(?:(?:-Path|-LiteralPath|--|/d)[ \t]+)*",
            r#"(?:"([^"\n]*)"|'([^'\n]*)'|((?:\\ |[^\s;&|()<>"'])+))\s*(?:&&|;|\n)\s*"#,
        ))
        .unwrap()
    });
    static TAIL: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?:\s*;|\s+(?:2>&1|[*&12]?>>?[ \t]*[^\s;&|<>()]+))+\s*$").unwrap()
    });
    let mut rest = command;
    if let Some(c) = LEAD.captures(command) {
        let to = c.get(1).or(c.get(2)).or(c.get(3)).map_or("", |m| m.as_str());
        if is_root(&to.replace("\\ ", " ")) {
            rest = &command[c.get(0).map_or(0, |m| m.end())..];
        }
    }
    &rest[..TAIL.find(rest).map_or(rest.len(), |m| m.start())]
}

pub struct Move {
    pub to: String,
    /// `git -C` runs elsewhere without changing the shell's folder.
    pub stays: bool,
}
/// Folders a command line moves to.
pub fn moves(command: &str) -> Vec<Move> {
    static CD: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(concat!(
            r"(?i)(?:^|[;&|()\s])(?:(git\s+(?-i:-C))|cd|pushd|chdir|set-location)[ \t]+",
            r"(?:(?:-Path|-LiteralPath|--|/d|-P|-L)[ \t]+)*",
            r#"(?:"([^"\n]*)"|'([^'\n]*)'|((?:\\ |[^\s;&|()<>"'])+))"#,
        ))
        .unwrap()
    });
    CD.captures_iter(command)
        .filter_map(|c| {
            let to = match (c.get(2).or(c.get(3)), c.get(4)) {
                (Some(quoted), _) => quoted.as_str().to_owned(),
                (_, Some(bare)) if !bare.as_str().starts_with('-') => {
                    bare.as_str().replace("\\ ", " ")
                }
                _ => return None,
            };
            Some(Move { to, stays: c.get(1).is_some() })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn finds_folder_changes() {
        let to = |s| moves(s).into_iter().map(|m| m.to).collect::<Vec<_>>();
        assert_eq!(to("cd ../other && pnpm test"), ["../other"]);
        assert_eq!(to(r#"cd "/c/My Repo/x"; cd 'b c' && ls"#), ["/c/My Repo/x", "b c"]);
        assert_eq!(to(r"Set-Location -LiteralPath C:\a\b"), [r"C:\a\b"]);
        assert_eq!(to("git -C /srv/x status"), ["/srv/x"]);
        assert_eq!(to(r"(cd My\ Repo)"), ["My Repo"]);
        assert!(to("git -c user.name=x commit && cd - && abcd x && popd").is_empty());
    }
    #[test]
    fn strips_what_does_not_change_the_command() {
        let b = |s| bare(s, |to| to == "/repo");
        for s in [
            "npm test",
            "npm test 2>&1",
            "npm test;",
            "npm test *> build/out.log",
            "npm test > out.txt 2>&1",
            "cd /repo && npm test",
            "cd \"/repo\"; npm test 2>&1",
        ] {
            assert_eq!(b(s), "npm test", "{s}");
        }
        // A pipe reports the exit code of its last command, and another folder is another check.
        for s in
            ["npm test | tail -5", "npm test 2>&1 | tail", "cd web && npm test", "npm test || true"]
        {
            assert_eq!(b(s), s);
        }
    }
    #[test]
    fn places() {
        let base = std::env::temp_dir().join(format!("ra-scope-{}", std::process::id()));
        for d in
            ["repo/.git/worktrees/w", "repo/src", "repo/sub/.git", "tree", "other", "notes/x/.git"]
        {
            fs::create_dir_all(base.join(d)).unwrap();
        }
        let link = base.join("repo/.git/worktrees/w");
        fs::write(base.join("tree/.git"), format!("gitdir: {}\n", link.display())).unwrap();
        let text = |p: &str| base.join(p).to_string_lossy().into_owned();
        let s = Scope::new(&text("repo"), &[text("notes")], &text("")).unwrap();
        let at = |p: &str| s.place(&s.expand(&base.join("repo"), p).unwrap());
        assert_eq!(at("src"), Place::Inside);
        assert_eq!(at("gone/deeper"), Place::Inside);
        assert_eq!(at("src/../../other"), Place::Outside);
        assert_eq!(at("sub"), Place::Outside);
        assert_eq!(at("../tree/x"), Place::Inside);
        assert_eq!(at("~/notes/a"), Place::Neutral);
        assert_eq!(at("~/notes/x/y"), Place::Outside);
        assert_eq!(at("../repo-2"), Place::Outside);
        assert!(s.expand(&base, "$DIR/x").is_none());
        let slash = if cfg!(windows) { "/" } else { "" };
        let uri = |p: &str| format!("file://{slash}{}", text(p).replace('\\', "/"));
        assert_eq!(at(&uri("repo/my%20src")), Place::Inside);
        assert_eq!(at(&uri("other")), Place::Outside);
        if cfg!(windows) {
            assert!(s.expand(&base, "https://example.com/x").is_none());
            let bash = text("repo").replace('\\', "/").replacen("C:", "/c", 1);
            assert_eq!(at(&(bash + "/src")), Place::Inside);
        }
        fs::remove_dir_all(base).unwrap();
    }
}
