//! Where a message stands in the conversation of one of its two sessions, so that the page can show it
//! there. The session that got it has the ID of the message in its log. The one that sent it only has
//! the command, which is known by its words and its time.
use super::{End, Message};
use crate::{
    fault::Res,
    service::{
        asks::Find,
        storage::{key_of, Stored},
        Service,
    },
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use serde_with::skip_serializing_none;
use std::path::Path;

/// Which of the two sessions.
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    From,
    To,
}
#[skip_serializing_none]
#[derive(Serialize)]
pub struct Place {
    /// None when it is no longer on the disk.
    pub session: Option<Stored>,
    /// None when the conversation does not have it, or not any more.
    pub hit: Option<Value>,
}
/// So many words are enough to tell one message from another one.
const WORDS: usize = 8;
/// Two programs write down the time, and one of them can be a little later.
const LATER: f64 = 60_000.;

/// Words that a shell, a script and a log all leave as they are.
fn plain(text: &str) -> String {
    let all = text.split(|c: char| !c.is_alphanumeric()).filter(|w| w.chars().count() > 2);
    all.take(WORDS).collect::<Vec<_>>().join(" ")
}
/// The last of these commands that had begun when the message was sent. Without one, the first after it.
fn nearest(hits: Vec<Value>, at: f64) -> Option<Value> {
    let since = |hit: &Value| at - hit["at"].as_f64().unwrap_or_default();
    let fits = |hit: &Value| hit["kind"] == "step" && since(hit) >= -LATER;
    let far = |hit: &Value| (since(hit) < 0., since(hit).abs());
    hits.into_iter().filter(fits).min_by(|a, b| far(a).partial_cmp(&far(b)).unwrap())
}
/// A new session has no ID until its first request, and its terminal knows it later on.
fn key(app: &Service, end: &End) -> Res<Option<String>> {
    if end.key.is_some() {
        return Ok(end.key.clone());
    }
    let all = app.terminals.agents()?;
    Ok(all.into_iter().find(|x| x.id == end.terminal).and_then(|x| x.resume))
}
pub fn place(app: &Service, m: &Message, side: Side) -> Res<Place> {
    let end = if side == Side::From { &m.from } else { &m.to };
    let Some(key) = key(app, end)? else { return Ok(Place { session: None, hit: None }) };
    let find = |text: String, tools: bool| -> Res<Vec<Value>> {
        let (client, tools) = (end.client, Some(tools));
        let q = Find { client, key: key.clone(), task: None, text, tools, role: None };
        app.search.hits(app, &q)
    };
    let hit = match side {
        Side::To => find(m.id.clone(), false)?.into_iter().find(|hit| hit["kind"] == "message"),
        Side::From => {
            let own = Path::new(&app.world.app).file_stem().unwrap_or_default().to_string_lossy();
            // A text can come out of a file, and then the command does not have its words.
            let ways =
                [format!("send {}", plain(&m.text)), "freehand send".into(), format!("{own} send")];
            let mut found = None;
            for text in ways {
                found = nearest(find(text, true)?, m.at);
                if found.is_some() {
                    break;
                }
            }
            found
        }
    };
    let session = app.storage.named(app, &[key_of(end.client, &key)], 1)?.into_iter().next();
    Ok(Place { session, hit })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn only_words_that_no_shell_changes_are_looked_for() {
        assert_eq!(
            plain("It's `done`: \"status\" & $HOME\n— Đã xong 100%"),
            "done status HOME xong 100"
        );
        assert_eq!(plain(&"word ".repeat(40)).split(' ').count(), WORDS);
        assert_eq!(plain("?"), "");
    }
    #[test]
    fn the_command_that_had_begun_last_has_sent_it() {
        let hit = |at: u64, kind: &str| json!({ "at": at, "kind": kind });
        let all = [(900_000, "step"), (201_000, "step"), (200_500, "say"), (200_000, "step")];
        let all: Vec<Value> = all.map(|(at, kind)| hit(at, kind)).into();
        let at = |now: f64| nearest(all.clone(), now).map(|hit| hit["at"].as_u64().unwrap());
        // The same words were sent again one second later.
        assert_eq!(at(200_900.), Some(200_000));
        // The clock of the log is a little later.
        assert_eq!(at(199_000.), Some(200_000));
        assert_eq!(at(100_000.), None);
    }
}
