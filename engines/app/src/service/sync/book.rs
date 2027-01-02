//! The project editor works with the clients that have sessions here. Installed clients
//! still determine skills and server availability. Reading this page never settles anything.
use super::{
    agreed, decide, guides::Read, rule_of, some, Look, Mismatch, Pick, Service, Status, ROOM,
};
use crate::{
    clients::guides::{guides, Kind},
    fault,
    fault::Res,
    home::World,
    types::{Agent, Client, Rule, Solved},
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::BTreeSet;

#[derive(Deserialize)]
pub struct GuideDecisions {
    picks: Vec<Pick>,
    separate: Vec<String>,
    reopen: Vec<String>,
}

pub(super) fn participants(a: &Agent) -> Vec<Client> {
    Client::ALL.iter().copied().filter(|c| a.scan.totals[*c] > 0.0).collect()
}

pub(super) fn scoped(a: &Agent) -> bool {
    a.sync.as_ref().and_then(|s| s.project_guides) == Some(true)
}

pub(super) fn annotate(a: &Agent, gaps: &mut [Mismatch]) {
    let sync = a.sync.as_ref();
    let rule = rule_of(a).unwrap_or(Rule::Newer);
    let left = sync.and_then(|s| s.left.as_deref()).unwrap_or_default();
    let solved = sync.and_then(|s| s.solved.as_deref()).unwrap_or_default();
    for gap in gaps {
        gap.fate = gap.fate(rule);
        if gap.choice {
            let by = |rule: Rule| Some((rule.name(), decide(rule, &gap.sides)?));
            gap.by = Rule::all().filter_map(by).collect();
        }
        if left.contains(&gap.id) {
            gap.status = Status::Left;
        } else if solved.iter().any(|s| s.id == gap.id) {
            gap.status = Status::Solved;
        }
    }
}

pub(super) fn enable(world: &World, a: &mut Agent, rule: Rule) -> Res<()> {
    let (look, _) = project(world, a);
    let picks = look
        .rest(Some(rule), |g| g.fate == super::Fate::Make)?
        .into_iter()
        .map(|s| Pick { gap: s.id, side: Some(s.side) })
        .collect::<Vec<_>>();
    if !picks.is_empty() {
        apply(a, &look, GuideDecisions { picks, separate: vec![], reopen: vec![] })?
    }
    Ok(())
}

fn project(world: &World, a: &Agent) -> (Look, Read) {
    let clients = participants(a);
    let read = Read::new(world, &a.root, &clients, &agreed::of(world, a));
    let mut gaps = read.gaps(&a.root);
    annotate(a, &mut gaps);
    (Look { clients, gaps, same: read.found.same }, read)
}

// Project the same choices as keep_alike without committing during a read.
fn upcoming(a: &Agent, look: &Look) -> Res<Vec<Solved>> {
    match rule_of(a) {
        Some(rule) if scoped(a) => look.rest(Some(rule), |g| g.fate == super::Fate::Make),
        _ => Ok(vec![]),
    }
}

impl Service {
    pub(in crate::service) fn instruction_book(&self, a: &Agent) -> Res<Value> {
        let (mut look, read) = project(&self.world, a);
        let mut files = guides(&self.world, &a.root);
        files.files.retain_mut(|f| {
            f.clients.retain(|c| look.clients.contains(c));
            f.kind != Kind::Memory && !f.clients.is_empty()
        });
        files.without.retain(|c| look.clients.contains(c));
        let history = self.pool.get()?.instruction_history(a)?;
        let scheduled = upcoming(a, &look)?;
        let mut solved = a.sync.as_ref().and_then(|s| s.solved.clone()).unwrap_or_default();
        solved.extend_from_slice(&scheduled);
        read.expand_files(&mut look.gaps);
        let mut additions = json!({});
        for c in &look.clients {
            additions[c.name()] = read.told(&a.root, *c, &solved, ROOM).into();
        }
        Ok(json!({"files": files.files, "without":files.without, "book":{
            "history":history, "scheduled": scheduled, "additions":additions, "gaps":look.gaps, "common":read.common(&look.clients)
        }}))
    }
    pub(in crate::service) fn review_guides(
        &self,
        a: &mut Agent,
        choices: GuideDecisions,
    ) -> Res<()> {
        let (look, _) = project(&self.world, a);
        apply(a, &look, choices)
    }
}

// Validate the entire batch against the files again before mutating anything. The general
// settle() prunes absent skills and servers, which are deliberately outside this scan.
fn apply(a: &mut Agent, look: &Look, choices: GuideDecisions) -> Res<()> {
    let GuideDecisions { picks, separate, reopen } = choices;
    let mut changed = BTreeSet::new();
    for id in picks.iter().map(|p| &p.gap).chain(&separate).chain(&reopen) {
        if !changed.insert(id.as_str()) || !look.gaps.iter().any(|g| &g.id == id && g.how.is_some())
        {
            return Err(fault!("syncChanged"));
        }
    }
    if changed.is_empty() || look.clients.len() < 2 {
        return Err(fault!("syncChanged"));
    }
    let solved = picks.iter().map(|p| look.picked(p)).collect::<Res<Vec<_>>>()?;
    let sync = a.sync.get_or_insert_default();
    sync.project_guides = Some(true);
    let mut kept = sync.solved.take().unwrap_or_default();
    kept.retain(|s| !changed.contains(s.id.as_str()));
    kept.extend(solved);
    sync.solved = some(kept);
    let mut left = sync.left.take().unwrap_or_default();
    left.retain(|id| !changed.contains(id.as_str()));
    let count = changed.len();
    left.extend(separate);
    sync.left = some(left);
    a.event(
        if !picks.is_empty() {
            "syncSolve"
        } else if !reopen.is_empty() {
            "syncLook"
        } else {
            "syncLeave"
        },
        &count.to_string(),
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};
    use crate::types::Area;
    use Client::{Claude, Codex, Opencode};
    #[test]
    fn decisions_are_scoped_atomic_and_do_not_write_files() {
        let desk = Desk::new("guide-book");
        let mut a = agent(&desk);
        let w = world(&desk, &[]);
        let text = "Use npm for the development build.\n\nWork carefully.";
        let path = desk.write("project/CLAUDE.md", text);
        desk.write("project/AGENTS.md", "Use yarn for the development build.\n\nWork carefully.");
        assert!(project(&w, &a).0.gaps.is_empty());
        a.scan.totals[Claude] = 1.;
        a.scan.totals[Codex] = 2.;
        let (look, read) = project(&w, &a);
        assert!(!look.clients.contains(&Opencode));
        assert!(read.common(&look.clients).contains(&"Work carefully."));
        let gap = look.gaps.iter().find(|g| g.sides.len() == 2).unwrap();
        let mut auto = a.clone();
        let sync = auto.sync.get_or_insert_default();
        sync.project_guides = Some(true);
        sync.rule = Some(Rule::One(Claude));
        let future = upcoming(&auto, &project(&w, &auto).0).unwrap();
        assert!(read.told(&a.root, Codex, &future, ROOM).contains("npm"));
        assert!(auto.sync.unwrap().solved.is_none());
        let key = gap.sides.iter().find(|s| s.clients == [Claude]).unwrap().key.clone();
        let choose = || Pick { gap: gap.id.clone(), side: Some(key.clone()) };
        let mut batch = GuideDecisions {
            picks: vec![choose()],
            separate: vec!["stale".into()],
            reopen: vec![],
        };
        let before = a.sync.clone();
        assert!(apply(&mut a, &look, batch).is_err());
        assert_eq!(a.sync, before);
        let skill = Solved { id: "a".repeat(16), area: Area::Skills, side: "example".into() };
        a.sync.get_or_insert_default().solved = Some(vec![skill.clone()]);
        batch = GuideDecisions { picks: vec![choose()], separate: vec![], reopen: vec![] };
        apply(&mut a, &look, batch).unwrap();
        let all = a.sync.as_ref().unwrap().solved.as_ref().unwrap();
        assert!(all.contains(&skill));
        assert!(read.told(&a.root, Codex, all, ROOM).contains("npm"));
        assert!(read.told(&a.root, Claude, all, ROOM).is_empty());
        apply(
            &mut a,
            &look,
            GuideDecisions { picks: vec![], separate: vec![gap.id.clone()], reopen: vec![] },
        )
        .unwrap();
        assert_eq!(
            project(&w, &a).0.gaps.iter().find(|g| g.id == gap.id).unwrap().status,
            Status::Left
        );
        assert_eq!(std::fs::read_to_string(path).unwrap(), text);
    }
}
