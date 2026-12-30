//! The linked worktrees of a repository, read from its .git folder.
use crate::model::Tree;
use std::{
    cell::RefCell,
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

/// The branch in a HEAD file, or the short commit when no branch is checked out.
pub fn branch(git: &Path) -> Option<String> {
    let head = fs::read_to_string(git.join("HEAD")).ok()?;
    let head = head.trim();
    Some(match head.strip_prefix("ref: refs/heads/") {
        Some(name) => name.to_owned(),
        None => head.get(..7)?.to_owned(),
    })
}
/// The folder with the data of this checkout. In a linked worktree, .git is a file that names it.
pub fn git_dir(root: &Path) -> Option<PathBuf> {
    let git = root.join(".git");
    if git.is_dir() {
        return Some(git);
    }
    let text = fs::read_to_string(&git).ok()?;
    Some(root.join(text.trim().strip_prefix("gitdir:")?.trim()))
}
pub fn list(root: &Path) -> Vec<Tree> {
    let Ok(all) = fs::read_dir(root.join(".git").join("worktrees")) else { return vec![] };
    let mut out: Vec<Tree> = all
        .flatten()
        .filter_map(|item| {
            let link = fs::read_to_string(item.path().join("gitdir")).ok()?;
            let folder = item.path().join(link.trim()).parent()?.to_owned();
            folder.is_dir().then(|| Tree {
                id: item.file_name().to_string_lossy().into_owned(),
                path: folder.to_string_lossy().into_owned(),
                branch: branch(&item.path()),
            })
        })
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}
/// The real places of folders. The same few are asked for again and again in one look, and each
/// time the system has to open them.
#[derive(Default)]
pub struct Real(RefCell<HashMap<PathBuf, PathBuf>>);
impl Real {
    pub fn of(&self, dir: &Path) -> PathBuf {
        if let Some(known) = self.0.borrow().get(dir) {
            return known.clone();
        }
        // One that is not there yet can come.
        let Ok(real) = fs::canonicalize(dir) else { return dir.to_owned() };
        self.0.borrow_mut().insert(dir.to_owned(), real.clone());
        real
    }
    /// A folder can be moved, or a link can lead elsewhere later.
    pub fn forget(&self) {
        self.0.borrow_mut().clear();
    }
}
/// The worktree a folder is in.
pub fn holds(trees: &[Tree], dir: &Path, real: &Real) -> Option<String> {
    if trees.is_empty() {
        return None;
    }
    let dir = real.of(dir);
    let mine = trees.iter().filter(|t| dir.starts_with(real.of(Path::new(&t.path))));
    // One worktree can be inside another. The deepest one is meant.
    mine.max_by_key(|t| t.path.len()).map(|t| t.id.clone())
}
/// A folder below the project or worktree, for display.
pub fn below(root: &Path, dir: &Path, real: &Real) -> Option<String> {
    let dir = real.of(dir);
    let rest = dir.strip_prefix(real.of(root)).ok()?.to_string_lossy().replace('\\', "/");
    (!rest.is_empty()).then_some(rest)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_worktrees() {
        let dir = std::env::temp_dir().join(format!("fl-trees-{}", std::process::id()));
        let link = dir.join("repo/.git/worktrees/fix");
        fs::create_dir_all(&link).unwrap();
        fs::create_dir_all(dir.join("repo/.trees/fix/src")).unwrap();
        fs::write(dir.join("repo/.git/HEAD"), "ref: refs/heads/main\n").unwrap();
        fs::write(link.join("HEAD"), "0123456789abcdef\n").unwrap();
        let tree = dir.join("repo/.trees/fix");
        fs::write(link.join("gitdir"), tree.join(".git").display().to_string()).unwrap();
        fs::write(tree.join(".git"), format!("gitdir: {}\n", link.display())).unwrap();
        // One whose folder was deleted without telling git.
        fs::create_dir_all(dir.join("repo/.git/worktrees/gone")).unwrap();
        fs::write(dir.join("repo/.git/worktrees/gone/gitdir"), "/none/.git").unwrap();
        let trees = list(&dir.join("repo"));
        assert_eq!(trees.len(), 1);
        assert_eq!(trees[0].branch.as_deref(), Some("0123456"));
        let real = Real::default();
        assert_eq!(holds(&trees, &tree.join("src"), &real).as_deref(), Some("fix"));
        assert_eq!(holds(&trees, &dir.join("repo"), &real), None);
        assert_eq!(below(&tree, &tree.join("src"), &real).as_deref(), Some("src"));
        // A folder that comes later is found, also when somebody has asked too early. One that was found
        // is not asked for again.
        let _ = below(&tree, &tree.join("new"), &real);
        fs::create_dir_all(tree.join("new")).unwrap();
        assert_eq!(below(&tree, &tree.join("new"), &real).as_deref(), Some("new"));
        fs::remove_dir(tree.join("new")).unwrap();
        assert_eq!(below(&tree, &tree.join("new"), &real).as_deref(), Some("new"));
        real.forget();
        assert_eq!(real.of(&tree.join("new")), tree.join("new"));
        assert_eq!(git_dir(&dir.join("repo")).and_then(|g| branch(&g)).as_deref(), Some("main"));
        assert_eq!(git_dir(&tree).and_then(|g| branch(&g)).as_deref(), Some("0123456"));
        fs::remove_dir_all(dir).unwrap();
    }
}
