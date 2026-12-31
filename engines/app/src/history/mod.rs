//! What the sessions of all clients say. Finding and reading their logs is the work of
//! `engines/scan`. What may be kept from them is decided here, with the rules that guard every
//! other input.
pub mod disk;
pub mod live;
pub mod memories;

use crate::{
    clients::own,
    fault::Res,
    helpers::{ask, fields, Follow},
    home::World,
    paths::join,
    places::Places,
    rules::{command, correction, finishes, fits, rule},
    store::{ReadLog, Store},
    types::{now, Agent, Client},
};
use fledgent_js as js;
use indexmap::IndexMap;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashSet};

/// What one session teaches.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Fact {
    pub sid: String,
    pub client: Client,
    pub day: String,
    /// The time it started. Missing in what earlier versions have kept.
    pub at: Option<f64>,
    pub checks: IndexMap<String, bool>,
    pub rules: Vec<String>,
    /// The session also worked in another folder.
    pub limited: Option<bool>,
    pub intent: Option<String>,
    /// The kept copy of a session that had an intent. The intent itself is never kept.
    pub asked: Option<bool>,
}
/// What one log has.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Found {
    facts: Vec<Fact>,
    /// The log of a sub-agent.
    child: bool,
}
#[derive(Deserialize)]
struct Digest {
    sid: String,
    at: Option<f64>,
    limited: bool,
    texts: Vec<String>,
    checks: Vec<(String, bool)>,
}
#[derive(Deserialize)]
struct LogFile {
    key: String,
    stamp: String,
    sessions: Option<Vec<Digest>>,
    child: bool,
}
#[derive(Deserialize)]
struct Scanned {
    files: Vec<LogFile>,
    sessions: Vec<Digest>,
    children: f64,
    missing: Vec<Client>,
    skipped: f64,
}

