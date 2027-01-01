//! Leaves a folder of Fledgent out of source control. The rule comes first and the files after it,
//! because some systems follow a new file at once. Then the system itself says whether it works.
//! Each system has a file of its own here.
mod block;
mod breezy;
mod darcs;
mod fossil;
mod git;
mod inner;
mod jujutsu;
mod mercurial;
mod others;
mod perforce;
mod place;
mod svn;
#[cfg(test)]
mod tests;
mod tfvc;
mod unity;

pub use git::Git;
pub use place::Place;

use crate::{fault, fault::Res, home::World, paths::shown};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path};

/// What a rule changes outside of this project. Such a rule is only added after a yes.
#[derive(Clone, Copy, PartialEq)]
pub enum Reach {
    Project,
    /// All projects with this system on this computer.
    Computer,
    /// A file that the team can share.
    Team,
}

pub trait System: Sync {
    fn name(&self) -> &'static str;
    /// As its makers write it.
    fn title(&self) -> &'static str;
    /// One of these lies in the top folder of everything that the system looks after.
    fn marks(&self) -> &[&'static str];
    fn reach(&self) -> Reach {
        Reach::Project
    }
    /// It follows new files without being told to, so its rule is there before the first file.
    fn eager(&self) -> bool {
        false
    }
    /// Whether it already follows files in the folder.
    fn follows(&self, at: &Place) -> Res<bool>;
    /// Whether it leaves everything in the folder out. Without files in it, some can't tell: no.
    fn leaves_out(&self, at: &Place) -> Res<bool>;
    /// The last question, with the rule and a file in the folder.
    fn confirms(&self, at: &Place) -> Res<bool> {
        self.leaves_out(at)
    }
    /// Whether our rule could work here at all.
    fn can(&self, _: &Place) -> Res<bool> {
        Ok(true)
    }
    /// The file that gets the rule.
    fn file(&self, at: &Place) -> Res<String>;
    /// Our rule is still as we wrote it. This starts no program, because every saved task asks.
    fn stands(&self, at: &Place) -> bool;
    fn add(&self, at: &Place) -> Res<()>;
    /// Takes only our own rule away.
    fn take_back(&self, at: &Place) -> Res<()>;
}

static ALL: [&dyn System; 13] = [
    &git::Git_,
    &jujutsu::Jujutsu,
    &mercurial::Mercurial,
    &svn::Svn,
    &fossil::Fossil,
    &breezy::Breezy,
    &perforce::Perforce,
    &tfvc::Tfvc,
    &darcs::Darcs,
    &unity::Unity,
    &others::CVS,
    &others::SAPLING,
    &others::PIJUL,
];

/// What one system around a project says about the folder.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Ignored,
    Ready,
    /// The rule counts for more than this project, so ask first.
    Computer,
    Team,
    Followed,
    /// Its program is not on this computer, so nobody can say.
    Missing,
    Refused,
}
#[derive(Debug, Serialize)]
pub struct Seen {
    pub name: &'static str,
    pub title: &'static str,
    pub state: State,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}
/// A rule that we added, and for what it counts. Two projects can need the same one.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Rule {
    pub system: String,
    pub of: String,
}

/// Every system around the project, each with its nearest folder. A project can be in several.
fn around<'a>(
    world: &'a World,
    root: &'a str,
    name: &'a str,
) -> Vec<(&'static dyn System, Place<'a>)> {
    let Ok(base) = fs::canonicalize(root) else { return vec![] };
    let named = world.var("P4CONFIG").filter(|n| !n.contains(['/', '\\']));
    let marked = |system: &dyn System, dir: &Path| {
        let more = named.filter(|_| system.name() == "perforce");
        system.marks().iter().copied().chain(more).any(|mark| dir.join(mark).exists())
    };
    let top = |system: &&'static dyn System| {
        let dir = base.ancestors().find(|dir| marked(*system, dir))?;
        Some((*system, Place::new(world, root, &base, dir, name)))
    };
    ALL.iter().filter_map(top).collect()
}
/// The folder has to be a real one of this project, without a repository of its own inside.
fn own(at: &Place) -> bool {
    let free = |dir: &Path| {
        ALL.iter().all(|s| s.marks().iter().all(|m| fs::symlink_metadata(dir.join(m)).is_err()))
    };
    let dir = at.folder();
    match fs::symlink_metadata(&dir) {
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
        Ok(meta) => {
            let same = fs::canonicalize(&dir).is_ok_and(|real| real == dir);
            meta.is_dir() && same && free(&dir) && free(&dir.join("images"))
        }
    }
}
fn refused(system: &dyn System, at: &Place) -> crate::fault::Fault {
    fault!("controlRefused", system = system.title(), folder = at.name)
}
fn followed(system: &dyn System, at: &Place) -> crate::fault::Fault {
    fault!("controlFollowed", system = system.title(), folder = at.name)
}

