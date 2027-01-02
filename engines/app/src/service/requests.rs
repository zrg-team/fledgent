//! Requests that change something: an agent, the storage, a memory or the keys.
use super::{
    apps,
    asks::{read, New, Request, Spec, Subject},
    learn::{unaffected, Mode},
    Own, Service,
};
use crate::{
    agent::Review,
    clients::{
        calls::list_tools,
        open::launch,
        profile::{auto_refresh, connect, refresh},
        routes::{routing, switch, use_own, Seen},
        start::executable,
        vault,
    },
    contracts::limit,
    fault,
    fault::Res,
    helpers::{fields, Follow},
    history::{collect, Limits},
    learning::{
        documents::{compatible_room, configure, decide, distill, refuse, settled, stop, Want},
        grow::allow,
        optimize::{optimize, resolve},
        rules::take_over,
        runs,
        trial::{chance, try_skill},
    },
    paths::real,
    programs::Stop,
    project::{check_root, member},
    skills,
    terminal::{About, Kind, Task},
    types::{now, Agent, Client, Note, OnDemand, Skill, SkillTest, TrialState},
    written::Choice,
};
use fledgent_js as js;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    },
};

/// The answer of a client to one question of a skill test is never longer than this.
const LONGEST_ANSWER: usize = 24_000;

