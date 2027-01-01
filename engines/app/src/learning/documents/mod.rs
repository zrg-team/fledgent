//! Skills from documents: the sections that say how to work become drafts, and a test decides
//! which of them an agent gets.
pub mod places;
#[cfg(test)]
mod tests;
pub mod text;

use super::engine::execute;
use crate::{
    contracts::limit,
    fault,
    fault::Res,
    helpers::{fields, Follow},
    home::World,
    paths::basename,
    project::{hash, short},
    rules::rule,
    schema,
    types::{
        now, Agent, DocumentPlace, Documents, Draft, Origin, Proof, ReadFile, Reference, Skill,
        SkillTest, Trial,
    },
};
use fledgent_js as js;
use indexmap::IndexMap;
use places::{covers, list, lost, read, source, stamp};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use text::{guidance, search_for, skill_name, topics, Line, Topic, LINES_PER_SKILL};

/// New drafts of one reading, so the review stays short. The next reading brings the others.
const DRAFTS_PER_READING: usize = 6;
const DRAFTS_PER_FILE: usize = 2;
/// An agent that learns by itself first takes the best of every file, then the others.
const OWN_PER_FILE: usize = 3;
/// How long the path of a document can be. It is a part of every note about its lines.
const LONGEST_PATH: usize = 180;

/// A skill that the agent wrote by itself from a document.
fn own(s: &Skill) -> bool {
    s.auto == Some(true) && s.origin == Origin::Resource
}
fn learns(a: &Agent) -> bool {
    a.grow.as_ref().is_some_and(|g| g.documents == Some(true))
}
/// Whether a draft is a new text for a skill the agent has already.
pub fn updates(a: &Agent, name: &str) -> bool {
    a.policy.skills().iter().any(|s| s.name == name)
}
/// How many more skills fit. An agent that takes them by itself leaves one place for what it learns
/// from its sessions.
pub fn room(a: &Agent) -> isize {
    let skills = a.policy.skills();
    let total = limit("maxSkills") as isize - skills.len() as isize;
    if !learns(a) {
        return total;
    }
    (total - reserved(a)).min(document_room(a))
}
fn reserved(a: &Agent) -> isize {
    isize::from(!a.policy.skills().iter().any(|s| s.origin == Origin::Sleep))
}
fn document_room(a: &Agent) -> isize {
    own_room(a) - reserved(a)
}
/// A project imported with more than twelve skills already needs the newer app.
pub fn compatible_room(a: &Agent) -> isize {
    let n = a.policy.skills().len();
    let old = limit("maxSkills021");
    let max = if n > old || a.settings.allow_more_skills == Some(true) {
        limit("maxSkills")
    } else {
        old
    };
    max as isize - n as isize
}
pub fn own_room(a: &Agent) -> isize {
    let count = a.policy.skills().iter().filter(|s| s.auto == Some(true)).count();
    limit("maxOwnSkills") as isize - count as isize
}
fn drafts(a: &Agent) -> &[Draft] {
    a.documents.as_ref().map(|d| &*d.drafts).unwrap_or_default()
}
/// Places that are left when every new draft without a result gets one.
pub fn openings(a: &Agent) -> isize {
    let new = drafts(a).iter().filter(|d| d.test.is_none() && !updates(a, &d.skill.name));
    room(a) - new.count() as isize
}
/// A draft that the user turned down is known by its text, so new text can be offered again.
pub fn digest(s: &Skill) -> String {
    short(&format!("{}\n{}", s.name, s.body))
}

