//! Counts what every local agent used, in all folders, and prices each call on its own.
use crate::{
    plans::{Plan, Source, Spent},
    rates::{reference, Book, Reference},
    store::{Log, Own, Store},
};
use chrono::{Local, TimeZone};
use fledgent_scan::{
    files::{stamp, walk},
    log::{self, Client},
    opencode,
    places::Places,
    progress,
    scope::Scope,
    session::{Metered, Sample, Tokens},
};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::{
    cmp::Reverse,
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    panic::{catch_unwind, AssertUnwindSafe},
    path::Path,
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
};

/// Raise this when a sample changes, so that every log is read again.
const EPOCH: &str = "meter-1";

/// What the last scan as a whole found.
#[derive(Clone, Default, Serialize, Deserialize)]
pub struct Scan {
    pub at: i64,
    pub skipped: usize,
    pub missing: Vec<String>,
}

/// Reads the logs that changed. What is stored for the others stays as it is.
pub fn scan(
    store: &mut Store,
    sources: &BTreeMap<String, Source>,
    home: &str,
    now: i64,
) -> rusqlite::Result<()> {
    let scope = Scope::any(home);
    let known = store.stamps()?;
    let mut out = Scan { at: now, ..Default::default() };
    let mut files = Vec::new();
    let mut logs = Vec::new();
    for (name, source) in sources {
        let kind = match name.as_str() {
            "claude" => Client::Claude,
            "codex" => Client::Codex,
            _ => {
                let dbs = source.logs.iter().filter(|f| f.is_file());
                let read: Vec<_> = dbs.filter_map(|f| database(&scope, name, f)).collect();
                if read.is_empty() {
                    out.missing.push(name.clone());
                }
                out.skipped += read.iter().map(|r| r.1).sum::<usize>();
                logs.extend(read.into_iter().map(|r| r.0));
                continue;
            }
        };
        let dirs: Vec<_> = source.logs.iter().filter(|d| d.is_dir()).collect();
        if dirs.is_empty() {
            out.missing.push(name.clone());
        }
        let mut list = Vec::new();
        dirs.into_iter().for_each(|d| walk(d, &mut list, &mut out.skipped));
        files.extend(list.into_iter().map(|path| (kind, path)));
    }
    let mut files: Vec<_> = files
        .into_par_iter()
        .filter_map(|(kind, path)| Some((kind, stamp(EPOCH, &path).ok()?, path)))
        .collect();
    let same = |path: &Path, stamp: &String| known.get(&*path.to_string_lossy()) == Some(stamp);
    files.retain(|(_, (_, stamp), path)| !same(path, stamp));
    // Largest first, so that one huge log does not run alone at the end.
    files.sort_by_key(|(_, (size, _), _)| Reverse(*size));
    progress::TOTAL.store(files.iter().map(|f| f.1 .0).sum(), Relaxed);
    progress::OF.store(files.len() as u64, Relaxed);
    let next = AtomicUsize::new(0);
    let read: Vec<Option<Log>> = rayon::broadcast(|_| {
        let take = || files.get(next.fetch_add(1, Relaxed));
        std::iter::from_fn(take)
            .map(|(kind, (size, stamp), path)| {
                // One damaged file must not hide the others.
                let read = || log::meter(&scope, *kind, path, *size);
                let sessions = catch_unwind(AssertUnwindSafe(read)).ok().and_then(Result::ok);
                progress::SESSIONS.fetch_add(sessions.as_ref().map_or(0, Vec::len) as u64, Relaxed);
                progress::FILES.fetch_add(1, Relaxed);
                Some(Log {
                    client: kind.name().into(),
                    path: path.to_string_lossy().into(),
                    stamp: stamp.clone(),
                    sessions: sessions?,
                })
            })
            .collect::<Vec<_>>()
    })
    .into_iter()
    .flatten()
    .collect();
    out.skipped += read.iter().filter(|l| l.is_none()).count();
    logs.extend(read.into_iter().flatten());
    store.save(&logs, &out)
}
fn database(scope: &Scope, client: &str, file: &Path) -> Option<(Log, usize)> {
    let read = || opencode::read(scope, file);
    let db = catch_unwind(AssertUnwindSafe(read)).ok()?.ok()?;
    let path = file.to_string_lossy().into();
    let log = Log { client: client.into(), path, stamp: EPOCH.into(), sessions: db.usage };
    Some((log, db.skipped))
}

