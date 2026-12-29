//! The conventions of an agent that may learn by itself.
use crate::{
    contracts::limit,
    rules::{opposed, takes_back, Stance},
    types::{now, Agent, Grow, Note, NoteSource},
};
use indexmap::IndexMap;
use std::collections::HashSet;

#[derive(Default, Clone)]
pub struct Said {
    pub sessions: Vec<String>,
    /// When the user last said it.
    pub at: f64,
}
pub struct Own {
    pub rules: Vec<Note>,
    pub added: usize,
    pub removed: usize,
    pub changed: bool,
    /// Proposals that the user has taken back since.
    pub outdated: HashSet<String>,
}
impl Own {
    /// Gives the agent these conventions. One that keeps the state before calls `checkpoint` first.
    pub fn settle(self, a: &mut Agent) {
        let kept = self.rules.iter().map(|n| n.id.clone());
        let settled: HashSet<String> = kept.chain(self.outdated).collect();
        a.policy.rules = self.rules;
        a.pending.retain(|n| !settled.contains(&n.id));
        if self.changed {
            a.event("growRules", &format!("+{} ~0 -{}", self.added, self.removed));
        }
    }
}
/// Whether the project takes over what comes from there without a question.
fn alone(a: &Agent, n: &Note) -> bool {
    let on = |of: fn(&Grow) -> Option<bool>| a.grow.as_ref().is_some_and(|g| of(g) == Some(true));
    match n.source {
        NoteSource::History | NoteSource::Agent => on(|g| g.sessions),
        NoteSource::Resource => on(|g| g.documents),
        NoteSource::Import => false,
    }
}
/// The user said it in a session. An agent can have noted the same.
fn from_user(n: &Note) -> bool {
    n.source == NoteSource::History || !n.sessions.is_empty()
}
fn age(n: &Note) -> f64 {
    n.at.unwrap_or(0.0)
}
/// It adds what the user said, what an agent noted and what the documents say, as far as the user
/// allows each of them. The word of the user is worth more than the others, and otherwise the newer
/// one wins. Those that the user approved are never dropped: what goes against one of them waits.
///
/// Clients delete old logs, so a convention stays when its sessions are gone.
pub fn own_rules(a: &Agent, said: &IndexMap<&str, Said>) -> Own {
    let own = |n: &Note| n.auto == Some(true) && alone(a, n);
    let known = a.policy.rules.iter().chain(&a.pending).filter(|n| from_user(n));
    let words: Vec<(&str, f64)> = said
        .iter()
        .map(|(text, said)| (*text, said.at))
        .chain(known.filter(|n| !said.contains_key(&*n.text)).map(|n| (&*n.text, age(n))))
        .collect();
    let back = |n: &Note| {
        words.iter().any(|(word, at)| *at > age(n) && *word != n.text && takes_back(word, &n.text))
    };
    let (mut kept, mut added, mut removed) = (vec![], 0, 0);
    for n in &a.policy.rules {
        let (own, mut n) = (own(n), n.clone());
        if let Some(now) = said.get(&*n.text).filter(|_| own) {
            n.at = Some(now.at);
            n.sessions = now.sessions.iter().take(16).cloned().collect();
        }
        if own && back(&n) {
            removed += 1;
        } else {
            kept.push(n);
        }
    }
    let waiting = a.pending.iter().filter(|n| alone(a, n));
    let (old, mut new): (Vec<_>, Vec<_>) = waiting.partition(|n| back(n));
    new.sort_by_key(|n| !from_user(n));
    for n in new {
        // Whether `x` is worth more, so that `n` waits when it says the opposite.
        let above = |x: &Note| !own(x) || (from_user(x) && !from_user(n));
        let newer = |x: &Note| from_user(x) == from_user(n) && age(x) >= age(n);
        let stops = |x: &Note| match above(x) {
            true => opposed(&x.text, &n.text),
            false => newer(x) && takes_back(&x.text, &n.text),
        };
        if kept.iter().any(stops) {
            continue;
        }
        let before = kept.len();
        kept.retain(|x| above(x) || newer(x) || !takes_back(&n.text, &x.text));
        removed += before - kept.len();
        if kept.iter().filter(|x| own(x)).count() < limit("maxOwnRules") {
            kept.push(Note { auto: Some(true), since: Some(now()), ..n.clone() });
            added += 1;
        }
    }
    let outdated = old.into_iter().map(|n| n.id.clone()).collect();
    Own { rules: kept, added, removed, changed: added + removed > 0, outdated }
}
/// Takes over what waits and needs no question, in one step back for the user.
pub fn take_over(a: &mut Agent) {
    let own = own_rules(a, &IndexMap::new());
    if own.changed {
        a.checkpoint();
    }
    own.settle(a);
}
/// What the agent has that a proposal goes against, by the ID of the proposal.
pub fn against(a: &Agent) -> IndexMap<&str, &str> {
    // Most of the time nothing waits, and every view of a project asks for this.
    if a.pending.is_empty() {
        return IndexMap::new();
    }
    let rules: Vec<_> = a.policy.rules.iter().map(|x| (&*x.id, Stance::of(&x.text))).collect();
    let rival = |n: &Note| {
        let new = Stance::of(&n.text);
        rules.iter().find(|(_, x)| new.opposes(x)).map(|(id, _)| *id)
    };
    a.pending.iter().filter_map(|n| Some((&*n.id, rival(n)?))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, Desk};
    fn note(text: &str, at: f64, auto: bool) -> Note {
        Note {
            id: text.into(),
            text: text.into(),
            source: NoteSource::History,
            sessions: vec![],
            resource: None,
            at: Some(at),
            auto: auto.then_some(true),
            since: None,
        }
    }
    fn said<'a>(all: &[(&'a str, f64)]) -> IndexMap<&'a str, Said> {
        let one = |at| Said { sessions: vec![format!("s{at}")], at };
        all.iter().map(|(text, at)| (*text, one(*at))).collect()
    }
    /// A project that takes over what comes from these two without a question.
    fn growing(desk: &Desk, sessions: bool, documents: bool) -> Agent {
        let (sessions, documents) = (Some(sessions), Some(documents));
        Agent { grow: Some(Grow { sessions, documents, ..Grow::default() }), ..agent(desk) }
    }
    fn texts(own: &Own) -> Vec<&str> {
        own.rules.iter().map(|n| &*n.text).collect()
    }
    const TABS: &str = "Always use tabs";
    const NO_TABS: &str = "Never use tabs";
    fn from(source: NoteSource, text: &str, at: f64) -> Note {
        Note { source, ..note(text, at, false) }
    }
    #[test]
    fn the_last_word_counts() {
        let desk = Desk::new("own-rules");
        let mut a = growing(&desk, true, false);
        a.policy.rules = vec![note(TABS, 1.0, true)];
        a.pending = vec![note(NO_TABS, 5.0, false)];
        let own = own_rules(&a, &said(&[(TABS, 1.0), (NO_TABS, 5.0)]));
        assert_eq!((texts(&own), own.added, own.removed), (vec![NO_TABS], 1, 1));
        assert!(own.changed && own.rules[0].auto == Some(true));
        // This time the older one waits, and what the user said later is what the agent has.
        a.pending = vec![note(NO_TABS, 1.0, false)];
        let own = own_rules(&a, &said(&[(TABS, 5.0), (NO_TABS, 1.0)]));
        assert_eq!((texts(&own), own.changed), (vec![TABS], false));
        assert_eq!((own.rules[0].at, &*own.rules[0].sessions[0]), (Some(5.0), "s5"));
        assert_eq!(own.outdated, [NO_TABS.to_owned()].into());
    }
    #[test]
    fn what_the_user_approved_stays() {
        let desk = Desk::new("user-rules");
        let mut a = growing(&desk, true, false);
        a.policy.rules = vec![note(TABS, 1.0, false)];
        a.pending = vec![note(NO_TABS, 5.0, false), note("Always use bun", 5.0, false)];
        a.pending.push(from(NoteSource::Import, "Always use make", 5.0));
        let own = own_rules(&a, &said(&[(NO_TABS, 5.0)]));
        assert_eq!((texts(&own), own.removed), (vec![TABS, "Always use bun"], 0));
        assert!(own.outdated.is_empty(), "the opposite waits for the user");
        assert_eq!(against(&a).into_iter().collect::<Vec<_>>(), [(NO_TABS, TABS)]);
    }
    #[test]
    fn an_agent_has_only_so_many_of_its_own() {
        let desk = Desk::new("most-rules");
        let mut a = growing(&desk, true, false);
        let most = limit("maxOwnRules");
        a.policy.rules = (1..most).map(|i| note(&format!("Always use {i}"), 1.0, true)).collect();
        a.pending = ["Always use bun", "Always use make"].map(|t| note(t, 1.0, false)).to_vec();
        let own = own_rules(&a, &IndexMap::new());
        // Their sessions are gone, and the rules stay.
        assert_eq!((own.rules.len(), own.added, own.removed), (most, 1, 0));
    }
    #[test]
    fn what_agents_and_documents_say_needs_no_question_either() {
        let desk = Desk::new("all-rules");
        let waiting = || {
            vec![
                from(NoteSource::Agent, "Always use make", 3.0),
                from(NoteSource::Resource, "Always use bun", 3.0),
                note(TABS, 1.0, false),
            ]
        };
        for (sessions, documents, has) in [
            (false, false, vec![]),
            (true, false, vec![TABS, "Always use make"]),
            (false, true, vec!["Always use bun"]),
            (true, true, vec![TABS, "Always use make", "Always use bun"]),
        ] {
            let mut a = growing(&desk, sessions, documents);
            a.pending = waiting();
            let own = own_rules(&a, &IndexMap::new());
            assert_eq!(texts(&own), has);
            assert!(own.rules.iter().all(|n| n.auto == Some(true) && n.since.is_some()));
            take_over(&mut a);
            assert_eq!((a.pending.len(), a.rev), (3 - has.len(), f64::from(!has.is_empty())));
            take_over(&mut a);
            assert_eq!(a.undo.len(), usize::from(!has.is_empty()), "nothing new is no new version");
        }
    }
    #[test]
    fn the_user_is_worth_more_than_an_agent() {
        let desk = Desk::new("rank-rules");
        let mut a = growing(&desk, true, true);
        // An agent and a document cannot take back what the user said, not even later.
        a.policy.rules = vec![note(TABS, 1.0, true)];
        a.pending = vec![from(NoteSource::Agent, NO_TABS, 9.0)];
        let own = own_rules(&a, &said(&[(TABS, 1.0)]));
        assert_eq!((texts(&own), own.changed), (vec![TABS], false));
        assert_eq!(against(&a).into_iter().collect::<Vec<_>>(), [(NO_TABS, TABS)]);
        // What the user says goes before what an agent noted, also when that was later.
        let mut noted = from(NoteSource::Agent, NO_TABS, 9.0);
        noted.auto = Some(true);
        a.policy.rules = vec![noted];
        a.pending = vec![note(TABS, 1.0, false)];
        let own = own_rules(&a, &said(&[(TABS, 1.0)]));
        assert_eq!((texts(&own), own.added, own.removed), (vec![TABS], 1, 1));
        // Between two of the same kind the newer one counts, and an exception ends nothing.
        let yaml = "Always use tabs in YAML";
        let mut old = from(NoteSource::Resource, NO_TABS, 2.0);
        old.auto = Some(true);
        a.policy.rules = vec![old];
        a.pending = vec![from(NoteSource::Resource, yaml, 3.0)];
        assert_eq!(texts(&own_rules(&a, &IndexMap::new())), [NO_TABS, yaml]);
        a.pending = vec![from(NoteSource::Resource, TABS, 3.0)];
        assert_eq!(texts(&own_rules(&a, &IndexMap::new())), [TABS]);
        a.pending = vec![from(NoteSource::Resource, TABS, 1.0)];
        assert_eq!(texts(&own_rules(&a, &IndexMap::new())), [NO_TABS]);
    }
    #[test]
    fn without_a_new_look_the_last_word_still_counts() {
        let desk = Desk::new("late-rules");
        let mut a = growing(&desk, true, false);
        // Both waited before the user turned it on.
        a.pending = vec![note(TABS, 1.0, false), note(NO_TABS, 5.0, false)];
        take_over(&mut a);
        assert_eq!(a.policy.rules.iter().map(|n| &*n.text).collect::<Vec<_>>(), [NO_TABS]);
        assert!(a.pending.is_empty());
    }
}
