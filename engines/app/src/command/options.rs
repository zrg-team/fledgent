//! The words of a command line. They follow the same rules as `parseArgs` of Node.
use crate::{
    fault,
    fault::{Fault, Res, Text},
    types::Client,
};
use std::collections::{HashMap, HashSet, VecDeque};

/// An option that needs a value.
const TEXTS: &[&str] = &[
    "root",
    "name",
    "client",
    "model",
    "effort",
    "source",
    "agent",
    "member",
    "search",
    "interval",
    "app-session",
    "task-id",
    "limit",
    "task",
    "resume",
    "folder",
    "query",
    "with",
    "rest",
    "on-demand",
    "files",
    "agree",
    "no-key",
];
const FLAGS: &[&str] = &[
    "unlock-stdin",
    "confirm-usage",
    "allow-risk",
    "user",
    "fork",
    "optimize",
    "bash-only",
    "auto",
    "no-browser",
    "no-git",
    "keep",
    "keeps",
    "all",
    "demo",
    "plan",
    "join",
    "help",
];
#[derive(Default, Debug)]
pub struct Options {
    pub words: Vec<String>,
    texts: HashMap<&'static str, String>,
    flags: HashSet<&'static str>,
}
/// The words that a command takes. They are the same in every language.
pub fn usage(words: impl Into<String>) -> Fault {
    Fault(Text::Plain(words.into()))
}
impl Options {
    pub fn read(line: Vec<String>) -> Res<Self> {
        let mut all = Options::default();
        let mut line = VecDeque::from(line);
        while let Some(word) = line.pop_front() {
            if word == "--" {
                all.words.extend(line);
                break;
            }
            let Some(option) = word.strip_prefix("--") else {
                if word.len() > 1 && word.starts_with('-') {
                    return Err(fault!("optionUnknown", name = word));
                }
                all.words.push(word);
                continue;
            };
            let (name, value) = match option.split_once('=') {
                Some((name, value)) => (name, Some(value.to_owned())),
                None => (option, None),
            };
            if let Some(name) = FLAGS.iter().find(|x| **x == name) {
                if value.is_some() {
                    return Err(fault!("optionNoValue", name = format!("--{name}")));
                }
                all.flags.insert(name);
                continue;
            }
            let Some(name) = TEXTS.iter().find(|x| **x == name) else {
                return Err(fault!("optionUnknown", name = format!("--{name}")));
            };
            // The next option is not the value of this one. `--name=-x` is clear.
            let next = |line: &mut VecDeque<String>| {
                let is_option = |word: &String| word.len() > 1 && word.starts_with('-');
                line.pop_front_if(|word| !is_option(word))
            };
            let value = value.or_else(|| next(&mut line));
            let none = || fault!("optionNeedsValue", name = format!("--{name}"));
            all.texts.insert(name, value.ok_or_else(none)?);
        }
        Ok(all)
    }
    pub fn text(&self, name: &str) -> Option<&str> {
        self.texts.get(name).map(String::as_str)
    }
    /// A text that is not empty.
    pub fn some(&self, name: &str) -> Option<&str> {
        self.text(name).filter(|text| !text.is_empty())
    }
    /// Several names with commas between them.
    pub fn names(&self, name: &str) -> Vec<String> {
        let all = self.text(name).unwrap_or_default().split(',').map(str::trim);
        all.filter(|name| !name.is_empty()).map(str::to_owned).collect()
    }
    pub fn is(&self, name: &str) -> bool {
        self.flags.contains(name)
    }
    pub fn word(&self, at: usize) -> &str {
        self.words.get(at).map_or("", String::as_str)
    }
    /// The words after the command that are not empty.
    pub fn rest(&self) -> Vec<&str> {
        self.words.iter().skip(1).map(String::as_str).filter(|word| !word.is_empty()).collect()
    }
    pub fn client(&self) -> Res<Option<Client>> {
        self.text("client").map(client).transpose()
    }
}
pub fn client(name: &str) -> Res<Client> {
    Client::of(name).ok_or_else(|| fault!("invalidInput"))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn read(line: &[&str]) -> Res<Options> {
        Options::read(line.iter().map(|word| word.to_string()).collect())
    }
    #[test]
    fn options_can_stand_anywhere() {
        let o = read(&["run", "--task", "Fix it", "--fork", "--client=codex", "x"]).unwrap();
        assert_eq!((o.word(0), o.word(1), o.word(2)), ("run", "x", ""));
        assert_eq!((o.text("task"), o.text("root")), (Some("Fix it"), None));
        assert!(o.is("fork") && !o.is("user"));
        assert_eq!(o.client().unwrap(), Some(Client::Codex));
    }
    #[test]
    fn after_two_dashes_everything_is_a_word() {
        let o = read(&["skill", "--", "--task", "-x"]).unwrap();
        assert_eq!(o.rest(), ["--task", "-x"]);
    }
    #[test]
    fn a_value_is_never_another_option() {
        assert_eq!(read(&["--name=-x"]).unwrap().text("name"), Some("-x"));
        assert_eq!(read(&["--name", "-"]).unwrap().text("name"), Some("-"));
        assert_eq!(read(&["--name="]).unwrap().some("name"), None);
        for line in [&["--name", "--fork"][..], &["--name"], &["--fork=1"], &["-x"], &["--other"]] {
            let e = read(line).unwrap_err();
            let own = e.0.code().is_some_and(|code| code.starts_with("option"));
            assert!(own && e.0.shown().contains(line[0].split('=').next().unwrap()), "{e}");
        }
        assert!(client("gemini").unwrap_err().is("invalidInput"));
    }
}
