//! The skills an agent has: what they cost, how good they are and whether anybody uses them.
use crate::{
    check::{self, Check, State},
    clients::own,
    fault::{Fault, Result},
    folder::{self, Header, Known, Skill},
    places::{self, Homes, Place, Scope},
    store::{now, Scan, Store},
    trash::{self, Removed},
    uses::Use,
};
use fledgent_clients::Client;
use fledgent_scan::{
    scope::{self, Scope as Folder},
    session::short,
};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

const DAY: i64 = 86_400_000;
/// Installed for so long without a use, or not used for so long.
const NEW: i64 = 14 * DAY;
const STALE: i64 = 60 * DAY;

#[derive(Deserialize, Default)]
pub struct Agent {
    #[serde(default)]
    pub id: String,
    pub root: String,
    /// Folders with a profile that Fledgent keeps among the skills of a client.
    #[serde(default)]
    pub own: Vec<String>,
    /// Skills that Fledgent made. They live in the agent, not in a folder.
    #[serde(default)]
    pub learned: Vec<Learned>,
}
#[derive(Deserialize, Default)]
pub struct Learned {
    pub name: String,
    pub description: String,
    pub body: String,
    #[serde(default)]
    pub at: i64,
    /// Its text is part of every session, so it has no use of its own to count.
    #[serde(default)]
    pub always: bool,
    #[serde(default)]
    pub count: usize,
    #[serde(default)]
    pub last: i64,
    /// Share of held-out requests answered well without and with it.
    pub before: Option<f64>,
    pub after: Option<f64>,
}
#[derive(Serialize, Default, Clone)]
pub struct Used {
    pub here: usize,
    pub all: usize,
    pub last: i64,
    pub seen: i64,
    pub clients: BTreeMap<String, usize>,
}
#[derive(Serialize)]
pub struct Installed {
    pub id: String,
    pub name: String,
    pub description: String,
    pub scope: &'static str,
    pub clients: Vec<Client>,
    pub places: Vec<String>,
    pub linked: bool,
    pub tokens: usize,
    pub body: usize,
    pub lines: usize,
    pub files: usize,
    pub scripts: usize,
    pub checks: Vec<Check>,
    pub score: u32,
    pub grade: char,
    pub installed: i64,
    pub manual: bool,
    /// Every session can read it as a text, because nothing in it is only for its client.
    pub plain: bool,
    #[serde(rename = "use", skip_serializing_if = "Option::is_none")]
    pub used: Option<Used>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub test: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<Value>,
    pub advice: &'static str,
    pub kept: bool,
    #[serde(skip)]
    pub paths: Vec<PathBuf>,
    #[serde(skip)]
    header: Header,
    /// Changes with any file, so that an old test result is never shown for new text.
    #[serde(skip)]
    hash: String,
}
#[derive(Serialize)]
pub struct Kit {
    pub at: i64,
    pub days: i64,
    pub skills: Vec<Installed>,
    pub removed: Vec<Removed>,
}

