//! Where the files of a project are, and how they get to another place. The database says which one
//! counts, and it says so in one step: before it the new files are only a copy, and after it the old
//! ones are.
use super::{no_hook, texts, Difference, When, PATIENCE};
use crate::{
    control::{self, Rule, Seen},
    fault,
    fault::{Fault, Res},
    home::World,
    project::{hash, short},
    store::Store,
    types::{now, Agent},
};
use fledgent_files::{self as files, Job, Lock, Place, Texts, Why, Wins};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, fs, path::Path, time::UNIX_EPOCH};

/// What was learned and not shared yet. It is beside the other files of this computer alone.
pub(super) const LEARNED: &str = "learned.json";

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Choice {
    /// In the folder of the project, where a source control can share them.
    Project,
    /// The same folder, and every source control leaves it out.
    Ignored,
    /// In the data folder of Fledgent.
    #[default]
    Managed,
}
impl Choice {
    pub fn of(name: &str) -> Option<Self> {
        serde_json::from_value(name.into()).ok()
    }
    fn name(self) -> &'static str {
        match self {
            Choice::Project => "project",
            Choice::Ignored => "ignored",
            Choice::Managed => "managed",
        }
    }
}
impl Choice {
    /// Where the database keeps what it has seen in the files. A Fledgent from before the choice, which
    /// can use the same data, knows only its own folder. If it wrote down here what it has seen there,
    /// the files of the project would look as if somebody had changed them back.
    fn table(self) -> &'static str {
        match self {
            Choice::Managed => "project_files",
            _ => "place_files",
        }
    }
}
/// What somebody has decided before the files go to another place.
#[derive(Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Wish {
    pub to: Choice,
    /// The source controls whose rule can count for more than this project.
    pub agreed: Vec<String>,
    /// What only looks like a key. See `Key::id`.
    pub no_keys: Vec<String>,
    /// The files that are there already are used too.
    pub join: bool,
    /// Where both say something else, those count. That is so in a new project.
    pub theirs: bool,
}
/// A key in a file that others would see. It is never shown as a whole.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Key {
    pub file: String,
    pub line: usize,
    pub hint: String,
    /// Stays the same as long as the key does, and does not say what it is.
    pub id: String,
}
/// What would happen, for somebody who has to say yes.
#[derive(Serialize, Debug)]
pub struct Plan {
    pub folder: String,
    pub files: Vec<String>,
    /// Files in the new place that say something else.
    pub there: Vec<String>,
    pub keys: Vec<Key>,
    pub controls: Vec<Seen>,
    /// What stays on this computer, because nobody has shared it yet.
    pub learned: usize,
}
/// A move that has begun.
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
enum Step {
    /// These files are new in the other place, and do not count yet.
    Came { to: Choice, paths: Vec<String>, rules: Vec<Rule> },
    /// The files have moved, and these old ones are still there.
    Left { from: Choice, paths: Vec<String>, rules: Vec<Rule> },
}
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
struct More {
    /// The rules for source controls that we have added.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    rules: Vec<Rule>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    no_keys: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    step: Option<Step>,
}
#[derive(Clone, Debug, Default)]
struct Placed {
    files: Choice,
    more: More,
}

#[cfg(test)]
thread_local!(static STOP: std::cell::Cell<u8> = const { std::cell::Cell::new(0) });
/// A test can let the program end here, without anything after it.
fn passes(_step: u8) {
    #[cfg(test)]
    if STOP.get() == _step {
        STOP.set(0);
        panic!("the program ends here");
    }
}

fn id_of(key: &str) -> String {
    short(&hash(key))
}
/// The keys in the files that others would see.
pub(super) fn keys_in<'a>(
    all: impl IntoIterator<Item = (&'a String, &'a String)>,
    known: &[String],
) -> Vec<Key> {
    let of = |(file, text): (&String, &String)| {
        let found = fledgent_secret::find(text).into_iter().map(|found| Key {
            file: file.clone(),
            line: found.line,
            hint: found.hint(),
            id: id_of(found.text),
        });
        found.collect::<Vec<_>>()
    };
    let mut keys: Vec<Key> = all.into_iter().flat_map(of).collect();
    keys.retain(|key| !known.contains(&key.id));
    keys
}
fn stuck(why: &Why) -> Fault {
    match why {
        Why::Away => fault!("filesAway"),
        Why::Missing => fault!("filesMissing"),
        Why::Link => fault!("filesLink"),
        Why::Folder => fault!("filesFolder"),
        Why::Denied => fault!("filesDenied"),
        Why::Full => fault!("filesFull"),
        _ => fault!("filesBusy"),
    }
}

