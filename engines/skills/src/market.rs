//! The skill market: what people install, what is growing and what fits this repo.
use crate::{
    check::{Check, State},
    fault::{Fault, Result},
    kit::{self, Agent},
    package::{self, From, Package},
    places::Homes,
    stack::{self, Part},
    store::Store,
    topic::{category, topic, words, TOPICS},
    web::{escape, many, Got, Miss, Want, Web},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashSet, path::Path};

const HOUR: i64 = 3_600_000;
/// Pages of 200 skills each, the most installed ones first.
const PAGES: usize = 5;
const REVIEWED: usize = 3;
/// Growth from fewer installs than this says little.
const ENOUGH: u64 = 300;

#[derive(Deserialize)]
pub struct Ask {
    pub view: String,
    pub topic: Option<String>,
    #[serde(default)]
    pub query: String,
    pub count: usize,
    #[serde(default)]
    pub fresh: bool,
    /// Answer with what is at hand. The registries can take ten seconds for a page.
    #[serde(default)]
    pub first: bool,
}
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Note {
    pub registry: String,
    pub id: String,
    pub description: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub license: Option<String>,
    pub grade: char,
    pub score: u32,
    pub tokens: usize,
    pub body: usize,
    pub files: usize,
    pub scripts: usize,
}
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    registry: &'static str,
    id: String,
    name: String,
    source: String,
    topic: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    installs: Option<u64>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    weekly: Vec<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    growth: Option<f64>,
    official: bool,
    verified: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    rating: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ratings: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    fits: Option<&'static str>,
    installed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    note: Option<Note>,
}
#[derive(Serialize)]
struct Share {
    topic: &'static str,
    skills: usize,
    installs: u64,
    weekly: Vec<u64>,
}
#[derive(Serialize)]
pub struct Market {
    at: i64,
    items: Vec<Item>,
    found: usize,
    more: bool,
    /// Another question without `first` gives newer or more skills.
    partial: bool,
    missing: Vec<&'static str>,
    listed: u64,
    compared: usize,
    topics: Vec<Share>,
    stack: Vec<&'static str>,
}

