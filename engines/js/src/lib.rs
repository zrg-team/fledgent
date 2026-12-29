//! The few rules of JavaScript that an answer depends on. Our programs were written in it, and what
//! they say and keep has to stay the same: how numbers look, the order of keys, and how long a text is.
pub mod words;

pub use regex::{Captures, Regex};
use serde::Serialize;
use serde_json::{ser::Formatter, Map, Number, Value};
use std::io;
use unicode_normalization::UnicodeNormalization;

/// Something is not as the tool expects it. The client only hears that the call did not work.
#[derive(Debug, PartialEq)]
pub struct Wrong;
pub type Result<T> = std::result::Result<T, Wrong>;
impl<E: std::error::Error> From<E> for Wrong {
    fn from(_: E) -> Self {
        Wrong
    }
}
pub fn ensure(ok: bool) -> Result<()> {
    ok.then_some(()).ok_or(Wrong)
}

const SAFE: u64 = 1 << 53;
struct Numbers;
impl Formatter for Numbers {
    fn write_f64<W: ?Sized + io::Write>(&mut self, w: &mut W, n: f64) -> io::Result<()> {
        w.write_all(ryu_js::Buffer::new().format(n).as_bytes())
    }
    fn write_u64<W: ?Sized + io::Write>(&mut self, w: &mut W, n: u64) -> io::Result<()> {
        if n > SAFE {
            return self.write_f64(w, n as f64);
        }
        write!(w, "{n}")
    }
    fn write_i64<W: ?Sized + io::Write>(&mut self, w: &mut W, n: i64) -> io::Result<()> {
        if n.unsigned_abs() > SAFE {
            return self.write_f64(w, n as f64);
        }
        write!(w, "{n}")
    }
}
/// `JSON.stringify`
pub fn text<T: Serialize + ?Sized>(v: &T) -> String {
    let mut out = Vec::new();
    let mut to = serde_json::Serializer::with_formatter(&mut out, Numbers);
    v.serialize(&mut to).expect("a value can always be written");
    String::from_utf8(out).expect("it is written as UTF-8")
}
/// `JSON.stringify` with two spaces for each level, for people to read.
pub fn pretty(v: &Value) -> String {
    fn all(out: &mut String, v: &Value, depth: usize) {
        let line = |out: &mut String, depth| {
            out.push('\n');
            out.extend(std::iter::repeat_n("  ", depth));
        };
        let next = |out: &mut String, at: usize| {
            out.push_str(if at > 0 { "," } else { "" });
            line(out, depth + 1);
        };
        match v {
            Value::Array(list) if !list.is_empty() => {
                out.push('[');
                for (at, v) in list.iter().enumerate() {
                    next(out, at);
                    all(out, v, depth + 1);
                }
                line(out, depth);
                out.push(']');
            }
            Value::Object(map) if !map.is_empty() => {
                out.push('{');
                for (at, (k, v)) in map.iter().enumerate() {
                    next(out, at);
                    out.push_str(&text(k));
                    out.push_str(": ");
                    all(out, v, depth + 1);
                }
                line(out, depth);
                out.push('}');
            }
            v => out.push_str(&text(v)),
        }
    }
    let mut out = String::new();
    all(&mut out, v, 0);
    out
}
/// `JSON.parse`
pub fn parse(text: &str) -> Result<Value> {
    Ok(ordered(serde_json::from_str(text)?))
}
/// Keys that are whole numbers come first, from the smallest on.
fn index(key: &str) -> Option<u32> {
    let plain = key == "0" || !key.starts_with('0');
    let digits = !key.is_empty() && key.bytes().all(|b| b.is_ascii_digit());
    key.parse().ok().filter(|n| plain && digits && *n != u32::MAX)
}
pub fn object(entries: impl IntoIterator<Item = (String, Value)>) -> Value {
    let mut map = Map::new();
    for (k, v) in entries {
        map.insert(k, v);
    }
    Value::Object(sorted(map))
}
fn sorted(map: Map<String, Value>) -> Map<String, Value> {
    if !map.keys().any(|k| index(k).is_some()) {
        return map;
    }
    let (mut first, rest): (Vec<_>, Vec<_>) =
        map.into_iter().partition(|(k, _)| index(k).is_some());
    first.sort_by_key(|(k, _)| index(k));
    first.into_iter().chain(rest).collect()
}
pub fn ordered(v: Value) -> Value {
    match v {
        Value::Object(map) => {
            Value::Object(sorted(map.into_iter().map(|(k, v)| (k, ordered(v))).collect()))
        }
        Value::Array(list) => Value::Array(list.into_iter().map(ordered).collect()),
        v => v,
    }
}
/// `Object.keys(v ?? {})`
pub fn keys(v: Option<&Value>) -> Vec<String> {
    match v {
        Some(Value::Object(map)) => map.keys().cloned().collect(),
        Some(Value::Array(list)) => (0..list.len()).map(|i| i.to_string()).collect(),
        Some(Value::String(s)) => (0..length(s)).map(|i| i.to_string()).collect(),
        _ => vec![],
    }
}
/// `v[key]`. Nothing can be read from null and from what is not there.
pub fn get<'a>(v: Option<&'a Value>, key: &str) -> Result<Option<&'a Value>> {
    match v {
        None | Some(Value::Null) => Err(Wrong),
        Some(Value::Object(map)) => Ok(map.get(key)),
        Some(Value::Array(list)) => Ok(index(key).and_then(|i| list.get(i as usize))),
        _ => Ok(None),
    }
}
/// `v?.[key]`
pub fn maybe<'a>(v: Option<&'a Value>, key: &str) -> Option<&'a Value> {
    get(v, key).ok().flatten()
}
pub fn list<'a>(v: Option<&'a Value>) -> Result<&'a Vec<Value>> {
    v.and_then(Value::as_array).ok_or(Wrong)
}
/// Leaves out what is not there, as `JSON.stringify` does.
pub fn row<const N: usize>(entries: [(&str, Option<Value>); N]) -> Value {
    object(entries.into_iter().filter_map(|(k, v)| Some((k.to_owned(), v?))))
}
pub fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(n)) => n.as_f64().is_some_and(|n| n != 0.0),
        Some(Value::String(s)) => !s.is_empty(),
        Some(_) => true,
    }
}
/// `String(v)` for what a key can be made of.
pub fn name(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::String(s)) => s.clone(),
        Some(Value::Object(_)) => "[object Object]".into(),
        Some(v) => text(v),
    }
}
pub fn number(n: f64) -> Value {
    if n.fract() == 0.0 && n.abs() <= SAFE as f64 {
        return Value::from(n as i64);
    }
    Number::from_f64(n).map_or(Value::Null, Value::Number)
}
/// `Number(text)`
pub fn to_number(text: &str) -> Option<f64> {
    let text = trim(text);
    let (head, radix) = (text.get(..2).unwrap_or_default().to_lowercase(), text.get(2..));
    let radix = match (&*head, radix) {
        ("0x", Some(rest)) => Some((rest, 16)),
        ("0o", Some(rest)) => Some((rest, 8)),
        ("0b", Some(rest)) => Some((rest, 2)),
        _ => None,
    };
    if let Some((digits, radix)) = radix {
        let digits: Option<Vec<u32>> = digits.chars().map(|c| c.to_digit(radix)).collect();
        let digits = digits.filter(|d| !d.is_empty())?;
        return Some(digits.iter().fold(0.0, |n, d| n * f64::from(radix) + f64::from(*d)));
    }
    if text.is_empty() {
        return Some(0.0);
    }
    // Rust also reads `inf` and `nan` in other forms.
    let bare = text.trim_start_matches(['+', '-']);
    let plain = bare.starts_with(|c: char| c.is_ascii_digit() || c == '.');
    (plain && bare.len() + 1 >= text.len()).then(|| text.parse().ok())?
}
pub fn is_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}
pub fn trim(text: &str) -> &str {
    text.trim_matches(is_space)
}
pub fn trim_end(text: &str) -> &str {
    text.trim_end_matches(is_space)
}
/// The number of UTF-16 units, which is what `length` counts.
pub fn length(text: &str) -> usize {
    if text.is_ascii() {
        return text.len();
    }
    text.chars().map(char::len_utf16).sum()
}
/// `slice(0, most)`, but never through the middle of a character.
pub fn cut(text: &str, most: usize) -> &str {
    let mut left = most;
    for (at, c) in text.char_indices() {
        if c.len_utf16() > left {
            return &text[..at];
        }
        left -= c.len_utf16();
    }
    text
}
/// `split(/\r?\n/)`
pub fn lines(text: &str) -> impl Iterator<Item = &str> {
    let mut parts = text.split('\n').peekable();
    std::iter::from_fn(move || {
        let part = parts.next()?;
        let last = parts.peek().is_none();
        Some(if last { part } else { part.strip_suffix('\r').unwrap_or(part) })
    })
}
/// The lines between which `^` and `$` stand in a pattern with the flag `m`.
pub fn rows(text: &str) -> impl Iterator<Item = &str> {
    text.split(['\n', '\r', '\u{2028}', '\u{2029}'])
}
/// Compares two texts as `sort()` does.
pub fn order(a: &str, b: &str) -> std::cmp::Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}
/// Compares two texts as people sort them: capital letters and accents only decide between texts that
/// are the same without them. With `numbers`, 10 comes after 9. Close to `localeCompare`.
pub fn compare(a: &str, b: &str, numbers: bool) -> std::cmp::Ordering {
    keys_of(a, numbers).cmp(&keys_of(b, numbers))
}
type Weights = (Vec<(usize, String)>, Vec<u32>, Vec<bool>);
fn keys_of(text: &str, numbers: bool) -> Weights {
    const SIGNS: &str = " _-,;:!?.'\"()[]{}@*/\\&#%`^+<=>|~$";
    let (mut main, mut accents, mut capitals) = (vec![], vec![], vec![]);
    let mut chars = text.nfd().peekable();
    while let Some(c) = chars.next() {
        if ('\u{300}'..='\u{36f}').contains(&c) {
            accents.pop();
            accents.push(c as u32);
            continue;
        }
        let crossed = matches!(c, 'đ' | 'Đ');
        let plain = if crossed { 'd'.to_string() } else { c.to_lowercase().collect() };
        capitals.push(c.is_uppercase());
        accents.push(u32::from(crossed));
        if numbers && c.is_ascii_digit() {
            let mut number = plain;
            while let Some(more) = chars.next_if(char::is_ascii_digit) {
                number.push(more);
            }
            let number = number.trim_start_matches('0').to_owned();
            main.push((1000 + number.len(), number));
            continue;
        }
        let place = SIGNS.find(c).unwrap_or(match c {
            '0'..='9' => 1000,
            c if c.is_alphanumeric() => 1 << 20,
            // Emojis and other signs come before every number.
            _ => 900,
        });
        main.push((place, plain));
    }
    (main, accents, capitals)
}
/// A sign as a part of a pattern in which it only stands for itself.
pub fn escaped(c: char) -> String {
    regex::escape(c.encode_utf8(&mut [0; 4]))
}
/// A pattern with the meaning that it has in JavaScript.
pub fn pattern(source: &str) -> Regex {
    Regex::new(&translated(source)).unwrap_or_else(|e| panic!("{source}: {e}"))
}
/// The same as text, for a program that knows more kinds of patterns.
pub fn translated(source: &str) -> String {
    let mut out = String::new();
    // With the flag `s`, a dot stands for the end of a line as well.
    let flags = source.strip_prefix("(?").and_then(|x| x.split_once(')')).map_or("", |x| x.0);
    let whole = flags.contains('s') && flags.chars().all(|c| c.is_ascii_lowercase());
    let (mut chars, mut set) = (source.chars(), false);
    while let Some(c) = chars.next() {
        match c {
            '\\' => match chars.next().expect("a sign after it") {
                'w' => out += "[A-Za-z0-9_]",
                'd' => out += "[0-9]",
                's' => out += r"[\s\x{FEFF}--\x{85}]",
                'S' => out += r"[[^\s\x{FEFF}]\x{85}]",
                'b' => out += r"(?-u:\b)",
                '/' => out.push('/'),
                other => {
                    out.push('\\');
                    out.push(other);
                }
            },
            '.' if !set && !whole => out += r"[^\n\r\x{2028}\x{2029}]",
            c => {
                // Within a set, these have a meaning of their own only in Rust.
                if set && matches!(c, '[' | '&' | '~') {
                    out.push('\\');
                }
                set = (set || c == '[') && c != ']';
                out.push(c);
            }
        }
    }
    out
}
#[macro_export]
macro_rules! pattern {
    ($source:expr) => {{
        static OWN: std::sync::LazyLock<$crate::Regex> =
            std::sync::LazyLock::new(|| $crate::pattern($source));
        &*OWN
    }};
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn numbers_look_as_in_javascript() {
        let shown = |s: &str| text(&parse(s).unwrap());
        assert_eq!(shown("[1.0,1e3,-0.0,0.1,1e21,1e-7]"), "[1,1000,0,0.1,1e+21,1e-7]");
        assert_eq!(shown("12345678901234567890"), "12345678901234567000");
        assert_eq!(shown("-9007199254740993"), "-9007199254740992");
        assert_eq!(text(&number(f64::NAN)), "null");
        assert_eq!(text(&json!("a\u{1}\u{2028}/\"")), "\"a\\u0001\u{2028}/\\\"\"");
    }
    #[test]
    fn number_keys_come_first() {
        let v = parse(r#"{"b":1,"10":2,"9":{"z":1,"0":2},"01":3,"a":4,"b":5}"#).unwrap();
        assert_eq!(text(&v), r#"{"9":{"0":2,"z":1},"10":2,"b":5,"01":3,"a":4}"#);
        assert_eq!(keys(Some(&v)), ["9", "10", "b", "01", "a"]);
    }
    #[test]
    fn texts_are_sorted_as_people_do() {
        let mut all =
            ["b", "B", "a10", "ế", "a9", "e", "đ", "A9", "d", "ez", "z", "_", "dz", "a b"];
        all.sort_by(|a, b| compare(a, b, false));
        let wanted = ["_", "a b", "a10", "a9", "A9", "b", "B", "d", "đ", "dz", "e", "ế", "ez", "z"];
        assert_eq!(all, wanted);
        all.sort_by(|a, b| compare(a, b, true));
        assert_eq!(all[2..5], ["a9", "A9", "a10"]);
    }
    #[test]
    fn a_text_is_turned_into_a_number() {
        for (text, n) in [("1e3", 1000.0), (" 12 ", 12.0), ("0x1F", 31.0), (".5", 0.5), ("5.", 5.0)]
        {
            assert_eq!(to_number(text), Some(n), "{text}");
        }
        for text in ["1_000", "abc", "inf", "nan", "+-1", "0x", "1 2", "--1"] {
            assert_eq!(to_number(text), None, "{text}");
        }
        assert_eq!(to_number(""), Some(0.0));
    }
    #[test]
    fn texts_are_measured_and_cut_in_units() {
        assert_eq!((length("a😀b"), length("xin chào")), (4, 8));
        assert_eq!((cut("a😀b", 2), cut("a😀b", 3), cut("ab", 9)), ("a", "a😀", "ab"));
        assert_eq!(trim("\u{feff} a \u{a0}"), "a");
        assert_eq!(lines("a\r\nb\r\n\r").collect::<Vec<_>>(), ["a", "b", "\r"]);
    }
    #[test]
    fn a_pattern_means_the_same() {
        // Letters outside of English are no word signs, and a dot stops at every kind of line end.
        assert!(!pattern(r"^\w+$").is_match("chào"));
        assert!(pattern(r"\bto\b").is_match("đto"));
        assert_eq!(pattern(r"a.*").find("ab\u{2028}c").unwrap().as_str(), "ab");
        assert_eq!(
            pattern(r"(?is)A.*b").find("a\r\n\u{2028}bc").unwrap().as_str(),
            "a\r\n\u{2028}b"
        );
        assert!(!pattern(r"(?i)A.b").is_match("a\nb") && !pattern(r"(?:s).b").is_match("s\nb"));
        assert!(pattern(r"^[\w.[-]+$").is_match("a.[-"));
        assert!(pattern(r"^\s$").is_match("\u{feff}") && !pattern(r"^\s$").is_match("\u{85}"));
        assert!(pattern(r"^[\s\S]{4}$").is_match("\u{85}\n\u{2028}x"));
    }
    #[test]
    fn reading_from_nothing_is_wrong() {
        let v = json!({ "a": null, "l": [5] });
        assert!(get(get(Some(&v), "a").unwrap(), "x").is_err());
        assert!(get(get(Some(&v), "b").unwrap(), "x").is_err());
        assert_eq!(get(get(Some(&v), "l").unwrap(), "0"), Ok(Some(&json!(5))));
        assert_eq!(row([("a", None), ("b", Some(json!(1)))]), json!({ "b": 1 }));
    }
}
