//! What the command line shows, in the language of whoever reads it.
use crate::{
    contracts::{english, Texts, ALL},
    fault::{entry, filled, Params, Text},
    home::World,
    types::Client,
};
use fledgent_js as js;
use serde_json::Value;
use std::borrow::Cow;

/// The name of a language, and its texts.
#[derive(Clone, Copy)]
pub struct Say(&'static str, &'static Texts);

/// The language that the system is shown in, such as `en-US` or `vi_VN.UTF-8`.
fn system(world: &World) -> String {
    #[cfg(windows)]
    {
        use windows_sys::Win32::Globalization::{GetUserPreferredUILanguages, MUI_LANGUAGE_NAME};
        let _ = world;
        // All that the user prefers, each one with a zero at its end.
        let (mut names, mut size, mut count) = ([0u16; 256], 256, 0);
        let done = unsafe {
            let names = names.as_mut_ptr();
            GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &mut count, names, &mut size)
        };
        let first = names.split(|c| *c == 0).next().filter(|_| done != 0);
        String::from_utf16_lossy(first.unwrap_or_default())
    }
    #[cfg(not(windows))]
    {
        let names = ["LC_ALL", "LC_MESSAGES", "LANG"];
        names.iter().find_map(|name| world.var(name)).unwrap_or_default().to_owned()
    }
}
/// A number with a mark between the thousands, and one before the decimals.
fn grouped(n: f64, marks: &[String; 2]) -> String {
    let text = js::text(&js::number(n));
    let (whole, rest) = text.split_at(text.find('.').unwrap_or(text.len()));
    let mut out = String::new();
    for (at, c) in whole.chars().enumerate() {
        if at > 0 && (whole.len() - at) % 3 == 0 && !out.ends_with('-') {
            out += &marks[0];
        }
        out.push(c);
    }
    out + &rest.replace('.', &marks[1])
}
impl Say {
    /// The app passes its own language on. In another terminal the one of the system is used. An
    /// agent gets English, like everything else that it reads.
    pub fn new(world: &World) -> Self {
        let chosen = world.var("FLEDGENT_LOCALE").and_then(Self::named);
        let own = chosen.or_else(|| match world.var("FLEDGENT_SESSION_AGENT") {
            Some(_) => None,
            None => Self::named(&system(world)),
        });
        own.unwrap_or_else(Self::english)
    }
    /// The language with a name such as `vi` or `en-US`, if there are texts in it.
    pub fn named(name: &str) -> Option<Self> {
        let name = name.to_lowercase();
        let (name, texts) = ALL.texts.get_key_value(name.split(['-', '_', '.']).next()?)?;
        Some(Say(name, texts))
    }
    pub fn language(&self) -> &'static str {
        self.0
    }
    pub fn english() -> Self {
        Say("en", english())
    }
    fn fill(&self, text: &Value, params: Option<&Params>) -> String {
        let count = params.and_then(|p| p.get("count")).and_then(Value::as_f64);
        // English has another form for one, and Vietnamese has only one form.
        let one = text.get("one").and_then(Value::as_str).filter(|_| count == Some(1.0));
        let text = one.unwrap_or_else(|| entry(text));
        let Some((params, count)) = params.zip(count) else { return filled(text, params) };
        let mut params = params.clone();
        params.insert("count".into(), grouped(count, &self.1.marks).into());
        filled(text, Some(&params))
    }
    /// `say("drive.title", …)`, by the same names as in the interface.
    pub fn say(&self, key: &str, params: Value) -> String {
        let (group, name) = key.split_once('.').expect("a text has a group");
        self.fill(&self.1.groups[group][name], params.as_object())
    }
    /// What only this client has to say about something.
    pub fn own(&self, client: Client, name: &str) -> Option<String> {
        Some(self.fill(self.1.groups.get(client.name())?.get(name)?, None))
    }
    /// What went wrong. The reason in it can be a code, too.
    pub fn problem(&self, text: &Text) -> String {
        let Text::Coded { code, params, text } = text else { return text.shown().to_owned() };
        let errors = &self.1.groups["errors"];
        let reason = params.as_ref().and_then(|p| p.get("detail")).and_then(Value::as_str);
        let reason = reason.and_then(|reason| errors.get(reason));
        let params = params.as_ref().map(|params| {
            let Some(reason) = reason else { return Cow::Borrowed(params) };
            let mut params = params.clone();
            params.insert("detail".into(), "".into());
            let detail = js::trim(&self.fill(reason, Some(&params))).to_owned();
            params.insert("detail".into(), detail.into());
            Cow::Owned(params)
        });
        errors.get(code).map_or_else(|| text.clone(), |text| self.fill(text, params.as_deref()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{fault::because, note, testing::sources};
    use serde_json::json;
    fn say(vars: &[(&str, &str)]) -> Say {
        let vars = vars.iter().map(|(name, value)| (name.to_string(), value.to_string()));
        Say::new(&World::new(std::env::temp_dir().to_string_lossy().into(), vars).unwrap())
    }
    fn both() -> (Say, Say) {
        (say(&[("FLEDGENT_LOCALE", "en")]), say(&[("FLEDGENT_LOCALE", "vi")]))
    }
    #[test]
    fn numbers_and_plurals_follow_the_language() {
        let (en, vi) = both();
        assert_eq!(en.say("drive.limited", json!({ "count": 1 })), "At most 1 call.");
        assert_eq!(en.say("drive.limited", json!({ "count": 12345 })), "At most 12,345 calls.");
        assert_eq!(vi.say("drive.limited", json!({ "count": 12345 })), "Tối đa 12.345 lượt gọi.");
        assert_eq!(en.say("drive.question", json!({ "number": 1234 })), "Question 1234");
        assert_eq!(grouped(-123.0, &en.1.marks), "-123");
        assert_eq!(grouped(-1234.5, &en.1.marks), "-1,234.5");
        assert_eq!(grouped(-1234.5, &vi.1.marks), "-1.234,5");
    }
    #[test]
    fn a_problem_is_translated_with_its_reason() {
        let text = because("terminalNotStarted", &note!("folderUnavailable"));
        let (en, vi) = both();
        for say in [&en, &vi] {
            let shown = say.problem(&text);
            assert!(!shown.contains('{') && !shown.contains("folderUnavailable"), "{shown}");
            assert!(shown.contains(entry(&say.1.groups["errors"]["folderUnavailable"])));
        }
        assert_ne!(en.problem(&text), vi.problem(&text));
        assert_eq!(en.problem(&Text::Plain("Own words".into())), "Own words");
    }
    #[test]
    fn an_agent_gets_english_unless_the_app_says_otherwise() {
        let title = |say: &Say| say.say("drive.improve", Value::Null);
        let (en, vi) = both();
        assert_ne!(title(&en), title(&vi));
        let agent = ("FLEDGENT_SESSION_AGENT", "ra-1");
        assert_eq!(title(&say(&[agent, ("LANG", "vi_VN.UTF-8")])), title(&en));
        assert_eq!(title(&say(&[agent, ("FLEDGENT_LOCALE", "vi")])), title(&vi));
        assert_eq!(title(&say(&[agent, ("FLEDGENT_LOCALE", "xx")])), title(&en));
    }
    /// A name that is missing would only be noticed when somebody gets to see it.
    #[test]
    fn every_name_has_a_text_in_each_language() {
        let used = js::pattern(r#"\bsay\(\s*"(\w+)\.(\w+)""#);
        let mut seen = 0;
        for text in sources() {
            for m in used.captures_iter(&text) {
                for (locale, all) in &ALL.texts {
                    let known =
                        all.groups.get(&m[1]).is_some_and(|group| group.contains_key(&m[2]));
                    assert!(known, "{locale} has no {}.{}", &m[1], &m[2]);
                }
                seen += 1;
            }
        }
        assert!(seen > 10, "{seen}");
    }
}