/// Why a call was made.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Part {
    /// Fledgent asked the model itself, to create or test a skill.
    Skills,
    /// The user started the session through Fledgent.
    Started,
    Subagent,
    Session,
}
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// The client wrote this amount.
    Reported,
    Estimated,
    /// No price is known, so the amount is 0.
    Unknown,
}
#[derive(Clone, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize)]
pub struct Group {
    pub day: String,
    pub client: String,
    pub model: String,
    /// A registered repo. Absent for other folders.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub agent: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<String>,
    pub part: Part,
    pub kind: Kind,
}
#[derive(Default, Debug, Serialize)]
pub struct Sum {
    pub calls: u64,
    #[serde(flatten)]
    pub tokens: Tokens,
    pub usd: f64,
}
#[derive(Serialize)]
pub struct Row {
    #[serde(flatten)]
    pub group: Group,
    #[serde(flatten)]
    pub sum: Sum,
}
#[derive(Serialize)]
pub struct Usage {
    /// Absent until the first scan.
    pub at: Option<i64>,
    pub rows: Vec<Row>,
    pub plans: Vec<Plan>,
    pub prices: Vec<Reference>,
    pub missing: Vec<String>,
    pub skipped: usize,
    /// Sessions without any usage data: for a repo by its id, and for all under "".
    pub unmetered: BTreeMap<String, usize>,
}

/// One model call, whoever made it.
struct Call<'a> {
    at: Option<i64>,
    client: &'a str,
    model: &'a str,
    tokens: Tokens,
    place: (Option<String>, Option<String>),
    part: Part,
    usd: Option<f64>,
    factor: f64,
}

pub fn report(
    scan: Option<Scan>,
    logs: &[Log],
    own: &[Own],
    mut places: Places,
    book: &Book,
    mut plans: Vec<Plan>,
    now: i64,
) -> Usage {
    // Codex does not name the model in its replies. It then used its default.
    let default = |client: &str| {
        let plan = plans.iter().find(|p| p.client == client);
        plan.and_then(|p| p.model.as_deref()).unwrap_or_default()
    };
    let mut calls = own
        .iter()
        .map(|c| Call {
            at: Some(c.at),
            client: &c.client,
            model: if c.model.is_empty() { default(&c.client) } else { &c.model },
            tokens: c.tokens,
            place: (places.has(&c.agent).then(|| c.agent.clone()), None),
            part: Part::Skills,
            usd: c.usd,
            factor: 1.0,
        })
        .collect::<Vec<_>>();
    let mut unmetered = BTreeMap::new();
    collect(logs, &mut places, &mut calls, &mut unmetered);

    let mut days = Days::default();
    let mut rows: BTreeMap<Group, Sum> = BTreeMap::new();
    let mut spent: Vec<Vec<Spent>> =
        plans.iter().map(|p| vec![Spent::default(); p.windows.len()]).collect();
    for c in &calls {
        let price = || book.price(c.client, c.model, &c.tokens, c.factor);
        let (kind, usd) = match c.usd {
            Some(usd) => (Kind::Reported, usd),
            None => price().map_or((Kind::Unknown, 0.0), |usd| (Kind::Estimated, usd)),
        };
        for (plan, spent) in plans.iter().zip(&mut spent).filter(|(p, _)| p.client == c.client) {
            for (w, s) in plan.windows.iter().zip(spent) {
                let inside = c.at.zip(w.starts(now)).is_some_and(|(at, start)| at >= start);
                let named = |scope: &String| c.model.contains(&scope.to_lowercase());
                if inside && w.scope.as_ref().is_none_or(named) {
                    s.tokens.add(&c.tokens);
                    s.usd += usd;
                    s.unpriced += u64::from(kind == Kind::Unknown);
                }
            }
        }
        let (agent, folder) = c.place.clone();
        let sum = rows
            .entry(Group {
                day: days.of(c.at),
                client: c.client.into(),
                model: label(c.model).into(),
                agent,
                folder,
                part: c.part,
                kind,
            })
            .or_default();
        sum.calls += 1;
        sum.tokens.add(&c.tokens);
        sum.usd += usd;
    }
    for (plan, spent) in plans.iter_mut().zip(spent) {
        for (w, s) in plan.windows.iter_mut().zip(spent) {
            w.spent = w.starts(now).map(|_| s);
        }
    }
    let models: BTreeSet<_> = rows.keys().map(|g| (&g.client, &g.model)).collect();
    let prices = models.into_iter().filter_map(|(c, m)| reference(c, m)).collect();
    let (at, scan) = (scan.as_ref().map(|s| s.at), scan.unwrap_or_default());
    Usage {
        at,
        rows: rows.into_iter().map(|(group, sum)| Row { group, sum }).collect(),
        plans,
        prices,
        missing: scan.missing,
        skipped: scan.skipped,
        unmetered,
    }
}