/// The day of the calendar on this computer.
fn day(at: Option<f64>) -> String {
    let at = at.and_then(|at| chrono::DateTime::from_timestamp_millis(at as i64));
    at.map_or(String::new(), |at| at.with_timezone(&chrono::Local).format("%Y-%m-%d").to_string())
}
/// Whether a request can be an example. One that names the command gives the answer away.
pub fn asks(text: &str) -> bool {
    let check = js::pattern!(
        r"(?i)(?:\b(?:test[s]?|lint|build|check|typecheck|pytest|testing|unittest)\b|kiểm thử|kiểm tra)"
    );
    let named = js::pattern!(
        r"(?i)(?:pnpm|npm|bun|cargo|yarn|go test|pytest|python -m|ruff check|Fledgent|RepoAgent|skillopt.sleep)"
    );
    (finishes(text) || check.is_match(text)) && !named.is_match(text)
}
/// None when the ID of the session names no client.
fn learned(d: Digest) -> Option<Fact> {
    let client = Client::of(d.sid.split_once('-')?.0)?;
    let (mut rules, mut asked) = (vec![], vec![]);
    for text in &d.texts {
        if let Some(value) = correction(text) {
            if rules.len() < 12 && !rules.contains(&value) {
                rules.push(value);
            }
        } else if let Some(ask) = rule(text).filter(|ask| asks(ask)) {
            asked.push(ask);
        }
    }
    let mut checks: IndexMap<String, bool> = IndexMap::new();
    for (text, ok) in &d.checks {
        if let Some(key) = command(text) {
            let known = checks.entry(key.to_owned()).or_insert(true);
            *known &= ok;
        }
    }
    // A session can ask for several things. The request that a passing command answers is best.
    let answered = |ask: &String| checks.iter().any(|(check, ok)| *ok && fits(ask, check));
    let at = asked.iter().position(answered).unwrap_or(0);
    let intent = (at < asked.len()).then(|| asked.swap_remove(at));
    Some(Fact {
        client,
        sid: d.sid,
        day: day(d.at),
        at: d.at,
        checks,
        rules,
        limited: d.limited.then_some(true),
        intent,
        asked: None,
    })
}
/// The words of the user are never kept, only that there was a request.
fn stored(f: &Fact) -> Fact {
    let asked = f.intent.is_some() && f.checks.values().any(|ok| *ok);
    Fact { intent: None, asked: asked.then_some(true), ..f.clone() }
}
pub struct Collected {
    pub facts: Vec<Fact>,
    pub missing: Vec<Client>,
    pub skipped: f64,
    pub children: f64,
}
fn include(facts: &mut IndexMap<String, Fact>, f: Fact) {
    let Some(prev) = facts.get_mut(&f.sid) else {
        facts.insert(f.sid.clone(), f);
        return;
    };
    // Several files can hold parts or copies of one session.
    for (check, ok) in f.checks {
        *prev.checks.entry(check).or_insert(true) &= ok;
    }
    for rule in f.rules {
        if !prev.rules.contains(&rule) {
            prev.rules.push(rule);
        }
    }
    prev.intent = prev.intent.take().or(f.intent);
    prev.limited = prev.limited.filter(|limited| *limited).or(f.limited);
}
/// Reads the sessions of a project. In the background only what is new since the last time, and with
/// `capture` also those whose request is needed again.
pub fn collect(
    world: &World,
    store: &Store,
    a: &Agent,
    source: &str,
    background: bool,
    capture: bool,
    report: Option<Follow>,
) -> Res<Collected> {
    let places = Places::with_packed(world);
    let known = if background { store.known(&a.id, capture)? } else { BTreeMap::new() };
    // A scan that the user starts looks at every session again. In the background each one is
    // looked at again at least every 15 minutes.
    let epoch = format!("scan-2-{}", (now() / 900_000.0).floor());
    let mut request = fields(json!({
        "root": a.root, "home": world.home, "neutral": places.neutral, "epoch": epoch, "known": known
    }));
    for (client, logs) in places.logs.iter() {
        if source == "all" || source == client.name() {
            request.insert(client.name().into(), json!(logs));
        }
    }
    let result: Scanned = ask(world, "scan", request, report)?;
    if let Some(report) = report {
        report(fields(json!({ "phase": "learning" })));
    }
    let (mut children, mut skipped) = (result.children, result.skipped);
    let (mut facts, mut seen, mut fresh) = (IndexMap::new(), HashSet::new(), vec![]);
    for file in result.files {
        let found = match file.sessions {
            Some(sessions) => {
                let facts: Vec<Fact> = sessions.into_iter().filter_map(learned).collect();
                let kept = Found { facts: facts.iter().map(stored).collect(), child: file.child };
                let (key, stamp) = (file.key.clone(), file.stamp);
                fresh.push(ReadLog { key, stamp, found: js::text(&kept) });
                Some(Found { facts, child: file.child })
            }
            None => {
                let kept = store.read(&a.id, &file.key, &file.stamp)?;
                kept.and_then(|kept| serde_json::from_value(kept).ok())
            }
        };
        seen.insert(file.key);
        let Some(found) = found else {
            skipped += 1.0;
            continue;
        };
        children += f64::from(u8::from(found.child));
        for f in found.facts {
            include(&mut facts, f);
        }
    }
    for fact in result.sessions.into_iter().filter_map(learned) {
        include(&mut facts, fact);
    }
    store.save(&a.id, &fresh, &seen)?;
    let mut facts: Vec<Fact> = facts.into_values().collect();
    for f in facts.iter_mut().filter(|f| f.limited == Some(true)) {
        f.checks.clear();
        f.rules.clear();
        f.intent = None;
    }
    Ok(Collected { facts, missing: result.missing, skipped, children })
}

