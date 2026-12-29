//! What each tool answers. One of them never changes anything.
use crate::{
    calculate, compact, graph,
    js::{
        self, ensure, get, keys, lines, list, maybe, name, number, object, row, truthy, Result,
        Wrong,
    },
    knowledge, parse, pattern,
    reader::{Repo, LARGE},
};
use jiff::{civil, tz, Timestamp};
use regex::Regex;
use serde_json::{json, Map, Value};
use std::collections::HashSet;

/// How often each word is there, in the order in which they came.
fn count(words: impl IntoIterator<Item = String>) -> Value {
    let mut found: Map<String, Value> = Map::new();
    for word in words {
        let n = found.get(&word).and_then(Value::as_u64).unwrap_or_default();
        found.insert(word, (n + 1).into());
    }
    object(found)
}
/// Collects values under a name.
fn group(rows: impl IntoIterator<Item = (String, Value)>) -> Value {
    let mut found: Map<String, Value> = Map::new();
    for (key, v) in rows {
        let own = found.entry(key).or_insert_with(|| json!([]));
        own.as_array_mut().expect("only lists are put there").push(v);
    }
    object(found)
}
/// Each of them once.
fn unique(words: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut seen = HashSet::new();
    words.into_iter().filter(|w| seen.insert(w.clone())).collect()
}
/// `Object.entries(v)`
fn entries(v: Option<&Value>) -> Result<Vec<(String, &Value)>> {
    match v {
        None | Some(Value::Null) => Err(Wrong),
        Some(Value::Object(map)) => Ok(map.iter().map(|(k, v)| (k.clone(), v)).collect()),
        Some(Value::Array(list)) => {
            Ok(list.iter().enumerate().map(|(i, v)| (i.to_string(), v)).collect())
        }
        _ => Ok(vec![]),
    }
}
/// `a ?? b`
fn or<'a>(a: Option<&'a Value>, b: Option<&'a Value>) -> Option<&'a Value> {
    a.filter(|v| !v.is_null()).or(b)
}
/// The names of all values, with a dot between the levels.
fn fields(v: Option<&Value>, before: &str, deep: usize, out: &mut Vec<String>) -> Result<()> {
    ensure(deep <= 50)?;
    for k in keys(v) {
        let own = maybe(v, &k);
        let key = if before.is_empty() { k } else { format!("{before}.{k}") };
        match own {
            Some(Value::Object(_)) => fields(own, &key, deep + 1, out)?,
            _ => out.push(key),
        }
    }
    Ok(())
}
fn all_fields(v: &Value) -> Result<Vec<String>> {
    let mut out = vec![];
    fields(Some(v), "", 0, &mut out)?;
    Ok(out)
}
/// The lines that fit, with their first group or, when it is empty, with all that fits.
fn hits(text: &str, wanted: &Regex) -> Vec<(usize, String)> {
    let one = |(i, line)| {
        let c = wanted.captures(line)?;
        let own = c.get(1).map(|m| m.as_str()).filter(|s| !s.is_empty());
        Some((i + 1, own.unwrap_or(&c[0]).to_owned()))
    };
    lines(text).enumerate().filter_map(one).collect()
}
fn shown(hits: &[(usize, String)]) -> Value {
    hits.iter().map(|(line, value)| json!({ "line": line, "value": value })).collect()
}
/// What the signs after `%` stand for.
fn decoded(text: &str) -> Result<String> {
    let mut out = Vec::new();
    let mut rest = text.as_bytes();
    while let [first, more @ ..] = rest {
        let (byte, more) = match (first, more) {
            (b'%', [a, b, more @ ..]) => {
                let digit = |c: &u8| char::from(*c).to_digit(16).ok_or(Wrong);
                ((digit(a)? * 16 + digit(b)?) as u8, more)
            }
            (b'%', _) => return Err(Wrong),
            _ => (*first, more),
        };
        out.push(byte);
        rest = more;
    }
    Ok(String::from_utf8(out)?)
}
/// The text or the elements below one, by their name.
fn parts(all: &parse::Elements, of: &parse::Element, wanted: &[&str]) -> Value {
    let own = all.children(of).filter(|c| wanted.contains(&&*c.name));
    object(own.map(|c| (c.name.clone(), c.text.clone().into())))
}
/// The tables, views and indexes of a database. It is read into memory, so nothing can change it.
fn sqlite(bytes: Vec<u8>) -> Result<Value> {
    let mut bytes = bytes;
    ensure(bytes.starts_with(b"SQLite format 3\0") && bytes.len() >= 100)?;
    // Only a database that is kept in one file can be opened like this.
    for at in [18, 19] {
        bytes[at] = bytes[at].min(1);
    }
    let mut db = rusqlite::Connection::open_in_memory()?;
    db.deserialize_read_exact("main", &*bytes, bytes.len(), true)?;
    db.execute_batch("PRAGMA trusted_schema=OFF;PRAGMA query_only=ON")?;
    let mut ask = db.prepare(
        "SELECT type,name,tbl_name FROM sqlite_schema WHERE type IN ('table','index','view') ORDER BY type,name LIMIT 250",
    )?;
    let one = |r: &rusqlite::Row| {
        let text = |i| r.get::<_, Option<String>>(i);
        Ok(json!({ "type": text(0)?, "name": text(1)?, "tbl_name": text(2)? }))
    };
    let rows: rusqlite::Result<Vec<Value>> = ask.query_map([], one)?.collect();
    Ok(Value::Array(rows?))
}
/// The smallest box around all points of a map.
fn bounds(data: &Value) -> Result<Value> {
    fn visit(v: Option<&Value>, points: &mut usize, all: &mut [f64; 4]) {
        match v {
            Some(Value::Array(list)) => {
                let at = |i: usize| list.get(i).and_then(Value::as_f64);
                if let (Some(x), Some(y)) = (at(0), at(1)) {
                    *points += 1;
                    *all = [all[0].min(x), all[1].min(y), all[2].max(x), all[3].max(y)];
                } else {
                    list.iter().for_each(|v| visit(Some(v), points, all));
                }
            }
            Some(Value::Object(_)) => {
                let names = ["features", "geometry", "geometries", "coordinates"];
                visit(names.iter().find_map(|k| or(maybe(v, k), None)), points, all);
            }
            _ => {}
        }
    }
    let (mut points, mut all) =
        (0, [f64::INFINITY, f64::INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY]);
    visit(Some(data), &mut points, &mut all);
    ensure(points > 0)?;
    Ok(json!({ "points": points, "bbox": all.map(number) }))
}
fn wasm(bytes: &[u8]) -> Result<Value> {
    use wasmparser::{ExternalKind as Kind, Payload, TypeRef};
    wasmparser::Validator::new().validate_all(bytes)?;
    let (mut imports, mut exports) = (vec![], vec![]);
    for part in wasmparser::Parser::new(0).parse_all(bytes) {
        match part? {
            Payload::Version { encoding, .. } => {
                ensure(encoding == wasmparser::Encoding::Module)?;
            }
            Payload::ImportSection(all) => {
                for i in all.into_imports() {
                    let i = i?;
                    let kind = match i.ty {
                        TypeRef::Table(_) => "table",
                        TypeRef::Memory(_) => "memory",
                        TypeRef::Global(_) => "global",
                        TypeRef::Tag(_) => "tag",
                        _ => "function",
                    };
                    imports.push(json!({ "module": i.module, "name": i.name, "kind": kind }));
                }
            }
            Payload::ExportSection(all) => {
                for e in all {
                    let e = e?;
                    let kind = match e.kind {
                        Kind::Table => "table",
                        Kind::Memory => "memory",
                        Kind::Global => "global",
                        Kind::Tag => "tag",
                        _ => "function",
                    };
                    exports.push(json!({ "name": e.name, "kind": kind }));
                }
            }
            _ => {}
        }
    }
    Ok(json!({ "imports": imports, "exports": exports }))
}
/// A moment as `new Date` reads it: a day alone means UTC, and a time without a zone is local.
fn moment(text: &str) -> Result<Timestamp> {
    let form = pattern!(
        r"^(\d{4})(?:-(\d\d)(?:-(\d\d))?)?(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d+))?)?\s?(Z|z|[+-]\d\d:?\d\d)?)?$"
    );
    let c = form.captures(js::trim(text)).ok_or(Wrong)?;
    let part = |i: usize, other: i64| c.get(i).map_or(Ok(other), |m| m.as_str().parse());
    let day = civil::Date::new(part(1, 0)? as i16, part(2, 1)? as i8, part(3, 1)? as i8)?;
    let (hour, minute, second) = (part(4, 0)?, part(5, 0)?, part(6, 0)?);
    ensure(minute < 60 && second < 60 && hour <= 24)?;
    ensure(hour < 24 || minute + second == 0)?;
    let part: String = c.get(7).map_or("", |m| m.as_str()).chars().take(3).collect();
    let part: i64 = format!("{part:0<3}").parse()?;
    let after = hour * 3_600_000 + minute * 60_000 + second * 1000 + part;
    let at = day.to_datetime(civil::Time::midnight());
    let at = at.checked_add(jiff::SignedDuration::from_millis(after))?;
    let zone = match c.get(8).map(|m| m.as_str()) {
        Some("Z" | "z") => tz::TimeZone::UTC,
        Some(offset) => fixed(offset)?,
        None if c.get(4).is_none() => tz::TimeZone::UTC,
        None => tz::TimeZone::system(),
    };
    Ok(zone.to_timestamp(at)?)
}
/// `+07:00`, `+0700` or `+07`
fn fixed(text: &str) -> Result<tz::TimeZone> {
    let c = pattern!(r"^([+-])(\d\d)(?::?(\d\d))?$").captures(text).ok_or(Wrong)?;
    let (hours, minutes): (i32, i32) =
        (c[2].parse()?, c.get(3).map_or("0", |m| m.as_str()).parse()?);
    ensure(hours < 24 && minutes < 60)?;
    let all = (hours * 60 + minutes) * if &c[1] == "-" { -60 } else { 60 };
    Ok(tz::TimeZone::fixed(tz::Offset::from_seconds(all)?))
}

