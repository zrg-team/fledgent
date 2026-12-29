//! How the sessions of each client are read. What is special about one of them is in its own file,
//! which says it with the trait `Own`. All other code asks there.
use crate::{
    log::{Log, Rows},
    scope::Scope,
    session::{Digest, Metered},
};
use std::path::Path;

/// A client keeps each session in a log of its own, or all of them in one database. Whatever its
/// file leaves out is something that it does not have.
pub trait Own: Sync {
    /// What a block of whole lines of one of its logs says.
    fn rows(&self, _block: &[u8]) -> Rows {
        Box::new(|_: &mut Log| {})
    }
    /// Kinds of lines that can have many megabytes and that the cost report has no use for.
    fn unused(&self) -> &'static [&'static str] {
        &[]
    }
    /// What its database says. `None` when it cannot be read.
    fn database(&self, _scope: &Scope, _file: &Path) -> Option<Database> {
        None
    }
}
fledgent_clients::files!(pub Own);

#[derive(Default)]
pub struct Database {
    pub sessions: Vec<Digest>,
    /// Filled instead of `sessions` when the scope accepts every folder.
    pub usage: Vec<Metered>,
    pub children: usize,
    pub skipped: usize,
}
