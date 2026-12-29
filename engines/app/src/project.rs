//! The folder of a project.
use crate::{
    fault,
    fault::Res,
    home::there,
    paths::{dirname, inside, is_absolute, join, real, real_or, relative, resolve},
};
use fledgent_js as js;
use sha2::{Digest, Sha256};
use std::{fs, path::Path};

pub fn hash(data: impl AsRef<[u8]>) -> String {
    crate::home::hex(&Sha256::digest(data))
}
pub fn short(text: &str) -> String {
    hash(text)[..16].to_owned()
}
/// A project folder can be deleted, moved or renamed, or its drive is not connected.
pub fn folder_there(root: &str) -> bool {
    Path::new(root).is_dir()
}
/// Whether a folder belongs to this project, and not to a repository inside of it.
pub fn member(root: &str, dir: &str) -> bool {
    let Some(mut dir) = is_absolute(dir).then(|| real(dir).ok()).flatten() else { return false };
    if !folder_there(&dir) || !inside(root, &dir) {
        return false;
    }
    while !relative(root, &dir).is_empty() {
        if fs::symlink_metadata(join(&[&dir, ".git"])).is_ok() {
            return false;
        }
        dir = dirname(&dir);
    }
    true
}
/// Stops work in a project whose folder is missing, or whose path leads somewhere else now.
pub fn check_root(root: &str) -> Res<()> {
    check_root_or(root, || fault!("rootChanged"))
}
pub fn check_root_or(root: &str, changed: impl FnOnce() -> fault::Fault) -> Res<()> {
    if !folder_there(root) {
        return Err(fault!("projectFolderGone", path = root));
    }
    if real(root)? != root {
        Err(changed())
    } else {
        Ok(())
    }
}
/// A name for the agent of a folder, from the name of the folder.
pub fn name_of(dir: &str) -> String {
    let small = crate::paths::basename(dir).to_lowercase();
    let mut name = String::new();
    for c in small.chars() {
        let fine = c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
        (0..if fine { 1 } else { c.len_utf16() })
            .for_each(|_| name.push(if fine { c } else { '-' }));
    }
    if name.starts_with(|c: char| !c.is_ascii_lowercase()) {
        name.insert_str(0, "repo-");
    }
    name.truncate(48);
    if name.is_empty() {
        "agent".into()
    } else {
        name
    }
}
/// The repo around a folder. For a linked worktree that is the repo it was made from.
pub fn repo_of(dir: &str) -> std::io::Result<String> {
    let mut at = dir.to_owned();
    loop {
        let git = join(&[&at, ".git"]);
        match fs::metadata(&git) {
            Ok(found) if found.is_dir() => return Ok(at),
            Ok(_) => {
                let text = String::from_utf8_lossy(&fs::read(&git)?).into_owned();
                let link = js::pattern!(r"^gitdir: (.+?)[\\/]\.git[\\/]worktrees[\\/]");
                let main = link.captures(&text).map(|m| m[1].to_owned());
                return Ok(match main.filter(|main| there(main)) {
                    Some(main) => real_or(&resolve(&[&at, &main])),
                    None => at,
                });
            }
            Err(_) => {}
        }
        let up = dirname(&at);
        if up == at {
            return Ok(dir.to_owned());
        }
        at = up;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    #[test]
    fn a_name_comes_from_the_folder() {
        let named = |name: &str| name_of(&join(&["x", name]));
        assert_eq!(named("My App_2"), "my-app-2");
        assert_eq!(named("3d"), "repo-3d");
        assert_eq!(named(".config"), "repo--config");
        assert_eq!(named("Dự án😀"), "d---n--");
        assert_eq!(named(&"a".repeat(80)).len(), 48);
        assert_eq!(name_of(""), "agent");
    }
    #[test]
    fn a_repo_inside_is_not_part_of_the_project() {
        let desk = Desk::new("member");
        for dir in ["a/b", "other/.git", "other/c"] {
            fs::create_dir_all(desk.at(dir)).unwrap();
        }
        assert!(member(&desk.0, &desk.0) && member(&desk.0, &desk.at("a/b")));
        assert!(!member(&desk.0, &desk.at("other/c")) && !member(&desk.0, &desk.at("other")));
        assert!(
            !member(&desk.at("a"), &desk.0)
                && !member(&desk.0, "a")
                && !member(&desk.0, &desk.at("x"))
        );
    }
    #[test]
    fn a_worktree_belongs_to_its_repo() {
        let desk = Desk::new("worktree");
        fs::create_dir_all(desk.at("main/.git/worktrees/w")).unwrap();
        fs::create_dir_all(desk.at("main/src/deep")).unwrap();
        desk.write("w/.git", &format!("gitdir: {}/.git/worktrees/w\n", desk.at("main")));
        desk.write("lost/.git", "gitdir: /gone/.git/worktrees/w\n");
        assert_eq!(repo_of(&desk.at("main/src/deep")).unwrap(), desk.at("main"));
        assert_eq!(repo_of(&desk.at("w")).unwrap(), desk.at("main"));
        assert_eq!(repo_of(&desk.at("lost")).unwrap(), desk.at("lost"));
    }
    #[test]
    fn a_folder_that_moved_stops_the_work() {
        let desk = Desk::new("root");
        let (a, b) = (desk.at("a"), desk.at("b"));
        fs::create_dir(&a).unwrap();
        crate::testing::link(&a, &b);
        assert!(check_root(&a).is_ok());
        assert!(check_root(&b).unwrap_err().is("rootChanged"));
        assert!(check_root(&desk.at("c")).unwrap_err().is("projectFolderGone"));
    }
}
