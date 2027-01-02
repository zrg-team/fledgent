//! What the user's subscriptions still allow. The figures come from the clients themselves:
//! from what they keep on disk, and on request by asking the client's own program.
//! Login files are never read, and no check sends a prompt to a model.
use crate::clients::own;
use fledgent_clients::Client;
use fledgent_scan::session::Tokens;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};

#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub client: String,
    /// When the client last knew these figures, in milliseconds. Absent when it never told.
    pub at: Option<i64>,
    pub name: Option<String>,
    pub windows: Vec<Window>,
    pub credit: Option<Credit>,
    /// How often the user can still reset a limit early.
    pub resets_left: Option<u64>,
    /// The model that the client uses when none is chosen.
    pub model: Option<String>,
    /// The program did not answer the last time, and has not told anything since.
    #[serde(default)]
    pub failed: bool,
    /// Its program is here and can say what the plan allows.
    #[serde(default)]
    pub asks: bool,
    /// When its program was last asked, in milliseconds, whether it answered or not.
    #[serde(default)]
    pub tried: Option<i64>,
}
/// Whether the programs of the clients are asked, which takes seconds.
#[derive(Clone, Copy, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Live {
    Never,
    /// Only those that were left alone for long enough.
    Due,
    /// The user wants to know it now.
    Always,
}
/// So long, in milliseconds, a client is left alone after it told something or was asked. Who
/// opens the page again and again would start it each time.
const PAUSE: i64 = 5 * 60_000;
/// A limit that starts again after some time.
#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Window {
    /// The model or feature this limit is for. Absent when it covers everything.
    pub scope: Option<String>,
    pub minutes: Option<i64>,
    /// Percent used. Absent when the limit started again after the figures were taken.
    pub used: Option<f64>,
    pub resets: Option<i64>,
    #[serde(default)]
    pub pace: Option<Pace>,
    #[serde(default)]
    pub spent: Option<Spent>,
}
/// Where the use so far leads, if it goes on at the same speed.
#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Pace {
    /// Percent used at the end of the window.
    pub projected: f64,
    pub runs_out: Option<i64>,
}
/// What the logs on this machine show since the window started.
#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Spent {
    pub tokens: Tokens,
    pub usd: f64,
    /// Calls that are not in `usd`, because their model has no price.
    pub unpriced: u64,
}
#[derive(Clone, Default, Serialize, Deserialize, PartialEq, Debug)]
pub struct Credit {
    /// A currency code. Absent for credits that are not money.
    pub currency: Option<String>,
    pub used: Option<f64>,
    pub limit: Option<f64>,
    pub balance: Option<f64>,
    pub unlimited: bool,
}

/// Where one client keeps its data, and how to start it.
#[derive(Clone, Default, Deserialize)]
pub struct Source {
    /// Folders with logs, or databases.
    pub logs: Vec<PathBuf>,
    /// The program and its first arguments. Absent when it is not installed.
    pub run: Option<Vec<String>>,
    /// What only its own file needs. The file with the same name in engines/app sends it.
    #[serde(flatten)]
    pub own: Map<String, Value>,
}

impl Window {
    /// The first moment that counts for this window.
    pub fn starts(&self, now: i64) -> Option<i64> {
        let resets = self.resets?;
        if resets <= now {
            return Some(resets);
        }
        Some(resets - self.minutes? * 60_000)
    }
    fn settle(&mut self, at: i64, now: i64) {
        self.pace = None;
        if self.resets.is_some_and(|r| r <= now) {
            self.used = None;
        }
        let (Some(used), Some(resets), Some(minutes)) = (self.used, self.resets, self.minutes)
        else {
            return;
        };
        let span = (minutes * 60_000) as f64;
        let start = resets as f64 - span;
        let part = (at as f64 - start) / span;
        // The first moments of a window say little about the rest of it.
        if used <= 0.0 || used >= 100.0 || !(0.05..1.0).contains(&part) {
            return;
        }
        let projected = used / part;
        let runs_out = (projected > 100.0).then(|| (start + span * part * 100.0 / used) as i64);
        self.pace = Some(Pace { projected, runs_out });
    }
}

