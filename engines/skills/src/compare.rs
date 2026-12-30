//! Whether all clients have the same skills. A skill for all of them has to be in more than one folder,
//! and these copies drift apart.
use crate::{
    fault::Result,
    folder::{self, Known},
    kit::{look, Agent, Found},
    places::{self, Homes, Scope},
    store::Store,
};
use fledgent_clients::Client;
use fledgent_scan::session::short;
use serde::Serialize;
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::Path,
};

/// More names of files say no more.
const NAMED: usize = 12;

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Differs,
    Missing,
    /// It is there, but its header is broken, so clients skip it.
    Unread,
}
/// One version of a skill, and where it is.
#[derive(Serialize, Debug, PartialEq)]
pub struct Side {
    pub clients: Vec<Client>,
    pub places: Vec<String>,
    /// The first of them, with its full path.
    pub dir: String,
    /// When a file of it was changed last.
    pub at: i64,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Gap {
    /// Of a skill that is missing it only depends on its name. Otherwise a change of a copy changes it.
    pub id: String,
    pub state: State,
    pub name: String,
    pub description: String,
    pub scope: &'static str,
    pub sides: Vec<Side>,
    pub without: Vec<Client>,
    /// The files that are not the same in all versions.
    pub files: Vec<String>,
    /// What is wrong with its header.
    pub problem: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Compared {
    /// How many skills every client has in the same version.
    pub same: usize,
    pub gaps: Vec<Gap>,
}

fn changed(dir: &Path) -> i64 {
    let of = |file: folder::File| {
        folder::millis(fs::metadata(dir.join(file.path)).and_then(|m| m.modified()))
    };
    folder::files(dir).into_iter().map(of).max().unwrap_or(0)
}
/// The files that are missing in one of these folders, or not the same there.
fn differing(dirs: &[&Path]) -> Vec<String> {
    let mut all: BTreeMap<String, Vec<Vec<u8>>> = BTreeMap::new();
    for file in dirs.iter().flat_map(|dir| folder::files(dir)) {
        let content = file.content().into_owned();
        all.entry(file.path).or_default().push(content);
    }
    let same = |list: &[Vec<u8>]| list.len() == dirs.len() && list.iter().all(|x| *x == list[0]);
    let names = all.into_iter().filter(|(_, list)| !same(list)).map(|(name, _)| name);
    names.take(NAMED).collect()
}
/// `clients` are those on this computer. Profiles and what Fledgent has learned are for all of them.
pub fn compare(
    agent: &Agent,
    homes: &Homes,
    store: &Store,
    clients: &[Client],
) -> Result<Compared> {
    let known = Known(store.folders()?, Default::default());
    let groups = [
        (Scope::Repo, places::repo(Path::new(&agent.root)), &agent.own[..]),
        (Scope::User, places::user(homes), &[]),
    ];
    let mut all: BTreeMap<(Scope, String), Vec<Found>> = BTreeMap::new();
    for (scope, places, profiles) in groups {
        for f in places.iter().flat_map(|place| look(place, profiles, &known)) {
            all.entry((scope, f.skill.folder.clone())).or_default().push(f);
        }
    }
    store.save_folders(&known.1.into_inner().unwrap_or_default())?;
    // A client that has it for all projects does not miss it in this one.
    let mut has: BTreeSet<(String, Client)> = BTreeSet::new();
    for ((_, name), found) in &all {
        has.extend(found.iter().flat_map(|f| &f.clients).map(|c| (name.clone(), *c)));
    }
    let (mut same, mut gaps) = (0, vec![]);
    for ((scope, name), found) in all {
        let mut versions: BTreeMap<&str, Vec<&Found>> = BTreeMap::new();
        for f in &found {
            versions.entry(&f.skill.same).or_default().push(f);
        }
        let side = |list: &Vec<&Found>| {
            let reads = |c: &&Client| list.iter().any(|f| f.clients.contains(c));
            Side {
                clients: clients.iter().filter(reads).copied().collect(),
                places: list.iter().map(|f| f.label.clone()).collect(),
                dir: list[0].path.to_string_lossy().into_owned(),
                at: list.iter().map(|f| changed(&f.path)).max().unwrap_or(0),
            }
        };
        let mut sides: Vec<(Side, &Path)> =
            versions.values().map(|list| (side(list), &*list[0].path)).collect();
        // Nobody here reads the folder of a client that is not installed.
        sides.retain(|(side, _)| !side.clients.is_empty());
        let problem = found.iter().find_map(|f| f.skill.header.problem.as_deref());
        let without: Vec<Client> =
            clients.iter().copied().filter(|c| !has.contains(&(name.clone(), *c))).collect();
        let state = match (sides.len(), problem) {
            (0, _) => continue,
            (1, Some(_)) => State::Unread,
            (1, None) if without.is_empty() => {
                same += 1;
                continue;
            }
            (1, None) => State::Missing,
            _ => State::Differs,
        };
        sides.sort_by_key(|(side, _)| std::cmp::Reverse(side.at));
        let dirs: Vec<&Path> = sides.iter().map(|(_, dir)| *dir).collect();
        let files = if dirs.len() > 1 { differing(&dirs) } else { vec![] };
        let hashes: Vec<&str> = match state {
            State::Missing => vec![],
            _ => versions.keys().copied().collect(),
        };
        let id = short(&format!("{state:?}\n{scope:?}\n{name}\n{}", hashes.join("\n")));
        gaps.push(Gap {
            id,
            state,
            description: found[0].skill.header.description.clone(),
            scope: scope.name(),
            sides: sides.into_iter().map(|(side, _)| side).collect(),
            without: if state == State::Unread { vec![] } else { without },
            files,
            problem: problem.filter(|_| state == State::Unread).map(str::to_owned),
            name,
        });
    }
    gaps.sort_by(|a, b| (a.state, &a.name).cmp(&(b.state, &b.name)));
    Ok(Compared { same, gaps })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{link, write_skill, Temp};
    use Client::*;
    fn desk(name: &str) -> (Temp, std::path::PathBuf, Homes, Store) {
        let temp = Temp::new(name);
        let (repo, homes) = temp.repo();
        let store = Store::open(&temp.0).unwrap();
        (temp, repo, homes, store)
    }
    fn agent(repo: &Path, own: &[&str]) -> Agent {
        let own = own.iter().map(|name| name.to_string()).collect();
        Agent { root: repo.to_string_lossy().into_owned(), own, ..Agent::default() }
    }
    #[test]
    fn copies_are_compared_without_their_line_endings() {
        let (_temp, repo, homes, store) = desk("compare");
        let (one, two) = (repo.join(".claude/skills"), repo.join(".agents/skills"));
        for (name, more) in [("same", ""), ("lines", ""), ("other", "One more step.\n")] {
            write_skill(&one.join(name), name, "");
            write_skill(&two.join(name), name, more);
        }
        let file = two.join("lines/SKILL.md");
        fs::write(&file, fs::read_to_string(&file).unwrap().replace('\n', "\r\n")).unwrap();
        // What a program leaves behind is not a part of the skill.
        fs::create_dir_all(one.join("same/__pycache__")).unwrap();
        fs::write(one.join("same/__pycache__/a.pyc"), "x").unwrap();
        fs::write(two.join("other/more.txt"), "x").unwrap();
        write_skill(&one.join("alone"), "alone", "");
        write_skill(&two.join("ours"), "ours", "");
        let all = compare(&agent(&repo, &["ours"]), &homes, &store, Client::ALL).unwrap();
        assert_eq!(all.same, 2);
        let gaps = all.gaps;
        let rows: Vec<_> = gaps.iter().map(|g| (g.state, &*g.name, &*g.without)).collect();
        assert_eq!(rows, [(State::Differs, "other", &[][..]), (State::Missing, "alone", &[Codex])]);
        assert_eq!(gaps[0].files, ["SKILL.md", "more.txt"]);
        assert_eq!(gaps[0].sides.len(), 2);
        // Another client reads both of them.
        assert!(gaps[0].sides.iter().all(|s| s.clients.contains(&Opencode) && s.at > 0));
        // The same again gives the same answer, and a change another ID.
        let again = compare(&agent(&repo, &["ours"]), &homes, &store, Client::ALL).unwrap().gaps;
        assert_eq!(gaps, again);
        fs::write(two.join("other/more.txt"), "y").unwrap();
        let later = compare(&agent(&repo, &["ours"]), &homes, &store, Client::ALL).unwrap().gaps;
        assert_ne!(gaps[0].id, later[0].id);
        assert_eq!(gaps[1].id, later[1].id);
        // Without the client that misses it, there is nothing to say.
        let few =
            compare(&agent(&repo, &["ours"]), &homes, &store, &[Claude, Opencode]).unwrap().gaps;
        assert_eq!(few.iter().map(|g| &*g.name).collect::<Vec<_>>(), ["other"]);
    }
    #[test]
    fn a_skill_for_all_projects_is_not_missing_in_one() {
        let (_temp, repo, homes, store) = desk("compare user");
        write_skill(&repo.join(".claude/skills/both"), "both", "");
        write_skill(&homes.shared().join("both"), "both", "Another version.\n");
        write_skill(&homes.of(Claude).join("skills/mine"), "mine", "");
        let gaps = compare(&agent(&repo, &[]), &homes, &store, Client::ALL).unwrap().gaps;
        let rows: Vec<_> = gaps.iter().map(|g| (g.scope, &*g.name, &*g.without)).collect();
        assert_eq!(rows, [("user", "mine", &[Codex][..])]);
    }
    #[test]
    fn a_broken_header_is_named_once() {
        let (_temp, repo, homes, store) = desk("compare broken");
        let dir = repo.join(".claude/skills/bad");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("SKILL.md"), "# Only text").unwrap();
        let gaps = compare(&agent(&repo, &[]), &homes, &store, Client::ALL).unwrap().gaps;
        assert_eq!((gaps.len(), gaps[0].state), (1, State::Unread));
        assert_eq!((gaps[0].problem.as_deref(), gaps[0].without.len()), (Some("---"), 0));
    }
    #[test]
    fn a_link_is_the_same_skill() {
        let (_temp, repo, homes, store) = desk("compare link");
        write_skill(&repo.join(".claude/skills/one"), "one", "");
        fs::create_dir_all(repo.join(".agents/skills")).unwrap();
        if link(&repo.join(".claude/skills/one"), &repo.join(".agents/skills/one")) {
            assert_eq!(compare(&agent(&repo, &[]), &homes, &store, Client::ALL).unwrap().gaps, []);
        }
    }
}
