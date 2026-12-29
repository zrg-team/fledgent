//! Where each client keeps what it remembers, and whether it does. Sources:
//! code.claude.com/docs/en/memory, learn.chatgpt.com/docs/customization/memories with the source of
//! Codex 0.180.0, and opencode.ai/v2/docs/instructions. OpenCode has no memory of its own.
use super::{
    guides::memory_folder,
    settings::{object, settings, Dict},
};
use crate::{
    home::{there, World},
    paths::{join, resolve},
    project::repo_of,
};
use fledgent_js as js;
use serde::Serialize;

#[derive(Serialize, Debug, PartialEq)]
pub struct Project {
    pub id: String,
    pub root: String,
    /// The repository it belongs to, which is where Claude Code keeps the memories.
    pub base: String,
    pub off: bool,
}
/// What `engines/memory` has to know.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Setup {
    pub projects: Vec<Project>,
    pub claude: String,
    pub claude_state: String,
    pub claude_on: bool,
    pub claude_dir: Option<String>,
    pub codex: String,
    pub codex_dir: String,
    pub codex_on: bool,
    pub opencode: String,
    pub opencode_claude: Option<String>,
}
/// `agents` are the IDs and folders of the projects.
pub fn setup(world: &World, agents: impl IntoIterator<Item = (String, String)>) -> Setup {
    let claude = world.claude();
    let own = settings(&join(&[&claude, "settings.json"]));
    let never = world.is("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1");
    let wanted = |set: &Dict| set.get("autoMemoryEnabled").and_then(|v| v.as_bool());
    let claude_on = !never && wanted(&own) != Some(false);
    // The settings of a project count more than those of the user.
    let on = |root: &str| {
        let names = ["settings.local.json", "settings.json"];
        let here = names.iter().find_map(|name| wanted(&settings(&join(&[root, ".claude", name]))));
        !never && here.unwrap_or(claude_on)
    };
    let codex = world.codex();
    let set = settings(&join(&[&codex, "config.toml"]));
    let version = object(set.get("memories")).get("version").map(|v| js::name(Some(v)));
    let version = version.filter(|v| v != "null").unwrap_or_default().replacen('v', "", 1);
    let first = join(&[&codex, "memories"]);
    // A new installation starts with version 2, and an old one keeps what it has.
    let old = if version.is_empty() { there(&first) } else { version == "1" };
    let flag = |name: &str| world.is(name, "1") || world.is(name, "true");
    let reads =
        !flag("OPENCODE_DISABLE_CLAUDE_CODE") && !flag("OPENCODE_DISABLE_CLAUDE_CODE_PROMPT");
    let project = |(id, root): (String, String)| {
        // The folder of a project can be gone while the app still knows it.
        let base = repo_of(&root).unwrap_or_else(|_| root.clone());
        Project { off: !on(&root), base, id, root }
    };
    Setup {
        projects: agents.into_iter().map(project).collect(),
        claude,
        claude_state: world.claude_state(),
        claude_on,
        claude_dir: memory_folder(world, &own).map(|dir| resolve(&[&dir])),
        codex_dir: if old { first } else { join(&[&codex, "memories_v2"]) },
        codex,
        codex_on: object(set.get("features")).get("memories") == Some(&true.into()),
        opencode: world.opencode(),
        opencode_claude: reads.then(|| join(&[&world.home, ".claude", "CLAUDE.md"])),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{world, Desk};
    #[test]
    fn a_client_remembers_unless_it_is_turned_off() {
        let desk = Desk::new("remember");
        std::fs::create_dir_all(desk.at("shop/.git")).unwrap();
        let of = |vars: &[(&str, &str)]| {
            let all = ["shop", "gone"].map(|name| (name.to_owned(), desk.at(name)));
            setup(&world(&desk, vars), all)
        };
        let s = of(&[]);
        assert_eq!((s.claude_on, s.codex_on, s.claude_dir), (true, false, None));
        assert_eq!(s.codex_dir, desk.at(".codex/memories_v2"));
        assert_eq!(s.opencode_claude, Some(desk.at(".claude/CLAUDE.md")));
        // A project whose folder is gone is still one.
        assert_eq!((&s.projects[0].base, s.projects[0].off), (&desk.at("shop"), false));
        assert_eq!(s.projects[1].base, desk.at("gone"));
        desk.write(
            ".claude/settings.json",
            r#"{"autoMemoryEnabled":false,"autoMemoryDirectory":"~/mem"}"#,
        );
        desk.write("shop/.claude/settings.json", r#"{"autoMemoryEnabled":true}"#);
        let s = of(&[("OPENCODE_DISABLE_CLAUDE_CODE_PROMPT", "true")]);
        assert_eq!((s.claude_on, s.claude_dir), (false, Some(desk.at("mem"))));
        assert_eq!(s.projects.iter().map(|p| p.off).collect::<Vec<_>>(), [false, true]);
        assert_eq!(s.opencode_claude, None);
        desk.write("shop/.claude/settings.local.json", r#"{"autoMemoryEnabled":false}"#);
        assert!(of(&[]).projects[0].off);
        let s = of(&[("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")]);
        assert!(!s.claude_on && s.projects[0].off);
    }
    #[test]
    fn codex_keeps_the_version_that_it_started_with() {
        let desk = Desk::new("codex-memory");
        let dir = || setup(&world(&desk, &[]), []).codex_dir;
        let (first, second) = (desk.at(".codex/memories"), desk.at(".codex/memories_v2"));
        assert_eq!(dir(), second);
        std::fs::create_dir_all(&first).unwrap();
        assert_eq!(dir(), first);
        for (version, wanted) in [("2", &second), ("'v1'", &first), ("'v2'", &second)] {
            let config = format!("[features]\nmemories = true\n[memories]\nversion = {version}\n");
            desk.write(".codex/config.toml", &config);
            assert_eq!(dir(), *wanted, "{version}");
        }
        assert!(setup(&world(&desk, &[]), []).codex_on);
    }
}
