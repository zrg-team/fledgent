//! Everything the Skills page does, for the terminal and for scripts.
use super::{options::usage, Desk, Options};
use crate::{contracts::limit, fault, fault::Res, skills::market, types::Client};
use chrono::{DateTime, SecondsFormat, Utc};
use fledgent_js as js;
use serde_json::{json, Map, Value};

const HELP: &str = "kit [list] | kit check | kit test NAME... [--client CLIENT] --confirm-usage | kit remove NAME... | kit restore NAME | kit keep NAME | kit unkeep NAME | kit install LINK [--client CLIENT] [--user] [--allow-risk] | kit find [WORDS]";

/// A moment as `toISOString` writes it. Null for none.
fn time(at: Option<&Value>) -> Value {
    let at = at.filter(|at| js::truthy(Some(at))).and_then(Value::as_f64);
    let at = at.and_then(|at| DateTime::<Utc>::from_timestamp_millis(at as i64));
    at.map_or(Value::Null, |at| at.to_rfc3339_opts(SecondsFormat::Millis, true).into())
}
/// Some fields of an object, without those that are not there.
pub fn some(v: &Value, names: &[&str]) -> Value {
    let field = |name: &&str| Some((name.to_string(), v.get(*name)?.clone()));
    names.iter().filter_map(field).collect::<Map<_, _>>().into()
}
fn list(v: &Value) -> &[Value] {
    v.as_array().map_or(&[], Vec::as_slice)
}
fn shown(s: &Value) -> Value {
    let mut all = some(s, &["name", "scope", "grade", "score", "advice"]);
    if let Some(used) = s.get("use") {
        let mut own = some(used, &["here", "all"]);
        own["last"] = time(used.get("last"));
        all["sessions"] = own;
    }
    if let Some(tokens) = s.get("tokens") {
        all["tokens"] = tokens.clone();
    }
    all["problems"] = list(&s["checks"]).iter().filter(|c| c["state"] != "pass").cloned().collect();
    if let Some(test) = s.get("test") {
        all["test"] = some(test, &["with", "without", "trigger"]);
    }
    if let Some(places) = s.get("places") {
        all["places"] = places.clone();
    }
    all
}
fn rows(kit: &Value) -> Value {
    let removed = list(&kit["removed"]).iter().map(|r| {
        let mut all = some(r, &["name"]);
        all["at"] = time(r.get("at"));
        all["places"] = r["places"].clone();
        all
    });
    json!({
        "checked": time(kit.get("at")), "days": kit["days"],
        "skills": list(&kit["skills"]).iter().map(shown).collect::<Value>(),
        "removed": removed.collect::<Value>()
    })
}
pub fn kit(d: &Desk, o: &Options) -> Res<Value> {
    let (chosen, words) = (o.client()?, o.rest());
    let (what, names) = match words.split_first() {
        Some((what, names)) => (*what, names),
        None => ("list", &[][..]),
    };
    let load = || d.app.read_kit(&d.a, false);
    let pick = || -> Res<Vec<String>> {
        if names.is_empty() {
            return Err(usage(HELP));
        }
        let kit = load()?;
        let id = |name: &&str| {
            let mut all = list(&kit["skills"]).iter();
            let found = all.find(|x| x["name"] == **name || x["id"] == **name);
            let found = found.ok_or_else(|| fault!("skillNotFound"))?;
            Ok(found["id"].as_str().unwrap_or_default().to_owned())
        };
        names.iter().map(id).collect()
    };
    match what {
        "find" => {
            let ask = json!({
                "op": "market", "view": "popular", "query": names.join(" "), "count": 24
            });
            return Ok(js::parse(market(&d.app.world, &ask, Some(&d.a))?.get())?);
        }
        "install" => {
            if names.is_empty() {
                return Err(usage(HELP));
            }
            let all: Vec<&str> = Client::ALL.iter().map(|c| c.name()).collect();
            let mut ask = json!({
                "from": { "link": names.join(" ") },
                "clients": chosen.map_or(all, |c| vec![c.name()]),
                "scope": if o.is("user") { "user" } else { "repo" }
            });
            if o.is("allow-risk") {
                ask["risk"] = true.into();
            }
            d.ask_now("installSkill", ask)?;
        }
        "remove" => d.ask_now("removeSkills", json!({ "ids": pick()? }))?,
        "restore" => {
            let kit = load()?;
            let name = names.first().copied().unwrap_or_default();
            let mut removed = list(&kit["removed"]).iter();
            let removed = removed.find(|r| r["name"] == *name || r["id"] == *name);
            let removed = removed.ok_or_else(|| fault!("skillNotFound"))?;
            d.ask_now("restoreSkill", json!({ "removed": removed["id"] }))?;
        }
        "keep" | "unkeep" => {
            for skill in pick()? {
                d.ask_now("keepSkill", json!({ "skill": skill, "keep": what == "keep" }))?;
            }
        }
        "test" => {
            let (ids, client) = (pick()?, chosen.unwrap_or(d.a.client).name());
            if !o.is("confirm-usage") {
                let count = ids.len() * limit("callsPerTest");
                return Err(fault!("testUnconfirmed", client = client, count = count));
            }
            d.ask_now("testSkills", json!({ "client": client, "ids": ids }))?;
        }
        "list" | "check" => {}
        _ => return Err(usage(HELP)),
    }
    Ok(rows(&d.app.read_kit(&d.a, what == "check")?))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_list_shows_only_what_is_known() {
        let kit = json!({
            "at": 0, "days": 30,
            "skills": [
                { "id": "a", "name": "one", "scope": "repo", "grade": "A", "secret": 1,
                  "checks": [{ "id": "x", "state": "pass" }, { "id": "y", "state": "warn" }],
                  "use": { "here": 1, "all": 2, "last": 1_700_000_000_123_i64 }, "places": ["p"] },
                { "id": "b", "name": "two", "checks": [], "test": { "with": 1, "without": 0.5 } }
            ],
            "removed": [{ "id": "c", "name": "old", "at": 0, "places": [] }]
        });
        let shown = rows(&kit);
        assert_eq!((&shown["checked"], &shown["removed"][0]["at"]), (&Value::Null, &Value::Null));
        assert_eq!(shown["skills"][0]["sessions"]["last"], "2023-11-14T22:13:20.123Z");
        assert_eq!(shown["skills"][0]["problems"], json!([{ "id": "y", "state": "warn" }]));
        assert!(shown["skills"][0].get("secret").is_none());
        assert_eq!(shown["skills"][1]["test"], json!({ "with": 1, "without": 0.5 }));
    }
}
