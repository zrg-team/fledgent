//! Claude Code keeps the answer of its `/usage` command in its settings file.
use super::Own;
use crate::{
    plans::{iso, name, Credit, Plan, Source, Window},
    receipt::{count, Call, Receipt},
};
use fledgent_scan::{
    run::{command, end, listen},
    session::Tokens,
};
use serde_json::Value;
use std::{fs, io::ErrorKind, path::Path, process::Stdio, thread::sleep, time::Duration};

pub struct Claude;
impl Own for Claude {
    /// Without a date when the figures that are there belong to another account.
    fn seen(&self, from: &Source) -> Option<Plan> {
        seen(config(from))
    }
    fn asks(&self) -> bool {
        true
    }
    fn ask(&self, run: &[String], from: &Source, dir: &Path) -> Option<Plan> {
        ask(run, config(from), dir)
    }
    fn receipt(&self, output: &str) -> Option<Receipt> {
        receipt(output)
    }
    /// A session that is resumed or forked begins with the calls of the one before.
    fn copies(&self) -> bool {
        true
    }
}
/// The settings that name the plan.
fn config(from: &Source) -> &Path {
    Path::new(from.own.get("config").and_then(Value::as_str).unwrap_or_default())
}

/// `/usage` is answered by the program itself: no prompt, no tokens. Versions that do not
/// know `--safe-mode` stop before they could take it for a prompt. The budget is a second guard.
const USAGE: &[&str] = &[
    "-p",
    "/usage",
    "--safe-mode",
    "--no-session-persistence",
    "--tools",
    "",
    "--strict-mcp-config",
    "--max-budget-usd",
    "0.01",
    "--output-format",
    "json",
];
/// Older figures than this, in milliseconds, mean that the program could not get new ones.
const RECENT: i64 = 10 * 60_000;

fn ask(run: &[String], config: &Path, dir: &Path) -> Option<Plan> {
    let mut child = command(run, USAGE, dir)?.stdin(Stdio::null()).spawn().ok()?;
    let out = listen(&mut child);
    if !end(child, Duration::from_secs(45)) {
        return None;
    }
    drop(out);
    let now = chrono::Utc::now().timestamp_millis();
    let plan = read(&settings(config)?);
    match plan.as_ref().and_then(|plan| plan.at) {
        // The program keeps its answer for a while, so asking twice can give the same one.
        Some(at) => plan.filter(|_| now - at < RECENT),
        // It answered, but there is no plan to report.
        None => Some(Plan { at: Some(now), ..Default::default() }),
    }
}
fn seen(config: &Path) -> Option<Plan> {
    read(&settings(config)?)
}
/// Every session of the client writes this file, and for a moment it can be half full or locked.
/// Without another try the plan would seem to be gone just then.
fn settings(config: &Path) -> Option<Value> {
    for _ in 0..5 {
        match fs::read(config).map(|text| serde_json::from_slice(&text)) {
            Ok(Ok(settings)) => return Some(settings),
            Err(e) if e.kind() == ErrorKind::NotFound => return None,
            _ => sleep(Duration::from_millis(40)),
        }
    }
    None
}
fn read(v: &Value) -> Option<Plan> {
    let (cache, account) = (&v["cachedUsageUtilization"], &v["oauthAccount"]);
    let u = &cache["utilization"];
    if !u.is_object() {
        return None;
    }
    // The user can have changed accounts since. About the new one nothing is known yet.
    let id = &cache["accountUuid"];
    if !id.is_null() && *id != account["accountUuid"] {
        return Some(Plan::default());
    }
    let percent = |v: &Value, exact: &str, round: &str| v[exact].as_f64().or(v[round].as_f64());
    let mut windows: Vec<Window> = Vec::new();
    for limit in u["limits"].as_array().into_iter().flatten() {
        let kind = limit["kind"].as_str().unwrap_or_default();
        let minutes = match kind {
            _ if kind.starts_with("weekly") => Some(10080),
            _ if kind.starts_with("session") || kind.starts_with("five_hour") => Some(300),
            _ => None,
        };
        windows.push(Window {
            scope: name(&limit["scope"]["model"]["display_name"]),
            minutes,
            used: percent(limit, "percent_precise", "percent"),
            resets: iso(&limit["resets_at"]),
            ..Default::default()
        });
    }
    for (key, minutes) in [("five_hour", 300), ("seven_day", 10080)] {
        let listed = windows.iter().any(|w| w.minutes == Some(minutes) && w.scope.is_none());
        let used = percent(&u[key], "utilization_precise", "utilization");
        if used.is_some() && !listed {
            let resets = iso(&u[key]["resets_at"]);
            windows.push(Window { minutes: Some(minutes), used, resets, ..Default::default() });
        }
    }
    windows.retain(|w| w.used.is_some());
    windows.sort_by_key(|w| (w.scope.is_some(), w.minutes));
    let spend = &u["spend"];
    let money = |v: &Value| {
        let digits = v["exponent"].as_i64().unwrap_or(2) as i32;
        v["amount_minor"].as_f64().map(|n| n / 10f64.powi(digits))
    };
    let credit = (spend["enabled"] == true).then(|| Credit {
        currency: name(&spend["used"]["currency"]),
        used: money(&spend["used"]),
        limit: money(&spend["limit"]),
        balance: money(&spend["balance"]),
        unlimited: false,
    });
    let at = cache["fetchedAtMs"].as_i64();
    let name = name(&account["planDisplayName"]);
    Some(Plan { at, name, windows, credit, ..Default::default() })
}

