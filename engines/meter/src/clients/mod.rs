//! What is special about the plan and the answers of each client. It is in a file of its own, which
//! says it with the trait `Own`. All other code asks there.
use crate::{
    plans::{Plan, Source},
    receipt::Receipt,
};
use std::path::Path;

/// Whatever the file of a client leaves out is something that it does not have or cannot do.
pub trait Own: Sync {
    /// The limits of its plan as it wrote them down by itself.
    fn seen(&self, _from: &Source) -> Option<Plan> {
        None
    }
    /// Whether its program can say what the plan allows.
    fn asks(&self) -> bool {
        false
    }
    /// Asks the program. This takes seconds, and no prompt goes to a model.
    fn ask(&self, _run: &[String], _from: &Source, _dir: &Path) -> Option<Plan> {
        None
    }
    /// What it said and used when Fledgent asked it a question.
    fn receipt(&self, _output: &str) -> Option<Receipt> {
        None
    }
    /// Whether it copies a call into the logs of other sessions under the same ID.
    fn copies(&self) -> bool {
        false
    }
    /// Whether this is a folder in which only Fledgent starts it, to create or test a skill.
    fn practice(&self, _dir: &str) -> bool {
        false
    }
}
fledgent_clients::files!(Own);
