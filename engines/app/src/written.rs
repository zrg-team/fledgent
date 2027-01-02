//! The files of a project, in `projects/<id>/files` of the data folder. They are the original, and the
//! database has a copy of them that every other part of the app reads.
//!
//! - A change in the app keeps the next text of each file in the same transaction. The files are
//!   written after it and without holding the database, so no other program waits for a slow disk.
//! - A change in a file is taken over when somebody looks: before a session, and now and then for the
//!   project on the screen. See `take.rs`.
//! - When both have changed a file, `engines/files` joins them. What is left to decide is kept with
//!   both texts.
use crate::{
    fault::Res,
    home::World,
    paths::is_absolute,
    project::hash,
    store::Store,
    types::{now, Agent, Skill},
};
use fledgent_files::{self as files, Clash, Hook, Job, Lock, Place, Problem, Texts, Why, Wins};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{
    collections::{BTreeMap, BTreeSet},
    time::{Duration, UNIX_EPOCH},
};

pub use choice::{Choice, Key, Learned, Plan, Wish};
pub use shown::{Brief, Shown};

/// How long a save waits for another program that writes files of the same project. That one also
/// writes what came in the meantime, so nothing is lost by not waiting.
const PATIENCE: Duration = Duration::from_millis(1500);
/// So often others can save while the files of a project are written.
const ROUNDS: usize = 20;
/// Somebody who is writing files often writes more than one, and a source control takes files away
/// before it brings the new ones.
pub const QUIET: Duration = Duration::from_secs(2);

/// When a change in a file counts.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum When {
    /// A session is about to start, or somebody asks for it.
    Now,
    /// After nobody has written for a moment.
    Quiet,
}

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
/// The text of each file of a project. Where others see them (`shared`), what Fledgent has learned by
/// itself stays out until somebody shares it: a file that changes without anybody having touched it
/// can stop the next update from a source control.
pub fn texts(a: &Agent, shared: bool) -> Texts {
    let goes = |auto: Option<bool>| !shared || auto != Some(true);
    files::Project {
        instructions: a.policy.instructions.clone(),
        rules: a.policy.rules.iter().filter(|r| goes(r.auto)).map(|r| r.text.clone()).collect(),
        skills: a.policy.skills().iter().filter(|s| goes(s.auto)).map(skill).collect(),
        about: about(a),
    }
    .plain()
    .texts()
}
/// A file that both have changed, with what each of them wrote.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Both {
    pub file: String,
    pub parts: Vec<Part>,
    /// When the app and somebody else have changed it.
    pub ours_at: f64,
    pub theirs_at: f64,
}
/// See `Clash` in `engines/files`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Part {
    pub part: String,
    pub before: Option<String>,
    pub ours: String,
    pub theirs: String,
}
impl From<Clash> for Part {
    fn from(c: Clash) -> Self {
        Part { part: c.part, before: c.before, ours: c.ours, theirs: c.theirs }
    }
}
impl Part {
    fn clash(&self) -> Clash {
        let Part { part, before, ours, theirs } = self.clone();
        Clash { part, before, ours, theirs }
    }
}
/// Which of two texts stays.
#[derive(Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Keep {
    Newer,
    File,
    App,
}
fn no_hook(_: files::Step, _: &str) -> std::io::Result<()> {
    Ok(())
}

