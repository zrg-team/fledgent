//! Which project a folder belongs to, for reports about the whole computer.
use crate::scope::{Place, Scope};
use serde::Deserialize;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

#[derive(Clone, PartialEq, Deserialize)]
pub struct Repo {
    pub id: String,
    pub root: String,
}
/// Finds the repo of a folder, or the folder that stands for it in the report.
pub struct Places<'a> {
    repos: Vec<(&'a Repo, Option<Scope>)>,
    seen: HashMap<String, (Option<String>, Option<String>)>,
}
impl<'a> Places<'a> {
    pub fn new(repos: &'a [Repo], neutral: &[String], home: &str) -> Self {
        let open = |r: &'a Repo| (r, Scope::new(&r.root, neutral, home).ok());
        Places { repos: repos.iter().map(open).collect(), seen: HashMap::new() }
    }
    pub fn has(&self, id: &str) -> bool {
        self.repos.iter().any(|(r, _)| r.id == id)
    }
    pub fn of(&mut self, dir: Option<&str>) -> (Option<String>, Option<String>) {
        let Some(dir) = dir else { return (None, None) };
        if let Some(place) = self.seen.get(dir) {
            return place.clone();
        }
        let path = Path::new(dir);
        let inside = |(repo, scope): &&(&Repo, Option<Scope>)| match scope {
            Some(scope) => scope.place(path) == Place::Inside,
            // The folder of this repo is gone, but its old sessions still belong to it.
            None => path.starts_with(&repo.root),
        };
        let place = match self.repos.iter().find(inside) {
            Some((repo, _)) => (Some(repo.id.clone()), None),
            None => (None, Some(top(path))),
        };
        self.seen.insert(dir.to_owned(), place.clone());
        place
    }
}
/// The repo around a folder, so that its subfolders are one entry.
fn top(dir: &Path) -> String {
    let repo: Option<PathBuf> =
        dir.ancestors().find(|d| d.join(".git").exists()).map(Path::to_owned);
    let text = repo.as_deref().unwrap_or(dir).to_string_lossy().into_owned();
    let text = text.strip_prefix(r"\\?\").unwrap_or(&text);
    // Clients write the same Windows folder as `c:\code` and as `C:/code`.
    match text.as_bytes() {
        [drive, b':', ..] => {
            char::from(drive.to_ascii_uppercase()).to_string() + &text[1..].replace('/', "\\")
        }
        _ => text.to_owned(),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_folder_has_one_name() {
        // OpenCode writes the first one, and VS Code the second.
        let names = ["C:/no-such/app", r"c:\no-such\app", r"\\?\C:\no-such\app"];
        for dir in names {
            assert_eq!(top(Path::new(dir)), r"C:\no-such\app");
        }
        assert_eq!(top(Path::new("/no-such/app")), "/no-such/app");
    }
}