fn state(system: &dyn System, at: &Place) -> Res<State> {
    if !own(at) {
        return Ok(State::Refused);
    }
    Ok(if system.follows(at)? {
        State::Followed
    } else if system.stands(at) || system.leaves_out(at)? {
        State::Ignored
    } else if !system.can(at)? || at.read_only() {
        State::Refused
    } else {
        match system.reach() {
            Reach::Project => State::Ready,
            Reach::Computer => State::Computer,
            Reach::Team => State::Team,
        }
    })
}

/// What each system says, without changing anything.
pub fn look(world: &World, root: &str, name: &str) -> Vec<Seen> {
    let seen = |(system, mut at): (&'static dyn System, Place)| {
        at.careful = true;
        let state = state(system, &at).unwrap_or_else(|e| match e.is("controlMissing") {
            true => State::Missing,
            false => State::Refused,
        });
        let asks = matches!(state, State::Computer | State::Team);
        let file = asks.then(|| system.file(&at).ok()).flatten();
        Seen { name: system.name(), title: system.title(), state, file }
    };
    around(world, root, name).into_iter().map(seen).collect()
}

/// Whether a project that is new here can start with this choice. Starts no program.
pub fn suggested(world: &World, root: &str) -> bool {
    Path::new(root).join(".git").exists()
        && matches!(around(world, root, "").as_slice(), [(system, _)] if system.name() == "git")
}

fn rule_of(system: &dyn System, at: &Place) -> Rule {
    let of = if system.reach() == Reach::Project { shown(&at.folder()) } else { "*".into() };
    Rule { system: system.name().into(), of }
}

/// Leaves the folder out of every system around the project, or out of none. `agreed` has the names
/// of the systems whose rule may count for more than this project, and `known` the rules that we added
/// for other projects. Returns the ones that this project needs of us.
pub fn leave_out(
    world: &World,
    root: &str,
    name: &str,
    agreed: &[String],
    known: &[Rule],
) -> Res<Vec<Rule>> {
    let mut all = around(world, root, name);
    let Some((_, at)) = all.first() else { return Err(fault!("controlNone", folder = name)) };
    let dir = at.folder();
    all.sort_by_key(|(system, _)| !system.eager());
    // Everything that could say no comes before the first change.
    for (system, at) in &all {
        match state(*system, at)? {
            State::Followed => return Err(followed(*system, at)),
            State::Refused => return Err(refused(*system, at)),
            State::Computer | State::Team if !agreed.iter().any(|a| a == system.name()) => {
                return Err(fault!("controlAsk", system = system.title(), folder = name));
            }
            _ => {}
        }
    }
    let made = !dir.try_exists()?;
    if made {
        fs::create_dir(&dir)?;
        crate::home::private(&shown(&dir), 0o700)?;
    }
    let mut rules = vec![];
    let mut added = vec![];
    let result = (|| {
        let mut file = None;
        for (system, at) in &all {
            if !system.eager() && file.is_none() {
                file = Some(at.try_file()?);
            }
            let rule = rule_of(*system, at);
            let mut ours = system.stands(at) || known.contains(&rule);
            if !system.stands(at) && !system.leaves_out(at)? {
                added.push((*system, at));
                system.add(at)?;
                ours = true;
            }
            if ours {
                rules.push(rule);
            }
        }
        let _file = file.map_or_else(|| all[0].1.try_file(), Ok)?;
        for (system, at) in &all {
            if system.follows(at)? || !system.confirms(at)? {
                return Err(refused(*system, at));
            }
        }
        Ok(())
    })();
    if let Err(error) = result {
        for (system, at) in added.into_iter().rev() {
            let _ = system.take_back(at);
        }
        if made {
            // Only an empty folder goes.
            let _ = fs::remove_dir(&dir);
        }
        return Err(error);
    }
    Ok(rules)
}

/// Before something is written: every system around the project still leaves the folder out.
pub fn verify(world: &World, root: &str, name: &str) -> Res<()> {
    let all = around(world, root, name);
    if all.is_empty() {
        return Err(fault!("controlNone", folder = name));
    }
    for (system, at) in &all {
        if !own(at) {
            return Err(refused(*system, at));
        }
        if system.stands(at) {
            continue;
        }
        if system.follows(at)? {
            return Err(followed(*system, at));
        }
        if !system.leaves_out(at)? {
            return Err(refused(*system, at));
        }
    }
    Ok(())
}

/// Takes the rules away that we added. What a person wrote stays.
pub fn take_back(world: &World, root: &str, name: &str, rules: &[Rule]) -> Res<()> {
    for (system, at) in around(world, root, name) {
        if rules.iter().any(|rule| rule.system == system.name()) {
            system.take_back(&at)?;
        }
    }
    Ok(())
}
