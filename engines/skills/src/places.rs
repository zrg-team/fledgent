//! The folders where the clients look for skills.
use serde::Deserialize;
use std::path::{Path, PathBuf};

pub const CLIENTS: [&str; 3] = ["claude", "codex", "opencode"];

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub enum Scope {
    Repo,
    User,
}
impl Scope {
    pub fn name(self) -> &'static str {
        match self {
            Scope::Repo => "repo",
            Scope::User => "user",
        }
    }
}
/// Where the clients keep their settings on this machine.
#[derive(Deserialize, Default, Clone)]
pub struct Homes {
    pub home: String,
    pub claude: String,
    pub codex: String,
    pub opencode: String,
}
pub struct Place {
    pub scope: Scope,
    pub dir: PathBuf,
    /// The folder as the user knows it.
    pub label: String,
    /// The clients that read it by themselves.
    pub clients: &'static [&'static str],
}
pub fn repo(root: &Path) -> Vec<Place> {
    let place = |label: &str, clients| Place {
        scope: Scope::Repo,
        dir: root.join(label),
        label: label.to_owned(),
        clients,
    };
    vec![
        place(".claude/skills", &["claude", "opencode"]),
        place(".agents/skills", &["codex", "opencode"]),
        place(".opencode/skills", &["opencode"]),
    ]
}
pub fn user(homes: &Homes) -> Vec<Place> {
    let home = Path::new(&homes.home);
    let place = |dir: PathBuf, clients| {
        let label = match dir.strip_prefix(home) {
            Ok(rest) => format!("~/{}", rest.to_string_lossy().replace('\\', "/")),
            Err(_) => dir.to_string_lossy().into_owned(),
        };
        Place { scope: Scope::User, dir, label, clients }
    };
    vec![
        place(Path::new(&homes.claude).join("skills"), &["claude", "opencode"]),
        place(home.join(".agents").join("skills"), &["codex", "opencode"]),
        place(Path::new(&homes.codex).join("skills"), &["codex"]),
        place(Path::new(&homes.opencode).join("skills"), &["opencode"]),
    ]
}
/// The fewest folders that all the chosen clients read.
pub fn targets(places: Vec<Place>, clients: &[String]) -> Vec<Place> {
    let wants = |c: &str| clients.iter().any(|x| x == c);
    let shared = wants("claude") || wants("codex");
    let mut left: Vec<&str> = Vec::new();
    let mut out = Vec::new();
    for p in places {
        let own = p.clients[0];
        let new = wants(own) && !left.contains(&own) && (own != "opencode" || !shared);
        if new {
            left.push(own);
            out.push(p);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn opencode_shares_the_folders_of_the_others() {
        let pick = |list: &[&str]| {
            let list: Vec<_> = list.iter().map(|s| s.to_string()).collect();
            targets(repo(Path::new("/r")), &list).into_iter().map(|p| p.label).collect::<Vec<_>>()
        };
        assert_eq!(pick(&["claude", "codex", "opencode"]), [".claude/skills", ".agents/skills"]);
        assert_eq!(pick(&["codex", "opencode"]), [".agents/skills"]);
        assert_eq!(pick(&["opencode"]), [".opencode/skills"]);
    }
}
