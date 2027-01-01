//! What an agent learns: checks and conventions from its sessions, and skills that a test has shown
//! to help.
pub mod documents;
pub mod engine;
pub mod evaluate;
pub mod grow;
pub mod optimize;
pub mod rules;
pub mod runs;
pub mod trial;

use crate::{
    fault::Res,
    history::Fact,
    project::short,
    types::{now, Agent, Check, Client, Gaps, NoteSource, Origin, Scan, Verification},
};
use fledgent_js as js;
use indexmap::IndexMap;
use rules::{own_rules, Said};

/// How good a check is. One that ever failed, or that passed only once, is not good enough.
pub fn score(passes: f64, failures: f64) -> f64 {
    if failures > 0.0 || passes < 2.0 {
        0.0
    } else {
        passes
    }
}
/// What a look at the sessions has found.
pub struct Input<'a> {
    pub facts: &'a [Fact],
    pub missing: Vec<Client>,
    pub skipped: f64,
    pub children: f64,
    pub examples: Option<f64>,
    pub gaps: Option<Gaps>,
    /// Leave the profile as it is, because a draft for this version waits for the user.
    pub hold: bool,
    /// Whether the project still has this command.
    pub works: &'a dyn Fn(&str) -> bool,
}
/// The time of a day, for sessions that were read before their time was kept.
fn at_day(day: &str) -> f64 {
    let day = chrono::NaiveDate::parse_from_str(day, "%Y-%m-%d").ok();
    let at = day.and_then(|d| d.and_hms_opt(0, 0, 0)).map(|t| t.and_utc().timestamp_millis());
    at.unwrap_or(0) as f64
}
fn ids(checks: &[Check]) -> Vec<&str> {
    checks.iter().map(|c| &*c.id).collect()
}
pub fn learn(a: &mut Agent, input: Input) -> Res<()> {
    let mut scan = Scan {
        at: now(),
        missing: input.missing,
        skipped: input.skipped,
        children: input.children,
        examples: input.examples.or(a.scan.examples),
        gaps: input.gaps.or_else(|| a.scan.gaps.clone()),
        ..Scan::default()
    };
    let mut checks: IndexMap<&str, Check> = IndexMap::new();
    let mut said: IndexMap<&str, Said> = IndexMap::new();
    let mut verification = IndexMap::new();
    for f in input.facts {
        scan.totals[f.client] += 1.0;
        scan.limited += f64::from(u8::from(f.limited == Some(true)));
        if !f.day.is_empty() {
            scan.daily.entry(f.day.clone()).or_default()[f.client] += 1.0;
        }
        if !f.checks.is_empty() || f.limited == Some(true) {
            let row = verification.entry((f.client, &f.day)).or_insert_with(|| Verification {
                client: f.client,
                day: f.day.clone(),
                clean: 0,
                mixed: 0,
                failed: 0,
                limited: 0,
                commands: IndexMap::new(),
            });
            if f.limited == Some(true) {
                row.limited += 1;
            } else {
                let passes = f.checks.values().filter(|ok| **ok).count();
                if passes == 0 {
                    row.failed += 1;
                } else if passes == f.checks.len() {
                    row.clean += 1;
                } else {
                    row.mixed += 1;
                }
                for (command, ok) in &f.checks {
                    let count = row.commands.entry(command.clone()).or_default();
                    if *ok {
                        count.passes += 1;
                    } else {
                        count.fails += 1;
                    }
                }
            }
        }
        for (command, ok) in &f.checks {
            let c = checks.entry(command).or_insert_with(|| Check {
                id: short(command),
                command: command.clone(),
                passes: 0.0,
                fails: 0.0,
                sessions: vec![],
            });
            if !ok {
                c.fails += 1.0;
                continue;
            }
            c.passes += 1.0;
            if c.sessions.len() < 12 {
                c.sessions.push(f.sid.clone());
            }
        }
        let at = f.at.unwrap_or_else(|| at_day(&f.day));
        for rule in &f.rules {
            let said = said.entry(rule).or_default();
            said.sessions.push(f.sid.clone());
            said.at = said.at.max(at);
        }
    }
    scan.verification = Some(verification.into_values().collect());
    scan.candidates = checks.into_values().collect();
    scan.candidates.sort_by(|x, y| {
        y.passes.total_cmp(&x.passes).then_with(|| js::compare(&x.command, &y.command, false))
    });
    a.scan = scan;
    let waited: Vec<String> = a.pending.iter().map(|n| n.id.clone()).collect();
    a.pending.retain(|n| n.source != NoteSource::History);
    let mut often: Vec<(&&str, &Said)> = said.iter().collect();
    often.sort_by_key(|(_, said)| std::cmp::Reverse(said.sessions.len()));
    for (rule, said) in often {
        let id = a.propose(rule, NoteSource::History, &said.sessions, None)?;
        if let Some(note) = a.pending.iter_mut().find(|n| Some(&n.id) == id.as_ref()) {
            note.at = Some(said.at);
        }
    }
    if !input.hold {
        follow(a, &said, input.works);
    }
    if !a.pending.iter().map(|n| &n.id).eq(&waited) {
        let count = a.pending.len().to_string();
        a.event("pending", &count);
    }
    Ok(())
}
/// Takes over what the sessions have shown, as far as the user allows it.
fn follow(a: &mut Agent, said: &IndexMap<&str, Said>, there: &dyn Fn(&str) -> bool) {
    let alone = a.grow.as_ref().is_some_and(|g| g.sessions == Some(true));
    let works = |command: &str| !alone || there(command);
    let p = &a.policy;
    let good = |c: &&Check| {
        !p.blocked.contains(&c.id)
            && !p.checks.iter().any(|n| n.id == c.id)
            && works(&c.command)
            && score(c.passes, c.fails) > 0.0
    };
    let best: Vec<Check> = a.scan.candidates.iter().filter(good).take(3).cloned().collect();
    let switched = ids(&best) != ids(&p.automatic);
    let own = own_rules(a, said);
    // A skill about commands that the project no longer has would only mislead.
    let useless = p.skills().iter().position(|s| {
        let taught = s.proof.as_ref().and_then(|proof| proof.examples.as_ref());
        let taught = taught.map(Vec::as_slice).unwrap_or_default();
        alone
            && s.auto == Some(true)
            && s.origin == Origin::Sleep
            && !taught.is_empty()
            && !taught.iter().any(|e| works(&e.expected))
    });
    // One look at the sessions is one step back for the user.
    if switched || own.changed || useless.is_some() {
        a.checkpoint();
    }
    a.policy.automatic = best;
    if switched {
        let commands: Vec<&str> = a.policy.automatic.iter().map(|c| &*c.command).collect();
        a.event("learn", &commands.join(", "));
    }
    own.settle(a);
    if let (Some(at), Some(skills)) = (useless, &mut a.policy.skills) {
        skills.remove(at);
        a.event("growSessions", "+0 ~0 -1");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        testing::{agent, Desk},
        types::{CheckCount, Each, Grow, Proof, ProofExample, Skill},
    };
    fn fact(sid: &str, checks: &[(&str, bool)], rules: &[&str]) -> Fact {
        Fact {
            sid: sid.into(),
            client: Client::Codex,
            day: "2026-12-01".into(),
            at: None,
            checks: checks.iter().map(|(command, ok)| (command.to_string(), *ok)).collect(),
            rules: rules.iter().map(|rule| rule.to_string()).collect(),
            limited: None,
            intent: None,
            asked: None,
        }
    }
    fn look(a: &mut Agent, facts: &[Fact], hold: bool, works: &dyn Fn(&str) -> bool) {
        let input = Input {
            facts,
            missing: vec![],
            skipped: 0.0,
            children: 0.0,
            examples: None,
            gaps: None,
            hold,
            works,
        };
        learn(a, input).unwrap();
    }
    fn automatic(a: &Agent) -> Vec<&str> {
        a.policy.automatic.iter().map(|c| &*c.command).collect()
    }
    #[test]
    fn a_check_counts_after_two_passes_until_it_fails() {
        assert_eq!([(1.0, 0.0), (2.0, 0.0), (9.0, 1.0)].map(|(p, f)| score(p, f)), [0.0, 2.0, 0.0]);
        let desk = Desk::new("learn");
        let mut a = agent(&desk);
        let all = |_: &str| true;
        let mut facts =
            vec![fact("1", &[("npm test", true), ("cargo test", true)], &[]), fact("2", &[], &[])];
        look(&mut a, &facts, false, &all);
        assert!(automatic(&a).is_empty() && a.rev == 0.0 && a.events.is_empty());
        facts[1] = fact("2", &[("cargo test", true), ("npm test", true)], &[]);
        look(&mut a, &facts, true, &all);
        assert!(automatic(&a).is_empty(), "a draft for this version waits for the user");
        look(&mut a, &facts, false, &all);
        // The same number of passes, so the order is the one of the alphabet.
        assert_eq!((automatic(&a), a.rev), (vec!["cargo test", "npm test"], 1.0));
        assert_eq!(a.policy.automatic[0].sessions, ["1", "2"]);
        look(&mut a, &facts, false, &all);
        assert_eq!((a.rev, a.events.len()), (1.0, 1), "nothing new is no new version");
        facts.push(fact("3", &[("cargo test", false)], &[]));
        look(&mut a, &facts, false, &all);
        assert_eq!((automatic(&a), a.rev), (vec!["npm test"], 2.0));
        assert_eq!(a.events[0].detail, "npm test");
        a.policy.blocked = vec![a.policy.automatic[0].id.clone()];
        look(&mut a, &facts, false, &all);
        assert!(automatic(&a).is_empty());
    }
    #[test]
    fn verification_keeps_failures_with_their_client_and_day() {
        let desk = Desk::new("verification");
        let mut a = agent(&desk);
        assert!(a.scan.verification.is_none());
        let facts = [
            fact("1", &[("npm test", true), ("cargo test", false)], &[]),
            fact("2", &[("npm test", true)], &[]),
            Fact { client: Client::Claude, ..fact("3", &[("npm test", false)], &[]) },
            Fact { day: String::new(), ..fact("4", &[("npm test", false)], &[]) },
            fact("5", &[], &[]),
            Fact { limited: Some(true), ..fact("6", &[], &[]) },
        ];
        look(&mut a, &facts, false, &|_| true);
        let rows = a.scan.verification.as_ref().unwrap();
        assert_eq!(rows.len(), 3);
        let first = &rows[0];
        assert_eq!((first.clean, first.mixed, first.failed, first.limited), (1, 1, 0, 1));
        assert_eq!(first.commands["npm test"], CheckCount { passes: 2, fails: 0 });
        assert_eq!(first.commands["cargo test"], CheckCount { passes: 0, fails: 1 });
        assert_eq!((rows[1].client, rows[1].failed), (Client::Claude, 1));
        assert_eq!(rows[1].commands["npm test"], CheckCount { passes: 0, fails: 1 });
        assert!(rows[2].day.is_empty());
        look(&mut a, &[], false, &|_| true);
        assert_eq!(a.scan.verification, Some(vec![]));
    }
    #[test]
    fn a_look_counts_the_sessions() {
        let desk = Desk::new("count");
        let mut a = agent(&desk);
        a.scan.examples = Some(4.0);
        let claude = Fact { client: Client::Claude, limited: Some(true), ..fact("2", &[], &[]) };
        let old = Fact { day: String::new(), ..fact("3", &[], &[]) };
        look(&mut a, &[fact("1", &[], &[]), claude, old], false, &|_| true);
        let totals = |claude, codex| {
            Each::new(|c| match c {
                Client::Claude => claude,
                Client::Codex => codex,
                _ => 0.0,
            })
        };
        assert_eq!((a.scan.totals.clone(), a.scan.limited), (totals(1.0, 2.0), 1.0));
        assert_eq!(a.scan.daily.get("2026-12-01"), Some(&totals(1.0, 1.0)));
        assert_eq!((a.scan.daily.len(), a.scan.examples), (1, Some(4.0)));
        assert_eq!((at_day("1970-01-02"), at_day("no day")), (86_400_000.0, 0.0));
    }
    #[test]
    fn what_the_user_said_most_often_is_proposed_first() {
        let desk = Desk::new("said");
        let mut a = agent(&desk);
        let (tabs, bun) = ("Always use tabs", "Always use bun");
        let facts = [
            fact("1", &[], &[tabs]),
            Fact { at: Some(5.0), ..fact("2", &[], &[bun]) },
            Fact { at: Some(9.0), ..fact("3", &[], &[bun]) },
        ];
        look(&mut a, &facts, false, &|_| true);
        let texts: Vec<_> = a.pending.iter().map(|n| (&*n.text, n.at.unwrap())).collect();
        assert_eq!(texts, [(bun, 9.0), (tabs, at_day("2026-12-01"))]);
        assert!(a.policy.rules.is_empty() && a.events[0].kind == "pending");
        // The logs of the other sessions are gone, and with them what only they said.
        look(&mut a, &facts[..1], false, &|_| true);
        assert_eq!((a.pending.len(), &*a.events[0].detail), (1, "1"));
        a.grow = Some(Grow { sessions: Some(true), ..Grow::default() });
        look(&mut a, &facts, false, &|_| true);
        assert_eq!((a.pending.len(), a.policy.rules.len(), a.rev), (0, 2, 1.0));
        let grown = a.events.iter().find(|e| e.kind == "growRules").unwrap();
        assert_eq!(grown.detail, "+2 ~0 -0");
    }
    #[test]
    fn a_command_that_the_project_no_longer_has_teaches_nothing() {
        let desk = Desk::new("useless");
        let mut a = agent(&desk);
        a.grow = Some(Grow { sessions: Some(true), ..Grow::default() });
        let example = |expected: &str| ProofExample {
            id: "e".into(),
            client: Client::Codex,
            expected: expected.into(),
            before: None,
            after: None,
        };
        let skill = |name: &str, expected: &str| Skill {
            proof: Some(Proof { examples: Some(vec![example(expected)]), ..Proof::default() }),
            name: name.into(),
            description: "d".into(),
            body: "b".into(),
            source_trajectories: vec![],
            origin: Origin::Sleep,
            auto: Some(true),
            file: None,
            baseline: None,
            candidate: None,
            validation: None,
        };
        a.policy.skills = Some(vec![skill("good", "npm test"), skill("old", "npm run lint")]);
        let checks = [("npm test", true), ("npm run lint", true)];
        let facts = [fact("1", &checks, &[]), fact("2", &checks, &[])];
        look(&mut a, &facts, false, &|command| command == "npm test");
        assert_eq!(automatic(&a), ["npm test"]);
        assert_eq!((a.policy.skills().len(), &*a.policy.skills()[0].name), (1, "good"));
        assert_eq!((&*a.events[0].kind, a.rev), ("growSessions", 1.0));
    }
}
