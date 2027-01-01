//! Perforce reads `.p4ignore` in each folder, unless P4IGNORE names other files. Before 2023.2 it
//! reads none by itself.
use super::{inner, Place, System};
use crate::{fault::Res, paths::shown, programs::Said};

pub struct Perforce;
const FILE: &str = ".p4ignore";

impl Perforce {
    fn ask(&self, at: &Place, args: &[&str]) -> Res<Said> {
        at.run(&at.program(self.title(), &["p4"])?, args, &[])
    }
}
impl System for Perforce {
    fn name(&self) -> &'static str {
        "perforce"
    }
    fn title(&self) -> &'static str {
        "Perforce"
    }
    fn marks(&self) -> &'static [&'static str] {
        // The user can choose another name, see `around`.
        &[".p4config", ".p4config.txt", "p4config.txt", "P4CONFIG"]
    }
    fn follows(&self, at: &Place) -> Res<bool> {
        let all = format!("{}/...", at.name);
        for question in ["have", "opened"] {
            let said = self.ask(at, &[question, &all])?;
            if !said.out.trim().is_empty() {
                return Ok(true);
            }
            // Without its server nobody knows. An empty folder has nothing to follow yet.
            if !said.ok() && at.has_files() && !self.stands(at) {
                return Err(super::refused(self, at));
            }
        }
        Ok(false)
    }
    fn leaves_out(&self, at: &Place) -> Res<bool> {
        let files = at.examples();
        let mut args = vec!["ignores", "-i"];
        args.extend(files.iter().map(String::as_str));
        let said = self.ask(at, &args)?;
        let yes = said.out.lines().filter(|line| line.trim_end().ends_with(" ignored"));
        Ok(said.ok() && yes.count() == files.len())
    }
    fn can(&self, at: &Place) -> Res<bool> {
        let said = self.ask(at, &["set", "-q", "P4IGNORE"])?;
        let set = said.out.lines().find_map(|line| line.strip_prefix("P4IGNORE="));
        Ok(set.is_none_or(|names| names.contains(FILE)))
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