pub fn call(repo: &Repo, tool: &str, args: &Map<String, Value>) -> Result<Value> {
    let arg = |key: &str| args.get(key).and_then(Value::as_str).unwrap_or_default();
    let file = arg("path");
    let read = || repo.read(file);
    let json = || js::parse(&repo.read(file)?);
    let xml = || parse::xml(&repo.read(file)?);
    let toml = || parse::toml(&repo.read(file)?);
    let yaml = || parse::yaml(&repo.read(file)?);
    let lines_of = |wanted: &Regex| Ok(shown(&hits(&repo.read(file)?, wanted)));
    let copy = |v: Option<&Value>| v.cloned();
    match tool {
        "find_files" | "search_docs" | "search_code" | "find_todos" | "duplicate_files"
        | "size_by_extension" => Ok(repo.scan(tool, arg("query"))),
        "module_graph" => Ok(graph::modules(repo)),
        "import_cycles" => Ok(graph::cycles(repo)),
        "file_dependents" => graph::dependents(repo, file),
        "symbol_uses" => graph::uses(repo, arg("symbol")),
        "file_outline" => compact::outline(repo, file),
        "read_symbol" => compact::symbol(repo, file, arg("symbol")),
        "token_cost" => Ok(compact::token_cost(repo)),
        "condense_log" => compact::condense(repo, file),
        "search_sections" => knowledge::search(repo, arg("query")),
        "doc_contents" => Ok(knowledge::contents(repo)),
        "read_section" => knowledge::section(repo, file, arg("heading")),
        "git_refs" => repo.git_refs(),
        "list_declarations" => lines_of(pattern!(
            r"^\s*(?:(?:export|declare|public|async|default|pub|abstract)\s+)*(?:class|type|interface|function|const|let|enum|def|fn|func|struct|trait)\s+([\w$]+)"
        )),
        "list_imports" => Ok(json!(unique(graph::imports(&read()?).map(str::to_owned)))),
        "changed_region" => {
            let (left, right) = (repo.read(arg("left"))?, repo.read(arg("right"))?);
            let l: Vec<&str> = left.split('\n').collect();
            let r: Vec<&str> = right.split('\n').collect();
            let start = l.iter().zip(&r).take_while(|(a, b)| a == b).count();
            let most = l.len().min(r.len()) - start;
            let ends = l.iter().rev().zip(r.iter().rev()).take(most);
            let end = ends.take_while(|(a, b)| a == b).count();
            Ok(json!({
                "equal": start == l.len() && l.len() == r.len(),
                "start": start + 1,
                "before": l[start..l.len() - end],
                "after": r[start..r.len() - end],
            }))
        }
        "broken_links" => {
            let text = read()?;
            let from = file.replace('\\', "/");
            let missing = |link: &&str| {
                let to = decoded(link.split('?').next().unwrap_or_default());
                let to = to.map(|to| graph::join(&[graph::folder(&from), &to.replace('\\', "/")]));
                to.and_then(|to| repo.path(&to)).is_err()
            };
            let all = pattern!(r"\]\(([^)#\s]+)").captures_iter(&text);
            let all = all.map(|c| c.get(1).expect("it is always there").as_str());
            let own = all.filter(|l| !pattern!(r"(?i)^(?:/|[a-z]+:)").is_match(l));
            Ok(json!(own.filter(missing).collect::<Vec<_>>()))
        }
        "release_headings" => lines_of(pattern!(r"^#{1,3}\s+(.+)")),
        "skill_inventory" => {
            let own = |f: &String| pattern!(r"(?i)(^|/)SKILL\.md$").is_match(f);
            let one = |f: String| {
                let text = repo.read(&f)?;
                let head = pattern!(r"^---\r?\n([\s\S]*?)\r?\n---").captures(&text);
                let head = head.map(|c| c[1].to_owned()).filter(|h| !h.is_empty());
                let info = head.map(|h| parse::yaml(&h)).transpose()?.unwrap_or_default();
                let about = |key| maybe(info.first(), key).cloned();
                let (name, description) = (about("name"), about("description"));
                Ok(row([("file", Some(f.into())), ("name", name), ("description", description)]))
            };
            repo.files().into_iter().filter(own).take(100).map(one).collect()
        }
        "notebook_cells" => {
            let d = json()?;
            let language = maybe(maybe(get(Some(&d), "metadata")?, "language_info"), "name");
            let word = |v: &Value| if v.is_null() { String::new() } else { name(Some(v)) };
            let cell = |c: &Value| {
                let c = Some(c);
                let text = match get(c, "source")? {
                    None => String::new(),
                    Some(Value::Array(all)) => all.iter().map(word).collect(),
                    Some(v) => word(v),
                };
                Ok(row([
                    ("kind", copy(maybe(c, "cell_type"))),
                    ("execution", copy(maybe(c, "execution_count"))),
                    ("preview", Some(js::cut(&text, 100).into())),
                ]))
            };
            let cells: Result<Value> = list(get(Some(&d), "cells")?)?.iter().map(cell).collect();
            Ok(row([("language", copy(language)), ("cells", Some(cells?))]))
        }
        "archive_entries" | "epub_chapters" | "docx_text" | "xlsx_rows" | "pptx_slides" => {
            parse::archive(repo, tool, file)
        }
        "sqlite_schema" => sqlite(repo.bytes(file, LARGE)?),
        "csv_profile" => {
            let all = parse::csv(&read()?)?;
            let (heads, rows) = all.split_first().ok_or(Wrong)?;
            let empty = |i: usize| rows.iter().filter(|r| js::trim(&r[i]).is_empty()).count();
            let columns = heads.iter().enumerate();
            let columns: Value =
                columns.map(|(i, name)| json!({ "name": name, "empty": empty(i) })).collect();
            Ok(json!({ "rows": rows.len(), "columns": columns }))
        }
        "json_value" => {
            let mut v = json()?;
            for part in arg("pointer").strip_prefix('/').ok_or(Wrong)?.split('/') {
                let key = part.replace("~1", "/").replace("~0", "~");
                let size = match &v {
                    Value::Array(list) => Some(list.len()),
                    Value::String(s) => Some(js::length(s)),
                    _ => None,
                };
                v = match (size, &v) {
                    (Some(size), _) if key == "length" => size.into(),
                    (_, Value::String(s)) => {
                        let at = keys(Some(&v)).iter().position(|k| *k == key).ok_or(Wrong)?;
                        let unit = s.encode_utf16().nth(at).ok_or(Wrong)?;
                        String::from_utf16_lossy(&[unit]).into()
                    }
                    _ => get(Some(&v), &key)?.ok_or(Wrong)?.clone(),
                };
            }
            Ok(v)
        }
        "jsonl_fields" => {
            let text = read()?;
            let rows = lines(&text).filter(|l| !js::trim(l).is_empty()).map(js::parse);
            let rows = rows.collect::<Result<Vec<Value>>>()?;
            let all = rows.iter().flat_map(|r| keys(Some(r)));
            Ok(json!({ "records": rows.len(), "fields": count(all) }))
        }
        "yaml_structure" => yaml()?.iter().map(|v| Ok(json!(all_fields(v)?))).collect(),
        "toml_sections" => Ok(json!(all_fields(&toml()?)?)),
        "xml_elements" => Ok(count(xml()?.0.into_iter().map(|x| x.name))),
        "patch_stats" => {
            let text = read()?;
            let mut rows: Vec<(&str, usize, usize)> = vec![];
            for line in text.split('\n') {
                if let Some(file) = line.strip_prefix("+++ ") {
                    rows.push((file.split('\t').next().unwrap_or_default(), 0, 0));
                } else if let Some(row) = rows.last_mut().filter(|_| !line.starts_with("--- ")) {
                    row.1 += usize::from(line.starts_with('+'));
                    row.2 += usize::from(line.starts_with('-'));
                }
            }
            let one = |r: &(&str, usize, usize)| json!({ "file": r.0, "add": r.1, "remove": r.2 });
            Ok(rows.iter().map(one).collect())
        }
        "docker_stages" => lines_of(pattern!(r"(?i)^\s*((?:FROM|EXPOSE)\s+.+)")),
        "compose_services" => {
            let all = yaml()?;
            let one = |(name, v): (String, &Value)| {
                let v = Some(v);
                let needs = match get(v, "depends_on")? {
                    Some(list @ Value::Array(_)) => list.clone(),
                    v => json!(keys(v)),
                };
                Ok(row([
                    ("name", Some(name.into())),
                    ("image", copy(maybe(v, "image"))),
                    ("ports", copy(maybe(v, "ports"))),
                    ("depends", Some(needs)),
                ]))
            };
            entries(get(all.first(), "services")?)?.into_iter().map(one).collect()
        }
        "k8s_resources" => {
            let one = |x: &Value| {
                let (about, spec) = (maybe(Some(x), "metadata"), maybe(Some(x), "spec"));
                row([
                    ("kind", copy(maybe(Some(x), "kind"))),
                    ("name", copy(maybe(about, "name"))),
                    ("namespace", copy(maybe(about, "namespace"))),
                    ("replicas", copy(maybe(spec, "replicas"))),
                ])
            };
            Ok(yaml()?.iter().filter(|x| truthy(Some(x))).map(one).collect())
        }
        "workflow_jobs" => {
            let one = |f: String| {
                let all = parse::yaml(&repo.read(&f)?)?;
                let jobs = or(get(all.first(), "jobs")?, None);
                let jobs = jobs.map_or(Ok(vec![]), |v| entries(Some(v)))?;
                let job = |(job, v): (String, &Value)| {
                    row([("job", Some(job.into())), ("needs", copy(maybe(Some(v), "needs")))])
                };
                let jobs: Value = jobs.into_iter().map(job).collect();
                Ok(json!({ "file": f, "jobs": jobs }))
            };
            let all = repo.files_in(".github/workflows").into_iter();
            all.filter(|f| pattern!(r"\.ya?ml$").is_match(f)).take(50).map(one).collect()
        }
        "make_targets" => {
            let text = read()?;
            let form = pattern!(r"^([A-Za-z0-9%_./-]+(?: +[\w./%-]+)*\s*:)([^;#]*)");
            let all = lines(&text).enumerate().filter_map(|(i, line)| {
                let c = form.captures(line).filter(|c| !c[2].starts_with('='))?;
                Some((i + 1, format!("{}{}", &c[1], &c[2])))
            });
            Ok(shown(&all.collect::<Vec<_>>()))
        }
        "terraform_blocks" => lines_of(pattern!(
            r#"^\s*((?:resource|data|variable|module|output|provider)\s+"[^"]+"(?:\s+"[^"]+")?)"#
        )),
        "api_routes" => {
            let all = yaml()?;
            let mut out = vec![];
            for (path, own) in entries(get(all.first(), "paths")?)? {
                let verb = pattern!("^(get|post|put|delete|patch|head|options|trace)$");
                for m in keys(Some(own)).iter().filter(|m| verb.is_match(m)) {
                    out.push(row([
                        ("path", Some(json!(path))),
                        ("method", Some(m.to_uppercase().into())),
                        ("operationId", copy(maybe(maybe(Some(own), m), "operationId"))),
                    ]));
                }
            }
            Ok(Value::Array(out))
        }
        "graphql_types" => lines_of(pattern!(
            r"^\s*((?:type|input|enum|union|scalar|directive|interface)\s+@?\w+)"
        )),
        "proto_methods" => lines_of(pattern!(r"^\s*((?:message|service|enum)\s+\w+|rpc\s+[^;{]+)")),
        "collection_requests" => {
            fn requests(v: Option<&Value>, folder: &[Value], out: &mut Vec<Value>) -> Result<()> {
                for x in list(v)? {
                    let x = Some(x);
                    let (inner, name) = (get(x, "item")?, maybe(x, "name").cloned());
                    if truthy(inner) {
                        let deeper = [folder, &[name.unwrap_or_default()]].concat();
                        requests(inner, &deeper, out)?;
                        continue;
                    }
                    out.push(row([
                        ("folder", Some(json!(folder))),
                        ("name", name),
                        ("method", maybe(maybe(x, "request"), "method").cloned()),
                    ]));
                }
                Ok(())
            }
            let mut out = vec![];
            requests(get(Some(&json()?), "item")?, &[], &mut out)?;
            Ok(Value::Array(out))
        }
        "har_stats" => {
            let d = json()?;
            let all = list(get(get(Some(&d), "log")?, "entries")?)?;
            let mut times = vec![];
            let mut status = vec![];
            for x in all {
                // What is null counts as no time at all, but it does count.
                let time = get(Some(x), "time")?;
                let n = time.and_then(|t| if t.is_null() { Some(0.0) } else { t.as_f64() });
                times.extend(n.filter(|n| *n >= 0.0).map(|n| (n, time)));
                status.push(name(get(get(Some(x), "response")?, "status")?));
            }
            times.sort_by(|a, b| a.0.total_cmp(&b.0));
            let at = (times.len() as f64 * 0.95).ceil() as usize;
            let p95 = at.checked_sub(1).and_then(|i| copy(times[i].1));
            Ok(row([
                ("requests", Some(all.len().into())),
                ("status", Some(count(status))),
                ("p95ms", p95),
            ]))
        }
        "ddl_objects" => lines_of(pattern!(
            r"(?i)^\s*CREATE\s+(?:UNIQUE\s+)?((?:TABLE|VIEW|INDEX)\s+(?:IF NOT EXISTS\s+)?[^\s(;]+)"
        )),
        "prisma_models" => lines_of(pattern!(r"^\s*((?:model|enum|datasource|type)\s+\w+)")),
        "migration_order" => {
            let own = |f: &String| {
                pattern!(r"(?i)(^|/)migrations?/").is_match(f)
                    && pattern!(r"\.(sql|rb|ts|py|js)$").is_match(f)
            };
            let mut order: Vec<String> = repo.files().into_iter().filter(own).collect();
            order.sort_by(|a, b| js::order(a, b));
            let version =
                |f: &String| Some(pattern!(r"(?i)(?:^|/)V?(\d+)").captures(f)?[1].to_owned());
            let versions = count(order.iter().filter_map(version));
            let twice = |k: &String| maybe(Some(&versions), k).and_then(Value::as_u64) > Some(1);
            let double: Vec<String> = keys(Some(&versions)).into_iter().filter(twice).collect();
            Ok(json!({ "order": order, "duplicates": double }))
        }
        "html_outline" => Ok(parse::outline(&read()?)),
        "css_variables" => {
            let css = read()?;
            let all = |form: &Regex| unique(form.captures_iter(&css).map(|c| c[1].to_owned()));
            let defined = all(pattern!(r"(--[\w-]+)\s*:"));
            let mut missing = all(pattern!(r"var\(\s*(--[\w-]+)"));
            missing.retain(|k| !defined.contains(k));
            Ok(json!({ "defined": defined, "missing": missing }))
        }
        "locale_gaps" => {
            let names = |key: &str| -> Result<Vec<String>> {
                Ok(unique(all_fields(&js::parse(&repo.read(arg(key))?)?)?))
            };
            let (left, right) = (names("left")?, names("right")?);
            let without = |a: &[String], b: &[String]| {
                let b: HashSet<&String> = b.iter().collect();
                json!(a.iter().filter(|k| !b.contains(k)).collect::<Vec<_>>())
            };
            Ok(json!({
                "missingLeft": without(&right, &left),
                "missingRight": without(&left, &right),
            }))
        }
        "svg_metrics" => {
            let all = xml()?;
            let svg = all.named("svg").next().ok_or(Wrong)?;
            Ok(row([
                ("width", svg.attr("width")),
                ("height", svg.attr("height")),
                ("viewBox", svg.attr("viewBox")),
                ("paths", Some(all.named("path").count().into())),
            ]))
        }
        "png_dimensions" => {
            let b = repo.bytes(file, LARGE)?;
            ensure(b.starts_with(b"\x89PNG\r\n\x1a\n") && b.get(12..16) == Some(b"IHDR"))?;
            let size = |at: usize| -> Result<u32> {
                Ok(u32::from_be_bytes(b.get(at..at + 4).ok_or(Wrong)?.try_into()?))
            };
            Ok(row([
                ("width", Some(size(16)?.into())),
                ("height", Some(size(20)?.into())),
                ("bitDepth", b.get(24).map(|n| json!(n))),
            ]))
        }
        "sitemap_paths" => {
            let one = |x: &parse::Element| -> Result<Value> {
                Ok(url::Url::parse(js::trim(&x.text))?.path().into())
            };
            xml()?.named("loc").map(one).collect()
        }
        "pwa_manifest" => {
            let d = json()?;
            let own = |key| get(Some(&d), key);
            let size = |i: &Value| -> Result<Value> {
                Ok(get(Some(i), "sizes")?.cloned().unwrap_or_default())
            };
            let icons = or(own("icons")?, None);
            let icons = icons.map(|all| list(Some(all))?.iter().map(size).collect());
            Ok(row([
                ("name", copy(own("name")?)),
                ("short_name", copy(own("short_name")?)),
                ("display", copy(own("display")?)),
                ("icons", icons.transpose()?),
            ]))
        }
        "design_tokens" => {
            fn walk(v: &Value, name: &str, kind: &Value, out: &mut Vec<(String, Value)>) {
                let v = Some(v);
                let own = maybe(v, "$type");
                if maybe(v, "$value").or(maybe(v, "value")).is_some() {
                    let kind = or(own, or(maybe(v, "type"), Some(kind))).cloned();
                    let kind = kind.unwrap_or_default();
                    let row = json!({ "name": name, "type": kind });
                    return out.push((js::name(Some(&kind)), row));
                }
                let kind = or(own, Some(kind)).cloned().unwrap_or_default();
                if let Some(Value::Object(_) | Value::Array(_)) = v {
                    for k in keys(v) {
                        let own = maybe(v, &k).unwrap_or(&Value::Null);
                        let name = if name.is_empty() { k } else { format!("{name}.{k}") };
                        walk(own, &name, &kind, out);
                    }
                }
            }
            let mut out = vec![];
            walk(&json()?, "", &"unknown".into(), &mut out);
            Ok(group(out))
        }
        "test_inventory" => {
            let form = pattern!(
                r"(?:\.(?:spec|test)\.[jt]sx?$|(?:^|/)test_[^/]+\.py$|_test\.(?:py|go)$|Test\.java$)"
            );
            let own = repo.files().into_iter().filter(|f| form.is_match(f));
            Ok(group(own.map(|f| (graph::folder(&f).to_owned(), f.into()))))
        }
        "line_coverage" => {
            let text = read()?;
            let one = |part: &str| {
                let first = |form: &Regex| {
                    js::rows(part).find_map(|l| Some(form.captures(l)?[1].to_owned()))
                };
                let n = |s: String| js::to_number(&s).unwrap_or(f64::NAN);
                let runs = js::rows(part)
                    .filter_map(|l| Some(n(pattern!(r"^DA:\d+,(\d+)").captures(l)?[1].to_owned())));
                let runs: Vec<f64> = runs.collect();
                let ran = || runs.iter().filter(|n| **n > 0.0).count() as f64;
                let total = first(pattern!(r"^LF:(\d+)")).map_or(runs.len() as f64, n);
                let hit = first(pattern!(r"^LH:(\d+)")).map_or_else(ran, n);
                let percent = if total > 0.0 { number(100.0 * hit / total) } else { Value::Null };
                row([
                    ("file", first(pattern!(r"^SF:(.+)")).map(Value::from)),
                    ("total", Some(number(total))),
                    ("hit", Some(number(hit))),
                    ("percent", Some(percent)),
                ])
            };
            Ok(text.split("end_of_record").filter(|p| p.contains("SF:")).map(one).collect())
        }
        "junit_results" => {
            let all = xml()?;
            let mut issues = vec![];
            for case in all.named("testcase") {
                let bad = |c: &&parse::Element| ["failure", "error", "skipped"].contains(&&*c.name);
                for c in all.children(case).filter(bad) {
                    let state = Some(c.name.clone().into());
                    issues.push(row([("name", case.attr("name")), ("state", state)]));
                }
            }
            Ok(json!({ "tests": all.named("testcase").count(), "issues": issues }))
        }
        "log_levels" => {
            let found = hits(&read()?, pattern!(r"(?i)\b(FATAL|ERROR|WARN(?:ING)?)\b"));
            let levels = count(found.iter().map(|f| f.1.to_uppercase()));
            Ok(json!({ "levels": levels, "lines": shown(&found[..found.len().min(100)]) }))
        }
        "slow_events" => {
            let d = json()?;
            let mut rows = vec![];
            for x in list(or(get(Some(&d), "traceEvents")?, Some(&d)))? {
                if let Some(n) = get(Some(x), "dur")?.and_then(Value::as_f64) {
                    rows.push((n, copy(maybe(Some(x), "name"))));
                }
            }
            rows.sort_by(|a, b| b.0.total_cmp(&a.0));
            let one = |(n, name)| row([("name", name), ("ms", Some(number(n / 1000.0)))]);
            Ok(rows.into_iter().take(20).map(one).collect())
        }
        "benchmark_times" => {
            let one = |x: &Value| {
                let stats = get(Some(x), "stats")?;
                Ok(row([
                    ("name", copy(maybe(Some(x), "name"))),
                    ("mean", copy(get(stats, "mean")?)),
                    ("median", copy(get(stats, "median")?)),
                ]))
            };
            list(get(Some(&json()?), "benchmarks")?)?.iter().map(one).collect()
        }
        "snapshot_names" => lines_of(pattern!(r#"^exports\[[`'"]([^`'"]+)"#)),
        "ts_options" => {
            let d = parse::config(&read()?);
            let own = get(d.as_ref(), "compilerOptions")?;
            Ok(row([
                ("extends", copy(maybe(d.as_ref(), "extends"))),
                ("strict", copy(maybe(own, "strict"))),
                ("target", copy(maybe(own, "target"))),
                ("module", copy(maybe(own, "module"))),
            ]))
        }
        "inspect_package" => {
            let d = js::parse(&repo.read("package.json")?)?;
            let own = |key| Ok::<_, Wrong>(keys(get(Some(&d), key)?));
            Ok(json!({
                "scripts": own("scripts")?,
                "dependencies": own("dependencies")?,
                "devDependencies": own("devDependencies")?,
            }))
        }
        "npm_versions" => {
            let lock = json()?;
            let all = or(get(Some(&lock), "packages")?, maybe(Some(&lock), "dependencies"));
            let mut found: Vec<(String, Vec<&Value>)> = vec![];
            for (key, v) in entries(all)? {
                if key.is_empty() {
                    continue;
                }
                let Some(version) = get(Some(v), "version")?.filter(|v| truthy(Some(v))) else {
                    continue;
                };
                let name = key.rsplit("node_modules/").next().unwrap_or_default();
                let at = found.iter().position(|f| f.0 == name).unwrap_or_else(|| {
                    found.push((name.to_owned(), vec![]));
                    found.len() - 1
                });
                if !found[at].1.contains(&version) {
                    found[at].1.push(version);
                }
            }
            let one = |(name, all): &(String, Vec<&Value>)| json!({ "name": name, "versions": all, "multiple": all.len() > 1 });
            Ok(found.iter().map(one).collect())
        }
        "python_dependencies" => {
            let d = toml()?;
            let own = or(maybe(maybe(Some(&d), "project"), "dependencies"), None);
            let own = own.map_or(Ok(vec![]), |v| list(Some(v)).cloned())?;
            let name = |x: &Value| -> Result<Value> {
                let text = x.as_str().ok_or(Wrong)?;
                Ok(pattern!(r"[\s@;~<>=!]").split(text).next().unwrap_or_default().into())
            };
            let project: Result<Value> = own.iter().map(name).collect();
            let poetry = maybe(maybe(maybe(Some(&d), "tool"), "poetry"), "dependencies");
            Ok(json!({ "project": project?, "poetry": keys(poetry) }))
        }
        "cargo_crates" => {
            let d = toml()?;
            let own = |key| keys(maybe(Some(&d), key));
            Ok(json!({
                "dependencies": own("dependencies"),
                "dev": own("dev-dependencies"),
                "features": own("features"),
            }))
        }
        "go_modules" => lines_of(pattern!(
            r"^\s*(?:(?:module|require)\s+)?([\w./-]+(?:\s+v[\w.+-]+)?)\s*(?://.*)?$"
        )),
        "maven_artifacts" => {
            let all = xml()?;
            let wanted = ["groupId", "artifactId", "version"];
            Ok(all.named("dependency").map(|x| parts(&all, x, &wanted)).collect())
        }
        "nuget_packages" => {
            let all = xml()?;
            let one = |x: &parse::Element| {
                let inner = || all.children(x).find(|c| c.name == "Version");
                let version = x.attr("Version").or_else(|| Some(inner()?.text.clone().into()));
                row([("name", x.attr("Include")), ("version", version)])
            };
            Ok(all.named("PackageReference").map(one).collect())
        }
        "composer_packages" => {
            let d = json()?;
            let own = |key| Ok::<_, Wrong>(keys(get(Some(&d), key)?));
            Ok(json!({ "dependencies": own("require")?, "dev": own("require-dev")? }))
        }
        "gem_names" => lines_of(pattern!(r#"^\s*gem\s*[(]?\s*['"]([^'"]+)"#)),
        "swift_packages" => {
            let d = json()?;
            let pins = match or(get(Some(&d), "pins")?, None) {
                None => get(maybe(Some(&d), "object"), "pins")?,
                own => own,
            };
            let one = |x: &Value| {
                let name = or(get(Some(x), "identity")?, maybe(Some(x), "package"));
                let version = get(maybe(Some(x), "state"), "version")?;
                Ok(row([("name", copy(name)), ("version", copy(version))]))
            };
            list(pins)?.iter().map(one).collect()
        }
        "dart_packages" => {
            let all = yaml()?;
            let own = |key| Ok::<_, Wrong>(keys(get(all.first(), key)?));
            Ok(json!({ "dependencies": own("dependencies")?, "dev": own("dev_dependencies")? }))
        }
        "gradle_deps" => lines_of(pattern!(
            r#"(?:implementation|api|testImplementation|runtimeOnly)\s*\(?['"]([\w.-]+:[\w.-]+:[\w.+-]+)"#
        )),
        "convert_time" => {
            let at = moment(arg("iso"))?;
            let zone = arg("zone");
            let zone =
                if zone.starts_with(['+', '-']) { fixed(zone)? } else { tz::TimeZone::get(zone)? };
            Ok(zone.to_datetime(at).strftime("%Y-%m-%d %H:%M:%S").to_string().into())
        }
        "convert_bytes" => {
            let n = js::to_number(arg("bytes")).ok_or(Wrong)?;
            ensure(n.is_finite() && n >= 0.0)?;
            let of = |power: i32| number(n / 1024f64.powi(power));
            Ok(json!({ "KiB": of(1), "MiB": of(2), "GiB": of(3) }))
        }
        "calculate" => calculate::result(arg("expression")).map(number),
        "count_words" => {
            let text = arg("text");
            Ok(json!({
                "words": text.split(js::is_space).filter(|w| !w.is_empty()).count(),
                "characters": text.chars().count(),
                "lines": text.split('\n').count(),
            }))
        }
        "color_contrast" => {
            let hex = arg("hex");
            ensure(pattern!("(?i)^#[a-f0-9]{6}$").is_match(hex))?;
            let part = |i: usize| u8::from_str_radix(&hex[i..i + 2], 16);
            let rgb = [part(1)?, part(3)?, part(5)?];
            let light = |n: u8| {
                let n = f64::from(n) / 255.0;
                if n <= 0.04045 {
                    n / 12.92
                } else {
                    calculate::power((n + 0.055) / 1.055, 2.4)
                }
            };
            let all = rgb.iter().zip([0.2126, 0.7152, 0.0722]);
            let all = all.fold(0.0, |sum, (n, part)| sum + light(*n) * part);
            let (white, black) = (1.05 / (all + 0.05), (all + 0.05) / 0.05);
            Ok(json!({ "rgb": rgb, "white": number(white), "black": number(black) }))
        }
        "url_parts" => {
            let url = url::Url::parse(arg("url"))?;
            let names: Vec<String> = url.query_pairs().map(|(k, _)| k.into_owned()).collect();
            Ok(json!({ "host": url::quirks::host(&url), "path": url.path(), "parameters": names }))
        }
        "new_uuid" => Ok(uuid::Uuid::new_v4().to_string().into()),
        "geo_bounds" => bounds(&json()?),
        "feed_items" => {
            let all = xml()?;
            let own = all.0.iter().filter(|x| x.name == "item" || x.name == "entry");
            let wanted = ["title", "pubDate", "published", "updated"];
            Ok(own.map(|x| parts(&all, x, &wanted)).collect())
        }
        "calendar_events" => {
            let text = read()?;
            let text = pattern!(r"\r?\n[ \t]").replace_all(&text, "");
            let form = pattern!(r"^(SUMMARY|DTSTART|DTEND)(?:;[^:\r\n]*)?:(.*)$");
            let one = |event: &str| {
                let own = event.split("END:VEVENT").next().unwrap_or_default();
                let rows = js::rows(own).filter_map(|l| form.captures(l));
                object(rows.map(|c| (c[1].to_owned(), c[2].into())))
            };
            Ok(text.split("BEGIN:VEVENT").skip(1).map(one).collect())
        }
        "wasm_interface" => wasm(&repo.bytes(file, LARGE)?),
        _ => Err(Wrong),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tests::Desk;
    fn ask(d: &Desk, tool: &str, args: Value) -> Result<Value> {
        call(&d.repo, tool, args.as_object().unwrap())
    }
    /// The answer of a tool about one file with this text.
    fn about(tool: &str, text: &str) -> Result<Value> {
        ask(&Desk::new(tool, &[("file.x", text)]), tool, json!({ "path": "file.x" }))
    }
    fn is(tool: &str, text: &str, answer: Value) {
        assert_eq!(about(tool, text).map(|v| js::text(&v)), Ok(js::text(&answer)), "{tool}");
    }
    fn wrong(tool: &str, texts: &[&str]) {
        for text in texts {
            assert!(about(tool, text).is_err(), "{tool}: {text}");
        }
    }
    fn say(tool: &str, args: Value) -> Result<Value> {
        ask(&Desk::new(&format!("say-{tool}"), &[]), tool, args)
    }
    fn line(line: usize, value: &str) -> Value {
        json!({ "line": line, "value": value })
    }
    #[test]
    fn lines_of_many_kinds_of_files() {
        is(
            "list_declarations",
            "export async function run() {}\n  let a = 1\ncall()",
            json!([line(1, "run"), line(2, "a")]),
        );
        is("list_imports", "import a from 'x'\nimport('y')\nrequire(\"x\")", json!(["x", "y"]));
        is(
            "release_headings",
            "# One\ntext\n#### Four\n### Three ",
            json!([line(1, "One"), line(4, "Three ")]),
        );
        is(
            "docker_stages",
            "from a AS b\nRUN x\nEXPOSE 80",
            json!([line(1, "from a AS b"), line(3, "EXPOSE 80")]),
        );
        is(
            "make_targets",
            "all: a b # x\nA := 1\n.PHONY: all; x\nx y : z\n\tcc",
            json!([line(1, "all: a b "), line(3, ".PHONY: all"), line(4, "x y : z")]),
        );
        is(
            "terraform_blocks",
            "resource \"a\" \"b\" {\nvariable \"c\" {}\nlocals {",
            json!([line(1, "resource \"a\" \"b\""), line(2, "variable \"c\"")]),
        );
        is(
            "graphql_types",
            "type A {\n  directive @b on X",
            json!([line(1, "type A"), line(2, "directive @b")]),
        );
        is(
            "proto_methods",
            "service A {\n  rpc Get (B) returns (C);",
            json!([line(1, "service A"), line(2, "rpc Get (B) returns (C)")]),
        );
        is(
            "ddl_objects",
            "create unique index if not exists a on b(c);\nCREATE TABLE x(",
            json!([line(1, "index if not exists a"), line(2, "TABLE x")]),
        );
        is("prisma_models", "model A {\n generator b", json!([line(1, "model A")]));
        is(
            "snapshot_names",
            "exports[`a 1`] = 1\nexports['b']",
            json!([line(1, "a 1"), line(2, "b")]),
        );
        is(
            "go_modules",
            "module a/b\nrequire (\n\tx.org/y v1.2.0-rc+1 // indirect\n)",
            json!([line(1, "a/b"), line(3, "x.org/y v1.2.0-rc+1")]),
        );
        is("gem_names", "gem 'a', '1'\n gem(\"b\")", json!([line(1, "a"), line(2, "b")]));
        is("gradle_deps", "  implementation(\"a.b:c:1\")\n api 'd:e'", json!([line(1, "a.b:c:1")]));
        is(
            "log_levels",
            "error a\nok\nWARNING b\nWarn c",
            json!({
                "levels": { "ERROR": 1, "WARNING": 1, "WARN": 1 },
                "lines": [line(1, "error"), line(3, "WARNING"), line(4, "Warn")],
            }),
        );
    }
    #[test]
    fn data_of_many_kinds_of_files() {
        is(
            "csv_profile",
            "a,b\n1,\n2,x\n",
            json!({ "rows": 2, "columns": [{ "name": "a", "empty": 0 }, { "name": "b", "empty": 1 }] }),
        );
        is(
            "jsonl_fields",
            "{\"b\":1}\r\n\n{\"b\":2,\"1\":0}\n",
            json!({ "records": 2, "fields": { "1": 1, "b": 2 } }),
        );
        is("yaml_structure", "a: {b: 1, c: [1]}\n---\n- x\n", json!([["a.b", "a.c"], ["0"]]));
        is("toml_sections", "a = 1\n[b]\nc = {d = 1}\nday = 2026-01-02\n", json!(["a", "b.c.d"]));
        is("xml_elements", "<a><b/><x:b/></a>", json!({ "a": 1, "b": 2 }));
        is(
            "patch_stats",
            "--- a\n+++ b/x\tnow\n@@\n+1\n+2\n-3\n--- c\n+++ d\n+",
            json!([{ "file": "b/x", "add": 2, "remove": 1 }, { "file": "d", "add": 1, "remove": 0 }]),
        );
        is(
            "har_stats",
            r#"{"log":{"entries":[{"time":30,"response":{"status":200}},{"time":-1,"response":{"status":404}},{"time":10.5,"response":{"status":200}}]}}"#,
            json!({ "requests": 3, "status": { "200": 2, "404": 1 }, "p95ms": 30 }),
        );
        is("har_stats", r#"{"log":{"entries":[]}}"#, json!({ "requests": 0, "status": {} }));
        is(
            "html_outline",
            "<h1>A</h1>",
            json!({ "headings": [{ "tag": "h1", "text": "A" }], "missingAlt": [] }),
        );
        is(
            "css_variables",
            ":root{--a: 1;--a:2} b{color:var( --b);x:var(--a)}",
            json!({ "defined": ["--a"], "missing": ["--b"] }),
        );
        is(
            "svg_metrics",
            "<svg width='5'><g><path/><path/></g></svg>",
            json!({ "width": "5", "paths": 2 }),
        );
        is("sitemap_paths", "<u><loc> https://a.org/x y?z </loc></u>", json!(["/x%20y"]));
        is("line_coverage", "SF:a.ts\r\nDA:1,2\r\nDA:2,0\r\nDA:3,1\r\nend_of_record\nSF:b\nLF:0\nLH:0\nend_of_record", json!([
            { "file": "a.ts", "total": 3, "hit": 2, "percent": 66.66666666666667 },
            { "file": "b", "total": 0, "hit": 0, "percent": null },
        ]));
        is(
            "junit_results",
            "<s><testcase name='a'/><testcase name='b'><skipped/><error/></testcase></s>",
            json!({ "tests": 2, "issues": [{ "name": "b", "state": "skipped" }, { "name": "b", "state": "error" }] }),
        );
        is(
            "slow_events",
            r#"[{"name":"a","dur":1},{"name":"b"},{"name":"c","dur":2500}]"#,
            json!([{ "name": "c", "ms": 2.5 }, { "name": "a", "ms": 0.001 }]),
        );
        is(
            "benchmark_times",
            r#"{"benchmarks":[{"name":"a","stats":{"mean":1.0}}]}"#,
            json!([{ "name": "a", "mean": 1 }]),
        );
        is(
            "geo_bounds",
            r#"{"features":[{"geometry":null},{"geometry":{"coordinates":[[1,2],[-3.5,4]]}}]}"#,
            json!({ "points": 2, "bbox": [-3.5, 2, 1, 4] }),
        );
        is(
            "feed_items",
            "<rss><title>no</title><item><title>a</title><pubDate>x</pubDate><b/></item></rss>",
            json!([{ "title": "a", "pubDate": "x" }]),
        );
        is("calendar_events", "BEGIN:VEVENT\r\nSUMMARY;LANGUAGE=en:Long\r\n er\r\nDTSTART:2026\r\nEND:VEVENT\r\nSUMMARY:no", json!([{ "SUMMARY": "Longer", "DTSTART": "2026" }]));
        wrong("geo_bounds", &["{}", "[]"]);
        wrong("svg_metrics", &["<a/>", "x"]);
        wrong("sitemap_paths", &["<loc>x</loc>"]);
        wrong("benchmark_times", &["{}", "[]", r#"{"benchmarks":[{}]}"#]);
        wrong("csv_profile", &["", "a,b\n1"]);
    }
    #[test]
    fn settings_of_services_and_interfaces() {
        is("compose_services", "services:\n  a: {image: x, depends_on: [b]}\n  b: {ports: [80], depends_on: {c: 1}}\n  c: {}\n", json!([
            { "name": "a", "image": "x", "depends": ["b"] }, { "name": "b", "ports": [80], "depends": ["c"] }, { "name": "c", "depends": [] },
        ]));
        is(
            "k8s_resources",
            "kind: Pod\nmetadata: {name: a}\n---\n---\nspec: {replicas: 2}\n",
            json!([{ "kind": "Pod", "name": "a" }, { "replicas": 2 }]),
        );
        is(
            "api_routes",
            "paths:\n  /a:\n    get: {operationId: x}\n    parameters: []\n    post:\n",
            json!([{ "path": "/a", "method": "GET", "operationId": "x" }, { "path": "/a", "method": "POST" }]),
        );
        is(
            "collection_requests",
            r#"{"item":[{"name":"f","item":[{"name":"a","request":{"method":"GET"}}]},{"name":"b"}]}"#,
            json!([{ "folder": ["f"], "name": "a", "method": "GET" }, { "folder": [], "name": "b" }]),
        );
        is(
            "pwa_manifest",
            r#"{"name":"a","icons":[{"sizes":"1x1"},{}]}"#,
            json!({ "name": "a", "icons": ["1x1", null] }),
        );
        is(
            "design_tokens",
            r#"{"a":{"$type":"color","b":{"$value":1},"c":{"value":2,"type":"size"}},"d":{"$value":3}}"#,
            json!({
                "color": [{ "name": "a.b", "type": "color" }], "size": [{ "name": "a.c", "type": "size" }], "unknown": [{ "name": "d", "type": "unknown" }],
            }),
        );
        is(
            "ts_options",
            "{ // x\n\"compilerOptions\": {\"strict\": true,}, \"extends\": \"y\" }",
            json!({ "extends": "y", "strict": true }),
        );
        wrong("compose_services", &["", "a: 1", "services:", "services: {a: }"]);
        wrong("api_routes", &["a: 1"]);
        wrong("collection_requests", &["{}", r#"{"item":[null]}"#]);
    }
    #[test]
    fn packages_of_many_languages() {
        is(
            "npm_versions",
            r#"{"packages":{"":{"version":"0"},"node_modules/a":{"version":"1"},"node_modules/b/node_modules/a":{"version":"2"},"node_modules/c":{}}}"#,
            json!([{ "name": "a", "versions": ["1", "2"], "multiple": true }]),
        );
        is(
            "python_dependencies",
            "[project]\ndependencies = ['a>=1', 'b [x]']\n[tool.poetry.dependencies]\nc = '1'",
            json!({ "project": ["a", "b"], "poetry": ["c"] }),
        );
        is(
            "cargo_crates",
            "[dependencies]\na = '1'\n[features]\nb = []",
            json!({ "dependencies": ["a"], "dev": [], "features": ["b"] }),
        );
        is("maven_artifacts", "<p><dependency><artifactId>a</artifactId><scope>x</scope><version>1</version></dependency></p>", json!([{ "artifactId": "a", "version": "1" }]));
        is("nuget_packages", "<p><PackageReference Include='a' Version='1'/><PackageReference Include='b'><Version>2</Version></PackageReference></p>", json!([{ "name": "a", "version": "1" }, { "name": "b", "version": "2" }]));
        is(
            "composer_packages",
            r#"{"require":{"php":"8"}}"#,
            json!({ "dependencies": ["php"], "dev": [] }),
        );
        is(
            "swift_packages",
            r#"{"object":{"pins":[{"package":"a","state":{"version":null}}]}}"#,
            json!([{ "name": "a", "version": null }]),
        );
        is("dart_packages", "dependencies: {a: any}", json!({ "dependencies": ["a"], "dev": [] }));
        wrong("npm_versions", &["{}", "null"]);
        wrong("python_dependencies", &["[project]\ndependencies = [1]", "x"]);
        let d = Desk::new(
            "package",
            &[("package.json", r#"{"scripts":{"a":"b"},"dependencies":{"c":"1"}}"#)],
        );
        assert_eq!(
            ask(&d, "inspect_package", json!({})),
            Ok(json!({ "scripts": ["a"], "dependencies": ["c"], "devDependencies": [] }))
        );
    }
    #[test]
    fn tools_that_look_at_several_files() {
        let d = Desk::new("several", &[
            ("SKILL.md", "---\nname: a\n---\n"), ("b/skill.md", "no head"), (".github/workflows/x.yml", "jobs: {a: {needs: b}, c: }"),
            ("docs/a.md", "[x](b.md) [y](../SKILL.md?q) [z](%62.md) [n](no.md) [o](https://a.org) [p](%zz) [q](/a)"), ("docs/b.md", ""),
            ("db/migrations/002_a.sql", ""), ("db/migrations/2.sql", ""), ("db/migrations/002_b.sql", ""),
            ("a.test.ts", ""), ("t/test_b.py", ""), ("t/c_test.go", ""), ("en.json", r#"{"a":{"b":1},"c":1}"#), ("vi.json", r#"{"a":{"b":1,"d":1}}"#),
            ("one.txt", "a\nb\nc\nd"), ("two.txt", "a\nx\nd"),
        ]);
        let is = |tool, args, answer| assert_eq!(ask(&d, tool, args), Ok(answer), "{tool}");
        is(
            "skill_inventory",
            json!({}),
            json!([{ "file": "SKILL.md", "name": "a" }, { "file": "b/skill.md" }]),
        );
        is(
            "workflow_jobs",
            json!({}),
            json!([{ "file": ".github/workflows/x.yml", "jobs": [{ "job": "a", "needs": "b" }, { "job": "c" }] }]),
        );
        is("broken_links", json!({ "path": "docs/a.md" }), json!(["no.md", "%zz"]));
        is(
            "migration_order",
            json!({}),
            json!({ "order": ["db/migrations/002_a.sql", "db/migrations/002_b.sql", "db/migrations/2.sql"], "duplicates": ["002"] }),
        );
        is(
            "test_inventory",
            json!({}),
            json!({ ".": ["a.test.ts"], "t": ["t/c_test.go", "t/test_b.py"] }),
        );
        is(
            "locale_gaps",
            json!({ "left": "en.json", "right": "vi.json" }),
            json!({ "missingLeft": ["a.d"], "missingRight": ["c"] }),
        );
        is(
            "changed_region",
            json!({ "left": "one.txt", "right": "two.txt" }),
            json!({ "equal": false, "start": 2, "before": ["b", "c"], "after": ["x"] }),
        );
        is(
            "changed_region",
            json!({ "left": "one.txt", "right": "one.txt" }),
            json!({ "equal": true, "start": 5, "before": [], "after": [] }),
        );
    }
    #[test]
    fn a_value_is_found_by_its_path() {
        let d = Desk::new("value", &[("a.json", r#"{"a/b":{"~":[5,"x😀"]},"":1}"#)]);
        let at =
            |pointer: &str| ask(&d, "json_value", json!({ "path": "a.json", "pointer": pointer }));
        assert_eq!(
            (at("/a~1b/~0/0"), at("/"), at("/a~1b/~0/length")),
            (Ok(json!(5)), Ok(json!(1)), Ok(json!(2)))
        );
        assert_eq!((at("/a~1b/~0/1/0"), at("/a~1b/~0/1/length")), (Ok(json!("x")), Ok(json!(3))));
        for bad in ["a", "/x", "/a~1b/~0/2", "/a~1b/~0/01", "/a~1b/~0/0/0"] {
            assert!(at(bad).is_err(), "{bad}");
        }
    }
    #[test]
    fn notebooks_and_pictures() {
        is(
            "notebook_cells",
            r#"{"metadata":{"language_info":{"name":"python"}},"cells":[{"cell_type":"code","source":["a","b"],"execution_count":null},{"source":"c"}]}"#,
            json!({
                "language": "python", "cells": [{ "kind": "code", "execution": null, "preview": "ab" }, { "preview": "c" }],
            }),
        );
        let head = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR\0\0\0\x20\0\0\x01\0\x08";
        let d = Desk::bytes("picture", &[("a.png", head), ("b.png", &head[..20])]);
        let ask = |path| ask(&d, "png_dimensions", json!({ "path": path }));
        assert_eq!(ask("a.png"), Ok(json!({ "width": 32, "height": 256, "bitDepth": 8 })));
        assert!(ask("b.png").is_err());
    }
    #[test]
    fn databases_and_programs() {
        let dir = Desk::new("database", &[]);
        for (name, mode) in [("a.db", "DELETE"), ("b.db", "WAL")] {
            let db = rusqlite::Connection::open(dir.dir.join(name)).unwrap();
            db.pragma_update(None, "journal_mode", mode).unwrap();
            db.execute_batch("CREATE TABLE t(a);CREATE INDEX i ON t(a);CREATE VIEW v AS SELECT 1")
                .unwrap();
            drop(db);
            let before = std::fs::read(dir.dir.join(name)).unwrap();
            assert_eq!(
                ask(&dir, "sqlite_schema", json!({ "path": name })),
                Ok(json!([
                    { "type": "index", "name": "i", "tbl_name": "t" }, { "type": "table", "name": "t", "tbl_name": "t" }, { "type": "view", "name": "v", "tbl_name": "v" },
                ]))
            );
            assert!(before == std::fs::read(dir.dir.join(name)).unwrap());
        }
        let code = b"\0asm\x01\0\0\0\x02\x08\x01\x01m\x01g\x03\x7f\0\x07\x05\x01\x01x\x03\0";
        let d = Desk::bytes("program", &[("a.wasm", code), ("b.wasm", b"\0asm\x01\0\0\0\x02")]);
        let ask = |path| ask(&d, "wasm_interface", json!({ "path": path }));
        assert_eq!(
            ask("a.wasm"),
            Ok(
                json!({ "imports": [{ "module": "m", "name": "g", "kind": "global" }], "exports": [{ "name": "x", "kind": "global" }] })
            )
        );
        assert!(ask("b.wasm").is_err());
    }
    #[test]
    fn times_are_shown_in_a_zone() {
        let at = |iso: &str, zone: &str| say("convert_time", json!({ "iso": iso, "zone": zone }));
        for (iso, zone, shown) in [
            ("2026-12-27T08:00:00Z", "Asia/Ho_Chi_Minh", "2026-12-27 15:00:00"),
            ("2026-07-01T00:30:15.999+02:00", "America/New_York", "2026-06-30 18:30:15"),
            ("2026-01-02", "utc", "2026-01-02 00:00:00"),
            ("2026", "+07:00", "2026-01-01 07:00:00"),
            ("2026-01-02T24:00Z", "UTC", "2026-01-03 00:00:00"),
            ("1969-12-31T23:59:59.5Z", "UTC", "1969-12-31 23:59:59"),
        ] {
            assert_eq!(at(iso, zone), Ok(json!(shown)), "{iso}");
        }
        for (iso, zone) in [
            ("2026-13-01", "UTC"),
            ("2026-02-30", "UTC"),
            ("today", "UTC"),
            ("2026-01-02T24:01Z", "UTC"),
            ("2026-01-02", "Mars/Base"),
        ] {
            assert!(at(iso, zone).is_err(), "{iso} {zone}");
        }
    }
    #[test]
    fn small_helpers() {
        assert_eq!(
            say("convert_bytes", json!({ "bytes": "1536" })),
            Ok(json!({ "KiB": 1.5, "MiB": 0.00146484375, "GiB": 0.000001430511474609375 }))
        );
        assert!(
            say("convert_bytes", json!({ "bytes": "-1" })).is_err()
                && say("convert_bytes", json!({ "bytes": "x" })).is_err()
        );
        assert_eq!(say("calculate", json!({ "expression": "(24 + 8) * 3" })), Ok(json!(96)));
        assert_eq!(
            say("count_words", json!({ "text": " Xin chào 😀\nx" })),
            Ok(json!({ "words": 4, "characters": 13, "lines": 2 }))
        );
        let white = say("color_contrast", json!({ "hex": "#ffffff" })).unwrap();
        assert_eq!((&white["rgb"], &white["white"]), (&json!([255, 255, 255]), &json!(1)));
        assert_eq!(
            say("url_parts", json!({ "url": "https://u:p@example.org:8080/a b?x=1&x=2&y%20" })),
            Ok(
                json!({ "host": "example.org:8080", "path": "/a%20b", "parameters": ["x", "x", "y "] })
            )
        );
        assert!(say("url_parts", json!({ "url": "example" })).is_err());
        assert_eq!(say("new_uuid", json!({})).unwrap().as_str().unwrap().len(), 36);
    }
}
