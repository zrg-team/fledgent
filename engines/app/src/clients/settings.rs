//! The settings files of the clients: JSON with comments, and TOML.
use crate::fault::Res;
use fledgent_js as js;
use serde_json::{Map, Value};
use std::fs;

pub type Dict = Map<String, Value>;

pub fn object(v: Option<&Value>) -> Dict {
    v.and_then(Value::as_object).cloned().unwrap_or_default()
}
/// A list in which everything is a text, or None.
pub fn strings(v: Option<&Value>) -> Option<Vec<&str>> {
    v?.as_array()?.iter().map(Value::as_str).collect()
}
pub fn toml(text: &str) -> Res<Dict> {
    fn plain(v: toml::Value) -> Value {
        match v {
            toml::Value::String(s) => s.into(),
            toml::Value::Integer(n) => n.into(),
            toml::Value::Float(n) => js::number(n),
            toml::Value::Boolean(b) => b.into(),
            toml::Value::Datetime(at) => at.to_string().into(),
            toml::Value::Array(list) => list.into_iter().map(plain).collect(),
            toml::Value::Table(map) => js::object(map.into_iter().map(|(k, v)| (k, plain(v)))),
        }
    }
    let table: toml::Table = text.parse().map_err(|_| js::Wrong)?;
    Ok(object(Some(&plain(toml::Value::Table(table)))))
}

