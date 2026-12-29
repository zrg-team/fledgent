//! How each client writes down its work. All that is special about one is in its own file.
use super::{commands, files, Homes, Step, Tally, Used};
use std::time::Instant;

pub trait Own: Sync {
    /// Reads what is new in the logs of a session and of its sub-agents. False when time was over
    /// before the end.
    fn read(&self, t: &mut Tally, homes: &Homes, key: &str, until: Option<Instant>) -> bool;
}
fledgent_clients::files!(Own);
