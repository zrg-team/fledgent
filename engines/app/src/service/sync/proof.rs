//! What the project itself says about an instruction. Nothing is started: only the names of files and
//! the scripts of its package.json count.
use crate::{home::there, paths::join};
use fledgent_js as js;
use std::{collections::BTreeSet, fs};

/// A project uses one of each group, and its lock file says which.
const MANAGERS: [&[(&str, &str)]; 2] = [
    &[
        ("package-lock.json", "npm"),
        ("npm-shrinkwrap.json", "npm"),
        ("pnpm-lock.yaml", "pnpm"),
        ("yarn.lock", "yarn"),
        ("bun.lock", "bun"),
        ("bun.lockb", "bun"),
    ],
    &[
        ("uv.lock", "uv"),
        ("poetry.lock", "poetry"),
        ("Pipfile.lock", "pipenv"),
        ("pdm.lock", "pdm"),
    ],
];
pub struct Project {
    root: String,
    /// The package managers that it uses, and the others of the same group.
    managers: Vec<(&'static str, BTreeSet<&'static str>)>,
    scripts: Option<BTreeSet<String>>,
}
impl Project {
    pub fn of(root: &str) -> Self {
        let mut managers = vec![];
        for group in MANAGERS {
            let locked = group.iter().filter(|(file, _)| there(&join(&[root, file])));
            let used: BTreeSet<&str> = locked.map(|(_, name)| *name).collect();
            // With two lock files nobody knows which one is old.
            if let (1, Some(name)) = (used.len(), used.first()) {
                let others = group.iter().map(|(_, other)| *other).filter(|other| other != name);
                managers.push((*name, others.collect()));
            }
        }
        let package = fs::read_to_string(join(&[root, "package.json"])).ok();
        let package = package.and_then(|text| js::parse(text.trim_start_matches('\u{feff}')).ok());
        let names = |v: &serde_json::Value| {
            v["scripts"].as_object().map(|all| all.keys().cloned().collect()).unwrap_or_default()
        };
        Project { root: root.to_owned(), managers, scripts: package.as_ref().map(names) }
    }
    /// Something in this text is not so in the project.
    fn denies(&self, text: &str) -> bool {
        let words: BTreeSet<&str> =
            text.split(|c: char| !(c.is_alphanumeric() || c == '-')).collect();
        let other = |(used, others): &(&'static str, BTreeSet<&'static str>)| {
            !words.contains(used) && others.iter().any(|name| words.contains(name))
        };
        if self.managers.iter().any(other) {
            return true;
        }
        let run = js::pattern!(r"\b(?:npm|pnpm|yarn|bun) run ([\w:.-]*\w)");
        let missing = |all: &BTreeSet<String>| {
            run.captures_iter(text).any(|m| !all.contains(&m[1].to_owned()))
        };
        self.scripts.as_ref().is_some_and(missing) || self.names_no_file(text)
    }
    /// It names a file or a folder that is not there.
    fn names_no_file(&self, text: &str) -> bool {
        let quoted = text.split('`').skip(1).step_by(2);
        let path = |word: &&str| {
            js::pattern!(r"^(?:\./)?[\w.-]+(?:/[\w.-]+)*(?:/|\.[a-zA-Z]\w{0,4})$").is_match(word)
                && word.contains('/')
        };
        quoted.filter(path).any(|word| !there(&join(&[&self.root, word])))
    }
    /// The only one of these texts that is true in this project.
    pub fn right(&self, texts: &[&str]) -> Option<usize> {
        let mut fine = texts.iter().enumerate().filter(|(_, text)| !self.denies(text));
        let (first, _) = fine.next()?;
        (texts.len() > 1 && fine.next().is_none()).then_some(first)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    #[test]
    fn the_project_says_which_side_is_right() {
        let desk = Desk::new("proof");
        desk.write("pnpm-lock.yaml", "");
        desk.write("src/main.ts", "");
        desk.write("package.json", r#"{"scripts":{"test":"x","build:app":"x"}}"#);
        let p = Project::of(&desk.0);
        assert_eq!(p.right(&["Use npm", "Use pnpm"]), Some(1));
        assert_eq!(p.right(&["Run `npm run test`", "Run `pnpm run test`"]), Some(1));
        assert_eq!(p.right(&["pnpm run build:app.", "pnpm run build"]), Some(0));
        assert_eq!(p.right(&["Start in `src/main.ts`", "Start in `src/index.ts`"]), Some(0));
        assert_eq!(p.right(&["Look into `src/`", "Look into `lib/`"]), Some(0));
        // Both are true, or none of them, or nothing in the project says something about it.
        for texts in [["Use pnpm", "Never npm, use pnpm"], ["Use npm", "Use yarn"], ["A", "B"]] {
            assert_eq!(p.right(&texts), None, "{texts:?}");
        }
        assert_eq!(p.right(&["Use `application/json`", "Use `text/plain`"]), None);
        // Two lock files say nothing.
        desk.write("yarn.lock", "");
        assert_eq!(Project::of(&desk.0).right(&["Use npm", "Use pnpm"]), None);
    }
}