/// Takes learned skills out of the profile. The user can undo it.
fn forget_learned(x: &mut Agent, names: &[String]) {
    x.checkpoint();
    let named = |s: &Skill| names.contains(&s.name);
    let gone: Vec<Skill> = x.policy.skills().iter().filter(|s| named(s)).cloned().collect();
    // The agent must not write the same text again by itself.
    refuse(x, &gone);
    if let Some(all) = &mut x.policy.skills {
        all.retain(|s| !named(s));
    }
}
impl Service {
    pub fn apply(self: &Arc<Self>, raw: Value) -> Res<Option<Own>> {
        self.apply_when(raw, &|| {})
    }
    /// `begun` is called as soon as it is clear that the user has seen the version that this changes.
    /// The next request can then begin without getting in the way of this one.
    pub fn apply_when(self: &Arc<Self>, raw: Value, begun: &dyn Fn()) -> Res<Option<Own>> {
        let (r, known): (Request, Value) = read("Request", raw)?;
        let subject = Subject::deserialize(&known)?;
        match r {
            Request::List => {}
            Request::LockVault => self.vault.lock().lock(),
            Request::Create(New { name, root, client, icon, make, files, agreed }) => {
                let client = client.map_or_else(|| self.suggested(), Ok)?;
                let add = |root: &str| {
                    let (a, had_files) = self.add(root, &name, client, icon)?;
                    let Some(to) = files.filter(|to| *to != Choice::Managed) else { return Ok(()) };
                    // Somebody who has chosen a place gets it, or hears why before anything is there.
                    let agreed = agreed.unwrap_or_default();
                    self.start_files(&a.id, to, agreed).inspect_err(|_| {
                        drop(match had_files {
                            true => self.pool.get().and_then(|store| store.let_go(&a.id)),
                            false => self.remove(&a),
                        });
                    })
                };
                let Some(make) = make else { return add(&root).map(|()| None) };
                let git = if make.git {
                    let roots = self.pool.get()?.roots()?.into_iter().map(|(_, root)| root);
                    let roots: Vec<String> = roots.collect();
                    skills::find_programs(&self.world, &["git"], &roots)?.swap_remove("git")
                } else {
                    None
                };
                apps::in_new_folder(&self.world, &root, git.as_ref().map(|git| &*git.path), add)?;
            }
            Request::Price { rate, remove } => {
                self.pool.get()?.set_rate(rate, remove == Some(true))?;
            }
            Request::CostScan { all, live, auto } => {
                begun();
                let only = match all {
                    true => None,
                    false => Some(self.agent(subject.id.as_deref().unwrap_or_default())?),
                };
                let id = only.as_ref().map(|a| a.id.clone());
                self.follow(&subject.op, id.as_deref(), auto == Some(true), |report| {
                    self.read_costs(only, live == Some(true), report)
                })?;
            }
            Request::StorageChange { .. } | Request::StorageClean { .. } => {
                let done = self.follow(&subject.op, None, false, |report| {
                    self.storage.change(self, &r, &self.programs()?, report)
                })?;
                return Ok(Some(Own::Storage(done)));
            }
            Request::MemorySave
            | Request::MemoryRemove
            | Request::MemoryRestore { .. }
            | Request::MemorySwitch { .. }
            | Request::MemoryLook { .. }
            | Request::MemoryStop
            | Request::MemoryApply { .. }
            | Request::MemoryLeave { .. }
            | Request::MemoryAuto(_) => {
                return Ok(Some(Own::Memory(self.memory.change(self, &r, known)?)));
            }
            r => {
                let a = self.agent(subject.id.as_deref().unwrap_or_default())?;
                if subject.version != Some(a.version) {
                    return Err(fault!("versionChanged"));
                }
                begun();
                if let Request::SyncShare { on } = r {
                    return Ok(Some(Own::Memory(self.share_memory(&a, on)?)));
                }
                if let Request::SetUp(all) = r {
                    return Ok(Some(Own::Sync(self.set_up(&a, all)?)));
                }
                if subject.op.starts_with("sync") {
                    return Ok(Some(Own::Sync(self.change_alike(&a, r)?)));
                }
                self.apply_to(a, r, &subject.op)?;
            }
        }
        Ok(None)
    }
    /// Saves what each agent has used, or only one.
    fn read_costs(&self, only: Option<Agent>, live: bool, report: Follow) -> Res<()> {
        let live = if live { Limits::Always } else { Limits::Never };
        let mut found = self.usage(true, live, Some(report))?;
        let rows = found["rows"].take();
        let rows = rows.as_array().map(Vec::as_slice).unwrap_or_default();
        let store = self.pool.get()?;
        for a in only.map_or_else(|| store.list(), |a| Ok(vec![a]))? {
            let there = member(&a.root, &a.root) && real(&a.root).is_ok_and(|root| root == a.root);
            let report = if there {
                let own = rows.iter().filter(|row| row["agent"] == *a.id);
                let own: Vec<&Value> = own.collect();
                let at = found["at"].as_f64().unwrap_or_else(now);
                let unmetered = found["unmetered"][&a.id].as_f64().unwrap_or(0.0);
                json!({
                    "at": at, "rows": own, "skipped": found["skipped"],
                    "missing": found["missing"], "unmetered": unmetered
                })
            } else {
                let none = json!({
                    "at": 0, "rows": [], "skipped": 0, "missing": [], "unmetered": 0
                });
                let mut old = store.report(&a.id)?.unwrap_or(none);
                old["unavailable"] = true.into();
                old
            };
            store.save_report(&a.id, report)?;
        }
        Ok(())
    }
    /// Changes the agent that the user has seen. One that has changed since stays as it is. This is
    /// always the first thing that a request saves, because a command asks again after that error.
    /// Whatever a request saves after it uses `commit`.
    fn change(&self, a: &Agent, then: impl FnOnce(&mut Agent) -> Res<()>) -> Res<Agent> {
        Ok(self.pool.get()?.change(&a.id, a.version, then)?.0)
    }
    fn apply_to(self: &Arc<Self>, a: Agent, r: Request, op: &str) -> Res<()> {
        let (world, id) = (&*self.world, Some(&*a.id));
        match r {
            Request::RelocateProject { root } => {
                if self.works.is_busy(&a.id) {
                    return Err(fault!("projectBusy"));
                }
                let moved = self.pool.get()?.relocate(&a, &root)?;
                self.previews.drop_all(self, &a.id);
                self.looked.lock().remove(&a.id);
                self.kits.expire();
                self.wake(&moved)?;
            }
            Request::RemoveAgent => self.remove(&a)?,
            Request::UnlockVault { passphrase } => {
                self.vault.lock().unlock(world, &passphrase)?;
            }
            Request::ChangePasscode { current, next } => {
                self.vault.lock().rotate(world, &current, &next)?;
            }
            Request::ForgetMcpKey { local_id } => vault::forget_key(world, &local_id)?,
            Request::DeleteMcp { local_id } => {
                vault::write(world, None, Some(&local_id), None, None)?;
            }
            Request::InstallServer { key, client } => {
                check_root(&a.root)?;
                let name = crate::clients::install::install(world, &a, &key, client)?;
                let said = format!("{name} · {}", client.name());
                self.commit(&a.id, |x| {
                    x.event("serverInstalled", &said);
                    Ok(())
                })?;
            }
            Request::SaveMcp(spec) => self.save_mcp(&a, &spec)?,
            Request::RouteTools { key } => {
                let tools = list_tools(world, &a, &key, &self.vault)?;
                self.tools.lock().insert(key, tools);
            }
            Request::CheckSkills => self.follow(op, None, false, |report| {
                self.kits.load(world, &self.pool, true, Some(report))
            })?,
            Request::TestSkills { client, ids } => self.test_skills(&a, client, &ids)?,
            Request::KeepSkill { skill, keep } => {
                skills::keep(world, &skill, keep)?;
                self.kits.expire();
            }
            Request::InstallSkill { .. }
            | Request::RestoreSkill { .. }
            | Request::RemoveSkills { .. } => {
                check_root(&a.root)?;
                let done = self.change_skills(&a, r);
                self.kits.expire();
                done?;
            }
            Request::UseApp(order) => {
                check_root(&a.root)?;
                self.follow(op, id, false, |report| {
                    let found = apps::prepare(world, &a, &order, &self.kit_of(&a)?, report)?;
                    let place = self.shared_place(&a.id)?;
                    let found = (&found, place.as_ref());
                    self.commit(&a.id, |x| {
                        unaffected(x, |x| apps::adopt(world, x, &order, found, report))
                    })
                })?;
                self.kits.expire();
            }
            Request::DropApp(drop) => {
                let own = match drop.skills {
                    true => apps::own_skills(&a, &drop.app, &self.kit_of(&a)?),
                    false => vec![],
                };
                self.commit(&a.id, |x| unaffected(x, |x| apps::release(world, x, &drop)))?;
                if !own.is_empty() {
                    skills::remove(world, &a, &own)?;
                }
                self.kits.expire();
            }
            Request::SleepAuto { enabled } => {
                self.change(&a, |x| {
                    x.sleep_auto = Some(enabled);
                    (x.sleep_fingerprint, x.sleep_error) = (None, None);
                    x.event("sleepAuto", if enabled { "on" } else { "off" });
                    Ok(())
                })?;
            }
            Request::Sleep | Request::Answers { .. } | Request::Distill { .. } => {
                self.next_step(&a, r, op)?;
            }
            Request::ReadDocuments { add, file, topic } => {
                let want = Want { add: add.unwrap_or_default(), file, topic };
                self.follow(op, id, false, |report| self.read_documents(&a, &want, Some(report)))?;
            }
            Request::Documents { remove, every } => {
                let next = self.change(&a, |x| {
                    self.followed(x, |x| {
                        configure(x, remove.as_deref(), every);
                        Ok(false)
                    })
                })?;
                if every.is_some() {
                    self.wake(&next)?;
                }
            }
            Request::Grow { sessions, documents, now } => {
                let next = self.change(&a, |x| {
                    unaffected(x, |x| {
                        allow(x, sessions, documents);
                        take_over(x);
                        Ok(())
                    })?;
                    refresh(world, x)
                })?;
                let done = self.learn_now(
                    &next,
                    now == Some(true) && sessions == Some(true),
                    now == Some(true) && documents == Some(true),
                );
                self.wake(&self.agent(&a.id)?)?;
                done?;
            }
            Request::TestDrafts { names, client } => {
                if a.settings.allow_more_skills != Some(true)
                    && a.policy.skills().len() <= limit("maxSkills021")
                {
                    let mut all: HashSet<_> = a.policy.skills().iter().map(|s| &s.name).collect();
                    if let Some(documents) = &a.documents {
                        all.extend(
                            documents
                                .drafts
                                .iter()
                                .map(|d| &d.skill.name)
                                .filter(|n| names.contains(n)),
                        );
                    }
                    if all.len() > limit("maxSkills021") {
                        return Err(fault!("skillCompatibility"));
                    }
                }
                executable(world, &a.root, client, &a.root)?;
                let next = self.change(&a, |x| line_up(x, &names, client))?;
                self.rouse(&next)?;
            }
            Request::StopTests => {
                let next = self.change(&a, |x| {
                    if let Some(d) = &mut x.documents {
                        d.queue = None;
                    }
                    Ok(())
                })?;
                self.rouse(&next)?;
            }
            Request::Resolve { accept } => {
                // What the terminal shows belongs to the draft that ends here.
                self.terminals.drop_check(&a.id);
                self.change_skill(&a, |x| resolve(x, accept))?;
            }
            Request::DocumentDraft { names, accept } => {
                self.change_skill(&a, |x| decide(x, &names, accept))?;
            }
            Request::RemoveSkill { name } => self.change_skill(&a, |x| {
                if !x.policy.skills().iter().any(|s| s.name == name) {
                    return Err(fault!("skillNotFound"));
                }
                forget_learned(x, std::slice::from_ref(&name));
                x.event("removeSkill", &name);
                Ok(())
            })?,
            Request::Drive { client, limit, locale, size } => {
                let waits =
                    |t: &&crate::types::Trial| t.state == TrialState::Waiting && t.rev == a.rev;
                if a.trial.as_ref().filter(waits).is_none() {
                    return Err(fault!("noPendingRun"));
                }
                if !a.policy.skills().iter().any(|s| s.origin == crate::types::Origin::Sleep)
                    && a.policy.skills().len() == crate::contracts::limit("maxSkills021")
                    && compatible_room(&a) == 0
                {
                    return Err(fault!("skillCompatibility"));
                }
                executable(world, &a.root, client, &a.root)?;
                // The user has agreed in the app already, so the terminal does not ask again.
                let own = [&*world.app, "sleep", "drive", "--root", &a.root, "--client"];
                let mut run: Vec<String> = own.map(str::to_owned).to_vec();
                run.extend([client.name().to_owned(), "--confirm-usage".into()]);
                if let Some(limit) = limit {
                    run.extend(["--limit".to_owned(), limit.to_string()]);
                }
                self.terminals.start(Task {
                    about: About::new(&a.id, client),
                    kind: Kind::Check,
                    run,
                    cwd: a.root.clone(),
                    env: vec![("FLEDGENT_LOCALE".into(), locale.unwrap_or_default())],
                    size,
                })?;
            }
            Request::Launch { client, task, options } => {
                self.open_client(&a, client, false, |ticket| {
                    launch(world, &a, client, ticket, task.as_deref(), options)
                })?
            }
            Request::Scan { source, auto } => {
                let auto = auto == Some(true);
                self.follow(op, id, auto, |report| {
                    let mode = if auto { Mode::Open } else { Mode::Read };
                    self.scan(&a, &source, mode, Some(report))?;
                    // Counting the uses of skills reads every folder, so it does not hold up a
                    // first look.
                    if !auto {
                        self.count_uses(&a, report);
                    }
                    Ok(())
                })?;
            }
            Request::QuickLearn => self.follow(op, id, false, |report| {
                self.scan(&a, &a.settings.source, Mode::Learn, Some(report))?;
                self.count_uses(&a, report);
                Ok(())
            })?,
            Request::Auto { enabled, interval, source } => {
                let next = self.change(&a, |x| {
                    let set = &mut x.settings;
                    (set.enabled, set.interval, set.poll) = (enabled, interval, 0.0);
                    (set.source, set.error) = (source.clone(), Default::default());
                    if let Some(grow) = x.grow.as_mut().filter(|g| g.sessions == Some(true)) {
                        grow.sessions = Some(enabled);
                    }
                    refresh(world, x)?;
                    x.event(if enabled { "on" } else { "off" }, &source);
                    Ok(())
                })?;
                self.wake(&next)?;
            }
            r => {
                let store = self.pool.get()?;
                store.change(&a.id, a.version, |x| self.adjust(&store, x, r))?;
            }
        }
        Ok(())
    }
    /// Small changes of the agent itself.
    fn adjust(&self, store: &crate::store::Store, x: &mut Agent, r: Request) -> Res<()> {
        let world = &*self.world;
        match r {
            Request::Route { key, enabled } => {
                let name = switch(world, x, &key, enabled)?;
                x.event("route", &format!("{name} · {}", if enabled { "on" } else { "off" }));
            }
            Request::RestoreProfile { client, revision } => {
                crate::clients::profile::restore(world, x, client, &revision)?;
                if let Some(place) = store.shared_place(&x.id)? {
                    connect(world, x, client, Some(&place))?;
                }
                x.event("install", client.name());
            }
            Request::Install { client } => {
                connect(world, x, client, store.shared_place(&x.id)?.as_ref())?;
                x.event("install", client.name());
            }
            Request::RunDefaults { client, options, make_default } => {
                options.validate(client)?;
                if make_default {
                    x.client = client;
                }
                if options.model.is_none() && options.effort.is_none() {
                    x.settings.run_defaults.remove(&client);
                } else {
                    x.settings.run_defaults.insert(client, options);
                }
                x.event("runDefaults", client.name());
            }
            Request::AutoProfiles { enabled } => {
                x.settings.auto_profiles = Some(enabled);
                x.event("autoProfiles", if enabled { "on" } else { "off" });
                auto_refresh(world, x);
            }
            Request::SetIcon { icon } => x.icon = icon.filter(|icon| !icon.is_null()),
            Request::SetMode { mode } => x.mode = Some(mode),
            Request::Instructions { text, previous, decisions } => {
                let current = x.policy.instructions.as_deref().unwrap_or_default();
                if previous.as_deref().is_some_and(|p| p != current) {
                    return Err(fault!("versionChanged"));
                }
                if let Some(changes) = decisions {
                    self.review_guides(x, changes)?;
                }
                if text == x.policy.instructions.as_deref().unwrap_or_default() {
                    return Ok(());
                }
                let kind = if text.is_empty() { "cleared" } else { "set" };
                unaffected(x, |x| {
                    x.checkpoint();
                    x.policy.instructions = Some(text).filter(|text| !text.is_empty());
                    Ok(())
                })?;
                refresh(world, x)?;
                x.event("instructions", kind);
            }
            Request::Freehand { enabled } => {
                // The other feature stays as it is, also when it has followed this one until now.
                x.settings.on_demand = Some(x.on_demand());
                x.settings.freehand = Some(enabled);
                refresh(world, x)?;
                x.event(if enabled { "freehandOn" } else { "freehandOff" }, "");
            }
            Request::OnDemand { enabled } => {
                x.settings.freehand = Some(x.uses_freehand());
                x.settings.on_demand = Some(if enabled { OnDemand::All } else { OnDemand::Off });
                refresh(world, x)?;
                x.event(if enabled { "onDemandOn" } else { "onDemandOff" }, "");
            }
            Request::Messages { enabled } => {
                x.settings.messages = Some(enabled);
                if !enabled {
                    store.stop_messages(&x.id)?;
                }
                x.event(if enabled { "messagesOn" } else { "messagesOff" }, "");
            }
            Request::MessageLimit { most } => x.settings.message_limit = most,
            Request::AllowMoreSkills => x.settings.allow_more_skills = Some(true),
            Request::Builds { enabled } => x.settings.builds = Some(enabled),
            Request::ServerUse { key, used } => {
                let name = use_own(world, x, &key, used)?;
                refresh(world, x)?;
                x.event(if used { "serverUsed" } else { "serverUnused" }, &name);
            }
            Request::SkillUse { skills, used } => {
                let mut all = x.unused_skills.take().unwrap_or_default();
                all.retain(|known| !skills.contains(known));
                if !used {
                    all.extend(skills.iter().cloned());
                }
                x.unused_skills = Some(all).filter(|all| !all.is_empty());
                x.event(if used { "skillsUsed" } else { "skillsUnused" }, &skills.join(", "));
            }
            Request::Rollback => {
                let before = x.policy.skills().to_vec();
                store.rollback(x)?;
                let has: HashSet<(&str, &str)> =
                    x.policy.skills().iter().map(|s| (&*s.name, &*s.body)).collect();
                let gone = before.iter().filter(|s| !has.contains(&(&s.name, &s.body)));
                let gone: Vec<Skill> = gone.cloned().collect();
                refuse(x, &gone);
                settled(x);
                refresh(world, x)?;
            }
            Request::Review { action, key } => {
                let action = match &*action {
                    "adopt" => Review::Adopt,
                    "dismiss" => Review::Dismiss,
                    "approve" => Review::Approve,
                    _ => Review::Revoke,
                };
                // A draft of a skill does not depend on the conventions. A command it does.
                let is = |n: &Note| n.id == key;
                if x.pending.iter().any(is) || x.policy.rules.iter().any(is) {
                    unaffected(x, |x| x.review(action, &key))?;
                } else {
                    x.review(action, &key)?;
                }
                refresh(world, x)?;
            }
            _ => return Err(fault!("invalidInput")),
        }
        Ok(())
    }
    /// A change of a learned skill, with its profile when that has another version afterwards.
    fn change_skill(&self, a: &Agent, then: impl FnOnce(&mut Agent) -> Res<()>) -> Res<()> {
        self.change(a, |x| {
            then(x)?;
            if x.rev != a.rev {
                refresh(&self.world, x)?;
            }
            Ok(())
        })?;
        Ok(())
    }
    fn save_mcp(&self, a: &Agent, r: &Spec) -> Res<()> {
        let saved = {
            let mut vault = self.vault.lock();
            let (replace, protect) = (r.replace.as_deref(), r.protect.as_ref());
            vault::write(&self.world, Some(&r.spec), replace, protect, Some(&mut vault))?
        };
        // The server is saved already, so what somebody else saves in this moment must not keep it
        // off. Nothing but this one server changes here.
        if r.enable == Some(true) {
            self.commit(&a.id, |x| {
                let all = routing(&self.world, x, &mut Seen::default()).shown.routes;
                let row = all.iter().find(|v| v.local_id.is_some() && v.local_id == saved);
                let row = row.ok_or_else(|| fault!("routeUnavailable"))?;
                let name = switch(&self.world, x, &row.key, true)?;
                x.event("route", &format!("{name} · on"));
                Ok(())
            })?;
        }
        Ok(())
    }
    /// Counts how often skills were used, if that was done before. It is no part of the request.
    fn count_uses(&self, a: &Agent, report: Follow) {
        #[derive(Deserialize)]
        struct Counted {
            at: f64,
        }
        let kit = self.kits.get(&a.id);
        let kit = kit.and_then(|kit| serde_json::from_str::<Counted>(kit.get()).ok());
        if kit.is_some_and(|kit| kit.at > 0.0) {
            let _ = report;
            let _ = self.kits.load(&self.world, &self.pool, true, None);
        }
    }
    /// The next step of a skill draft: from sessions, from answers or from a document.
    fn next_step(&self, a: &Agent, r: Request, op: &str) -> Res<()> {
        check_root(&a.root)?;
        let world = &*self.world;
        let trial = self.follow(op, Some(&a.id), false, |report| {
            let facts = match r {
                Request::Sleep => {
                    let (store, source) = (self.pool.get()?, &a.settings.source);
                    collect(world, &store, a, source, false, false, Some(report))?.facts
                }
                _ => vec![],
            };
            report(fields(json!({ "phase": "engine" })));
            match &r {
                Request::Distill { file, query } => distill(world, a, file, query),
                Request::Answers { answers } => optimize(world, a, &facts, Some(answers)),
                _ => optimize(world, a, &facts, None),
            }
        })?;
        self.commit(&a.id, |x| {
            // The draft was made for these instructions and must not replace another one.
            if x.rev != a.rev || x.trial != a.trial {
                return Err(fault!("runChanged"));
            }
            let number =
                |n: Option<f64>| n.map_or("undefined".into(), |n| js::text(&js::number(n)));
            let mut detail = format!("{} · {}", trial.mode, trial.state);
            if trial.candidate.is_some() {
                detail += &format!(" · {} → {}", number(trial.baseline), number(trial.candidate));
            }
            x.trial = Some(trial);
            x.event("trial", &detail);
            Ok(())
        })?;
        Ok(())
    }
    /// Learns before the answer, so that the interface can show it. The background goes on after.
    fn learn_now(&self, a: &Agent, sessions: bool, documents: bool) -> Res<()> {
        let id = Some(&*a.id);
        if documents && a.documents.as_ref().is_some_and(|d| !d.sources.is_empty()) {
            self.follow("readDocuments", id, false, |report| {
                self.read_documents(a, &Want::default(), Some(report))
            })?;
        }
        if sessions {
            self.follow("quickLearn", id, false, |report| {
                let latest = self.agent(&a.id)?;
                self.scan(&latest, &a.settings.source, Mode::Watch, Some(report))
            })?;
        }
        Ok(())
    }
    /// Moves skill folders, and notes it in the activity of the agent.
    fn change_skills(&self, a: &Agent, r: Request) -> Res<()> {
        let world = &*self.world;
        let note = |kind: &str, name: &str| {
            self.commit(&a.id, |x| {
                x.event(kind, name);
                Ok(())
            })
        };
        match r {
            Request::InstallSkill { from, clients, scope, risk } => {
                let (user, risk) = (scope == "user", risk == Some(true));
                let done = skills::install(world, a, &from, &clients, user, risk)?;
                note("installSkill", &done.name)?;
            }
            Request::RestoreSkill { removed } => {
                note("restoreSkill", &skills::restore(world, a, &removed)?)?;
            }
            Request::RemoveSkills { ids } => {
                let kit = self.kit_of(a)?;
                let learned = kit.skills.iter().filter(|s| s.scope == "learned");
                let learned: Vec<_> = learned.filter(|s| ids.contains(&s.id)).collect();
                let folder = |id: &&String| !learned.iter().any(|s| s.id == **id);
                let folders: Vec<String> = ids.iter().filter(folder).cloned().collect();
                let mut names = match folders.is_empty() {
                    true => vec![],
                    false => skills::remove(world, a, &folders)?,
                };
                self.commit(&a.id, |x| {
                    let gone: Vec<String> = learned.iter().map(|s| s.name.clone()).collect();
                    if !gone.is_empty() {
                        forget_learned(x, &gone);
                        refresh(world, x)?;
                    }
                    names.extend(gone);
                    x.event("removeSkill", &names.join(", "));
                    Ok(())
                })?;
            }
            _ => {}
        }
        Ok(())
    }
    /// Compares answers with and without each skill, on the subscription of the client.
    fn test_skills(&self, a: &Agent, client: Client, ids: &[String]) -> Res<()> {
        let world = &*self.world;
        executable(world, &a.root, client, &a.root)?;
        let test = |asks: &runs::Run, report: Follow| {
            let others = skills::names(world, a, client)?;
            let kit = self.kit_of(a)?;
            // An agent that learns by itself decides on a skill of its own once, at its first test.
            let fresh = |id: &str| {
                let own = |s: &&apps::Known| s.id == id && s.scope == "learned" && s.test.is_none();
                kit.skills.iter().find(own).is_some()
            };
            let (step, steps) = (AtomicUsize::new(0), ids.len() * limit("callsPerTest"));
            asks.plan(steps);
            for id in ids {
                let skill = skills::open(world, a, id)?;
                let now_ = || {
                    report(fields(json!({
                        "phase": "testing", "step": step.load(Ordering::Relaxed), "steps": steps,
                        "agent": skill.name
                    })));
                };
                now_();
                let next = || {
                    step.fetch_add(1, Ordering::Relaxed);
                    now_();
                };
                let about = Some(&*skill.name);
                let q = runs::Question { about, ..runs::Question::new(LONGEST_ANSWER) };
                let ask = |prompt: &str| asks.ask(prompt, &q);
                let result = try_skill(&skill, &others, &ask, &next, &chance)?;
                // Saved one by one: a later problem must not lose what was already paid for.
                let done = SkillTest {
                    at: now(),
                    client,
                    tasks: result.tasks,
                    with: result.with,
                    without: result.without,
                    trigger: Some(result.trigger),
                };
                skills::save_test(world, &skill.hash, &done)?;
                self.kits.expire();
                let score = |n: f64| format!("{}%", (n * 100.0 + 0.5).floor());
                let gain = format!("{} → {}", score(done.without), score(done.with));
                self.commit(&a.id, |x| {
                    x.event("testSkill", &format!("{} · {gain}", skill.name));
                    let own = x.policy.skills().iter().find(|s| s.name == skill.name).cloned();
                    match own.filter(|_| fresh(id)) {
                        Some(own) => self.followed(x, |x| Ok(stop(x, &own, &done, None))),
                        None => Ok(()),
                    }
                })?;
            }
            Ok(())
        };
        self.follow("testSkills", Some(&a.id), false, |report| {
            let (who, stop) = (a.into(), Stop::default());
            let (op, auto) = ("testSkills", false);
            let about = runs::About { op, client, who, auto, stop, report: Some(report) };
            self.runs.run(about, |asks| test(asks, report))
        })
    }
}
/// Sends drafts to a test in the background.
fn line_up(x: &mut Agent, names: &[String], client: Client) -> Res<()> {
    let none = || fault!("draftMissing");
    let d = x.documents.as_mut().ok_or_else(none)?;
    let known = |name: &&String| d.drafts.iter().any(|s| s.skill.name == **name);
    let names: Vec<String> = names.iter().filter(known).cloned().collect();
    if names.is_empty() {
        return Err(none());
    }
    for draft in d.drafts.iter_mut().filter(|s| names.contains(&s.skill.name)) {
        (draft.problem, draft.tried) = (None, None);
    }
    let mut all = d.queue.take().map(|queue| queue.names).unwrap_or_default();
    for name in names {
        if !all.contains(&name) {
            all.push(name);
        }
    }
    d.queue = Some(crate::types::Queue { names: all, client });
    d.halted = None;
    Ok(())
}
