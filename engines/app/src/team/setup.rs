//! Session-local MCP tools for the project client. A proposal is part of a
//! conversation. These tools cannot install anything or write the roster.
use super::documents::{self, Chat};
use crate::{
    clients::{direct::Direct, supply::Supply},
    fault::Res,
    home::{random, World},
    schema,
    store::Store,
    types::{Agent, Client},
};
use fledgent_js as js;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    io::{self, BufRead, Write},
    sync::mpsc::{sync_channel, RecvTimeoutError},
    time::Duration,
};

pub(crate) const THREAD: &str = "FLEDGENT_TEAM_SETUP";
pub(crate) const START: &str = "_member-tools";
// Not a legal member ID. A setup session always runs as the project itself.
pub(super) const DESIGNER: &str = "_designer";

#[derive(Serialize, Deserialize)]
pub(super) struct Setup {
    token: String,
    choices: Value,
    language: String,
}

/// The preview uses the chat root to derive its stable member ID (see previewOf).
/// A successful roster transaction ends setup, even if private notes need a retry.
pub(super) fn uncommitted(s: &Store, project: &str, root: &str) -> Res<bool> {
    // The latest turn owns the preview. Saving revokes its tools. A later
    // request can start a new preview in this chat at the current revision.
    let editing =
        s.db.query_row(
            "SELECT json_extract(body,'$.editing') FROM team_questions
             WHERE agent=?1 AND (id=?2 OR json_extract(body,'$.parent')=?2)
             ORDER BY rowid DESC LIMIT 1",
            [project, root],
            |row| row.get::<_, Option<String>>(0),
        )
        .optional()?
        .flatten();
    if let Some(value) = editing {
        let target = js::parse(&value)?;
        return Ok(super::revision(s, project)? == target["revision"].as_i64().ok_or(js::Wrong)?
            && s.db.query_row(
                "SELECT EXISTS(SELECT 1 FROM members WHERE agent=? AND id=?)",
                [project, target["member"].as_str().ok_or(js::Wrong)?],
                |r| r.get(0),
            )?);
    }
    let member = format!("m-{}", root.strip_prefix("q-").ok_or(js::Wrong)?);
    Ok(s.db.query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM members WHERE agent=? AND id=?)",
        [project, &member],
        |r| r.get(0),
    )?)
}

pub(super) fn prepare(chat: &mut Chat, q: &Value, client: Client) -> Res<()> {
    if let Some(person) = chat.participants.first() {
        js::ensure(person.agent_id == DESIGNER && person.client == client && chat.setup.is_some())?;
        // A creation chat becomes an editor for the profile it created. An
        // existing edit can refresh its revision but cannot switch members.
        let last = chat.messages.last().ok_or(js::Wrong)?;
        let target = q["draft"]["editing"]["member"].as_str();
        if let Some(bound) = last["editing"]["member"].as_str() {
            js::ensure(target == Some(bound))?;
        } else if let Some(target) = target {
            let root = q["parent"].as_str().and_then(|s| s.strip_prefix("q-")).ok_or(js::Wrong)?;
            js::ensure(target == format!("m-{root}"))?;
        }
    }
    let setup = chat.setup.get_or_insert_with(|| Setup {
        token: random(24),
        choices: Value::Null,
        language: String::new(),
    });
    setup.choices = q["draft"]["choices"].clone();
    setup.language = if q["locale"] == "vi" { "Vietnamese" } else { "English" }.into();
    Ok(())
}

