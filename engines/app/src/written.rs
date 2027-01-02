//! The files of a project beside the database, in `projects/<id>/files` of the data folder. The
//! database still counts: nothing is read from these files into a session, and where one of them says
//! something else, this is shown.
//!
//! A change keeps the next text of each file in the same transaction. The files are written after it
//! and without holding the database, so no other program waits for a slow disk.
use crate::{
    fault::Res,
    paths::is_absolute,
    project::hash,
    store::Store,
    types::{Agent, Skill},
};
use fledgent_files::{self as files, Hook, Job, Lock, Place, Problem, Texts, Why, Wins};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Map, Value};
use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
    time::Duration,
};

/// How long a save waits for another program that writes files of the same project. That one also
/// writes what came in the meantime, so nothing is lost by not waiting.
const PATIENCE: Duration = Duration::from_millis(1500);
/// So often others can save while the files of a project are written.
const ROUNDS: usize = 20;

/// Where a file says something else than the database.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Difference {
    /// From the folder of the files, with forward slashes. Empty for the folder itself.
    pub file: String,
    /// The first line is 1, and 0 means the whole file.
    pub line: usize,
    /// See `Why::code` in `engines/files`.
    pub why: String,
}
impl From<Problem> for Difference {
    fn from(p: Problem) -> Self {
        Difference { file: p.file, line: p.line, why: p.why.code().to_owned() }
    }
}

pub fn skill(s: &Skill) -> files::Skill {
    let Skill { name, description, body, .. } = s;
    files::Skill { name: name.clone(), description: description.clone(), body: body.clone() }
}
/// What `project.json` has. Nothing in it belongs to this computer alone: no ID and no full path.
fn about(a: &Agent) -> Map<String, Value> {
    let names = |parts: &[crate::types::AppPart]| -> Value {
        parts.iter().map(|part| part.name.as_str()).collect()
    };
    let checks: Value = a.policy.checks.iter().map(|check| check.command.as_str()).collect();
    let apps: Value = a
        .policy
        .apps
        .iter()
        .flatten()
        .map(|app| {
            json!({ "id": app.id, "brief": app.brief, "skills": names(&app.skills),
                "tools": names(&app.tools) })
        })
        .collect();
    let sources = a.documents.iter().flat_map(|d| &d.sources);
    let documents: Value = sources
        .filter(|source| !is_absolute(&source.path))
        .map(|source| json!({ "path": source.path, "folder": source.folder }))
        .collect();
    let approved: Value = a
        .approved
        .iter()
        .flatten()
        .map(|own| json!({ "file": own.file, "sha256": own.sha256 }))
        .collect();
    // Only once somebody has chosen it, so that the file of an older project stays as it is.
    let mode = a.mode.iter().map(|mode| ("mode", json!(mode)));
    let all = [
        ("name", json!(a.name)),
        ("icon", json!(a.icon)),
        ("checks", checks),
        ("apps", apps),
        ("documents", documents),
        ("approved", approved),
    ];
    all.into_iter().chain(mode).map(|(key, value)| (key.to_owned(), value)).collect()
}
/// The text of each file of a project.
pub fn texts(a: &Agent) -> Texts {
    files::Project {
        instructions: a.policy.instructions.clone(),
        rules: a.policy.rules.iter().map(|rule| rule.text.clone()).collect(),
        skills: a.policy.skills().iter().map(skill).collect(),
        about: about(a),
    }
    .plain()
    .texts()
}
/// What the page and the command line show about the files of a project.
#[derive(Serialize)]
pub struct Shown {
    pub folder: String,
    pub differences: Vec<Difference>,
}
pub fn place(dir: &str, id: &str) -> Place {
    Place::managed(Path::new(dir), id)
}
fn no_hook(_: files::Step, _: &str) -> std::io::Result<()> {
    Ok(())
}

