//! Says which member of the team a session works for. A session can go on after the app that started it
//! has closed, and its member still has to reach its own notes and skills then. So this is in the
//! database. The session has the token, and only the hash of it is kept.
use super::members::SESSION_MEMBER;
use crate::{fault::Res, home::World, project::hash, store::Store, types::now};
use fledgent_js as js;
use rusqlite::{params, OptionalExtension};

/// A session that has outlived the app does not say when it ends. This is longer than any of them runs.
const KEPT: f64 = 90.0 * 86_400_000.0;

pub struct Badge {
    /// The terminal of the app that the session runs in.
    pub terminal: Option<String>,
}
/// The app starts a session for this member.
pub fn give(world: &World, token: &str, agent: &str, client: &str, member: &str) -> Res<()> {
    let s = Store::open(world)?;
    s.transaction(|| {
        s.db.execute("DELETE FROM member_badges WHERE at<?", [now() - KEPT])?;
        s.db.execute(
            "INSERT INTO member_badges(token,agent,client,member,at) VALUES (?,?,?,?,?)",
            params![hash(token), agent, client, member, now()],
        )?;
        Ok(())
    })
}
pub fn place(world: &World, token: &str, terminal: &str) -> Res<()> {
    let s = Store::open(world)?;
    s.db.execute("UPDATE member_badges SET terminal=? WHERE token=?", [terminal, &hash(token)])?;
    Ok(())
}
/// The session has ended.
pub fn take(world: &World, token: &str) -> Res<()> {
    Store::open(world)?.db.execute("DELETE FROM member_badges WHERE token=?", [hash(token)])?;
    Ok(())
}
/// The badge of the session that this program runs in. None when it is not one of the member, the project
/// and the client that it names.
pub fn shown(world: &World, s: &Store) -> Res<Option<Badge>> {
    let pass = world.var("FLEDGENT_MCP_PIPE").and_then(|text| js::parse(text).ok());
    let token = pass.as_ref().and_then(|pass| pass["token"].as_str());
    let names = ["FLEDGENT_SESSION_AGENT", "FLEDGENT_SESSION_CLIENT", SESSION_MEMBER];
    let (Some(token), [Some(agent), Some(client), Some(member)]) =
        (token, names.map(|name| world.var(name)))
    else {
        return Ok(None);
    };
    Ok(s.db
        .query_row(
            "SELECT terminal FROM member_badges WHERE token=? AND agent=? AND client=? AND member=?",
            [&*hash(token), agent, client, member],
            |r| Ok(Badge { terminal: r.get(0)? }),
        )
        .optional()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};
    use serde_json::json;

    #[test]
    fn only_the_session_that_got_a_badge_can_show_it() {
        let desk = Desk::new("badge");
        let (w, a) = (world(&desk, &[]), agent(&desk));
        let s = Store::open(&w).unwrap();
        s.add(&a).unwrap();
        give(&w, "one", &a.id, "claude", "m-lens").unwrap();
        let session = |token: &str, client: &str, member: &str| {
            let mut w = w.clone();
            w.set("FLEDGENT_MCP_PIPE", js::text(&json!({ "endpoint": 1, "token": token })));
            w.set("FLEDGENT_SESSION_AGENT", a.id.clone());
            w.set("FLEDGENT_SESSION_CLIENT", client.into());
            w.set(SESSION_MEMBER, member.into());
            w
        };
        let own = session("one", "claude", "m-lens");
        assert_eq!(shown(&own, &s).unwrap().unwrap().terminal, None);
        place(&w, "one", "t-1").unwrap();
        assert_eq!(shown(&own, &s).unwrap().unwrap().terminal.as_deref(), Some("t-1"));
        for other in [
            session("two", "claude", "m-lens"),
            session("one", "codex", "m-lens"),
            session("one", "claude", "m-other"),
            w.clone(),
        ] {
            assert!(shown(&other, &s).unwrap().is_none());
        }
        // Who can read the database does not get the token.
        let kept: String =
            s.db.query_row("SELECT token FROM member_badges", [], |r| r.get(0)).unwrap();
        assert_eq!(kept, hash("one"));
        // One that nobody has taken back does not stay for ever.
        s.db.execute("UPDATE member_badges SET at=at-?", [KEPT + 1000.0]).unwrap();
        give(&w, "two", &a.id, "claude", "m-lens").unwrap();
        assert!(shown(&own, &s).unwrap().is_none());
        take(&w, "two").unwrap();
        assert!(shown(&session("two", "claude", "m-lens"), &s).unwrap().is_none());
    }
}