/// Reads JSON with comments and with a comma at the end of a list. `whole` says whether everything
/// was as it should be. When it was not, the value has what could be read.
struct Reader<'a> {
    text: &'a str,
    at: usize,
    whole: bool,
}
impl<'a> Reader<'a> {
    fn rest(&self) -> &'a str {
        &self.text[self.at..]
    }
    /// The next sign that means something.
    fn peek(&mut self) -> Option<char> {
        loop {
            let rest = self.rest();
            let c = rest.chars().next()?;
            if js::is_space(c) {
                self.at += c.len_utf8();
            } else if rest.starts_with("//") {
                self.at += rest.find(['\n', '\r']).unwrap_or(rest.len());
            } else if rest.starts_with("/*") {
                let end = rest[2..].find("*/");
                self.whole &= end.is_some();
                self.at += end.map_or(rest.len(), |end| end + 4);
            } else {
                return Some(c);
            }
        }
    }
    fn takes(&mut self, c: char) -> bool {
        let found = self.peek() == Some(c);
        self.at += if found { c.len_utf8() } else { 0 };
        found
    }
    fn wrong<T>(&mut self) -> Option<T> {
        self.whole = false;
        None
    }
    fn string(&mut self) -> Option<String> {
        let rest = self.rest();
        let mut escaped = false;
        let end = rest.char_indices().skip(1).find(|(_, c)| {
            let ends = !escaped && matches!(c, '"' | '\n' | '\r');
            escaped = !escaped && *c == '\\';
            ends
        });
        let Some((end, '"')) = end else { return self.wrong() };
        let read = serde_json::from_str(&rest[..=end]).ok();
        self.at += end + 1;
        read.or_else(|| self.wrong())
    }
    fn value(&mut self, depth: usize) -> Option<Value> {
        // Deeper than any settings, and the stack of a thread has an end.
        if depth > 200 {
            return self.wrong();
        }
        match self.peek() {
            Some('{') => {
                self.at += 1;
                Some(self.map(depth))
            }
            Some('[') => {
                self.at += 1;
                Some(self.list(depth))
            }
            Some('"') => self.string().map(Value::String),
            Some(_) => {
                let word =
                    |c: char| c.is_ascii_alphanumeric() || matches!(c, '-' | '+' | '.' | '_');
                let rest = self.rest();
                let end = rest.find(|c| !word(c)).unwrap_or(rest.len());
                let read = serde_json::from_str(&rest[..end]).ok();
                self.at += end;
                read.or_else(|| self.wrong())
            }
            None => self.wrong(),
        }
    }
    fn map(&mut self, depth: usize) -> Value {
        let mut map = Map::new();
        while !self.takes('}') {
            if self.peek() != Some('"') {
                self.whole = false;
                break;
            }
            let Some(key) = self.string() else { break };
            if !self.takes(':') {
                self.whole = false;
                break;
            }
            let Some(v) = self.value(depth + 1) else { break };
            map.insert(key, v);
            if !self.takes(',') && self.peek() != Some('}') {
                self.whole = false;
                break;
            }
        }
        Value::Object(map)
    }
    fn list(&mut self, depth: usize) -> Value {
        let mut list = vec![];
        while !self.takes(']') {
            let Some(v) = self.value(depth + 1) else { break };
            list.push(v);
            if !self.takes(',') && self.peek() != Some(']') {
                self.whole = false;
                break;
            }
        }
        Value::Array(list)
    }
}
/// The value, and whether the text had no mistake.
pub fn jsonc(text: &str) -> (Option<Value>, bool) {
    let mut r = Reader { text, at: 0, whole: true };
    let v = r.value(0).map(js::ordered);
    let whole = r.whole && r.peek().is_none();
    (v, whole)
}
/// The text of a file that is not too large. None when it can't be read.
pub fn text_of(file: &str, most: u64) -> Option<String> {
    let found = fs::metadata(file).ok().filter(|f| f.is_file() && f.len() <= most)?;
    let mut bytes = Vec::with_capacity(found.len() as usize);
    std::io::Read::read_to_end(&mut fs::File::open(file).ok()?, &mut bytes).ok()?;
    Some(match String::from_utf8(bytes) {
        Ok(text) => text,
        Err(e) => String::from_utf8_lossy(e.as_bytes()).into_owned(),
    })
}
/// The settings in a file of a client. A broken file counts as an empty one.
pub fn settings(file: &str) -> Dict {
    let Some(text) = text_of(file, 4 << 20) else { return Dict::new() };
    if file.ends_with(".toml") {
        return toml(&text).unwrap_or_default();
    }
    object(jsonc(&text).0.as_ref())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn comments_and_last_commas_are_fine() {
        let text = "\u{feff}// first\n{ \"a\": [1, 2, /* x */ \"//\\\"\",], \"b\": {\"c\": null,}, }\n// end";
        assert_eq!(jsonc(text), (Some(json!({ "a": [1, 2, "//\""], "b": { "c": null } })), true));
        assert_eq!(jsonc(" -1.5e3 "), (Some(json!(-1500.0)), true));
    }
    #[test]
    fn a_broken_file_gives_what_could_be_read() {
        assert_eq!(jsonc(r#"{"a": 1, "b": }"#), (Some(json!({ "a": 1 })), false));
        assert_eq!(jsonc(r#"{"a": 1, b: 2}"#), (Some(json!({ "a": 1 })), false));
        assert_eq!(jsonc(r#"{"a": [1, 2"#), (Some(json!({ "a": [1, 2] })), false));
        for wrong in ["", "// only", "nope", "\"a", "{} x", "/* open", "[01]", "{\"a\" 1}"] {
            assert!(!jsonc(wrong).1, "{wrong}");
        }
        assert!(!jsonc(&"[".repeat(100_000)).1);
    }
    #[test]
    fn toml_becomes_the_same_kind_of_value() {
        let text = "a = 1\nb = 1.5\nd = 2024-01-02\n[t.\"x y\"]\nc = [true, \"s\"]\n";
        let wanted =
            json!({ "a": 1, "b": 1.5, "d": "2024-01-02", "t": { "x y": { "c": [true, "s"] } } });
        assert_eq!(Value::Object(toml(text).unwrap()), wanted);
        assert!(toml("a = ").is_err());
    }
    #[test]
    fn a_missing_or_broken_file_has_no_settings() {
        let desk = crate::testing::Desk::new("settings");
        assert!(settings(&desk.at("none.json")).is_empty());
        assert!(settings(&desk.write("a.toml", "a =")).is_empty());
        assert!(settings(&desk.write("a.json", "[1]")).is_empty());
        assert_eq!(settings(&desk.write("b.json", "{\"a\":1,"))["a"], json!(1));
    }
}