/// A file that waits to be written.
struct Waiting {
    path: String,
    digest: String,
    seen: Option<String>,
    text: String,
}
impl Store {
    /// The files whose text is not the one that the database had last, as the text and its hash. A
    /// file that the project has no more is empty.
    fn news(&self, a: &Agent) -> Res<BTreeMap<String, (String, String)>> {
        let sql = "SELECT path,digest FROM project_files WHERE agent=?";
        let known = self.rows(sql, [&a.id], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?;
        let mut known: BTreeMap<String, String> = known.into_iter().collect();
        let mut news = BTreeMap::new();
        for (path, text) in texts(a) {
            let digest = hash(&text);
            if known.remove(&path).as_ref() != Some(&digest) {
                news.insert(path, (text, digest));
            }
        }
        let gone = known.into_iter().filter(|(_, digest)| !digest.is_empty());
        news.extend(gone.map(|(path, _)| (path, Default::default())));
        Ok(news)
    }
    /// Keeps the next text of each file that has changed. It is part of the transaction that changes
    /// the project, and the files are written after that one.
    pub(crate) fn stage(&self, a: &Agent) -> Res<()> {
        let news = self.news(a)?;
        if news.is_empty() {
            return Ok(());
        }
        let mut add = self.sql(
            "INSERT INTO project_files(agent,path,digest,pending) VALUES(?,?,?,?)
             ON CONFLICT(agent,path) DO UPDATE SET digest=excluded.digest,pending=excluded.pending",
        )?;
        for (path, (text, digest)) in &news {
            add.execute([&a.id, path, digest, text])?;
        }
        self.staged.borrow_mut().insert(a.id.clone());
        Ok(())
    }
    pub(crate) fn stage_removal(&self, id: &str) -> Res<()> {
        self.sql("UPDATE project_files SET digest='',pending='' WHERE agent=?")?.execute([id])?;
        self.sql("DELETE FROM project_problems WHERE agent=?")?.execute([id])?;
        self.staged.borrow_mut().insert(id.to_owned());
        Ok(())
    }
    /// Writes the files of these projects. The change is saved already, so a file that can not be
    /// written now does not make it fail: it waits, and the page says why.
    pub(crate) fn publish(&self, ids: BTreeSet<String>) {
        for id in ids {
            let _ = self.write_files(&id, &no_hook);
        }
    }
    /// Writes what waits for one project, and compares all of its files afterwards.
    fn write_files(&self, id: &str, hook: Hook) -> Res<()> {
        let place = place(&self.dir, id);
        let all = |why: Why| vec![Problem { file: String::new(), line: 0, why }];
        let _lock = match Lock::take(&place, PATIENCE) {
            Ok(Some(lock)) => lock,
            Ok(None) => return Ok(()),
            Err(why) => return self.keep_problems(id, all(why)),
        };
        let mut waits: BTreeMap<String, (String, Why)> = BTreeMap::new();
        let mut restored = false;
        for _ in 0..ROUNDS {
            // Read first: what is saved after it waits as well, because it can not be written now.
            let sql = "SELECT root FROM agents WHERE id=?";
            let Some(root) =
                self.sql(sql)?.query_row([id], |r| r.get::<_, String>(0)).optional()?
            else {
                let _ = files::forget(&place);
                self.sql("DELETE FROM project_files WHERE agent=?")?.execute([id])?;
                return Ok(());
            };
            let agent = self.get(id).ok();
            let mut next = self.waiting(id)?;
            next.retain(|file| waits.get(&file.path).is_none_or(|(held, _)| *held != file.digest));
            if !next.is_empty() {
                if let Err(why) = files::note(&place, "place.json", &place_note(id, &root)) {
                    return self.keep_problems(id, all(why));
                }
                self.write_some(id, &place, next, &mut waits, hook)?;
                continue;
            }
            // What a program has left behind can have an edit for a file that still waits.
            if waits.is_empty() {
                let _ = files::tidy(&place);
            }
            // A project that can not be read has no text to compare.
            let Some(agent) = agent else { return Ok(()) };
            let texts = texts(&agent);
            let mut found = files::compare(&place, &texts);
            for p in &mut found {
                if let Some((_, why)) = waits.get(&p.file) {
                    (p.line, p.why) = (0, why.clone());
                }
            }
            // Nobody loses anything when a file comes back that is not there.
            let missing: Vec<&str> = found
                .iter()
                .filter(|p| p.why == Why::Missing)
                .flat_map(|p| match &*p.file {
                    "" => texts.keys().map(String::as_str).collect(),
                    file => vec![file],
                })
                .collect();
            if !missing.is_empty() && !restored {
                restored = true;
                self.stage_again(id, &texts, &missing)?;
                continue;
            }
            return self.keep_problems(id, found);
        }
        Ok(())
    }
    fn waiting(&self, id: &str) -> Res<Vec<Waiting>> {
        let sql = "SELECT path,digest,seen,pending FROM project_files
            WHERE agent=? AND pending IS NOT NULL";
        self.rows(sql, [id], |r| {
            Ok(Waiting { path: r.get(0)?, digest: r.get(1)?, seen: r.get(2)?, text: r.get(3)? })
        })
    }
    fn write_some(
        &self,
        id: &str,
        place: &Place,
        next: Vec<Waiting>,
        waits: &mut BTreeMap<String, (String, Why)>,
        hook: Hook,
    ) -> Res<()> {
        let job = |file: &Waiting| Job {
            path: file.path.clone(),
            base: file.seen.clone(),
            next: match &*file.text {
                "" => files::emptied(&file.path).map(str::to_owned),
                text => Some(text.to_owned()),
            },
        };
        let jobs: Vec<Job> = next.iter().map(job).collect();
        let done = files::save(place, &jobs, Wins::App, hook);
        self.transaction(|| {
            // Another program can have saved a newer text in the meantime. Then that one waits.
            let mut written = self.sql(
                "UPDATE project_files SET seen=?4,pending=NULL WHERE agent=?1 AND path=?2 AND digest=?3",
            )?;
            let mut gone = self.sql(
                "DELETE FROM project_files WHERE agent=? AND path=? AND digest='' AND pending IS NULL",
            )?;
            for (file, done) in next.iter().zip(done) {
                if let Some(why) = done.waits {
                    waits.insert(done.path, (file.digest.clone(), why));
                    continue;
                }
                written.execute(params![id, file.path, file.digest, done.text])?;
                if done.text.is_none() {
                    gone.execute([id, &file.path])?;
                }
            }
            Ok(())
        })
    }
    /// Lets these files be written once more.
    fn stage_again(&self, id: &str, texts: &Texts, paths: &[&str]) -> Res<()> {
        self.transaction(|| {
            let mut again = self.sql(
                "UPDATE project_files SET pending=?4 WHERE agent=?1 AND path=?2 AND digest=?3",
            )?;
            for path in paths {
                let Some(text) = texts.get(*path) else { continue };
                again.execute([id, path, &hash(text), text])?;
            }
            Ok(())
        })
    }
    /// Only a difference that is new or gone is saved.
    fn keep_problems(&self, id: &str, found: Vec<Problem>) -> Res<()> {
        let found: Vec<Difference> = found.into_iter().map(Difference::from).collect();
        if self.differences(id)? == found {
            return Ok(());
        }
        self.transaction(|| {
            self.sql("DELETE FROM project_problems WHERE agent=?")?.execute([id])?;
            let mut add = self.sql("INSERT OR REPLACE INTO project_problems VALUES(?,?,?,?)")?;
            for d in &found {
                add.execute(params![id, d.file, d.line as i64, d.why])?;
            }
            Ok(())
        })
    }
    /// Where the files of a project said something else when they were compared last.
    pub fn differences(&self, id: &str) -> Res<Vec<Difference>> {
        let sql = "SELECT file,line,why FROM project_problems WHERE agent=? ORDER BY file";
        self.rows(sql, [id], |r| {
            Ok(Difference { file: r.get(0)?, line: r.get::<_, i64>(1)? as usize, why: r.get(2)? })
        })
    }
    /// Compares the files of a project now. Before that, it makes those that are not there yet and
    /// takes over what an older Fledgent has changed.
    pub fn compare_files(&self, id: &str) -> Res<Vec<Difference>> {
        self.catch_up(id)?;
        self.differences(id)
    }
    fn catch_up(&self, id: &str) -> Res<()> {
        // A project that can not be read has nothing new to write.
        let news = self.get(id).is_ok_and(|a| self.news(&a).is_ok_and(|news| !news.is_empty()));
        match news {
            true => self.transaction(|| self.stage(&self.get(id)?)),
            false => self.write_files(id, &no_hook),
        }
    }
    pub fn show_files(&self, id: &str, restore: bool) -> Res<Shown> {
        let differences = if restore { self.restore_files(id)? } else { self.compare_files(id)? };
        let folder = place(&self.dir, id).files().to_string_lossy().into_owned();
        Ok(Shown { folder, differences })
    }
    /// Gives every file the text of the database again. Another text is put aside first.
    pub fn restore_files(&self, id: &str) -> Res<Vec<Difference>> {
        let texts = texts(&self.get(id)?);
        let different = self.compare_files(id)?;
        let paths: Vec<&str> = different.iter().map(|d| d.file.as_str()).collect();
        self.stage_again(id, &texts, &paths)?;
        self.compare_files(id)
    }
    /// Brings the files of all projects up to date when the app starts: the first ones are made, a
    /// save that has not ended goes on, and a change of an older Fledgent comes into them.
    pub fn settle_files(&self) -> Res<()> {
        for a in self.projects()?.0 {
            // What fails for one project does not stop the others.
            let _ = self.catch_up(&a.id);
        }
        let sql =
            "SELECT DISTINCT agent FROM project_files WHERE agent NOT IN (SELECT id FROM agents)";
        for id in self.rows(sql, [], |r| r.get::<_, String>(0))? {
            let _ = self.write_files(&id, &no_hook);
        }
        Ok(())
    }
    /// Tries the files again that another program held, or that had no room.
    pub fn write_waiting(&self) -> Res<()> {
        let sql = "SELECT DISTINCT agent FROM project_files WHERE pending IS NOT NULL";
        let ids = self.rows(sql, [], |r| r.get::<_, String>(0))?;
        self.publish(ids.into_iter().collect());
        Ok(())
    }
}
/// Tells which project the files belong to, when nothing else is left of it.
fn place_note(id: &str, root: &str) -> String {
    let all = json!({ "format": files::FORMAT, "id": id, "root": root, "files": "managed" });
    format!("{all:#}\n")
}

#[cfg(test)]
mod tests;
