//! Systems that we know by their folder, and nothing more. A project in one of them has to be told so:
//! a rule for the system beside it would look like enough.
use super::{Place, System};
use crate::fault::Res;

pub struct Other(&'static str, &'static str, [&'static str; 1]);
pub static CVS: Other = Other("cvs", "CVS", ["CVS"]);
pub static SAPLING: Other = Other("sapling", "Sapling", [".sl"]);
pub static PIJUL: Other = Other("pijul", "Pijul", [".pijul"]);

impl System for Other {
    fn name(&self) -> &'static str {
        self.0
    }
    fn title(&self) -> &'static str {
        self.1
    }
    fn marks(&self) -> &[&'static str] {
        &self.2
    }
    fn follows(&self, _: &Place) -> Res<bool> {
        Ok(false)
    }
    fn leaves_out(&self, _: &Place) -> Res<bool> {
        Ok(false)
    }
    fn can(&self, _: &Place) -> Res<bool> {
        Ok(false)
    }
    fn file(&self, at: &Place) -> Res<String> {
        Err(super::refused(self, at))
    }
    fn stands(&self, _: &Place) -> bool {
        false
    }
    fn add(&self, at: &Place) -> Res<()> {
        Err(super::refused(self, at))
    }
    fn take_back(&self, _: &Place) -> Res<()> {
        Ok(())
    }
}