impl Plan {
    fn settle(&mut self, now: i64) {
        // Some clients report only the spending cap and what has been spent.
        if let Some(credit) = &mut self.credit {
            if let (false, None, Some(cap), Some(used)) =
                (credit.unlimited, credit.balance, credit.limit, credit.used)
            {
                credit.balance = Some((cap - used).max(0.0));
            }
        }
        if let Some(at) = self.at {
            self.windows.iter_mut().for_each(|w| w.settle(at, now));
        }
    }
    /// When it told something or was asked, whichever was later.
    pub fn last(&self) -> Option<i64> {
        self.at.max(self.tried)
    }
    /// A client that does not answer has to rest as well, or it would be asked every time.
    fn is_due(&self, live: Live, now: i64) -> bool {
        match live {
            Live::Never => false,
            Live::Due => self.last().is_none_or(|last| now - last >= PAUSE),
            Live::Always => true,
        }
    }
    /// There is no plan to report, or nobody knows it.
    fn is_empty(&self) -> bool {
        self.windows.is_empty() && self.credit.is_none()
    }
}
/// What the client has written down by itself, or what it said when it was asked.
fn newest(seen: Option<Plan>, old: Option<Plan>) -> Plan {
    match (seen, old) {
        // Another account is in use, so no figure that was known is true for it.
        (Some(seen), old) if seen.at.is_none() => old.filter(Plan::is_empty).unwrap_or(seen),
        // Logs hold the limits only. The rest is still what the program said.
        (Some(seen), Some(old)) if seen.at > old.at => {
            Plan { model: old.model, resets_left: old.resets_left, tried: old.tried, ..seen }
        }
        (_, Some(old)) => old,
        (seen, None) => seen.unwrap_or_default(),
    }
}
/// The newest figures for one client. It may write them down only when it is asked, so without
/// `live` they can be days old.
pub fn check(
    client: Client,
    source: &Source,
    old: Option<Plan>,
    live: Live,
    dir: &Path,
    now: i64,
) -> Plan {
    let own = own(client);
    let mut plan = newest(own.seen(source), old);
    plan.settle(now);
    let run = source.run.as_deref().filter(|_| own.asks());
    if let Some(run) = run.filter(|_| plan.is_due(live, now)) {
        match own.ask(run, source, dir) {
            Some(told) => {
                plan = told;
                plan.settle(now);
            }
            // A client without any figures can be one that nobody uses.
            None => plan.failed |= !plan.is_empty() || live == Live::Always,
        }
        plan.tried = Some(now);
    }
    plan.client = client.to_string();
    plan.asks = run.is_some();
    plan
}

