//! A local exclusion for this project's .tasks directory. Git resolves the repository,
//! including the shared info directory of linked worktrees. Never change the index.
use crate::{
    fault,
    fault::{Fault, Res},
    home::{random, World},
    paths::shown,
    programs::{program, run, Job, Said},
    project::short,
    skills::find_programs,
};
use memchr::memmem::find;
use std::{
    fs::{self, OpenOptions},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    time::Duration,
};

fn unavailable() -> Fault {
    fault!("taskGitUnavailable")
}

/// Git in the folder of a project, without the hooks and the helpers of that project.
pub(in crate::service) struct Git<'a> {
    world: &'a World,
    root: &'a str,
    file: String,
}
impl<'a> Git<'a> {
    pub fn open(world: &'a World, root: &'a str) -> Res<Self> {
        let file = program(world, root, if cfg!(windows) { "git.exe" } else { "git" })
            .or_else(|| {
                find_programs(world, &["git"], &[root.to_owned()])
                    .ok()?
                    .swap_remove("git")
                    .map(|g| g.path)
            })
            .ok_or_else(unavailable)?;
        Ok(Self { world, root, file })
    }

    /// The same for another checkout of the repository.
    pub fn at<'b>(&'b self, root: &'b str) -> Git<'b> {
        Git { world: self.world, root, file: self.file.clone() }
    }
    pub fn ask(&self, args: &[&str]) -> Res<Said> {
        self.ask_long(args, Duration::from_secs(5), 1 << 20)
    }
    /// For an answer that can take its time, or be a long one.
    pub fn ask_long(&self, args: &[&str], wait: Duration, most: usize) -> Res<Said> {
        let options =
            ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null"];
        let args: Vec<_> = options.iter().chain(args).map(|s| s.to_string()).collect();
        let mut job = Job::new(&self.file, &args, wait);
        job.dir = Some(self.root);
        job.most = most;
        let vars = self.world.vars().filter(|(k, _)| !k.to_ascii_uppercase().starts_with("GIT_"));
        let mut env: Vec<_> = vars.map(|(k, v)| (k.to_owned(), v.to_owned())).collect();
        env.push(("GIT_NO_LAZY_FETCH".into(), "1".into()));
        job.env = Some(env);
        run(job).map_err(|_| unavailable())
    }

    fn ignored(&self) -> Res<bool> {
        let tracked = self.ask(&["ls-files", "-z", "--", ".tasks"])?;
        if !tracked.out.is_empty() {
            return Err(fault!("taskGitTracked"));
        }
        if !tracked.ok() {
            return Err(unavailable());
        }
        match self.ask(&["check-ignore", "-q", "--", ".tasks/"])?.code {
            Some(0) => Ok(true),
            Some(1) => Ok(false),
            _ => Err(unavailable()),
        }
    }

    fn exclusion(&self) -> Res<Exclusion> {
        let answer = self.ask(&[
            "rev-parse",
            "--show-prefix",
            "--show-toplevel",
            "--path-format=absolute",
            "--git-common-dir",
            "--git-path",
            "info/exclude",
        ])?;
        let lines: Vec<_> = answer.out.lines().collect();
        let [prefix, top, common, file] = lines.as_slice() else { return Err(unavailable()) };
        if !answer.ok()
            || answer.out.contains(['\r', '\u{fffd}'])
            || fs::symlink_metadata(Path::new(top).join(".git"))?.is_symlink()
            || !Path::new(common).is_absolute()
            || Path::new(common).join("info/exclude") != Path::new(file)
        {
            return Err(unavailable());
        }
        let git = fs::canonicalize(common)?;
        if Path::new(&shown(&git)) != Path::new(common) {
            return Err(unavailable());
        }
        // Escape wildcard characters in a subproject's name. The initial slash anchors
        // the rule at the repository root, and the last slash matches directories only.
        let mut pattern = String::new();
        for c in prefix.chars() {
            if matches!(c, '*' | '?' | '[' | ']' | '\\') {
                pattern.push('\\');
            }
            pattern.push(c);
        }
        let rule = format!("/{pattern}.tasks/\n# End Fledgent tasks\n");
        let block = format!("\n# Fledgent tasks {}\n{rule}", short(self.root));
        Ok(Exclusion { info: git.join("info"), rule, block })
    }
}

const MAX_BYTES: u64 = 1 << 20;

struct Exclusion {
    info: PathBuf,
    rule: String,
    block: String,
}

impl Exclusion {
    fn read(&self) -> Res<Option<Vec<u8>>> {
        let file = self.info.join("exclude");
        match fs::symlink_metadata(&file) {
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
            Ok(meta)
                if meta.is_file()
                    && meta.len() <= MAX_BYTES
                    && fs::canonicalize(&file)? == file =>
            {
                Ok(Some(fs::read(file)?))
            }
            _ => Err(unavailable()),
        }
    }

