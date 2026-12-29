//! One skill from the sessions of a project: how to check work in it.
use super::{
    documents::{apply, unchanged},
    engine::execute,
};
use crate::{
    contracts::limit,
    fault,
    fault::Res,
    helpers::fields,
    history::Fact,
    home::World,
    rules::{command, fits, rule},
    schema,
    types::{now, Agent, Gaps, Origin, Proof, ProofExample, Trial, TrialExample, TrialState},
};
use fledgent_js as js;
use indexmap::IndexMap;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

/// How the engine starts a question whose answer is one command.
pub fn asks_for_command(prompt: &str) -> bool {
    prompt.starts_with("This is a text-only replay.")
}
/// The sessions that can teach a skill, and why the others cannot.
pub fn evidence(facts: &[Fact]) -> (Vec<TrialExample>, Gaps) {
    let mut all: IndexMap<String, TrialExample> = IndexMap::new();
    let mut conflict = HashSet::new();
    let mut gaps = Gaps { quiet: 0.0, unproven: 0.0, unmatched: 0.0 };
    let mut passes: HashMap<&str, usize> = HashMap::new();
    for (check, ok) in facts.iter().flat_map(|f| &f.checks) {
        if *ok {
            *passes.entry(check).or_default() += 1;
        }
    }
    for f in facts.iter().filter(|f| f.limited != Some(true)) {
        let Some(intent) = f.intent.as_ref().filter(|text| rule(text).is_some()) else {
            gaps.quiet += 1.0;
            continue;
        };
        let passed = f.checks.iter().filter(|(check, ok)| **ok && command(check).is_some());
        let passed: Vec<&str> = passed.map(|(check, _)| &**check).collect();
        // When several checks passed, the one this project passes most often is its usual check.
        let mut answers: Vec<&str> = passed.iter().copied().filter(|c| fits(intent, c)).collect();
        answers.sort_by(|x, y| passes[y].cmp(&passes[x]).then_with(|| js::compare(x, y, false)));
        let Some(expected) = answers.first() else {
            *(if passed.is_empty() { &mut gaps.unproven } else { &mut gaps.unmatched }) += 1.0;
            continue;
        };
        let words =
            js::pattern!(r"[^\p{L}\p{N}]+").replace_all(&intent.to_lowercase(), " ").into_owned();
        let words = js::trim(&words).to_owned();
        // The same words must not be in both the training and the check sessions.
        let known = all.get(&words);
        gaps.unmatched += f64::from(u8::from(known.is_some()));
        if known.is_some_and(|known| known.expected != *expected) {
            conflict.insert(words);
            continue;
        }
        let (id, client) = (f.sid.clone(), f.client);
        let (intent, expected) = (intent.clone(), expected.to_string());
        all.insert(words, TrialExample { client, id, intent, expected });
    }
    for words in conflict {
        gaps.unmatched += f64::from(u8::from(all.shift_remove(&words).is_some()));
    }
    let rows: Vec<TrialExample> = all.into_values().collect();
    (rows[rows.len().saturating_sub(12)..].to_vec(), gaps)
}
/// Whether these are answers to all questions of the draft that waits.
fn complete(a: &Agent, old: Option<&Trial>, reply: &IndexMap<String, String>) -> Res<()> {
    let old = old.filter(|old| old.state == TrialState::Waiting && old.rev == a.rev);
    let old = old.ok_or_else(|| fault!("runChanged"))?;
    if reply.len() != old.requests.len() || old.requests.iter().any(|q| !reply.contains_key(&q.id))
    {
        return Err(fault!("answersIncomplete"));
    }
    for q in &old.requests {
        let text = &reply[&q.id];
        if asks_for_command(&q.prompt) && text != "UNKNOWN" && command(text).is_none() {
            return Err(fault!("answerInvalid"));
        }
    }
    Ok(())
}
/// Starts a draft from the sessions, or goes on with one when its questions are answered. The
/// answers come from a client, and only after the user has agreed.
pub fn optimize(
    world: &World,
    a: &Agent,
    facts: &[Fact],
    reply: Option<&IndexMap<String, String>>,
) -> Res<Trial> {
    let old = a.trial.as_ref();
    match reply {
        Some(reply) => complete(a, old, reply)?,
        None if old.is_some() => return Err(fault!("draftOpen")),
        None => {}
    }
    let rows = old.map_or_else(|| evidence(facts).0, |old| old.examples.clone());
    if rows.len() < limit("minExamples") {
        return Err(fault!("sessionsInsufficient"));
    }
    let round = old.map_or(0.0, |old| old.round) + 1.0;
    if round > limit("maxRounds") as f64 {
        return Err(fault!("roundLimit"));
    }
    let mut answers = old.map(|old| old.answers.clone()).unwrap_or_default();
    answers.extend(reply.into_iter().flatten().map(|(id, text)| (id.clone(), text.clone())));
    let p = &a.policy;
    let initial = p.skills().iter().find(|s| s.origin == Origin::Sleep).map(|s| &*s.body);
    let initial = initial
        .filter(|body| !body.is_empty())
        .unwrap_or("Verify changes using the appropriate repository checks.");
    let checks = p.checks.iter().chain(&p.automatic).map(|c| &*c.command);
    let memory: Vec<&str> = p.rules.iter().map(|n| &*n.text).chain(checks).collect();
    let out = execute(
        world,
        a,
        &json!({
            "mode": "sleep", "initial": initial, "memory": memory.join("\n"), "examples": rows,
            "answers": answers, "agent": a.id, "name": format!("verify-{}", js::cut(&a.name, 36))
        }),
    )?;
    let before = old.and_then(|old| old.proof.as_ref());
    let example = |row: &TrialExample| {
        let measured = out["measurements"].as_array().into_iter().flatten();
        let measured = measured.into_iter().find(|m| m["id"] == *row.id);
        let of = |key: &str| measured.and_then(|m| m[key].as_f64());
        ProofExample {
            id: row.id.clone(),
            client: row.client,
            expected: row.expected.clone(),
            before: of("before"),
            after: of("after"),
        }
    };
    let proof = Proof {
        at: before.map_or_else(now, |p| p.at),
        input_rev: a.rev,
        processed: if old.is_some() {
            before.and_then(|p| p.processed)
        } else {
            Some(facts.len() as f64)
        },
        rounds: Some(round),
        gate: out["gate"].as_str().map(str::to_owned),
        changed: out["changed"].as_f64(),
        rejected: out["rejected"].as_f64(),
        examples: Some(rows.iter().map(example).collect()),
        ..Proof::default()
    };
    let waiting = out["state"] == "waiting";
    let mut all = fields(&out);
    all.insert("mode".into(), "sleep".into());
    if let Some(auto) = old.and_then(|old| old.auto) {
        all.insert("auto".into(), auto.into());
    }
    let skill = js::truthy(out.get("skill")).then(|| {
        let mut skill = fields(&out["skill"]);
        for key in ["baseline", "candidate", "validation"] {
            if let Some(v) = out.get(key) {
                skill.insert(key.into(), v.clone());
            }
        }
        skill.insert("proof".into(), json!(proof));
        skill.insert("origin".into(), "sleep".into());
        Value::from(skill)
    });
    all.shift_remove("skill");
    all.extend(skill.map(|skill| ("skill".to_owned(), skill)));
    all.extend(fields(json!({
        "proof": proof, "round": round, "rev": a.rev,
        "examples": if waiting { json!(rows) } else { json!([]) },
        "answers": if waiting { json!(answers) } else { json!({}) }
    })));
    let trial: Trial = schema::read("Trial", all.into())?;
    if trial.validation.is_empty() || trial.train.iter().any(|s| trial.validation.contains(s)) {
        return Err(fault!("sessionsOverlap"));
    }
    let better = trial.candidate.zip(trial.baseline).is_some_and(|(after, before)| after > before);
    if trial.state == TrialState::Review && (!better || trial.skill.is_none()) {
        return Err(fault!("noImprovement"));
    }
    Ok(trial)
}
/// The user takes the draft or turns it down.
pub fn resolve(a: &mut Agent, accept: bool) -> Res<()> {
    let t = a.trial.as_ref().ok_or_else(|| fault!("draftMissing"))?;
    if accept {
        let good = t.rev == a.rev && t.state == TrialState::Review;
        let skill = t.skill.clone().filter(|_| good).ok_or_else(|| fault!("draftOutdated"))?;
        unchanged(a, &skill)?;
        apply(a, &skill, None)?;
    } else {
        let mode = t.mode.name();
        a.event("discard", mode);
    }
    a.trial = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::Client;
    fn fact(sid: &str, intent: &str, checks: &[(&str, bool)]) -> Fact {
        Fact {
            sid: sid.into(),
            client: Client::Claude,
            day: "2026-01-01".into(),
            at: None,
            checks: checks.iter().map(|(c, ok)| (c.to_string(), *ok)).collect(),
            rules: vec![],
            limited: None,
            intent: Some(intent.into()).filter(|t: &String| !t.is_empty()),
            asked: None,
        }
    }
    #[test]
    fn a_session_is_an_example_when_a_passing_check_answers_it() {
        let test = [("pnpm test", true)];
        let both = [("pnpm lint", true), ("pnpm test", true)];
        let mut limited = fact("6", "run the tests now", &test);
        limited.limited = Some(true);
        let facts = [
            fact("1", "please merge the work", &both),
            fact("2", "run the tests now", &test),
            fact("3", "", &test),
            fact("4", "check the lint again", &test),
            fact("5", "run all the tests", &[("pnpm test", false)]),
            limited,
        ];
        let (rows, gaps) = evidence(&facts);
        // Both checks fit a merge. The tests pass more often here.
        let found: Vec<_> = rows.iter().map(|r| (&*r.id, &*r.expected)).collect();
        assert_eq!(found, [("1", "pnpm test"), ("2", "pnpm test")]);
        assert_eq!((gaps.quiet, gaps.unmatched, gaps.unproven), (1.0, 1.0, 1.0));
    }
    #[test]
    fn the_same_request_with_two_answers_is_no_example() {
        let facts = [
            fact("1", "Commit this work!", &[("pnpm test", true)]),
            fact("2", "commit this work", &[("pnpm lint", true)]),
            fact("3", "commit it all now", &[("pnpm test", true)]),
        ];
        let (rows, gaps) = evidence(&facts);
        assert_eq!((rows.len(), gaps.unmatched), (1, 2.0));
    }
    #[test]
    fn requests_that_finish_a_change_count_as_examples() {
        let check = ("npm run check", true);
        let facts = [
            fact("1", "Create a PR for the login change", &[check]),
            fact("2", "Merge the branch after the review", &[check, ("npm run lint", true)]),
            fact("3", "Run the tests for the menu", &[("npm test", true)]),
            fact("4", "Why was the release so slow", &[check]),
        ];
        let (rows, gaps) = evidence(&facts);
        let found: Vec<_> = rows.iter().map(|r| &*r.expected).collect();
        assert_eq!(found, ["npm run check", "npm run check", "npm test"]);
        assert_eq!((gaps.quiet, gaps.unmatched, gaps.unproven), (0.0, 1.0, 0.0));
    }
    #[test]
    fn the_request_that_the_app_suggests_really_counts() {
        for locale in ["en", "vi"] {
            let own = env!("CARGO_MANIFEST_DIR");
            let file = format!("{own}/../../packages/i18n/locales/{locale}/result.ts");
            let text = std::fs::read_to_string(file).unwrap();
            let ask = js::pattern!(r"howExample: '([^']+)'").captures(&text).unwrap();
            assert!(crate::history::asks(&ask[1]), "{}", &ask[1]);
            for command in [
                "npm test",
                "npm run check",
                "pnpm lint",
                "npm run build",
                "npm run typecheck",
                "cargo test",
            ] {
                let (rows, _) = evidence(&[fact("1", &ask[1], &[(command, true)])]);
                assert_eq!(rows.first().map(|r| &*r.expected), Some(command), "{}", &ask[1]);
            }
        }
    }
}
