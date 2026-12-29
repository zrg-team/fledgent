//! The conventions of an agent that may learn by itself.
use crate::{
    contracts::limit,
    rules::takes_back,
    types::{Agent, Note, NoteSource},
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
/// It adds what the user said, and drops its own ones when the user later says the opposite. Those
/// that the user approved are never dropped, and what goes against one of them waits for the user.
///
/// Clients delete old logs, so a convention stays when its sessions are gone.
pub fn own_rules(a: &Agent, said: &IndexMap<&str, Said>) -> Own {
    let older = |text: &str, at: f64| {
        said.iter().any(|(other, said)| said.at > at && *other != text && takes_back(other, text))
    };
    let from_history = |n: &&Note| n.source == NoteSource::History;
    let back = |n: &&Note| older(&n.text, n.at.unwrap_or(0.0));
    let outdated: HashSet<String> =
        a.pending.iter().filter(from_history).filter(back).map(|n| n.id.clone()).collect();
    let (mut kept, mut removed) = (vec![], 0);
    for n in &a.policy.rules {
        let (own, mut n) = (n.auto == Some(true), n.clone());
        if let Some(now) = said.get(&*n.text).filter(|_| own) {
            n.at = Some(now.at);
            n.sessions = now.sessions.iter().take(16).cloned().collect();
        }
        if own && back(&&n) {
            removed += 1;
        } else {
            kept.push(n);
        }
    }
    let own = |n: &&Note| n.auto == Some(true);
    let against = |n: &Note| {
        let mut mine = kept.iter().filter(|n| !own(n));
        mine.any(|x| takes_back(&n.text, &x.text) || takes_back(&x.text, &n.text))
    };
    let room = limit("maxOwnRules").saturating_sub(kept.iter().filter(own).count());
    let new = a.pending.iter().filter(from_history).filter(|n| !outdated.contains(&n.id));
    let new = new.filter(|n| !against(n)).take(room);
    let new: Vec<Note> = new.map(|n| Note { auto: Some(true), ..n.clone() }).collect();
    let added = new.len();
    kept.extend(new);
    Own { rules: kept, added, removed, changed: added + removed > 0, outdated }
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
        }
    }
    fn said<'a>(all: &[(&'a str, f64)]) -> IndexMap<&'a str, Said> {
        let one = |at| Said { sessions: vec![format!("s{at}")], at };
        all.iter().map(|(text, at)| (*text, one(*at))).collect()
    }
    fn texts(own: &Own) -> Vec<&str> {
        own.rules.iter().map(|n| &*n.text).collect()
    }
    const TABS: &str = "Always use tabs";
    const NO_TABS: &str = "Never use tabs";
    #[test]
    fn the_last_word_counts() {
        let desk = Desk::new("own-rules");
        let mut a = agent(&desk);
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
        let mut a = agent(&desk);
        a.policy.rules = vec![note(TABS, 1.0, false)];
        a.pending = vec![note(NO_TABS, 5.0, false), note("Always use bun", 5.0, false)];
        a.pending.push(Note { source: NoteSource::Agent, ..note("Always use make", 5.0, false) });
        let own = own_rules(&a, &said(&[(NO_TABS, 5.0)]));
        assert_eq!((texts(&own), own.removed), (vec![TABS, "Always use bun"], 0));
        assert!(own.outdated.is_empty(), "the opposite waits for the user");
    }
    #[test]
    fn an_agent_has_only_so_many_of_its_own() {
        let desk = Desk::new("most-rules");
        let mut a = agent(&desk);
        let most = limit("maxOwnRules");
        a.policy.rules = (1..most).map(|i| note(&format!("Always use {i}"), 1.0, true)).collect();
        a.pending = ["Always use bun", "Always use make"].map(|t| note(t, 1.0, false)).to_vec();
        let own = own_rules(&a, &IndexMap::new());
        // Their sessions are gone, and the rules stay.
        assert_eq!((own.rules.len(), own.added, own.removed), (most, 1, 0));
    }
}
