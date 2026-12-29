//! Codex answers over its app server, and writes the limits into every session log.
use super::Own;
use crate::{
    plans::{iso, name, Credit, Plan, Source, Window},
    receipt::{count, Call, Receipt},
};
use fledgent_scan::{clients::codex::Server, files::walk, session::Tokens};
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::{Duration, UNIX_EPOCH},
};

pub struct Codex;
impl Own for Codex {
    fn seen(&self, from: &Source) -> Option<Plan> {
        seen(&from.logs)
    }
    fn asks(&self) -> bool {
        true
    }
    fn ask(&self, run: &[String], _from: &Source, dir: &Path) -> Option<Plan> {
        Server::talk(run, dir, talk)
    }
    fn receipt(&self, output: &str) -> Option<Receipt> {
        receipt(output)
    }
}
fn talk(server: &mut Server) -> Option<Plan> {
    server.ask(1, "account/rateLimits/read", Value::Null)?;
    server.ask(2, "account/read", json!({ "refreshToken": false }))?;
    server.ask(3, "model/list", json!({}))?;
    let wait = Duration::from_secs(20);
    // Without a subscription there are no limits, but the account still answers.
    let (limits, account) = (server.reply(1, wait)?, server.reply(2, wait)?);
    if limits["result"].is_null() && account["result"].is_null() {
        return None;
    }
    let mut plan = read(&limits["result"]);
    plan.name = plan.name.or_else(|| name(&account["result"]["account"]["planType"]));
    let models = server.reply(3, wait).map(|mut v| v["result"]["data"].take());
    let default = |v: &Value| {
        let list = v.as_array()?;
        list.iter().find(|m| m["isDefault"] == true).and_then(|m| name(&m["model"]))
    };
    plan.model = models.as_ref().and_then(default);
    plan.at = Some(chrono::Utc::now().timestamp_millis());
    Some(plan)
}
/// The app server writes camelCase and the logs snake_case.
fn pick<'a>(v: &'a Value, camel: &str, snake: &str) -> &'a Value {
    if v[camel].is_null() {
        &v[snake]
    } else {
        &v[camel]
    }
}
fn windows(limit: &Value, scope: Option<String>) -> Vec<Window> {
    let window = |key: &str| {
        let w = &limit[key];
        let used = pick(w, "usedPercent", "used_percent").as_f64()?;
        let resets = pick(w, "resetsAt", "resets_at").as_i64().map(|s| s * 1000);
        let minutes = pick(w, "windowDurationMins", "window_minutes").as_i64();
        Some(Window {
            scope: scope.clone(),
            minutes,
            used: Some(used),
            resets,
            ..Default::default()
        })
    };
    let mut list: Vec<_> = ["primary", "secondary"].into_iter().filter_map(window).collect();
    list.sort_by_key(|w| w.minutes);
    list
}
fn read(r: &Value) -> Plan {
    let main = &r["rateLimits"];
    let mut plan = one(main);
    let id = |v: &Value| pick(v, "limitId", "limit_id").as_str().map(str::to_owned);
    for (key, limit) in r["rateLimitsByLimitId"].as_object().into_iter().flatten() {
        if Some(key.as_str()) == id(main).as_deref().or(Some("codex")) {
            continue;
        }
        let label = name(&limit["limitName"]).or_else(|| name(&json!(key)));
        plan.windows.extend(windows(limit, label));
    }
    plan.resets_left = r["rateLimitResetCredits"]["availableCount"].as_u64();
    plan
}
fn one(limit: &Value) -> Plan {
    let c = &limit["credits"];
    let unlimited = c["unlimited"] == true;
    let balance = c["balance"].as_f64().or_else(|| c["balance"].as_str()?.parse().ok());
    // An account that never bought credits reports a balance of zero.
    let has = unlimited || *pick(c, "hasCredits", "has_credits") == true;
    let credit = has.then(|| Credit { balance, unlimited, ..Default::default() });
    let name = name(pick(limit, "planType", "plan_type"));
    Plan { name, windows: windows(limit, None), credit, ..Default::default() }
}
/// The limits in the newest log that has them.
fn seen(dirs: &[PathBuf]) -> Option<Plan> {
    let mut files = Vec::new();
    dirs.iter().for_each(|d| walk(d, &mut files, &mut 0));
    files.retain(|f| f.extension().is_some_and(|e| e == "jsonl"));
    files.sort_by_cached_key(|f| {
        let time = fs::metadata(f).and_then(|m| m.modified()).unwrap_or(UNIX_EPOCH);
        std::cmp::Reverse(time)
    });
    files.iter().take(4).find_map(|f| last(&tail(f, 1 << 20)?))
}
fn tail(file: &Path, size: u64) -> Option<String> {
    let mut f = fs::File::open(file).ok()?;
    let from = f.metadata().ok()?.len().saturating_sub(size);
    f.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    f.take(size).read_to_end(&mut bytes).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}
