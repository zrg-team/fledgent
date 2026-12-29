//! What each client keeps on this computer. What is special about one of them is in its own file,
//! which says it with the trait `Own`. All other code asks there.
use crate::{
    archive::Archive,
    model::{Done, Item, Where},
    parts::{Part, Spare},
};
use std::collections::HashSet;

/// Whatever the file of a client leaves out is something that it does not have or cannot do.
pub trait Own: Sync {
    /// Finds its sessions.
    fn look(&self) -> Box<dyn Look> {
        Box::new(Nothing)
    }
    /// What it keeps besides them.
    fn parts(&self, _at: &Where) -> Vec<Part> {
        vec![]
    }
    /// What can go from one of these parts. Only this list is ever removed.
    fn spare(&self, _at: &Where, _part: &str, _busy: &HashSet<String>) -> Vec<Spare> {
        vec![]
    }
    /// Deletes some of its sessions for good. `run` starts its program, if it is installed.
    fn remove(&self, _at: &Where, _run: Option<&[String]>, items: &[&Item], done: &mut Done) {
        done.failed += items.len();
    }
    /// Where its compressed sessions are, if it has the files of each session on their own.
    fn archive(&self, _at: &Where) -> Option<Archive> {
        None
    }
}
fledgent_clients::files!(Own);

/// It stays between two questions, and remembers what it has read.
pub trait Look: Send {
    fn list(&mut self, at: &Where) -> Vec<Item>;
}
struct Nothing;
impl Look for Nothing {
    fn list(&mut self, _at: &Where) -> Vec<Item> {
        vec![]
    }
}