/// The files that can not be written now: the text that waits, why, and the line if there is one.
type Waits = BTreeMap<String, (String, Why, usize)>;
/// A file that waits to be written.
struct Waiting {
    path: String,
    digest: String,
    seen: Option<String>,
    text: String,
    /// When the app has changed it.
    at: f64,
}
impl Store {
    /// A home from before the files counted does not know when the app has changed one.
    pub(crate) fn date_files(&self) -> Res<()> {
        let known = "SELECT count(*) FROM pragma_table_info('project_files') WHERE name='at'";
        let has = |s: &Self| -> Res<bool> { Ok(s.sql(known)?.query_row([], |r| r.get(0))?) };
        if has(self)? {
            return Ok(());
        }
        // Another program can do the same at this moment.
        self.transaction(|| match has(self)? {
            true => Ok(()),
            false => {
                Ok(self.db.execute_batch("ALTER TABLE project_files ADD COLUMN at INTEGER")?)
            }
        })
    }
    /// What the files of a project have to say, wherever they are.
    fn own_texts(&self, a: &Agent) -> Res<Texts> {
        Ok(texts(a, self.choice_of(&a.id)? == Choice::Project))
    }
    /// Gives a project what an older Fledgent has left out when it saved it, see `take::refill`.
    /// True when something came back.
    pub(crate) fn refill(&self, a: &mut Agent) -> Res<bool> {
        if a.mode.is_some() && a.approved.is_some() {
            return Ok(false);
        }
        let sql = "SELECT seen FROM {} WHERE agent=? AND path='project.json'";
        let sql = sql.replace("{}", self.table(&a.id)?);
        let seen = self.sql(&sql)?.query_row([&a.id], |r| r.get::<_, Option<String>>(0));
        Ok(seen.optional()?.flatten().is_some_and(|text| take::refill(a, &text)))
    }
    /// The files whose text is not the one that the database had last, as the text and its hash. A
    /// file that the project has no more is empty.
    fn news(&self, a: &Agent) -> Res<BTreeMap<String, (String, String)>> {
        let sql = format!("SELECT path,digest FROM {} WHERE agent=?", self.table(&a.id)?);
        let known = self.rows(&sql, [&a.id], |r| Ok((r.get(0)?, r.get::<_, String>(1)?)))?;
        let mut known: BTreeMap<String, String> = known.into_iter().collect();
        let mut news = BTreeMap::new();
        for (path, text) in self.own_texts(a)? {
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
            // What was learned is in none of these files.
            if !self.learned(a)?.is_empty() {
                self.staged.borrow_mut().insert(a.id.clone());
            }
            return Ok(());
        }
        let mut add = self.sql(&format!(
            "INSERT INTO {}(agent,path,digest,pending,at) VALUES(?,?,?,?,?)
             ON CONFLICT(agent,path) DO UPDATE
             SET digest=excluded.digest,pending=excluded.pending,at=excluded.at",
            self.table(&a.id)?
        ))?;
        for (path, (text, digest)) in &news {
            add.execute(params![a.id, path, digest, text, now() as i64])?;
        }
        self.staged.borrow_mut().insert(a.id.clone());
        Ok(())
    }
    pub(crate) fn stage_removal(&self, id: &str) -> Res<()> {
        self.sql("UPDATE project_files SET digest='',pending='' WHERE agent=?")?.execute([id])?;
        // A folder in a project stays, so nothing has to be done for it.
        self.forget_looks(id)?;
        self.staged.borrow_mut().insert(id.to_owned());
        Ok(())
    }
    /// What was found in the files of a project.
    fn forget_looks(&self, id: &str) -> Res<()> {
        for table in ["place_files", "project_problems", "project_clashes", "project_edits"] {
            self.sql(&format!("DELETE FROM {table} WHERE agent=?"))?.execute([id])?;
        }
        Ok(())
    }
    /// Writes the files of these projects. The change is saved already, so a file that can not be
    /// written now does not make it fail: it waits, and the page says why.
    pub(crate) fn publish(&self, ids: BTreeSet<String>) {
        for id in ids {
            let _ = self.write_files(&id, When::Quiet, &no_hook);
        }
    }
    /// Takes over what somebody has changed in the files of one project, and writes what waits there.
    /// True when the project is another one now.
    pub fn look_at_files(&self, id: &str, when: When) -> Res<bool> {
        self.catch_up(id, when)
    }
    fn write_files(&self, id: &str, when: When, hook: Hook) -> Res<bool> {
        self.write_all(id, when, false, hook)
    }
    /// With `make`, a folder in a project is made again that is not there.
    fn write_all(&self, id: &str, when: When, make: bool, hook: Hook) -> Res<bool> {
        let place = self.place_of(id)?;
        let all = |why: Why| vec![Problem { file: String::new(), line: 0, why }];
        let mut took = false;
        let _lock = match Lock::take(&place, PATIENCE) {
            Ok(Some(lock)) => lock,
            Ok(None) => return Ok(took),
            Err(why) => return self.keep_problems(id, all(why)).map(|()| took),
        };
        let mut waits = Waits::new();
        let mut restored = false;
        let mut counts = self.files_count(id)?;
        for _ in 0..ROUNDS {
            // Read first: what is saved after it waits as well, because it can not be written now.
            let sql = "SELECT root FROM agents WHERE id=?";
            let Some(root) =
                self.sql(sql)?.query_row([id], |r| r.get::<_, String>(0)).optional()?
            else {
                // What another program holds is tried again later.
                if self.put_away(id) {
                    for table in ["project_files", "project_places"] {
                        self.sql(&format!("DELETE FROM {table} WHERE agent=?"))?.execute([id])?;
                    }
                }
                return Ok(took);
            };
            let agent = self.get(id).ok();
            if let Some(a) = &agent {
                self.keep_learned(a, &place)?;
            }
            // Another branch can lack the folder, and its drive can be away. What waits goes on waiting.
            if place.is_outside() && !make && files::glance(&place).missing {
                let why = if place.is_away() { Why::Away } else { Why::Missing };
                return self.keep_problems(id, all(why)).map(|()| took);
            }
            let mut next = self.waiting(id)?;
            next.retain(|file| waits.get(&file.path).is_none_or(|(held, ..)| *held != file.digest));
            if !next.is_empty() {
                // Here the folder can be gone with everything in it. Then it gets all files at once,
                // because a skill that is missing beside others counts as deleted.
                if let (Some(a), false, true) = (&agent, restored, files::glance(&place).missing) {
                    restored = true;
                    self.stage_again(id, &self.own_texts(a)?, None)?;
                    continue;
                }
                if let Err(why) =
                    files::note(&place, "place.json", &place_note(id, &root, self.choice_of(id)?))
                {
                    return self.keep_problems(id, all(why)).map(|()| took);
                }
                // Until the files count, what somebody has written there is put aside.
                let wins = if counts { Wins::Both } else { Wins::App };
                took |= self.write_some(id, &place, next, wins, &mut waits, hook)?;
                continue;
            }
            // What a program has left behind can have an edit for a file that still waits.
            if waits.is_empty() {
                let _ = files::tidy(&place);
            }
            // A project that can not be read takes nothing over.
            let Some(agent) = agent else { return Ok(took) };
            if !counts {
                if !restored && files::glance(&place).missing {
                    restored = true;
                    self.stage_again(id, &self.own_texts(&agent)?, None)?;
                    continue;
                }
                let found = match waits.is_empty() {
                    true => self.move_files(&agent)?,
                    false => Some(files::compare(&place, &self.own_texts(&agent)?)),
                };
                if let Some(found) = found {
                    return self.keep_problems(id, with_waits(found, waits)).map(|()| took);
                }
                counts = true;
            }
            let Some(found) = self.take_over(&agent, &place, when, &waits, &mut took)? else {
                continue;
            };
            // Nobody loses anything when a file comes back that is not there.
            let missing: Vec<String> = found
                .iter()
                .filter(|p| p.why == Why::Missing && !waits.contains_key(&p.file))
                .map(|p| p.file.clone())
                .collect();
            if !missing.is_empty() && !restored && !place.is_outside() {
                restored = true;
                let all = missing.iter().any(String::is_empty);
                self.stage_again(id, &self.own_texts(&agent)?, (!all).then_some(&missing))?;
                continue;
            }
            let both = self.open_clashes(id, &place)?;
            let both = both.into_iter().map(|file| Problem { file, line: 0, why: Why::Both });
            let mut found = with_waits(found, waits);
            found.extend(both);
            found.sort_by(|a, b| a.file.cmp(&b.file));
            found.dedup_by(|a, b| a.file == b.file);
            self.keep_problems(id, found)?;
            self.keep_up_profiles(&agent, &place)?;
            return Ok(took);
        }
        Ok(took)
    }
    /// Looks at the files and takes over what is new in them. None when the app has changed the
    /// project in the meantime, or has to write first.
    fn take_over(
        &self,
        a: &Agent,
        place: &Place,
        when: When,
        waits: &Waits,
        took: &mut bool,
    ) -> Res<Option<Vec<Problem>>> {
        let id = &*a.id;
        let is_quiet = files::glance(place).is_quiet(QUIET);
        let table = self.table(id)?;
        let sql =
            format!("SELECT path,digest,seen FROM {table} WHERE agent=? AND seen IS NOT NULL");
        let known = self.rows(&sql, [id], |r| {
            Ok((r.get::<_, String>(0)?, (r.get::<_, String>(1)?, r.get::<_, String>(2)?)))
        })?;
        let known: BTreeMap<String, (String, String)> = known.into_iter().collect();
        let seen: Texts =
            known.iter().map(|(path, (_, seen))| (path.clone(), seen.clone())).collect();
        let files::News { mut changed, gone, mut problems, missing } = files::news(place, &seen);
        if missing {
            let none = Problem { file: String::new(), line: 0, why: Why::Missing };
            return Ok(Some((!seen.is_empty()).then_some(none).into_iter().collect()));
        }
        // The app has its own text for these. They are joined when that one is written, and a broken
        // one has to be repaired before.
        let (held, rest): (Texts, Texts) =
            changed.into_iter().partition(|(path, _)| waits.contains_key(path));
        problems.extend(files::Project::read(&held).1);
        changed = rest;
        let mut next: take::Changed = BTreeMap::new();
        // Both sides of a conflict that a source control has left are joined while it is saved.
        let mut marked = vec![];
        for (path, text) in changed {
            match files::resolve(&path, seen.get(&path).map(String::as_str), &text) {
                Ok(None) => drop(next.insert(path, Some(text))),
                Ok(Some(_)) => marked.push(path),
                Err((why, line)) => problems.push(Problem { file: path, line, why }),
            }
        }
        // Without `project.json` the whole folder is about to go or to come.
        let whole = !gone.iter().any(|path| path == "project.json");
        for path in gone {
            match files::emptied(&path) {
                Some(_) => problems.push(Problem { file: path, line: 0, why: Why::Missing }),
                None if whole && is_quiet => drop(next.insert(path, None)),
                None => {}
            }
        }
        if when == When::Quiet && !is_quiet {
            return Ok(Some(problems));
        }
        if !marked.is_empty() {
            self.stage_again(id, &self.own_texts(a)?, Some(&marked))?;
            // A file that the app has nothing for yet.
            let mut add = self.sql(&format!(
                "INSERT OR IGNORE INTO {table}(agent,path,digest,pending,at) VALUES(?,?,'','',0)"
            ))?;
            for path in &marked {
                add.execute([id, path])?;
            }
            return Ok(None);
        }
        if next.is_empty() {
            return Ok(Some(problems));
        }
        let taken = self.transaction(|| {
            // Whatever the app has saved since then has to be joined with it.
            if self.get(id)?.version != a.version {
                return Ok(None);
            }
            let wrong = self.give(id, &next)?;
            Ok(Some(wrong))
        })?;
        let Some(wrong) = taken else { return Ok(None) };
        *took |= wrong.len() < next.len();
        problems.extend(wrong);
        Ok(Some(problems))
    }
    /// Changes the project to what these files say. It is part of a transaction. What can not be used
    /// is named, and counts as not seen.
    fn give(&self, id: &str, next: &take::Changed) -> Res<Vec<Problem>> {
        let mut tried = self.get(id)?;
        let shared = self.choice_of(id)? == Choice::Project;
        let wrong = take::take(&mut tried, next, shared);
        let good = |path: &&String| !wrong.iter().any(|p| p.file == **path);
        if next.keys().filter(good).count() == 0 {
            return Ok(wrong);
        }
        self.commit(id, |x| {
            *x = tried;
            let now = texts(x, shared);
            let table = self.table(id)?;
            let mut keep = self.sql(&format!(
                "INSERT INTO {table}(agent,path,digest,seen) VALUES(?,?,?,?)
                 ON CONFLICT(agent,path) DO UPDATE
                 SET digest=excluded.digest,seen=excluded.seen,pending=NULL"
            ))?;
            let mut gone = self.sql(&format!("DELETE FROM {table} WHERE agent=? AND path=?"))?;
            let mut was =
                self.sql(&format!("SELECT seen FROM {table} WHERE agent=? AND path=?"))?;
            for path in next.keys().filter(good) {
                let before = was.query_row([id, path], |r| r.get::<_, Option<String>>(0));
                let before = before.optional()?.flatten();
                self.keep_edit(id, path, before.as_deref(), next[path].as_deref())?;
                match &next[path] {
                    Some(text) => {
                        let digest = now.get(path).map(hash).unwrap_or_default();
                        keep.execute([id, path, &digest, text])?
                    }
                    None => gone.execute([id, path])?,
                };
            }
            Ok(())
        })?;
        // Whoever called this goes on with the files, and has the lock for them.
        self.staged.borrow_mut().remove(id);
        Ok(wrong)
    }
    fn waiting(&self, id: &str) -> Res<Vec<Waiting>> {
        let sql = format!(
            "SELECT path,digest,seen,pending,coalesce(at,0) FROM {}
             WHERE agent=? AND pending IS NOT NULL",
            self.table(id)?
        );
        self.rows(&sql, [id], |r| {
            Ok(Waiting {
                path: r.get(0)?,
                digest: r.get(1)?,
                seen: r.get(2)?,
                text: r.get(3)?,
                at: r.get::<_, i64>(4)? as f64,
            })
        })
    }
    fn write_some(
        &self,
        id: &str,
        place: &Place,
        next: Vec<Waiting>,
        wins: Wins,
        waits: &mut Waits,
        hook: Hook,
    ) -> Res<bool> {
        let job = |file: &Waiting| Job {
            path: file.path.clone(),
            base: file.seen.clone(),
            next: match &*file.text {
                "" => files::emptied(&file.path).map(str::to_owned),
                text => Some(text.to_owned()),
            },
        };
        // A file that others see keeps its last text until the key is out of the new one.
        let mut keys = vec![];
        if self.choice_of(id)? == Choice::Project {
            keys = choice::keys_in(next.iter().map(|w| (&w.path, &w.text)), &self.known_keys(id)?);
        }
        let (held, next): (Vec<Waiting>, Vec<Waiting>) =
            next.into_iter().partition(|w| keys.iter().any(|key| key.file == w.path));
        for file in held {
            let line = keys.iter().find(|key| key.file == file.path).map_or(0, |key| key.line);
            waits.insert(file.path, (file.digest, Why::Key, line));
        }
        if next.is_empty() {
            return Ok(false);
        }
        let jobs: Vec<Job> = next.iter().map(job).collect();
        let since = |path: &str| {
            let at = place.written_at(path)?.duration_since(UNIX_EPOCH).ok()?;
            Some(at.as_millis() as f64)
        };
        let since: Vec<f64> = jobs.iter().map(|job| since(&job.path).unwrap_or_default()).collect();
        let done = files::save(place, &jobs, wins, hook);
        self.transaction(|| {
            let latest = self.waiting(id)?;
            let table = self.table(id)?;
            let set = |what: &str| format!("UPDATE {table} SET {what} WHERE agent=?1 AND path=?2");
            let mut written = self.sql(&set("seen=?3,pending=NULL"))?;
            // Another program has saved a newer text in the meantime. It was made from the one that
            // is written now, and what others have added to the file is joined with it later.
            let mut base = self.sql(&set("seen=?3"))?;
            let mut gone = self.sql(&format!("DELETE FROM {table} WHERE agent=? AND path=?"))?;
            let mut theirs: take::Changed = BTreeMap::new();
            for (((file, job), done), at) in next.iter().zip(jobs).zip(done).zip(since) {
                if let Some(why) = done.waits {
                    waits.insert(done.path, (file.digest.clone(), why, 0));
                    continue;
                }
                let same = latest.iter().any(|x| x.path == file.path && x.digest == file.digest);
                if !same {
                    if latest.iter().any(|x| x.path == file.path) {
                        base.execute(params![id, file.path, job.next])?;
                    }
                    continue;
                }
                written.execute(params![id, file.path, done.text])?;
                if !done.clashes.is_empty() {
                    self.keep_clashes(id, &file.path, done.clashes, (file.at, at))?;
                }
                if done.theirs.is_empty() || wins == Wins::App {
                    if done.text.is_none() {
                        gone.execute([id, &file.path])?;
                    }
                } else {
                    theirs.insert(file.path.clone(), done.text);
                }
            }
            if theirs.is_empty() || self.get(id).is_err() {
                return Ok(false);
            }
            let wrong = self.give(id, &theirs)?;
            Ok(wrong.len() < theirs.len())
        })
    }
    /// Lets files be written once more: these, or all.
    fn stage_again(&self, id: &str, texts: &Texts, paths: Option<&Vec<String>>) -> Res<()> {
        self.transaction(|| {
            let mut again = self.sql(&format!(
                "UPDATE {} SET pending=?4 WHERE agent=?1 AND path=?2 AND digest=?3",
                self.table(id)?
            ))?;
            for (path, text) in texts {
                if paths.is_none_or(|paths| paths.contains(path)) {
                    again.execute([id, path, &hash(text), text])?;
                }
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
    /// What was wrong with the files of a project when somebody looked last.
    pub fn differences(&self, id: &str) -> Res<Vec<Difference>> {
        let sql = "SELECT file,line,why FROM project_problems WHERE agent=? ORDER BY file";
        self.rows(sql, [id], |r| {
            Ok(Difference { file: r.get(0)?, line: r.get::<_, i64>(1)? as usize, why: r.get(2)? })
        })
    }
    /// The files that both have changed, and that nobody has decided about yet.
    pub fn clashes(&self, id: &str) -> Res<Vec<Both>> {
        let sql = "SELECT body FROM project_clashes WHERE agent=? ORDER BY file";
        let rows = self.rows(sql, [id], |r| r.get::<_, String>(0))?;
        Ok(rows.iter().filter_map(|body| serde_json::from_str(body).ok()).collect())
    }
    fn keep_clashes(
        &self,
        id: &str,
        file: &str,
        new: Vec<Clash>,
        (ours_at, theirs_at): (f64, f64),
    ) -> Res<()> {
        let known = self.clashes(id)?.into_iter().find(|own| own.file == file);
        let mut parts = known.map(|own| own.parts).unwrap_or_default();
        for part in new.into_iter().map(Part::from) {
            if !parts.contains(&part) {
                parts.push(part);
            }
        }
        self.write_clashes(id, &Both { file: file.to_owned(), parts, ours_at, theirs_at })
    }
    fn write_clashes(&self, id: &str, both: &Both) -> Res<()> {
        if both.parts.is_empty() {
            self.sql("DELETE FROM project_clashes WHERE agent=? AND file=?")?
                .execute([id, &both.file])?;
            return Ok(());
        }
        self.sql("INSERT OR REPLACE INTO project_clashes VALUES(?,?,?)")?.execute([
            id,
            &both.file,
            &fledgent_js::text(both),
        ])?;
        Ok(())
    }
    /// Forgets the questions that somebody has answered in the file itself.
    fn open_clashes(&self, id: &str, place: &Place) -> Res<Vec<String>> {
        let all = self.clashes(id)?;
        if all.is_empty() {
            return Ok(vec![]);
        }
        let texts = files::read(place).texts;
        let mut open = vec![];
        for mut both in all {
            let before = both.parts.len();
            if let Some(text) = texts.get(&both.file) {
                both.parts.retain(|part| part.clash().is_open(&both.file, text));
            }
            if both.parts.len() != before {
                self.write_clashes(id, &both)?;
            }
            if !both.parts.is_empty() {
                open.push(both.file);
            }
        }
        Ok(open)
    }
    /// Decides which text stays where both have changed one: in these files, or in all of them. It is
    /// one step that the user can take back.
    pub fn decide_files(&self, id: &str, only: Option<&[String]>, keep: Keep) -> Res<()> {
        self.look_at_files(id, When::Now)?;
        self.transaction(|| {
            let mut next: take::Changed = BTreeMap::new();
            let a = self.get(id)?;
            let shared = self.choice_of(id)? == Choice::Project;
            let now = texts(&a, shared);
            for mut both in self.clashes(id)? {
                if only.is_some_and(|only| !only.contains(&both.file)) {
                    continue;
                }
                let ours = match keep {
                    Keep::App => true,
                    Keep::File => false,
                    Keep::Newer => both.ours_at > both.theirs_at,
                };
                let mut text = now.get(&both.file).cloned().unwrap_or_default();
                for part in both.parts.drain(..) {
                    // A file that is broken in the meantime keeps both.
                    if let Ok(one) = part.clash().settle(&both.file, &text, ours) {
                        text = one;
                    }
                }
                self.write_clashes(id, &both)?;
                if now.get(&both.file) != Some(&text) {
                    next.insert(both.file, Some(text));
                }
            }
            if !next.is_empty() {
                self.commit(id, |x| {
                    take::take(x, &next, shared);
                    Ok(())
                })?;
            }
            Ok(())
        })?;
        self.look_at_files(id, When::Now)?;
        Ok(())
    }
    /// Looks at the files of a project now. Before that, it makes those that are not there yet and
    /// takes over what an older Fledgent has changed.
    pub fn compare_files(&self, id: &str) -> Res<Vec<Difference>> {
        self.catch_up(id, When::Now)?;
        self.differences(id)
    }
    fn catch_up(&self, id: &str, when: When) -> Res<bool> {
        if self.get(id).is_ok_and(|mut a| self.refill(&mut a).unwrap_or_default()) {
            // Each change does that, also one without anything else in it.
            self.commit(id, |_| Ok(()))?;
        }
        // A project that can not be read has nothing new to write.
        let news = self.get(id).is_ok_and(|a| self.news(&a).is_ok_and(|news| !news.is_empty()));
        if news {
            // The files are written here and not after the transaction, to hear what came from them.
            self.transaction(|| {
                self.stage(&self.get(id)?)?;
                self.staged.borrow_mut().remove(id);
                Ok(())
            })?;
        }
        self.write_files(id, when, &no_hook)
    }
    /// Gives every file that can not be used the last good text again. What it had is put aside.
    pub fn restore_files(&self, world: &World, id: &str) -> Res<Vec<Difference>> {
        let broken = self.compare_files(id)?;
        let a = self.get(id)?;
        let (own, place) = (self.own_texts(&a)?, self.place_of(id)?);
        if place.is_outside() && !place.is_away() {
            self.leave_out_again(world, id, &a.root)?;
            if broken.iter().any(|d| d.file.is_empty() && d.why == Why::Missing.code()) {
                self.stage_again(id, &own, None)?;
                self.write_all(id, When::Now, true, &no_hook)?;
                return self.compare_files(id);
            }
        }
        let broken = broken.into_iter().filter(|d| d.why != Why::Both.code());
        let jobs: Vec<Job> = broken
            .filter(|d| !d.file.is_empty())
            .map(|d| Job { next: own.get(&d.file).cloned(), base: None, path: d.file })
            // A file that the app never had is not deleted.
            .filter(|job| job.next.is_some())
            .collect();
        if let (false, Ok(Some(_lock))) = (jobs.is_empty(), Lock::take(&place, PATIENCE)) {
            let done = files::save(&place, &jobs, Wins::App, &no_hook);
            self.transaction(|| {
                let mut seen = self.sql(&format!(
                    "UPDATE {} SET seen=?3,pending=NULL WHERE agent=?1 AND path=?2",
                    self.table(id)?
                ))?;
                for done in done.into_iter().filter(|done| done.waits.is_none()) {
                    seen.execute(params![id, done.path, done.text])?;
                }
                Ok(())
            })?;
        }
        self.compare_files(id)
    }
    /// Brings the files of all projects up to date when the app starts: the first ones are made, a
    /// save that has not ended goes on, and a change of an older Fledgent comes into them.
    pub fn settle_files(&self) -> Res<()> {
        self.clear_old();
        for a in self.projects()?.0 {
            // What fails for one project does not stop the others.
            let _ = self.catch_up(&a.id, When::Quiet);
        }
        let sql =
            "SELECT DISTINCT agent FROM project_files WHERE agent NOT IN (SELECT id FROM agents)";
        for id in self.rows(sql, [], |r| r.get::<_, String>(0))? {
            let _ = self.write_files(&id, When::Quiet, &no_hook);
        }
        Ok(())
    }
    /// Tries the files again that another program held, or that had no room.
    pub fn write_waiting(&self) -> Res<()> {
        let sql = "SELECT agent FROM project_files WHERE pending IS NOT NULL
            UNION SELECT agent FROM place_files WHERE pending IS NOT NULL";
        let ids = self.rows(sql, [], |r| r.get::<_, String>(0))?;
        self.publish(ids.into_iter().collect());
        Ok(())
    }
}
/// What is wrong with the files of a project, and why some of them wait.
fn with_waits(mut found: Vec<Problem>, waits: Waits) -> Vec<Problem> {
    // When it is the folder itself, each of its files would say the same.
    if let Some(at) = found.iter().position(|p| p.file.is_empty()) {
        return vec![found.swap_remove(at)];
    }
    for (file, (_, why, line)) in waits {
        // A broken file is named with its line already.
        if !found.iter().any(|p| p.file == file && p.why == why) {
            found.retain(|p| p.file != file);
            found.push(Problem { file, line, why });
        }
    }
    found
}
/// Tells which project the files belong to, when nothing else is left of it.
fn place_note(id: &str, root: &str, files: Choice) -> String {
    let all = json!({ "format": files::FORMAT, "id": id, "root": root, "files": files });
    format!("{all:#}\n")
}

mod choice;
mod found;
mod moved;
mod shown;
mod take;
#[cfg(test)]
mod tests;