impl Installed {
    /// What a client calls it. That can be another name than the one of its folder.
    pub fn called(&self) -> &str {
        self.header.name.as_deref().unwrap_or(&self.name)
    }
    fn from(name: String, s: Skill) -> Self {
        Installed {
            id: String::new(),
            name,
            description: s.header.description.clone(),
            scope: "learned",
            clients: Client::ALL.to_vec(),
            places: vec![],
            linked: false,
            tokens: s.tokens,
            body: s.body,
            lines: s.lines,
            files: s.files,
            scripts: s.scripts,
            checks: s.checks,
            score: s.score,
            grade: s.grade,
            installed: s.installed,
            manual: s.header.manual,
            plain: !s.header.own,
            used: None,
            test: None,
            origin: None,
            advice: "unknown",
            kept: false,
            paths: vec![],
            header: s.header,
            hash: s.hash,
        }
    }
}
pub struct Found {
    pub path: PathBuf,
    pub label: String,
    pub clients: Vec<Client>,
    linked: bool,
    pub skill: Skill,
}
/// Skill folders of one place. Tool folders and synced copies are not the user's to manage.
pub fn look(place: &Place, profiles: &[String], known: &Known) -> Vec<Found> {
    let Ok(list) = fs::read_dir(&place.dir) else { return vec![] };
    let names: Vec<_> = list
        .flatten()
        .map(|d| d.file_name().to_string_lossy().into_owned())
        .filter(|n| !n.starts_with('.') && n != "synced")
        .collect();
    let ours = place.scope == Scope::Repo && own(place.clients[0]).takes_profile();
    names
        .into_par_iter()
        .filter(|n| !(ours && profiles.contains(n)))
        .filter_map(|name| {
            let path = place.dir.join(&name);
            let linked = fs::symlink_metadata(&path).ok()?.file_type().is_symlink()
                || fs::canonicalize(&path).ok()? != fs::canonicalize(&place.dir).ok()?.join(&name);
            let skill = folder::read(&path, known)?;
            let label = format!("{}/{name}", place.label);
            Some(Found { path, label, clients: place.clients.clone(), linked, skill })
        })
        .collect()
}
pub fn skill_id(scope: &str, base: &str, name: &str) -> String {
    short(&format!("{scope}\n{base}\n{name}"))
}
/// One entry for each name in a scope. Clients often have their own copy of the same skill.
fn group(
    scope: Scope,
    base: &str,
    places: &[Place],
    profiles: &[String],
    known: &Known,
) -> Vec<Installed> {
    let mut names: BTreeMap<String, Vec<Found>> = BTreeMap::new();
    for place in places {
        for f in look(place, profiles, known) {
            names.entry(f.skill.folder.clone()).or_default().push(f);
        }
    }
    let one = |(name, mut found): (String, Vec<Found>)| {
        // The real folder is described, not the link to it.
        found.sort_by_key(|f| f.linked);
        let differs = found.iter().any(|f| f.skill.same != found[0].skill.same);
        let reads = |c: &Client| found.iter().any(|f| f.clients.contains(c));
        let clients = Client::ALL.iter().copied().filter(reads).collect();
        let (paths, places) = found.iter().map(|f| (f.path.clone(), f.label.clone())).unzip();
        let mut skill = found[0].skill.clone();
        if found.len() > 1 {
            let state = if differs { State::Warn } else { State::Pass };
            skill.checks.push(Check::new("copies", state));
            (skill.score, skill.grade) = check::grade(&skill.checks);
        }
        Installed {
            id: skill_id(scope.name(), base, &name),
            scope: scope.name(),
            clients,
            places,
            linked: found.iter().any(|f| f.linked),
            paths,
            installed: found.iter().map(|f| f.skill.installed).max().unwrap_or(0),
            ..Installed::from(name, skill)
        }
    };
    names.into_iter().map(one).collect()
}
fn list_with(agent: &Agent, homes: &Homes, known: &Known) -> Vec<Installed> {
    let repo = places::repo(Path::new(&agent.root));
    let mut out = group(Scope::Repo, &agent.root, &repo, &agent.own, known);
    out.extend(group(Scope::User, &homes.home, &places::user(homes), &[], known));
    out
}
/// Reads every folder again. Used before something is changed.
pub fn list(agent: &Agent, homes: &Homes) -> Vec<Installed> {
    list_with(agent, homes, &Known::default())
}

/// Half of the grade comes from a test, when there is one. A skill that does not help more
/// than having none can not get a good grade, however tidy it is. A test that was perfect
/// without the skill can not show that, so it does not count against it.
fn tested(skill: &mut Installed, test: &Value) {
    let n = |key: &str| test.get(key).and_then(Value::as_f64);
    let (Some(with), Some(_)) = (n("with"), n("without")) else { return };
    let quality = match n("trigger") {
        Some(t) => 0.7 * with + 0.3 * t,
        None => with,
    };
    let score = (skill.score as f64 * 0.5 + quality * 50.0).round() as u32;
    let score = if !helps(Some(test)) { score.min(64) } else { score };
    if skill.grade != 'F' {
        skill.grade = check::letter(score);
    }
    skill.score = score;
}
fn helps(test: Option<&Value>) -> bool {
    let n = |key: &str| test?.get(key)?.as_f64();
    match (n("with"), n("without")) {
        // Both perfect means that the tasks were too easy to tell.
        (Some(a), Some(b)) => a > b || (a >= 1.0 && b >= 1.0),
        _ => true,
    }
}
fn advise(s: &Installed, scan: &Scan, now: i64) -> &'static str {
    let low = matches!(s.grade, 'D' | 'F') || !helps(s.test.as_ref());
    let broken = s.header.problem.is_some();
    if s.kept {
        return "keep";
    }
    let used = s.used.clone().unwrap_or_default();
    if used.all > 0 {
        return match (now - used.last.max(used.seen) > STALE, low, used.here) {
            (true, ..) => "stale",
            (_, true, _) => "weak",
            (_, _, 0) => "elsewhere",
            _ => "keep",
        };
    }
    if broken {
        return "broken";
    }
    // Logs of a client that never ran here say nothing about its skills.
    let since = |c: &Client| scan.logs.get(c.name()).filter(|k| k.count > 0).map(|k| k.oldest);
    let oldest = s.clients.iter().filter_map(since).min();
    let watched = oldest.is_some_and(|at| now - at >= NEW);
    let touched = now - used.seen < NEW;
    match (watched, now - s.installed < NEW) {
        (true, false) if !touched => "unused",
        _ if low => "weak",
        (true, false) => "keep",
        (true, true) => "new",
        (false, _) => "unknown",
    }
}

