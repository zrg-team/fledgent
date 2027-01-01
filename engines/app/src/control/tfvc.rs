//! TFVC reads `.tfignore` in each folder. Its program has no question about a single file, so a file
//! has to be in its answer before our rule and no longer after it.
use super::{inner, Place, System};
use crate::{fault::Res, paths::shown};

pub struct Tfvc;
const FILE: &str = ".tfignore";

impl Tfvc {
    /// Whether it speaks about a file in the folder.
    fn sees(&self, at: &Place) -> Res<bool> {
        let tf = at.program(self.title(), &["tf"])?;
        let args = ["status", at.name, "/recursive", "/format:brief", "/noprompt"];
        let said = at.run(&tf, &args, &[])?;
        Ok(at.files().iter().any(|name| said.out.contains(name.as_str())))
    }
}
impl System for Tfvc {
    fn name(&self) -> &'static str {
        "tfvc"
    }
    fn title(&self) -> &'static str {
        "TFVC"
    }
    fn marks(&self) -> &'static [&'static str] {
        &["$tf", ".tf"]
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        let tf = at.program(self.title(), &["tf"])?;
        if !at.has_files() || self.stands(at) {
            return Ok(false);
        }
        let said = at.run(&tf, &["localversions", at.name, "/recursive", "/noprompt"], &[])?;
        Ok(at.files().iter().any(|name| said.out.contains(name.as_str())))
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        if !at.has_files() || self.sees(at)? {
            return Ok(false);
        }
        // It is silent: that can be a rule of the user, or an answer that we do not understand.
        Err(super::refused(self, at))
    }
    fn confirms(&self, at: &Place) -> Res<bool> {
        Ok(self.stands(at) && !self.sees(at)?)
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
        inner::take_back(at, FILE)
    }
}
