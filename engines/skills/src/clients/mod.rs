//! Where each client looks for skills, and how its sessions show which ones they used. What is
//! special about one of them is in its own file, which says it with the trait `Own`. All other code
//! asks there.
use crate::{
    places::Homes,
    store::Kept,
    uses::{Lines, Use, Uses},
};
use serde_json::Value;
use std::path::{Path, PathBuf};

/// Whatever the file of a client leaves out is something that it does not have or cannot do.
pub trait Own: Sync {
    /// The folders of a project where it looks for skills, first the one that is its own.
    fn in_project(&self) -> &'static [&'static str] {
        &[]
    }
    /// The folders for all projects, in the same order.
    fn of_user(&self, _homes: &Homes) -> Vec<PathBuf> {
        vec![]
    }
    /// What it fills in when one of these stands in the text of a skill. No other client does.
    fn marks(&self) -> &'static [&'static str] {
        &[]
    }
    /// It knows no profiles, so Fledgent keeps the one of a project among its skills.
    fn takes_profile(&self) -> bool {
        false
    }
    /// How somebody adds an MCP server to it without Fledgent, with a server "notes" as the example. The
    /// bundled skill about such servers has one of these lines for every client.
    fn adds_server(&self) -> Option<&'static str> {
        None
    }
    /// The lines of its logs that can say something about a skill.
    fn lines(&self) -> Option<&'static Lines> {
        None
    }
    /// Notes what such a line says.
    fn row(&self, _uses: &mut Uses, _row: &Value) {}
    /// What its database says, and how far back it goes. `None` when it cannot be read.
    fn database(&self, _file: &Path) -> Option<(Vec<Use>, Kept)> {
        None
    }
}
fledgent_clients::files!(Own);