/// Something that Fledgent has learned, and that others do not have yet.
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Learned {
    /// The file that it would come into.
    pub file: String,
    /// The rule, or the name of the skill.
    pub text: String,
}
impl Learned {
    fn of(a: &Agent) -> Vec<Self> {
        let rules = a.policy.rules.iter().filter(|rule| rule.auto == Some(true));
        let rules = rules.map(|rule| Learned { file: "rules.md".into(), text: rule.text.clone() });
        let skills = a.policy.skills().iter().filter(|skill| skill.auto == Some(true));
        let skills = skills.map(|skill| Learned { file: path(skill), text: skill.name.clone() });
        rules.chain(skills).collect()
    }
}
/// Where a skill of a project is.
fn path(skill: &crate::types::Skill) -> String {
    format!("skills/{}/SKILL.md", skill.name)
}
/// What only this computer has of a project, as the files that it would be.
fn learned_texts(a: &Agent) -> Texts {
    let mut own = a.clone();
    own.policy.instructions = None;
    own.policy.rules.retain(|rule| rule.auto == Some(true));
    own.policy.skills.iter_mut().for_each(|all| all.retain(|skill| skill.auto == Some(true)));
    let mut all = texts(&own, false);
    all.retain(|path, text| path != "project.json" && !text.trim().is_empty());
    all
}

