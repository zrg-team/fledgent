//! Turns the text of a file into data. A file that is not well-formed is wrong as a whole.
use crate::{
    js::{self, ensure, object, Result, Wrong},
    pattern,
    reader::{Repo, LARGE},
};
use html5ever::{parse_document, tendril::TendrilSink, ParseOpts};
use libyaml_safer::{EventData as Event, Parser, ScalarStyle};
use markup5ever_rcdom::{Handle, NodeData, RcDom};
use quick_xml::{events::Event as Xml, XmlVersion};
use serde_json::{json, Map, Value};
use std::{
    collections::HashMap,
    io::{Cursor, Read},
};

/// Deeper than any real file. The program must not run out of stack for one that was made for it.
const DEEP: usize = 200;
/// So often one anchor may be used, so that a small file can not become a huge answer.
const ALIASES: usize = 20;

pub fn toml(text: &str) -> Result<Value> {
    fn value(v: toml::Value) -> Result<Value> {
        Ok(match v {
            toml::Value::String(s) => s.into(),
            toml::Value::Integer(n) => {
                ensure(n.unsigned_abs() < 1 << 53)?;
                n.into()
            }
            toml::Value::Float(n) => js::number(n),
            toml::Value::Boolean(b) => b.into(),
            // A date has no keys of its own, so nothing is said about it.
            toml::Value::Datetime(_) => json!({}),
            toml::Value::Array(list) => list.into_iter().map(value).collect::<Result<_>>()?,
            toml::Value::Table(map) => table(map)?,
        })
    }
    fn table(map: toml::Table) -> Result<Value> {
        let rows: Result<Vec<_>> = map.into_iter().map(|(k, v)| Ok((k, value(v)?))).collect();
        Ok(object(rows?))
    }
    table(text.parse()?)
}

/// What a plain word in YAML 1.2 stands for.
fn plain(text: &str) -> Value {
    match text {
        "" | "~" | "null" | "Null" | "NULL" => return Value::Null,
        "true" | "True" | "TRUE" => return true.into(),
        "false" | "False" | "FALSE" => return false.into(),
        // These numbers have no form in JSON.
        ".nan" | ".NaN" | ".NAN" => return Value::Null,
        _ => {}
    }
    let digits = |rest: &str, radix| {
        let all: Option<Vec<u32>> = rest.chars().map(|c| c.to_digit(radix)).collect();
        all.map(|d| js::number(d.iter().fold(0.0, |n, d| n * f64::from(radix) + f64::from(*d))))
    };
    if pattern!(r"^0o[0-7]+$").is_match(text) {
        return digits(&text[2..], 8).unwrap_or_default();
    }
    if pattern!(r"^0x[0-9a-fA-F]+$").is_match(text) {
        return digits(&text[2..], 16).unwrap_or_default();
    }
    if pattern!(r"^[-+]?\.(?:inf|Inf|INF)$").is_match(text) {
        return Value::Null;
    }
    if pattern!(r"^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?$").is_match(text) {
        return text.parse().map_or(Value::Null, js::number);
    }
    text.into()
}
fn scalar(text: &str, style: ScalarStyle, tag: Option<&str>) -> Value {
    match (tag.map(|t| t.strip_prefix("tag:yaml.org,2002:")), style) {
        (Some(Some("int" | "float" | "bool" | "null")), _) => plain(text),
        (None, ScalarStyle::Plain) => plain(text),
        // Any other sign in front keeps the word as it is.
        _ => text.into(),
    }
}
struct Node {
    value: Value,
    anchor: Option<String>,
    /// How often aliases inside of it repeat something.
    weight: usize,
}
enum Open {
    List(Vec<Value>, Option<String>, usize),
    Map(Map<String, Value>, Option<String>, Option<String>, usize),
}
struct Anchor {
    value: Value,
    used: usize,
    weight: usize,
}
/// Every document of a file.
pub fn yaml(text: &str) -> Result<Vec<Value>> {
    let (mut out, mut open): (Vec<Value>, Vec<Open>) = (vec![], vec![]);
    let mut anchors: HashMap<String, Anchor> = HashMap::new();
    let mut root: Option<Value> = None;
    let (mut parser, mut bytes) = (Parser::new(), text.as_bytes());
    parser.set_input_string(&mut bytes);
    for event in parser {
        let node = match event?.data {
            Event::DocumentStart { .. } => {
                (root, anchors) = (None, HashMap::new());
                continue;
            }
            Event::DocumentEnd { .. } => {
                out.push(js::ordered(root.take().unwrap_or_default()));
                continue;
            }
            Event::Scalar { value, style, anchor, tag, .. } => {
                Node { value: scalar(&value, style, tag.as_deref()), anchor, weight: 1 }
            }
            Event::Alias { anchor } => {
                let from = anchors.get_mut(&anchor).ok_or(Wrong)?;
                from.used += 1;
                let weight = from.used * from.weight;
                ensure(weight <= ALIASES)?;
                Node { value: from.value.clone(), anchor: None, weight }
            }
            Event::SequenceStart { anchor, .. } => {
                open.push(Open::List(vec![], anchor, 0));
                ensure(open.len() <= DEEP)?;
                continue;
            }
            Event::MappingStart { anchor, .. } => {
                open.push(Open::Map(Map::new(), None, anchor, 0));
                ensure(open.len() <= DEEP)?;
                continue;
            }
            Event::SequenceEnd | Event::MappingEnd => match open.pop().ok_or(Wrong)? {
                Open::List(list, anchor, weight) => {
                    Node { value: Value::Array(list), anchor, weight }
                }
                Open::Map(map, _, anchor, weight) => {
                    Node { value: Value::Object(map), anchor, weight }
                }
            },
            _ => continue,
        };
        if let Some(anchor) = node.anchor {
            let (value, weight) = (node.value.clone(), node.weight);
            anchors.insert(anchor, Anchor { value, used: 1, weight });
        }
        match open.last_mut() {
            None => root = Some(node.value),
            Some(Open::List(list, _, weight)) => {
                list.push(node.value);
                *weight = node.weight.max(*weight);
            }
            Some(Open::Map(map, key, _, weight)) => {
                *weight = node.weight.max(*weight);
                match key.take() {
                    Some(key) => {
                        map.insert(key, node.value);
                    }
                    None => {
                        let name = match node.value {
                            Value::Null => String::new(),
                            Value::String(s) => s,
                            v => js::text(&v),
                        };
                        ensure(!map.contains_key(&name))?;
                        *key = Some(name);
                    }
                }
            }
        }
    }
    Ok(out)
}

