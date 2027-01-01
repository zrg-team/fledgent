//! Jujutsu reads the ignore files of Git. It follows a new file with the next command of anybody, so
//! the rule has to be there first. It has no question about a single file.
use super::{inner, Place, System};
use crate::{fault::Res, paths::shown, programs::Said};

pub struct Jujutsu;
const FILE: &str = ".gitignore";

impl Jujutsu {
    fn listed(&self, at: &Place, more: &[&str]) -> Res<Said> {
        let jj = at.program(self.title(), &["jj"])?;
        let folder = format!("cwd:{}", serde_json::to_string(at.name)?);
        let args = [&["--no-pager", "--quiet", "--color=never"], more, &["file", "list", &folder]];
        at.run(&jj, &args.concat(), &[])
    }
}
impl System for Jujutsu {
    fn name(&self) -> &'static str {
        "jujutsu"
    }
    fn title(&self) -> &'static str {
        "Jujutsu"
    }
    fn marks(&self) -> &'static [&'static str] {
        &[".jj"]
    }
    fn eager(&self) -> bool {
        true
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        // Only what it knows already. Otherwise this question alone would follow new files.
        let said = self.listed(at, &["--ignore-working-copy"])?;
        if !said.ok() {
            return Err(super::refused(self, at));
        }
        Ok(!said.out.trim().is_empty())
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        Ok(self.stands(at))
    }
    fn confirms(&self, at: &Place) -> Res<bool> {
        let said = self.listed(at, &[])?;
        Ok(said.ok() && said.out.trim().is_empty())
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
