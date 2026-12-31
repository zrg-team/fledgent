//! Read one turn from the client's structured session stream. A live panel and
//! a teammate reading the room must see the same text and the same boundaries.
use crate::{fault::Res, service::Service, types::Client};
use fledgent_js as js;
use indexmap::IndexMap;
use serde_json::Value;

#[derive(Default)]
pub(super) struct Turn {
    pub preceding: u32,
    pub asked: bool,
    pub next: bool,
    pub prompt: Option<String>,
    // A client can briefly report idle while its tools are running.
    // Only a trailing answer can finish a turn on an idle signal.
    ends_in_reply: bool,
    pub confirmed: bool,
    text: IndexMap<String, String>,
}

impl Turn {
    pub fn new(preceding: u32) -> Self {
        Self { preceding, ..Self::default() }
    }

    pub fn empty(&self) -> bool {
        self.text.is_empty()
    }

    pub fn finished(&self, state: &str, detached: bool) -> bool {
        self.next || (self.ends_in_reply && (state == "idle" || detached))
    }

    pub fn blocks(&self) -> usize {
        self.text.len()
    }

    // Tool arguments, output, permissions and reasoning are never message text.
    // A client can grow a single block in place or append several blocks.
    pub fn push(&mut self, page: &Value) -> Res<bool> {
        let mut changed = false;
        for row in page["rows"].as_array().ok_or(js::Wrong)? {
            match row["kind"].as_str() {
                Some("ask") if self.preceding > 0 => self.preceding -= 1,
                Some("ask") if !self.asked => {
                    self.asked = true;
                    self.prompt = row["text"].as_str().map(str::to_owned);
                }
                Some("ask") => {
                    self.next = true;
                    break;
                }
                Some("say") if self.asked => {
                    let id = row["id"].as_str().ok_or(js::Wrong)?;
                    let Some(text) = row["text"].as_str() else { continue };
                    self.ends_in_reply = !text.trim().is_empty() && row["complete"] != false;
                    self.confirmed = self.ends_in_reply && row["complete"] == true;
                    if text.trim().is_empty() {
                        changed |= self.text.shift_remove(id).is_some();
                    } else if self.text.get(id).map(String::as_str) != Some(text) {
                        self.text.insert(id.to_owned(), text.to_owned());
                        changed = true;
                    }
                }
                _ if self.asked => {
                    self.ends_in_reply = false;
                    self.confirmed = false;
                }
                _ => {}
            }
        }
        Ok(changed)
    }

    pub fn reply(&self, group: bool, done: bool) -> Option<String> {
        let text = self.text.values().map(String::as_str).collect::<Vec<_>>().join("\n\n");
        let trimmed = text.trim();
        if trimmed.is_empty()
            || (group && (trimmed == "[[PASS]]" || (!done && "[[PASS]]".starts_with(trimmed))))
        {
            return None;
        }
        Some(text)
    }
}

/// An agent command runs in a different process. Read the current delivery
/// directly from its session without publishing drafts to the chat file.
pub(super) fn preview(
    app: &Service,
    client: Client,
    key: &str,
    mut from: u64,
    preceding: u32,
) -> Res<Option<String>> {
    let mut turn = Turn::new(preceding);
    loop {
        let page = app.chat_page(client, key, from)?;
        turn.push(&page)?;
        let to = page["to"].as_u64().ok_or(js::Wrong)?;
        if turn.next || page["more"] != true || to <= from {
            return Ok(turn.reply(true, false));
        }
        from = to;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn idle_is_not_a_turn_boundary_during_tools() {
        let mut turn = Turn::new(0);
        turn.push(&json!({"rows":[{"kind":"ask","text":"Remaining tasks"}]})).unwrap();
        for row in [
            json!({"kind":"say","id":"a","text":"Checking.","complete":false}),
            json!({"kind":"step"}),
            json!({"kind":"result"}),
        ] {
            turn.push(&json!({"rows":[row]})).unwrap();
            assert!(!turn.finished("idle", false));
            assert!(!turn.finished("ended", true));
        }
        turn.push(&json!({"rows":[{"kind":"say","id":"b","text":"Nine tasks.","complete":true}]}))
            .unwrap();
        assert!(turn.finished("idle", false));
        assert!(turn.finished("ended", true));
        assert_eq!(turn.reply(true, true).as_deref(), Some("Checking.\n\nNine tasks."));
    }

    #[test]
    fn revised_blocks_are_replaced_and_other_turns_and_tools_stay_out() {
        let mut turn = Turn::new(1);
        turn.push(&json!({"rows":[
            {"kind":"ask"}, {"kind":"say","id":"old","text":"earlier"},
            {"kind":"ask"}, {"kind":"step","text":"secret"}, {"kind":"result","text":"secret"},
            {"kind":"say","id":"a","text":"[[PA"}
        ]}))
        .unwrap();
        assert_eq!(turn.reply(true, false), None);
        turn.push(&json!({"rows":[{"kind":"say","id":"a","text":"One"}]})).unwrap();
        assert_eq!(turn.reply(true, false).as_deref(), Some("One"));
        turn.push(&json!({"rows":[
            {"kind":"say","id":"a","text":"One more"},
            {"kind":"say","id":"b","text":"Two"}, {"kind":"ask"},
            {"kind":"say","id":"c","text":"private"}
        ]}))
        .unwrap();
        assert!(turn.next);
        assert_eq!(turn.reply(true, true).as_deref(), Some("One more\n\nTwo"));
    }
}
