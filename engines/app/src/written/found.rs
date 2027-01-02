//! Projects whose database is gone. Their files are still in the data folder, with a note that says
//! which folder they belong to. When somebody adds that folder again, the project gets its old ID, and
//! with it everything that is kept under this ID.
use super::{choice::LEARNED, take};
use crate::{fault::Res, paths::relative, store::Store, types::Agent};
use fledgent_files::{self as files, Place, Texts};
use rusqlite::OptionalExtension;
use serde::Deserialize;
use std::{fs, path::Path, time::SystemTime};

/// What `place_note` writes.
#[derive(Deserialize)]
struct Note {
    format: u64,
    id: String,
    root: String,
}
fn is_id(name: &str) -> bool {
    let hex = |c: char| c.is_ascii_digit() || ('a'..='f').contains(&c);
    name.strip_prefix("ra-").is_some_and(|rest| rest.len() == 24 && rest.chars().all(hex))
}
/// The note in the folder of a project, and when it was written.
fn note_in(dir: &Path) -> Option<(Note, SystemTime)> {
    let file = dir.join("place.json");
    // A link leads to something that is not ours.
    let (own, about) = (fs::symlink_metadata(dir).ok()?, fs::symlink_metadata(&file).ok()?);
    if !own.is_dir() || !about.is_file() || about.len() > files::LIMIT as u64 {
        return None;
    }
    let note: Note = serde_json::from_slice(&fs::read(file).ok()?).ok()?;
    (note.format == files::FORMAT).then_some((note, about.modified().ok()?))
}
impl Store {
    /// The ID that the project in this folder had, when the database knows nothing about it any more.
    /// A project that somebody has deleted is none of these, because its files were put away.
    pub(super) fn known_before(&self, root: &str) -> Res<Option<String>> {
        let Ok(all) = fs::read_dir(Path::new(&self.dir).join("projects")) else { return Ok(None) };
        let mut found = vec![];
        for entry in all.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let Some((note, at)) = is_id(&name).then(|| note_in(&entry.path())).flatten() else {
                continue;
            };
            if note.id == name && relative(&note.root, root).is_empty() && !self.is_known(&name)? {
                found.push((at, name));
            }
        }
        // The same folder can have lost its project twice.
        Ok(found.into_iter().max().map(|(_, id)| id))
    }
    /// Whether the database has a project, or still has to put away its files.
    fn is_known(&self, id: &str) -> Res<bool> {
        let sql = "SELECT 1 FROM agents WHERE id=?1 UNION ALL
                   SELECT 1 FROM project_places WHERE agent=?1 LIMIT 1";
        Ok(self.sql(sql)?.query_row([id], |_| Ok(())).optional()?.is_some())
    }
    /// Adds a project, and gives it the files that it had before its database was lost. True when there
    /// were some.
    pub fn add_again(&self, mut a: Agent) -> Res<(Agent, bool)> {
        let Some(id) = self.known_before(&a.root)? else {
            self.add(&a)?;
            return Ok((a, false));
        };
        a.id = id;
        // The next save writes this file anew, so what it has must be in the project by then.
        let learned = Place::managed(Path::new(&self.dir), &a.id).private().join(LEARNED);
        let learned = fs::read(learned).ok().and_then(|text| serde_json::from_slice(&text).ok());
        take::learned(&mut a, &learned.unwrap_or_else(Texts::new));
        self.transaction(|| {
            self.add(&a)?;
            // What is in the files is then an edit of this project, and the look takes it over.
            let sql = "UPDATE project_files SET seen=pending,pending=NULL WHERE agent=?";
            self.sql(sql)?.execute([&a.id])?;
            Ok(())
        })?;
        self.look_at_files(&a.id, super::When::Now)?;
        // Nobody has just changed them.
        self.forget_edits(&a.id)?;
        Ok((self.get(&a.id)?, true))
    }
    /// Takes a project out of the database that could not be added as somebody wanted it. Its files stay,
    /// because they were there before.
    pub fn let_go(&self, id: &str) -> Res<()> {
        self.transaction(|| {
            self.forget_project(id)?;
            for table in ["project_files", "project_places"] {
                self.sql(&format!("DELETE FROM {table} WHERE agent=?"))?.execute([id])?;
            }
            self.forget_looks(id)
        })
    }
    /// Says where the folder of a project is now. When this fails, the next file that is written does it.
    pub(crate) fn note_place(&self, id: &str) -> Res<()> {
        let Some(root) = self.root_of(id)? else { return Ok(()) };
        let note = super::place_note(id, &root, self.choice_of(id)?);
        let _ = files::note(&self.place_of(id)?, "place.json", &note);
        Ok(())
    }
}