    fn change(&self, add: bool, ignored: bool) -> Res<bool> {
        let file = self.info.join("exclude");
        if !self.info.try_exists()? {
            if !add || ignored {
                return Ok(false);
            }
            fs::create_dir(&self.info)?;
        }
        if fs::canonicalize(&self.info)? != self.info {
            return Err(unavailable());
        }
        let old = self.read()?;
        let bytes = old.as_deref().unwrap_or_default();
        let block = self.block.as_bytes();
        let at = find(bytes, block);
        let next = match (add, at) {
            // Each linked worktree keeps its own block while it uses the shared rule.
            (true, None) if !ignored || find(bytes, self.rule.as_bytes()).is_some() => {
                [bytes, block].concat()
            }
            (false, Some(i)) => [&bytes[..i], &bytes[i + block.len()..]].concat(),
            _ => return Ok(false),
        };
        if next.len() as u64 > MAX_BYTES {
            return Err(unavailable());
        }
        // Preserve even non-UTF-8 comments and the original final newline, if any.
        let lock = self.info.join("exclude.lock");
        let mut out = OpenOptions::new().create_new(true).write(true).open(&lock)?;
        let result = (|| -> Res<bool> {
            out.write_all(&next)?;
            if old.is_some() {
                out.set_permissions(fs::metadata(&file)?.permissions())?;
            }
            out.sync_all()?;
            drop(out);
            if fs::canonicalize(&self.info)? != self.info || self.read()? != old {
                return Err(unavailable());
            }
            fs::rename(&lock, &file)?;
            Ok(true)
        })();
        if result.is_err() {
            let _ = fs::remove_file(lock);
        }
        result
    }
}

/// Check the same paths as enable without creating a directory or changing an ignore file.
pub(super) fn available(world: &World, root: &str) -> Res<()> {
    let git = Git::open(world, root)?;
    let ignored = git.ignored()?;
    let rule = git.exclusion()?;
    if rule.info.try_exists()? && fs::canonicalize(&rule.info)? != rule.info {
        return Err(unavailable());
    }
    let _ = rule.read()?;
    if !ignored {
        let parent = if rule.info.exists() {
            &rule.info
        } else {
            rule.info.parent().ok_or_else(unavailable)?
        };
        if fs::metadata(parent)?.permissions().readonly() {
            return Err(unavailable());
        }
        // A higher priority .gitignore can cancel the rule, even before .tasks exists.
        // Let Git try our pattern for this command alone, outside the working tree.
        let probe = Path::new(&world.data).join(format!(".task-check-{}", random(12)));
        let mut file = OpenOptions::new().create_new(true).write(true).open(&probe)?;
        let written = file.write_all(rule.rule.as_bytes());
        drop(file);
        let option = format!("core.excludesFile={}", shown(&probe));
        let checked = written
            .map_err(|_| unavailable())
            .and_then(|_| git.ask(&["-c", &option, "check-ignore", "-q", "--", ".tasks/"]));
        fs::remove_file(&probe)?;
        if !checked?.ok() {
            return Err(unavailable());
        }
    }
    Ok(())
}

pub(super) fn enable(world: &World, root: &str) -> Res<bool> {
    let git = Git::open(world, root)?;
    let ignored = git.ignored()?;
    let rule = git.exclusion().map_err(|_| unavailable())?;
    let added = rule.change(true, ignored).map_err(|_| unavailable())?;
    if added {
        if let Err(error) = verify(world, root) {
            let _ = rule.change(false, false);
            return Err(error);
        }
    } else if !ignored {
        return Err(unavailable());
    }
    Ok(added)
}

pub(super) fn disable(world: &World, root: &str) -> Res<()> {
    let git = Git::open(world, root)?;
    let rule = git.exclusion().map_err(|_| unavailable())?;
    rule.change(false, false).map_err(|_| unavailable())?;
    Ok(())
}

pub(super) fn verify(world: &World, root: &str) -> Res<()> {
    Git::open(world, root)?.ignored()?.then_some(()).ok_or_else(unavailable)
}

#[cfg(test)]
#[test]
fn protect_the_local_exclusions_of_other_programs() {
    use crate::testing::{link, Desk};
    let desk = Desk::new("task-exclude");
    let base = fs::canonicalize(&desk.0).unwrap();
    let mut local = Exclusion {
        info: base.join("info"),
        rule: "/.tasks/\n# End Fledgent tasks\n".into(),
        block: "\n# Fledgent tasks 123\n/.tasks/\n# End Fledgent tasks\n".into(),
    };
    let original = b"# \xff\r\n/my-rule/";
    let file = desk.write("info/exclude", "");
    fs::write(&file, original).unwrap();
    assert!(local.change(true, false).unwrap());
    assert!(!local.change(true, true).unwrap());
    assert!(local.change(false, false).unwrap());
    assert_eq!(fs::read(&file).unwrap(), original);
    link(&desk.at("info"), &desk.at("alias"));
    local.info = base.join("alias");
    assert!(local.change(true, false).is_err());
    assert_eq!(fs::read(file).unwrap(), original);
}
