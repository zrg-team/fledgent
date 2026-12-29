//! The part of the Model Context Protocol that a server with one tool needs.
use crate::{
    calls::call,
    js::{self, cut, ensure, get, length, maybe, Result, Wrong},
    reader::Repo,
};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::panic::{catch_unwind, AssertUnwindSafe};

/// Longer answers are cut off, because the client would do so in the middle of a value.
const MOST: usize = 48000;

#[derive(Deserialize)]
pub struct Tool {
    /// The name of the server.
    pub name: String,
    pub tool: String,
    pub description: String,
    /// All that a call needs, with an example for each.
    pub example: Map<String, Value>,
}
/// The list belongs to `packages/contracts/builtins.ts`. `npm test` says when it has changed.
pub fn tools() -> Vec<Tool> {
    serde_json::from_str(include_str!("../tools.json")).expect("the list is part of the program")
}

fn run(own: &Tool, repo: &Repo, args: Option<&Value>) -> Result<String> {
    let none = Map::new();
    let args = match args {
        None | Some(Value::Null) => &none,
        Some(args) => args.as_object().ok_or(Wrong)?,
    };
    let fits = |v: &Value| v.as_str().is_some_and(|s| !js::trim(s).is_empty() && length(s) <= 1024);
    ensure(args.len() == own.example.len())?;
    ensure(own.example.keys().all(|k| args.get(k).is_some_and(fits)))?;
    // A file that breaks a tool must not end the server.
    let answer = catch_unwind(AssertUnwindSafe(|| call(repo, &own.tool, args)));
    let text = js::text(&answer.map_err(|_| Wrong)??);
    if length(&text) <= MOST {
        return Ok(text);
    }
    Ok(js::text(&json!({ "truncated": true, "preview": cut(&text, 47000) })))
}
fn result(own: &Tool, repo: &Repo, ask: &Value) -> Result<Value> {
    let params = maybe(Some(ask), "params");
    match maybe(Some(ask), "method").and_then(Value::as_str) {
        Some("initialize") => Ok(json!({
            "protocolVersion": "2025-06-18",
            "capabilities": { "tools": {} },
            "serverInfo": { "name": own.name, "version": "1.0.0" },
        })),
        Some("ping") => Ok(json!({})),
        Some("tools/list") => {
            let one = |(k, v): (&String, &Value)| {
                let about =
                    json!({ "type": "string", "minLength": 1, "maxLength": 1024, "examples": [v] });
                (k.clone(), about)
            };
            Ok(json!({ "tools": [{
                "name": own.tool,
                "description": own.description,
                "annotations":
                    { "readOnlyHint": true, "destructiveHint": false, "openWorldHint": false },
                "inputSchema": {
                    "type": "object",
                    "additionalProperties": false,
                    "required": own.example.keys().collect::<Vec<_>>(),
                    "properties": own.example.iter().map(one).collect::<Map<_, _>>(),
                },
            }] }))
        }
        Some("tools/call") if maybe(params, "name") == Some(&json!(own.tool)) => {
            let text = |text: String| json!([{ "type": "text", "text": text }]);
            Ok(match run(own, repo, maybe(params, "arguments")) {
                Ok(answer) => json!({ "content": text(answer) }),
                Err(_) => json!({
                    "isError": true,
                    "content": text("Check the arguments and the files in the repo.".into()),
                }),
            })
        }
        _ => Err(Wrong),
    }
}
/// The answer to one line. A message without a number does not want any.
pub fn answer(own: &Tool, repo: &Repo, line: &str) -> Option<String> {
    let ask = js::parse(line);
    let id = match ask.as_ref().map_err(|_| Wrong).and_then(|ask| get(Some(ask), "id")) {
        Ok(None) => return None,
        Ok(id) => id.cloned().unwrap_or_default(),
        Err(_) => Value::Null,
    };
    let result = ask.and_then(|ask| get(Some(&ask), "id").and_then(|_| result(own, repo, &ask)));
    Some(js::text(&match result {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err(_) => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": "Invalid request" },
        }),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::Desk;
    fn own(name: &str) -> Tool {
        tools().into_iter().find(|t| t.name == name).unwrap()
    }
    fn ask(d: &Desk, server: &str, method: &str, params: Value) -> Value {
        let line = json!({ "jsonrpc": "2.0", "id": 7, "method": method, "params": params });
        let v = js::parse(&answer(&own(server), &d.repo, &line.to_string()).unwrap()).unwrap();
        assert_eq!((&v["jsonrpc"], &v["id"]), (&json!("2.0"), &json!(7)));
        v
    }
    #[test]
    fn a_client_can_ask_what_there_is() {
        let d = Desk::new("list", &[]);
        let hello = ask(&d, "repo-json", "initialize", json!({}));
        assert_eq!(hello["result"]["serverInfo"]["name"], "repo-json");
        let list = ask(&d, "repo-json", "tools/list", Value::Null);
        let tool = &list["result"]["tools"][0];
        assert_eq!(
            (&tool["name"], &tool["inputSchema"]["required"]),
            (&json!("json_value"), &json!(["path", "pointer"]))
        );
        assert_eq!(ask(&d, "repo-json", "ping", Value::Null)["result"], json!({}));
        assert_eq!(ask(&d, "repo-json", "other", Value::Null)["error"]["code"], -32601);
    }
    #[test]
    fn arguments_have_to_be_exactly_those_of_the_tool() {
        let d = Desk::new("arguments", &[("a.json", "{\"b\":[1,2]}")]);
        let call = |args: Value| {
            ask(&d, "repo-json", "tools/call", json!({ "name": "json_value", "arguments": args }))
                ["result"]
                .clone()
        };
        assert_eq!(
            call(json!({ "path": "a.json", "pointer": "/b" })),
            json!({ "content": [{ "type": "text", "text": "[1,2]" }] })
        );
        for bad in [
            json!({}),
            json!(null),
            json!([]),
            json!("x"),
            json!({ "path": "a.json" }),
            json!({ "path": "a.json", "pointer": 1 }),
            json!({ "path": "a.json", "pointer": "  " }),
            json!({ "path": "a.json", "pointer": "/b", "more": "x" }),
            json!({ "path": "a.json", "pointer": "/".repeat(1025) }),
        ] {
            assert_eq!(call(bad.clone())["isError"], true, "{bad}");
        }
        let other = ask(&d, "repo-json", "tools/call", json!({ "name": "git_refs" }));
        assert_eq!(other["error"]["message"], "Invalid request");
    }
    #[test]
    fn a_line_that_is_no_question_gets_no_answer_or_an_error() {
        let d = Desk::new("lines", &[]);
        let say = |line: &str| answer(&own("repo-uuid"), &d.repo, line);
        assert_eq!(say(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#), None);
        assert_eq!(say("5"), None);
        for bad in ["", "{", "null"] {
            assert_eq!(
                say(bad).unwrap(),
                r#"{"jsonrpc":"2.0","id":null,"error":{"code":-32601,"message":"Invalid request"}}"#
            );
        }
        assert!(say(r#"{"id":null,"method":"ping"}"#)
            .unwrap()
            .contains(r#""id":null,"result":{}"#));
        assert!(say(r#"{"id":"é","method":"ping"}"#).unwrap().contains(r#""id":"é""#));
    }
    #[test]
    fn a_long_answer_is_cut_off() {
        let d = Desk::new("long", &[("a.json", &json!({ "a": "é".repeat(60_000) }).to_string())]);
        let v = ask(
            &d,
            "repo-json",
            "tools/call",
            json!({ "name": "json_value", "arguments": { "path": "a.json", "pointer": "/a" } }),
        );
        let text = js::parse(v["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
        assert_eq!(
            (&text["truncated"], length(text["preview"].as_str().unwrap())),
            (&json!(true), 47000)
        );
    }
    #[test]
    fn every_tool_has_a_name_a_text_and_an_example() {
        let all = tools();
        assert_eq!(all.len(), 91);
        assert!(all.iter().all(|t| t.name.starts_with("repo-") && !t.description.is_empty()));
        assert!(all.iter().all(|t| t.example.values().all(Value::is_string)));
    }
}