/// Attach the server only to this project conversation. Also recover it on a
/// manual reopen from Sessions, where the client supplies only the native ID.
pub(crate) fn configure(
    world: &World,
    a: &Agent,
    client: Client,
    resume: Option<&str>,
    supply: &mut Supply,
    instructions: &mut String,
) -> Res<()> {
    let thread = world.var(THREAD).filter(|_| world.is("FLEDGENT_TEAM_CHAT", "1"));
    if thread.is_none() && resume.is_none() {
        return Ok(());
    }
    let s = Store::open(world)?;
    let explicit_resume = thread.is_some() && resume.is_some();
    let setup = s.transaction(|| {
        let read = |root: &str| -> Res<Option<Setup>> {
            // A deliberate reopen can attach the setup server while the saved
            // chat is idle. Discovery and calls still check the current turn.
            if thread.is_none() && !uncommitted(&s, &a.id, root)? {
                return Ok(None);
            }
            let chat = Chat::read(&s, &a.id, root)?;
            let matches = chat.participants.iter().any(|p| {
                p.agent_id == DESIGNER && p.client == client && p.session_id.as_deref() == resume
            });
            Ok(chat.setup.filter(|_| matches))
        };
        if let Some(root) = thread {
            return Ok(Some((root.to_owned(), read(root)?.ok_or(js::Wrong)?)));
        }
        let mut query = s.db.prepare(
            "SELECT question FROM team_terminals WHERE agent=? AND client=? AND member=?",
        )?;
        let mut rows = query.query(params![a.id, client.name(), DESIGNER])?;
        while let Some(row) = rows.next()? {
            let root: String = row.get(0)?;
            if let Ok(Some(setup)) = read(&root) {
                return Ok(Some((root, setup)));
            }
        }
        Ok(None)
    })?;
    let Some((root, setup)) = setup else { return Ok(()) };
    let name = format!("fledgent_member_{}", &setup.token[..8]);
    // Clients can cache the tool list before the user types anything. Let a
    // reopened terminal discover the schemas while idle, never the draft data.
    let mut args = vec![START.into(), a.id.clone(), root, setup.token];
    if explicit_resume {
        args.push(super::revision(&s, &a.id)?.to_string());
    }
    supply.direct.push(Direct {
        name: name.clone(),
        command: world.app.clone(),
        args,
        variables: vec!["FLEDGENT_HOME".into()],
    });
    *instructions = format!(
        "[Create with AI · {name}]\n{}Respond in {} unless the user prefers another language.\n[/Create with AI]\n{}",
        include_str!("rounds/draft.md"), setup.language, instructions
    );
    Ok(())
}

fn tools() -> Value {
    let empty = json!({"type":"object","properties":{},"additionalProperties":false});
    let names = json!({"type":"array","items":{"type":"string"}});
    let access = json!({"type":"string","enum":["look","ask","all"]});
    let fields = json!({
        "name":{"type":"string","maxLength":40}, "title":{"type":"string","maxLength":64},
        "role":{"type":"string"}, "client":{"type":["string","null"]},
        "prompt":{"type":"string","maxLength":4000}, "always":names,
        "look":{"type":"object","description":"Wardrobe slots and colors from member_options. No shape.","additionalProperties":{"type":"string"}},
        "skills":{"type":"object","additionalProperties":false,"properties":{
            "own":names,"off":names,"project":{"type":"boolean"},
            "texts":{"type":"object","additionalProperties":{"type":"string"}}}},
        "servers":{"type":"object","additionalProperties":false,"properties":{
            "own":names,"off":names,"project":{"type":"boolean"},"right":access,
            "rights":{"type":"object","additionalProperties":access},
            "tools":{"type":"object","additionalProperties":{"type":"object","additionalProperties":{"type":"boolean"}}}}},
        "memory":{"type":"object","additionalProperties":false,"properties":{"mode":{"type":"string","enum":["off","private","reads","project"]},"notes":names}}
    });
    json!([
        {"name":"read_member_draft","description":"Read the current draft, proposed changes and current turn ID.",
         "inputSchema":empty,"annotations":{"readOnlyHint":true}},
        {"name":"member_options","description":"List project choices for this member, optionally by category.",
         "inputSchema":{"type":"object","additionalProperties":false,"properties":{
             "category":{"type":"string","enum":["look","roles","clients","lessons","skills","servers"]}}},
         "annotations":{"readOnlyHint":true}},
        {"name":"update_member_draft","description":"Propose edits to the current preview. The user reviews and saves the member.",
         "inputSchema":{"type":"object","additionalProperties":false,"required":["turn","changes"],"properties":{
             "turn":{"type":"string"},"changes":{"type":"object","properties":fields,"additionalProperties":false}}},
         "annotations":{"destructiveHint":false,"openWorldHint":false}}
    ])
}

fn merge(into: &mut Value, patch: Value) {
    if let Value::Object(map) = patch {
        if !into.is_object() {
            *into = json!({});
        }
        for (key, value) in map {
            merge(&mut into[key], value);
        }
    } else {
        *into = patch;
    }
}