/// Counts sessions, not calls: a long session can load a skill many times.
fn count(list: &[(String, Use)], user: bool, inside: &mut impl FnMut(&str) -> bool) -> Used {
    let (mut here, mut all) = (HashSet::new(), HashSet::new());
    let mut clients: BTreeMap<String, HashSet<&str>> = BTreeMap::new();
    let mut out = Used::default();
    for (client, u) in list {
        let ours = inside(&u.dir);
        // Another folder can have a skill of its own with this name.
        if !ours && !user {
            continue;
        }
        if !u.used {
            out.seen = out.seen.max(u.at);
            continue;
        }
        out.last = out.last.max(u.at);
        all.insert(u.session.as_str());
        if ours {
            here.insert(u.session.as_str());
            clients.entry(client.clone()).or_default().insert(&u.session);
        }
    }
    out.here = here.len();
    out.all = all.len();
    out.clients = clients.into_iter().map(|(c, s)| (c, s.len())).collect();
    out
}
fn learned(agent: &Agent, l: &Learned) -> Installed {
    let head = format!(
        "---\nname: {}\ndescription: {}\n---\n{}",
        l.name,
        Value::from(l.description.as_str()),
        l.body
    );
    let file = folder::File { path: "SKILL.md".into(), size: head.len() as u64, data: head.into() };
    let mut skill = folder::measure(&l.name, &[file]).expect("the file is there");
    // Its description is written for people. The client gets the body or a note in the profile.
    skill.checks.retain(|c| !matches!(&*c.id, "trigger" | "about" | "content"));
    (skill.score, skill.grade) = check::grade(&skill.checks);
    let test = l.before.zip(l.after).map(|(before, after)| {
        // It was compared on requests of past sessions, which is no test by one client.
        serde_json::json!({"at": l.at, "tasks": 0, "with": after, "without": before, "note": ""})
    });
    let used = Used { here: l.count, all: l.count, last: l.last, ..Default::default() };
    Installed {
        id: skill_id("learned", &agent.root, &l.name),
        description: l.description.clone(),
        installed: l.at,
        used: (!l.always).then_some(used),
        test,
        ..Installed::from(l.name.clone(), skill)
    }
}
pub fn build(agents: &[Agent], homes: &Homes, store: &Store) -> Result<HashMap<String, Kit>> {
    let scan = store.scan()?;
    let uses = store.uses()?;
    let known = Known(store.folders()?, Default::default());
    let now = now();
    let mut out = HashMap::new();
    for agent in agents {
        let folder = Folder::new(&agent.root, &[], &homes.home).ok();
        let mut seen: HashMap<String, bool> = HashMap::new();
        let mut inside = |dir: &str| {
            *seen.entry(dir.to_owned()).or_insert_with(|| {
                let place = folder.as_ref().map(|f| f.place(Path::new(dir)));
                !dir.is_empty() && place == Some(scope::Place::Inside)
            })
        };
        let mut skills = list_with(agent, homes, &known);
        for s in &mut skills {
            s.kept = store.kept(&s.id);
            s.origin = s.paths.iter().find_map(|p| store.origin(p));
            s.test = store.test(&s.hash);
            if let Some(test) = s.test.clone() {
                tested(s, &test);
            }
            if scan.at > 0 {
                let list = uses.get(&s.name).map_or(&[][..], |l| l);
                s.used = Some(count(list, s.scope == "user", &mut inside));
            }
            s.advice = advise(s, &scan, now);
        }
        for l in &agent.learned {
            let mut s = learned(agent, l);
            s.kept = store.kept(&s.id);
            // A test by a client says more than the score the skill was approved with.
            if let Some(test) = store.test(&s.hash) {
                tested(&mut s, &test);
                s.test = Some(test);
            }
            let old = now - s.installed.max(l.last) > if l.count > 0 { STALE } else { NEW };
            s.advice = match (s.kept, helps(s.test.as_ref())) {
                (true, _) => "keep",
                (_, false) => "weak",
                _ if l.always => "keep",
                _ if old && l.at > 0 => {
                    if l.count > 0 {
                        "stale"
                    } else {
                        "unused"
                    }
                }
                _ if l.count == 0 => "new",
                _ => "keep",
            };
            skills.push(s);
        }
        let oldest = scan.logs.values().filter(|k| k.count > 0).map(|k| k.oldest).min();
        let days = oldest.map_or(0, |at| (now - at).max(0) / DAY);
        let removed = trash::list(store, &agent.root);
        out.insert(agent.id.clone(), Kit { at: scan.at, days, skills, removed });
    }
    store.save_folders(&known.1.into_inner().unwrap_or_default())?;
    Ok(out)
}

