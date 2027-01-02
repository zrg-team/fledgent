//! A project as it is in its files.
use crate::form::{about, prose, rules, skill, Kind};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashMap};

/// The number in `project.json`. A file with a higher one is only read.
pub const FORMAT: u64 = 1;
/// The text of each file, by its path from the folder of the project, with forward slashes.
pub type Texts = BTreeMap<String, String>;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Skill {
    pub name: String,
    pub description: String,
    pub body: String,
}
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Project {
    pub instructions: Option<String>,
    pub rules: Vec<String>,
    pub skills: Vec<Skill>,
    /// What `project.json` has, without its format number: name, icon, checks, apps and documents.
    pub about: Map<String, Value>,
}

/// Why a file is not used or not written.
#[derive(Clone, Debug, PartialEq)]
pub enum Why {
    /// It is a link, or lies behind one.
    Link,
    /// It is larger than `LIMIT`.
    Large,
    NotText,
    /// The marks of a conflict are not complete, or come from a program that we do not know.
    Marks,
    Json,
    /// The head of a skill is no YAML, or it never ends.
    Head,
    /// Such a name or path is not possible.
    Name,
    /// Another skill has this name already.
    Twice,
    /// The skill has no text.
    Empty,
    /// A newer version of Fledgent wrote it.
    Newer,
    /// A file is in the place of a folder, or the other way round.
    Folder,
    /// Another program holds it.
    Held,
    Denied,
    Full,
    /// Somebody writes it again and again.
    Busy,
    /// It has another text than the app.
    Changed,
    Missing,
    /// The folder of the project is not there, as with a drive that is not connected.
    Away,
    /// The app does not know this file.
    Added,
    /// The app and somebody else have changed the same text, and both are kept.
    Both,
    /// A text is longer than the app can use.
    Long,
    /// There are more skills than a project can have.
    Many,
    /// The name in the head is not the one of the folder.
    Differs,
    /// A field has a value that the app can not use.
    Value,
    /// It has a key, and others would see it.
    Key,
    /// A source control does not leave it out as it should.
    Open,
    /// What the system says.
    Other(String),
}
impl Why {
    /// A name that stays the same, for texts in every language.
    pub fn code(&self) -> &'static str {
        match self {
            Why::Link => "link",
            Why::Large => "large",
            Why::NotText => "notText",
            Why::Marks => "marks",
            Why::Json => "json",
            Why::Head => "head",
            Why::Name => "name",
            Why::Twice => "twice",
            Why::Empty => "empty",
            Why::Newer => "newer",
            Why::Folder => "folder",
            Why::Held => "held",
            Why::Denied => "denied",
            Why::Full => "full",
            Why::Busy => "busy",
            Why::Changed => "changed",
            Why::Missing => "missing",
            Why::Away => "away",
            Why::Added => "added",
            Why::Both => "both",
            Why::Long => "long",
            Why::Many => "many",
            Why::Differs => "differs",
            Why::Value => "value",
            Why::Key => "key",
            Why::Open => "open",
            Why::Other(_) => "other",
        }
    }
    /// One of each kind.
    pub fn all() -> impl Iterator<Item = Self> {
        use Why::*;
        let all = [
            Link, Large, NotText, Marks, Json, Head, Name, Twice, Empty, Newer, Folder, Held,
            Denied, Full, Busy, Changed, Missing, Away, Added, Both, Long, Many, Differs, Value,
            Key, Open,
        ];
        all.into_iter().chain([Other(String::new())])
    }
}
/// What is wrong with a file. The first line is 1, and 0 means the whole file.
#[derive(Clone, Debug, PartialEq)]
pub struct Problem {
    pub file: String,
    pub line: usize,
    pub why: Why,
}

/// Windows keeps these names for devices, whatever comes after a dot.
fn is_device(name: &str) -> bool {
    let numbered = |start: &str| {
        name.strip_prefix(start).is_some_and(|n| n.len() == 1 && n.as_bytes()[0].is_ascii_digit())
    };
    matches!(name, "con" | "prn" | "aux" | "nul") || numbered("com") || numbered("lpt")
}
/// Small letters, digits and dashes, as in `packages/contracts`.
pub(crate) fn is_name(name: &str) -> bool {
    name.len() <= 48
        && name.starts_with(|c: char| c.is_ascii_lowercase())
        && name.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}
