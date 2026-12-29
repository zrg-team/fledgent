//! What went wrong, as a code that everybody can read in their own language.
use crate::contracts::english;
use fledgent_js as js;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::fmt;

pub type Params = Map<String, Value>;
/// Old records and errors of the system have only a text. `text` is the English one, for whoever
/// does not know the code.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(untagged)]
pub enum Text {
    Plain(String),
    Coded {
        code: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        params: Option<Params>,
        text: String,
    },
}
impl Text {
    pub fn shown(&self) -> &str {
        match self {
            Text::Plain(text) | Text::Coded { text, .. } => text,
        }
    }
    pub fn code(&self) -> Option<&str> {
        match self {
            Text::Plain(_) => None,
            Text::Coded { code, .. } => Some(code),
        }
    }
    pub fn is_empty(&self) -> bool {
        self.shown().is_empty()
    }
}
impl Default for Text {
    fn default() -> Self {
        Text::Plain(String::new())
    }
}
/// Fills in `{name}` for each name that is known.
pub fn filled(text: &str, params: Option<&Params>) -> String {
    let value = |found: &js::Captures| match params.and_then(|p| p.get(&found[1])) {
        Some(value) => js::name(Some(value)),
        None => found[0].to_owned(),
    };
    js::pattern!(r"\{(\w+)\}").replace_all(text, value).into_owned()
}
/// A text of a catalog. The plural forms are for numbers, which a code never depends on.
pub fn entry(v: &Value) -> &str {
    v.as_str().or_else(|| v["other"].as_str()).unwrap_or_default()
}
fn build(code: &str, params: Option<Params>) -> Option<Text> {
    let text = filled(entry(english().groups["errors"].get(code)?), params.as_ref());
    Some(Text::Coded { code: code.to_owned(), params, text })
}
pub fn message(code: &str) -> Text {
    message_with(code, None)
}
pub fn message_with(code: &str, params: Option<Params>) -> Text {
    build(code, params).unwrap_or_else(|| panic!("the catalogs have no text for {code}"))
}
/// Codes of other programs. A text that is not a code is passed through.
pub fn from_code(value: &str, params: Option<Params>) -> Text {
    build(value, params).unwrap_or_else(|| Text::Plain(value.to_owned()))
}
/// Says why something failed. The reason stays a code, so that both parts can be translated.
pub fn because(code: &str, reason: &Text) -> Text {
    let detail = |text: &str| Params::from_iter([("detail".to_owned(), Value::from(text))]);
    let Text::Coded { text, .. } = message_with(code, Some(detail(reason.shown()))) else {
        unreachable!("a message has a code")
    };
    let params = match reason {
        Text::Plain(reason) => detail(reason),
        Text::Coded { code, params, .. } => {
            let mut all = params.clone().unwrap_or_default();
            all.insert("detail".into(), code.as_str().into());
            all
        }
    };
    Text::Coded { code: code.to_owned(), params: Some(params), text }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Fault(pub Text);
pub type Res<T> = Result<T, Fault>;
impl Fault {
    pub fn is(&self, code: &str) -> bool {
        self.0.code() == Some(code)
    }
}
impl fmt::Display for Fault {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(self.0.shown())
    }
}
/// Only wrong input has no words of its own.
impl From<js::Wrong> for Fault {
    fn from(_: js::Wrong) -> Self {
        Fault(message("invalidInput"))
    }
}
macro_rules! from_system {
    ($($kind:ty),+) => {$(
        impl From<$kind> for Fault {
            fn from(e: $kind) -> Self {
                Fault(Text::Plain(e.to_string()))
            }
        }
    )+};
}
from_system!(std::io::Error, rusqlite::Error, serde_json::Error);
/// `fault!("nameTaken")`, or `fault!("clientNotFound", client = "codex")`
#[macro_export]
macro_rules! fault {
    ($code:literal $(, $name:ident = $value:expr)*) => {
        $crate::fault::Fault($crate::note!($code $(, $name = $value)*))
    };
}
/// The same as a text that is shown but stops nothing.
#[macro_export]
macro_rules! note {
    ($code:literal) => { $crate::fault::message($code) };
    ($code:literal $(, $name:ident = $value:expr)+) => {{
        let mut params = $crate::fault::Params::new();
        $(params.insert(stringify!($name).to_owned(), serde_json::json!($value));)+
        $crate::fault::message_with($code, Some(params))
    }};
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::sources;
    use serde_json::json;
    fn shown(text: &Text) -> String {
        js::text(text)
    }
    #[test]
    fn a_message_has_its_code_and_an_english_text() {
        let e = fault!("clientNotFound", client = "codex");
        let v = serde_json::to_value(&e.0).unwrap();
        assert_eq!(
            (&v["code"], &v["params"]),
            (&json!("clientNotFound"), &json!({"client":"codex"}))
        );
        assert!(e.to_string().contains("codex") && !e.to_string().contains('{'));
        assert!(!shown(&fault!("nameTaken").0).contains("params"));
    }
    #[test]
    fn a_reason_stays_a_code() {
        let plain = because("testFailed", &Text::Plain("no space".into()));
        assert_eq!(serde_json::to_value(plain).unwrap()["params"], json!({ "detail": "no space" }));
        let coded = because("testFailed", &fault!("clientNotFound", client = "codex").0);
        let v = serde_json::to_value(&coded).unwrap();
        assert_eq!(v["params"], json!({ "client": "codex", "detail": "clientNotFound" }));
        assert!(coded
            .shown()
            .contains(message_with("clientNotFound", v["params"].as_object().cloned()).shown()));
    }
    #[test]
    fn unknown_names_stay_as_they_are() {
        let params = json!({ "a": 1, "b": "x" });
        assert_eq!(filled("{a}-{b}-{c}-{ a}", params.as_object()), "1-x-{c}-{ a}");
        assert_eq!(from_code("something else", None), Text::Plain("something else".into()));
    }
    /// Every code in the sources has a text, and gets each name that the text has.
    #[test]
    fn every_code_has_a_text() {
        let used = js::pattern(r#"\b(?:fault|note)!\(\s*"(\w+)"((?:[^()]|\([^()]*\))*)\)"#);
        let mut seen = 0;
        let known = &english().groups["errors"];
        for text in sources() {
            for m in used.captures_iter(&text) {
                let entry =
                    entry(known.get(&m[1]).unwrap_or_else(|| panic!("no text for {}", &m[1])));
                for name in js::pattern(r"\{(\w+)\}").captures_iter(entry) {
                    let given = js::pattern(&format!(r"\b{} =", &name[1]));
                    assert!(given.is_match(&m[2]), "{} does not say its {}", &m[1], &name[1]);
                }
                seen += 1;
            }
        }
        assert!(seen > 3);
    }
}
