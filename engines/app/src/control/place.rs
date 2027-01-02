//! A folder in a project, as one source control system sees it.
use crate::{
    fault,
    fault::Res,
    home::{random, World},
    paths::shown,
    programs::{program, run, Job, Said},
};
use std::{
    fs,
    path::{Path, PathBuf},
    time::Duration,
};

pub struct Place<'a> {
    pub world: &'a World,
    /// The project.
    pub root: PathBuf,
    /// The same folder as the project names it.
    pub given: &'a str,
    /// The top folder that the system looks after. The project can be a part of it.
    pub top: PathBuf,
    /// The folder in the project, like `.tasks`.
    pub name: &'a str,
    /// Nobody has said yes to this project. So its own settings, which can start programs, stay unread
    /// where a system allows that.
    pub careful: bool,
}

/// The same text in a regular expression.
pub fn pattern(text: &str) -> String {
    let mut out = String::new();
    for c in text.chars() {
        if r"\.+*?()|[]{}^$#".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// A file that is only there while the systems are asked.
pub struct Tried(PathBuf);
impl Drop for Tried {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

impl<'a> Place<'a> {
    pub fn new(world: &'a World, given: &'a str, root: &Path, top: &Path, name: &'a str) -> Self {
        Self { world, root: root.into(), given, top: top.into(), name, careful: false }
    }
    pub fn folder(&self) -> PathBuf {
        self.root.join(self.name)
    }
    /// The way from the top folder to the folder, with `/` on every computer.
    pub fn inside(&self) -> String {
        let way = self.root.strip_prefix(&self.top).unwrap_or(Path::new(""));
        let parts = way.iter().map(|p| p.to_string_lossy().into_owned());
        parts.chain([self.name.to_owned()]).collect::<Vec<_>>().join("/")
    }
    /// What Fledgent writes there. A rule for only some of it is not enough.
    pub fn examples(&self) -> [String; 3] {
        let files = match self.name {
            fledgent_files::FOLDER => ["rules.md", "project.json", "skills/a/SKILL.md"],
            _ => ["t-0.md", "fledgent-board.md", "images/t-0-00000000.png"],
        };
        files.map(|file| format!("{}/{file}", self.name))
    }
    /// The names of some files in the folder and in the folders of it.
    pub fn files(&self) -> Vec<String> {
        fn fill(dir: &Path, deep: usize, found: &mut Vec<String>) {
            for item in fs::read_dir(dir).into_iter().flatten().flatten() {
                if found.len() > 50 {
                    return;
                }
                if !item.file_type().is_ok_and(|kind| kind.is_dir()) {
                    found.push(item.file_name().to_string_lossy().into_owned());
                } else if deep > 0 {
                    fill(&item.path(), deep - 1, found);
                }
            }
        }
        let mut found = vec![];
        fill(&self.folder(), 2, &mut found);
        found
    }
    pub fn has_files(&self) -> bool {
        !self.files().is_empty()
    }
    pub fn read_only(&self) -> bool {
        let dir = self.folder();
        let dir = if dir.exists() { dir } else { self.root.clone() };
        !fs::metadata(dir).is_ok_and(|meta| !meta.permissions().readonly())
    }
    pub fn try_file(&self) -> Res<Tried> {
        let file = self.folder().join(format!("t-0-{}.md", random(6)));
        fs::OpenOptions::new().create_new(true).write(true).open(&file)?;
        Ok(Tried(file))
    }
    /// The program of a system. One that lies in the project itself never counts.
    pub fn program(&self, system: &'static str, names: &[&str]) -> Res<String> {
        let top = shown(&self.top);
        let found = names.iter().find_map(|name| program(self.world, &top, name));
        found.ok_or_else(|| fault!("controlMissing", system = system))
    }
    /// Runs it in the folder of the project. What it says is in English and never goes to a pager.
    pub fn run(&self, file: &str, args: &[&str], more: &[(&str, &str)]) -> Res<Said> {
        let dir = shown(&self.root);
        let args: Vec<_> = args.iter().map(|s| s.to_string()).collect();
        let mut job = Job::new(file, &args, Duration::from_secs(20));
        job.dir = Some(&dir);
        job.most = 4 << 20;
        let mut env: Vec<(String, String)> = vec![];
        for (key, value) in self.world.vars() {
            match key.to_ascii_uppercase().as_str() {
                // The signs of file names stay as they are. Only the language changes.
                "LC_ALL" => env.push(("LC_CTYPE".into(), value.into())),
                "LANGUAGE" | "LC_MESSAGES" | "PWD" => {}
                _ => env.push((key.into(), value.into())),
            }
        }
        let fixed = [("LANGUAGE", "en"), ("LC_MESSAGES", "C"), ("PWD", dir.as_str())];
        env.extend(fixed.iter().chain(more).map(|(k, v)| (k.to_string(), v.to_string())));
        job.env = Some(env);
        let name = Path::new(file).file_stem().unwrap_or_default().to_string_lossy().into_owned();
        run(job).map_err(|_| fault!("controlRefused", system = name, folder = self.name))
    }
}
