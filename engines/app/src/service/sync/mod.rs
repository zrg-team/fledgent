//! Every client of a project knows the same: finds what their instructions, skills and MCP servers
//! do not have in common, and solves it without changing a file. docs/plans/CLIENT-SYNC.md has the
//! rules and the reasons.
mod agreed;
mod guides;
pub use guides::is_about;
mod memory;
mod proof;
mod servers;
mod skills;
#[cfg(test)]
mod tests;

use super::{asks::Request, Service};
use crate::{
    clients::{profile::Told, routes::switch},
    fault,
    fault::{Res, Text},
    home::World,
    types::{Agent, Area, Client, Rule, Solved},
};
pub use agreed::forget;
pub use fledgent_sync::pair::State;
use fledgent_sync::servers::Part;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet, HashMap};

/// A file, and the line in it.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Spot {
    pub file: String,
    pub line: Option<usize>,
}
/// One version of something, and who has it.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Side {
    /// What an answer calls it by.
    pub key: String,
    pub clients: Vec<Client>,
    pub places: Vec<Spot>,
    pub text: Option<String>,
    /// The line that the text belongs to.
    pub above: Option<String>,
    pub version: Option<String>,
    /// When one of its files was changed last.
    pub at: Option<f64>,
}
/// What shows that a side is right. A later change is only a hint.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Proof {
    /// All of them said the same once, and only this side has changed since.
    Changed,
    /// Something in the project is as this side says, and not as the others say.
    Project,
    Later,
}
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Likely {
    /// Its place among the sides.
    pub side: usize,
    pub why: Proof,
}
/// How it is solved without changing a file: sessions are told, or reach a server through Freehand.
#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum How {
    Tell,
    Route,
}
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    #[default]
    Open,
    Solved,
    Left,
}
/// What becomes of it while it is open, where the user has turned on that a rule settles it.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Fate {
    /// Not even the rule can tell the sides apart, or only people can repair it.
    #[default]
    Ask,
    Make,
    /// It is there on purpose, or it would start a program. So it stays as it is.
    Leave,
}
/// Something that the clients of a project do not have in common.
#[serde_with::skip_serializing_none]
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Mismatch {
    /// Another one as soon as one of its texts has changed.
    pub id: String,
    pub area: Area,
    /// `project` or `user`
    pub scope: &'static str,
    pub state: State,
    pub title: String,
    pub sides: Vec<Side>,
    /// The clients that have none of the sides.
    pub without: Vec<Client>,
    /// It is about all of these files, with so many entries.
    pub whole: Option<usize>,
    pub likely: Option<Likely>,
    /// What is not the same in the settings of a server.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub parts: Vec<Part>,
    /// The files of a skill that are not the same.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<String>,
    /// Why people have to look at it first.
    pub why: Option<Text>,
    /// None when people have to do it themselves.
    pub how: Option<How>,
    /// Nothing speaks against it, so it can be solved together with others.
    pub safe: bool,
    /// Nothing shows which side is right, and a rule for all of them may say it.
    pub choice: bool,
    /// The place of the side that each rule would take, so that nobody else has to know the rules.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub by: BTreeMap<&'static str, usize>,
    pub fate: Fate,
    pub status: Status,
}
impl Mismatch {
    fn new(id: String, area: Area, state: State, title: String) -> Self {
        Mismatch {
            id,
            area,
            state,
            title,
            scope: "project",
            sides: vec![],
            without: vec![],
            whole: None,
            likely: None,
            parts: vec![],
            files: vec![],
            why: None,
            how: None,
            safe: false,
            choice: false,
            by: BTreeMap::new(),
            fate: Fate::Ask,
            status: Status::Open,
        }
    }
    fn is_open(&self) -> bool {
        self.status == Status::Open && self.state != State::Copies
    }
    fn fate(&self, rule: Rule) -> Fate {
        match self.area {
            // Turning one on starts a program for every client.
            Area::Servers => Fate::Leave,
            _ if self.safe => Fate::Make,
            _ if self.choice && !is_even(rule, &self.sides) => Fate::Make,
            _ if self.choice => Fate::Ask,
            // A file that is too long, or a skill with a broken head.
            _ if self.state == State::Unread => Fate::Ask,
            // Somebody has taken it out, or it is an old version of something else.
            _ => Fate::Leave,
        }
    }
}
/// Files that somebody has just downloaded or copied all have about the same time. So a smaller
/// difference says nothing about which one is newer.
const MOMENT: f64 = 10_000.0;
/// Whether this rule would only guess: nothing that it goes by is different.
fn is_even(rule: Rule, sides: &[Side]) -> bool {
    let Some(best) = decide(rule, sides) else { return true };
    let own = &sides[best];
    let named = matches!(rule, Rule::One(client) if own.clients.contains(&client));
    let time = |s: &Side| s.at.unwrap_or_default();
    let mut others = sides.iter().enumerate().filter(|(at, _)| *at != best).map(|(_, s)| s);
    !named
        && others.any(|s| {
            let as_many = rule != Rule::Most || s.clients.len() == own.clients.len();
            as_many && (time(own) - time(s)).abs() < MOMENT
        })
}
/// The side that this rule takes.
fn decide(rule: Rule, sides: &[Side]) -> Option<usize> {
    let numbers = |s: &Side| -> Vec<u64> {
        let version = s.version.as_deref().unwrap_or_default();
        version.split(|c: char| !c.is_ascii_digit()).filter_map(|n| n.parse().ok()).collect()
    };
    let newer = |a: &Side, b: &Side| {
        let time = |s: &Side| s.at.unwrap_or_default();
        time(a).total_cmp(&time(b)).then_with(|| numbers(a).cmp(&numbers(b)))
    };
    let more = |a: &Side, b: &Side| a.clients.len().cmp(&b.clients.len());
    let own = match rule {
        Rule::One(client) => sides.iter().position(|s| s.clients.contains(&client)),
        _ => None,
    };
    // Of two that are equal in everything, the first one counts.
    let best = |a: &(usize, &Side), b: &(usize, &Side)| match rule {
        Rule::Most => more(a.1, b.1).then_with(|| newer(a.1, b.1)),
        _ => newer(a.1, b.1).then_with(|| more(a.1, b.1)),
    };
    own.or_else(|| sides.iter().enumerate().rev().max_by(best).map(|(at, _)| at))
}
/// The side that was changed last, when the times are not about the same.
fn later(sides: &[Side]) -> Option<Likely> {
    let last = sides.iter().filter_map(|s| s.at).fold(0.0, f64::max);
    let near = |at: f64| last - at < MOMENT;
    let mut newest = sides.iter().enumerate().filter(|(_, s)| s.at.is_some_and(near));
    let (side, _) = newest.next()?;
    let alone = sides.len() > 1 && newest.next().is_none();
    alone.then_some(Likely { side, why: Proof::Later })
}
/// What a line about it says, on the page and in a terminal.
fn titled(text: &str) -> String {
    const LENGTH: usize = 160;
    match fledgent_js::length(text) > LENGTH {
        true => format!("{}…", fledgent_js::cut(text, LENGTH - 1).trim_end()),
        false => text.to_owned(),
    }
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Look {
    /// The clients on this computer.
    pub clients: Vec<Client>,
    /// How many instructions, skills and servers all of them have.
    pub same: usize,
    pub gaps: Vec<Mismatch>,
}
/// A mismatch to solve. Without a side it is the one that is probably right.
#[derive(Deserialize, Debug, Clone)]
pub struct Pick {
    pub gap: String,
    pub side: Option<String>,
}
/// What was solved, so that it can be taken back.
#[derive(Serialize, Debug, Default, PartialEq)]
pub struct Done {
    pub gaps: Vec<String>,
}

impl Service {
    /// What the clients of a project do not have in common.
    pub fn sync_look(&self, a: &Agent) -> Res<Look> {
        let known = agreed::of(&self.world, a);
        let (look, agreed) = self.look_with(a, &known)?;
        if agreed != known {
            agreed::keep(&self.world, a, &agreed)?;
        }
        Ok(look)
    }
    /// The same for a folder that is no project yet. Nothing is saved, and nobody knows what its
    /// clients said once, so more of it has no proof than later.
    pub fn look_before(&self, a: &Agent) -> Res<Look> {
        Ok(self.look_with(a, &BTreeSet::new())?.0)
    }
    /// The other half of the answer is what all of them say now.
    fn look_with(&self, a: &Agent, known: &BTreeSet<String>) -> Res<(Look, BTreeSet<String>)> {
        let programs = self.programs()?;
        let here = Client::ALL.iter().copied().filter(|c| programs.contains_key(c.name()));
        let clients: Vec<Client> = here.collect();
        if clients.len() < 2 {
            return Ok((Look { clients, ..Look::default() }, known.clone()));
        }
        let world = &self.world;
        // The skills are read by another program, so nobody waits for one after the other.
        let (read, skills) = std::thread::scope(|s| {
            let skills = s.spawn(|| skills::look(world, a, &clients));
            let read = guides::Read::new(world, &a.root, &clients, known);
            (read, skills.join().expect("nothing in it can panic"))
        });
        let mut gaps = read.gaps(&a.root);
        let skills = skills?;
        gaps.extend(skills::gaps(skills.gaps));
        let (servers, reached) = servers::gaps(world, a, &clients);
        gaps.extend(servers);
        let same = read.found.same + skills.same + reached;
        let sync = a.sync.clone().unwrap_or_default();
        // Without a rule it says what the usual one would do, so that a page can show it at once.
        let rule = sync.rule.unwrap_or(Rule::Newer);
        for gap in &mut gaps {
            gap.fate = gap.fate(rule);
            if gap.choice {
                let by = |rule: Rule| Some((rule.name(), decide(rule, &gap.sides)?));
                gap.by = Rule::all().filter_map(by).collect();
            }
            if sync.left.iter().flatten().any(|id| *id == gap.id) {
                gap.status = Status::Left;
            } else if sync.solved.iter().flatten().any(|s| s.id == gap.id) {
                gap.status = Status::Solved;
            }
        }
        Ok((Look { clients, same, gaps }, read.found.agreed))
    }
    /// Solves these, or everything that is safe. With a rule, it is also what the rule can decide.
    /// No file changes.
    pub fn sync_solve(&self, a: &Agent, picks: Option<Vec<Pick>>, rule: Option<Rule>) -> Res<Done> {
        let look = self.sync_look(a)?;
        let all = match picks {
            None => look.rest(rule, |_| true)?,
            Some(picks) => picks.iter().map(|p| look.picked(p)).collect::<Res<_>>()?,
        };
        let done = Done { gaps: all.iter().map(|s| s.id.clone()).collect() };
        if !all.is_empty() {
            self.change_sync(a, |x| {
                settle(&self.world, x, &look, &all, &[])?;
                x.event("syncSolve", &all.len().to_string());
                Ok(())
            })?;
        }
        Ok(done)
    }
    /// Settles what has come since by the rule that the user has chosen for it, and looks. Without
    /// such a rule there is no answer.
    pub fn keep_alike(&self, a: &Agent) -> Res<Option<(Agent, Look)>> {
        let Some(rule) = rule_of(a) else { return Ok(None) };
        let mut look = self.sync_look(a)?;
        // What the rule would only guess waits for the user, and so does everything with a program.
        let all = look.rest(Some(rule), |g| g.fate == Fate::Make)?;
        if all.is_empty() {
            return Ok(Some((a.clone(), look)));
        }
        let (next, ()) = self.pool.get()?.commit(&a.id, |x| {
            // The user can have turned it off a moment ago.
            if rule_of(x) == Some(rule) {
                settle(&self.world, x, &look, &all, &[])?;
                x.event("syncKept", &all.len().to_string());
            }
            Ok(())
        })?;
        if rule_of(&next) == Some(rule) {
            for gap in look.gaps.iter_mut().filter(|g| all.iter().any(|s| s.id == g.id)) {
                gap.status = Status::Solved;
            }
        }
        Ok(Some((next, look)))
    }
    /// The project for a session that starts now. It starts whatever goes wrong here.
    pub fn alike(&self, a: &Agent) -> Agent {
        let kept = self.keep_alike(a).ok().flatten();
        kept.map_or_else(|| a.clone(), |(next, _)| next)
    }
    /// What differs later is settled by this rule, or waits for the user.
    fn sync_auto(&self, a: &Agent, rule: Option<Rule>) -> Res<()> {
        self.change_sync(a, |x| {
            x.sync.get_or_insert_default().rule = rule;
            x.event("syncAuto", if rule.is_some() { "on" } else { "off" });
            Ok(())
        })
    }
    /// Takes back what was solved.
    pub fn sync_undo(&self, a: &Agent, gaps: &[String]) -> Res<()> {
        self.change_sync(a, |x| {
            let sync = x.sync.get_or_insert_default();
            let all = sync.solved.take().unwrap_or_default();
            let (back, kept): (Vec<_>, Vec<_>) =
                all.into_iter().partition(|s| gaps.contains(&s.id));
            sync.solved = some(kept);
            if back.is_empty() {
                return Err(fault!("syncChanged"));
            }
            // Or the rule would solve it again when the next session starts.
            if sync.rule.is_some() {
                let mut left = sync.left.take().unwrap_or_default();
                left.extend(back.iter().map(|s| s.id.clone()));
                sync.left = Some(left);
            }
            turn_off(&self.world, x, &back);
            x.event("syncUndo", &back.len().to_string());
            Ok(())
        })
    }
    /// Leaves one as it is, or no longer.
    pub fn sync_leave(&self, a: &Agent, gap: &str, back: bool) -> Res<()> {
        let look = self.sync_look(a)?;
        let title = look.gaps.iter().find(|g| g.id == gap).map(|g| g.title.clone());
        let title = title.ok_or_else(|| fault!("syncChanged"))?;
        self.change_sync(a, |x| {
            let sync = x.sync.get_or_insert_default();
            let mut left = sync.left.take().unwrap_or_default();
            left.retain(|id| id != gap);
            if !back {
                left.push(gap.to_owned());
                let solved = sync.solved.take().unwrap_or_default().into_iter();
                sync.solved = some(solved.filter(|s| s.id != gap).collect());
            }
            sync.left = some(left);
            x.event(if back { "syncLook" } else { "syncLeave" }, &title);
            Ok(())
        })
    }
    /// Long after the look, a background process may have saved something else. That stays.
    fn change_sync(&self, a: &Agent, then: impl FnOnce(&mut Agent) -> Res<()>) -> Res<()> {
        self.pool.get()?.commit(&a.id, then)?;
        Ok(())
    }
    /// What a session of this client is told, because its own files do not have it. A session also
    /// starts when something cannot be read.
    pub fn told(&self, a: &Agent, client: Client) -> Told {
        self.told_for(a, client, None)
    }
    pub fn told_for(
        &self,
        a: &Agent,
        client: Client,
        selection: Option<&crate::clients::members::Skills>,
    ) -> Told {
        let Some(sync) = &a.sync else { return Told::default() };
        let solved = sync.solved.as_deref().unwrap_or_default();
        let has = |area: Area| solved.iter().any(|s| s.area == area);
        let mut clients = sync.among.clone().unwrap_or_default();
        if !clients.contains(&client) {
            clients.push(client);
        }
        let mut told = Told::default();
        if has(Area::Instructions) {
            // Who has changed something does not matter any more.
            let read = guides::Read::new(&self.world, &a.root, &clients, &BTreeSet::new());
            told.whole = read.told(&a.root, client, solved, ROOM);
            told.short = read.told(&a.root, client, solved, 0);
        }
        if has(Area::Skills) {
            let all = skills::look(&self.world, a, &clients).unwrap_or_default();
            let text = skills::told(all.gaps, client, solved, selection);
            told.whole += &text;
            told.short += &text;
        }
        told
    }
}
/// How long the instructions may be that a session is told. Windows allows about 32,000 characters
/// for a whole command line, and most of what a session starts with is there.
const ROOM: usize = 6000;
fn some<T>(list: Vec<T>) -> Option<Vec<T>> {
    Some(list).filter(|list| !list.is_empty())
}
fn rule_of(a: &Agent) -> Option<Rule> {
    a.sync.as_ref()?.rule
}
impl Look {
    /// Everything that is open and that nothing speaks against. With a rule, it is also what the rule
    /// can decide.
    pub fn rest(&self, rule: Option<Rule>, fits: impl Fn(&Mismatch) -> bool) -> Res<Vec<Solved>> {
        let mut all = vec![];
        for gap in self.gaps.iter().filter(|g| g.is_open() && fits(g)) {
            if gap.safe {
                all.push(solution(gap, None)?);
            } else if let Some(rule) = rule.filter(|_| gap.choice) {
                let side = decide(rule, &gap.sides).map(|at| &*gap.sides[at].key);
                all.push(solution(gap, side)?);
            }
        }
        Ok(all)
    }
    /// The IDs of servers in this look by those that they have in one of `other`.
    pub fn since(&self, world: &World, other: &Agent) -> HashMap<String, String> {
        let ids = |g: &Mismatch| {
            let sides = g.sides.iter().map(|s| s.key.clone());
            sides.chain([g.id.clone()]).collect::<Vec<_>>()
        };
        let now = self.gaps.iter().filter(|g| g.area == Area::Servers);
        let then = servers::gaps(world, other, &self.clients).0;
        // Both have the same servers in the same order.
        let both = then.iter().zip(now).filter(|(a, b)| a.title == b.title);
        both.flat_map(|(a, b)| ids(a).into_iter().zip(ids(b))).collect()
    }
    pub fn picked(&self, pick: &Pick) -> Res<Solved> {
        let gap = self.gaps.iter().find(|g| g.id == pick.gap);
        solution(gap.ok_or_else(|| fault!("syncChanged"))?, pick.side.as_deref())
    }
}
/// Saves what is solved, and what stays as it is.
pub fn settle(
    world: &World,
    x: &mut Agent,
    look: &Look,
    all: &[Solved],
    left: &[String],
) -> Res<()> {
    for s in all.iter().filter(|s| s.area == Area::Servers) {
        switch(world, x, &s.side, true)?;
    }
    let sync = x.sync.get_or_insert_default();
    sync.among = Some(look.clients.clone());
    let new = |id: &String| all.iter().any(|s| s.id == *id);
    let there = |id: &String| look.gaps.iter().any(|g| g.id == *id);
    // What has changed since is another mismatch, and nobody is told the old text of it.
    let before = sync.solved.take().unwrap_or_default();
    let mut kept = before.into_iter().filter(|s| !new(&s.id)).collect::<Vec<_>>();
    kept.retain(|s| s.area == Area::Servers || there(&s.id));
    let back: Vec<Solved> = kept.iter().filter(|s| left.contains(&s.id)).cloned().collect();
    kept.retain(|s| !left.contains(&s.id));
    kept.extend(all.iter().cloned());
    sync.solved = some(kept);
    let mut stay = sync.left.take().unwrap_or_default();
    stay.retain(|id| !new(id) && !left.contains(id) && there(id));
    stay.extend(left.iter().filter(|id| there(id) || back.iter().any(|s| s.id == **id)).cloned());
    sync.left = some(stay);
    turn_off(world, x, &back);
    Ok(())
}
/// No client reaches these servers through Fledgent any more.
fn turn_off(world: &World, x: &mut Agent, back: &[Solved]) {
    for s in back.iter().filter(|s| s.area == Area::Servers) {
        // The user has taken it out of the settings since, so there is nothing to turn off.
        let _ = switch(world, x, &s.side, false);
    }
}
/// What is saved about a mismatch that is solved in this way.
fn solution(gap: &Mismatch, side: Option<&str>) -> Res<Solved> {
    if gap.how.is_none() {
        return Err(gap.why.clone().map_or_else(|| fault!("syncNoWay"), crate::fault::Fault));
    }
    let side = match (side, gap.likely, &gap.sides[..]) {
        (Some(key), _, sides) => sides.iter().find(|s| s.key == key),
        (None, Some(likely), sides) => sides.get(likely.side),
        (None, None, [only]) => Some(only),
        _ => None,
    };
    let side = side.ok_or_else(|| fault!("syncSide"))?.key.clone();
    Ok(Solved { id: gap.id.clone(), area: gap.area, side })
}

impl Service {
    /// The answer to a request that solves something, takes it back or leaves it.
    pub fn change_alike(&self, a: &Agent, r: Request) -> Res<Done> {
        match r {
            Request::SyncSolve { picks, rest } => return self.sync_solve(a, picks, rest),
            Request::SyncUndo { gaps } => self.sync_undo(a, &gaps)?,
            Request::SyncAuto { rule } => self.sync_auto(a, rule)?,
            Request::SyncLeave { gap, back } => self.sync_leave(a, &gap, back == Some(true))?,
            _ => {}
        }
        Ok(Done::default())
    }
}