fn check(patch: Value, choices: &Value, current: &Value) -> Res<Value> {
    js::ensure(patch.as_object().is_some_and(|x| !x.is_empty()))?;
    let patch = schema::check("TeamSuggestion", patch)?;
    let contains = |list: &Value, key: &Value| list.as_array().is_some_and(|all| all.contains(key));
    if let Some(role) = patch.get("role") {
        js::ensure(role == "blank" || contains(&choices["roles"], role))?;
    }
    if let Some(client) = patch.get("client") {
        js::ensure(client.is_null() || contains(&choices["clients"], client))?;
    }
    let skills = &patch["skills"];
    let own = skills.get("own").unwrap_or(&current["skills"]["own"]);
    let known_skill =
        |id: &Value| contains(&choices["skills"], id) || contains(&choices["lessons"], id);
    for id in skills["off"].as_array().into_iter().flatten() {
        js::ensure(known_skill(id))?;
    }
    for id in skills["own"].as_array().into_iter().flatten() {
        let key = id.as_str().ok_or(js::Wrong)?;
        js::ensure(
            known_skill(id)
                || skills["texts"][key].is_string()
                || current["skills"]["texts"][key].is_string(),
        )?;
    }
    for (name, text) in skills["texts"].as_object().into_iter().flatten() {
        let body = text.as_str().ok_or(js::Wrong)?;
        js::ensure(
            contains(own, &json!(name))
                && js::pattern!("^[a-zA-Z][a-zA-Z0-9_-]{0,99}$").is_match(name)
                && !body.trim().is_empty()
                && !body.contains('\0'),
        )?;
    }
    if let Some(look) = patch["look"].as_object() {
        for (slot, part) in look {
            js::ensure(
                matches!(slot.as_str(), "main" | "top" | "detail")
                    || (choices["look"].get(slot).is_some()
                        && slot != "shape"
                        && ((part == "none" && slot != "eyes")
                            || contains(&choices["look"][slot], part))),
            )?;
        }
    }
    let servers = &patch["servers"];
    let known = |name: &str| choices["servers"].as_array()?.iter().find(|r| r["name"] == name);
    for field in ["own", "off"] {
        for name in servers[field].as_array().into_iter().flatten() {
            js::ensure(known(name.as_str().ok_or(js::Wrong)?).is_some())?;
        }
    }
    for field in ["rights", "tools"] {
        for (name, entries) in servers[field].as_object().into_iter().flatten() {
            let server = known(name).ok_or(js::Wrong)?;
            if field == "tools" {
                for tool in entries.as_object().ok_or(js::Wrong)?.keys() {
                    js::ensure(contains(&server["tools"], &json!(tool)))?;
                }
            }
        }
    }
    Ok(patch)
}

/// Check discovery as well as execution. Even an already running client can
/// have cached a tool name from a draft that has since been saved or deleted.
fn draft(store: &Store, project: &str, root: &str, token: &str) -> Res<Chat> {
    let chat = Chat::read(store, project, root)?;
    let round = chat.messages.last().ok_or(js::Wrong)?;
    js::ensure(
        chat.setup.as_ref().is_some_and(|s| s.token == token)
            && round["live"] == true
            && round["mode"] == "describe"
            && round["answers"][0]["member"] == DESIGNER,
    )?;
    Ok(chat)
}

fn call(store: &Store, project: &str, root: &str, token: &str, params: &Value) -> Res<Value> {
    documents::transaction(store, || {
        js::ensure(uncommitted(store, project, root)?)?;
        let mut chat = draft(store, project, root, token)?;
        let setup = chat.setup.as_ref().ok_or(js::Wrong)?;
        let round = chat.messages.last_mut().ok_or(js::Wrong)?;
        let args = &params["arguments"];
        let answer = &round["answers"][0];
        js::ensure(matches!(answer["state"].as_str(), Some("sending" | "working")))?;
        match params["name"].as_str() {
            Some("read_member_draft") => Ok(
                json!({"turn":round["id"],"current":round["initial"],"proposed":answer["suggestion"]}),
            ),
            Some("member_options") => match args["category"].as_str() {
                Some(k) => Ok(setup.choices.get(k).ok_or(js::Wrong)?.clone()),
                None => Ok(setup.choices.clone()),
            },
            Some("update_member_draft") => {
                js::ensure(round["id"] == args["turn"])?;
                let mut patch = answer["suggestion"].clone();
                merge(&mut patch, args["changes"].clone());
                round["answers"][0]["suggestion"] =
                    check(patch, &setup.choices, &round["initial"])?;
                chat.save(store)?;
                Ok(json!({"preview":true, "saved":false}))
            }
            _ => Err(js::Wrong.into()),
        }
    })
}