impl Store {
    /// What others do not have yet. Only files that they see can lack something.
    pub(super) fn learned(&self, a: &Agent) -> Res<Vec<Learned>> {
        Ok(if self.choice_of(&a.id)? == Choice::Project { Learned::of(a) } else { vec![] })
    }
    /// What was learned is a file as well, so it is not lost without the database. Others never see it.
    pub(super) fn keep_learned(&self, a: &Agent, place: &Place) -> Res<()> {
        let all = match self.choice_of(&a.id)? {
            Choice::Project => learned_texts(a),
            _ => Texts::new(),
        };
        let file = place.private().join(LEARNED);
        if all.is_empty() {
            let _ = fs::remove_file(file);
            return Ok(());
        }
        let text = serde_json::to_string_pretty(&all)? + "\n";
        // When it can not be written now, the next save tries it again.
        let _ = files::note(place, LEARNED, &text);
        Ok(())
    }
    /// Gives others what Fledgent has learned: everything, or only these files, rules and skills.
    pub fn share_files(&self, id: &str, only: Option<&[String]>) -> Res<()> {
        if self.choice_of(id)? != Choice::Project {
            return Ok(());
        }
        let known = self.known_keys(id)?;
        let goes = |file: &str, text: &str| {
            only.is_none_or(|only| only.iter().any(|name| name == file || name == text))
        };
        self.commit(id, |a| {
            let before = texts(a, true);
            let rules = a.policy.rules.iter_mut().filter(|rule| goes("rules.md", &rule.text));
            rules.for_each(|rule| rule.auto = None);
            let skills = a.policy.skills.iter_mut().flatten();
            skills.filter(|skill| goes(&path(skill), &skill.name)).for_each(|s| s.auto = None);
            let now = texts(a, true);
            let new = now.iter().filter(|(path, text)| before.get(*path) != Some(*text));
            if let Some(key) = keys_in(new, &known).into_iter().next() {
                return Err(fault!("filesKey", file = key.file, line = key.line));
            }
            Ok(())
        })?;
        Ok(())
    }
    /// Puts the rule for the source controls back when somebody has deleted it. Nobody would notice
    /// before the files are shared.
    pub fn keep_out(&self, world: &World, id: &str) -> Res<()> {
        if self.choice_of(id)? != Choice::Ignored {
            return Ok(());
        }
        let Some(root) = self.root_of(id)? else { return Ok(()) };
        if files::glance(&self.place_of(id)?).missing {
            return Ok(());
        }
        match control::verify(world, &root, files::FOLDER) {
            Ok(()) => Ok(()),
            Err(_) => self.leave_out_again(world, id, &root),
        }
    }
    #[cfg(test)]
    pub(super) fn stop_after(&self, step: u8) {
        STOP.set(step);
    }
    fn placed(&self, id: &str) -> Res<Option<Placed>> {
        let sql = "SELECT files,more FROM project_places WHERE agent=?";
        let row = self
            .sql(sql)?
            .query_row([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)));
        Ok(row.optional()?.map(|(files, more)| Placed {
            files: Choice::of(&files).unwrap_or_default(),
            more: more.and_then(|more| serde_json::from_str(&more).ok()).unwrap_or_default(),
        }))
    }
    fn place_at(&self, id: &str, placed: &Placed) -> Res<()> {
        let more = fledgent_js::text(&placed.more);
        self.sql("UPDATE project_places SET files=?2,more=?3 WHERE agent=?1")?.execute([
            id,
            placed.files.name(),
            &more,
        ])?;
        Ok(())
    }
    pub fn choice_of(&self, id: &str) -> Res<Choice> {
        Ok(self.placed(id)?.unwrap_or_default().files)
    }
    pub(super) fn table(&self, id: &str) -> Res<&'static str> {
        Ok(self.choice_of(id)?.table())
    }
    /// The files that were seen in a place. From now on, nothing is known about them.
    fn forget_seen(&self, id: &str, table: &str) -> Res<Vec<String>> {
        let sql = format!("SELECT path FROM {table} WHERE agent=? AND seen IS NOT NULL");
        let paths = self.rows(&sql, [id], |r| r.get(0))?;
        self.sql(&format!("DELETE FROM {table} WHERE agent=?"))?.execute([id])?;
        Ok(paths)
    }
    pub(super) fn know_keys(&self, id: &str, more: &[String]) -> Res<()> {
        let Some(mut placed) = self.placed(id)? else { return Ok(()) };
        placed.more.no_keys.extend(more.iter().cloned());
        placed.more.no_keys.sort();
        placed.more.no_keys.dedup();
        self.place_at(id, &placed)
    }
    pub(super) fn known_keys(&self, id: &str) -> Res<Vec<String>> {
        Ok(self.placed(id)?.unwrap_or_default().more.no_keys)
    }
    fn place_for(&self, id: &str, root: Option<&str>, files: Choice) -> Place {
        let data = Path::new(&self.dir);
        match (files, root) {
            (Choice::Managed, _) | (_, None) => Place::managed(data, id),
            (_, Some(root)) => Place::in_project(data, id, Path::new(root)),
        }
    }
    pub(super) fn root_of(&self, id: &str) -> Res<Option<String>> {
        Ok(self
            .sql("SELECT root FROM agents WHERE id=?")?
            .query_row([id], |r| r.get(0))
            .optional()?)
    }
    /// Where the files of a project are now.
    pub fn place_of(&self, id: &str) -> Res<Place> {
        Ok(self.place_for(id, self.root_of(id)?.as_deref(), self.choice_of(id)?))
    }
    /// The rules that other projects need. Some count for all of them.
    fn rules_elsewhere(&self, id: &str) -> Res<Vec<Rule>> {
        let sql = "SELECT more FROM project_places WHERE agent<>? AND more IS NOT NULL";
        let all = self.rows(sql, [id], |r| r.get::<_, String>(0))?;
        let read = |more: &String| serde_json::from_str::<More>(more).ok();
        Ok(all.iter().filter_map(read).flat_map(|more| more.rules).collect())
    }
    /// What a move would do. It changes nothing.
    pub fn plan_files(&self, world: &World, id: &str, to: Choice) -> Res<Plan> {
        let a = self.get(id)?;
        let own = texts(&a, to == Choice::Project);
        let (was, place) =
            (self.placed(id)?.unwrap_or_default(), self.place_for(id, Some(&a.root), to));
        let here = place.files() == self.place_of(id)?.files();
        let there = if here { vec![] } else { others(&place, &own) };
        let keys = match to {
            Choice::Project => keys_in(&own, &was.more.no_keys),
            _ => vec![],
        };
        let controls = match to {
            Choice::Managed => vec![],
            _ => control::look(world, &a.root, files::FOLDER),
        };
        let all = texts(&a, false);
        Ok(Plan {
            folder: place.files().to_string_lossy().into_owned(),
            there,
            keys,
            controls,
            learned: if to == Choice::Project { Learned::of(&a).len() } else { 0 },
            files: all.into_keys().filter(|path| own.contains_key(path)).collect(),
        })
    }
    /// Puts the files of a project in another place. True when the project is another one now, because
    /// there were files already.
    pub fn move_to(&self, world: &World, id: &str, wish: &Wish) -> Res<bool> {
        // Whatever somebody has written so far goes along.
        self.look_at_files(id, When::Now)?;
        self.finish_move(world, id)?;
        let root = self.get(id)?.root;
        let Some(was) = self.placed(id)? else { return Err(self.why_not(id)?) };
        if was.more.step.is_some() {
            return Err(fault!("filesBusy"));
        }
        if was.files == wish.to {
            return Ok(false);
        }
        let from = self.place_for(id, Some(&root), was.files);
        // Without its folder nothing can be read. What the database has is the last that anybody knows.
        let lost = from.is_outside() && files::glance(&from).missing;
        if !lost && self.in_the_way(id)?.is_some() {
            return Err(self.why_not(id)?);
        }
        let to = self.place_for(id, Some(&root), wish.to);
        if to.is_away() {
            return Err(stuck(&Why::Away));
        }
        let own = texts(&self.get(id)?, wish.to == Choice::Project);
        let mut next = Placed { files: wish.to, more: was.more.clone() };
        next.more.no_keys.extend(wish.no_keys.iter().cloned());
        next.more.no_keys.sort();
        next.more.no_keys.dedup();
        if wish.to == Choice::Project {
            if let Some(key) = keys_in(&own, &next.more.no_keys).into_iter().next() {
                return Err(fault!("filesKey", file = key.file, line = key.line));
            }
        }
        let same = from.files() == to.files();
        if !same {
            if let Some(p) = files::read(&to).problems.into_iter().find(|p| p.file.is_empty()) {
                return Err(stuck(&p.why));
            }
            let there = others(&to, &own);
            if !there.is_empty() && !wish.join && wish.to != Choice::Managed {
                return Err(fault!("filesThere", count = there.len()));
            }
        }
        // The rule is there before the first file.
        next.more.rules = match wish.to {
            Choice::Ignored => {
                let known = self.rules_elsewhere(id)?;
                control::leave_out(world, &root, files::FOLDER, &wish.agreed, &known)?
            }
            _ => vec![],
        };
        if same {
            return self.stay(world, id, &root, &was, next).map(|()| false);
        }
        let moved = self.carry(id, &from, &to, &was, next.clone(), wish);
        if let Err(e) = moved {
            self.finish_move(world, id)?;
            self.take_back(world, id, &root, &next.more.rules)?;
            return Err(e);
        }
        if lost {
            // They are somewhere else, and nobody can reach them.
            self.forget_step(id)?;
        }
        self.finish_move(world, id)?;
        let took = self.look_at_files(id, When::Now)?;
        // They have come with the move, and nobody has just changed them.
        self.forget_edits(id)?;
        self.note_place(id)?;
        Ok(took)
    }
    /// The first thing that keeps the files from moving. What both have changed is known, and so is the
    /// text of a file that is gone or waits because of a key.
    fn in_the_way(&self, id: &str) -> Res<Option<Difference>> {
        let known = |d: &Difference| {
            let one = [Why::Both, Why::Key, Why::Missing].iter().any(|why| why.code() == d.why);
            one && !d.file.is_empty()
        };
        Ok(self.differences(id)?.into_iter().find(|d| !known(d)))
    }
    fn why_not(&self, id: &str) -> Res<Fault> {
        Ok(match self.in_the_way(id)? {
            Some(d) if d.file.is_empty() => {
                stuck(&Why::all().find(|w| w.code() == d.why).unwrap_or(Why::Busy))
            }
            Some(d) => fault!("filesBroken", file = &*d.file, line = d.line),
            None => fault!("filesBusy"),
        })
    }
    /// The files stay where they are, and only who sees them changes.
    fn stay(&self, world: &World, id: &str, root: &str, was: &Placed, next: Placed) -> Res<()> {
        let to = next.files;
        self.transaction(|| {
            self.place_at(id, &next)?;
            // What was learned here goes from the files before others see them, or comes into them.
            self.stage(&self.get(id)?)
        })?;
        self.look_at_files(id, When::Now)?;
        if to == Choice::Project {
            if let Err(e) = self.take_back(world, id, root, &was.more.rules) {
                self.place_at(id, was)?;
                self.look_at_files(id, When::Now)?;
                return Err(e);
            }
        }
        Ok(())
    }
    /// Writes the files in the new place, and lets them count.
    fn carry(
        &self,
        id: &str,
        from: &Place,
        to: &Place,
        was: &Placed,
        next: Placed,
        wish: &Wish,
    ) -> Res<()> {
        let lock = Lock::take(from, PATIENCE).map_err(|why| stuck(&why))?;
        let Some(_lock) = lock else { return Err(fault!("filesBusy")) };
        let own = texts(&self.get(id)?, next.files == Choice::Project);
        let had = files::read(to);
        let came: Vec<String> =
            own.keys().filter(|p| !had.texts.contains_key(*p)).cloned().collect();
        let rules = next.more.rules.clone();
        let step = Step::Came { to: next.files, paths: came, rules };
        self.place_at(
            id,
            &Placed { more: More { step: Some(step), ..was.more.clone() }, ..was.clone() },
        )?;
        let job = |(path, text): (&String, &String)| Job {
            path: path.clone(),
            base: wish.theirs.then(|| text.clone()),
            next: Some(text.clone()),
        };
        let jobs: Vec<Job> = own.iter().map(job).collect();
        let times: BTreeMap<&String, f64> = own.keys().map(|p| (p, time(to, p))).collect();
        let done = files::save(to, &jobs, Wins::Both, &no_hook);
        if let Some(why) = done.iter().find_map(|done| done.waits.as_ref()) {
            return Err(stuck(why));
        }
        passes(1);
        self.transaction(|| {
            let paths = self.forget_seen(id, was.files.table())?;
            let table = next.files.table();
            let mut add = self.sql(&format!(
                "INSERT INTO {table}(agent,path,digest,seen,at) VALUES(?,?,?,?,?)"
            ))?;
            for (path, text) in &own {
                // What others had there is an edit of this text, and the next look takes it over.
                add.execute(params![id, path, hash(text), text, now() as i64])?;
            }
            for done in done.into_iter().filter(|done| !done.clashes.is_empty()) {
                let at = times.get(&done.path).copied().unwrap_or_default();
                self.keep_clashes(id, &done.path, done.clashes, (now(), at))?;
            }
            let step = Step::Left { from: was.files, paths, rules: was.more.rules.clone() };
            self.place_at(
                id,
                &Placed { more: More { step: Some(step), ..next.more }, files: next.files },
            )
        })?;
        passes(2);
        Ok(())
    }
    fn take_back(&self, world: &World, id: &str, root: &str, rules: &[Rule]) -> Res<()> {
        let others = self.rules_elsewhere(id)?;
        let gone: Vec<Rule> = rules.iter().filter(|rule| !others.contains(rule)).cloned().collect();
        if !gone.is_empty() {
            control::take_back(world, root, files::FOLDER, &gone)?;
        }
        let _ = fs::remove_dir(Path::new(root).join(files::FOLDER));
        Ok(())
    }
    fn forget_step(&self, id: &str) -> Res<()> {
        let Some(mut placed) = self.placed(id)? else { return Ok(()) };
        placed.more.step = None;
        self.place_at(id, &placed)
    }
    /// Takes the files away that do not count: the old ones after a move, or the new ones of a move that
    /// has not ended. What another program holds is tried again later.
    fn finish_move(&self, world: &World, id: &str) -> Res<()> {
        let Some(placed) = self.placed(id)? else { return Ok(()) };
        let Some(root) = self.root_of(id)? else { return Ok(()) };
        let (at, paths, rules) = match placed.more.step {
            None => return Ok(()),
            Some(Step::Came { to, paths, rules }) => (to, paths, rules),
            Some(Step::Left { from, paths, rules }) => (from, paths, rules),
        };
        let place = self.place_for(id, Some(&root), at);
        if !files::glance(&place).missing {
            let Ok(Some(_lock)) = Lock::take(&place, PATIENCE) else { return Ok(()) };
            let own = texts(&self.get(id)?, false);
            let gone = |path: String| Job { base: own.get(&path).cloned(), next: None, path };
            // Another text than the one of the project is put aside and not deleted.
            let jobs: Vec<Job> = paths.into_iter().map(gone).collect();
            let done = files::save(&place, &jobs, Wins::App, &no_hook);
            if done.iter().any(|done| done.waits.is_some()) {
                return Ok(());
            }
            let _ = files::tidy(&place);
            let _ = fs::remove_dir(place.files().join("skills"));
            let _ = fs::remove_dir(place.files());
        }
        if at != Choice::Managed {
            self.take_back(world, id, &root, &rules)?;
        }
        self.forget_step(id)
    }
    /// The moves that had not ended when the app did.
    pub fn finish_moves(&self, world: &World) {
        // An older Fledgent has written its own folder for a project that is somewhere else now.
        let sql = "SELECT DISTINCT agent FROM project_files WHERE agent IN
            (SELECT agent FROM project_places WHERE files<>'managed')";
        for id in self.rows(sql, [], |r| r.get::<_, String>(0)).unwrap_or_default() {
            let _ = self.transaction(|| {
                let Some(mut placed) = self.placed(&id)? else { return Ok(()) };
                let paths = self.forget_seen(&id, Choice::Managed.table())?;
                if placed.more.step.is_none() && placed.files != Choice::Managed {
                    let from = Choice::Managed;
                    placed.more.step = Some(Step::Left { from, paths, rules: vec![] });
                    self.place_at(&id, &placed)?;
                }
                Ok(())
            });
        }
        let sql = "SELECT agent FROM project_places WHERE more LIKE '%\"step\"%'";
        for id in self.rows(sql, [], |r| r.get::<_, String>(0)).unwrap_or_default() {
            let _ = self.finish_move(world, &id);
        }
    }
    /// Before files come back into a folder that source controls leave out.
    pub(super) fn leave_out_again(&self, world: &World, id: &str, root: &str) -> Res<()> {
        let Some(mut placed) = self.placed(id)?.filter(|p| p.files == Choice::Ignored) else {
            return Ok(());
        };
        // Somebody has said yes to all of them already.
        let agreed: Vec<String> =
            placed.more.rules.iter().map(|rule| rule.system.clone()).collect();
        let known = self.rules_elsewhere(id)?;
        placed.more.rules = control::leave_out(world, root, files::FOLDER, &agreed, &known)?;
        self.place_at(id, &placed)
    }
}
/// The files in a place that say something else.
fn others(place: &Place, own: &Texts) -> Vec<String> {
    let found = files::read(place);
    let other = |(path, text): &(&String, &String)| {
        !own.get(*path).is_some_and(|own| files::same(path, own, text)) && !text.trim().is_empty()
    };
    let broken = found.problems.iter().filter(|p| !p.file.is_empty()).map(|p| p.file.clone());
    let mut all: Vec<String> =
        found.texts.iter().filter(other).map(|(path, _)| path.clone()).chain(broken).collect();
    all.sort();
    all.dedup();
    all
}
fn time(place: &Place, path: &str) -> f64 {
    let at = place.written_at(path).and_then(|at| at.duration_since(UNIX_EPOCH).ok());
    at.map_or(0.0, |at| at.as_millis() as f64)
}
