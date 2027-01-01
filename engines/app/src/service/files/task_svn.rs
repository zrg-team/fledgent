//! Ask the local working copy about an existing directory. Leave all ignore rules alone.
use crate::{
    home::World,
    paths::shown,
    programs::{program, run, Job, Said},
};
use std::{fs, io::ErrorKind, path::Path, time::Duration};

fn confirmed(status: &Said) -> bool {
    status.ok() && status.errors.is_empty() && status.out.lines().eq(["I       .tasks"])
}

fn working_copy(root: &Path) -> Option<&Path> {
    let tasks = root.join(".tasks");
    if !tasks.is_dir() || fs::canonicalize(&tasks).ok()? != tasks {
        return None;
    }
    // A working copy of its own could track files even inside an ignored directory.
    for folder in [tasks.clone(), tasks.join("images")] {
        if !fs::symlink_metadata(folder.join(".svn"))
            .is_err_and(|e| e.kind() == ErrorKind::NotFound)
        {
            return None;
        }
    }
    root.ancestors().find(|p| p.join(".svn").is_dir())
}

pub(super) fn ignored(world: &World, root: &str) -> bool {
    let Ok(base) = fs::canonicalize(root) else { return false };
    let Some(repo) = working_copy(&base) else { return false };
    let exe = if cfg!(windows) { "svn.exe" } else { "svn" };
    let Some(file) = program(world, &shown(repo), exe) else { return false };
    // Without --show-updates this only reads local status. Skip externals and children.
    let args = [
        "status",
        "--non-interactive",
        "--no-auth-cache",
        "--ignore-externals",
        "--no-ignore",
        "--depth",
        "empty",
        "--",
        ".tasks",
    ]
    .map(str::to_owned);
    let mut job = Job::new(&file, &args, Duration::from_secs(5));
    job.dir = Some(root);
    job.most = 4096;
    let env = [
        "HOME",
        "USERPROFILE",
        "APPDATA",
        "LOCALAPPDATA",
        "SystemRoot",
        "TEMP",
        "TMP",
        "TMPDIR",
        "LANG",
        "LC_ALL",
    ];
    job.env =
        Some(env.into_iter().filter_map(|k| Some((k.into(), world.var(k)?.into()))).collect());
    run(job).is_ok_and(|status| confirmed(&status))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{link, Desk};

    #[test]
    fn only_an_ignored_directory_is_confirmed() {
        let mut answer = Said { code: Some(0), ..Default::default() };
        for out in [
            "",
            "?       .tasks",
            "A       .tasks",
            "X       .tasks",
            "I       other",
            "I       .tasks/file",
            "I       .tasks\n?       other",
        ] {
            answer.out = out.into();
            assert!(!confirmed(&answer), "{out}");
        }
        answer.out = "I       .tasks\r\n".into();
        assert!(confirmed(&answer));
        answer.errors = "svn: warning".into();
        assert!(!confirmed(&answer));
        answer.errors.clear();
        answer.code = Some(1);
        assert!(!confirmed(&answer));
    }

    #[test]
    fn accept_subprojects_but_never_nested_working_copies_or_links() {
        let desk = Desk::new("task-svn");
        let repo = fs::canonicalize(&desk.0).unwrap();
        let root = repo.join("part");
        fs::create_dir(repo.join(".svn")).unwrap();
        fs::create_dir(&root).unwrap();
        assert!(working_copy(&root).is_none());
        fs::create_dir(root.join(".tasks")).unwrap();
        assert_eq!(working_copy(&root), Some(repo.as_path()));
        fs::create_dir(root.join(".tasks").join(".svn")).unwrap();
        assert!(working_copy(&root).is_none());
        link(&desk.at("part"), &desk.at(".tasks"));
        assert!(working_copy(&repo).is_none());
    }
}
