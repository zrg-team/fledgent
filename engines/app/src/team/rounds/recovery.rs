//! Older builds could save an assistant progress report during a tool call.
//! Repair only a proven prefix of the same member's same tagged turn.
use super::{documents, Chat, Res, Service, Store};
use crate::clients::own;
use rusqlite::params;
use serde_json::{json, Value};

fn complete(rows: &[Value], prompt: &str, saved: &str) -> Option<String> {
    let mut starts = rows.iter().enumerate().filter(|(_, row)| {
        row["kind"] == "ask"
            && row["text"].as_str().is_some_and(|text| {
                text.strip_suffix(prompt)
                    .is_some_and(|before| before.is_empty() || before.ends_with('\n'))
            })
    });
    let (index, _) = starts.next()?;
    if starts.next().is_some() || saved.is_empty() {
        return None;
    }
    let mut parts = Vec::new();
    let mut progress = false;
    let mut ended = false;
    for row in rows[index + 1..].iter().take_while(|r| r["kind"] != "ask") {
        ended = row["kind"] == "say" && row["complete"] == true;
        if row["kind"] != "say" {
            continue;
        }
        parts.push(row["text"].as_str()?);
        if row["complete"] == false && parts.join("\n\n") == saved {
            progress = true;
        }
    }
    (progress && ended).then(|| parts.join("\n\n"))
}

pub(super) fn repair(app: &Service, s: &Store, agent: &str, root: &str) -> Res<bool> {
    // The first optimistic bubble can mount before its request reaches us.
    let exists = s.db.query_row(
        "SELECT EXISTS(SELECT 1 FROM team_questions WHERE agent=? AND id=? AND json_extract(body,'$.live')=1)",
        params![agent, root], |r| r.get::<_, bool>(0),
    )?;
    if !exists {
        return Ok(false);
    }
    let chat = s.transaction(|| Chat::read(s, agent, root))?;
    let mut changes = Vec::new();
    for person in &chat.participants {
        let Some(key) = person.session_id.as_deref() else { continue };
        if !own(person.client).recovers_partial_team_answers() || !s.db.query_row(
            "SELECT EXISTS(SELECT 1 FROM member_sessions WHERE agent=? AND client=? AND session=? AND member=?)",
            params![agent, person.client.name(), key, person.agent_id], |r| r.get::<_, bool>(0),
        )? {
            continue;
        }
        // Read the native tail at most once per participant, without starting a client.
        let mut page = None;
        for round in &chat.messages {
            let Some(answers) = round["answers"].as_array() else { continue };
            if round["mode"] != "ask" || answers.len() < 2 {
                continue;
            }
            let Some(answer) =
                answers.iter().find(|a| a["member"] == person.agent_id && a["state"] == "done")
            else {
                continue;
            };
            let (Some(id), Some(question), Some(saved)) =
                (round["id"].as_str(), round["text"].as_str(), answer["text"].as_str())
            else {
                continue;
            };
            let mut prompt = format!("[Team {}] {question}", crate::team::pass::tag(id));
            if let Some(files) = round.get("files") {
                prompt += &format!("\nProject files: {files}");
            }
            let page = page.get_or_insert_with(|| app.chat_page(person.client, key, 0).ok());
            let Some(rows) = page.as_ref().and_then(|p| p["rows"].as_array()) else { break };
            if let Some(full) = complete(rows, &prompt, saved) {
                changes.push((id, person, saved, full));
            }
        }
    }
    if changes.is_empty() {
        return Ok(false);
    }
    documents::transaction(s, || {
        // Another member could have finished while the transcript was read.
        let mut current = Chat::read(s, agent, root)?;
        let mut changed = false;
        for (id, person, saved, full) in changes {
            if !current.participants.iter().any(|p| {
                p.agent_id == person.agent_id
                    && p.client == person.client
                    && p.session_id == person.session_id
            }) {
                continue;
            }
            if let Some(answer) = current
                .messages
                .iter_mut()
                .find(|q| q["id"] == id)
                .and_then(|q| q["answers"].as_array_mut())
                .and_then(|answers| {
                    answers.iter_mut().find(|a| {
                        a["member"] == person.agent_id && a["state"] == "done" && a["text"] == saved
                    })
                })
            {
                answer["text"] = json!(full);
                changed = true;
            }
        }
        if changed {
            current.save(s)?;
        }
        Ok(changed)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repair_needs_one_exact_prompt_an_unfinished_prefix_and_a_confirmed_end() {
        let prompt = "[Team 12345678] Remaining tasks";
        let mut rows = vec![
            json!({"kind":"ask","text":format!("> Earlier context\n{prompt}")}),
            json!({"kind":"say","text":"Checking.","complete":false}),
            json!({"kind":"step","text":"secret input"}),
            json!({"kind":"result","text":"secret output"}),
            json!({"kind":"say","text":"Nine tasks.","complete":true}),
            json!({"kind":"ask","text":"Private follow-up"}),
            json!({"kind":"say","text":"Another answer.","complete":true}),
        ];
        assert_eq!(
            complete(&rows, prompt, "Checking.").as_deref(),
            Some("Checking.\n\nNine tasks.")
        );
        assert_eq!(complete(&rows[..4], prompt, "Checking."), None);
        assert_eq!(complete(&rows, "Remaining tasks", "Checking."), None);
        assert_eq!(complete(&rows, prompt, "Checking"), None);
        assert_eq!(complete(&rows, prompt, "Checking.\n\nNine tasks."), None);
        rows[4]["complete"] = Value::Null;
        assert_eq!(complete(&rows, prompt, "Checking."), None);
        rows[4]["complete"] = json!(true);
        rows.push(json!({"kind":"ask","text":prompt}));
        assert_eq!(complete(&rows, prompt, "Checking."), None);
    }
}
