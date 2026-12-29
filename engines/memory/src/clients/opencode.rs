//! OpenCode: it has no memory of its own. It only reads a file with instructions for all projects.
use super::{Found, Guide, Look, Own};
use crate::{files::Files, model::Where, places::Map};
use serde::Deserialize;
use std::path::PathBuf;

#[derive(Deserialize)]
struct Set {
    /// `~/.config/opencode`.
    #[serde(rename = "opencode")]
    home: PathBuf,
    /// The CLAUDE.md that it reads when it has no file there.
    #[serde(rename = "opencodeClaude")]
    other: Option<PathBuf>,
}
impl Set {
    fn mine(&self) -> PathBuf {
        self.home.join("AGENTS.md")
    }
}
pub struct Opencode;
impl Own for Opencode {
    fn look(&self) -> Box<dyn Look> {
        Box::new(Known)
    }
    fn guide(&self, at: &Where, files: &Files) -> Option<Guide> {
        let own = at.read::<Set>()?;
        let path = own.mine();
        // A new AGENTS.md would hide the other file.
        let says = |other: &PathBuf| !files.has(&path) && !files.text(other).trim().is_empty();
        Some(match own.other.filter(says) {
            Some(path) => Guide { path, lent: true },
            None => Guide { path, lent: false },
        })
    }
}
struct Known;
impl Look for Known {
    fn find(&mut self, at: &Where, _places: &mut Map) -> Found {
        let Some(own) = at.read::<Set>() else { return Found::default() };
        let files = [own.mine()].into_iter().chain(own.other).map(|path| (path, None)).collect();
        Found { files, ..Default::default() }
    }
}
