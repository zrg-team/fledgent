//! Projects from before the files counted, and what stays for 30 days after that and after deleting.
use super::texts;
use crate::{
    fault::Res,
    home::{private, random},
    store::Store,
    types::{now, Agent},
};
use chrono::{DateTime, NaiveDate, TimeDelta, Utc};
use files::{Problem, Texts, Why};
use fledgent_files as files;
use rusqlite::OptionalExtension;
use std::{
    fs,
    path::{Path, PathBuf},
};

/// How long the copy of the database and the files of a deleted project stay.
const KEPT: TimeDelta = TimeDelta::days(30);

fn today() -> NaiveDate {
    DateTime::<Utc>::from_timestamp_millis(now() as i64).unwrap_or_default().date_naive()
}
/// What the folder for the files of a deleted project is called.
pub fn removed(id: &str) -> String {
    format!("{}-{id}", today())
}
/// The day that the name of a folder begins with.
fn day(name: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(name.get(..10)?, "%Y-%m-%d").ok()
}
impl Store {
    /// Whether the files of a project count. Before it is moved, only its database does.
    pub fn files_count(&self, id: &str) -> Res<bool> {
        let sql = "SELECT 1 FROM project_places WHERE agent=?";
        Ok(self.sql(sql)?.query_row([id], |_| Ok(())).optional()?.is_some())
    }
    pub(crate) fn let_files_count(&self, id: &str) -> Res<()> {
        let add = "INSERT OR IGNORE INTO project_places(agent,files) VALUES(?,'managed')";
        self.sql(add)?.execute([id])?;
        Ok(())
    }
    /// Lets the files of a project count from now on. They are written already, so this reads them as
    /// every later look does: only when the same project comes back, and there is a copy of the
    /// database from before, the files count. None when they do, and otherwise what is in the way.
    pub(super) fn move_files(&self, a: &Agent) -> Res<Option<Vec<Problem>>> {
        let place = self.place_of(&a.id)?;
        let sql = "SELECT path,seen FROM project_files WHERE agent=? AND seen IS NOT NULL";
        let seen: Texts =
            self.rows(sql, [&a.id], |r| Ok((r.get(0)?, r.get(1)?)))?.into_iter().collect();
        let wanted = texts(a, false);
        // An edit from before the move is no reason to wait. The first look takes it over.
        let (back, broken) = files::Project::read(&seen);
        let lost = !broken.is_empty() || back.plain().texts() != wanted;
        let found = files::compare(&place, &wanted);
        if lost || found.iter().any(|p| p.file.is_empty()) {
            return Ok(Some(found));
        }
        if let Err(why) = self.back_up() {
            return Ok(Some(vec![Problem { file: String::new(), line: 0, why }]));
        }
        self.let_files_count(&a.id)?;
        Ok(None)
    }
    /// Copies the database, once a day at most. SQLite makes the copy, so others can go on with it.
    fn back_up(&self) -> Result<(), Why> {
        let all = Path::new(&self.dir).join("backup");
        let own = all.join(today().to_string());
        if own.join("agents.db").is_file() {
            return Ok(());
        }
        let part = all.join(format!(".part-{}", random(3)));
        let copied = || -> Res<()> {
            fs::create_dir_all(&part)?;
            for dir in [&all, &part] {
                private(&dir.to_string_lossy(), 0o700)?;
            }
            let copy = part.join("agents.db").to_string_lossy().into_owned();
            self.db.execute("VACUUM INTO ?", [&copy])?;
            private(&copy, 0o600)?;
            // It is there at once and as a whole.
            fs::rename(&part, &own)?;
            Ok(())
        };
        copied().or_else(|e| {
            let _ = fs::remove_dir_all(&part);
            // Another window was faster. Its copy is as good as this one.
            match own.join("agents.db").is_file() {
                true => Ok(()),
                false => Err(Why::Other(e.to_string())),
            }
        })
    }
    /// Deletes what has been kept for 30 days, and copies that nobody has finished.
    pub(super) fn clear_old(&self) {
        // The next start tries again.
        let _ = self.forget_old_edits();
        let old = |name: &str| day(name).is_some_and(|day| today() - day > KEPT);
        for (folder, whole) in [("backup", true), ("removed", false)] {
            let Ok(all) = fs::read_dir(Path::new(&self.dir).join(folder)) else { continue };
            let goes = |path: &PathBuf| {
                let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
                let own = if whole { name.len() == 10 } else { name.len() >= 10 };
                // A link is no folder here.
                let is_folder = fs::symlink_metadata(path).is_ok_and(|found| found.is_dir());
                let half = whole && name.starts_with(".part-") && is_stale(path);
                is_folder && (half || own && old(&name))
            };
            for path in all.flatten().map(|entry| entry.path()).filter(goes) {
                let _ = fs::remove_dir_all(path);
            }
        }
    }
    /// Moves the files of a project that is gone to a place where people find them for 30 days. False
    /// when another program holds one of them.
    pub(super) fn put_away(&self, id: &str) -> bool {
        let place = files::Place::managed(Path::new(&self.dir), id);
        !matches!(files::put_away(&place, &removed(id)), Err(Why::Held | Why::Denied))
    }
}
/// Whether nobody works on a copy any more.
fn is_stale(path: &Path) -> bool {
    let at = fs::metadata(path).and_then(|found| found.modified()).ok();
    at.and_then(|at| at.elapsed().ok()).is_some_and(|age| age.as_secs() > 3600)
}
