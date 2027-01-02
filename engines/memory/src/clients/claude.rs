//! Claude Code: a folder of notes for each project, rules for all of them, and notes of sub-agents.
mod folder;

use super::{Found, Guide, Look, Notes, Own};
use crate::{
    files::{folders, listing, markdown, File, Files},
    model::{Item, Place, Way, Where},
    notes,
    places::{Map, ALL},
    state::Index,
    text::alike,
    uses::{text, when, Trail},
};
use fledgent_clients::Client;
use folder::{name_of, Folders};
use rayon::prelude::*;
use serde::Deserialize;
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    sync::Arc,
};

/// Longer names of folders are cut, and get an ending that only the client knows.
const NAME: usize = 200;

#[derive(Deserialize)]
struct Set {
    /// `~/.claude`.
    #[serde(rename = "claude")]
    home: PathBuf,
    /// The file in which it lists its projects.
    #[serde(rename = "claudeState")]
    state: PathBuf,
    #[serde(rename = "claudeOn")]
    on: bool,
    /// One folder for the notes about all projects, when the user has set one.
    #[serde(rename = "claudeDir")]
    dir: Option<PathBuf>,
}
impl Set {
    fn projects(&self) -> PathBuf {
        self.home.join("projects")
    }
    fn guide(&self) -> PathBuf {
        self.home.join("CLAUDE.md")
    }
}
pub struct Claude;
impl Own for Claude {
    fn look(&self) -> Box<dyn Look> {
        Box::new(Known::default())
    }
    fn keeps(&self, at: &Where) -> Option<(PathBuf, bool)> {
        let own = at.read::<Set>()?;
        Some((own.projects(), own.on))
    }
    fn notes(&self) -> bool {
        true
    }
    fn moves(&self, at: &Where, place: &str) -> bool {
        // The settings of a project count more than those of the user.
        let project = at.projects.iter().find(|p| p.id == place).and_then(|p| p.own.get("off"));
        at.read::<Set>().is_some_and(|own| project.map_or(own.on, |off| *off == false))
    }
    /// The folder for the notes about this place, also when it has none yet.
    fn way(&self, index: &Index, place: &Place) -> Option<(Way, PathBuf)> {
        let own = index.at.read::<Set>().filter(|own| own.on && own.dir.is_none())?;
        let project = index.at.projects.iter().find(|p| p.id == place.id);
        // The settings of a project can turn it off.
        if project.is_some_and(|p| p.own.get("off").is_some_and(|off| *off == true)) {
            return None;
        }
        let base = project.map(|p| &p.base).or(place.folder.as_ref());
        let known = index.notes_of(&place.id).find(|n| n.client == Client::Claude);
        let dir = known.map(|n| n.dir.clone()).or_else(|| dir_of(&own.projects(), base?))?;
        Some((Way::Note, dir))
    }
    /// The rules that the user adds here are in a folder of their own.
    fn rules(&self, at: &Where) -> Option<PathBuf> {
        Some(at.read::<Set>()?.home.join("rules").join("memory"))
    }
    fn guide(&self, at: &Where, _files: &Files) -> Option<Guide> {
        Some(Guide { path: at.read::<Set>()?.guide(), lent: false })
    }
    fn signs(&self) -> [&'static [&'static str]; 2] {
        [&["\"tool_use\"", "\"relevant_memories\""], &[]]
    }
    fn row(&self, trail: &mut Trail, row: &Value) {
        trail.session = text(row, "sessionId").to_owned();
        trail.dir = text(row, "cwd").to_owned();
        let at = when(row);
        match text(row, "type") {
            "assistant" => {
                let content = row["message"]["content"].as_array();
                for part in content.into_iter().flatten().filter(|p| text(p, "type") == "tool_use") {
                    trail.calls(text(part, "id"), at, text(part, "name"), &part["input"]);
                }
            }
            // It looks for notes that fit to a message, and adds them by itself.
            "attachment" if text(&row["attachment"], "type") == "relevant_memories" => {
                let all = row["attachment"]["memories"].as_array();
                let files = all.into_iter().flatten().map(|m| text(m, "path"));
                trail.recalls(text(row, "uuid"), at, files);
            }
            _ => {}
        }
    }
}