#[derive(Default, Debug)]
pub struct Element {
    /// Without the short name of its namespace.
    pub name: String,
    pub attrs: Vec<(String, String)>,
    pub text: String,
    pub children: Vec<usize>,
}
impl Element {
    pub fn attr(&self, name: &str) -> Option<Value> {
        self.attrs.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str().into())
    }
}
/// All elements in the order in which they begin.
pub struct Elements(pub Vec<Element>);
impl Elements {
    pub fn named<'a>(&'a self, name: &'a str) -> impl Iterator<Item = &'a Element> {
        self.0.iter().filter(move |x| x.name == name)
    }
    pub fn children<'a>(&'a self, of: &'a Element) -> impl Iterator<Item = &'a Element> {
        of.children.iter().map(|i| &self.0[*i])
    }
    /// The text of an element and then that of everything in it.
    pub fn content(&self, of: &Element) -> String {
        let mut out = of.text.clone();
        for child in self.children(of) {
            out += &self.content(child);
        }
        out
    }
}
pub fn xml(text: &str) -> Result<Elements> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut reader = quick_xml::Reader::from_str(text);
    reader.config_mut().expand_empty_elements = true;
    let (mut all, mut stack): (Vec<Element>, Vec<usize>) = (vec![], vec![]);
    loop {
        let more = match reader.read_event()? {
            Xml::Start(tag) => {
                ensure(all.len() <= 65000 && stack.len() <= 196)?;
                // There is only one element that holds all others.
                ensure(all.is_empty() || !stack.is_empty())?;
                let mut own = Element::default();
                own.name = tag.name().0.rsplit(':').next().unwrap_or_default().to_owned();
                for a in tag.attributes() {
                    let a = a?;
                    ensure(!a.value.contains('<'))?;
                    let value = a.normalized_value(XmlVersion::Implicit1_0)?.into_owned();
                    own.attrs.push((a.key.0.to_owned(), value));
                }
                let at = all.len();
                if let Some(up) = stack.last() {
                    all[*up].children.push(at);
                }
                all.push(own);
                stack.push(at);
                continue;
            }
            Xml::End(_) => {
                stack.pop().ok_or(Wrong)?;
                continue;
            }
            Xml::Text(t) => t.xml10_content().into_owned(),
            Xml::CData(t) => {
                ensure(!stack.is_empty())?;
                t.xml10_content().into_owned()
            }
            Xml::GeneralRef(name) => {
                ensure(!stack.is_empty())?;
                match name.resolve_char_ref()? {
                    Some(c) => c.to_string(),
                    None => match &*name.xml10_content() {
                        "amp" => "&",
                        "lt" => "<",
                        "gt" => ">",
                        "quot" => "\"",
                        "apos" => "'",
                        _ => return Err(Wrong),
                    }
                    .to_owned(),
                }
            }
            // It could name other files, or itself many times.
            Xml::DocType(_) => return Err(Wrong),
            Xml::Eof => break,
            _ => continue,
        };
        match stack.last() {
            Some(at) => all[*at].text += &more,
            None => ensure(more.chars().all(|c| matches!(c, ' ' | '\t' | '\n')))?,
        }
    }
    ensure(stack.is_empty() && !all.is_empty())?;
    Ok(Elements(all))
}