impl Skill {
    /// The text of its `SKILL.md`, in the form that every client reads.
    pub fn text(&self) -> String {
        skill::fresh(self)
    }
}
/// Where a skill lies. A name that Windows does not allow gets a sign that no name has.
pub fn path_of(skill: &str) -> String {
    format!("skills/{skill}{}/SKILL.md", if is_device(skill) { "_" } else { "" })
}
/// The folder of a skill.
pub(crate) fn folder_of(path: &str) -> Option<&str> {
    path.strip_prefix("skills/")?.strip_suffix("/SKILL.md").filter(|name| !name.contains('/'))
}
/// What a file has when the app has nothing more for it. One that is missing could also have been
/// cleaned away, so these files stay and are empty. A skill goes with its file.
pub fn emptied(path: &str) -> Option<&'static str> {
    folder_of(path).is_none().then_some("")
}

impl Project {
    /// The same project without what a file can not keep: spaces around a text and other line ends.
    pub fn plain(&self) -> Self {
        let skill = |s: &Skill| Skill {
            name: s.name.clone(),
            description: prose::lines(&s.description).trim_end_matches('\n').to_owned(),
            body: prose::bare(&s.body),
        };
        let about = Value::Object(self.about.clone());
        let mut skills: Vec<Skill> = self.skills.iter().map(skill).collect();
        skills.sort_by(|a, b| a.name.cmp(&b.name));
        Project {
            instructions: self.instructions.as_deref().map(prose::bare).filter(|s| !s.is_empty()),
            rules: rules::distinct(self.rules.iter().map(|rule| rules::line(rule))),
            skills,
            about: about::known(&about),
        }
    }
    /// The files as they are made when there are none. A file without anything in it is left out.
    pub fn texts(&self) -> Texts {
        let mut all = Texts::new();
        if let Some(text) = &self.instructions {
            all.insert(prose::PATH.into(), prose::bare(text) + "\n");
        }
        if !self.rules.is_empty() {
            all.insert(rules::PATH.into(), rules::fresh(&self.rules));
        }
        if !self.about.is_empty() {
            all.insert(about::PATH.into(), about::fresh(&self.about));
        }
        all.extend(self.skills.iter().map(|s| (path_of(&s.name), skill::fresh(s))));
        all.retain(|_, text| !text.trim().is_empty());
        all
    }
    /// What the files say. One that can not be read is left out and named.
    pub fn read(texts: &Texts) -> (Self, Vec<Problem>) {
        let (mut p, mut problems) = (Project::default(), vec![]);
        let mut wrong = |file: &str, (why, line): (Why, usize)| {
            problems.push(Problem { file: file.to_owned(), line, why })
        };
        let mut skills: Vec<(&str, Skill)> = vec![];
        for (path, text) in texts {
            match Kind::of(path) {
                Some(Kind::Prose) => {
                    p.instructions = Some(prose::bare(text)).filter(|s| !s.is_empty())
                }
                Some(Kind::Rules) => p.rules = rules::read(text),
                Some(Kind::About) => match about::read(text) {
                    Ok(about) => p.about = about::known(&about),
                    Err(e) => wrong(path, e),
                },
                Some(Kind::Skill) => match skill::read(path, text) {
                    Ok(s) => skills.push((path, s)),
                    Err(e) => wrong(path, e),
                },
                None => wrong(path, (Why::Name, 0)),
            }
        }
        // The one in the folder with its name counts.
        let mut first: HashMap<String, usize> = HashMap::new();
        for (i, (path, s)) in skills.iter().enumerate() {
            let own = *path == path_of(&s.name);
            first
                .entry(s.name.clone())
                .and_modify(|at| *at = if own { i } else { *at })
                .or_insert(i);
        }
        for (i, (path, s)) in skills.into_iter().enumerate() {
            if first[&s.name] == i {
                p.skills.push(s);
            } else {
                wrong(path, (Why::Twice, 1));
            }
        }
        p.skills.sort_by(|a, b| a.name.cmp(&b.name));
        problems.sort_by(|a, b| a.file.cmp(&b.file));
        (p, problems)
    }
}
