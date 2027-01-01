//! Breezy has one list for everything of the user beside the one that the team shares. So this asks
//! first.
use super::{
    block::{self, Owner},
    Place, Reach, System,
};
use crate::{fault::Res, paths::shown, programs::Said};
use std::path::{Path, PathBuf};

pub struct Breezy;

impl Breezy {
    fn ask(&self, at: &Place, args: &[&str]) -> Res<Said> {
        at.run(&at.program(self.title(), &["brz", "bzr"])?, args, &[("BRZ_PROGRESS_BAR", "none")])
    }
    /// Breezy makes this file with its usual names, as soon as it needs it. A file of ours would be in
    /// the way of them.
    fn list(&self, at: &Place) -> Res<PathBuf> {
        let said = self.ask(at, &["version"])?;
        let dir = said.out.lines().find_map(|line| line.trim().split_once(" configuration: "));
        let dir = dir.map(|(_, dir)| Path::new(dir.trim())).filter(|dir| dir.is_absolute());
        Ok(dir.ok_or_else(|| super::refused(self, at))?.join("ignore"))
    }
}
impl System for Breezy {
    fn name(&self) -> &'static str {
        "breezy"
    }
    fn title(&self) -> &'static str {
        "Breezy"
    }
    fn marks(&self) -> &'static [&'static str] {
        &[".bzr"]
    }
    fn reach(&self) -> Reach {
        Reach::Computer
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        let said = self.ask(at, &["ls", "--versioned", "--recursive", at.name])?;
        Ok(said.ok() && !said.out.trim().is_empty())
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        let said = self.ask(at, &["ls", "--ignored", "--null"])?;
        let same = |name: &str| name.strip_suffix('/').unwrap_or(name) == at.name;
        if at.folder().exists() {
            return Ok(said.ok() && said.out.split('\0').any(same));
        }
        // Without the folder there is no answer. The last question comes when it is there.
        Ok(block::has(&self.list(at)?, &block::block(at.name, at.name)))
    }
    fn file(&self, at: &Place) -> Res<String> {
        Ok(shown(&self.list(at)?))
    }
    /// Only the program knows for sure where its list is, and it takes 150 ms to say so. The usual
    /// places are enough to find our own rule.
    fn stands(&self, at: &Place) -> bool {
        let home = |key: &str, more: &str| Some(Path::new(at.world.var(key)?).join(more));
        let places = [
            home("BRZ_HOME", "breezy/ignore"),
            home(if cfg!(windows) { "APPDATA" } else { "XDG_CONFIG_HOME" }, "breezy/ignore"),
            home("HOME", ".config/breezy/ignore"),
        ];
        let list = places.into_iter().flatten().find(|file| file.exists());
        list.is_some_and(|file| block::has(&file, &block::block(at.name, at.name)))
    }
    fn add(&self, at: &Place) -> Res<()> {
        let file = self.list(at)?;
        if !file.exists() {
            return Err(super::refused(self, at));
        }
        block::add(&file, Owner::User, &block::block(at.name, at.name), false)
    }
    fn take_back(&self, at: &Place) -> Res<()> {
        block::remove(&self.list(at)?, Owner::User, &block::block(at.name, at.name))
    }
}