/// The program and first arguments that start each client that is installed.
pub type Programs = BTreeMap<&'static str, Vec<String>>;
fn usage_store(store: &Store) -> String {
    join(&[&store.dir, "meter.db"])
}
/// Which clients are asked for the limits of their plans.
#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Limits {
    Never,
    /// Only those whose figures are too old by now. The meter knows what is too old.
    Due,
    Always,
}
/// What all agents of this computer used, in every folder. `scan` first reads the logs that have
/// changed, and `live` says whose program is asked. Without them it takes no time.
pub fn usage(
    world: &World,
    store: &Store,
    programs: &Programs,
    scan: bool,
    live: Limits,
    report: Option<Follow>,
) -> Res<Value> {
    let (places, mut clients) = (Places::of(world), Map::new());
    for (client, logs) in places.logs.iter() {
        let mut about = fields(json!({ "logs": logs }));
        about.extend(own(client).plan(world));
        if let Some(run) = programs.get(client.name()) {
            about.insert("run".into(), json!(run));
        }
        clients.insert(client.name().into(), about.into());
    }
    let repos = store.roots()?.into_iter().map(|(id, root)| json!({ "id": id, "root": root }));
    // Live team terminals are attributed by their project folder like other
    // sessions. Only older installations have isolated logs to map by ID.
    let legacy: bool = store.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='team_chats')",
        [],
        |row| row.get(0),
    )?;
    let mut chats = Vec::new();
    if legacy {
        let mut query = store.db.prepare_cached(
            "SELECT client, native, agent FROM team_chats WHERE native IS NOT NULL",
        )?;
        let rows =
            query.query_map([], |row| Ok([row.get::<_, String>(0)?, row.get(1)?, row.get(2)?]))?;
        chats = rows.collect::<rusqlite::Result<Vec<_>>>()?;
    }
    let request = json!({
        "op": "usage", "store": usage_store(store), "home": world.home, "neutral": places.neutral,
        "repos": repos.collect::<Vec<_>>(), "rates": store.rates()?, "clients": clients,
        "scan": scan, "live": live, "chats":chats
    });
    ask(world, "meter", fields(request), report)
}
/// Extract the answer and count usage only when no client log will count it.
pub fn receipt(
    world: &World,
    dir: &str,
    agent: &str,
    client: Client,
    output: &str,
    logged: bool,
) -> Res<Option<String>> {
    #[derive(Deserialize)]
    struct Told {
        text: Option<String>,
    }
    let request = json!({
        "op": "receipt", "store": join(&[dir, "meter.db"]), "client": client, "agent": agent,
        "output": output, "logged":logged
    });
    Ok(ask::<Told>(world, "meter", fields(request), None)?.text)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn digest(sid: &str, texts: &[&str], checks: &[(&str, bool)]) -> Digest {
        Digest {
            sid: sid.into(),
            at: Some(1_767_000_000_000.0),
            limited: false,
            texts: texts.iter().map(|t| t.to_string()).collect(),
            checks: checks.iter().map(|(c, ok)| (c.to_string(), *ok)).collect(),
        }
    }
    #[test]
    fn a_request_with_the_answer_is_no_example() {
        assert!(
            asks("please run the tests") && asks("commit and push this") && asks("kiểm tra lại đi")
        );
        assert!(!asks("run pnpm test") && !asks("write a poem"));
    }
    #[test]
    fn a_session_teaches_its_checks_conventions_and_request() {
        let texts =
            ["always use tabs here", "always use tabs here", "check the types", "run the lint"];
        let checks =
            [("pnpm lint", true), ("pnpm test", true), ("pnpm test", false), ("rm -rf x", true)];
        let f = learned(digest("codex-1", &texts, &checks)).unwrap();
        assert_eq!((f.client, f.rules.len(), f.checks.len()), (Client::Codex, 1, 2));
        assert_eq!((f.checks["pnpm lint"], f.checks["pnpm test"]), (true, false));
        // The check that passed was asked for by the second request.
        assert_eq!(f.intent.as_deref(), Some("run the lint"));
        let kept = js::text(&stored(&f));
        assert!(kept.contains("\"asked\":true") && !kept.contains("run the lint"));
        let kept = learned(digest("codex-1", &["run the lint"], &[])).unwrap();
        let kept = js::text(&stored(&kept));
        assert!(!kept.contains("asked") && !kept.contains("run the lint"));
        assert_eq!(f.day.len(), 10);
        assert_eq!(day(None), "");
        assert_eq!(learned(digest("nobody-1", &["run the lint"], &[])), None);
    }
    #[test]
    fn copies_of_a_session_are_one() {
        let mut all = IndexMap::new();
        let of =
            |texts: &[&str], ok| learned(digest("claude-1", texts, &[("pnpm test", ok)])).unwrap();
        include(&mut all, of(&[], true));
        let mut other = of(&["run the tests"], false);
        other.limited = Some(true);
        include(&mut all, other);
        let f = &all["claude-1"];
        assert_eq!((all.len(), f.checks["pnpm test"], f.limited), (1, false, Some(true)));
        assert_eq!(f.intent.as_deref(), Some("run the tests"));
    }
}