#[derive(Deserialize)]
struct Page {
    skills: Vec<Row>,
    #[serde(default)]
    total: u64,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Row {
    source: String,
    skill_id: String,
    name: String,
    #[serde(default)]
    installs: u64,
    /// The newest week first.
    #[serde(default)]
    weekly_installs: Vec<u64>,
    #[serde(default)]
    is_official: bool,
}
impl Row {
    fn item(self) -> Item {
        let mut weekly = self.weekly_installs;
        let growth = match weekly[..] {
            [new, old, ..] if old >= ENOUGH => Some(new as f64 / old as f64 - 1.0),
            _ => None,
        };
        weekly.reverse();
        Item {
            registry: "skills.sh",
            id: format!("{}/{}", self.source, self.skill_id),
            topic: topic(&format!("{} {}", self.skill_id, self.name), &self.source),
            name: self.name,
            source: self.source,
            installs: Some(self.installs),
            weekly,
            growth,
            official: self.is_official,
            ..Default::default()
        }
    }
}
#[derive(Deserialize)]
struct Reviewed {
    items: Vec<Entry>,
}
#[derive(Deserialize)]
struct Entry {
    slug: String,
    title: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    verified: bool,
    #[serde(default)]
    category: Option<String>,
    #[serde(default)]
    avg_rating: Option<f64>,
    #[serde(default)]
    rating_count: Option<u64>,
}
impl Entry {
    fn item(self) -> Item {
        let source = self.slug.split('/').next().unwrap_or_default().to_owned();
        let known = self.category.as_deref().and_then(category);
        Item {
            registry: "skillmd",
            topic: known.unwrap_or_else(|| topic(&self.slug, "")),
            id: self.slug,
            name: self.title,
            source,
            description: self.description.filter(|d| !d.is_empty()),
            verified: self.verified,
            rating: self.avg_rating.filter(|r| *r > 0.0),
            ratings: self.rating_count.filter(|n| *n > 0),
            ..Default::default()
        }
    }
}

struct Lists {
    items: Vec<Item>,
    listed: u64,
    at: i64,
    partial: bool,
    missing: Vec<&'static str>,
}
/// Reads the pages that arrived. A site counts as missing when a page did not, or is old.
fn collect<T: for<'a> Deserialize<'a>>(
    got: Vec<std::result::Result<Got, Miss>>,
    at: &mut i64,
) -> (Vec<T>, bool) {
    let mut whole = true;
    let mut out = Vec::new();
    for g in got {
        let page = g.ok().and_then(|g| {
            whole &= !g.old;
            *at = (*at).min(g.at);
            serde_json::from_str(&g.text).ok()
        });
        match page {
            Some(p) => out.push(p),
            None => whole = false,
        }
    }
    (out, whole)
}
#[derive(Clone, Copy, PartialEq)]
enum Speed {
    /// Saved copies of any age, or one page when there are none.
    First,
    Normal,
    Fresh,
}
fn load(
    store: &Store,
    web: &Web,
    mut wants: Vec<Want>,
    speed: Speed,
) -> (Vec<std::result::Result<Got, Miss>>, bool) {
    if speed != Speed::First {
        return (web.all(store, &wants, speed == Speed::Fresh), false);
    }
    let now = crate::store::now();
    let ages: Vec<_> = wants.iter().map(|w| store.web(&w.key).map(|s| now - s.0)).collect();
    let partial = wants.iter().zip(&ages).any(|(w, age)| age.is_none_or(|a| a >= w.age));
    if ages.iter().any(Option::is_some) {
        let mut saved = ages.iter().map(Option::is_some);
        wants.retain(|_| saved.next() == Some(true));
        wants.iter_mut().for_each(|w| w.age = i64::MAX);
    } else {
        wants.truncate(1);
    }
    (web.all(store, &wants, false), partial)
}
fn top(store: &Store, web: &Web, speed: Speed) -> Lists {
    let page = |n| Want {
        key: format!("top/{n}"),
        url: format!("{}/skills/all-time/{n}", web.skills),
        age: 6 * HOUR,
    };
    let (got, partial) = load(store, web, (0..PAGES).map(page).collect(), speed);
    let mut at = i64::MAX;
    let (pages, whole) = collect::<Page>(got, &mut at);
    let listed = pages.iter().map(|p| p.total).max().unwrap_or(0);
    let mut seen = HashSet::new();
    let rows = pages.into_iter().flat_map(|p| p.skills).map(Row::item);
    let items = rows.filter(|i| seen.insert(i.id.clone())).collect();
    Lists { items, listed, at, partial, missing: if whole { vec![] } else { vec!["skills.sh"] } }
}
fn reviewed(store: &Store, web: &Web, speed: Speed) -> Lists {
    let page = |n| Want {
        key: format!("reviewed/{n}"),
        url: format!("{}/v1/skills?limit=100&offset={}", web.skillmd, n * 100),
        age: 24 * HOUR,
    };
    let (got, partial) = load(store, web, (0..REVIEWED).map(page).collect(), speed);
    let mut at = i64::MAX;
    let (pages, whole) = collect::<Reviewed>(got, &mut at);
    let mut items: Vec<_> = pages.into_iter().flat_map(|p| p.items).map(Entry::item).collect();
    items.sort_by_key(|i| !i.verified);
    let missing = if whole { vec![] } else { vec!["skillmd"] };
    Lists { items, listed: 0, at, partial, missing }
}
fn search(store: &Store, web: &Web, query: &str, fresh: bool) -> Lists {
    let q = escape(query);
    let want = |site: &str, url| Want { key: format!("search/{site}/{query}"), url, age: 6 * HOUR };
    let wants = [
        want("skills.sh", format!("{}/search?q={q}&limit=100", web.skills)),
        want("skillmd", format!("{}/v1/search?q={q}&limit=50", web.skillmd)),
    ];
    let mut got = web.all(store, &wants, fresh);
    let mut at = i64::MAX;
    let (second, first) = (got.pop(), got.pop());
    let (pages, one) = collect::<Page>(first.into_iter().collect(), &mut at);
    let (more, two) = collect::<Reviewed>(second.into_iter().collect(), &mut at);
    let mut items: Vec<_> = pages.into_iter().flat_map(|p| p.skills).map(Row::item).collect();
    // The same skill is often in both. The one with installs says more.
    let same: HashSet<_> = items
        .iter()
        .map(|i| (i.name.clone(), i.source.split('/').next().map(str::to_owned)))
        .collect();
    let other = more.into_iter().flat_map(|p| p.items).map(Entry::item);
    items.extend(other.filter(|i| !same.contains(&(i.name.clone(), Some(i.source.clone())))));
    let missing = [(one, "skills.sh"), (two, "skillmd")];
    let missing = missing.into_iter().filter(|(ok, _)| !ok).map(|(_, site)| site).collect();
    Lists { items, listed: 0, at, partial: false, missing }
}
fn shares(items: &[Item]) -> Vec<Share> {
    let mut out: Vec<Share> = TOPICS
        .iter()
        .map(|topic| {
            let mut s = Share { topic, skills: 0, installs: 0, weekly: vec![0; 8] };
            for i in items.iter().filter(|i| i.topic == *topic) {
                s.skills += 1;
                s.installs += i.installs.unwrap_or(0);
                // Aligned at the newest week, which is the last one.
                for (n, w) in i.weekly.iter().rev().take(8).enumerate() {
                    s.weekly[7 - n] += w;
                }
            }
            s
        })
        .filter(|s| s.skills > 0)
        .collect();
    out.sort_by_key(|s| (s.topic == "other", std::cmp::Reverse(s.weekly[7])));
    out
}
fn note_key(registry: &str, id: &str) -> String {
    format!("note/{registry}/{id}")
}
pub fn ask(
    store: &Store,
    web: &Web,
    homes: &Homes,
    agent: Option<&Agent>,
    ask: &Ask,
) -> Result<Market> {
    let stack: Vec<Part> = agent.map_or(vec![], |a| stack::detect(Path::new(&a.root)));
    let names: HashSet<String> =
        agent.map_or(vec![], |a| kit::list(a, homes)).into_iter().map(|s| s.name).collect();
    let speed = match (ask.first, ask.fresh) {
        (true, _) => Speed::First,
        (_, true) => Speed::Fresh,
        _ => Speed::Normal,
    };
    let searching = !ask.query.is_empty();
    let base = top(store, web, if searching && ask.fresh { Speed::Normal } else { speed });
    let topics = shares(&base.items);
    let (listed, compared, partial) = (base.listed, base.items.len(), base.partial);
    let mut list = match (ask.query.as_str(), ask.view.as_str()) {
        ("", "reviewed") => reviewed(store, web, speed),
        ("", _) => base,
        (query, _) => search(store, web, query, ask.fresh),
    };
    if list.items.is_empty() && !list.missing.is_empty() {
        return Err(Fault::new("marketOffline").with("site", list.missing.join(", ")));
    }
    for i in &mut list.items {
        let known = words(&format!("{} {}", i.name, i.id.rsplit('/').next().unwrap_or_default()));
        i.fits = stack::fits(&stack, &known);
        i.installed = names.contains(&i.name);
    }
    if let Some(topic) = &ask.topic {
        list.items.retain(|i| i.topic == topic);
    }
    if ask.query.is_empty() {
        match ask.view.as_str() {
            "rising" => {
                list.items.retain(|i| i.growth.is_some_and(|g| g > 0.02));
                list.items.sort_by(|a, b| {
                    b.growth.partial_cmp(&a.growth).unwrap_or(std::cmp::Ordering::Equal)
                });
            }
            "fits" => list.items.retain(|i| i.fits.is_some() && !i.installed),
            "official" => list.items.retain(|i| i.official),
            _ => {}
        }
    }
    let found = list.items.len();
    list.items.truncate(ask.count);
    for i in &mut list.items {
        let saved = store.web(&note_key(i.registry, &i.id));
        i.note = saved.and_then(|(_, body)| serde_json::from_str(&body).ok());
    }
    Ok(Market {
        at: if list.at == i64::MAX { 0 } else { list.at },
        more: found > list.items.len(),
        partial: partial || list.partial,
        items: list.items,
        found,
        missing: list.missing,
        listed,
        compared,
        topics,
        stack: stack.iter().map(|p| p.name).collect(),
    })
}

fn note(p: &Package) -> Note {
    let h = &p.skill.header;
    Note {
        registry: p.registry.into(),
        id: p.id.clone(),
        description: h.description.chars().take(1024).collect(),
        license: h.license.as_ref().map(|l| l.chars().take(80).collect()),
        grade: p.skill.grade,
        score: p.skill.score,
        tokens: p.skill.tokens,
        body: p.skill.body,
        files: p.skill.files,
        scripts: p.skill.scripts,
    }
}
#[derive(Deserialize, Clone)]
pub struct Pick {
    pub registry: String,
    pub id: String,
}
impl Pick {
    fn from(&self) -> From {
        From::Pick { registry: self.registry.clone(), id: self.id.clone() }
    }
}
/// Downloads and checks the skills of the cards on screen. Those that fail are left out.
pub fn notes(store: &Store, web: &Web, picks: &[Pick]) -> Result<Vec<Note>> {
    let old = |p: &Pick| {
        // These are at hand, and an update of this program can change them.
        if p.registry == "fledgent" {
            return None;
        }
        let (at, body) = store.web(&note_key(&p.registry, &p.id))?;
        (crate::store::now() - at < 7 * 24 * HOUR)
            .then(|| serde_json::from_str::<Note>(&body).ok())?
    };
    let mut out: Vec<Note> = picks.iter().filter_map(old).collect();
    let known = |p: &&Pick| !out.iter().any(|n| n.id == p.id && n.registry == p.registry);
    let todo: Vec<Pick> = picks.iter().filter(known).cloned().collect();
    for p in many(&todo, |p| package::fetch(web, &p.from()).ok()).into_iter().flatten().flatten() {
        let n = note(&p);
        store.save_web(
            &note_key(&n.registry, &n.id),
            &serde_json::to_string(&n).unwrap_or_default(),
        )?;
        out.push(n);
    }
    Ok(out)
}

#[derive(Serialize)]
pub struct Audit {
    pub provider: String,
    pub status: &'static str,
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub at: Option<String>,
}
/// What independent scanners said. Only skills.sh publishes this.
pub fn audits(store: &Store, web: &Web, registry: &str, id: &str) -> Vec<Audit> {
    if matches!(registry, "skillmd" | "fledgent") {
        return vec![];
    }
    let url = format!("{}/v1/skills/audit/{}", web.skills, crate::web::escape_path(id));
    let want = Want { key: format!("audit/{id}"), url, age: 24 * HOUR };
    let Some(Ok(got)) = web.all(store, &[want], false).pop() else { return vec![] };
    let v: Value = serde_json::from_str(&got.text).unwrap_or_default();
    let text =
        |a: &Value, key: &str| a[key].as_str().map(|s| s.chars().take(400).collect::<String>());
    let one = |a: &Value| {
        Some(Audit {
            provider: text(a, "provider")?,
            status: match a["status"].as_str()? {
                "pass" => "pass",
                "fail" => "fail",
                _ => "warn",
            },
            summary: text(a, "summary").unwrap_or_default(),
            at: text(a, "auditedAt"),
        })
    };
    v["audits"].as_array().into_iter().flatten().filter_map(one).collect()
}
#[derive(Serialize)]
pub struct Detail {
    #[serde(flatten)]
    note: Note,
    name: String,
    source: String,
    link: String,
    text: String,
    checks: Vec<Check>,
    list: Vec<Listed>,
    audits: Vec<Audit>,
    #[serde(skip_serializing_if = "Option::is_none")]
    stars: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pushed: Option<String>,
    installed: bool,
    /// Installing it asks for one more confirmation.
    risky: bool,
}
#[derive(Serialize)]
struct Listed {
    path: String,
    size: u64,
    script: bool,
}
pub fn detail(
    store: &Store,
    web: &Web,
    homes: &Homes,
    agent: Option<&Agent>,
    from: &From,
) -> Result<Detail> {
    let p = package::fetch(web, from)?;
    let audits = audits(store, web, p.registry, &p.id);
    let repo: Vec<&str> = p.source.split('/').collect();
    let mut about = Value::Null;
    if let [owner, repo] = repo[..] {
        let url = format!("{}/repos/{}/{}", web.github, escape(owner), escape(repo));
        let want = Want { key: format!("repo/{owner}/{repo}"), url, age: 24 * HOUR };
        if let Some(Ok(got)) = web.all(store, &[want], false).pop() {
            about = serde_json::from_str(&got.text).unwrap_or_default();
        }
    }
    let mut note = note(&p);
    let license =
        || about["license"]["spdx_id"].as_str().filter(|l| *l != "NOASSERTION").map(str::to_owned);
    // Many headers only point to a file.
    note.license = license().or(note.license);
    let _ = store.save_web(
        &note_key(&note.registry, &note.id),
        &serde_json::to_string(&note).unwrap_or_default(),
    );
    let main =
        p.files.iter().find(|f| f.path == "SKILL.md").and_then(|f| f.text()).unwrap_or_default();
    let unsafe_text = p.skill.checks.iter().any(|c| c.id == "safety" && c.state == State::Fail);
    let names = agent.map_or(vec![], |a| kit::list(a, homes));
    Ok(Detail {
        text: main.chars().take(60_000).collect(),
        checks: p.skill.checks.clone(),
        list: p
            .files
            .iter()
            .map(|f| Listed { path: f.path.clone(), size: f.size, script: f.script() })
            .collect(),
        risky: unsafe_text || audits.iter().any(|a| a.status == "fail"),
        audits,
        stars: about["stargazers_count"].as_u64(),
        pushed: about["pushed_at"].as_str().map(str::to_owned),
        installed: names.iter().any(|s| s.name == p.name),
        name: p.name,
        source: p.source,
        link: p.link,
        note,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weeks_run_from_old_to_new() {
        let row = r#"{"source":"a/b","skillId":"react-x","name":"react-x","installs":9000,"weeklyInstalls":[600,400,3,4,5,6,7,8]}"#;
        let i = serde_json::from_str::<Row>(row).unwrap().item();
        assert_eq!(i.weekly, [8, 7, 6, 5, 4, 3, 400, 600]);
        assert!((i.growth.unwrap() - 0.5).abs() < 1e-9);
        assert_eq!((i.id.as_str(), i.topic), ("a/b/react-x", "frontend"));
        let share = shares(&[i]);
        assert_eq!((share.len(), share[0].weekly[7], share[0].installs), (1, 600, 9000));
    }
}
