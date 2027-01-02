//! What the page asks about messages, and what the user decides there.
use super::{
    place::{place, Side},
    rouse, End, State, Why,
};
use crate::{
    fault,
    fault::Res,
    service::{asks::Start, Service},
    terminal::About,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};

/// While the page is open, something that waits is never left alone for longer.
const LOOKS: Duration = Duration::from_secs(15);

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
pub enum MessageAsk {
    /// The newest ones. `seen` is the mark of the last answer.
    MessageList {
        agent: Option<String>,
        seen: Option<i64>,
        before: Option<f64>,
    },
    /// The whole text of one that was cut.
    MessageText {
        id: String,
    },
    /// Where it is in the conversation of the session that sent or got it.
    MessagePlace {
        id: String,
        side: Side,
    },
    /// Its sender may send as many again.
    MessageAllow {
        id: String,
    },
    MessageDrop {
        id: String,
    },
    /// Sends one again that has not arrived. A session that has ended goes on for it.
    MessageAgain {
        id: String,
        restart: Option<String>,
    },
}
impl Service {
    pub fn ask_messages(self: &Arc<Self>, q: MessageAsk) -> Res<Value> {
        let store = self.pool.get()?;
        let found = |id: &str| store.message(id)?.ok_or_else(|| fault!("messageGone"));
        match q {
            MessageAsk::MessageList { agent, seen, before } => {
                self.keep_posting()?;
                let look = store.look_at_messages(agent.as_deref(), seen, before)?;
                return Ok(serde_json::to_value(look)?);
            }
            MessageAsk::MessageText { id } => return Ok(found(&id)?.text.into()),
            MessageAsk::MessagePlace { id, side } => {
                return Ok(serde_json::to_value(place(self, &found(&id)?, side)?)?);
            }
            MessageAsk::MessageAllow { id } => {
                let m = found(&id)?;
                store.allow_more(&m.agent, &m.from.terminal)?;
                rouse(self, &m.agent)?;
            }
            MessageAsk::MessageDrop { id } => {
                if !store.drop_message(&id)? {
                    // It went in at this moment.
                    return Err(fault!("messageGone"));
                }
            }
            MessageAsk::MessageAgain { id, restart } => {
                let m = found(&id)?;
                let a = store.get(&m.agent)?;
                if !a.messages() {
                    return Err(fault!("messagesOff"));
                }
                if m.state != State::Failed {
                    return Err(fault!("messageGone"));
                }
                let open = |x: &About| {
                    let same =
                        m.to.key.is_some() && x.resume == m.to.key && x.client == m.to.client;
                    x.ended.is_none() && (x.id == m.to.terminal || (same && x.agent == a.id))
                };
                // Only restart the exact recipient that failed delivery and was confirmed.
                // A session resumed in another window must never be interrupted.
                if let Some(target) = restart {
                    if m.why != Some(Why::Old) || target != m.to.terminal {
                        return Err(fault!("messageGone"));
                    }
                    let all = self.terminals.agents()?;
                    if let Some(recipient) =
                        all.iter().find(|x| x.id == target && x.ended.is_none())
                    {
                        if recipient.agent != a.id || recipient.client != m.to.client {
                            return Err(fault!("messageGone"));
                        }
                        if recipient.resume.is_none() && m.to.key.is_none() {
                            return Err(fault!("messageCannotGoOn"));
                        }
                        self.terminals.ask(&json!({"op":"terminalStop","id":target}))?;
                        let until = Instant::now() + Duration::from_secs(6);
                        while self.terminals.state(&target).is_some_and(|s| s.ended.is_none()) {
                            if Instant::now() >= until {
                                return Err(fault!("endStays"));
                            }
                            std::thread::sleep(Duration::from_millis(100));
                        }
                    }
                }
                let all = self.terminals.agents()?;
                let to = match all.iter().find(|x| open(x)) {
                    Some(about) => End::of(about),
                    None => {
                        // The client says its ID only after a while, and the last look has it.
                        let last = all.iter().find(|x| x.id == m.to.terminal);
                        let key = last.and_then(|x| x.resume.clone()).or_else(|| m.to.key.clone());
                        let key = key.ok_or_else(|| fault!("messageCannotGoOn"))?;
                        let terminal = self.start(
                            Start {
                                options: None,
                                member: None,
                                agent: a.id.clone(),
                                client: m.to.client,
                                task: None,
                                files: None,
                                resume: Some(key.clone()),
                                size: None,
                                optimize: None,
                            },
                            None,
                        )?;
                        End { terminal, key: Some(key), ..m.to.clone() }
                    }
                };
                store.send_again(&m, &to)?;
                rouse(self, &a.id)?;
                return Ok(json!({ "terminal": to.terminal }));
            }
        }
        Ok(Value::Null)
    }
    /// The process that brings messages ends with the terminal that it came out of, and with the
    /// computer. As long as the app is open, another one takes its place.
    pub fn keep_posting(&self) -> Res<()> {
        {
            let mut posted = self.posted.lock();
            if posted.is_some_and(|at| at.elapsed() < LOOKS) {
                return Ok(());
            }
            *posted = Some(Instant::now());
        }
        for agent in self.pool.get()?.with_open_messages()? {
            rouse(self, &agent)?;
        }
        Ok(())
    }
}
