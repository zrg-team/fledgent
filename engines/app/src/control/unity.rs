//! Unity Version Control has one `ignore.conf` for the whole workspace, and a team can share it. So
//! this asks first. Like with TFVC, the answers before and after our rule are compared.
use super::{
    block::{self, Owner},
    Place, Reach, System,
};
use crate::{fault::Res, paths::shown};
use std::path::PathBuf;

pub struct Unity;

impl Unity {
    fn list(&self, at: &Place) -> PathBuf {
        at.top.join("ignore.conf")
    }
    fn rule(&self, at: &Place) -> String {
        block::block(at.name, &format!("/{}", at.inside()))
    }
    fn sees(&self, at: &Place) -> Res<bool> {
        let cm = at.program(self.title(), &["cm"])?;
        let said = at.run(&cm, &["status", at.name, "--private", "--short", "--noheader"], &[])?;
        Ok(at.files().iter().any(|name| said.out.contains(name.as_str())))
    }
}
impl System for Unity {
    fn name(&self) -> &'static str {
        "unity"
    }
    fn title(&self) -> &'static str {
        "Unity Version Control"
    }
    fn marks(&self) -> &'static [&'static str] {
        &[".plastic"]
    }
    fn reach(&self) -> Reach {
        Reach::Team
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        let cm = at.program(self.title(), &["cm"])?;
        if !at.has_files() || self.stands(at) {
            return Ok(false);
        }
        let said = at.run(&cm, &["ls", at.name, "--format={path}"], &[])?;
        Ok(at.files().iter().any(|name| said.out.contains(name.as_str())))
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        if !at.has_files() || self.sees(at)? {
            return Ok(false);
        }
        Err(super::refused(self, at))
    }
    fn confirms(&self, at: &Place) -> Res<bool> {
        Ok(self.stands(at) && !self.sees(at)?)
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
