//! Checks what comes from outside or was saved earlier, by the rules of `packages/contracts`.
//! What passes has only the known fields, in their order, with defaults for the missing ones.
use crate::contracts::ALL;
use fledgent_js as js;
use js::{Regex, Wrong};
use serde_json::{Map, Value};
use std::sync::LazyLock;

enum Kind {
    Text(Vec<Step>),
    Number(Vec<Limit>),
    Flag,
    One(Vec<Value>),
    Optional(usize),
    Nullable(usize),
    Default(usize, Value),
    List { of: usize, min: Option<usize>, max: Option<usize> },
    Record { of: usize, key: usize },
    Any(Vec<usize>),
    By(String, Map<String, Value>),
    Fields(Vec<(String, usize)>, bool),
    Rule(fn(&Value) -> bool, usize),
}
enum Step {
    Trim,
    Min(usize),
    Max(usize),
    Match(Regex),
}
enum Limit {
    Whole,
    Min(f64),
    Max(f64),
}

static KINDS: LazyLock<Vec<Kind>> = LazyLock::new(|| ALL.schemas.iter().map(kind).collect());

fn place(v: &Value) -> usize {
    v.as_u64().expect("a place in the list") as usize
}
fn places(v: &Value) -> impl Iterator<Item = &Value> {
    v.as_array().expect("a list").iter()
}
fn kind(row: &Value) -> Kind {
    let size = |key: &str| row.get(key).map(place);
    if let Some(steps) = row.get("text") {
        return Kind::Text(places(steps).map(step).collect());
    }
    if let Some(limits) = row.get("number") {
        return Kind::Number(places(limits).map(limit).collect());
    }
    if let Some(values) = row.get("one") {
        return Kind::One(places(values).cloned().collect());
    }
    if let Some(of) = size("optional") {
        return Kind::Optional(of);
    }
    if let Some(of) = size("nullable") {
        return Kind::Nullable(of);
    }
    if let Some(of) = size("default") {
        return Kind::Default(of, row["value"].clone());
    }
    if let Some(of) = size("list") {
        return Kind::List { of, min: size("min"), max: size("max") };
    }
    if let Some(of) = size("record") {
        return Kind::Record { of, key: place(&row["key"]) };
    }
    if let Some(all) = row.get("any") {
        return Kind::Any(places(all).map(place).collect());
    }
    if let Some(by) = row.get("by") {
        let of = row["of"].as_object().expect("the choices").clone();
        return Kind::By(js::name(Some(by)), of);
    }
    if let Some(fields) = row.get("fields") {
        let fields = places(fields).map(|f| (js::name(f.get(0)), place(&f[1]))).collect();
        return Kind::Fields(fields, js::truthy(row.get("strict")));
    }
    if let Some(rule) = row.get("rule") {
        return Kind::Rule(written(&js::name(Some(rule))), place(&row["of"]));
    }
    Kind::Flag
}
fn step(v: &Value) -> Step {
    let size = || place(&v[1]);
    match v[0].as_str() {
        Some("trim") => Step::Trim,
        Some("min") => Step::Min(size()),
        Some("max") => Step::Max(size()),
        _ => {
            let source = js::pattern(v[1].as_str().expect("a pattern"));
            Step::Match(match v[2].as_str() {
                Some("i") => Regex::new(&format!("(?i){source}")).expect("the same pattern"),
                _ => source,
            })
        }
    }
}
fn limit(v: &Value) -> Limit {
    let n = || v[1].as_f64().expect("a number");
    match v[0].as_str() {
        Some("min") => Limit::Min(n()),
        Some("max") => Limit::Max(n()),
        _ => Limit::Whole,
    }
}
/// The rules that are code in `packages/contracts`.
fn written(name: &str) -> fn(&Value) -> bool {
    fn said(v: &Value) -> &str {
        v.as_str().unwrap_or_default()
    }
    match name {
        // Freehand had these names before, and old logs have its calls under them.
        "serverName" => |v| !matches!(said(v), "fledgent_freehand" | "repoagent_freehand"),
        "serverAddress" => |v| address(said(v)),
        "passcode" => {
            |v| js::length(js::trim(said(v))) >= 10 && !said(v).contains(['\r', '\n', '\0'])
        }
        "marketId" => |v| said(v).split('/').all(|p| p.is_empty() || p.contains(|c| c != '.')),
        "readingTime" => {
            |v| v.as_f64().is_some_and(|n| [0.0, 3600.0, 86400.0, 604800.0].contains(&n))
        }
        "filesSize" => |v| files_size(v),
        other => panic!("schema.rs does not have the rule {other}"),
    }
}
/// Only an address without anything secret in it, and encrypted unless it is on this computer.
fn address(text: &str) -> bool {
    let Ok(url) = url::Url::parse(text) else { return false };
    let bare = url.username().is_empty()
        && url.password().unwrap_or_default().is_empty()
        && url.query().unwrap_or_default().is_empty()
        && url.fragment().unwrap_or_default().is_empty()
        && !text.contains(['{', '}']);
    let here = || matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    bare && (url.scheme() == "https" || (url.scheme() == "http" && here()))
}
/// Files travel as Base64, which takes four characters for three bytes.
fn files_size(files: &Value) -> bool {
    const ENCODED: usize = 20_000_000_usize.div_ceil(3) * 4;
    let size = |f: &Value| f["data"].as_str().map_or(0, js::length);
    places(files).map(size).sum::<usize>() <= ENCODED + 4 * 10
}

