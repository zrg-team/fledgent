//! The messages in the database. Several processes change them at the same time, so each step asks for
//! the state that it goes on from.
use super::{End, Message, State, Why};
use crate::{fault::Res, store::Store, types::now};
use fledgent_js as js;
use rusqlite::{params, OptionalExtension, Row};
use serde::{de::DeserializeOwned, Serialize};
use serde_json::{json, Value};
use serde_with::skip_serializing_none;

pub(crate) const TABLES: &str = "
 CREATE TABLE IF NOT EXISTS session_messages(
   id TEXT PRIMARY KEY, agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
   at INTEGER NOT NULL, changed INTEGER NOT NULL, sender TEXT NOT NULL, receiver TEXT NOT NULL,
   ends TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, why TEXT,
   place INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS by_message_date ON session_messages(agent,at);
 CREATE INDEX IF NOT EXISTS open_messages ON session_messages(agent) WHERE state IN ('waiting','sending');
 CREATE TABLE IF NOT EXISTS message_allowances(
   agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE, sender TEXT NOT NULL,
   at INTEGER NOT NULL, PRIMARY KEY(agent,sender));
 CREATE TABLE IF NOT EXISTS message_news(one INTEGER PRIMARY KEY CHECK(one=1), rev INTEGER NOT NULL);
 INSERT OR IGNORE INTO message_news VALUES(1,0);";

/// So many of a project are kept. Those that still wait always are.
const KEPT: i64 = 1000;
/// So many are in one answer, and so much of each text.
pub const PAGE: usize = 100;
const START: usize = 1200;
const ALL: &str = "id,agent,at,changed,ends,body,state,why";

/// What the page knows, and what is new.
#[skip_serializing_none]
#[derive(Serialize)]
pub struct Look {
    pub mark: i64,
    /// None when it is still as the page knows it.
    pub messages: Option<Vec<Message>>,
    /// There are older ones.
    pub more: Option<bool>,
}
fn read<T: DeserializeOwned>(text: &str) -> rusqlite::Result<T> {
    serde_json::from_str(text).map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))
}
fn word(of: impl Serialize) -> String {
    serde_json::to_value(of).ok().and_then(|v| v.as_str().map(str::to_owned)).unwrap_or_default()
}
fn message(r: &Row) -> rusqlite::Result<Message> {
    let (from, to): (End, End) = read(r.get_ref(4)?.as_str()?)?;
    let named = |text: String| Value::from(text);
    let state = State::deserialize(named(r.get(6)?));
    let why = r.get::<_, Option<String>>(7)?.map(named).map(Why::deserialize);
    Ok(Message {
        id: r.get(0)?,
        agent: r.get(1)?,
        at: r.get::<_, i64>(2)? as f64,
        changed: r.get::<_, i64>(3)? as f64,
        from,
        to,
        text: r.get(5)?,
        cut: None,
        // A newer version can know more of them.
        state: state.unwrap_or(State::Failed),
        why: why.and_then(Result::ok),
    })
}
use serde::Deserialize;

