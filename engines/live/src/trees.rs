//! The linked worktrees of a repository, read from its .git folder.
use crate::model::Tree;
use std::{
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
/// The worktree a folder is in.
pub fn holds(trees: &[Tree], dir: &Path) -> Option<String> {
    let real = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_owned());
    if trees.is_empty() {
        return None;
    }
    let dir = real(dir);
    let mine = trees.iter().filter(|t| dir.starts_with(real(Path::new(&t.path))));
    // One worktree can be inside another. The deepest one is meant.
    mine.max_by_key(|t| t.path.len()).map(|t| t.id.clone())
}
/// A folder below the project or worktree, for display.
pub fn below(root: &Path, dir: &Path) -> Option<String> {
    let real = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_owned());
    let rest = real(dir).strip_prefix(real(root)).ok()?.to_string_lossy().replace('\\', "/");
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
        assert_eq!(holds(&trees, &tree.join("src")).as_deref(), Some("fix"));
        assert_eq!(holds(&trees, &dir.join("repo")), None);
        assert_eq!(below(&tree, &tree.join("src")).as_deref(), Some("src"));
        assert_eq!(git_dir(&dir.join("repo")).and_then(|g| branch(&g)).as_deref(), Some("main"));
        assert_eq!(git_dir(&tree).and_then(|g| branch(&g)).as_deref(), Some("0123456"));
        fs::remove_dir_all(dir).unwrap();
    }
}