fn proof_of(a: &Agent, raw: &str, lines: &[Line], ids: &[String]) -> Res<Proof> {
    let line = |id: &String| -> Res<Reference> {
        let line = lines.iter().find(|l| l.skill_id == *id);
        let line = line.ok_or_else(|| fault!("sourceMismatch"))?.applicability.clone();
        Ok(Reference { id: id.clone(), line })
    };
    let omitted = lines.iter().map(|l| &l.skill_id).filter(|id| !ids.contains(id));
    Ok(Proof {
        at: now(),
        input_rev: a.rev,
        processed: Some(lines.len() as f64),
        file_hash: Some(hash(raw)),
        omitted: Some(omitted.take(12).cloned().collect()),
        refs: Some(ids.iter().map(line).collect::<Res<_>>()?),
        ..Proof::default()
    })
}
/// The skill in an answer of the engine, with where it comes from.
fn made(answer: &Value, more: Value) -> Res<Skill> {
    let mut all = fields(answer);
    all.extend(fields(more));
    Ok(schema::read("Skill", all.into())?)
}
fn sources_of(answer: &Value) -> Vec<String> {
    serde_json::from_value(answer["source_trajectories"].clone()).unwrap_or_default()
}
/// One skill about one topic, kept as the agent's single draft.
pub fn distill(world: &World, a: &Agent, name: &str, query: &str) -> Res<Trial> {
    if a.trial.is_some() {
        return Err(fault!("draftPending"));
    }
    let known = a.documents.as_ref().map(|d| &*d.sources).unwrap_or_default();
    let (file, raw) = read(&a.root, known, name)?;
    if rule(&format!("{query} topic")).is_none() || js::length(&file) > LONGEST_PATH {
        return Err(fault!("topicInvalid"));
    }
    let (lines, _) = guidance(&file, &raw);
    if lines.is_empty() {
        return Err(fault!("noGuidance"));
    }
    let request = json!({
        "mode": "resource", "name": skill_name(&file, query), "sections": lines,
        "query": search_for(query), "description": query
    });
    let out = execute(world, a, &request)?;
    let proof = proof_of(a, &raw, &lines, &sources_of(&out["skill"]))?;
    let more = json!({ "origin": "resource", "file": file, "proof": proof });
    let skill = made(&out["skill"], more)?;
    let mut all = fields(&out);
    all.extend(fields(json!({
        "proof": proof, "mode": "resource", "round": 1, "rev": a.rev, "fileHash": proof.file_hash,
        "skill": skill
    })));
    Ok(schema::read("Trial", all.into())?)
}

