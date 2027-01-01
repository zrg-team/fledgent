//! Mercurial reads more ignore files when the settings of a repository name them. Both stay in `.hg`,
//! which is never shared.
use super::{
    block::{self, Owner},
    place::pattern,
    Place, System,
};
use crate::{fault::Res, paths::shown, project::short};
use std::{
    fs,
    path::{Path, PathBuf},
};

pub struct Mercurial;

impl Mercurial {
    /// Other folders can share the history of this one. Some settings are then for all of them, and
    /// this file is not.
    fn settings(&self, at: &Place) -> PathBuf {
        let safe = fs::read_to_string(at.top.join(".hg/requires"))
            .is_ok_and(|needs| needs.lines().any(|line| line == "share-safe"));
        at.top.join(".hg").join(if safe { "hgrc-not-shared" } else { "hgrc" })
    }
    fn key(&self, at: &Place) -> String {
        format!("fledgent-{}", short(&at.inside()))
    }
    fn rules(&self, at: &Place) -> (PathBuf, String) {
        let text = format!("syntax: regexp\n^{}(?:/|$)", pattern(&at.inside()));
        let file = at.top.join(".hg").join(format!("{}.ignore", self.key(at)));
        (file, block::block(at.name, &text))
    }
    fn setting(&self, at: &Place) -> String {
        let key = self.key(at);
        block::block(at.name, &format!("[ui]\nignore.{key} = .hg/{key}.ignore"))
    }
    fn ask(&self, at: &Place, args: &[&str]) -> Res<crate::programs::Said> {
        let hg = at.program(self.title(), &["hg"])?;
        let plain = ("HGPLAIN", "1");
        // The settings of a repository can start programs.
        let env = [plain, ("HGRCSKIPREPO", "1")];
        at.run(&hg, args, if at.careful { &env } else { &env[..1] })
    }
}
impl System for Mercurial {
    fn name(&self) -> &'static str {
        "mercurial"
    }
    fn title(&self) -> &'static str {
        "Mercurial"
    }
    fn marks(&self) -> &'static [&'static str] {
        &[".hg"]
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        let said = self.ask(at, &["files", "--", at.name])?;
        Ok(!said.out.trim().is_empty())
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        let files = at.examples();
        let mut args = vec!["debugignore", "--"];
        args.extend(files.iter().map(String::as_str));
        let said = self.ask(at, &args)?;
        // The lines between them name the rule.
        let answers = said.out.lines().filter(|line| !line.starts_with('('));
        let yes = |line: &&str| line.contains(" is ignored") && !line.ends_with(" is not ignored");
        Ok(said.ok() && answers.filter(yes).count() == files.len())
    }
    fn file(&self, at: &Place) -> Res<String> {
        Ok(shown(&self.settings(at)))
    }
    fn stands(&self, at: &Place) -> bool {
        let (file, rules) = self.rules(at);
        block::has(&file, &rules) && block::has(&self.settings(at), &self.setting(at))
    }
    fn add(&self, at: &Place) -> Res<()> {
        let (file, rules) = self.rules(at);
        block::add(&file, Owner::Project, &rules, false)?;
        // Before everything else, so what a person adds at the end stays in its own section.
        block::add(&self.settings(at), Owner::Project, &self.setting(at), true)
    }
    fn take_back(&self, at: &Place) -> Res<()> {
        // The setting first: without its file, every command would complain.
        for name in ["hgrc", "hgrc-not-shared"] {
            let file = at.top.join(".hg").join(name);
            if Path::exists(&file) {
                block::remove(&file, Owner::Project, &self.setting(at))?;
            }
        }
        let (file, rules) = self.rules(at);
        block::remove(&file, Owner::Project, &rules)
    }
}