fn checked(at: usize, v: Option<Value>) -> Result<Option<Value>, Wrong> {
    let there = |v: Option<Value>| v.ok_or(Wrong);
    Ok(Some(match &KINDS[at] {
        Kind::Text(steps) => match there(v)? {
            Value::String(s) => Value::String(text(steps, s)?),
            _ => return Err(Wrong),
        },
        Kind::Number(limits) => {
            let v = there(v)?;
            let n = v.as_f64().ok_or(Wrong)?;
            js::ensure(limits.iter().all(|limit| match limit {
                Limit::Whole => n.fract() == 0.0,
                Limit::Min(least) => n >= *least,
                Limit::Max(most) => n <= *most,
            }))?;
            v
        }
        Kind::Flag => there(v.filter(Value::is_boolean))?,
        Kind::One(values) => there(v.filter(|v| values.contains(v)))?,
        Kind::Optional(of) => match v {
            None => return Ok(None),
            v => return checked(*of, v),
        },
        Kind::Nullable(of) => match v {
            Some(Value::Null) => Value::Null,
            v => return checked(*of, v),
        },
        Kind::Default(of, value) => return checked(*of, v.or_else(|| Some(value.clone()))),
        Kind::List { of, min, max } => {
            let Value::Array(list) = there(v)? else { return Err(Wrong) };
            js::ensure(min.is_none_or(|n| list.len() >= n) && max.is_none_or(|n| list.len() <= n))?;
            let list: Result<Vec<_>, _> =
                list.into_iter().map(|v| there(checked(*of, Some(v))?)).collect();
            Value::Array(list?)
        }
        Kind::Record { of, key } => {
            let Value::Object(map) = there(v)? else { return Err(Wrong) };
            let mut kept = Map::new();
            for (k, v) in map {
                let k = there(checked(*key, Some(k.into()))?)?;
                kept.insert(js::name(Some(&k)), there(checked(*of, Some(v))?)?);
            }
            Value::Object(kept)
        }
        Kind::Any(all) => {
            let v = there(v)?;
            return all.iter().find_map(|at| checked(*at, Some(v.clone())).ok()).ok_or(Wrong);
        }
        Kind::By(key, of) => {
            let v = there(v)?;
            let at = v.get(key).and_then(Value::as_str).and_then(|name| of.get(name));
            return checked(place(at.ok_or(Wrong)?), Some(v));
        }
        Kind::Fields(fields, strict) => {
            let Value::Object(mut map) = there(v)? else { return Err(Wrong) };
            js::ensure(!strict || map.keys().all(|k| fields.iter().any(|(name, _)| name == k)))?;
            let mut kept = Map::new();
            for (name, at) in fields {
                if let Some(v) = checked(*at, map.get_mut(name).map(Value::take))? {
                    kept.insert(name.clone(), v);
                }
            }
            Value::Object(kept)
        }
        Kind::Rule(holds, of) => {
            let v = there(checked(*of, v)?)?;
            js::ensure(holds(&v))?;
            v
        }
    }))
}
fn text(steps: &[Step], mut s: String) -> Result<String, Wrong> {
    for step in steps {
        js::ensure(match step {
            Step::Trim => {
                s = js::trim(&s).to_owned();
                true
            }
            Step::Min(least) => js::length(&s) >= *least,
            Step::Max(most) => s.len() <= *most || js::length(&s) <= *most,
            Step::Match(pattern) => pattern.is_match(&s),
        })?;
    }
    Ok(s)
}

