//! Finds the project folder that a folder of Claude Code is named after. The name alone does not
//! tell it, because every sign in the path became a hyphen.
use crate::{
    files::{folders, millis},
    text::alike,
};
use serde::{de::IgnoredAny, Deserialize};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
};

/// The folder of a session is in the first lines of its log.
const START: u64 = 64 << 10;
/// So many folders are looked through at most to find one by its name.
const WALK: usize = 3000;

/// What a name says about its folder.
#[derive(Clone, Debug, PartialEq)]
pub enum Found {
    /// The path of the folder, which can be gone.
    Path(String),
    /// It is gone, and nobody knows its path. This is the folder that it was in, and the rest of
    /// its name.
    Rest(String, String),
    Nothing,
}

/// The name that a folder has in `~/.claude/projects`.
pub fn name_of(path: &str) -> String {
    path.encode_utf16()
        .map(|c| match u8::try_from(c) {
            Ok(c) if c.is_ascii_alphanumeric() => char::from(c),
            _ => '-',
        })
        .collect()
}
#[derive(Default)]
pub struct Folders {
    /// Paths that Claude Code knows, and when its file was last written.
    listed: Vec<String>,
    stamp: (u64, i64),
    found: HashMap<String, Found>,
}
#[derive(Deserialize)]
struct State {
    #[serde(default)]
    projects: HashMap<String, IgnoredAny>,
}
impl Folders {
    /// `state` is the file in which Claude Code lists its projects.
    pub fn look(&mut self, state: &Path) {
        let stamp = fs::metadata(state).map_or((0, 0), |m| (m.len(), millis(&m)));
        if stamp == self.stamp {
            return;
        }
        self.stamp = stamp;
        let bytes = fs::read(state).unwrap_or_default();
        let state = serde_json::from_slice::<State>(&bytes);
        self.listed = state.map(|s| s.projects.into_keys().collect()).unwrap_or_default();
        self.listed.sort_unstable();
        // Another project can now have the name of one that was not found.
        self.found.retain(|_, found| matches!(found, Found::Path(_)));
    }
    /// `dir` is the folder of Claude Code with this name.
    pub fn of(&mut self, dir: &Path, name: &str) -> Found {
        if let Some(known) = self.found.get(name) {
            return known.clone();
        }
        let found = match self.listed(name).cloned().or_else(|| logged(dir, name)) {
            Some(path) => Found::Path(path),
            None => self.walked(name),
        };
        self.found.insert(name.to_owned(), found.clone());
        found
    }
    fn listed(&self, name: &str) -> Option<&String> {
        self.listed.iter().find(|p| alike(&name_of(p), name))
    }
    /// Goes down from the top of the drive through every folder that fits the name.
    fn walked(&self, name: &str) -> Found {
        let top = if cfg!(windows) {
            let drive = name.chars().next().filter(char::is_ascii_alphabetic);
            drive.map(|d| (format!("{}:\\", d.to_ascii_uppercase()), name[1..].strip_prefix("--")))
        } else {
            Some(("/".to_owned(), name.strip_prefix('-')))
        };
        let Some((top, Some(rest))) = top else { return Found::Nothing };
        let mut walk = Walk { left: WALK, last: None };
        if let Some(path) = walk.down(Path::new(&top), rest) {
            return Found::Path(path);
        }
        let Some((mut dir, mut rest)) = walk.last.filter(|(dir, _)| dir.is_dir()) else {
            return Found::Nothing;
        };
        // `shop-old` was rather beside the project `shop` than in it.
        let own = name_of(&dir.to_string_lossy());
        if let (Some(_), Some(up), Some(last)) = (self.listed(&own), dir.parent(), dir.file_name())
        {
            rest = format!("{}-{rest}", last.to_string_lossy());
            dir = up.to_owned();
        }
        Found::Rest(dir.to_string_lossy().into_owned(), rest)
    }
}
/// The logs of the sessions say where they were.
fn logged(dir: &Path, name: &str) -> Option<String> {
    let list = fs::read_dir(dir).ok()?.flatten();
    let logs = list.map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "jsonl"));
    let mut logs: Vec<(i64, PathBuf)> =
        logs.filter_map(|p| Some((millis(&fs::metadata(&p).ok()?), p))).collect();
    logs.sort_unstable_by(|a, b| b.cmp(a));
    for (_, log) in logs.iter().take(5) {
        let mut head = Vec::new();
        let Ok(file) = File::open(log) else { continue };
        if file.take(START).read_to_end(&mut head).is_err() {
            continue;
        }
        let head = String::from_utf8_lossy(&head);
        for part in head.split("\"cwd\":\"").skip(1) {
            let Some(raw) = part.split('"').next() else { continue };
            let Ok(cwd) = serde_json::from_str::<String>(&format!("\"{raw}\"")) else { continue };
            // A session can start below the folder that has the name.
            let own = |d: &&Path| alike(&name_of(&d.to_string_lossy()), name);
            if let Some(dir) = Path::new(&cwd).ancestors().find(own) {
                return Some(dir.to_string_lossy().into_owned());
            }
        }
    }
    None
}
struct Walk {
    left: usize,
    /// The folder with the least left of the name, and that rest.
    last: Option<(PathBuf, String)>,
}
impl Walk {
    fn down(&mut self, dir: &Path, rest: &str) -> Option<String> {
        if self.last.as_ref().is_none_or(|(_, last)| rest.len() < last.len()) {
            self.last = Some((dir.to_owned(), rest.to_owned()));
        }
        for next in folders(dir, false) {
            let own = name_of(&next.file_name()?.to_string_lossy());
            let Some(head) = rest.get(..own.len()) else { continue };
            if !alike(head, &own) {
                continue;
            }
            let more = &rest[own.len()..];
            if more.is_empty() {
                return Some(next.to_string_lossy().into_owned());
            }
            self.left = self.left.saturating_sub(1);
            if self.left == 0 {
                return None;
            }
            if let Some(found) = more.strip_prefix('-').and_then(|more| self.down(&next, more)) {
                return Some(found);
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn folders_are_named_like_the_client_does() {
        assert_eq!(name_of(r"C:\Users\me\My App_2"), "C--Users-me-My-App-2");
        assert_eq!(name_of("/home/mê/x.y"), "-home-m--x-y");
    }
    #[test]
    fn a_folder_is_found_by_its_name() {
        let base = std::env::temp_dir().join(format!("fl-memory-folder-{}", std::process::id()));
        let app = base.join("my-work").join("the app_2");
        fs::create_dir_all(&app).unwrap();
        fs::create_dir_all(base.join("my")).unwrap();
        let base = fs::canonicalize(&base).unwrap();
        let app = crate::files::shown(&fs::canonicalize(&app).unwrap());
        let name = name_of(&app);
        // On the disk, with a name that fits another folder too.
        let mut all = Folders::default();
        let same = |a: &Path, b: &Path| alike(&a.to_string_lossy(), &b.to_string_lossy());
        match all.walked(&name) {
            Found::Path(found) => assert!(alike(&found, &app), "{found} {app}"),
            other => panic!("{other:?}"),
        }
        // One that is gone was in the last folder that is still there.
        let near = |all: &Folders, of: &str| match all.walked(of) {
            Found::Rest(dir, rest) => (PathBuf::from(dir), rest),
            other => panic!("{other:?}"),
        };
        let (dir, rest) = near(&all, &format!("{name}-old-shop"));
        assert!(same(&dir, Path::new(&app)) && rest == "old-shop", "{dir:?} {rest}");
        // Beside a project that begins with the same word it was rather a project of its own.
        all.listed = vec![app.clone()];
        let (dir, rest) = near(&all, &format!("{name}-old-shop"));
        let up = Path::new(&app).parent().unwrap();
        assert!(same(&dir, up) && rest == "the app_2-old-shop", "{dir:?} {rest}");
        // In a log of a session that was in a folder below it.
        let logs = base.join("logs");
        fs::create_dir_all(&logs).unwrap();
        let gone = if cfg!(windows) { r"C:\gone\my.app" } else { "/gone/my.app" };
        let cwd = serde_json::to_string(&Path::new(gone).join("src").to_string_lossy()).unwrap();
        fs::write(logs.join("a.jsonl"), format!("{{\"cwd\":{cwd}}}\n")).unwrap();
        assert_eq!(logged(&logs, &name_of(gone)).as_deref(), Some(gone));
        assert_eq!(logged(&logs, "-other"), None);
        // In the list of the client itself, which is asked first.
        let state = base.join("state.json");
        let text = serde_json::json!({ "projects": { gone: { "x": [1] } }, "other": 1 });
        fs::write(&state, text.to_string()).unwrap();
        all.look(&state);
        assert_eq!(all.of(&base, &name_of(gone)), Found::Path(gone.into()));
        assert_eq!(all.of(&base, "no such name"), Found::Nothing);
        fs::remove_dir_all(&base).unwrap();
    }
}