impl Store {
    fn tell_pages(&self) -> Res<()> {
        self.sql("UPDATE message_news SET rev=rev+1")?.execute([])?;
        Ok(())
    }
    /// Whether a terminal belongs to a chat of the team.
    pub fn chats_in(&self, terminal: &str) -> Res<bool> {
        let sql = "SELECT EXISTS(SELECT 1 FROM team_terminals WHERE terminal=?)";
        Ok(self.sql(sql)?.query_row([terminal], |r| r.get(0))?)
    }
    pub fn keep_message(&self, m: &Message) -> Res<()> {
        self.transaction(|| {
            let ends = js::text(&json!([m.from, m.to]));
            self.sql(
                "INSERT INTO session_messages(id,agent,at,changed,sender,receiver,ends,body,state,why)
                 VALUES(?,?,?,?,?,?,?,?,?,?)",
            )?
            .execute(params![
                m.id,
                m.agent,
                m.at as i64,
                m.changed as i64,
                m.from.terminal,
                m.to.terminal,
                ends,
                m.text,
                word(m.state),
                m.why.map(word)
            ])?;
            self.sql(
                "DELETE FROM session_messages WHERE agent=?1 AND state IN ('delivered','failed') AND id IN
                 (SELECT id FROM session_messages WHERE agent=?1 ORDER BY at DESC,rowid DESC LIMIT -1 OFFSET ?2)",
            )?
            .execute(params![m.agent, KEPT])?;
            self.tell_pages()
        })
    }
    pub fn message(&self, id: &str) -> Res<Option<Message>> {
        let sql = format!("SELECT {ALL} FROM session_messages WHERE id=?");
        Ok(self.sql(&sql)?.query_row([id], message).optional()?)
    }
    /// Those that are not there yet, oldest first, with the place in the log of the other session from
    /// which on it can be found.
    pub fn open_messages(&self, agent: &str) -> Res<Vec<(Message, u64)>> {
        let sql = format!(
            "SELECT {ALL},place FROM session_messages
             WHERE agent=? AND state IN ('waiting','sending') ORDER BY at,rowid"
        );
        self.rows(&sql, [agent], |r| Ok((message(r)?, r.get::<_, i64>(8)? as u64)))
    }
    /// The projects with messages that are not there yet.
    pub fn with_open_messages(&self) -> Res<Vec<String>> {
        let sql =
            "SELECT DISTINCT agent FROM session_messages WHERE state IN ('waiting','sending')";
        self.rows(sql, [], |r| r.get(0))
    }
    /// The last messages that a session has sent and that did not arrive.
    pub fn undelivered(&self, agent: &str, sender: &str) -> Res<Vec<Message>> {
        let sql = format!(
            "SELECT {ALL} FROM session_messages WHERE agent=? AND sender=? AND state<>'delivered'
             ORDER BY at DESC,rowid DESC LIMIT 5"
        );
        self.rows(&sql, [agent, sender], message)
    }
    /// Goes on from one of these states to another one. False when somebody else was faster.
    pub fn step(&self, id: &str, from: &[State], to: State, why: Option<Why>) -> Res<bool> {
        self.transaction(|| {
            let sql = "SELECT state,why FROM session_messages WHERE id=?";
            let known = self
                .sql(sql)?
                .query_row([id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?)));
            let Some((state, before)) = known.optional()? else { return Ok(false) };
            if !from.iter().any(|one| word(one) == state) {
                return Ok(false);
            }
            let (next, why) = (word(to), why.map(word));
            if next != state || why != before {
                self.sql("UPDATE session_messages SET state=?,why=?,changed=? WHERE id=?")?
                    .execute(params![next, why, now() as i64, id])?;
                self.tell_pages()?;
            }
            Ok(true)
        })
    }
    /// The last step before a message goes in. What the user wants counts until this moment.
    pub fn take_message(&self, agent: &str, id: &str, place: u64) -> Res<bool> {
        self.transaction(|| {
            if !self.get(agent)?.messages()
                || !self.step(id, &[State::Waiting], State::Sending, None)?
            {
                return Ok(false);
            }
            self.sql("UPDATE session_messages SET place=? WHERE id=?")?
                .execute(params![place as i64, id])?;
            Ok(true)
        })
    }
    /// The session whose ID begins like this, from the messages that it has sent or got.
    pub fn end_named(&self, agent: &str, start: &str) -> Res<Option<End>> {
        let sql = "SELECT ends FROM session_messages WHERE agent=?1 AND
                   (substr(sender,1,length(?2))=?2 OR substr(receiver,1,length(?2))=?2) ORDER BY at DESC LIMIT 1";
        let ends =
            self.sql(sql)?.query_row([agent, start], |r| r.get::<_, String>(0)).optional()?;
        let ends: Option<[End; 2]> = ends.map(|ends| serde_json::from_str(&ends)).transpose()?;
        Ok(ends.and_then(|ends| ends.into_iter().find(|end| end.terminal.starts_with(start))))
    }
    /// Writes down the keys of both sessions once they are known. The page links to them.
    pub fn know_ends(&self, m: &Message) -> Res<()> {
        let ends = js::text(&json!([m.from, m.to]));
        let sql = "UPDATE session_messages SET ends=?1 WHERE id=?2 AND ends<>?1";
        if self.sql(sql)?.execute([&ends, &m.id])? > 0 {
            self.tell_pages()?;
        }
        Ok(())
    }
    /// Sends one again, to the terminal in which its session goes on.
    pub fn send_again(&self, m: &Message, to: &End) -> Res<()> {
        self.transaction(|| {
            if self.step(&m.id, &[State::Failed], State::Waiting, None)? {
                self.sql("UPDATE session_messages SET receiver=?,ends=? WHERE id=?")?
                    .execute(params![to.terminal, js::text(&json!([m.from, to])), m.id])?;
            }
            Ok(())
        })
    }
    /// Takes one away that has not gone in. One on its way stays.
    pub fn drop_message(&self, id: &str) -> Res<bool> {
        self.transaction(|| {
            let sql = "DELETE FROM session_messages WHERE id=? AND state IN ('waiting','failed')";
            let gone = self.sql(sql)?.execute([id])? > 0;
            self.tell_pages()?;
            Ok(gone)
        })
    }
    /// Nothing that waits goes in any more.
    pub fn stop_messages(&self, agent: &str) -> Res<()> {
        self.transaction(|| {
            self.sql(
                "UPDATE session_messages SET state='failed',why='off',changed=?
                 WHERE agent=? AND state='waiting'",
            )?
            .execute(params![now() as i64, agent])?;
            self.tell_pages()
        })
    }
    /// How many messages of a session have gone in since the user last allowed it more.
    pub fn sent_since(&self, agent: &str, sender: &str) -> Res<(i64, f64)> {
        let sql = "SELECT coalesce(max(at),0) FROM message_allowances WHERE agent=? AND sender=?";
        let since: i64 = self.sql(sql)?.query_row([agent, sender], |r| r.get(0))?;
        let sql = "SELECT count(*),coalesce(max(changed),0) FROM session_messages
          WHERE agent=? AND sender=? AND state IN ('sending','delivered') AND changed>?";
        let (sent, last) = self
            .sql(sql)?
            .query_row(params![agent, sender, since], |r| Ok((r.get(0)?, r.get::<_, i64>(1)?)))?;
        Ok((sent, last as f64))
    }
    pub fn allow_more(&self, agent: &str, sender: &str) -> Res<()> {
        self.sql("INSERT OR REPLACE INTO message_allowances VALUES(?,?,?)")?.execute(params![
            agent,
            sender,
            now() as i64
        ])?;
        self.tell_pages()
    }
    /// The newest messages, of one project or of all. Nothing when the page knows them already.
    pub fn look_at_messages(
        &self,
        agent: Option<&str>,
        known: Option<i64>,
        before: Option<f64>,
    ) -> Res<Look> {
        let mark: i64 = self.sql("SELECT rev FROM message_news")?.query_row([], |r| r.get(0))?;
        if known == Some(mark) {
            return Ok(Look { mark, messages: None, more: None });
        }
        // Those that wait are always among them.
        let sql = format!(
            "SELECT {ALL} FROM session_messages WHERE (?1 IS NULL OR agent=?1) AND (
               (?2 IS NULL AND state IN ('waiting','sending')) OR rowid IN (
                 SELECT rowid FROM session_messages
                 WHERE (?1 IS NULL OR agent=?1) AND (?2 IS NULL OR at<?2)
                 ORDER BY at DESC,rowid DESC LIMIT ?3))
             ORDER BY at DESC,rowid DESC"
        );
        let most = PAGE as i64 + 1;
        let mut all = self.rows(&sql, params![agent, before.map(|at| at as i64), most], message)?;
        let more = all.len() > PAGE;
        if more && !all.last().is_some_and(Message::is_open) {
            all.pop();
        }
        for m in &mut all {
            if let Some((at, _)) = m.text.char_indices().nth(START) {
                m.text.truncate(at);
                m.cut = Some(true);
            }
        }
        Ok(Look { mark, messages: Some(all), more: more.then_some(true) })
    }
}
