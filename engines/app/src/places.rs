//! Where the clients keep their sessions on this computer.
use crate::{
    clients::own,
    home::World,
    paths::join,
    types::{Client, Each},
};
use serde_json::{Map, Value};

pub struct Places {
    /// Clients keep notes and scratch files here. Using them is not work on another project.
    pub neutral: Vec<String>,
    /// Folders with logs, or the files of a database.
    pub logs: Each<Vec<String>>,
}
impl Places {
    pub fn of(world: &World) -> Self {
        let mut neutral: Vec<String> = vec![];
        for dir in Client::ALL.iter().flat_map(|c| own(*c).neutral(world)) {
            if !neutral.contains(&dir) {
                neutral.push(dir);
            }
        }
        Places { neutral, logs: Each::new(|c| own(c).logs(world)) }
    }
    /// The same with the sessions that the app has compressed. They still count as history.
    pub fn with_packed(world: &World) -> Self {
        let mut all = Self::of(world);
        for client in Client::ALL.iter().copied() {
            all.logs[client].extend(own(client).packed(world));
        }
        all
    }
}
/// How `engines/live` and `engines/disk` find the sessions of all clients.
pub fn sessions(world: &World) -> Map<String, Value> {
    Client::ALL.iter().flat_map(|c| own(*c).sessions(world)).collect()
}
/// What Fledgent asks a client itself, with one file for each run.
pub fn asked(world: &World) -> String {
    join(&[&world.data, "runs"])
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn variables_move_the_logs() {
        let make = |all: &[(&str, &str)]| {
            let own = all.iter().map(|(k, v)| (k.to_string(), v.to_string()));
            let base = [("FLEDGENT_HOME".to_owned(), "data".to_owned())];
            World::new("/me".into(), base.into_iter().chain(own)).unwrap()
        };
        let plain = Places::of(&make(&[]));
        assert_eq!(plain.logs[Client::Claude], [join(&["/me", ".claude", "projects"])]);
        assert_eq!(plain.logs[Client::Codex].len(), 2);
        let w = make(&[("CLAUDE_CONFIG_DIR", "/cc"), ("CODEX_HOME", "/cx")]);
        let moved = Places::with_packed(&w);
        assert_eq!(moved.logs[Client::Claude][0], join(&["/cc", "projects"]));
        assert_eq!((moved.logs[Client::Claude].len(), moved.logs[Client::Codex].len()), (2, 2));
        assert!(["/cc", "/cx"].iter().all(|dir| moved.neutral.contains(&dir.to_string())));
    }
}