/// Takes every call once. Clients copy calls into the logs of resumed and forked sessions.
fn collect<'a>(
    logs: &'a [Log],
    places: &mut Places,
    calls: &mut Vec<Call<'a>>,
    unmetered: &mut BTreeMap<String, usize>,
) {
    let all = || logs.iter().flat_map(|l| l.sessions.iter().map(move |m| (l.client.as_str(), m)));
    let routed: HashSet<_> =
        all().filter(|(_, m)| m.routed).map(|(c, m)| (c, m.session.as_str())).collect();
    let parents: HashSet<_> = all().filter_map(|(_, m)| m.parent.as_deref()).collect();
    let copied: HashSet<_> = all()
        .filter(|(_, m)| parents.contains(m.session.as_str()))
        .flat_map(|(_, m)| m.samples.iter().map(|s| (m.session.as_str(), s.key.as_str())))
        .collect();
    let mut best: HashMap<(&str, &str, &str), usize> = HashMap::new();
    let mut found: Vec<(&str, &Metered, &Sample)> = Vec::new();
    let mut used = HashSet::new();
    for (client, m) in all() {
        for s in &m.samples {
            used.insert((client, m.session.as_str()));
            if m.parent.as_deref().is_some_and(|p| copied.contains(&(p, s.key.as_str()))) {
                continue;
            }
            // Only Claude Code copies a call into other sessions under the same id.
            let session = if client == "claude" { "" } else { m.session.as_str() };
            match best.get(&(client, session, s.key.as_str())) {
                Some(&i) => {
                    if s.tokens.output > found[i].2.tokens.output {
                        found[i] = (client, m, s);
                    }
                }
                None => {
                    best.insert((client, session, &s.key), found.len());
                    found.push((client, m, s));
                }
            }
        }
    }
    let empty: BTreeMap<_, _> = all()
        .filter(|(c, m)| m.dir.is_some() && !used.contains(&(*c, m.session.as_str())))
        .map(|(c, m)| ((c, m.session.as_str()), m.dir.as_deref()))
        .collect();
    for dir in empty.into_values() {
        *unmetered.entry(String::new()).or_default() += 1;
        if let (Some(agent), _) = places.of(dir) {
            *unmetered.entry(agent).or_default() += 1;
        }
    }
    calls.extend(found.into_iter().map(|(client, m, s)| {
        let started = |id: &str| routed.contains(&(client, id));
        // SkillOpt-Sleep runs OpenCode in a folder of its own, and OpenCode always keeps a log.
        let sleep = m.dir.as_ref().is_some_and(|d| d.contains("skillopt_sleep_opencode_"));
        let part = match () {
            _ if sleep => Part::Skills,
            _ if started(&m.session) || m.parent.as_deref().is_some_and(started) => Part::Started,
            _ if s.side => Part::Subagent,
            _ => Part::Session,
        };
        Call {
            at: s.at,
            client,
            model: &s.model,
            tokens: s.tokens,
            place: if sleep { (None, None) } else { places.of(m.dir.as_deref()) },
            part,
            usd: s.usd,
            factor: s.factor,
        }
    }));
}

