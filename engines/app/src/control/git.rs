//! Git reads `.gitignore` in each folder. Before Fledgent 0.22 the rule was in the local exclude file
//! of the repository. There it still counts, and goes when the choice changes.
use super::{
    block::{self, Owner},
    inner, Place, System,
};
use crate::{
    fault,
    fault::{Fault, Res},
    home::World,
    paths::shown,
    programs::{program, run, Job, Said},
    project::short,
    skills::find_programs,
};
use std::{fs, path::PathBuf, time::Duration};

fn unavailable() -> Fault {
    fault!("controlRefused", system = "Git", folder = ".tasks")
}

/// Git in the folder of a project, without the hooks and the helpers of that project.
pub struct Git<'a> {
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
            .ok_or_else(|| fault!("controlMissing", system = "Git"))?;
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
}

/// The system, and not the program above.
pub struct Git_;
const FILE: &str = ".gitignore";

impl Git_ {
    fn ask(&self, at: &Place, args: &[&str]) -> Res<Said> {
        Git::open(at.world, &shown(&at.root))?.ask(args)
    }
    /// The earlier place of the rule, and the rule. Linked folders share this file, so each project had
    /// its own.
    fn earlier(&self, at: &Place) -> Option<(PathBuf, String)> {
        let said =
            self.ask(at, &["rev-parse", "--path-format=absolute", "--git-common-dir"]).ok()?;
        let info = fs::canonicalize(said.out.trim_end_matches(['\r', '\n'])).ok()?.join("info");
        // A slash at the start means the top folder, and one at the end means a folder.
        let mut way = String::new();
        for c in at.inside().chars() {
            if matches!(c, '*' | '?' | '[' | ']' | '\\') {
                way.push('\\');
            }
            way.push(c);
        }
        let key = [shown(&at.root), at.given.to_owned()].map(|root| short(&root));
        let blocks =
            key.map(|key| format!("\n# Fledgent tasks {key}\n/{way}/\n# End Fledgent tasks\n"));
        let file = info.join("exclude");
        let found = blocks.into_iter().find(|block| block::has(&file, block))?;
        Some((file, found))
    }
}
impl System for Git_ {
    fn name(&self) -> &'static str {
        "git"
    }
    fn title(&self) -> &'static str {
        "Git"
    }
    fn marks(&self) -> &'static [&'static str] {
        &[".git"]
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        let said = self.ask(at, &["ls-files", "-z", "--", at.name])?;
        if !said.ok() {
            return Err(super::refused(self, at));
        }
        Ok(!said.out.is_empty())
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        let files = at.examples();
        let mut args = vec!["check-ignore", "--"];
        args.extend(files.iter().map(String::as_str));
        let said = self.ask(at, &args)?;
        match said.code {
            Some(0) => Ok(said.out.lines().count() == files.len()),
            Some(1) => Ok(false),
            _ => Err(super::refused(self, at)),
        }
    }
    fn file(&self, at: &Place) -> Res<String> {
        Ok(shown(&at.folder().join(FILE)))
    }
    fn stands(&self, at: &Place) -> bool {
        inner::stands(at, FILE)
    }
    fn add(&self, at: &Place) -> Res<()> {
        inner::add(at, FILE)
    }
    fn take_back(&self, at: &Place) -> Res<()> {
        inner::take_back(at, FILE)?;
        if let Some((file, rule)) = self.earlier(at) {
            block::change(&file, Owner::Project, |text| block::cut(text, &rule))?;
        }
        Ok(())
    }
}