/// Whether two skills share at least half of their lines.
fn alike(x: &Skill, y: &Skill) -> bool {
    let lines = |s: &'_ Skill| -> Vec<String> {
        s.body.split('\n').filter(|l| l.starts_with("- ")).map(str::to_owned).collect()
    };
    let (mut few, mut many) = (lines(x), lines(y));
    if few.len() > many.len() {
        std::mem::swap(&mut few, &mut many);
    }
    !few.is_empty() && few.iter().filter(|l| many.contains(l)).count() * 2 >= few.len()
}
#[derive(Default, Debug)]
pub struct Want {
    pub add: Vec<String>,
    pub file: Option<String>,
    pub topic: Option<String>,
}
pub struct Reading {
    /// Sources that are new with this reading.
    pub added: Vec<DocumentPlace>,
    pub files: IndexMap<String, ReadFile>,
    pub drafts: Vec<Skill>,
    /// Files that are still there. Drafts of the others are dropped.
    pub present: HashSet<String>,
    /// Earlier drafts whose lines are no longer in their document, by their text.
    pub lapsed: HashSet<String>,
    /// Skills of the agent whose text is no longer in any document.
    pub gone: HashSet<String>,
    /// Skills that a document of this reading confirms.
    pub found: HashSet<String>,
    pub mark: Option<String>,
    pub last: crate::types::Reading,
}
/// A topic of a document that may become a skill.
struct Job {
    topic: Topic,
    file: String,
    raw: String,
    title: String,
    /// All lines of its document.
    of: usize,
}
/// Decides which of the new skills become drafts.
struct Picking<'a> {
    auto: bool,
    /// The user has asked for one file.
    single: bool,
    /// What the agent has, and drafts that wait for a test.
    current: Vec<&'a Skill>,
    waiting: Vec<&'a Skill>,
    free: isize,
    taken: HashMap<String, usize>,
    drafts: Vec<Skill>,
}
impl Picking<'_> {
    fn take(&mut self, skill: &Skill, most: usize) -> bool {
        let has = |all: &[&Skill]| all.iter().any(|s| s.name == skill.name);
        let count = skill.file.as_ref().and_then(|file| self.taken.get(file)).copied().unwrap_or(0);
        let update = self.auto && (has(&self.current) || has(&self.waiting));
        let fits = if self.auto {
            update || self.free > 0
        } else {
            let newer = |s: &Skill| self.drafts.iter().any(|d| d.name == s.name);
            let others = self.waiting.iter().filter(|s| s.name != skill.name && !newer(s)).count();
            let left = limit("maxDocumentDrafts").saturating_sub(others);
            self.drafts.len() < DRAFTS_PER_READING.min(left)
        };
        if !fits || (!self.single && !update && count >= most) {
            return false;
        }
        self.drafts.push(skill.clone());
        self.taken.insert(skill.file.clone().unwrap_or_default(), count + 1);
        self.free -= isize::from(self.auto && !update);
        true
    }
}
/// Reads the new and changed documents and drafts skills from them.
pub fn study(world: &World, a: &Agent, want: &Want, report: Option<Follow>) -> Res<Reading> {
    let tell = |now: Value| {
        if let Some(report) = report {
            report(fields(now));
        }
    };
    let none = Documents::default();
    let old = a.documents.as_ref().unwrap_or(&none);
    let mut sources = old.sources.clone();
    for name in &want.add {
        let new = source(&a.root, name)?;
        if !sources.iter().any(|s| s.path == new.path) {
            sources.push(new);
        }
    }
    let single = want.file.as_ref().filter(|file| !file.is_empty());
    let single =
        single.map(|name| read(&a.root, &sources, name)).transpose()?.map(|(file, _)| file);
    // A file that is read once stays on the list. Its drafts would be lost otherwise.
    if let Some(file) = single.as_ref().filter(|file| !covers(&a.root, &sources, file)) {
        sources.push(DocumentPlace { path: file.clone(), folder: false });
    }
    if sources.len() > limit("maxSources") {
        return Err(fault!("documentsFull"));
    }
    let topic = want.topic.as_deref().filter(|topic| !topic.is_empty());
    if topic.is_some_and(|topic| rule(&format!("{topic} topic")).is_none()) {
        return Err(fault!("topicInvalid"));
    }
    let places = single.clone().map_or_else(|| list(&a.root, &sources), |file| vec![file]);
    // Taken before the files are read, so a change during the reading is noticed afterwards.
    let mark = if single.is_some() { old.mark.clone() } else { Some(stamp(&places)) };
    tell(json!({ "phase": "reading", "of": places.len(), "files": 0, "lines": 0 }));
    let mut r = Reading {
        added: sources[old.sources.len()..].to_vec(),
        files: old.files.clone(),
        drafts: vec![],
        present: if single.is_some() {
            old.files.keys().cloned().collect()
        } else {
            HashSet::new()
        },
        lapsed: HashSet::new(),
        gone: HashSet::new(),
        found: HashSet::new(),
        mark,
        last: crate::types::Reading { files: places.len() as f64, ..Default::default() },
    };
    let (mut jobs, mut usable): (Vec<Job>, usize) = (vec![], 0);
    for (i, name) in places.iter().enumerate() {
        let known = read(&a.root, &sources, name).ok();
        match known.filter(|(file, _)| js::length(file) <= LONGEST_PATH) {
            None => r.last.skipped += 1.0,
            Some((file, raw)) => {
                r.present.insert(file.clone());
                let now = hash(&raw);
                if single.is_some() || r.files.get(&file).is_none_or(|f| f.hash != now) {
                    let lines = look(a, old, &mut r, &mut jobs, &file, raw, topic);
                    r.files.insert(file, ReadFile { hash: now, lines: lines as f64 });
                    usable += lines;
                }
            }
        }
        tell(json!({ "files": i + 1, "lines": usable }));
    }
    let Reading { files, present, gone, .. } = &mut r;
    files.retain(|file, _| present.contains(file));
    if single.is_none() {
        for s in a.policy.skills().iter().filter(|s| own(s)) {
            let away = |file: &String| !present.contains(file) && lost(&a.root, &sources, file);
            if s.file.as_ref().is_some_and(away) {
                gone.insert(s.name.clone());
            }
        }
    }
    if !jobs.is_empty() {
        tell(json!({ "phase": "engine" }));
        jobs.sort_by(|x, y| y.topic.strength.total_cmp(&x.topic.strength));
        draft(world, a, old, &mut r, &jobs, single.is_some(), topic)?;
    }
    r.last.drafts = r.drafts.len() as f64;
    Ok(r)
}
/// Finds the topics of one new or changed document. Gives back how many lines may be kept.
fn look(
    a: &Agent,
    old: &Documents,
    r: &mut Reading,
    jobs: &mut Vec<Job>,
    file: &str,
    raw: String,
    topic: Option<&str>,
) -> usize {
    r.last.changed += 1.0;
    let (lines, title) = guidance(file, &raw);
    let count = lines.len();
    let told: HashSet<&str> = lines.iter().map(|l| &*l.applicability).collect();
    for d in old.drafts.iter().filter(|d| d.skill.file.as_deref() == Some(file)) {
        let refs = d.skill.proof.as_ref().and_then(|p| p.refs.as_ref());
        if !refs.is_some_and(|refs| refs.iter().all(|r| told.contains(&*r.line))) {
            r.lapsed.insert(digest(&d.skill));
        }
    }
    let found = match topic {
        Some(topic) => vec![Topic { topic: topic.to_owned(), strength: 1.0, lines }],
        None => {
            let found = topics(file, &lines);
            r.found.extend(found.iter().map(|t| skill_name(file, &t.topic)));
            for s in a.policy.skills().iter().filter(|s| own(s) && s.file.as_deref() == Some(file))
            {
                if !r.found.contains(&s.name) {
                    r.gone.insert(s.name.clone());
                }
            }
            found
        }
    };
    if found.is_empty() || count == 0 {
        r.last.plain += 1.0;
        return count;
    }
    let job = |topic| Job {
        topic,
        file: file.to_owned(),
        raw: raw.clone(),
        title: title.clone(),
        of: count,
    };
    jobs.extend(found.into_iter().map(job));
    count
}
/// Has the engine write the skills, and picks the ones that are worth a look or a test.
fn draft(
    world: &World,
    a: &Agent,
    old: &Documents,
    r: &mut Reading,
    jobs: &[Job],
    single: bool,
    topic: Option<&str>,
) -> Res<()> {
    let item = |job: &Job| {
        // Agents choose a skill by this line, so a heading such as "Setup" needs its document.
        let name = &job.topic.topic;
        let title = if job.title.is_empty() { basename(&job.file) } else { &job.title };
        let about = match *name == job.title || topic.is_some() {
            true => name.clone(),
            false => format!("{name} · {title}"),
        };
        json!({
            "name": skill_name(&job.file, name), "sections": job.topic.lines,
            "query": search_for(name), "description": about
        })
    };
    let request = json!({
        "mode": "documents", "limit": LINES_PER_SKILL, "items": jobs.iter().map(item).collect::<Vec<_>>()
    });
    let out = execute(world, a, &request)?;
    let auto = learns(a);
    let current: Vec<&Skill> =
        a.policy.skills().iter().filter(|s| !r.gone.contains(&s.name)).collect();
    let is_kept = |d: &&Draft| {
        let there = d.skill.file.as_ref().is_some_and(|file| r.present.contains(file));
        there && !r.lapsed.contains(&digest(&d.skill))
    };
    let earlier: Vec<&Draft> = old.drafts.iter().filter(is_kept).collect();
    let rivals: Vec<&Skill> =
        current.iter().copied().chain(earlier.iter().map(|d| &d.skill)).collect();
    let known: HashSet<String> = rivals.iter().map(|s| digest(s)).collect();
    // A draft with a result does not wait for anything, so it takes no place from a new one.
    let waiting: Vec<&Skill> =
        earlier.iter().filter(|d| d.test.is_none()).map(|d| &d.skill).collect();
    let new = waiting.iter().filter(|s| !current.iter().any(|x| x.name == s.name)).count();
    let free = room(a) + r.gone.len() as isize - new as isize;
    let (taken, drafts) = (HashMap::new(), vec![]);
    let mut picking = Picking { auto, single, current, waiting, free, taken, drafts };
    let mut later: Vec<Skill> = vec![];
    let answers = out["items"].as_array().map(Vec::as_slice).unwrap_or_default();
    for (job, answer) in jobs.iter().zip(answers) {
        let answer = &answer["skill"];
        if !js::truthy(Some(answer)) {
            continue;
        }
        let mut proof = proof_of(a, &job.raw, &job.topic.lines, &sources_of(answer))?;
        proof.processed = Some(job.of as f64);
        let mut more = json!({ "origin": "resource", "file": job.file, "proof": proof });
        // A topic that the user asked for is not a section, so it can't be followed.
        if auto && topic.is_none() {
            more["auto"] = true.into();
        }
        let skill = made(answer, more)?;
        let text = digest(&skill);
        // Nothing new, or already turned down. Asking for one file again overrides the latter.
        let mut offered = picking.drafts.iter().chain(&later);
        if known.contains(&text) || offered.any(|s| s.body == skill.body) {
            continue;
        }
        if !single {
            // AGENTS.md and CLAUDE.md, for example, often say the same.
            let mut all = rivals.iter().copied().chain(&picking.drafts).chain(&later);
            if old.dropped.contains(&text) || all.any(|x| x.name != skill.name && alike(x, &skill))
            {
                continue;
            }
        }
        if !picking.take(&skill, if auto { OWN_PER_FILE } else { DRAFTS_PER_FILE }) {
            later.push(skill);
        }
    }
    for skill in later {
        if auto && picking.take(&skill, usize::MAX) {
            continue;
        }
        // Without a hash the file counts as new, so the next reading offers the rest.
        if let Some(file) = skill.file.as_ref().and_then(|file| r.files.get_mut(file)) {
            file.hash.clear();
        }
        r.last.left += 1.0;
    }
    r.drafts = picking.drafts;
    Ok(())
}