/// The headings of a page, and the pictures that say nothing about themselves.
pub fn outline(html: &str) -> Value {
    let dom = parse_document(RcDom::default(), ParseOpts::default()).one(html);
    let (mut heads, mut missing): (Vec<(String, String)>, Vec<String>) = (vec![], vec![]);
    let mut left: Vec<(Handle, Option<usize>)> = vec![(dom.document.clone(), None)];
    while let Some((node, mut head)) = left.pop() {
        match &node.data {
            NodeData::Element { name, attrs, .. } => {
                let tag = &*name.local;
                if pattern!("^(title|h[1-6])$").is_match(tag) {
                    head = Some(heads.len());
                    heads.push((tag.to_owned(), String::new()));
                }
                let attrs = attrs.borrow();
                let get = |name: &str| attrs.iter().find(|a| &*a.name.local == name);
                if tag == "img" && get("alt").is_none() {
                    let from = get("src").map(|a| a.value.to_string()).unwrap_or_default();
                    missing.push(from.split('?').next().unwrap_or_default().to_owned());
                }
            }
            NodeData::Text { contents } => {
                if let Some(head) = head {
                    heads[head].1 += &contents.borrow();
                }
            }
            _ => {}
        }
        left.extend(node.children.borrow().iter().rev().map(|c| (c.clone(), head)));
    }
    let heads: Vec<Value> =
        heads.into_iter().map(|(tag, text)| json!({ "tag": tag, "text": text })).collect();
    json!({ "headings": heads, "missingAlt": missing })
}

/// Rows and fields. A field that is not closed or a row of another length makes all of it wrong.
pub fn csv(text: &str) -> Result<Vec<Vec<String>>> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    // The first line end outside of quotes is the one that counts in this file.
    let mut quoted = false;
    let end = text.char_indices().find_map(|(i, c)| {
        quoted ^= c == '"';
        match c {
            '\r' if !quoted && text[i..].starts_with("\r\n") => Some("\r\n"),
            '\r' if !quoted => Some("\r"),
            '\n' if !quoted => Some("\n"),
            _ => None,
        }
    });
    let end = end.unwrap_or("\n");
    let (mut rows, mut row): (Vec<Vec<String>>, Vec<String>) = (vec![], vec![]);
    let mut rest = text;
    while !rest.is_empty() || !row.is_empty() {
        let mut field = String::new();
        let quoted = rest.starts_with('"');
        if quoted {
            rest = &rest[1..];
            loop {
                let at = rest.find('"').ok_or(Wrong)?;
                field += &rest[..at];
                rest = &rest[at + 1..];
                match rest.strip_prefix('"') {
                    Some(more) => rest = more,
                    None => break,
                }
                field.push('"');
            }
            ensure(rest.is_empty() || rest.starts_with(',') || rest.starts_with(end))?;
        } else {
            let stop = [rest.find(','), rest.find(end)].into_iter().flatten().min();
            field += &rest[..stop.unwrap_or(rest.len())];
            ensure(!field.contains('"'))?;
            rest = &rest[field.len()..];
        }
        let empty = !quoted && field.is_empty();
        let single = row.is_empty();
        row.push(field);
        if let Some(more) = rest.strip_prefix(',') {
            rest = more;
            if !rest.is_empty() {
                continue;
            }
            row.push(String::new());
        }
        rest = rest.strip_prefix(end).unwrap_or(rest);
        let row = std::mem::take(&mut row);
        if !(empty && single && row.len() == 1) {
            ensure(rows.first().is_none_or(|r| r.len() == row.len()))?;
            rows.push(row);
        }
    }
    Ok(rows)
}

