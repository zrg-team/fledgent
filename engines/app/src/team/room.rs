//! Shared assistant messages are scoped to the recipients of each exchange.
use super::documents::Chat;
use crate::{fault, fault::Res, service::Service, store::Store, types::Client};
use fledgent_js as js;
use rusqlite::OptionalExtension;
use serde_json::{json, Value};

fn addressed(answers: &[Value], member: &str) -> bool {
    answers.iter().any(|a| {
        a["member"] == member
            && matches!(a["state"].as_str(), Some("working" | "done" | "quiet" | "continued"))
    })
}

/// Only the badge of a session names its terminal, and with it the room. Resolve
/// in-flight peers from their own saved session and exact turn boundary.
pub(crate) fn live_replies(
    app: &Service,
    project: &str,
    member: &str,
    client: Client,
    terminal: &str,
) -> Res<String> {
    let s = app.pool.get()?;
    let mut room = s.transaction(|| {
        let root: String = s.db.query_row(
            "SELECT question FROM team_terminals WHERE agent=? AND member=? AND client=? AND terminal=?",
            [project,member,client.name(),terminal], |r| r.get(0),
        ).optional()?.ok_or_else(|| fault!("wrongSession"))?;
        Chat::read(&s,project,&root)
    })?;
    for round in room.messages.iter_mut().rev() {
        let Some(id) = round["id"].as_str().map(str::to_owned) else { continue };
        let Some(answers) = round["answers"].as_array_mut() else { continue };
        if answers.len() < 2 || !addressed(answers, member) {
            continue;
        }
        for a in answers {
            if a["member"] == member || a["state"] != "working" {
                continue;
            }
            let Some(peer) = room.participants.iter().find(|p| a["member"] == p.agent_id) else {
                continue;
            };
            let Some(key) = &peer.session_id else { continue };
            let pos =
                s.db.query_row(
                    "SELECT offset, preceding FROM team_deliveries
                 WHERE agent=? AND message=? AND member=? AND terminal=?",
                    rusqlite::params![project, id, peer.agent_id, a["session"].as_str()],
                    |r| Ok((r.get::<_, i64>(0)? as u64, r.get::<_, u32>(1)?)),
                )
                .optional()?;
            if let Some((offset, preceding)) = pos {
                if let Ok(Some(text)) =
                    super::stream::preview(app, peer.client, key, offset, preceding)
                {
                    a["partial"] = json!(text);
                }
            }
        }
    }
    Ok(recent(&room.messages, member, false))
}

#[derive(Default)]
pub(super) struct Context {
    pub text: String,
    /// Only commit these message identities after the terminal accepts input.
    pub seen: Option<String>,
}

pub(super) fn context(
    s: &Store,
    project: &str,
    root: &str,
    current: &str,
    member: &str,
    mode: &str,
    recover: bool,
    group: bool,
) -> Res<Context> {
    let peers = matches!(mode, "summary" | "discuss");
    let deliver = group && mode == "ask";
    let mut context = Context::default();
    if root == current || (!peers && !recover && !deliver) {
        return Ok(context);
    }
    let room = s.transaction(|| Chat::read(s, project, root))?;
    let end = room.messages.iter().position(|r| r["id"] == current).ok_or(js::Wrong)?;
    let past = &room.messages[..end];
    if recover {
        let own = recent(past, member, true);
        if own != "[]" {
            context.text.push_str(&format!("Earlier conversation (context only) {own}\n"));
        }
    }
    if peers {
        let other = recent(past, member, false);
        if other != "[]" {
            context.text.push_str(&format!("Teammate replies (context only) {other}\n"));
        }
    }
    if deliver || peers {
        let seen: Option<String> =
            s.db.query_row(
                "SELECT seen FROM team_terminals WHERE agent=? AND question=? AND member=?",
                [project, root, member],
                |r| r.get(0),
            )
            .optional()?
            .flatten();
        let next = updates(past, member, seen.as_deref());
        if deliver {
            context.text.push_str(&next.text);
        }
        context.seen = next.seen;
    }
    Ok(context)
}

