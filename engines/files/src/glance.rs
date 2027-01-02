//! What the files look like from outside. It reads none of them, so it can be asked often.
use crate::{
    folder::{skills, Place},
    form::{about, prose, rules},
    project::Why,
};
use sha2::{Digest, Sha256};
use std::{
    fmt::Write,
    fs::{self, Metadata},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

pub struct Glance {
    /// Another one after every change of a file that counts.
    pub mark: String,
    /// The folder is not there.
    pub missing: bool,
    /// When somebody has written here last.
    last: Option<SystemTime>,
}
impl Glance {
    /// Whether nobody has written here for some time. Somebody who is at it often writes more than
    /// one file, and a source control takes files away before it brings the new ones.
    pub fn is_quiet(&self, time: Duration) -> bool {
        let age = |last: SystemTime| SystemTime::now().duration_since(last);
        self.last.is_none_or(|last| age(last).is_ok_and(|age| age >= time))
    }
}
/// What was seen so far.
struct Look<'a> {
    place: &'a Place,
    now: SystemTime,
    all: String,
    last: Option<SystemTime>,
}
impl Look<'_> {
    /// When something was written. A time in the future comes from a wrong clock and would never
    /// become quiet.
    fn hear(&mut self, found: &Metadata) -> u128 {
        let at = found.modified().ok();
        self.last = self.last.max(at.filter(|at| *at <= self.now));
        at.and_then(|at| at.duration_since(UNIX_EPOCH).ok()).map_or(0, |at| at.as_nanos())
    }
    fn file(&mut self, path: &str) {
        let Ok(found) = fs::symlink_metadata(self.place.file(path)) else { return };
        let (at, kind) = (self.hear(&found), found.file_type());
        let _ = writeln!(self.all, "{path} {} {at} {kind:?}", found.len());
    }
    /// A folder has a new time when something in it comes or goes.
    fn folder(&mut self, path: &str) {
        if let Ok(found) = fs::symlink_metadata(self.place.file(path)) {
            self.hear(&found);
        }
    }
    fn wrong(&mut self, path: &str, why: &Why) {
        let _ = writeln!(self.all, "{path} {}", why.code());
    }
}
pub fn glance(place: &Place) -> Glance {
    let mut look = Look { place, now: SystemTime::now(), all: String::new(), last: None };
    match place.way_to(&[], false) {
        Ok(true) => {}
        Ok(false) => return Glance { mark: "missing".into(), missing: true, last: None },
        Err(why) => return Glance { mark: why.code().into(), missing: false, last: None },
    }
    for path in [prose::PATH, about::PATH, rules::PATH] {
        look.file(path);
    }
    look.folder("");
    match skills(place) {
        Err(why) => look.wrong("skills", &why),
        Ok(None) => {}
        Ok(Some(names)) => {
            look.folder("skills");
            for name in names {
                match place.way_to(&["skills", &name], false) {
                    Ok(true) => look.file(&format!("skills/{name}/SKILL.md")),
                    Ok(false) | Err(Why::Folder) => {}
                    Err(why) => look.wrong(&name, &why),
                }
            }
        }
    }
    let mark = Sha256::digest(&look.all).iter().take(16).map(|b| format!("{b:02x}")).collect();
    Glance { mark, missing: false, last: look.last }
}
