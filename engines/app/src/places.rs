//! Where the clients keep their sessions on this computer.
use crate::{
    home::World,
    paths::{dirname, join, resolve},
    types::Client,
};
use serde_json::{json, Value};

pub struct Places {
    /// Clients keep notes and scratch files here. Using them is not work on another project.
    pub neutral: Vec<String>,
    /// Where Claude Code puts what its programs in the background write.
    pub scratch: String,
    pub claude: Vec<String>,
    pub codex: Vec<String>,
    pub opencode: Vec<String>,
}
impl Places {
    pub fn of(world: &World) -> Self {
        let (claude, codex, temp) = (world.claude(), world.codex(), world.temp());
        let usual = join(&[&temp, "claude"]);
        #[cfg(unix)]
        // SAFETY: this only asks for a number that every process has.
        let scratch = format!("/tmp/claude-{}", unsafe { libc::getuid() });
        #[cfg(not(unix))]
        let scratch = usual.clone();
        let mut neutral = vec![claude.clone(), codex.clone()];
        for dir in [usual, scratch.clone()] {
            if !neutral.contains(&dir) {
                neutral.push(dir);
            }
        }
        let shared = world.var("XDG_DATA_HOME").map(str::to_owned);
        let shared = shared.unwrap_or_else(|| join(&[&world.home, ".local", "share"]));
        let more = ["LOCALAPPDATA", "APPDATA"].into_iter().filter_map(|name| world.var(name));
        let data: Vec<String> = [&*shared]
            .into_iter()
            .chain(more)
            .map(|dir| join(&[dir, "opencode", "opencode.db"]))
            .collect();
        Places {
            neutral,
            scratch,
            claude: vec![join(&[&claude, "projects"])],
            codex: vec![join(&[&codex, "sessions"]), join(&[&codex, "archived_sessions"])],
            opencode: match world.var("OPENCODE_DB") {
                Some(own) => vec![resolve(&[&dirname(&data[0]), own])],
                None => data,
            },
        }
    }
    /// The same with the sessions that the app has compressed. They still count as history.
    pub fn with_packed(world: &World) -> Self {
        let mut all = Self::of(world);
        all.claude.push(packed(world));
        all
    }
    pub fn logs(&self) -> Value {
        json!({ "claude": self.claude, "codex": self.codex, "opencode": self.opencode })
    }
    pub fn logs_of(&self, client: Client) -> &[String] {
        match client {
            Client::Claude => &self.claude,
            Client::Codex => &self.codex,
            Client::Opencode => &self.opencode,
        }
    }
}
pub fn packed(world: &World) -> String {
    join(&[&world.data, "archive", "claude", "projects"])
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
        assert_eq!(plain.claude, [join(&["/me", ".claude", "projects"])]);
        assert_eq!((plain.codex.len(), plain.opencode.len()), (2, 1));
        let w = make(&[("APPDATA", "/roam"), ("CODEX_HOME", "/cx")]);
        let moved = Places::with_packed(&w);
        assert_eq!((moved.opencode.len(), moved.claude.len()), (2, 2));
        assert!(moved.neutral.contains(&"/cx".to_owned()));
        let own = Places::of(&make(&[("OPENCODE_DB", "mine.db"), ("XDG_DATA_HOME", "/d")]));
        assert_eq!(own.opencode, [resolve(&["/d", "opencode", "mine.db"])]);
    }
}
