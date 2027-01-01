//! The clients: how each of them can be seen at work. What is special about one is in its own file,
//! which says it with the trait `Own`. All other code asks there.
use crate::{
    made::Said,
    procs::Proc,
    view::Talk,
    watch::{Found, Watch},
    work::Tally,
};
use serde::{de::DeserializeOwned, Deserialize};
use serde_json::{Map, Value};
use std::time::Instant;

/// Whatever the file of a client leaves out is something that it does not have or cannot do. Then
/// the pages show its programs like those of any other session, as far as they are known.
pub trait Own: Sync {
    /// Whether this program is the client itself, one that can hold a session.
    fn is(&self, _p: &Proc) -> bool {
        false
    }
    /// The variables that its sessions leave to all that they start.
    fn marks(&self) -> &'static [Mark] {
        &[]
    }
    /// One program of it can hold many sessions. Then the folder tells what belongs to which.
    fn holds_many(&self) -> bool {
        false
    }
    /// This program of it works for another one, such as an editor. Its load is not that of one
    /// session.
    fn serves(&self, _p: &Proc) -> bool {
        false
    }
    /// A helper of the client that says nothing about the work, so it is left out everywhere.
    fn is_helper(&self, _p: &Proc) -> bool {
        false
    }
    /// A program with this name is a part of the client, and nothing that a session has started.
    fn is_part(&self, _name: &str) -> bool {
        false
    }

    /// Its sessions in the folder that is watched. It fails when there are some, but nobody can read
    /// them.
    fn sessions(&self, _w: &mut Watch, _at: &Homes, _now: i64) -> Result<Vec<Found>, ()> {
        Ok(vec![])
    }
    /// Its programs in that folder which left no trace of a session. By then `Watch::clients` has the
    /// programs of all others.
    fn unlisted(&self, _w: &mut Watch, _now: i64) -> Vec<Found> {
        vec![]
    }

    /// Where each of these conversations is written down, in the same order. Usually that is one
    /// place. With several of them, only reading tells which one has it.
    fn talks(&self, _at: &Homes, _of: &[Of]) -> Vec<Vec<Talk>> {
        vec![]
    }
    /// The conversations of the sub-agents of a session, for a client that writes them down apart.
    fn helpers(&self, _at: &Homes, _key: &str) -> Vec<Talk> {
        vec![]
    }
    /// A byte string in every log line that can carry a readable compact.
    /// Without a hint the same reader can still check every row.
    fn compact_mark(&self) -> &'static [u8] {
        b""
    }
    /// Reads what is new about the files that a session can have made.
    fn made(&self, _said: &mut Said, _at: &Homes, _key: &str) {}
    /// Counts what is new in the logs of a session and of its sub-agents. False when time was over
    /// before the end.
    fn work(&self, _t: &mut Tally, _at: &Homes, _key: &str, _until: Option<Instant>) -> bool {
        true
    }
}
fledgent_clients::files!(Own);

/// A variable in the environment of the programs that a session starts.
pub struct Mark {
    pub name: &'static str,
    /// It has the ID of the session.
    pub key: bool,
    /// Only what a tool of the client has started gets it, and no MCP server.
    pub tool: bool,
}
/// A session, or a sub-agent of it.
pub struct Of<'a> {
    pub key: &'a str,
    pub task: Option<&'a str>,
}
/// Where the clients keep what they write down. `engines/app` says it in every question, and each file
/// reads what it needs. A client that is not named there is not looked at.
#[derive(Deserialize, Default)]
pub struct Homes(Map<String, Value>);
impl Homes {
    pub fn read<T: DeserializeOwned>(&self) -> Option<T> {
        serde_json::from_value(Value::Object(self.0.clone())).ok()
    }
}