/// `claude -p --output-format json`
fn receipt(output: &str) -> Option<Receipt> {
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

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn settings() -> Value {
        json!({
            "oauthAccount": { "accountUuid": "a", "planDisplayName": "Ultra", "emailAddress": "x@y.z" },
            "cachedUsageUtilization": { "accountUuid": "a", "fetchedAtMs": 1000, "utilization": {
                "five_hour": { "utilization": 10, "utilization_precise": 9.5, "resets_at": "1970-01-01T01:00:00+00:00" },
                "seven_day": { "utilization": 55, "resets_at": "1970-01-02T00:00:00Z" },
                "limits": [
                    { "kind": "weekly_scoped", "percent": 2, "resets_at": "1970-01-02T00:00:00Z",
                      "scope": { "model": { "display_name": "Fable" } } },
                    { "kind": "weekly_all", "percent": 55, "percent_precise": 54.7,
                      "resets_at": "1970-01-02T00:00:00Z", "scope": null }
                ],
                "spend": { "enabled": true, "used": { "amount_minor": 250, "currency": "USD", "exponent": 2 },
                    "limit": { "amount_minor": 2000, "currency": "USD", "exponent": 2 }, "balance": null }
            } }
        })
    }
    #[test]
    fn reads_every_limit_once() {
        let plan = read(&settings()).unwrap();
        assert_eq!((plan.at, plan.name.as_deref()), (Some(1000), Some("Ultra")));
        let list: Vec<_> = plan
            .windows
            .iter()
            .map(|w| (w.scope.as_deref(), w.minutes, w.used, w.resets))
            .collect();
        assert_eq!(
            list,
            [
                (None, Some(300), Some(9.5), Some(3_600_000)),
                (None, Some(10080), Some(54.7), Some(86_400_000)),
                (Some("Fable"), Some(10080), Some(2.0), Some(86_400_000)),
            ]
        );
        let credit = plan.credit.unwrap();
        assert_eq!((credit.used, credit.limit, credit.balance), (Some(2.5), Some(20.0), None));
    }
    #[test]
    fn ignores_the_limits_of_another_account() {
        let mut v = settings();
        v["oauthAccount"]["accountUuid"] = "b".into();
        assert_eq!(read(&v), Some(Plan::default()));
    }
    #[test]
    fn waits_while_the_settings_are_being_written() {
        let file =
            std::env::temp_dir().join(format!("fledgent-claude-{}.json", std::process::id()));
        assert_eq!(seen(&file), None);
        let text = settings().to_string();
        fs::write(&file, &text[..text.len() / 2]).unwrap();
        let found = std::thread::scope(|s| {
            let reader = s.spawn(|| seen(&file));
            sleep(Duration::from_millis(60));
            fs::write(&file, &text).unwrap();
            reader.join().unwrap()
        });
        fs::remove_file(&file).unwrap();
        assert_eq!(found.and_then(|plan| plan.at), Some(1000));
    }
    #[test]
    fn an_answer_has_its_calls() {
        let r = receipt(
            r#"{"type":"result","is_error":false,"result":"pnpm test","total_cost_usd":0.02,"modelUsage":{"claude-opus-5-6":{"inputTokens":2,"outputTokens":5,"cacheReadInputTokens":6,"cacheCreationInputTokens":7,"cacheCreationEphemeral1hInputTokens":7,"costUSD":0.02}}}"#,
        )
        .unwrap();
        assert_eq!(r.text, "pnpm test");
        let tokens = Tokens { input: 2, output: 5, read: 6, write: 7, long: 7 };
        let model = Some("claude-opus-5-6".into());
        assert_eq!(r.calls, [Call { model, tokens, usd: Some(0.02) }]);
        assert!(receipt(r#"{"is_error":true,"result":"Not signed in"}"#).is_none());
    }
}
