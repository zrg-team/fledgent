//! What happens to an agent: conventions that are proposed, taken over and taken back.
use crate::{
    fault,
    fault::Res,
    home::random,
    paths::{dirname, is_absolute, real},
    project::{folder_there, short},
    rules, schema,
    types::{now, Agent, Client, Event, Note, NoteSource, Policy, Scan, Settings},
};

pub(crate) const UNDO_LIMIT: usize = 10;

pub fn project_root(root: &str) -> Res<String> {
    if !is_absolute(root) {
        return Err(fault!("absolutePathRequired"));
    }
    let root = real(root)?;
    if dirname(&root) == root || !folder_there(&root) {
        return Err(fault!("projectFolderRequired"));
    }
    Ok(root)
}
pub fn create(root: &str, name: &str, client: Client) -> Res<Agent> {
    let root = project_root(root)?;
    schema::check("slug", name.into())?;
    Ok(Agent {
        root,
        name: name.to_owned(),
        client,
        id: format!("ra-{}", random(12)),
        icon: None,
        mode: None,
        approved: None,
        rev: 0.0,
        version: 0.0,
        route_keys: None,
        unused: None,
        unused_skills: None,
        settings: Settings {
            enabled: false,
            source: "all".into(),
            interval: 3600.0,
            poll: 0.0,
            error: Default::default(),
            freehand: None,
            on_demand: None,
            auto_profiles: None,
            builds: None,
            messages: None,
            message_limit: None,
            allow_more_skills: None,
            run_defaults: Default::default(),
        },
        profiles: Default::default(),
        grow: None,
        sleep_auto: None,
        sleep_fingerprint: None,
        sleep_error: None,
        trial: None,
        documents: None,
        pending: vec![],
        memories: None,
        sync: None,
        policy: Policy::default(),
        undo: vec![],
        scan: Scan::default(),
        events: vec![],
    })
}
pub enum Review {
    Adopt,
    Dismiss,
    Approve,
    Revoke,
}
impl Agent {
    pub fn event(&mut self, kind: &str, detail: &str) {
        let (kind, detail) = (kind.to_owned(), detail.to_owned());
        self.events.insert(0, Event { at: now(), rev: self.rev, kind, detail });
        self.events.truncate(120);
    }
    /// Keeps the present state, so that the user can go back to it.
    pub fn checkpoint(&mut self) {
        self.undo.insert(0, self.policy.clone());
        self.undo.truncate(UNDO_LIMIT);
        self.rev += 1.0;
    }
    /// The ID of the proposal. None when the user has decided about this text already.
    pub fn propose(
        &mut self,
        line: &str,
        source: NoteSource,
        sessions: &[String],
        resource: Option<String>,
    ) -> Res<Option<String>> {
        let text = rules::project_rule(line, source).ok_or_else(|| fault!("ruleInvalid"))?;
        let id = short(&format!("{}\n{}", self.id, text.to_lowercase()));
        let p = &self.policy;
        if p.blocked.contains(&id) || p.rules.iter().any(|r| r.id == id) {
            return Ok(None);
        }
        if let Some(known) = self.pending.iter_mut().find(|r| r.id == id) {
            for s in sessions {
                if !known.sessions.contains(s) {
                    known.sessions.push(s.clone());
                }
            }
            known.sessions.truncate(16);
            if source != NoteSource::History {
                known.source = source;
                known.resource = resource;
            }
        } else if self.pending.len() < 40 {
            let sessions = sessions.iter().take(16).cloned().collect();
            let id = id.clone();
            // The time of what the user said is known from the session.
            let at = (source != NoteSource::History).then(now);
            let (auto, since) = (None, None);
            self.pending.push(Note { id, text, source, resource, sessions, at, auto, since });
        }
        Ok(Some(id))
    }
    pub fn rollback(&mut self) -> Res<()> {
        if self.undo.is_empty() {
            return Err(fault!("noPreviousVersion"));
        }
        let mut prev = self.undo.remove(0);
        let ids = |p: &Policy| -> Vec<String> {
            let checks = p.automatic.iter().chain(&p.checks).map(|c| &c.id);
            p.rules.iter().map(|n| &n.id).chain(checks).cloned().collect()
        };
        let kept = ids(&prev);
        for id in ids(&self.policy) {
            if !kept.contains(&id) && !prev.blocked.contains(&id) {
                prev.blocked.push(id);
            }
        }
        // What the user brings back is the user's from now on. The agent does not remove it again.
        for n in &mut prev.rules {
            if !self.policy.rules.iter().any(|r| r.id == n.id) {
                n.auto = None;
            }
        }
        for s in prev.skills.iter_mut().flatten() {
            if !self.policy.skills().iter().any(|x| x.name == s.name && x.body == s.body) {
                s.auto = None;
            }
        }
        self.policy = prev;
        self.rev += 1.0;
        self.event("rollback", "");
        Ok(())
    }
    /// What the user decides about a proposal, or about something the agent has.
    pub fn review(&mut self, action: Review, key: &str) -> Res<()> {
        let kind = match action {
            Review::Adopt | Review::Dismiss => {
                let at = self.pending.iter().position(|n| n.id == key);
                let mut note = self.pending[at.ok_or_else(|| fault!("proposalChanged"))?].clone();
                let adopt = matches!(action, Review::Adopt);
                if adopt {
                    self.checkpoint();
                    // An agent that is told both would follow one of them by chance.
                    let (gone, kept) = std::mem::take(&mut self.policy.rules)
                        .into_iter()
                        .partition(|rule: &Note| rules::opposed(&rule.text, &note.text));
                    self.policy.rules = kept;
                    self.policy.blocked.extend(gone.into_iter().map(|rule| rule.id));
                    note.since = Some(now());
                    self.policy.rules.push(note);
                } else {
                    self.policy.blocked.push(key.to_owned());
                }
                self.pending.retain(|n| n.id != key);
                if adopt {
                    "adopt"
                } else {
                    "dismiss"
                }
            }
            Review::Approve => {
                let check = self.scan.candidates.iter().find(|n| n.id == key);
                let check = check.filter(|c| c.passes > 0.0 && c.fails == 0.0).cloned();
                let known = self.policy.checks.iter().any(|c| c.id == key);
                let check = check.filter(|_| !known).ok_or_else(|| fault!("evidenceMissing"))?;
                self.checkpoint();
                self.policy.automatic.retain(|c| c.id != key);
                self.policy.blocked.retain(|id| id != key);
                self.policy.checks.push(check);
                "approve"
            }
            Review::Revoke => {
                let p = &self.policy;
                let mut checks = p.checks.iter().chain(&p.automatic);
                if !p.rules.iter().any(|n| n.id == key) && !checks.any(|n| n.id == key) {
                    return Err(fault!("itemNotFound"));
                }
                self.checkpoint();
                self.policy.rules.retain(|n| n.id != key);
                self.policy.automatic.retain(|n| n.id != key);
                self.policy.checks.retain(|n| n.id != key);
                self.policy.blocked.push(key.to_owned());
                "revoke"
            }
        };
        self.event(kind, key);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{testing::Desk, types::Check};
    fn agent(name: &str) -> (Desk, Agent) {
        let desk = Desk::new(name);
        let a = create(&desk.0, "test", Client::Claude).unwrap();
        (desk, a)
    }
    #[test]
    fn a_new_agent_passes_its_own_checks() {
        let (desk, a) = agent("create");
        let saved = serde_json::to_value(&a).unwrap();
        let again: Agent = schema::read("Agent", saved.clone()).unwrap();
        assert_eq!(fledgent_js::text(&again), fledgent_js::text(&saved));
        assert!(create("relative", "a", Client::Codex).unwrap_err().is("absolutePathRequired"));
        assert!(create(&desk.0, "Not Good", Client::Codex).unwrap_err().is("invalidInput"));
        assert!(create(&desk.at("gone"), "a", Client::Codex).is_err());
    }
    #[test]
    fn a_proposal_is_taken_over_or_never_asked_again() {
        let (_desk, mut a) = agent("propose");
        let from = |n: usize| (0..n).map(|i| i.to_string()).collect::<Vec<_>>();
        let id =
            a.propose("Always use tabs", NoteSource::History, &from(2), None).unwrap().unwrap();
        let more = a.propose("always use TABS", NoteSource::Agent, &from(20), Some("a.md".into()));
        assert_eq!(more.unwrap(), Some(id.clone()));
        let note = &a.pending[0];
        assert_eq!((a.pending.len(), note.sessions.len(), &*note.text), (1, 16, "Always use tabs"));
        assert_eq!((note.source, note.resource.as_deref()), (NoteSource::Agent, Some("a.md")));
        a.review(Review::Adopt, &id).unwrap();
        assert!(a.pending.is_empty() && a.policy.rules[0].id == id && a.rev == 1.0);
        assert_eq!(a.propose("Always use tabs", NoteSource::Agent, &[], None).unwrap(), None);
        a.review(Review::Revoke, &id).unwrap();
        assert!(a.policy.rules.is_empty() && a.policy.blocked == [id.clone()]);
        assert_eq!(a.propose("Always use tabs", NoteSource::Agent, &[], None).unwrap(), None);
        assert!(a.review(Review::Revoke, &id).unwrap_err().is("itemNotFound"));
        assert!(a.propose("no", NoteSource::Agent, &[], None).unwrap_err().is("ruleInvalid"));
        assert_eq!(a.events.iter().map(|e| &*e.kind).collect::<Vec<_>>(), ["revoke", "adopt"]);
    }
    #[test]
    fn a_check_needs_evidence() {
        let (_desk, mut a) = agent("check");
        let check = |id: &str, passes, fails| Check {
            id: id.into(),
            command: "npm test".into(),
            passes,
            fails,
            sessions: vec![],
        };
        a.scan.candidates = vec![check("good", 3.0, 0.0), check("bad", 3.0, 1.0)];
        a.policy.blocked = vec!["good".into()];
        assert!(a.review(Review::Approve, "bad").unwrap_err().is("evidenceMissing"));
        a.review(Review::Approve, "good").unwrap();
        assert!(a.policy.checks.len() == 1 && a.policy.blocked.is_empty());
        assert!(a.review(Review::Approve, "good").unwrap_err().is("evidenceMissing"));
    }
    #[test]
    fn what_is_brought_back_belongs_to_the_user() {
        let (_desk, mut a) = agent("rollback");
        assert!(a.rollback().unwrap_err().is("noPreviousVersion"));
        for text in ["Always use tabs", "Never use spaces"] {
            let id = a.propose(text, NoteSource::Agent, &[], None).unwrap().unwrap();
            a.review(Review::Adopt, &id).unwrap();
        }
        a.policy.rules[0].auto = Some(true);
        let (first, second) = (a.policy.rules[0].id.clone(), a.policy.rules[1].id.clone());
        a.checkpoint();
        a.policy.rules.remove(0);
        a.rollback().unwrap();
        assert_eq!((a.policy.rules[0].id.clone(), a.policy.rules[0].auto), (first, None));
        a.rollback().unwrap();
        assert_eq!((a.policy.rules.len(), &a.policy.blocked), (1, &vec![second]));
        for _ in 0..30 {
            a.checkpoint();
        }
        assert_eq!(a.undo.len(), 10);
    }
    #[test]
    fn a_convention_takes_the_place_of_its_opposite() {
        let (_desk, mut a) = agent("opposite");
        let add = |a: &mut Agent, text: &str| {
            let id = a.propose(text, NoteSource::Agent, &[], None).unwrap().unwrap();
            a.review(Review::Adopt, &id).unwrap();
            id
        };
        let old = add(&mut a, "Always use tabs");
        add(&mut a, "Never edit the generated files");
        add(&mut a, "Never use tabs");
        let texts = |a: &Agent| a.policy.rules.iter().map(|n| n.text.clone()).collect::<Vec<_>>();
        assert_eq!(texts(&a), ["Never edit the generated files", "Never use tabs"]);
        assert!(a.policy.rules.iter().all(|n| n.since.is_some()));
        assert_eq!(a.policy.blocked, [old], "it is not proposed again");
        // That was one step.
        a.rollback().unwrap();
        assert_eq!(texts(&a), ["Always use tabs", "Never edit the generated files"]);
    }

    #[test]
    fn ten_steps_back_then_no_more() {
        let (_desk, mut a) = agent("ten");
        for i in 0..11 {
            a.policy.instructions = Some(format!("Step {i}"));
            a.checkpoint();
        }
        for i in (1..=10).rev() {
            a.rollback().unwrap();
            assert_eq!(a.policy.instructions, Some(format!("Step {i}")));
        }
        assert!(a.rollback().unwrap_err().is("noPreviousVersion"));
    }
}
