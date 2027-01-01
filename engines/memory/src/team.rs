//! Member notes have stable owners independent of role, name and client. Only the
//! window issues Share. A session can never name a different member in its request.
use crate::{
    change::{CHANGED, FIXED, GONE},
    clients::Notes,
    files,
    kept::Back,
    model::{Card, Done, Kind, Project, Save, Where},
    notes::Whose,
    state::{shared_dir, Index},
};
use fledgent_clients::Client;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
};

/// Stands before the name of a note where a member also sees those of its project.
pub const OWN: &str = "own/";

/// What the session of a member gets: its own notes, those of the project, both or none.
#[derive(Deserialize)]
pub struct Scope {
    pub member: String,
    pub own: bool,
    pub project: bool,
}

pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}
fn safe(path: &Path) -> bool {
    match fs::symlink_metadata(path) {
        Ok(meta) => !meta.is_symlink(),
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    }
}
pub fn project_dir(at: &Where, p: &Project) -> Option<PathBuf> {
    let dir = shared_dir(at, p)?;
    (safe(&at.kept.join("projects")) && safe(&dir)).then_some(dir)
}
fn members(at: &Where, p: &Project) -> Option<PathBuf> {
    let root = project_dir(at, p)?.join("members");
    safe(&root).then_some(root)
}
/// The notes of each member with the list of them, also when project sharing is off. They are like those
/// of a client, so one that can keep its notes in any folder writes them itself. Removing a member leaves
/// its own notes in the user's Memory page.
pub fn folders(at: &Where, p: &Project) -> Vec<(Whose, Notes)> {
    // A stray file beside the folders belongs to no member.
    let dirs = members(at, p).map(|root| files::folders(&root, false)).unwrap_or_default();
    let one = |dir: PathBuf| {
        let id = dir.file_name()?.to_str().filter(|id| valid_id(id))?.to_owned();
        let files = Some(files::listing(&dir, false, 2)).filter(|files| !files.is_empty())?;
        let (place, by) = (p.id.clone(), None);
        let who =
            Whose { client: None, place: place.clone(), by: None, all: true, member: Some(id) };
        Some((who, Notes { dir, files: files.into(), place, by }))
    };
    dirs.into_iter().filter_map(one).collect()
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
pub enum Action {
    List,
    Add(Input),
    Edit {
        id: String,
        #[serde(flatten)]
        input: Input,
    },
    Delete {
        id: String,
        seen: Option<String>,
    },
    Share {
        id: String,
        seen: Option<String>,
    },
    Undo {
        token: String,
    },
}

#[derive(Deserialize)]
pub struct Input {
    title: Option<String>,
    text: String,
    search: Option<String>,
    kind: Option<Kind>,
    seen: Option<String>,
    by: Option<Client>,
    session: Option<String>,
}
impl Input {
    fn save(self, place: &str, old: Option<&Card>) -> Save {
        Save {
            id: old.map(|c| c.id.clone()),
            place: place.into(),
            kind: self.kind.or_else(|| old.map(|c| c.kind)).unwrap_or_default(),
            title: self.title.or_else(|| old.map(|c| c.title.clone())),
            text: self.text,
            search: self.search,
            seen: self.seen,
            clients: Client::ALL.to_vec(),
            by: self.by,
            session: self.session,
        }
    }
}

impl Index {
    pub fn member_dir(&self, place: &str, member: &str) -> Result<PathBuf, String> {
        if !valid_id(member) {
            return Err(GONE.into());
        }
        let p = self.at.projects.iter().find(|p| p.id == place).ok_or(GONE)?;
        let dir = members(&self.at, p).ok_or(GONE)?.join(member);
        if !safe(&dir) {
            return Err(FIXED.into());
        }
        Ok(dir)
    }
    pub fn owned_card(
        &self,
        place: &str,
        member: &str,
        id: &str,
        seen: Option<&str>,
    ) -> Result<&Card, String> {
        let c = &self.cards[self.card(id).ok_or(GONE)?];
        if c.place != place || c.member.as_deref() != Some(member) {
            return Err(GONE.into());
        }
        if seen.is_some_and(|v| v != self.seen(c)) {
            return Err(CHANGED.into());
        }
        // What stands in the list itself is only changed with the list.
        if !c.edits {
            return Err(FIXED.into());
        }
        Ok(c)
    }
    /// Full notes are for the Team panel only. Sessions get the same redaction
    /// and character budget used for every other Freehand memory command.
    pub fn team(
        &mut self,
        place: &str,
        member: &str,
        action: Action,
        panel: bool,
    ) -> Result<Value, String> {
        if !panel && !matches!(action, Action::Add(_) | Action::Edit { .. } | Action::Delete { .. })
        {
            return Err(FIXED.into());
        }
        let dir = self.member_dir(place, member)?;
        let done = match action {
            Action::List => Done::default(),
            Action::Add(input) => self.save_member(member, &input.save(place, None))?,
            Action::Edit { id, input } => {
                let old = self.owned_card(place, member, &id, input.seen.as_deref())?;
                self.save_member(member, &input.save(place, Some(old)))?
            }
            Action::Share { id, seen } => self.share_member(place, member, &id, seen.as_deref())?,
            Action::Delete { id, seen } => {
                self.owned_card(place, member, &id, seen.as_deref())?;
                self.remove(&id, seen.as_deref())?
            }
            Action::Undo { token } => {
                let own = |b: &Back| {
                    let (Back::File { path, .. }
                    | Back::Near { path, .. }
                    | Back::Words { path, .. }) = b
                    else {
                        return false;
                    };
                    path.starts_with(&dir)
                };
                let mine = self
                    .kept
                    .iter()
                    .any(|k| k.place == place && k.token == token && k.back.iter().any(own));
                if !mine {
                    return Err(GONE.into());
                }
                self.restore(&token)?
            }
        };
        if !panel {
            return Ok(json!({"id":done.id}));
        }
        let shared = self.at.projects.iter().any(|p| p.id == place && p.share);
        let mut list: Vec<_> = self
            .within(place)
            .filter(|c| match c.member.as_deref() {
                Some(owner) => owner == member,
                None => shared && c.by.is_none(),
            })
            .collect();
        list.sort_by_key(|c| c.member.is_none());
        let items = list.iter().map(|c| self.first(c)).collect::<Vec<_>>();
        let notes = self.each(&items, |i, text| {
            let c = list[i];
            json!({
                "id": c.id, "title": c.title, "text": text, "own": c.member.is_some(),
                "seen": crate::state::seen(c, text),
                "search": items[i].search.as_deref().unwrap_or_default()
            })
        });
        let mut out = json!({"notes":notes,"shared":shared});
        if let Some(token) = done.token {
            out["token"] = token.into()
        }
        if let Some(id) = done.id {
            out["id"] = id.into()
        }
        Ok(out)
    }
}
