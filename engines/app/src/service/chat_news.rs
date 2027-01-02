//! A chat can release every terminal between two polls. Read its last turn
//! alongside live activity, without opening any conversation files.
use super::{sessions::Shown, work::MAIN, Service};
use crate::{fault::Res, types::now};
use rusqlite::OptionalExtension;
use serde::Serialize;
use std::collections::BTreeMap;

/// Longer than the interval between looks at a hidden window.
const RECENT_MS: i64 = 60_000;

#[derive(Serialize)]
pub(super) struct Chat {
    agent: String,
    question: String,
    mood: String,
    turn: String,
    /// It stands beside this work and not on the page of the team.
    #[serde(skip_serializing_if = "Option::is_none")]
    work: Option<String>,
}

#[derive(Default)]
struct Activity {
    waiting: bool,
    working: bool,
    failed: bool,
    idle: bool,
    unknown: bool,
}

pub(super) fn chats(app: &Service, list: &mut [Shown]) -> Res<Vec<Chat>> {
    // Only the exact terminal attached to the chat belongs to it. A member
    // can also work independently in the same project and client.
    let s = app.pool.get()?;
    let mut groups = BTreeMap::new();
    let mut link = s.sql(
        "SELECT question FROM team_terminals WHERE terminal=? AND agent=? AND member=? AND client=?",
    )?;
    for x in list {
        let t = &x.about;
        let member = t.member.as_deref().unwrap_or(MAIN);
        let Some(root) = link
            .query_row([&t.id, &t.agent, member, t.client.name()], |r| r.get::<_, String>(0))
            .optional()?
        else {
            continue;
        };
        x.chat = Some(root.clone());
        let group = groups.entry((t.agent.clone(), root)).or_insert_with(Activity::default);
        if let Some(end) = &t.ended {
            group.failed |= end.code != 0. && end.stopped != Some(true) && end.lost != Some(true);
        } else if let Some(look) = &x.look {
            group.waiting |= look.state == "waiting";
            group.working |= look.state == "working";
            group.idle |= look.state == "idle";
            group.unknown |= look.state == "unknown";
        } else {
            group.unknown = true;
        }
    }
    let mut recent =
        s.sql("SELECT agent,question,turn,mood FROM team_activity WHERE changed>=?")?;
    let mut rows = recent.query([now() as i64 - RECENT_MS])?;
    let mut chats = BTreeMap::new();
    while let Some(row) = rows.next()? {
        chats.insert(
            (row.get(0)?, row.get(1)?),
            (row.get::<_, String>(2)?, row.get::<_, String>(3)?),
        );
    }
    drop(rows);
    for (key, group) in groups {
        // Beyond the recent window, retain the turn ID for long jobs and
        // ongoing approvals. A window can close while its clients keep going.
        let current = if let Some(current) = chats.remove(&key) {
            Some(current)
        } else {
            s.sql("SELECT turn,mood FROM team_activity WHERE agent=? AND question=?")?
                .query_row([&key.0, &key.1], |r| Ok((r.get(0)?, r.get(1)?)))
                .optional()?
        };
        let (turn, mut mood) = current.unwrap_or_else(|| (String::new(), "stopped".into()));
        // An observer knows when the reply is complete, even if the client
        // goes idle between tools. Without one the tray follows the clients.
        if group.waiting {
            mood = "waiting".into();
        } else if !app.team.watching(&key.0, &turn) {
            if group.working {
                mood = "working".into();
            } else if group.failed {
                mood = "failed".into();
            } else if group.idle
                && !group.unknown
                && (turn.is_empty() || matches!(mood.as_str(), "waiting" | "working"))
            {
                mood = "idle".into();
            }
        }
        chats.insert(key, (turn, mood));
    }
    let mut about = s.sql(
        "SELECT json_extract(body,'$.work.item') FROM team_questions WHERE agent=? AND id=?",
    )?;
    let mut all = vec![];
    for ((agent, question), (turn, mood)) in chats {
        let work: Option<Option<String>> =
            about.query_row([&agent, &question], |r| r.get(0)).optional()?;
        all.push(Chat { agent, question, turn, mood, work: work.flatten() });
    }
    Ok(all)
}