/// JSON with comments, and with a comma too many. After a mistake, what was read before it counts.
pub fn config(text: &str) -> Option<Value> {
    let mut c = Config { rest: text.strip_prefix('\u{feff}').unwrap_or(text) };
    c.value(0).ok()
}
struct Config<'a> {
    rest: &'a str,
}
impl Config<'_> {
    fn next(&mut self) -> Option<char> {
        loop {
            self.rest = self.rest.trim_start();
            if self.rest.starts_with("//") {
                self.rest = self.rest.find('\n').map_or("", |i| &self.rest[i..]);
            } else if self.rest.starts_with("/*") {
                self.rest = self.rest.find("*/").map_or("", |i| &self.rest[i + 2..]);
            } else {
                return self.rest.chars().next();
            }
        }
    }
    fn skip(&mut self, c: char) -> bool {
        let found = self.next() == Some(c);
        if found {
            self.rest = &self.rest[1..];
        }
        found
    }
    fn word(&mut self) -> Result<Value> {
        let end = if self.rest.starts_with('"') {
            let mut escaped = false;
            let end = self.rest.char_indices().skip(1).find(|(_, c)| {
                let end = *c == '"' && !escaped;
                escaped = *c == '\\' && !escaped;
                end
            });
            end.ok_or(Wrong)?.0 + 1
        } else {
            let end = |c: char| c.is_whitespace() || ",:]}[{/\"".contains(c);
            self.rest.find(end).unwrap_or(self.rest.len())
        };
        let (word, rest) = self.rest.split_at(end);
        self.rest = rest;
        js::parse(word)
    }
    fn value(&mut self, deep: usize) -> Result<Value> {
        ensure(deep < DEEP)?;
        match self.next().ok_or(Wrong)? {
            '{' => {
                self.rest = &self.rest[1..];
                let mut map = vec![];
                while !self.skip('}') {
                    if self.skip(',') {
                        continue;
                    }
                    let Some('"') = self.next() else { break };
                    let Ok(Value::String(key)) = self.word() else { break };
                    if !self.skip(':') {
                        break;
                    }
                    let Ok(value) = self.value(deep + 1) else { break };
                    map.push((key, value));
                }
                Ok(object(map))
            }
            '[' => {
                self.rest = &self.rest[1..];
                let mut list = vec![];
                while !self.skip(']') {
                    if self.skip(',') {
                        continue;
                    }
                    let Ok(value) = self.value(deep + 1) else { break };
                    list.push(value);
                }
                Ok(Value::Array(list))
            }
            _ => self.word(),
        }
    }
}

