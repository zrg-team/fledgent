//! Reading sessions and documents, and what an agent learns from them.
use super::Service;
use crate::{
    agent::create,
    fault,
    fault::{Res, Text},
    helpers::{fields, Follow},
    history::collect,
    learning::{
        documents::{keep, study, Want},
        grow::{run_test, script_exists, settle, testable},
        learn,
        optimize::{evidence, optimize},
        rules::take_over,
        Input,
    },
    paths::{dirname, join, real, relative},
    project::{hash, member, short},
    rules::{command, rule},
    schema,
    types::{now, Agent, Check, Client, Grow, NoteSource, Origin, TrialState},
};
use fledgent_js as js;
use serde::Deserialize;
use serde_json::json;
use std::{collections::BTreeMap, fs};

/// What came of a convention that an agent noted.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Noted {
    /// It is there already, or the user does not want it.
    Known,
    Waits,
    Published,
}
/// `Read` saves what history shows. `Learn` also drafts a skill when there are enough examples.
/// `Watch` does so for changed evidence only, and only if the user chose it. An agent that may learn
/// by itself also tests and applies the skill. `Open` is a `Read` that the app starts when the user
/// opens the agent, so it must not get in the way of anything.
#[derive(Clone, Copy, PartialEq)]
pub enum Mode {
    Read,
    Open,
    Learn,
    Watch,
}
fn is_there(a: &Agent) -> Res<()> {
    let same = real(&a.root).is_ok_and(|root| root == a.root);
    (same && member(&a.root, &a.root)).then_some(()).ok_or_else(|| fault!("folderUnavailable"))
}
/// A change of instructions that a waiting draft does not depend on.
pub fn unaffected<T>(x: &mut Agent, change: impl FnOnce(&mut Agent) -> Res<T>) -> Res<T> {
    let rev = x.rev;
    let done = change(x)?;
    if let Some(trial) = x.trial.as_mut().filter(|trial| trial.rev == rev) {
        trial.rev = x.rev;
    }
    Ok(done)
}
impl Service {
    fn refresh(&self, x: &mut Agent) -> Res<()> {
        crate::clients::profile::refresh(&self.world, x)
    }
    /// A change of document skills. Skills of one run share a version, so the change itself can tell
    /// that there was one.
    pub fn followed(&self, x: &mut Agent, change: impl FnOnce(&mut Agent) -> Res<bool>) -> Res<()> {
        let rev = x.rev;
        if unaffected(x, change)? || x.rev != rev {
            self.refresh(x)?;
        }
        Ok(())
    }
    pub fn scan(&self, a: &Agent, source: &str, mode: Mode, report: Option<Follow>) -> Res<()> {
        is_there(a)?;
        let learns = |a: &Agent| a.grow.as_ref().is_some_and(|g| g.sessions == Some(true));
        let (watch, alone) = (mode == Mode::Watch, learns(a));
        let mut prepare = a.trial.is_none() && mode == Mode::Learn;
        let read =
            |prepare| collect(&self.world, &*self.pool.get()?, a, source, watch, prepare, report);
        let mut input = read(prepare)?;
        if watch && a.trial.is_none() && (a.sleep_auto == Some(true) || alone) {
            // Requests are not cached, and reading those sessions in full takes a while.
            let asked = input.facts.iter().filter(|f| f.asked == Some(true) || f.intent.is_some());
            let asked: Vec<_> = asked.map(|f| json!([f.sid, f.checks])).collect();
            let key = hash(js::text(&asked));
            if self.looked.lock().insert(a.id.clone(), key.clone()) != Some(key) {
                prepare = true;
                input = read(prepare)?;
            }
        }
        // Requests are not cached, so only a full read can count the examples.
        let found = (!watch || prepare).then(|| evidence(&input.facts));
        let (rows, gaps) = found.map_or((None, None), |(rows, gaps)| (Some(rows), Some(gaps)));
        let works = script_exists(&a.root);
        let (saved, ()) = self.commit(&a.id, |x| {
            let (rev, first) = (x.rev, x.scan.at == 0.0);
            let input = Input {
                facts: &input.facts,
                missing: input.missing.clone(),
                skipped: input.skipped,
                children: input.children,
                examples: rows.as_ref().map(|rows| rows.len() as f64),
                gaps: gaps.clone(),
                hold: mode == Mode::Open && x.trial.is_some(),
                works: &works,
            };
            let count = input.facts.len().to_string();
            learn(x, input)?;
            if if mode == Mode::Open { first } else { !watch } {
                x.event("scan", &count);
            }
            if watch {
                x.settings.poll = now();
                x.settings.error = Text::default();
            }
            if rev == x.rev {
                // The folder may have been unavailable when the app started.
                if matches!(mode, Mode::Open | Mode::Watch) {
                    crate::clients::profile::auto_refresh(&self.world, x);
                }
                return Ok(());
            }
            self.refresh(x)?;
            let now = x.rev;
            let Some(trial) = &mut x.trial else { return Ok(()) };
            // A draft from a document does not depend on what sessions teach.
            if trial.mode == Origin::Resource && trial.rev == rev {
                trial.rev = now;
            }
            if trial.auto == Some(true) && trial.rev != now {
                x.trial = None;
                self.looked.lock().remove(&x.id);
            }
            Ok(())
        })?;
        let enough = crate::contracts::limit("minExamples");
        let rows = rows.filter(|rows| prepare && rows.len() >= enough);
        let Some(rows) = rows.filter(|_| saved.trial.is_none()) else { return Ok(()) };
        let fingerprint = hash(js::text(&rows));
        let wanted = match alone {
            true => testable(&saved, rows.iter().map(|row| &*row.id)),
            false => saved.sleep_fingerprint.as_ref() != Some(&fingerprint),
        };
        if watch && !wanted {
            return Ok(());
        }
        if let Some(report) = report {
            report(fields(json!({ "phase": "engine" })));
        }
        // This only drafts. No model request is sent before the user confirms it.
        let (trial, problem) = match optimize(&self.world, &saved, &input.facts, None) {
            Ok(trial) => (Some(trial), None),
            Err(e) if watch => (None, Some(e.0)),
            Err(e) => return Err(e),
        };
        self.commit(&a.id, |x| {
            let own = learns(x);
            // The user can have changed the agent meanwhile. The next scan then tries again.
            if x.trial.is_some()
                || x.rev != saved.rev
                || (watch && x.sleep_auto != Some(true) && !own)
            {
                return Ok(());
            }
            x.sleep_fingerprint = Some(fingerprint);
            x.sleep_error = Some(problem.unwrap_or_default());
            let Some(mut trial) = trial else { return Ok(()) };
            if own {
                trial.auto = Some(true);
                // The user asked for this one, so it does not wait for the next day.
                if let Some(grow) = x.grow.as_mut().filter(|_| !watch) {
                    grow.tested = Some(0.0);
                }
            }
            x.trial = Some(trial);
            x.event("trial", "SkillOpt-Sleep · waiting");
            Ok(())
        })?;
        Ok(())
    }
    pub fn read_documents(&self, a: &Agent, want: &Want, report: Option<Follow>) -> Res<()> {
        is_there(a)?;
        let found = study(&self.world, a, want, report)?;
        self.commit(&a.id, |x| {
            self.followed(x, |x| {
                keep(x, found);
                Ok(false)
            })
        })?;
        Ok(())
    }
    /// What a finished test of a draft from sessions means for the agent. True when it was added.
    pub fn finish(&self, id: &str) -> Res<bool> {
        let (_, added) = self.commit(id, |x| {
            let rev = x.rev;
            let added = settle(x)?;
            if x.rev != rev {
                self.refresh(x)?;
            }
            Ok(added)
        })?;
        Ok(added)
    }
    /// Has a client test the skill draft of an agent that may learn by itself.
    pub fn test(&self, a: &Agent, generation: &str) -> Res<()> {
        let mut problem = None;
        if a.trial.as_ref().is_some_and(|trial| trial.state == TrialState::Waiting) {
            self.commit(&a.id, |x| {
                x.grow = Some(Grow { tested: Some(now()), ..x.grow.take().unwrap_or_default() });
                Ok(())
            })?;
            let alive =
                || self.pool.get().and_then(|store| store.beat(&a.id, generation)).unwrap_or(true);
            problem = run_test(&self.world, a, alive).err();
        }
        // The test adds the skill itself. This is for one that ended before learning was turned on.
        let Some(problem) = problem else { return self.finish(&a.id).map(|_| ()) };
        self.commit(&a.id, |x| {
            // Without a draft there is nothing to try again: the user dropped it during the test.
            let learns = x.grow.as_ref().is_some_and(|g| g.sessions == Some(true));
            if learns && x.trial.is_some() {
                x.sleep_error = Some(problem.0);
            }
            Ok(())
        })?;
        Ok(())
    }
    /// A change of what waits. What the user allows without a question has it at once.
    fn propose(&self, x: &mut Agent, change: impl FnOnce(&mut Agent) -> Res<()>) -> Res<()> {
        self.followed(x, |x| {
            change(x)?;
            take_over(x);
            Ok(false)
        })
    }
    /// A convention that an agent proposes itself. `Known` when nothing has come of it.
    pub fn note(&self, a: &Agent, text: &str) -> Res<Noted> {
        if !a.settings.enabled {
            return Err(fault!("learningRequired"));
        }
        // The background can have saved since this agent was read. The note still has to arrive.
        let (_, noted) = self.commit(&a.id, |x| {
            let mut new = None;
            self.propose(x, |x| {
                new = x.propose(text, NoteSource::Agent, &[], None)?;
                if let Some(id) = &new {
                    x.event("note", id);
                }
                Ok(())
            })?;
            let Some(id) = new else { return Ok(Noted::Known) };
            let has = x.policy.rules.iter().any(|n| n.id == id);
            Ok(if has { Noted::Published } else { Noted::Waits })
        })?;
        Ok(noted)
    }
    /// Reads the conventions in one file.
    pub fn resource(&self, a: &Agent, value: &str) -> Res<()> {
        let file = real(value)?;
        let fits = member(&a.root, &dirname(&file))
            && js::pattern!(r"(?i)\.(md|txt)$").is_match(&file)
            && fs::metadata(&file)?.len() <= 1 << 20;
        if !fits {
            return Err(fault!("resourceInvalid"));
        }
        let (name, text) = (relative(&a.root, &file), fs::read(&file)?);
        self.pool.get()?.change(&a.id, a.version, |x| {
            self.propose(x, |x| {
                let before = x.pending.len();
                for line in String::from_utf8_lossy(&text).split('\n') {
                    let line = line.strip_suffix('\r').unwrap_or(line);
                    let said = js::pattern!(r"(?i)^\s*(?:[-*]\s+)?(?:rule|quy ước)\s*:\s*(.+)$");
                    let Some(said) = said.captures(line) else { continue };
                    if crate::rules::project_rule(&said[1], NoteSource::Resource).is_some() {
                        x.propose(&said[1], NoteSource::Resource, &[], Some(name.clone()))?;
                    }
                }
                let new = x.pending.len() - before;
                x.event("resource", &format!("{name} · {new}"));
                Ok(())
            })
        })?;
        Ok(())
    }
    /// Takes over the agent of a folder from the older Python app, version 0.4.
    pub fn migrate(&self, root: &str) -> Res<Agent> {
        #[derive(Deserialize)]
        struct Legacy {
            root: String,
            name: Option<String>,
            client: Option<String>,
            revision: Option<f64>,
            approved: Option<BTreeMap<String, Command>>,
            pending: Option<indexmap::IndexMap<String, Note>>,
            adopted: Option<indexmap::IndexMap<String, Note>>,
            blocked_checks: Option<Vec<String>>,
        }
        #[derive(Deserialize)]
        struct Command {
            command: String,
        }
        #[derive(Deserialize)]
        struct Note {
            text: String,
        }
        let usual = join(&[&self.world.home, ".repoagent"]);
        let dir = self.world.var("REPOAGENT_HOME").unwrap_or(&usual);
        let root = real(root)?;
        let mut names: Vec<String> = fs::read_dir(dir)?
            .flatten()
            .filter(|e| e.file_type().is_ok_and(|kind| kind.is_file()))
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|name| js::pattern!(r"^[a-f0-9]{16}\.json$").is_match(name))
            .collect();
        names.sort_unstable();
        for name in names {
            let text = fs::read_to_string(join(&[dir, &name]))?;
            let v: Legacy = schema::read("Legacy", js::parse(&text)?)?;
            if !relative(&root, &v.root).is_empty() {
                continue;
            }
            let name = v.name.filter(|name| schema::fits("slug", name));
            let name = name.unwrap_or_else(|| format!("repo-{}", &short(&root)[..8]));
            let client = v.client.and_then(|c| Client::of(&c)).unwrap_or(Client::Claude);
            let mut a = create(&root, &name, client)?;
            a.rev = v.revision.unwrap_or(0.0);
            for Command { command: c } in v.approved.into_iter().flatten().map(|(_, c)| c) {
                if command(&c) == Some(&*c) {
                    let (passes, fails, sessions) = (0.0, 0.0, vec![]);
                    let check = Check { id: short(&c), command: c, passes, fails, sessions };
                    a.policy.checks.push(check);
                }
            }
            a.policy.blocked = v.blocked_checks.unwrap_or_default();
            for (_, n) in v.adopted.into_iter().flatten() {
                if rule(&n.text).is_some() {
                    let new = a.propose(&n.text, NoteSource::Import, &[], None)?;
                    a.policy.rules.extend(new.and_then(|_| a.pending.pop()));
                }
            }
            for (_, n) in v.pending.into_iter().flatten() {
                if rule(&n.text).is_some() {
                    a.propose(&n.text, NoteSource::Import, &[], None)?;
                }
            }
            a.event("import", "v0.4");
            self.pool.get()?.add(&a)?;
            return Ok(a);
        }
        Err(fault!("legacyMissing"))
    }
}
