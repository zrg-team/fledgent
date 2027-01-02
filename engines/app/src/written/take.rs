//! Gives a project what somebody has written in its files. What the files do not say stays: where a
//! rule comes from, how a skill was tested, and everything that belongs to this computer alone.
use crate::{
    contracts::limit,
    learning::documents::{compatible_room, refuse},
    paths::is_absolute,
    project::short,
    rules, schema,
    types::{
        now, Agent, AppPart, AppUse, ApprovedWork, Check, DocumentPlace, Documents, Note,
        NoteSource, Origin, Skill,
    },
};
use fledgent_files::{self as files, Problem, Texts, Why};
use fledgent_js as js;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;

/// The files that are new, by their paths. None is a skill whose file is gone.
pub type Changed = BTreeMap<String, Option<String>>;
/// Why a file is not taken over, and the line.
type Wrong = (Why, usize);

/// The first line that has this text.
fn line_of(text: &str, part: &str) -> usize {
    text.lines().position(|line| line.contains(part)).map_or(1, |at| at + 1)
}
/// Takes over every file that can be read, as one step that the user can take back. The others are
/// named, and the project keeps what it had from them.
/// With `shared`, the files do not have what Fledgent has learned by itself, and say nothing about it.
pub fn take(a: &mut Agent, changed: &Changed, shared: bool) -> Vec<Problem> {
    let (before, mut wrong) = (a.policy.clone(), vec![]);
    let mut taken = vec![];
    for (path, text) in changed {
        let was = a.clone();
        match one(a, path, text.as_deref(), shared) {
            Ok(()) => taken.push(path.as_str()),
            Err((why, line)) => {
                // Half of a file is worse than none of it.
                *a = was;
                wrong.push(Problem { file: path.clone(), line, why });
            }
        }
    }
    if a.policy != before {
        let next = std::mem::replace(&mut a.policy, before);
        a.checkpoint();
        a.policy = next;
    }
    if !taken.is_empty() {
        a.event("files", js::cut(&taken.join(", "), 400));
    }
    wrong
}
/// Gives a new project what Fledgent has learned in it before, see `keep_learned`. Nobody has written it
/// down themselves, so it can still be replaced by something better.
pub fn learned(a: &mut Agent, texts: &Texts) {
    for (path, text) in texts.iter().filter(|(path, _)| *path != "project.json") {
        // Fledgent has written these texts, so all of them can be read.
        let _ = one(a, path, Some(text), false);
    }
    a.policy.rules.iter_mut().for_each(|rule| rule.auto = Some(true));
    a.policy.skills.iter_mut().flatten().for_each(|skill| skill.auto = Some(true));
}
fn one(a: &mut Agent, path: &str, text: Option<&str>, shared: bool) -> Result<(), Wrong> {
    let Some(text) = text else {
        remove_skill(a, path);
        return Ok(());
    };
    let alone: Texts = [(path.to_owned(), text.to_owned())].into();
    let (mut own, problems) = files::Project::read(&alone);
    if let Some(p) = problems.into_iter().next() {
        return Err((p.why, p.line));
    }
    match path {
        "instructions.md" => instructions(a, own.instructions),
        "rules.md" => rules_of(a, text, own.rules, shared),
        "project.json" => about(a, text, &own.about),
        _ => match own.skills.pop() {
            Some(skill) => skill_of(a, path, text, skill),
            None => Err((Why::Name, 0)),
        },
    }
}
/// An older Fledgent saves a project without the fields that it does not know. They are still in
/// `project.json` then, and come back from there. Nobody has taken them away: this version leaves an empty
/// list for that, and every project that has chosen a type keeps one. True when something came back.
pub fn refill(a: &mut Agent, text: &str) -> bool {
    let alone: Texts = [("project.json".to_owned(), text.to_owned())].into();
    let (own, _) = files::Project::read(&alone);
    let had = (a.mode.is_some(), a.approved.is_some());
    if !had.0 {
        a.mode = own.about.get("mode").and_then(word);
    }
    if let (false, Some(all)) = (had.1, own.about.get("approved")) {
        if approved(a, all).is_none() {
            a.approved = None;
        }
    }
    had != (a.mode.is_some(), a.approved.is_some())
}
/// Any word, because a newer version can know more types. This one opens such a project as a generic one.
fn word(own: &Value) -> Option<String> {
    own.as_str().filter(|own| (1..=40).contains(&js::length(own))).map(str::to_owned)
}
fn instructions(a: &mut Agent, text: Option<String>) -> Result<(), Wrong> {
    if text.as_ref().is_some_and(|text| js::length(text) > limit("maxInstructions")) {
        return Err((Why::Long, 0));
    }
    a.policy.instructions = text;
    Ok(())
}
/// A rule that a person has changed is theirs from now on, so learning never replaces it.
fn rules_of(a: &mut Agent, text: &str, wanted: Vec<String>, shared: bool) -> Result<(), Wrong> {
    if let Some(long) = wanted.iter().find(|rule| js::length(rule) > 240) {
        // It can go on in the next line.
        let start: String = long.chars().take(30).collect();
        return Err((Why::Long, line_of(text, start.trim_end())));
    }
    let had = std::mem::take(&mut a.policy.rules);
    let note = |text: String| {
        let id = short(&format!("{}\n{}", a.id, text.to_lowercase()));
        // The file has a rule in one line, and the app can have it in two.
        let line = |rule: &Note| rule.text == text || files::line(&rule.text) == text;
        if let Some(same) = had.iter().find(|rule| line(rule)) {
            // Somebody has written it down themselves.
            return Note { auto: same.auto.filter(|_| !shared), ..same.clone() };
        }
        let (source, since) = (NoteSource::Resource, Some(now()));
        let resource = Some("rules.md".to_owned());
        Note { id, text, source, sessions: vec![], resource, at: since, auto: None, since }
    };
    let mut all: Vec<Note> = wanted.into_iter().map(note).collect();
    let learned = |rule: &&Note| shared && rule.auto == Some(true);
    let stays = had.iter().filter(learned).filter(|rule| !all.iter().any(|own| own.id == rule.id));
    all.extend(stays.cloned().collect::<Vec<_>>());
    let has = |id: &str| all.iter().any(|rule| rule.id == id);
    // What is back in the file counts again, and what is gone is not proposed once more.
    a.policy.blocked.retain(|id| !has(id));
    a.policy.blocked.extend(had.iter().filter(|rule| !has(&rule.id)).map(|rule| rule.id.clone()));
    a.pending.retain(|rule| !has(&rule.id));
    a.policy.rules = all;
    Ok(())
}
fn remove_skill(a: &mut Agent, path: &str) {
    let all = a.policy.skills.get_or_insert_with(Vec::new);
    let (gone, kept): (Vec<Skill>, Vec<Skill>) =
        std::mem::take(all).into_iter().partition(|skill| files::path_of(&skill.name) == path);
    *all = kept;
    refuse(a, &gone);
}
fn skill_of(a: &mut Agent, path: &str, text: &str, own: files::Skill) -> Result<(), Wrong> {
    let files::Skill { name, description, body } = own;
    if files::path_of(&name) != path {
        return Err((Why::Differs, line_of(text, &name)));
    }
    if js::length(&description) > 320 {
        return Err((Why::Long, line_of(text, "description")));
    }
    if js::length(&body) > 6100 {
        return Err((Why::Long, 0));
    }
    let known = a.policy.skills().iter().position(|skill| skill.name == name);
    if known.is_none() && (a.policy.skills().len() >= limit("maxSkills") || compatible_room(a) <= 0)
    {
        return Err((Why::Many, 0));
    }
    let all = a.policy.skills.get_or_insert_with(Vec::new);
    let Some(at) = known else {
        all.push(Skill {
            proof: None,
            name,
            description,
            body,
            source_trajectories: vec![],
            origin: Origin::Resource,
            auto: None,
            file: None,
            baseline: None,
            candidate: None,
            validation: None,
        });
        return Ok(());
    };
    let skill = &mut all[at];
    if files::bare(&skill.body) != body || skill.description != description {
        // Its results and its proof belong to the text that was tested.
        (skill.proof, skill.auto, skill.baseline) = (None, None, None);
        (skill.candidate, skill.validation) = (None, None);
        (skill.description, skill.body) = (description, body);
    }
    Ok(())
}
fn names(value: &Value) -> Option<Vec<String>> {
    value.as_array()?.iter().map(|own| own.as_str().map(str::to_owned)).collect()
}
fn about(a: &mut Agent, text: &str, all: &Map<String, Value>) -> Result<(), Wrong> {
    let wrong = |field: &str| (Why::Value, line_of(text, &format!("\"{field}\"")));
    if let Some(name) = all.get("name") {
        let name = name.as_str().filter(|name| schema::fits("slug", name));
        a.name = name.ok_or_else(|| wrong("name"))?.to_owned();
    }
    a.icon = match all.get("icon") {
        None => None,
        Some(icon) => Some(schema::check("AgentIcon", icon.clone()).map_err(|_| wrong("icon"))?),
    };
    a.mode = all.get("mode").map(|own| word(own).ok_or_else(|| wrong("mode"))).transpose()?;
    let none = json!([]);
    let list = |field: &str| all.get(field).unwrap_or(&none);
    checks(a, list("checks")).ok_or_else(|| wrong("checks"))?;
    apps(a, list("apps")).ok_or_else(|| wrong("apps"))?;
    documents(a, list("documents")).ok_or_else(|| wrong("documents"))?;
    approved(a, list("approved")).ok_or_else(|| wrong("approved"))
}
/// Which version of a picture, a video or a text counts. It allows nothing: the page shows a mark at a
/// file of this project that has this path, and whether it still has the same in it.
fn approved(a: &mut Agent, all: &Value) -> Option<()> {
    let had = a.approved.take().unwrap_or_default();
    let mut next: Vec<ApprovedWork> = vec![];
    for own in all.as_array()? {
        let (file, sha256) = (own["file"].as_str()?, own["sha256"].as_str()?);
        (!is_absolute(file) && file.split('/').all(|part| part != "..")).then_some(())?;
        if next.iter().any(|other| other.file == file) {
            continue;
        }
        // When this computer has seen the same file, it does not have to read it again.
        let known = had.iter().find(|x| x.file == file && x.sha256 == sha256).cloned();
        let new = || ApprovedWork { file: file.into(), sha256: sha256.into(), stamp: None };
        next.push(schema::read("ApprovedWork", json!(known.unwrap_or_else(new))).ok()?);
    }
    (next.len() <= limit("maxApproved")).then_some(())?;
    a.approved = Some(next).filter(|next| !next.is_empty());
    Some(())
}
/// Sessions are told to run these, so only commands that check a project are possible.
fn checks(a: &mut Agent, all: &Value) -> Option<()> {
    let wanted = names(all)?;
    let p = &mut a.policy;
    let had = std::mem::take(&mut p.checks);
    for command in &wanted {
        let command = rules::command(command)?;
        if p.checks.iter().any(|check| check.command == command) {
            continue;
        }
        let known = had.iter().chain(&p.automatic).chain(&a.scan.candidates);
        let known = known.into_iter().find(|check| check.command == command).cloned();
        let check = known.unwrap_or_else(|| Check {
            id: short(&format!("{}\n{command}", a.id)),
            command: command.to_owned(),
            passes: 0.0,
            fails: 0.0,
            sessions: vec![],
        });
        p.automatic.retain(|own| own.id != check.id);
        p.blocked.retain(|id| *id != check.id);
        p.checks.push(check);
    }
    let gone = had.iter().filter(|check| !wanted.contains(&check.command));
    p.blocked.extend(gone.map(|check| check.id.clone()));
    Some(())
}
/// An app that somebody else has set up. Its skills and tools are not on this computer because of it.
fn apps(a: &mut Agent, all: &Value) -> Option<()> {
    let had = a.policy.apps.take();
    let part = |name: String| AppPart { id: name.clone(), name, own: false };
    let mut next = vec![];
    for own in all.as_array()? {
        let (id, brief) = (own["id"].as_str()?, own["brief"].as_str()?);
        let (skills, tools) = (names(&own["skills"])?, names(&own["tools"])?);
        let of = |parts: &[AppPart]| parts.iter().map(|part| part.name.clone()).collect::<Vec<_>>();
        let known = had.iter().flatten().find(|app| app.id == id).cloned();
        let mut app = known.unwrap_or_else(|| AppUse {
            id: id.to_owned(),
            at: now(),
            brief: String::new(),
            skills: vec![],
            tools: vec![],
            missed: vec![],
        });
        brief.clone_into(&mut app.brief);
        if of(&app.skills) != skills {
            app.skills = skills.into_iter().map(part).collect();
        }
        if of(&app.tools) != tools {
            app.tools = tools.into_iter().map(part).collect();
        }
        next.push(schema::read("AppUse", json!(app)).ok()?);
    }
    (next.len() <= limit("maxApps")).then_some(())?;
    a.policy.apps = Some(next).filter(|next| had.is_some() || !next.is_empty());
    Some(())
}
/// Places inside the project. Those elsewhere are known to this computer alone and stay.
fn documents(a: &mut Agent, all: &Value) -> Option<()> {
    let mut next = vec![];
    for own in all.as_array()? {
        let (path, folder) = (own["path"].as_str()?, own["folder"].as_bool()?);
        let inside = !is_absolute(path) && !path.starts_with(['/', '\\', '~']);
        let plain = path.split(['/', '\\']).all(|part| part != ".." && !part.contains(':'));
        (inside && plain && !path.trim().is_empty() && js::length(path) <= 512).then_some(())?;
        next.push(DocumentPlace { path: path.to_owned(), folder });
    }
    if a.documents.is_none() && next.is_empty() {
        return Some(());
    }
    let d = a.documents.get_or_insert_with(Documents::default);
    let same = |x: &DocumentPlace, y: &DocumentPlace| (&x.path, x.folder) == (&y.path, y.folder);
    let shared = || d.sources.iter().filter(|own| !is_absolute(&own.path));
    if shared().count() == next.len() && shared().zip(&next).all(|(x, y)| same(x, y)) {
        return Some(());
    }
    next.extend(d.sources.iter().filter(|own| is_absolute(&own.path)).cloned());
    (next.len() <= limit("maxSources")).then_some(())?;
    d.sources = next;
    Some(())
}