/// Send the newest completed peer messages once with the next group input.
/// This never presses Enter for a peer, wakes an idle model or replays the user.
fn updates(past: &[Value], member: &str, seen: Option<&str>) -> Context {
    let previous = seen
        .and_then(|v| serde_json::from_str::<Vec<(String, String)>>(v).ok())
        .unwrap_or_default();
    let mut messages = Vec::new();
    for round in past {
        let Some(answers) = round["answers"].as_array() else { continue };
        if answers.len() < 2 || !addressed(answers, member) {
            continue;
        }
        for a in answers {
            if a["state"] != "done" || a["member"] == member {
                continue;
            }
            if let (Some(id), Some(sender), Some(name), Some(text)) =
                (round["id"].as_str(), a["member"].as_str(), a["name"].as_str(), a["text"].as_str())
            {
                messages.push((
                    a["at"].as_i64().unwrap_or(0),
                    (id.to_owned(), sender.to_owned()),
                    name,
                    text,
                ));
            }
        }
    }
    messages.sort_by_key(|v| v.0);
    let mut keys = Vec::new();
    let mut lines = Vec::new();
    let mut remaining = 3200usize;
    for (_, key, name, text) in messages.into_iter().rev().take(24) {
        if remaining > 0 && !previous.contains(&key) && !text.trim().is_empty() {
            let part = js::cut(text.trim(), remaining.min(900));
            let body = part.lines().map(|s| format!("> {s}")).collect::<Vec<_>>().join("\n");
            let cut = if part.len() < text.trim().len() { "…" } else { "" };
            let line = format!("> {name}\n{body}{cut}\n");
            remaining = remaining.saturating_sub(js::length(&line));
            lines.push(line);
        }
        keys.push(key);
    }
    let mut text = String::new();
    if !lines.is_empty() {
        text.push_str("[Teammate replies · context only]\n");
        lines.reverse();
        text.push_str(&lines.concat());
    }
    Context { text, seen: serde_json::to_string(&keys).ok() }
}

/// In a group, the audience of each individual message controls visibility.
/// Never expose another recipient's directed exchange, tool calls, approval
/// prompts, files or a pass. A recovery includes just this member's own turns.
fn recent(rounds: &[Value], member: &str, own: bool) -> String {
    let mut messages = Vec::new();
    for round in rounds {
        let Some(answers) = round["answers"].as_array() else {
            continue;
        };
        if !addressed(answers, member) || (!own && answers.len() < 2) {
            continue;
        }
        let at = round["at"].as_i64().unwrap_or_default();
        if own && round["mode"] == "ask" {
            if let Some(text) = round["text"].as_str() {
                messages.push((at, "user", text, false));
            }
        }
        for answer in answers {
            let live = !own && answer["state"] == "working" && answer["partial"].is_string();
            if (!live && answer["state"] != "done") || (answer["member"] == member) != own {
                continue;
            }
            let body = if live { &answer["partial"] } else { &answer["text"] };
            if let (Some(name), Some(text)) = (answer["name"].as_str(), body.as_str()) {
                messages.push((answer["at"].as_i64().unwrap_or(at), name, text, live));
            }
        }
    }
    messages.sort_by_key(|(at, _, _, live)| (*live, *at));
    let mut left = 6000usize;
    let mut result = Vec::new();
    for (_, from, text, live) in messages.into_iter().rev().take(24) {
        if left == 0 {
            break;
        }
        let part = js::cut(text, left.min(1400));
        left = left.saturating_sub(js::length(part) + from.len() + 24);
        let mut item = json!({"from":from,"text":part});
        if live {
            item["partial"] = json!(true);
        }
        if part.len() < text.len() {
            item["cut"] = json!(true);
        }
        result.push(item);
    }
    result.reverse();
    js::text(&Value::Array(result))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_exchange_has_its_own_audience() {
        let group = json!({"at": 1, "mode":"ask", "text":"Group",
            "answers":[
                {"member":"a","state":"done","name":"A","text":"First","at":2},
                {"member":"b","state":"quiet","name":"B"},
                {"member":"c","state":"skipped","name":"C"}]});
        let pair = json!({"at": 3, "mode":"ask", "text":"Other group",
            "answers":[{"member":"a","state":"done","name":"A","text":"Other answer","at":4},
            {"member":"c","state":"working","name":"C"}]});
        let direct = json!({"at": 5,"mode":"ask","text":"Private",
            "answers":[{"member":"a","state":"done","name":"A","text":"Private reply","at":6}]});
        let history = [group, pair, direct];
        let read = |member, own| js::parse(&recent(&history, member, own)).unwrap();
        assert_eq!(read("a", false), json!([]));
        assert_eq!(read("b", false), json!([{"from":"A","text":"First"}]));
        assert_eq!(read("c", false), json!([{"from":"A","text":"Other answer"}]));
        assert_eq!(read("b", true), json!([{"from":"user","text":"Group"}]));
        assert_eq!(read("outsider", false), json!([]));
    }
}
