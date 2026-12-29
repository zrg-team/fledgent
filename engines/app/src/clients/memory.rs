//! Where each client keeps what it remembers, and whether it does. Its own file says so.
use super::{own, settings::Dict};
use crate::{helpers::fields, home::World, project::repo_of, types::Client};
use serde_json::json;

/// A project: its ID, its folder, and whether all clients use one memory for it.
pub type Shares = (String, String, bool);
/// What `engines/memory` has to know.
pub fn setup(world: &World, agents: impl IntoIterator<Item = Shares>) -> Dict {
    let project = |(id, root, share): Shares| {
        // The folder of a project can be gone while the app still knows it.
        let base = repo_of(&root).unwrap_or_else(|_| root.clone());
        fields(json!({ "id": id, "root": root, "base": base, "share": share }))
    };
    let mut projects: Vec<Dict> = agents.into_iter().map(project).collect();
    let mut all = Dict::new();
    for client in Client::ALL {
        all.extend(own(*client).memory(world, &mut projects));
    }
    all.insert("projects".into(), json!(projects));
    all
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{world, Desk};
    use serde_json::Value;
    #[test]
    fn a_client_remembers_unless_it_is_turned_off() {
        let desk = Desk::new("remember");
        std::fs::create_dir_all(desk.at("shop/.git")).unwrap();
        let of = |vars: &[(&str, &str)]| {
            let all = ["shop", "gone"].map(|name| (name.to_owned(), desk.at(name), false));
            Value::Object(setup(&world(&desk, vars), all))
        };
        let s = of(&[]);
        assert_eq!((&s["claudeOn"], &s["codexOn"]), (&json!(true), &json!(false)));
        assert_eq!(
            (&s["claudeDir"], &s["codexDir"]),
            (&Value::Null, &json!(desk.at(".codex/memories_v2")))
        );
        assert_eq!(s["opencodeClaude"], desk.at(".claude/CLAUDE.md"));
        // A project whose folder is gone is still one.
        let [shop, gone] = [&s["projects"][0], &s["projects"][1]];
        assert_eq!((&shop["base"], &shop["off"]), (&json!(desk.at("shop")), &json!(false)));
        assert_eq!(gone["base"], desk.at("gone"));
        desk.write(
            ".claude/settings.json",
            r#"{"autoMemoryEnabled":false,"autoMemoryDirectory":"~/mem"}"#,
        );
        desk.write("shop/.claude/settings.json", r#"{"autoMemoryEnabled":true}"#);
        let s = of(&[("OPENCODE_DISABLE_CLAUDE_CODE_PROMPT", "true")]);
        assert_eq!((&s["claudeOn"], &s["claudeDir"]), (&json!(false), &json!(desk.at("mem"))));
        let off = |s: &Value| [s["projects"][0]["off"] == true, s["projects"][1]["off"] == true];
        assert_eq!((off(&s), &s["opencodeClaude"]), ([false, true], &Value::Null));
        desk.write("shop/.claude/settings.local.json", r#"{"autoMemoryEnabled":false}"#);
        assert!(off(&of(&[]))[0]);
        let s = of(&[("CLAUDE_CODE_DISABLE_AUTO_MEMORY", "1")]);
        assert!(s["claudeOn"] == false && off(&s)[0]);
    }
}
