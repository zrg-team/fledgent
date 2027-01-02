//! What the page shows about the files of a project, and what somebody can decide there.
use super::{
    choice::{keys_in, Key, Learned},
    take, Both, Choice, Difference, Problem, Store, When, Why,
};
use crate::{
    fault,
    fault::Res,
    home::World,
    types::{now, Agent},
};
use fledgent_files as files;
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap};

/// A change from outside is shown for so long. Later nobody wonders about it any more, and the history
/// still has it.
const RECENT: f64 = 24.0 * 3_600_000.0;
/// More lines than these say no more.
const LINES: usize = 40;

/// What the page and the command line show about the files of a project.
#[derive(Serialize)]
pub struct Shown {
    pub files: Choice,
    pub folder: String,
    pub all: Vec<Own>,
    pub differences: Vec<Difference>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub both: Vec<Both>,
    /// The keys because of which a file waits.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub keys: Vec<Key>,
    /// What somebody has changed in a file not long ago.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub edits: Vec<Edit>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub learned: Vec<Learned>,
}
/// A file, and how much is in it: lines of the instructions, rules, or 1.
#[derive(Serialize, Debug, PartialEq)]
pub struct Own {
    pub file: String,
    pub count: usize,
}
#[derive(Serialize, Debug, PartialEq)]
pub struct Edit {
    pub file: String,
    pub at: f64,
    /// The lines that are gone, and the new ones.
    pub less: Vec<String>,
    pub more: Vec<String>,
}
struct Kept {
    file: String,
    at: f64,
    before: Option<String>,
    now: Option<String>,
}
/// What the list of all projects says about the files of each one. It only reads what is known.
#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Brief {
    pub place: Choice,
    /// So many of them need somebody.
    pub check: usize,
    /// Another one when there is something new to show.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub mark: String,
}
/// Nobody can do anything about these. They end by themselves.
fn waits(why: &str) -> bool {
    [Why::Held, Why::Busy, Why::Away, Why::Added].iter().any(|own| own.code() == why)
}
/// The lines that are only in one of two texts.
fn only_in(one: &str, other: &str) -> Vec<String> {
    let mut known: HashMap<&str, usize> = HashMap::new();
    other.lines().for_each(|line| *known.entry(line.trim_end()).or_default() += 1);
    let mut new = |line: &str| match known.get_mut(line) {
        Some(n) if *n > 0 => {
            *n -= 1;
            false
        }
        _ => !line.trim().is_empty(),
    };
    one.lines().map(str::trim_end).filter(|line| new(line)).take(LINES).map(str::to_owned).collect()
}