/// Model names come from logs. Anything that does not look like one is dropped.
pub fn label(model: &str) -> &str {
    let plain = |c: char| c.is_ascii_alphanumeric() || "_.:@/+ -[]".contains(c);
    let low = model.to_lowercase();
    let secret = ["sk-", "bearer ", "token="].iter().any(|s| low.contains(s));
    if (1..=160).contains(&model.len()) && model.chars().all(plain) && !secret {
        model
    } else {
        "unknown"
    }
}
/// Local calendar days. Time zones move in steps of 15 minutes.
#[derive(Default)]
struct Days(HashMap<i64, String>);
impl Days {
    fn of(&mut self, at: Option<i64>) -> String {
        let Some(at) = at else { return String::new() };
        let day = |at| Local.timestamp_millis_opt(at).single();
        let day = |at| day(at).map(|d| d.format("%Y-%m-%d").to_string()).unwrap_or_default();
        self.0.entry(at.div_euclid(900_000)).or_insert_with(|| day(at)).clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plans::Window;
    fn sample(key: &str, output: u64) -> Sample {
        Sample {
            key: key.into(),
            at: Some(1_000),
            model: "claude-opus-5-6".into(),
            tokens: Tokens { output, ..Default::default() },
            factor: 1.0,
            ..Default::default()
        }
    }
    fn session(id: &str, parent: Option<&str>, samples: Vec<Sample>) -> Metered {
        let parent = parent.map(str::to_owned);
        Metered {
            session: id.into(),
            parent,
            dir: Some("/x".into()),
            samples,
            ..Default::default()
        }
    }
    fn log(client: &str, sessions: Vec<Metered>) -> Log {
        Log { client: client.into(), path: String::new(), stamp: String::new(), sessions }
    }
    fn run(logs: &[Log], own: &[Own], plans: Vec<Plan>) -> Usage {
        report(None, logs, own, Places::new(&[], &[], ""), &Book(&[]), plans, 10_000)
    }
    fn output(u: &Usage) -> Vec<(Part, u64, u64)> {
        u.rows.iter().map(|r| (r.group.part, r.sum.calls, r.sum.tokens.output)).collect()
    }
    #[test]
    fn a_copied_claude_message_counts_once_with_its_final_size() {
        let logs = [
            log("claude", vec![session("a", None, vec![sample("m", 5)])]),
            log("claude", vec![session("b", None, vec![sample("m", 20), sample("n", 1)])]),
        ];
        assert_eq!(output(&run(&logs, &[], vec![])), [(Part::Session, 2, 21)]);
    }
    #[test]
    fn a_codex_fork_counts_only_what_its_parent_does_not_have() {
        let logs = [log(
            "codex",
            vec![
                session("parent", None, vec![sample("1", 1), sample("2", 2)]),
                session("fork", Some("parent"), vec![sample("1", 1), sample("3", 4)]),
                session("other", None, vec![sample("1", 8)]),
            ],
        )];
        assert_eq!(output(&run(&logs, &[], vec![])), [(Part::Session, 4, 15)]);
    }
    #[test]
    fn says_what_fledgent_started() {
        let mut started = session("s", None, vec![sample("1", 1)]);
        started.routed = true;
        let mut helper = session("h", Some("s"), vec![sample("2", 2)]);
        helper.samples[0].side = true;
        let mut side = session("t", None, vec![sample("3", 4)]);
        side.samples[0].side = true;
        let own = [Own {
            at: 1_000,
            agent: "gone".into(),
            client: "codex".into(),
            model: "claude-opus-5-6".into(),
            tokens: Tokens { output: 8, ..Default::default() },
            usd: None,
        }];
        let u = run(&[log("codex", vec![started, helper, side])], &own, vec![]);
        assert_eq!(
            output(&u),
            [(Part::Skills, 1, 8), (Part::Started, 2, 3), (Part::Subagent, 1, 4)]
        );
        assert_eq!(u.rows[0].group.agent, None);
    }
    #[test]
    fn a_call_without_a_model_used_the_default_one() {
        let own = [Own {
            at: 1_000,
            agent: String::new(),
            client: "codex".into(),
            model: String::new(),
            tokens: Tokens { output: 1_000_000, ..Default::default() },
            usd: None,
        }];
        let model = Some("gpt-6.3-astra".into());
        let plan = Plan { client: "codex".into(), model, ..Default::default() };
        let u = run(&[], &own, vec![plan]);
        assert_eq!((u.rows[0].group.model.as_str(), u.rows[0].sum.usd), ("gpt-6.3-astra", 40.0));
        assert_eq!(run(&[], &own, vec![]).rows[0].group.kind, Kind::Unknown);
    }
    #[test]
    fn counts_what_was_used_since_a_limit_started() {
        let mut old = sample("old", 100);
        old.at = Some(-60_001);
        let logs = [log("claude", vec![session("a", None, vec![old, sample("m", 1_000_000)])])];
        let window = |scope: Option<&str>| Window {
            scope: scope.map(str::to_owned),
            minutes: Some(2),
            resets: Some(60_000),
            ..Default::default()
        };
        let plan = Plan {
            client: "claude".into(),
            windows: vec![window(None), window(Some("Fable"))],
            ..Default::default()
        };
        let u = run(&logs, &[], vec![plan]);
        let spent: Vec<_> = u.plans[0].windows.iter().map(|w| w.spent.clone().unwrap()).collect();
        assert_eq!((spent[0].tokens.output, spent[0].usd), (1_000_000, 20.0));
        assert_eq!(spent[1], Spent::default());
    }
    #[test]
    fn drops_names_that_are_not_models() {
        assert_eq!(label("claude-opus-5-5[1m]"), "claude-opus-5-5[1m]");
        assert_eq!(label("sk-secret"), "unknown");
        assert_eq!(label("<synthetic>"), "unknown");
    }
}
