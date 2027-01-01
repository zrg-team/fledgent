//! The picker, setup and task writes all need the same answer for the same project.
//! Git can add a local rule. For SVN only accept an existing, confirmed exclusion.
use super::{task_git, task_svn};
use crate::{fault, fault::Res, home::World};
use std::{fs, path::Path};

#[derive(PartialEq)]
enum Repository {
    Git,
    Svn,
    Other,
    None,
}

fn repository(root: &Path) -> Repository {
    let mut found = Repository::None;
    for dir in root.ancestors() {
        // A repository inside another source control system needs protection in both.
        if [".hg", ".bzr", "_darcs", ".plastic", ".p4config", "P4CONFIG", ".jj"]
            .iter()
            .any(|name| dir.join(name).exists())
        {
            return Repository::Other;
        }
        for (name, kind) in [(".git", Repository::Git), (".svn", Repository::Svn)] {
            if dir.join(name).exists() {
                if found != Repository::None && found != kind {
                    return Repository::Other;
                }
                found = kind;
            }
        }
    }
    found
}

pub(super) fn suggest(root: &Path) -> bool {
    root.join(".git").exists() && repository(root) == Repository::Git
}

pub(in crate::service) fn availability(world: &World, root: &str) -> &'static str {
    let Ok(project) = fs::canonicalize(root) else { return "unavailable" };
    let tasks = project.join(".tasks");
    if tasks.exists() && (!tasks.is_dir() || fs::canonicalize(&tasks).ok().as_ref() != Some(&tasks))
    {
        return "unavailable";
    }
    match repository(&project) {
        Repository::Git => match task_git::available(world, root) {
            Ok(()) => "git",
            Err(e) if e.is("taskGitTracked") => "tracked",
            Err(_) => "unavailable",
        },
        Repository::Svn if task_svn::ignored(world, root) => "svn",
        Repository::Svn => "svnRequired",
        _ => "unavailable",
    }
}

/// Only return true when we created a rule we can remove later.
pub(super) fn enable(world: &World, root: &str) -> Res<bool> {
    match repository(Path::new(root)) {
        Repository::Git => task_git::enable(world, root),
        Repository::Svn if task_svn::ignored(world, root) => Ok(false),
        Repository::None => Err(fault!("taskGitUnavailable")),
        _ => Err(fault!("taskExclusionUnavailable")),
    }
}

pub(super) fn verify(world: &World, root: &str) -> Res<()> {
    match repository(Path::new(root)) {
        Repository::Git => task_git::verify(world, root),
        Repository::Svn if task_svn::ignored(world, root) => Ok(()),
        _ => Err(fault!("taskExclusionUnavailable")),
    }
}