/// Compares names as people read them: `sheet2` before `sheet10`.
fn natural(a: &str, b: &str) -> std::cmp::Ordering {
    const SIGNS: &str = "_-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$";
    fn parts(s: &str) -> Vec<(u8, u64, String)> {
        let (mut out, mut rest) = (vec![], s);
        while let Some(c) = rest.chars().next() {
            let digits = rest.find(|c: char| !c.is_ascii_digit()).unwrap_or(rest.len());
            if digits > 0 {
                let n = rest[..digits].parse().unwrap_or(u64::MAX);
                out.push((2, n, String::new()));
                rest = &rest[digits..];
                continue;
            }
            out.push(match SIGNS.find(c) {
                _ if c.is_whitespace() => (0, 0, String::new()),
                Some(at) => (1, at as u64, String::new()),
                None => (3, 0, c.to_lowercase().collect()),
            });
            rest = &rest[c.len_utf8()..];
        }
        out
    }
    // Of two names that only differ in that, the one with small letters comes first.
    parts(a).cmp(&parts(b)).then_with(|| b.cmp(a))
}
pub fn archive(repo: &Repo, tool: &str, file: &str) -> Result<Value> {
    let wanted = |name: &str| match tool {
        "docx_text" => name == "word/document.xml",
        "xlsx_rows" => {
            pattern!(r"^xl/(workbook|sharedStrings|worksheets/sheet\d+)\.xml$").is_match(name)
        }
        "pptx_slides" => pattern!(r"^ppt/slides/slide\d+\.xml$").is_match(name),
        "epub_chapters" => pattern!(r"(?i)\.x?html?$").is_match(name),
        _ => false,
    };
    let mut zip = zip::ZipArchive::new(Cursor::new(repo.bytes(file, LARGE)?))?;
    ensure(zip.len() <= 4096)?;
    let (mut entries, mut data, mut size) = (vec![], vec![], 0);
    for i in 0..zip.len() {
        let part = zip.by_index_raw(i)?;
        let (name, bytes) = (part.name()?.into_owned(), part.size());
        ensure(js::length(&name) <= 1024)?;
        entries.push(json!({ "name": name, "bytes": bytes }));
        if !wanted(&name) {
            continue;
        }
        size += bytes.max(part.compressed_size());
        ensure(size <= LARGE)?;
        drop(part);
        let mut text = Vec::new();
        zip.by_index(i)?.take(bytes).read_to_end(&mut text)?;
        data.push((name, String::from_utf8_lossy(&text).into_owned()));
    }
    if tool == "archive_entries" {
        return Ok(Value::Array(entries));
    }
    ensure(!data.is_empty())?;
    data.sort_by(|a, b| natural(&a.0, &b.0));
    let part = |name: &str| data.iter().find(|(n, _)| n == name).map(|(_, text)| text);
    match tool {
        "docx_text" => {
            let all = xml(&data[0].1)?;
            Ok(all.named("p").map(|p| Value::from(all.content(p))).collect())
        }
        "xlsx_rows" => {
            let book = xml(part("xl/workbook.xml").ok_or(Wrong)?)?;
            let sheets: Vec<Value> =
                book.named("sheet").map(|s| s.attr("name").unwrap_or_default()).collect();
            let shared: Vec<String> = match part("xl/sharedStrings.xml") {
                Some(text) => {
                    let all = xml(text)?;
                    all.named("si").map(|s| all.content(s)).collect()
                }
                None => vec![],
            };
            let mut previews = vec![];
            for (file, text) in data.iter().filter(|(n, _)| n.contains("worksheets/")) {
                let all = xml(text)?;
                let cell = |c: &Element| {
                    let own = all.children(c).find(|x| x.name == "v").map(|v| v.text.clone());
                    let value = if c.attr("t") == Some("s".into()) {
                        let at = own.as_deref().and_then(js::to_number);
                        at.filter(|n| n.fract() == 0.0 && *n >= 0.0)
                            .and_then(|n| shared.get(n as usize).cloned())
                    } else {
                        Some(own.unwrap_or_else(|| all.content(c)))
                    };
                    js::row([("cell", c.attr("r")), ("value", value.map(Value::from))])
                };
                let row = |r: &Element| -> Value {
                    all.children(r).filter(|x| x.name == "c").map(cell).collect()
                };
                let rows: Vec<Value> = all.named("row").take(12).map(row).collect();
                previews.push(json!({ "file": file, "rows": rows }));
            }
            Ok(json!({ "sheets": sheets, "previews": previews }))
        }
        _ => {
            let mut out = vec![];
            for (file, text) in &data {
                let all = xml(text)?;
                let shown = |x: &&Element| match tool {
                    "pptx_slides" => x.name == "t",
                    _ => pattern!("^(title|h[1-6]|p)$").is_match(&x.name),
                };
                let parts: Vec<String> =
                    all.0.iter().filter(shown).map(|x| all.content(x)).collect();
                out.push(json!({ "file": file, "text": parts.join(" ") }));
            }
            Ok(Value::Array(out))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn yaml_follows_its_core_schema() {
        let all = yaml(
            "a: 1\nb: [yes, true, ~, 0x1F, 0o17, 1.50, .5e1, .inf, 'x', !!str 3]\n2: {}\n---\nz\n",
        )
        .unwrap();
        let first =
            json!({ "2": {}, "a": 1, "b": ["yes", true, null, 31, 15, 1.5, 5, null, "x", "3"] });
        assert_eq!(js::text(&all[0]), js::text(&first));
        assert_eq!(all[1], "z");
        assert_eq!(yaml("").unwrap().len(), 0);
        assert_eq!(
            yaml("on: push\n1.0: a\n~: b").unwrap()[0],
            json!({ "1": "a", "on": "push", "": "b" })
        );
        assert_eq!(yaml("when: 2026-01-02").unwrap()[0], json!({ "when": "2026-01-02" }));
        // A bracket that is closed further left is what many people write.
        assert_eq!(
            yaml("a:\n  b: [\n    '1', # c\n    '2'\n  ]\n").unwrap()[0],
            json!({ "a": { "b": ["1", "2"] } })
        );
        for bad in ["a: 1\na: 2", "a: [1", "a: *b", "a: 'x", "\ta: 1\nb"] {
            assert!(yaml(bad).is_err(), "{bad}");
        }
    }
    #[test]
    fn yaml_can_not_grow_without_end() {
        assert_eq!(yaml("a: &x {b: 1}\nc: *x").unwrap()[0]["c"], json!({ "b": 1 }));
        let many = |n: usize| format!("a: &x 1\nb: [{}]", vec!["*x"; n].join(","));
        assert!(yaml(&many(19)).is_ok() && yaml(&many(20)).is_err());
        let bomb = "a: &a [1,1]\nb: &b [*a,*a,*a,*a]\nc: &c [*b,*b,*b,*b]\nd: [*c,*c,*c,*c]";
        assert!(yaml(bomb).is_err());
        assert!(yaml(&"[".repeat(5000)).is_err());
    }
    #[test]
    fn xml_has_one_root_and_closed_elements() {
        let all = xml("\u{feff}<?xml version='1.0'?>\n<a:r x='1 &amp;\n2' a:y='z'>t&lt;&#x41;<b/><![CDATA[<c>]]>\r\n</a:r>\n").unwrap();
        assert_eq!((&*all.0[0].name, all.0.len()), ("r", 2));
        assert_eq!(all.0[0].attrs, [("x".into(), "1 & 2".into()), ("a:y".into(), "z".into())]);
        assert_eq!(all.0[0].text, "t<A<c>\n");
        assert_eq!(all.children(&all.0[0]).next().unwrap().name, "b");
        for bad in [
            "",
            "x",
            "<a>",
            "<a></b>",
            "<a/><b/>",
            "<a/>x",
            "<a>&x;</a>",
            "<a b=1/>",
            "<a b='1' b='2'/>",
            "<!DOCTYPE a><a/>",
            "</a>",
        ] {
            assert!(xml(bad).is_err(), "{bad}");
        }
        assert!(xml(&("<a>".repeat(300) + &"</a>".repeat(300))).is_err());
    }
    #[test]
    fn a_page_is_read_like_a_browser_does() {
        let v = outline("<title>T &amp; x</title><h1>A <b>b</b><p>in it</h1><img src='a.png?1'><img alt><svg><h2>x</h2></svg>");
        assert_eq!(v["headings"][0], json!({ "tag": "title", "text": "T & x" }));
        assert_eq!(v["headings"][1], json!({ "tag": "h1", "text": "A bin it" }));
        assert_eq!(v["missingAlt"], json!(["a.png"]));
        // Deeply nested pages are no problem either.
        outline(&"<div>".repeat(10_000));
    }
    #[test]
    fn a_table_has_rows_of_one_length() {
        let t = csv("\u{feff}a,\"b,\"\"c\"\"\"\r\n\r\n1,\r\n\"\",\"x\ny\"").unwrap();
        assert_eq!(t, [["a", "b,\"c\""], ["1", ""], ["", "x\ny"]]);
        assert_eq!(csv("a,b\n1,\n").unwrap(), [["a", "b"], ["1", ""]]);
        assert_eq!(csv("a,").unwrap(), [["a", ""]]);
        assert_eq!(csv("").unwrap().len(), 0);
        for bad in ["a,b\n1", "a\"b", "\"a", "\"a\"b", "a,b\n1,2,3"] {
            assert!(csv(bad).is_err(), "{bad}");
        }
    }
    #[test]
    fn settings_can_have_comments_and_mistakes() {
        let v = config("// x\n{ \"a\": 1, /* y */ \"b\": [1,2,], \"u\": \"//no\", }").unwrap();
        assert_eq!(v, json!({ "a": 1, "b": [1, 2], "u": "//no" }));
        assert_eq!(config("{\"a\":1,\"b\":").unwrap(), json!({ "a": 1 }));
        assert_eq!(config(""), None);
    }
    #[test]
    fn a_date_in_toml_has_no_keys() {
        let v = toml("a = 1\nd = 2026-01-02\n[b.c]\nx = 1.0\n").unwrap();
        assert_eq!(js::text(&v), r#"{"a":1,"d":{},"b":{"c":{"x":1}}}"#);
        assert!(toml("a = 1\na = 2").is_err() && toml("a = 9007199254740993").is_err());
    }
    #[test]
    fn names_are_sorted_as_people_read_them() {
        let mut names = ["s10.xml", "S2.xml", "s2.xml", "a b", "a_b", "ab", "a/b"];
        names.sort_by(|a, b| natural(a, b));
        assert_eq!(names, ["a b", "a_b", "a/b", "ab", "s2.xml", "S2.xml", "s10.xml"]);
    }
}
