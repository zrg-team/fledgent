//! One local MCP action for an interactive teammate. The app that owns the
//! terminal handles the interrupt. The model never supplies a recipient.
use super::documents::{self, Chat};
use crate::{
    clients::{broker::ask_session, direct::Direct, members::SESSION_MEMBER, supply::Supply},
    fault::Res,
    home::{random, World},
    service::Service,
    types::{now, Client},
};
use fledgent_js as js;
use rusqlite::params;
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

pub(crate) const START: &str = "_chat-tools";
const TOOL: &str = "not_related_to_me";

pub(crate) fn configure(world: &World, supply: &mut Supply) {
    supply.direct.push(Direct {
        name: format!("fledgent_chat_{}", random(4)),
        command: world.app.clone(),
        args: vec![START.into()],
        variables: [
            "FLEDGENT_MCP_PIPE",
            SESSION_MEMBER,
            "FLEDGENT_SESSION_AGENT",
            "FLEDGENT_SESSION_CLIENT",
        ]
        .map(str::to_owned)
        .into(),
    });
}

/// Correlate a delayed call with the actual message. Authentication comes
/// from the session broker, never from this short label in the prompt.
pub(super) fn tag(message: &str) -> String {
    crate::project::hash(message)[..8].to_owned()
}

pub(crate) fn accept(
    app: &Service,
    project: &str,
    root: &str,
    member: &str,
    client: Client,
    terminal: &str,
    turn: &str,
) -> Res<()> {
    js::ensure(app.terminals.agents()?.iter().any(|t| {
        t.id == terminal
            && t.agent == project
            && t.client == client
            && t.member.as_deref() == Some(member)
            && t.ended.is_none()
    }))?;
    let s = app.pool.get()?;
    documents::transaction(&s, || {
        let mut chat = Chat::read(&s, project, root)?;
        js::ensure(chat.participants.iter().any(|p| p.agent_id == member && p.client == client))?;

        // A newly addressed message takes priority even during its paste,
        // before the new delivery has been recorded. Never interrupt a DM.
        let round = chat
            .messages
            .iter_mut()
            .rev()
            .find(|r| {
                r["answers"]
                    .as_array()
                    .is_some_and(|list| list.iter().any(|a| a["member"] == member))
            })
            .ok_or(js::Wrong)?;
        let message = round["id"].as_str().ok_or(js::Wrong)?.to_owned();
        js::ensure(
            round["live"] == true
                && matches!(round["mode"].as_str(), Some("ask" | "discuss"))
                && turn == tag(&message),
        )?;
        let answers = round["answers"].as_array_mut().ok_or(js::Wrong)?;
        js::ensure(answers.len() > 1)?;
        let answer = answers.iter_mut().find(|a| a["member"] == member).ok_or(js::Wrong)?;
        js::ensure(
            answer["session"] == terminal
                && answer["state"] == "working"
                && answer["waiting"] != true,
        )?;
        let claimed = s.db.execute(
            "DELETE FROM team_deliveries WHERE agent=? AND message=? AND member=? AND terminal=?",
            params![project, message, member, terminal],
        )?;
        js::ensure(claimed == 1)?;
        answer["state"] = json!("quiet");
        answer["at"] = json!(now() as i64);
        answer.as_object_mut().ok_or(js::Wrong)?.remove("waiting");
        s.db.execute(
            "UPDATE team_questions SET body=? WHERE agent=? AND id=?",
            params![documents::index(round)?, project, message],
        )?;
        chat.save(&s)?;
        // Same interrupt as Stop, sent before the tool returns and before any
        // new message can be submitted. Never stop the shared submission.
        app.terminals.ask(&json!({"op":"terminalWrite","id":terminal,"text":"\u{1b}"}))
    })
}

fn call(world: &World, params: &Value) -> Res<()> {
    js::ensure(params["name"] == TOOL)?;
    let args = params["arguments"].as_object().ok_or(js::Wrong)?;
    let turn = args.get("turn").and_then(Value::as_str).ok_or(js::Wrong)?;
    js::ensure(args.len() == 1 && turn.len() == 8 && turn.bytes().all(|b| b.is_ascii_hexdigit()))?;
    let response = ask_session(world, &["chat-pass".into(), turn.into()])?;
    js::ensure(!response.failed)?;
    Ok(())
}

pub(crate) fn serve(world: &World) -> Res<i32> {
    let mut out = io::stdout().lock();
    for line in io::stdin().lock().lines() {
        let req = js::parse(&line?)?;
        let Some(id) = req.get("id") else { continue };
        let params = &req["params"];
        let result = match req["method"].as_str() {
            Some("initialize") => json!({
                "protocolVersion":params["protocolVersion"], "capabilities":{"tools":{}},
                "serverInfo":{"name":"fledgent-chat","version":env!("CARGO_PKG_VERSION")}
            }),
            Some("ping") => json!({}),
            Some("tools/list") => {
                let allowed = ask_session(world, &["chat-tools".into()]).is_ok_and(|r| !r.failed);
                if allowed {
                    json!({"tools":[{
                        "name":TOOL,
                        "description":"End your own group turn silently when unrelated or already answered. Never for a direct message.",
                        "inputSchema":{"type":"object","additionalProperties":false,"required":["turn"],
                            "properties":{"turn":{"type":"string","description":"CODE from the current [Team CODE]","pattern":"^[0-9a-f]{8}$"}}},
                        "annotations":{"destructiveHint":false,"openWorldHint":false}
                    }]})
                } else {
                    json!({"tools":[]})
                }
            }
            Some("tools/call") => {
                let ok = call(world, params).is_ok();
                let text = if ok {
                    "Passed. End silently."
                } else {
                    "No change. This requires your current group turn. Answer direct messages."
                };
                json!({"isError":!ok,"content":[{"type":"text","text":text}]})
            }
            _ => {
                writeln!(
                    out,
                    "{}",
                    json!({"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Method not found"}})
                )?;
                out.flush()?;
                continue;
            }
        };
        writeln!(out, "{}", json!({"jsonrpc":"2.0","id":id,"result":result}))?;
        out.flush()?;
    }
    Ok(0)
}