pub(crate) fn serve(world: &World, args: &[String]) -> Res<i32> {
    let [project, root, token, extra @ ..] = args else { return Err(js::Wrong.into()) };
    let reopened = match extra {
        [] => None,
        [value] => Some(value.parse::<i64>().map_err(|_| js::Wrong)?),
        _ => return Err(js::Wrong.into()),
    };
    let s = Store::open(world)?;
    let discoverable = || -> Res<bool> {
        if let Some(revision) = reopened {
            if super::revision(&s, project)? == revision {
                return Ok(true);
            }
        }
        uncommitted(&s, project, root)
    };
    let mut out = io::stdout().lock();
    // An interactive client can stay open after Add member. Tell it to refresh
    // its tool list without ending the terminal or touching the project config.
    let (send, input) = sync_channel(1);
    std::thread::spawn(move || {
        for line in io::stdin().lock().lines() {
            if send.send(line).is_err() {
                break;
            }
        }
    });
    let mut visible = None;
    loop {
        let line = match input.recv_timeout(Duration::from_millis(750)) {
            Ok(line) => line,
            Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {
                if let Some(was) = visible {
                    let available = discoverable()?;
                    if available != was {
                        visible = Some(available);
                        writeln!(
                            out,
                            "{}",
                            json!({"jsonrpc":"2.0","method":"notifications/tools/list_changed"})
                        )?;
                        out.flush()?;
                    }
                }
                continue;
            }
        };
        let req = js::parse(&line?)?;
        let Some(id) = req.get("id") else { continue };
        let params = &req["params"];
        let result = match req["method"].as_str() {
            Some("initialize") => {
                json!({"protocolVersion":params["protocolVersion"],"capabilities":{"tools":{"listChanged":true}},
                "serverInfo":{"name":"fledgent-member","version":env!("CARGO_PKG_VERSION")}})
            }
            Some("ping") => json!({}),
            Some("tools/list") => {
                let allowed = s
                    .transaction(|| {
                        js::ensure(discoverable()?)?;
                        draft(&s, project, root, token)
                    })
                    .is_ok();
                if allowed || visible.is_some() {
                    visible = Some(allowed);
                }
                json!({"tools":if allowed { tools() } else { json!([]) }})
            }
            Some("tools/call") => {
                let reply = call(&s, project, root, token, params);
                let text = match &reply {
                    Ok(data) => js::text(data),
                    Err(_) => "No changes applied. Check the current turn, available options and field limits.".into(),
                };
                json!({"isError":reply.is_err(), "content":[{"type":"text","text":text}]})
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};

    #[test]
    fn setup_tools_are_bound_to_one_conversation_and_only_patch_the_current_preview() {
        let desk = Desk::new("member-tools");
        let a = agent(&desk);
        let store = Store::open(&world(&desk, &[])).unwrap();
        store.add(&a).unwrap();
        let mut chat = Chat::new(&a.id, "q-draft");
        let choices = json!({"look":{"hat":["cap"]},"roles":["reviewer"],"clients":["claude"],
            "skills":["review"],"lessons":[],"servers":[{"name":"docs","tools":["read"]}]});
        prepare(&mut chat, &json!({"draft":{"choices":choices}}), a.client).unwrap();
        let token = chat.setup.as_ref().unwrap().token.clone();
        chat.push(json!({"id":"q-first","mode":"describe","live":true,
            "answers":[{"member":DESIGNER,"client":a.client,"state":"working"}]}))
            .unwrap();
        documents::transaction(&store, || chat.save(&store)).unwrap();
        let run = |token: &str, turn: &str, changes: Value| {
            call(
                &store,
                &a.id,
                "q-draft",
                token,
                &json!({"name":"update_member_draft","arguments":{"turn":turn,"changes":changes}}),
            )
        };
        let name = json!({"name":"Sage"});
        assert!(run("another-chat", "q-first", name.clone()).is_err());
        assert!(run(&token, "q-stale", name.clone()).is_err());
        run(&token, "q-first", name.clone()).unwrap();
        for bad in [
            json!({"look":{"shape":"frog"}}),
            json!({"look":{"hat":"unknown"}}),
            json!({"skills":{"own":["unknown"]}}),
            json!({"servers":{"keys":{"docs":"secret"}}}),
            json!({"servers":{"tools":{"docs":{"unknown":true}}}}),
            json!({"memory":{"share":true}}),
        ] {
            assert!(run(&token, "q-first", bad).is_err());
        }
        let change = json!({"look":{"hat":"cap"},"skills":{"own":["check"],"texts":{"check":"Review the change."}}});
        run(&token, "q-first", change).unwrap();
        let mut updated = Chat::read(&store, &a.id, "q-draft").unwrap();
        let answer = &mut updated.messages[0]["answers"][0];
        assert_eq!(answer["suggestion"]["name"], "Sage");
        assert_eq!(answer["suggestion"]["look"]["hat"], "cap");
        answer["state"] = json!("done");
        documents::transaction(&store, || updated.save(&store)).unwrap();
        assert!(run(&token, "q-first", name).is_err());
    }
}