/// Saves what a reading found, next to changes the user made meanwhile. Whether a skill of the
/// agent has changed is told by its version.
pub fn keep(a: &mut Agent, r: Reading) {
    let mut now_ = a.documents.take().unwrap_or_default();
    for s in &r.added {
        if !now_.sources.iter().any(|x| x.path == s.path) {
            now_.sources.push(s.clone());
        }
    }
    now_.sources.truncate(limit("maxSources"));
    // The user can have removed a source while it was being read.
    let (root, sources) = (a.root.clone(), now_.sources.clone());
    let listed =
        |file: &Option<String>| file.as_ref().is_some_and(|file| covers(&root, &sources, file));
    let new =
        |skill: &Skill| Draft { skill: skill.clone(), test: None, problem: None, tried: None };
    let fresh: Vec<Draft> = r.drafts.iter().filter(|s| listed(&s.file)).map(new).collect();
    let count = fresh.len();
    let mut kept = std::mem::take(&mut now_.drafts);
    kept.retain(|d| {
        listed(&d.skill.file)
            && d.skill.file.as_ref().is_some_and(|file| r.present.contains(file))
            && !r.lapsed.contains(&digest(&d.skill))
            && !fresh.iter().any(|x| x.skill.name == d.skill.name)
    });
    now_.files = r.files.iter().map(|(file, f)| (file.clone(), f.clone())).collect();
    now_.files.retain(|file, _| covers(&root, &sources, file));
    now_.mark = r.mark.clone();
    now_.at = now();
    now_.last = Some(crate::types::Reading { drafts: count as f64, ..r.last.clone() });
    now_.error = None;
    a.documents = Some(now_);
    line_up(a, fresh.into_iter().chain(kept).collect());
    tidy(a);
    if learns(a) {
        follow(a, &r);
    }
    if r.last.changed > 0.0 {
        a.event("documents", &format!("{} · +{count}", r.last.changed));
    }
}
/// What waits comes first. The oldest results make room, and are not offered again.
fn line_up(a: &mut Agent, mut drafts: Vec<Draft>) {
    drafts.sort_by_key(|d| d.test.is_some());
    let rest = drafts.split_off(drafts.len().min(limit("maxKeptDrafts")));
    a.documents.get_or_insert_with(Documents::default).drafts = drafts;
    refuse(a, &rest.into_iter().map(|d| d.skill).collect::<Vec<_>>());
}
/// Takes skills away from the agent. The user can go back to the version with them.
fn drop_skills(a: &mut Agent, gone: impl Fn(&Skill) -> bool) -> usize {
    let count = a.policy.skills().iter().filter(|s| gone(s)).count();
    if count > 0 {
        a.checkpoint();
        if let Some(skills) = &mut a.policy.skills {
            skills.retain(|s| !gone(s));
        }
        tally(a, [0, 0, count]);
    }
    count
}
/// Takes away skills whose text is gone, without asking. New text is tested before it is used.
fn follow(a: &mut Agent, r: &Reading) {
    let removed = drop_skills(a, |s| own(s) && r.gone.contains(&s.name));
    // What the user approved or drafted earlier is followed from now on.
    let found = |s: &Skill| s.origin == Origin::Resource && r.found.contains(&s.name);
    let mut free = document_room(a);
    for s in a.policy.skills.iter_mut().flatten() {
        if free > 0 && !own(s) && found(s) {
            s.auto = Some(true);
            free -= 1;
        }
    }
    // Drafts take a place only when they are applied.
    for d in a.documents.iter_mut().flat_map(|d| &mut d.drafts) {
        if found(&d.skill) {
            d.skill.auto = Some(true);
        }
    }
    if let Some(last) = a.documents.as_mut().and_then(|d| d.last.as_mut()) {
        last.removed = Some(removed as f64);
    }
}
/// Notes what the agent changed by itself: added, updated and removed. Changes of the same version
/// are one entry.
fn tally(a: &mut Agent, mut change: [usize; 3]) {
    let same = a.events.iter().position(|e| e.kind == "growDocuments" && e.rev == a.rev);
    if let Some(at) = same {
        let before = a.events.remove(at).detail;
        for (n, known) in change.iter_mut().zip(js::pattern!(r"\d+").find_iter(&before)) {
            *n += known.as_str().parse::<usize>().unwrap_or(0);
        }
    }
    let [added, updated, removed] = change;
    a.event("growDocuments", &format!("+{added} ~{updated} -{removed}"));
}
/// Drafts that are gone are not tested either.
fn tidy(a: &mut Agent) {
    let Some(d) = &mut a.documents else { return };
    let Some(queue) = &mut d.queue else { return };
    queue.names.retain(|name| d.drafts.iter().any(|x| x.skill.name == *name));
    if queue.names.is_empty() {
        d.queue = None;
    }
}
pub fn configure(a: &mut Agent, remove: Option<&str>, every: Option<f64>) {
    let d = a.documents.get_or_insert_with(Documents::default);
    if let Some(every) = every {
        d.every = every;
        a.event("schedule", &js::text(&js::number(every)));
    }
    let (Some(remove), Some(d)) = (remove, &mut a.documents) else { return };
    d.sources.retain(|s| s.path != remove);
    let (root, sources) = (a.root.clone(), d.sources.clone());
    let covered = |file: &str| covers(&root, &sources, file);
    d.files.retain(|file, _| covered(file));
    d.drafts.retain(|x| x.skill.file.as_ref().is_some_and(|file| covered(file)));
    tidy(a);
    if learns(a) {
        drop_skills(a, |s| own(s) && !covered(s.file.as_deref().unwrap_or_default()));
    }
}
/// Remembers skills that the user took away, so the same text does not bring them back.
pub fn refuse(a: &mut Agent, skills: &[Skill]) {
    let mut taken: Vec<String> =
        skills.iter().filter(|s| s.origin == Origin::Resource).map(digest).collect();
    let Some(d) = a.documents.as_mut().filter(|_| !taken.is_empty()) else { return };
    taken.append(&mut d.dropped);
    let mut seen = HashSet::new();
    taken.retain(|text| seen.insert(text.clone()));
    taken.truncate(60);
    d.dropped = taken;
}
/// Adds drafts to the agent without a test, or drops them.
pub fn decide(a: &mut Agent, names: &[String], accept: bool) -> Res<()> {
    let chosen: Vec<Skill> =
        drafts(a).iter().map(|d| &d.skill).filter(|s| names.contains(&s.name)).cloned().collect();
    if chosen.is_empty() {
        return Err(fault!("draftMissing"));
    }
    if accept {
        let mut rev = None;
        for s in &chosen {
            apply(a, s, rev)?;
            rev = Some(a.rev);
        }
    } else {
        refuse(a, &chosen);
        a.event("discard", "resource");
    }
    if let Some(d) = &mut a.documents {
        d.drafts.retain(|x| !chosen.iter().any(|s| s.name == x.skill.name));
    }
    tidy(a);
    Ok(())
}
/// A skill is worth its place only when answers get better with it.
pub fn improves(test: &SkillTest) -> bool {
    test.with > test.without
}
/// What became of a skill after its test.
#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Became {
    Gone,
    Added,
    Same,
}
/// What a test means for a draft: the agent gets a skill that helps, without another question. `rev`
/// is the version that this run made already, so that one run is one step back for the user.
pub fn judge(a: &mut Agent, draft: &Skill, test: &SkillTest, rev: Option<f64>) -> Res<Became> {
    let text = digest(draft);
    // Its text changed during the test. The new text has a test of its own.
    let Some(at) = drafts(a).iter().position(|d| digest(&d.skill) == text) else {
        return Ok(Became::Gone);
    };
    let mut now_ = a.documents.as_mut().expect("it has drafts").drafts[at].clone();
    now_.problem = None;
    if improves(test) {
        let had = updates(a, &now_.skill.name);
        apply(a, &now_.skill, rev)?;
        if now_.skill.auto == Some(true) {
            tally(a, if had { [0, 1, 0] } else { [1, 0, 0] });
        }
        if let Some(d) = &mut a.documents {
            d.drafts.remove(at);
        }
        return Ok(Became::Added);
    }
    now_.test = Some(test.clone());
    let name = now_.skill.name.clone();
    if let Some(d) = &mut a.documents {
        d.drafts[at] = now_;
    }
    // The document no longer says what the old text says, and the new text does not help.
    let old = a.policy.skills().iter().position(|s| own(s) && s.name == name);
    if let Some(old) = old.filter(|_| learns(a)) {
        take_out(a, old, rev);
    }
    Ok(Became::Same)
}
fn take_out(a: &mut Agent, at: usize, rev: Option<f64>) -> Option<Skill> {
    if rev != Some(a.rev) {
        a.checkpoint();
    }
    let skill = a.policy.skills.as_mut().map(|skills| skills.remove(at));
    tally(a, [0, 0, 1]);
    skill
}
/// Stops a skill that the agent took by itself when its first test shows no gain. It goes back to
/// the drafts with its result, where the user can still add it. What the user added stays.
pub fn stop(a: &mut Agent, skill: &Skill, test: &SkillTest, rev: Option<f64>) -> bool {
    let text = digest(skill);
    let at = a.policy.skills().iter().position(|s| own(s) && digest(s) == text);
    let Some(at) = at.filter(|_| learns(a) && !improves(test)) else { return false };
    let Some(skill) = take_out(a, at, rev) else { return false };
    let mut all = drafts(a).to_vec();
    // A newer text of it can be waiting for its own test already.
    if !all.iter().any(|d| d.skill.name == skill.name) {
        all.insert(0, Draft { skill, test: Some(test.clone()), problem: None, tried: None });
        line_up(a, all);
    }
    true
}
/// What the agent has again after a step back is no draft any more.
pub fn settled(a: &mut Agent) {
    let has: HashSet<String> = a.policy.skills().iter().map(digest).collect();
    if let Some(d) = &mut a.documents {
        d.drafts.retain(|x| !has.contains(&digest(&x.skill)));
    }
}
fn read_for(a: &Agent, file: &str) -> Res<(String, String)> {
    read(&a.root, a.documents.as_ref().map(|d| &*d.sources).unwrap_or_default(), file)
}
fn file_hash(skill: &Skill) -> Option<&str> {
    skill.proof.as_ref().and_then(|p| p.file_hash.as_deref())
}
/// A draft that the user read is only good for the document as it was then.
pub fn unchanged(a: &Agent, skill: &Skill) -> Res<()> {
    let Some(file) = skill.file.as_deref().filter(|file| !file.is_empty()) else { return Ok(()) };
    match file_hash(skill) == Some(&hash(read_for(a, file)?.1)) {
        true => Ok(()),
        false => Err(fault!("documentChanged")),
    }
}
/// The skill as its document has it now. Another part of the file can have changed since.
fn current(a: &Agent, skill: &Skill) -> Res<Skill> {
    let mut skill = skill.clone();
    let Some(file) = skill.file.as_deref().filter(|file| !file.is_empty()) else {
        return Ok(skill);
    };
    let (file, raw) = read_for(a, file)?;
    let now = hash(&raw);
    if file_hash(&skill) == Some(&now) {
        return Ok(skill);
    }
    let (lines, _) = guidance(&file, &raw);
    let refs = skill.proof.as_ref().and_then(|p| p.refs.as_deref()).unwrap_or_default();
    let there = |r: &Reference| {
        let line = lines.iter().find(|l| l.applicability == r.line)?;
        Some(Reference { id: line.skill_id.clone(), line: r.line.clone() })
    };
    let refs: Vec<Reference> = refs.iter().filter_map(there).collect();
    if refs.is_empty() || refs.len() != skill.source_trajectories.len() {
        return Err(fault!("documentChanged"));
    }
    skill.source_trajectories = refs.iter().map(|r| r.id.clone()).collect();
    if let Some(proof) = &mut skill.proof {
        (proof.refs, proof.file_hash) = (Some(refs), Some(now));
    }
    Ok(skill)
}
/// Puts a draft into the profile. A run that made version `rev` already adds to that version.
pub fn apply(a: &mut Agent, draft: &Skill, rev: Option<f64>) -> Res<()> {
    let mut skill: Skill = schema::read("Skill", serde_json::to_value(current(a, draft)?)?)?;
    let previous = a.policy.skills().iter().find(|s| s.name == skill.name);
    if previous.is_none() && a.policy.skills().len() >= limit("maxSkills") {
        return Err(fault!("skillLimit", most = limit("maxSkills")));
    }
    if skill.auto == Some(true) && previous.and_then(|s| s.auto) != Some(true) && own_room(a) <= 0 {
        return Err(fault!("skillLimit", most = limit("maxOwnSkills")));
    }
    if previous.is_none() && compatible_room(a) <= 0 {
        return Err(fault!("skillCompatibility"));
    }
    if rev != Some(a.rev) {
        a.checkpoint();
    }
    if let Some(proof) = &mut skill.proof {
        (proof.applied_at, proof.applied_rev) = (Some(now()), Some(a.rev));
    }
    let (auto, name) = (skill.auto == Some(true), skill.name.clone());
    let skills = a.policy.skills.get_or_insert_with(Vec::new);
    skills.retain(|s| s.name != name);
    skills.push(skill);
    if !auto {
        a.event("skill", &name);
    }
    Ok(())
}
