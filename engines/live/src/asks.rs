//! What a session wants to know from the user, as its client writes it down. Nothing is shortened to
//! one line here: whoever answers has to see all of it.
use serde::Serialize;
use serde_json::Value;

/// More than any client allows. A log can hold anything.
const MOST: usize = 12;

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum AsksKind {
    /// The agent has questions of its own.
    Question,
    /// The client asks before it does something. Its choices are only on its screen.
    Approval,
    /// The agent wants to begin with its plan.
    Plan,
}
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Asks {
    /// Another one after it has another ID.
    pub id: String,
    pub kind: AsksKind,
    /// The session goes on without an answer, and the next message is one.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub message: bool,
    pub title: Option<String>,
    pub about: Option<String>,
    /// What it is about: the command, or the plan.
    pub text: Option<String>,
    pub questions: Vec<Choice>,
}
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Choice {
    pub header: Option<String>,
    pub text: String,
    /// Several of the options can be chosen.
    pub many: bool,
    /// An answer in other words is possible too.
    pub own: bool,
    pub options: Vec<Pick>,
}
#[derive(Serialize, Clone, PartialEq, Debug)]
pub struct Pick {
    pub label: String,
    pub about: Option<String>,
}
impl Asks {
    pub fn new(kind: AsksKind) -> Self {
        let (title, about, text) = (None, None, None);
        let (id, message) = (String::new(), false);
        Asks { id, kind, message, title, about, text, questions: vec![] }
    }
    /// The questions in a call, in the words of any client. None when there is none to answer.
    pub fn questions(list: &Value) -> Option<Self> {
        let list = list.as_array()?.iter().take(MOST);
        let questions: Vec<_> = list.filter_map(choice).collect();
        let some = !questions.is_empty();
        some.then(|| Asks { questions, ..Asks::new(AsksKind::Question) })
    }
    pub fn plan(text: Option<&str>) -> Self {
        Asks { text: text.map(|s| cut(s, 20_000)), ..Asks::new(AsksKind::Plan) }
    }
    /// The first question, for a place with one line.
    pub fn first(&self) -> Option<&str> {
        self.questions.first().map(|q| &*q.text)
    }
}
fn cut(text: &str, most: usize) -> String {
    let text = text.trim();
    match text.char_indices().nth(most) {
        Some((at, _)) => text[..at].to_owned() + "…",
        None => text.to_owned(),
    }
}
fn word(of: &Value, names: &[&str], most: usize) -> Option<String> {
    let found = names.iter().find_map(|name| of[*name].as_str());
    found.map(|s| cut(s, most)).filter(|s| !s.is_empty())
}
fn choice(q: &Value) -> Option<Choice> {
    let pick = |o: &Value| {
        let plain = o.as_str().map(|s| cut(s, 400)).filter(|s| !s.is_empty());
        let label = plain.or_else(|| word(o, &["label"], 400))?;
        Some(Pick { label, about: word(o, &["description"], 1000) })
    };
    let options = q["options"].as_array().map(Vec::as_slice).unwrap_or_default();
    Some(Choice {
        text: word(q, &["question", "title"], 4000)?,
        header: word(q, &["header"], 100),
        many: ["multiSelect", "multiple"].iter().any(|name| q[*name] == true),
        own: true,
        options: options.iter().take(MOST).filter_map(pick).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn reads_the_questions_of_every_client() {
        let asks = Asks::questions(&json!([
            { "question": "Which color?", "header": "Color", "multiSelect": true,
              "options": [{ "label": "Red", "description": "Warm" }, { "label": "Blue" }, 7] },
            { "title": "Which name?", "options": ["Ann", " ", "Bo"], "multiple": false },
            { "title": "Anything else?", "options": null },
            { "header": "nothing to ask" },
        ]))
        .unwrap();
        let [color, name, other] = &asks.questions[..] else { panic!("{asks:?}") };
        assert_eq!((&*color.text, color.many, color.options.len()), ("Which color?", true, 2));
        assert_eq!(color.options[0].about.as_deref(), Some("Warm"));
        assert_eq!((name.many, &*name.options[1].label), (false, "Bo"));
        assert!(other.options.is_empty() && other.own);
        assert_eq!(asks.first(), Some("Which color?"));
        assert_eq!(Asks::questions(&json!([])), None);
        assert_eq!(Asks::questions(&json!("no")), None);
        assert_eq!(Asks::questions(&Value::Null), None);
    }
    #[test]
    fn keeps_the_whole_text_up_to_a_limit() {
        let plan = Asks::plan(Some(&"đ".repeat(20_001))).text.unwrap();
        assert_eq!(plan.chars().count(), 20_001);
        assert!(plan.ends_with('…'));
        assert_eq!(
            Asks::plan(Some("# Plan\n\n1. One\n")).text.as_deref(),
            Some("# Plan\n\n1. One")
        );
    }
}