pub fn iso(v: &Value) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok().map(|t| t.timestamp_millis())
}
/// Names come from other programs, so only short plain ones are kept.
pub fn name(v: &Value) -> Option<String> {
    let s = v.as_str()?.trim();
    let plain = |c: char| c.is_alphanumeric() || " ._-+/:()".contains(c);
    (!s.is_empty() && s.chars().count() <= 64 && s.chars().all(plain)).then(|| s.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    const HOUR: i64 = 3_600_000;
    fn window(used: f64) -> Window {
        Window {
            used: Some(used),
            minutes: Some(600),
            resets: Some(10 * HOUR),
            ..Default::default()
        }
    }
    #[test]
    fn remaining_credit_prefers_the_reported_balance() {
        let left = |balance, unlimited, used| {
            let credit =
                Credit { limit: Some(20.0), used, balance, unlimited, ..Default::default() };
            let mut plan = Plan { credit: Some(credit), ..Default::default() };
            plan.settle(HOUR);
            plan.credit.unwrap().balance
        };
        assert_eq!(left(None, false, Some(2.5)), Some(17.5));
        assert_eq!(left(None, false, Some(23.0)), Some(0.0));
        assert_eq!(left(Some(9.0), false, Some(2.5)), Some(9.0));
        assert_eq!(left(None, false, None), None);
        assert_eq!(left(None, true, Some(2.5)), None);
    }
    #[test]
    fn pace_shows_when_a_limit_runs_out() {
        let mut w = window(50.0);
        w.settle(2 * HOUR, 2 * HOUR);
        assert_eq!(w.pace, Some(Pace { projected: 250.0, runs_out: Some(4 * HOUR) }));
        let mut w = window(10.0);
        w.settle(2 * HOUR, 2 * HOUR);
        assert_eq!(w.pace, Some(Pace { projected: 50.0, runs_out: None }));
        let mut early = window(3.0);
        early.settle(HOUR / 10, HOUR / 10);
        assert_eq!(early.pace, None);
    }
    fn known(at: i64) -> Plan {
        Plan { at: Some(at), windows: vec![window(50.0)], ..Default::default() }
    }
    #[test]
    fn a_client_is_asked_when_its_figures_are_old() {
        let now = 2 * HOUR;
        let due = |plan: &Plan| plan.is_due(Live::Due, now);
        assert!(due(&Plan::default()) && due(&known(now - PAUSE)));
        assert!(!due(&known(now - PAUSE + 1)));
        // It was asked since, but its figures are still the old ones.
        assert!(!due(&Plan { tried: Some(now - PAUSE + 1), ..known(0) }));
        assert!(known(now).is_due(Live::Always, now) && !known(0).is_due(Live::Never, now));
    }
    #[test]
    fn a_silent_client_keeps_its_figures_and_the_page_can_tell() {
        let (now, dir) = (2 * HOUR, std::env::temp_dir());
        let gone =
            Source { run: Some(vec!["fledgent-no-such-program".into()]), ..Default::default() };
        let ask = |old, live, now| check(Client::Claude, &gone, old, live, &dir, now);
        let plan = ask(Some(known(HOUR)), Live::Due, now);
        assert_eq!((plan.at, plan.windows[0].used), (Some(HOUR), Some(50.0)));
        assert!(plan.failed && plan.asks);
        // The page looks again soon, but the client is left alone for a while.
        let later = |live, wait| ask(Some(plan.clone()), live, now + wait);
        let next = later(Live::Due, PAUSE - 1);
        assert!(next.failed && next.tried == Some(now));
        assert_eq!(later(Live::Due, PAUSE).tried, Some(now + PAUSE));
        assert_eq!(later(Live::Always, 1).tried, Some(now + 1));
        assert!(!newest(Some(known(now)), Some(plan)).failed);
        // Nobody has to hear about a client that they may not use, unless they asked.
        let quiet = ask(None, Live::Due, now);
        assert!(!quiet.failed && quiet.tried == Some(now));
        assert!(ask(None, Live::Always, now).failed);
        assert!(!check(Client::Opencode, &gone, None, Live::Always, &dir, now).asks);
    }
    #[test]
    fn the_figures_of_another_account_are_not_shown() {
        let other = |old| newest(Some(Plan::default()), Some(old));
        let plan = other(Plan { tried: Some(HOUR), ..known(HOUR) });
        assert!(plan.windows.is_empty() && plan.is_due(Live::Due, HOUR));
        // Once it was asked for the new account, it can rest, even when it had nothing to tell.
        for at in [None, Some(HOUR)] {
            let plan = other(Plan { at, tried: Some(HOUR), ..Default::default() });
            assert!(!plan.is_due(Live::Due, HOUR + 1));
        }
    }
    #[test]
    fn a_window_that_started_again_has_no_known_use() {
        let mut w = window(50.0);
        assert_eq!(w.starts(HOUR), Some(0));
        w.settle(2 * HOUR, 11 * HOUR);
        assert_eq!((w.used, w.pace.clone()), (None, None));
        assert_eq!(w.starts(11 * HOUR), Some(10 * HOUR));
    }
}
