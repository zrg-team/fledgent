//! darcs calls a file boring that it should not ask about. This list stays on this computer.
use super::{
    block::{self, Owner},
    place::pattern,
    Place, System,
};
use crate::{fault::Res, paths::shown, programs::Said};
use std::path::PathBuf;

pub struct Darcs;

impl Darcs {
    fn ask(&self, at: &Place, args: &[&str]) -> Res<Said> {
        at.run(&at.program(self.title(), &["darcs"])?, args, &[("DARCS_PAGER", "cat")])
    }
    fn list(&self, at: &Place) -> PathBuf {
        at.top.join("_darcs/prefs/boring")
    }
    fn rule(&self, at: &Place) -> String {
        block::block(at.name, &format!("^(\\./)?{}($|/)", pattern(&at.inside())))
    }
}
impl System for Darcs {
    fn name(&self) -> &'static str {
        "darcs"
    }
    fn title(&self) -> &'static str {
        "darcs"
    }
    fn marks(&self) -> &'static [&'static str] {
        &["_darcs"]
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        if !at.folder().exists() {
            return Ok(false);
        }
        let said = self.ask(at, &["show", "files", at.name])?;
        if !said.ok() {
            return Err(super::refused(self, at));
        }
        Ok(!said.out.trim().is_empty())
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        if !at.has_files() {
            return Ok(false);
        }
        // Nothing is added: it only says what it would do.
        let said = self.ask(at, &["add", "--recursive", "--dry-run", at.name])?;
        let mut lines = said.out.lines().chain(said.errors.lines()).peekable();
        let boring = said.out.contains("boring file") || said.errors.contains("boring file");
        Ok(lines.peek().is_some() && boring && !lines.any(|l| l.starts_with("Would add")))
    }
    fn file(&self, at: &Place) -> Res<String> {
        Ok(shown(&self.list(at)))
    }
    fn stands(&self, at: &Place) -> bool {
        block::has(&self.list(at), &self.rule(at))
    }
    fn add(&self, at: &Place) -> Res<()> {
        block::add(&self.list(at), Owner::Project, &self.rule(at), false)
    }
    fn take_back(&self, at: &Place) -> Res<()> {
        block::remove(&self.list(at), Owner::Project, &self.rule(at))
    }
}
