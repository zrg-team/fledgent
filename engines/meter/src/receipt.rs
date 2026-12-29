//! What one model call made by Fledgent used, read from the reply of the client.
//! These calls leave no session log, so this is the only record of them.
use fledgent_scan::session::Tokens;
use serde_json::Value;

pub struct Receipt {
    pub text: String,
    pub calls: Vec<Call>,
}
#[derive(Debug, PartialEq)]
pub struct Call {
    pub model: Option<String>,
    pub tokens: Tokens,
    /// Set when the client itself named an amount.
    pub usd: Option<f64>,
}

pub fn read(client: &str, output: &str) -> Option<Receipt> {
    match client {
        "claude" => claude(output),
        "codex" => codex(output),
        _ => None,
    }
}
fn count(v: &Value) -> u64 {
    v.as_u64().unwrap_or(0)
}
/// `claude -p --output-format json`
fn claude(output: &str) -> Option<Receipt> {
    let r: Value = serde_json::from_str(output.trim()).ok()?;
    if r["is_error"] == true {
        return None;
    }
    let text = r["result"].as_str()?.to_owned();
    let calls = r["modelUsage"].as_object().into_iter().flatten().map(|(model, u)| Call {
        model: Some(model.clone()),
        tokens: Tokens {
            input: count(&u["inputTokens"]),
            output: count(&u["outputTokens"]),
            read: count(&u["cacheReadInputTokens"]),
            write: count(&u["cacheCreationInputTokens"]),
            long: count(&u["cacheCreationEphemeral1hInputTokens"]),
        },
        usd: u["costUSD"].as_f64(),
    });
    Some(Receipt { text, calls: calls.collect() })
}
/// `codex exec --json`, one event per line. It does not name the model.
fn codex(output: &str) -> Option<Receipt> {
    let mut text = None;
    let mut calls = Vec::new();
    for line in output.lines() {
        let Ok(e) = serde_json::from_str::<Value>(line) else { continue };
        match e["type"].as_str() {
            Some("item.completed") if e["item"]["type"] == "agent_message" => {
                text = e["item"]["text"].as_str().map(str::to_owned);
            }
            Some("turn.completed") => {
                let u = &e["usage"];
                let total = count(&u["input_tokens"]);
                let read = total.min(count(&u["cached_input_tokens"]));
                let write = (total - read).min(count(&u["cache_write_input_tokens"]));
                let tokens = Tokens {
                    input: total - read - write,
                    output: count(&u["output_tokens"]),
                    read,
                    write,
                    long: 0,
                };
                calls.push(Call { model: None, tokens, usd: None });
            }
            _ => {}
        }
    }
    Some(Receipt { text: text?, calls })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn claude_reply() {
        let r = read(
            "claude",
            r#"{"type":"result","is_error":false,"result":"pnpm test","total_cost_usd":0.02,"modelUsage":{"claude-opus-5-6":{"inputTokens":2,"outputTokens":5,"cacheReadInputTokens":6,"cacheCreationInputTokens":7,"cacheCreationEphemeral1hInputTokens":7,"costUSD":0.02}}}"#,
        )
        .unwrap();
        assert_eq!(r.text, "pnpm test");
        let tokens = Tokens { input: 2, output: 5, read: 6, write: 7, long: 7 };
        let model = Some("claude-opus-5-6".into());
        assert_eq!(r.calls, [Call { model, tokens, usd: Some(0.02) }]);
        assert!(read("claude", r#"{"is_error":true,"result":"Not signed in"}"#).is_none());
    }
    #[test]
    fn codex_events() {
        let r = read(
            "codex",
            concat!(
                r#"{"type":"thread.started","thread_id":"x"}"#,
                "\n",
                r#"{"type":"item.completed","item":{"type":"agent_message","text":"OK"}}"#,
                "\n",
                r#"{"type":"turn.completed","usage":{"input_tokens":10481,"cached_input_tokens":7552,"cache_write_input_tokens":0,"output_tokens":5}}"#,
            ),
        )
        .unwrap();
        assert_eq!(r.text, "OK");
        let tokens = Tokens { input: 2929, output: 5, read: 7552, ..Default::default() };
        assert_eq!(r.calls, [Call { model: None, tokens, usd: None }]);
        assert!(read("codex", "not json").is_none());
    }
}