impl Store {
    pub fn show_files(&self, world: &World, id: &str, restore: bool) -> Res<Shown> {
        let mut differences = match restore {
            true => self.restore_files(world, id)?,
            false => self.compare_files(id)?,
        };
        if self.keep_out(world, id).is_err() {
            let open = Problem { file: String::new(), line: 0, why: Why::Open };
            differences.push(open.into());
        }
        let folder = self.place_of(id)?.files().to_string_lossy().into_owned();
        let a = self.get(id)?;
        let own = self.own_texts(&a)?;
        let held = |d: &Difference| d.why == Why::Key.code();
        let held: Vec<&str> =
            differences.iter().filter(|d| held(d)).map(|d| d.file.as_str()).collect();
        let held = own.iter().filter(|(file, _)| held.contains(&file.as_str()));
        let count = |file: &str, text: &str| match file {
            "instructions.md" => text.lines().count(),
            "rules.md" => files::Project::read(&[(file.into(), text.into())].into()).0.rules.len(),
            _ => 1,
        };
        let all =
            own.iter().map(|(file, text)| Own { file: file.clone(), count: count(file, text) });
        let (all, keys) = (all.collect(), keys_in(held, &self.known_keys(id)?));
        let edits = self.edits(id)?.into_iter().filter(|e| is_current(e, &own));
        let edit = |e: Kept| {
            let text = |own: &Option<String>| own.clone().unwrap_or_default();
            let (before, after) = (text(&e.before), text(&e.now));
            let (less, more) = (only_in(&before, &after), only_in(&after, &before));
            Edit { file: e.file, at: e.at, less, more }
        };
        Ok(Shown {
            files: self.choice_of(id)?,
            folder,
            all,
            differences,
            both: self.clashes(id)?,
            keys,
            edits: edits.map(edit).collect(),
            learned: self.learned(&a)?,
        })
    }
    fn edits(&self, id: &str) -> Res<Vec<Kept>> {
        let sql =
            "SELECT file,at,before,now FROM project_edits WHERE agent=? AND at>? ORDER BY file";
        self.rows(sql, params![id, now() - RECENT], |r| {
            Ok(Kept { file: r.get(0)?, at: r.get(1)?, before: r.get(2)?, now: r.get(3)? })
        })
    }
    /// Keeps what a file said before somebody has changed it. Two changes in a row are one.
    pub(super) fn keep_edit(
        &self,
        id: &str,
        file: &str,
        before: Option<&str>,
        after: Option<&str>,
    ) -> Res<()> {
        self.forget_old_edits()?;
        let sql = "SELECT before FROM project_edits WHERE agent=? AND file=? AND now IS ?";
        let first = self
            .sql(sql)?
            .query_row(params![id, file, before], |r| r.get::<_, Option<String>>(0))
            .optional()?;
        let first = first.unwrap_or_else(|| before.map(str::to_owned));
        if first.as_deref() == after {
            // It is as it was.
            self.sql("DELETE FROM project_edits WHERE agent=? AND file=?")?.execute([id, file])?;
            return Ok(());
        }
        self.sql("INSERT OR REPLACE INTO project_edits VALUES(?,?,?,?,?)")?.execute(params![
            id,
            file,
            now(),
            first,
            after
        ])?;
        Ok(())
    }
    /// The texts from before are only there for Undo.
    pub(super) fn forget_old_edits(&self) -> Res<()> {
        self.sql("DELETE FROM project_edits WHERE at<?")?.execute([now() - RECENT])?;
        Ok(())
    }
    /// Files that come with their project are no change that anybody has to hear about.
    pub(super) fn forget_edits(&self, id: &str) -> Res<()> {
        self.sql("DELETE FROM project_edits WHERE agent=?")?.execute([id])?;
        Ok(())
    }
    /// Gives a file the text again that it had before somebody has changed it outside.
    pub fn undo_edit(&self, id: &str, file: &str) -> Res<()> {
        self.look_at_files(id, When::Now)?;
        self.transaction(|| {
            let mut tried = self.get(id)?;
            let own = self.own_texts(&tried)?;
            let edit = self.edits(id)?.into_iter().find(|e| e.file == file && is_current(e, &own));
            // The app has changed it since, and that would be lost.
            let Some(edit) = edit else { return Err(fault!("versionChanged")) };
            // Only a skill goes with its file. The others were not there, so they were empty.
            let before = edit.before.or_else(|| files::emptied(file).map(str::to_owned));
            let next: take::Changed = BTreeMap::from([(file.to_owned(), before)]);
            let shared = self.choice_of(id)? == Choice::Project;
            if let Some(wrong) = take::take(&mut tried, &next, shared).into_iter().next() {
                return Err(fault!("filesBroken", file = wrong.file, line = wrong.line));
            }
            self.sql("DELETE FROM project_edits WHERE agent=? AND file=?")?.execute([id, file])?;
            self.commit(id, |x| {
                *x = tried;
                Ok(())
            })?;
            Ok(())
        })?;
        self.look_at_files(id, When::Now)?;
        Ok(())
    }
    /// The list asks for all projects at once, so it takes no longer with many of them.
    pub fn briefs(&self) -> Res<HashMap<String, Brief>> {
        let mut all: HashMap<String, Brief> = HashMap::new();
        let text = |r: &rusqlite::Row| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?));
        for (id, files) in self.rows("SELECT agent,files FROM project_places", [], text)? {
            all.entry(id).or_default().place = Choice::of(&files).unwrap_or_default();
        }
        let sql = "SELECT agent,why,file||':'||line FROM project_problems ORDER BY agent,file";
        let found = self.rows(sql, [], |r| Ok((text(r)?, r.get::<_, String>(2)?)))?;
        for ((id, why), at) in found {
            let own = all.entry(id).or_default();
            own.check += usize::from(!waits(&why));
            own.mark += &format!("{at}:{why};");
        }
        let sql = "SELECT agent,file||':'||at FROM project_edits ORDER BY agent,file";
        for (id, at) in self.rows(sql, [], text)? {
            all.entry(id).or_default().mark += &at;
        }
        for own in all.values_mut().filter(|own| own.mark.len() > 24) {
            own.mark = crate::project::short(&crate::project::hash(&own.mark));
        }
        Ok(all)
    }
    /// What looks like a key in the files is none. Those that waited because of it are written now.
    pub fn allow_keys(&self, id: &str, no_keys: &[String]) -> Res<()> {
        self.know_keys(id, no_keys)?;
        self.look_at_files(id, When::Now)?;
        Ok(())
    }
    /// Where the files of a project are when others see them too.
    pub fn shared_place(&self, id: &str) -> Res<Option<files::Place>> {
        Ok(match self.choice_of(id)? {
            Choice::Project => Some(self.place_of(id)?),
            _ => None,
        })
    }
    /// What is in the files of this project, as its profiles say it.
    pub(super) fn keep_up_profiles(&self, a: &Agent, place: &files::Place) -> Res<()> {
        if self.choice_of(&a.id)? == Choice::Project {
            crate::clients::shared::keep_up(&a.root, &a.name, place);
        }
        Ok(())
    }
}
/// Nobody has changed the file since.
fn is_current(edit: &Kept, own: &files::Texts) -> bool {
    match (&edit.now, own.get(&edit.file)) {
        (Some(now), Some(own)) => files::same(&edit.file, now, own),
        (None, None) => true,
        _ => false,
    }
}
