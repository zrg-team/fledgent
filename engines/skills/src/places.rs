//! The folders where the clients look for skills.
use crate::clients::own;
use fledgent_clients::{Client, Each};
use serde::Deserialize;
use std::path::{Path, PathBuf};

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
/// The home folder, and where each client keeps its settings on this machine.
#[derive(Deserialize, Default, Clone)]
pub struct Homes {
    pub home: String,
    #[serde(flatten)]
    pub own: Each<String>,
}
impl Homes {
    pub fn of(&self, client: Client) -> &Path {
        Path::new(&self.own[client])
    }
    /// The folder that several clients have agreed on.
    pub fn shared(&self) -> PathBuf {
        Path::new(&self.home).join(".agents").join("skills")
    }
}
#[derive(Clone)]
pub struct Place {
    pub scope: Scope,
    pub dir: PathBuf,
    /// The folder as the user knows it.
    pub label: String,
    /// The clients that read it by themselves, first the one it belongs to.
    pub clients: Vec<Client>,
}
/// Every folder once. It belongs to the first client that names it.
fn places(scope: Scope, folders: impl Fn(Client) -> Vec<(PathBuf, String)>) -> Vec<Place> {
    let mut out: Vec<Place> = vec![];
    for client in Client::ALL.iter().copied() {
        for (dir, label) in folders(client) {
            match out.iter_mut().find(|p| p.dir == dir) {
                Some(place) => place.clients.push(client),
                None => out.push(Place { scope, dir, label, clients: vec![client] }),
            }
        }
    }
    out
}
pub fn repo(root: &Path) -> Vec<Place> {
    places(Scope::Repo, |client| {
        let folders = own(client).in_project().iter();
        folders.map(|label| (root.join(label), label.to_string())).collect()
    })
}
pub fn user(homes: &Homes) -> Vec<Place> {
    let label = |dir: &Path| match dir.strip_prefix(&homes.home) {
        Ok(rest) => format!("~/{}", rest.to_string_lossy().replace('\\', "/")),
        Err(_) => dir.to_string_lossy().into_owned(),
    };
    places(Scope::User, |client| {
        let folders = own(client).of_user(homes).into_iter();
        folders.map(|dir| (dir.clone(), label(&dir))).collect()
    })
}
/// The fewest folders that all the chosen clients read.
pub fn targets(places: &[Place], clients: &[Client]) -> Vec<Place> {
    let mut out: Vec<Place> = vec![];
    for client in Client::ALL.iter().filter(|c| clients.contains(c)) {
        let reads = |p: &&Place| p.clients.contains(client);
        if !out.iter().any(|p| reads(&p)) {
            let its = places.iter().find(|p| p.clients[0] == *client);
            out.extend(its.or_else(|| places.iter().find(reads)).cloned());
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn clients_share_folders_where_they_can() {
        use Client::*;
        let labels = |list: Vec<Place>| list.into_iter().map(|p| p.label).collect::<Vec<_>>();
        let all = repo(Path::new("/r"));
        let readers: Vec<_> = all.iter().map(|p| (&*p.label, &*p.clients)).collect();
        let want: [(_, &[_]); 3] = [
            (".claude/skills", &[Claude, Opencode]),
            (".agents/skills", &[Codex, Opencode]),
            (".opencode/skills", &[Opencode]),
        ];
        assert_eq!(readers, want);
        let pick = |list: &[Client]| labels(targets(&all, list));
        assert_eq!(pick(&[Claude, Codex, Opencode]), [".claude/skills", ".agents/skills"]);
        assert_eq!(pick(&[Codex, Opencode]), [".agents/skills"]);
        assert_eq!(pick(&[Opencode]), [".opencode/skills"]);

        let homes = Homes { home: "/h".into(), own: Each::new(|c| format!("/h/.{c}")) };
        let all = user(&homes);
        let shown =
            ["~/.claude/skills", "~/.agents/skills", "~/.codex/skills", "~/.opencode/skills"];
        assert_eq!(labels(all.clone()), shown);
        assert_eq!(labels(targets(&all, &[Codex])), ["~/.agents/skills"]);
        assert_eq!(labels(targets(&all, &[Opencode])), ["~/.opencode/skills"]);
        assert_eq!(all[0].clients, [Claude, Opencode]);
        // Claude Code can have another folder. OpenCode does not follow it there.
        let own = Each::new(|c| if c == Claude { "/cc".into() } else { format!("/h/.{c}") });
        let moved = user(&Homes { home: "/h".into(), own });
        assert_eq!((&*moved[0].dir, &*moved[0].clients), (Path::new("/cc/skills"), &[Claude][..]));
    }
}
