//! What the tests of this library share. Nothing here is left to luck: the made-up projects come from
//! a fixed row of numbers.
#![allow(dead_code)]
use fledgent_files::{Place, Project, Skill};
use serde_json::{json, Value};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering},
};

/// An empty folder that is gone after the test.
pub struct Desk(pub PathBuf);
impl Desk {
    pub fn new(name: &str) -> Self {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let n = NEXT.fetch_add(1, Ordering::Relaxed);
        let own = format!("fledgent-files-{}-{n}-{name}", std::process::id());
        let dir = std::env::temp_dir().join(own);
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Desk(fs::canonicalize(dir).unwrap())
    }
    pub fn at(&self, name: &str) -> PathBuf {
        name.split('/').fold(self.0.clone(), |dir, part| dir.join(part))
    }
    pub fn place(&self) -> Place {
        Place::managed(&self.0, "ra-1")
    }
    /// A file of the project, written by somebody else.
    pub fn put(&self, name: &str, text: impl AsRef<[u8]>) -> PathBuf {
        let file = self.file(name);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, text).unwrap();
        file
    }
    pub fn file(&self, name: &str) -> PathBuf {
        self.at(&format!("projects/ra-1/files/{name}"))
    }
    pub fn text(&self, name: &str) -> String {
        fs::read_to_string(self.file(name)).unwrap_or_else(|e| panic!("{name}: {e}"))
    }
    /// The texts that were put aside, because the app went on with its own.
    pub fn kept(&self) -> Vec<String> {
        let list = fs::read_dir(self.at("projects/ra-1/kept")).into_iter().flatten().flatten();
        list.map(|e| fs::read_to_string(e.path()).unwrap()).collect()
    }
    /// What a save has left behind beside the files.
    pub fn left(&self) -> Vec<String> {
        let list = fs::read_dir(self.file("tmp")).into_iter().flatten().flatten();
        list.map(|e| e.file_name().to_string_lossy().into_owned()).collect()
    }
}
impl Drop for Desk {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
/// A link to a folder. Windows allows everybody only a junction.
pub fn link(to: &Path, at: &Path) {
    #[cfg(windows)]
    {
        let plain = |p: &Path| p.to_string_lossy().trim_start_matches(r"\\?\").to_owned();
        let made = std::process::Command::new("cmd")
            .args(["/c", "mklink", "/J", &plain(at), &plain(to)])
            .output()
            .unwrap();
        assert!(made.status.success(), "{}", String::from_utf8_lossy(&made.stderr));
    }
    #[cfg(unix)]
    std::os::unix::fs::symlink(to, at).unwrap();
}

/// Always the same numbers for the same start.
pub struct Row(u64);
impl Row {
    pub fn new(start: u64) -> Self {
        Row(start.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1)
    }
    pub fn below(&mut self, most: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) as usize % most
    }
    pub fn one<'a>(&mut self, of: &[&'a str]) -> &'a str {
        of[self.below(of.len())]
    }
    fn words(&mut self, parts: &[&str], most: usize) -> String {
        (0..1 + self.below(most)).map(|_| self.one(parts)).collect::<Vec<_>>().join(" ")
    }
}
const RULES: &[&str] = &[
    "Luôn dùng pnpm",
    "`npm test`",
    "https://example.org/a#b",
    "never: edit",
    "{a}",
    "- x",
    "* y",
    "1. z",
    "# no title",
    "\"quoted\"",
    "'single'",
    "a  b",
    "😀",
    "[link](docs/a.md)",
    "--- three",
    "\\",
    "| cell |",
    "> said",
    "**bold**",
];
const LINES: &[&str] = &[
    "# Title",
    "---",
    "- one",
    "  - two",
    "",
    "",
    "name: no head",
    "description: |",
    "```sh",
    "```",
    "Bước 1: đun nước",
    "\tTab",
    "trailing  ",
    "<<<<<<< not a conflict",
    "=======",
    "a\\b",
    "#",
    "'",
    "\"",
    "…",
    "{\"a\": 1}",
];
const ABOUT: &[&str] = &[
    "Says: \"use it\" # now",
    "Plain words",
    "true",
    "null",
    "12",
    "2027-01-02",
    "'",
    "\"",
    "- a",
    "ends with:",
    " starts with a space",
    "ends with a space ",
    "two\nlines",
    "a\n\nb",
    "Pha trà, rồi uống",
    "& and *",
    "%",
    "@me",
    "`code`",
    "",
    "!tag",
    "{",
    "[",
    "a: b",
    "a #b",
    "\u{2028}\u{85}\u{7f}",
    "\t",
    "😀",
    "~",
    "?",
    "no",
];
const NAMES: &[&str] = &[
    "tea",
    "nul",
    "con",
    "com1",
    "aux",
    "prn",
    "lpt9",
    "true",
    "null",
    "no",
    "a",
    "make-tea-2",
    "x-",
    "e1",
];
/// A made-up project. Each number gives another one, and always the same.
pub fn project(n: u64) -> Project {
    let mut row = Row::new(n + 1);
    let mut p = Project::default();
    let lines = |row: &mut Row| {
        (0..1 + row.below(30)).map(|_| row.one(LINES)).collect::<Vec<_>>().join("\n")
    };
    if row.below(4) > 0 {
        p.instructions = Some(lines(&mut row));
    }
    for _ in 0..row.below(12) {
        p.rules.push(row.words(RULES, 5));
    }
    for name in NAMES {
        if row.below(4) == 0 {
            let (description, mut body) = (row.words(ABOUT, 3), lines(&mut row));
            // The app has no skill without steps.
            if body.trim().is_empty() {
                body = "Boil".into();
            }
            p.skills.push(Skill { name: (*name).into(), description, body });
        }
    }
    let about = json!({
        "name": row.one(NAMES),
        "icon": { "shape": "owl", "color": "#112233" },
        "checks": ["npm test", row.one(&["cargo test", "npm run lint"])],
        "apps": [{ "id": "site", "brief": row.words(LINES, 9), "skills": ["a"], "tools": [] }],
        "documents": [{ "path": row.one(&["docs", ".", "a/b.md"]), "folder": true }],
    });
    let Value::Object(mut about) = about else { unreachable!() };
    if row.below(3) == 0 {
        about.remove(row.one(&["icon", "checks", "apps", "documents"]));
    }
    p.about = about;
    p
}
pub fn skill(name: &str, body: &str) -> Skill {
    Skill { name: name.into(), description: "Makes tea".into(), body: body.into() }
}