fn last(text: &str) -> Option<Plan> {
    text.lines().rev().filter(|l| l.contains("\"rate_limits\":{")).find_map(|line| {
        let v: Value = serde_json::from_str(line).ok()?;
        let limits = &v["payload"]["rate_limits"];
        // Some models have a limit of their own, which is not the one of the plan.
        if !matches!(limits["limit_id"].as_str(), None | Some("codex")) {
            return None;
        }
        let plan = one(limits);
        let at = iso(&v["timestamp"]);
        (at.is_some() && !plan.windows.is_empty()).then_some(Plan { at, ..plan })
    })
}

/// `codex exec --json`, one event per line. It does not name the model.
fn receipt(output: &str) -> Option<Receipt> {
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
    fn app_server_reply() {
        let main = json!({
            "limitId": "codex", "planType": "prolite",
            "primary": { "usedPercent": 20, "windowDurationMins": 10080, "resetsAt": 100 },
            "secondary": null,
            "credits": { "hasCredits": true, "unlimited": false, "balance": "12.5" }
        });
        let other = json!({ "limitName": "Spark", "primary": { "usedPercent": 1, "windowDurationMins": 300, "resetsAt": 5 } });
        let plan = read(&json!({
            "rateLimits": main, "rateLimitsByLimitId": { "codex": main, "codex_other": other },
            "rateLimitResetCredits": { "availableCount": 2 }
        }));
        assert_eq!((plan.name.as_deref(), plan.resets_left), (Some("prolite"), Some(2)));
        assert_eq!(plan.credit.unwrap().balance, Some(12.5));
        let list: Vec<_> = plan
            .windows
            .iter()
            .map(|w| (w.scope.as_deref(), w.minutes, w.used, w.resets))
            .collect();
        assert_eq!(
            list,
            [
                (None, Some(10080), Some(20.0), Some(100_000)),
                (Some("Spark"), Some(300), Some(1.0), Some(5_000)),
            ]
        );
    }
    #[test]
    fn newest_line_of_a_log() {
        let line = |at: &str, id: &str, used: u32| {
            json!({ "timestamp": at, "type": "event_msg", "payload": { "type": "token_count", "rate_limits": {
                "limit_id": id, "plan_type": "plus", "credits": null,
                "primary": { "used_percent": used, "window_minutes": 300, "resets_at": 9 } } } })
            .to_string()
        };
        let text = [
            "torn\",\"rate_limits\":{".to_owned(),
            line("1970-01-01T00:00:01Z", "codex", 5),
            line("1970-01-01T00:00:02Z", "codex", 7),
            line("1970-01-01T00:00:03Z", "codex_other", 99),
        ];
        let plan = last(&text.join("\n")).unwrap();
        assert_eq!((plan.at, plan.windows[0].used), (Some(2000), Some(7.0)));
        assert_eq!(plan.credit, None);
    }
    #[test]
    fn an_answer_has_its_calls() {
        let r = receipt(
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
        assert!(receipt("not json").is_none());
    }
}