#[derive(Default)]
struct Known(Folders);
impl Look for Known {
    fn find(&mut self, at: &Where, places: &mut Map) -> Found {
        let Some(own) = at.read::<Set>() else { return Found::default() };
        self.0.look(&own.state);
        let mut out = Found::default();
        let look = |dir: PathBuf| {
            let notes = Some(dir.join("memory")).filter(|notes| notes.is_dir())?;
            let files: Arc<[File]> = listing(&notes, true, 2).into();
            Some((dir, notes, files))
        };
        let named: Vec<Named> =
            at.projects.iter().map(|p| (&*p.id, name_of(&p.base), name_of(&p.root))).collect();
        // In a session, only open folders that might belong to this repo or its
        // project. The usual owner check resolves a subfolder or ambiguous prefix.
        let relevant = |dir: &PathBuf| {
            if !at.focused() {return true;}
            let name = dir.file_name().unwrap_or_default().to_string_lossy();
            let matches = |root:&String| {
                let n = root.len().min(NAME);
                name.get(..n).is_some_and(|head| alike(&root[..n],head))
                    && (name.len()==n || n == NAME || name.as_bytes().get(n)==Some(&b'-'))
            };
            matches(&named[0].1) || matches(&named[0].2)
        };
        let all: Vec<_> = folders(&own.projects(), true).into_par_iter().filter(relevant).filter_map(look).collect();
        for (dir, notes, files) in all {
            // A repo can hold several projects.
            for place in self.owners(&named, places, &dir) {
                if !at.focused() || place == named[0].0 {
                    out.notes.push(Notes { dir: notes.clone(), files: files.clone(), place, by: None });
                }
            }
        }
        if at.focused() {
            return out;
        }
        if let Some(dir) = own.dir.clone() {
            let files = listing(&dir, true, 2).into();
            out.notes.push(Notes { dir, files, place: ALL.into(), by: None });
        }
        out.notes.extend(helpers(&own.home, true, ALL));
        let there: Vec<&Place> = places.all.values().filter(|p| p.there).collect();
        let more = there.into_par_iter().map(|p| {
            // What is linked in a project can lead anywhere, so it is left out.
            let dir = p.folder.as_ref().map(|f| Path::new(f).join(".claude"));
            dir.filter(|dir| *dir != own.home).map_or(vec![], |dir| helpers(&dir, false, &p.id))
        });
        out.notes.extend(more.collect::<Vec<_>>().into_iter().flatten());
        out.files = markdown(&own.home.join("rules"), true, 4);
        out.files.push((own.guide(), None));
        out
    }
    fn list(&self, at: &Where, found: &Found, files: &Files, _places: &mut Map) -> Vec<Item> {
        let Some(own) = at.read::<Set>() else { return vec![] };
        let dir = own.home.join("rules");
        let rules = found.files.iter().filter(|(path, _)| path.starts_with(&dir));
        let rule = |path: &PathBuf| {
            let file = files.get(path)?;
            notes::rule(&file.text, file.at, Client::Claude, path, &dir)
        };
        rules.filter_map(|(path, _)| rule(path)).collect()
    }
}
/// A project, with the names that the folders of its repo and of itself have here.
type Named<'a> = (&'a str, String, String);
impl Known {
    /// The projects that this folder is about, or else the folder that it is named after.
    fn owners(&mut self, projects: &[Named], places: &mut Map, dir: &Path) -> Vec<String> {
        let name = dir.file_name().unwrap_or_default().to_string_lossy();
        let all = projects.iter().filter(|(_, base, root)| alike(base, &name) || alike(root, &name));
        let own: Vec<String> = all.map(|(id, ..)| (*id).to_owned()).collect();
        if !own.is_empty() {
            return own;
        }
        let (near, rest) = match self.0.of(dir, &name) {
            folder::Found::Path(folder) => return vec![places.of(Some(&folder))],
            folder::Found::Rest(near, rest) => (Some(near), rest),
            // The drive is not there. The name is all there is to show.
            folder::Found::Nothing => match name.as_bytes() {
                [_, b'-', b'-', ..] => (None, name[3..].to_owned()),
                _ => (None, name.trim_start_matches('-').to_owned()),
            },
        };
        vec![places.lost(&name, near, rest)]
    }
}
/// Where the notes about a project will be. None when only the client can tell.
fn dir_of(projects: &Path, base: &str) -> Option<PathBuf> {
    let name = name_of(base);
    if name.len() <= NAME {
        return Some(projects.join(name).join("memory"));
    }
    let long = |d: &PathBuf| {
        let own = d.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        own.get(..NAME).is_some_and(|head| alike(head, &name[..NAME]))
    };
    folders(projects, true).into_iter().find(long).map(|d| d.join("memory"))
}
/// The notes of sub-agents in a `.claude` folder.
fn helpers(dir: &Path, links: bool, place: &str) -> Vec<Notes> {
    let all = ["agent-memory", "agent-memory-local"].into_iter();
    let notes = |dir: PathBuf| {
        let by = Some(dir.file_name()?.to_string_lossy().into_owned());
        Some(Notes { files: listing(&dir, links, 2).into(), dir, place: place.to_owned(), by })
    };
    all.flat_map(|name| folders(&dir.join(name), links)).filter_map(notes).collect()
}
