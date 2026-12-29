//! Which client a new project gets when nobody has chosen one. No client is a fixed first choice.
use super::start::executable;
use crate::{
    home::World,
    places::Places,
    types::{Agent, Client},
};
use std::{fs, path::Path, time::SystemTime};

/// The clients that this computer has. A project folder never provides one.
pub fn present(world: &World, root: &str) -> Vec<Client> {
    let here = |c: &Client| executable(world, root, *c, root).is_ok();
    Client::ALL.iter().copied().filter(here).collect()
}
/// The one that most projects use. Between equal ones, and before the first project, it is the one
/// that has worked last on this computer. None when there is none to choose from.
pub fn suggested(world: &World, here: &[Client], agents: &[Agent]) -> Option<Client> {
    let uses = |c: &Client| agents.iter().filter(|a| a.client == *c).count();
    let most = here.iter().map(uses).max()?;
    let equal: Vec<Client> = here.iter().copied().filter(|c| uses(c) == most).collect();
    if equal.len() == 1 {
        return equal.first().copied();
    }
    let places = Places::of(world);
    // The last one of several equal ones would win, and the list has them the other way round.
    equal.into_iter().rev().max_by_key(|c| last_work(places.logs_of(*c)))
}
/// When a client has saved something in a session. No file is opened for that: it follows the newest
/// entry of each folder and takes its time.
fn last_work(places: &[String]) -> Option<SystemTime> {
    // A database has its latest changes in a file beside it.
    let files = places.iter().flat_map(|place| [place.clone(), format!("{place}-wal")]);
    files.filter_map(|place| newest(Path::new(&place))).max()
}
fn newest(place: &Path) -> Option<SystemTime> {
    let (mut found, mut path) = (fs::metadata(place).ok()?, place.to_owned());
    while found.is_dir() {
        let inside = fs::read_dir(&path).ok()?.flatten();
        let inside = inside.filter_map(|x| Some((x.metadata().ok()?, x.path())));
        (found, path) = inside.max_by_key(|(found, _)| found.modified().ok())?;
    }
    found.modified().ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, stand_in, world, Desk};
    use std::{fs::File, time::Duration};
    fn using(desk: &Desk, clients: &[Client]) -> Vec<Agent> {
        let of = |c: &Client| Agent { client: *c, ..agent(desk) };
        clients.iter().map(of).collect()
    }
    #[test]
    fn a_client_counts_when_it_is_installed_outside_the_project() {
        let desk = Desk::new("present");
        let program = |dir: &str, name: &str| {
            stand_in(&desk.at(&format!("{dir}/{name}{}", std::env::consts::EXE_SUFFIX)));
        };
        program("bin", "codex");
        program("project", "claude");
        let path = std::env::join_paths([desk.at("project"), desk.at("bin")]).unwrap();
        let w = world(&desk, &[("PATH", path.to_str().unwrap())]);
        assert_eq!(present(&w, &desk.at("project")), [Client::Codex]);
        assert_eq!(present(&world(&desk, &[]), &desk.at("project")), []);
    }
    #[test]
    fn the_client_of_most_projects_is_suggested() {
        let desk = Desk::new("most-projects");
        let w = world(&desk, &[]);
        let all = using(&desk, &[Client::Claude, Client::Codex, Client::Codex, Client::Opencode]);
        let of = |here: &[Client]| suggested(&w, here, &all);
        assert_eq!(of(Client::ALL), Some(Client::Codex));
        // One that is not installed can not be used, however many projects have it.
        assert_eq!(of(&[Client::Opencode]), Some(Client::Opencode));
        assert_eq!(of(&[]), None);
    }
    #[test]
    fn between_equal_ones_the_last_that_worked_is_suggested() {
        let desk = Desk::new("last-work");
        let w = world(&desk, &[]);
        let now = SystemTime::now();
        let save = |name: &str, days: u64| {
            let file = File::options().write(true).open(desk.write(name, "x")).unwrap();
            file.set_modified(now - Duration::from_secs(days * 86400)).unwrap();
        };
        let of = |clients: &[Client]| suggested(&w, Client::ALL, &using(&desk, clients));
        // Nothing is known yet, so any of them is as good as the others.
        assert!(of(&[]).is_some());
        save(".claude/projects/shop/1.jsonl", 9);
        save(".codex/sessions/2026/12/20/2.jsonl", 5);
        assert_eq!(of(&[]), Some(Client::Codex));
        assert_eq!(of(&[Client::Claude, Client::Codex]), Some(Client::Codex));
        // What was written last to a database can still be beside it.
        save(".local/share/opencode/opencode.db", 20);
        assert_eq!(of(&[]), Some(Client::Codex));
        save(".local/share/opencode/opencode.db-wal", 1);
        assert_eq!(of(&[]), Some(Client::Opencode));
        assert_eq!(of(&[Client::Claude]), Some(Client::Claude));
    }
}