/// The value as the type with this name in `packages/contracts` has it.
pub fn check(name: &str, v: Value) -> Result<Value, Wrong> {
    let at = ALL.names.get(name).unwrap_or_else(|| panic!("packages/contracts has no {name}"));
    checked(*at, Some(v))?.ok_or(Wrong)
}
pub fn read<T: serde::de::DeserializeOwned>(name: &str, v: Value) -> Result<T, Wrong> {
    Ok(serde_json::from_value(check(name, v)?)?)
}
/// Whether a text is one of this type, such as `slug`.
pub fn fits(name: &str, text: &str) -> bool {
    check(name, text.into()).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn a_checked_value_has_only_known_fields_in_their_order() {
        let given = json!({ "name": "a", "more": 1, "command": "npx", "transport": "stdio" });
        // This one allows no other fields.
        assert!(check("LocalSpec", given).is_err());
        let given = json!({ "name": "a", "command": "npx", "transport": "stdio" });
        let wanted = r#"{"name":"a","description":"","transport":"stdio","command":"npx","args":[],"env":[]}"#;
        assert_eq!(js::text(&check("LocalSpec", given).unwrap()), wanted);
        let given = json!({ "rows": 20, "other": true, "cols": 80 });
        assert_eq!(js::text(&check("TerminalSize", given).unwrap()), r#"{"cols":80,"rows":20}"#);
        assert!(check("TerminalSize", json!({ "cols": 80 })).is_err());
        assert!(check("TerminalSize", json!({ "cols": 80.5, "rows": 20 })).is_err());
        assert!(check("TerminalSize", json!([80, 20])).is_err());
    }
    #[test]
    fn the_kind_of_a_value_decides_about_its_fields() {
        let web = |url: &str| json!({ "name": "a", "transport": "http", "url": url });
        assert!(check("LocalSpec", web("https://example.com/mcp")).is_ok());
        assert!(check("LocalSpec", web("http://example.com/mcp")).is_err());
        let other =
            |transport: &str| json!({ "name": "a", "transport": transport, "command": "x" });
        assert!(check("LocalSpec", other("stdio")).is_ok());
        assert!(
            check("LocalSpec", other("http")).is_err() && check("LocalSpec", other("sse")).is_err()
        );
        let own = json!({ "name": "fledgent_freehand", "transport": "stdio", "command": "x" });
        assert!(check("LocalSpec", own).is_err());
    }
    #[test]
    fn texts_and_choices() {
        assert!(fits("slug", "my-app-2") && !fits("slug", "My app") && !fits("slug", ""));
        assert!(!fits("slug", &"a".repeat(60)) && fits("key", "0123456789abcdef"));
        assert!(fits("Topic", "design") && !fits("Topic", "Design"));
        assert!(fits("source", "all") && fits("source", "codex") && !fits("source", "gemini"));
        assert!(fits("marketId", "a/b.c") && !fits("marketId", "a/../b"));
        assert!(fits("Passcode", "ten letters") && !fits("Passcode", "  short    "));
        assert!(!fits("Passcode", "with a\nline break"));
    }
    #[test]
    fn a_read_value_is_one_of_ours() {
        let given = json!({ "sessions": true, "tried": { "a": 1 }, "documents": null });
        assert!(read::<crate::types::Grow>("Grow", given).is_err());
        let given = json!({ "sessions": true, "tried": { "a": 1 } });
        let grow: crate::types::Grow = read("Grow", given).unwrap();
        assert_eq!((grow.sessions, grow.documents), (Some(true), None));
        assert_eq!(grow.tried.unwrap().get("a"), Some(&1.0));
    }
    #[test]
    fn an_address_has_nothing_secret_in_it() {
        for ok in
            ["https://a.example/x", "http://localhost:80/x", "http://127.0.0.1", "http://[::1]/"]
        {
            assert!(address(ok), "{ok}");
        }
        for no in [
            "http://a.example",
            "https://me@a.example",
            "https://me:word@a.example",
            "https://a.example/?key=1",
            "https://a.example/#part",
            "https://a.example/{KEY}",
            "ftp://localhost",
            "a.example",
        ] {
            assert!(!address(no), "{no}");
        }
    }
    #[test]
    fn files_have_a_size_together() {
        let file = |size: usize| json!({ "name": "a", "data": "a".repeat(size) });
        assert!(files_size(&json!([file(13_000_000), file(13_000_000)])));
        assert!(!files_size(&json!([file(13_000_000), file(14_000_000)])));
        let hour = written("readingTime");
        assert!(hour(&json!(3600)) && hour(&json!(0)) && !hour(&json!(60)));
    }
}