/// One skill of an agent with its text, for a Freehand session or a test.
#[derive(Serialize)]
pub struct Opened {
    pub id: String,
    pub name: String,
    pub description: String,
    pub text: String,
    /// Where its other files are.
    pub dir: String,
    pub hash: String,
    pub files: usize,
}
pub fn open(agent: &Agent, homes: &Homes, name: &str) -> Result<Opened> {
    let all = list(agent, homes);
    let found = all.into_iter().find(|s| s.id == name || s.name == name);
    let Some(s) = found else {
        // A learned skill has no folder. Its text came with the request.
        let is = |l: &&Learned| l.name == name || skill_id("learned", &agent.root, &l.name) == name;
        let l = agent.learned.iter().find(is).ok_or(Fault::new("skillNotFound"))?;
        let s = learned(agent, l);
        return Ok(Opened {
            id: s.id,
            name: s.name,
            description: s.description,
            text: l.body.clone(),
            dir: String::new(),
            hash: s.hash,
            files: s.files,
        });
    };
    let dir = s.paths[0].clone();
    let text = fs::read_to_string(dir.join("SKILL.md")).map_err(crate::fault::disk)?;
    Ok(Opened {
        id: s.id,
        name: s.name,
        description: s.description,
        text: folder::body(&text).to_owned(),
        dir: dir.to_string_lossy().into_owned(),
        hash: s.hash,
        files: s.files,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Kept, Log};
    use crate::testing::{write_skill, Temp};

    fn use_of(skill: &str, dir: &Path, session: &str, at: i64, used: bool) -> Use {
        Use {
            skill: skill.into(),
            dir: dir.to_string_lossy().into(),
            session: session.into(),
            at,
            used,
        }
    }
    #[test]
    fn copies_of_one_skill_are_one_entry() {
        let t = Temp::new("copies");
        let (root, homes) = t.repo();
        write_skill(&root.join(".claude/skills/ui"), "ui", "");
        write_skill(&root.join(".agents/skills/ui"), "ui", "");
        write_skill(&root.join(".agents/skills/demo"), "demo", "");
        let agent = Agent {
            root: root.to_string_lossy().into(),
            own: vec!["demo".into()],
            ..Default::default()
        };
        let all = list(&agent, &homes);
        assert_eq!(all.len(), 1, "the profile of Fledgent is not a skill");
        assert_eq!(all[0].clients, [Client::Claude, Client::Codex, Client::Opencode]);
        assert_eq!(all[0].places, [".claude/skills/ui", ".agents/skills/ui"]);
        assert!(all[0].checks.iter().any(|c| c.id == "copies" && c.state == State::Pass));
        write_skill(&root.join(".agents/skills/ui"), "ui", "Another step.");
        let all = list(&agent, &homes);
        assert!(all[0].checks.iter().any(|c| c.id == "copies" && c.state == State::Warn));
    }
    #[test]
    fn advice_follows_the_evidence() {
        let t = Temp::new("advice");
        let (root, homes) = t.repo();
        for name in ["used", "never", "old", "touched", "kept"] {
            write_skill(&root.join(".claude/skills").join(name), name, "");
        }
        write_skill(&homes.of(Client::Claude).join("skills/mine"), "mine", "");
        let mut store = Store::memory(&t.0);
        let agent =
            Agent { id: "a".into(), root: root.to_string_lossy().into(), ..Default::default() };
        let advice = |store: &Store, later: i64| {
            let kit =
                build(std::slice::from_ref(&agent), &homes, store).unwrap().remove("a").unwrap();
            let scan = store.scan().unwrap();
            let list = kit.skills.iter().map(|s| (s.name.clone(), advise(s, &scan, now() + later)));
            list.collect::<HashMap<_, _>>()
        };
        assert!(advice(&store, 0).values().all(|a| *a == "unknown"));
        let at = now();
        let elsewhere = t.0.join("elsewhere");
        fs::create_dir_all(&elsewhere).unwrap();
        let uses = vec![
            use_of("used", &root, "1", at + 20 * DAY, true),
            use_of("used", &elsewhere, "2", at + 20 * DAY, true),
            use_of("old", &root, "1", at - 90 * DAY, true),
            use_of("touched", &root, "1", at + 19 * DAY, false),
            use_of("mine", &elsewhere, "2", at + 20 * DAY, true),
        ];
        let kept = Kept { count: 2, oldest: at - 90 * DAY };
        let scan = Scan { at, logs: [("claude".to_owned(), kept)].into() };
        store
            .save(
                &[Log { client: Client::Claude, key: "k".into(), stamp: "s".into(), uses }],
                &scan,
            )
            .unwrap();
        assert_eq!(advice(&store, 0)["never"], "new");
        let kit = build(std::slice::from_ref(&agent), &homes, &store).unwrap().remove("a").unwrap();
        let one = |name: &str| kit.skills.iter().find(|s| s.name == name).unwrap();
        store.keep(&one("kept").id, true).unwrap();
        // The same name in another folder is another skill, unless it belongs to the user.
        assert_eq!(
            (one("used").used.as_ref().unwrap().all, one("mine").used.as_ref().unwrap().all),
            (1, 1)
        );
        let later = advice(&store, 20 * DAY);
        let want = [
            ("used", "keep"),
            ("never", "unused"),
            ("old", "stale"),
            ("touched", "keep"),
            ("kept", "keep"),
            ("mine", "elsewhere"),
        ];
        for (name, advice) in want {
            assert_eq!(later[name], advice, "{name}");
        }
    }
    #[test]
    fn a_learned_skill_can_be_tested_too() {
        let t = Temp::new("learned");
        let (root, homes) = t.repo();
        let store = Store::memory(&t.0);
        let mut agent =
            Agent { id: "a".into(), root: root.to_string_lossy().into(), ..Default::default() };
        agent.learned = vec![Learned {
            name: "doc-checks".into(),
            description: "Checks".into(),
            body: "## Checks\n- Run the tests before you merge.".into(),
            ..Default::default()
        }];
        let shown = |agent: &Agent| {
            let kit = build(std::slice::from_ref(agent), &homes, &store).unwrap().remove("a");
            kit.unwrap().skills.remove(0)
        };
        let before = shown(&agent);
        assert!(before.test.is_none());
        let opened = open(&agent, &homes, &before.id).unwrap();
        assert_eq!(opened.text, agent.learned[0].body);
        assert_eq!(open(&agent, &homes, "doc-checks").unwrap().id, before.id);
        let result = serde_json::json!({"tasks": 3, "with": 0.5, "without": 0.5});
        store.save_test(&opened.hash, &result).unwrap();
        let after = shown(&agent);
        assert_eq!(after.test, Some(result));
        assert!(after.score < before.score && after.advice == "weak");
        // Other text is another skill, so the result no longer applies.
        agent.learned[0].body.push_str(" Always.");
        assert!(shown(&agent).test.is_none());
    }
    #[test]
    fn unchanged_folders_are_not_read_again() {
        let t = Temp::new("known");
        let dir = t.0.join("ui");
        write_skill(&dir, "ui", "");
        let first = Known::default();
        let hash = folder::read(&dir, &first).unwrap().hash;
        let again = Known(first.1.into_inner().unwrap().into_iter().collect(), Default::default());
        assert_eq!(folder::read(&dir, &again).unwrap().hash, hash);
        assert!(again.1.lock().unwrap().is_empty());
        write_skill(&dir, "ui", "Changed.");
        assert_ne!(folder::read(&dir, &again).unwrap().hash, hash);
        assert_eq!(again.1.lock().unwrap().len(), 1);
    }
    #[test]
    fn a_test_moves_the_grade() {
        let t = Temp::new("tested");
        write_skill(&t.0.join("ui"), "ui", "");
        let base = || {
            let skill = folder::read(&t.0.join("ui"), &Known::default()).unwrap();
            Installed::from("ui".into(), skill)
        };
        assert_eq!(base().grade, 'A');
        let grade = |with: f64, without: f64| {
            let mut s = base();
            tested(&mut s, &serde_json::json!({"with": with, "without": without, "trigger": 1.0}));
            s.grade
        };
        assert_eq!((grade(1.0, 0.4), grade(0.5, 0.5), grade(0.0, 0.5)), ('A', 'D', 'D'));
        assert_eq!(grade(1.0, 1.0), 'A', "too easy to tell");
        assert!(!helps(Some(&serde_json::json!({"with": 0.5, "without": 0.5}))));
        assert!(helps(Some(&serde_json::json!({"with": 1.0, "without": 1.0}))));
    }
}
