//! Which notes the sessions on this computer have opened and changed, and which of them together.
//! The logs of the clients say it. They are large, so each part of one is read only once, beside the
//! questions, and what it says about notes stays in a small database: which note, when and in which
//! session. No text of a session or of a note is kept there.
mod circles;
mod count;
mod logs;
pub mod paths;
mod shell;
mod store;
#[cfg(test)]
mod tests;
mod trail;

pub use logs::{Logs, Uses};
pub use trail::{text, when, Trail};

/// What a session did with a note.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Debug)]
pub enum Act {
    Read,
    Write,
}
/// One note in one call of a tool.
#[derive(Clone, PartialEq, Debug)]
pub struct Touch {
    /// A number for the call. A session that goes on in another log has the same calls again.
    pub call: u64,
    pub at: i64,
    pub client: fledgent_clients::Client,
    pub session: String,
    /// The folder that the session works in.
    pub dir: String,
    /// The path of the note, see `paths`, or `=` and the name that Fledgent's own command takes.
    pub what: String,
    pub act: Act,
}
