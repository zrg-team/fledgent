//! The environment for a program in a terminal, as if the user had opened that terminal. The app
//! itself can have been started by npm, or by an agent.
use crate::home::World;
use fledgent_js as js;

/// A session of a client leaves these to its commands. A new session must not find them.
fn of_session(name: &str) -> bool {
    js::pattern!(
        r"^(?:CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_(?:ENTRYPOINT|EXECPATH|SSE_PORT|TMPDIR|(?:SESSION|CHILD|STARTER|MESSAGING|BRIDGE)_\w+)|CODEX_(?:THREAD_ID|INTERNAL_\w+|SANDBOX\w*|CI|MANAGED_\w+)|FLEDGENT_(?:SESSION_\w+|MCP_PIPE|TERMINAL|LOCALE)|NODE_NO_WARNINGS)$"
    )
    .is_match(name)
}
/// npm leaves its own settings to the programs that it starts. Another npm would follow them.
fn of_npm(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    name.starts_with("npm_") || name == "init_cwd"
}
pub fn clean(world: &World) -> Vec<(String, String)> {
    let by_npm = world.vars().any(|(name, _)| name.eq_ignore_ascii_case("npm_lifecycle_event"));
    let kept = world.vars().filter(|(name, _)| !of_session(name) && !(by_npm && of_npm(name)));
    kept.map(|(k, v)| (k.to_owned(), v.to_owned())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    #[test]
    fn what_a_session_leaves_behind_is_not_passed_on() {
        let names = |given: &[&str]| {
            let desk = Desk::new("env");
            let vars = given.iter().map(|name| (name.to_string(), "1".to_owned()));
            let left = clean(&World::new(desk.0.clone(), vars).unwrap());
            left.into_iter().map(|(name, _)| name).collect::<Vec<_>>()
        };
        let session =
            ["CLAUDECODE", "CLAUDE_CODE_SESSION_ID", "CODEX_SANDBOX", "FLEDGENT_TERMINAL"];
        assert_eq!(names(&session), [""; 0]);
        let own = ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "FLEDGENT_HOME", "Path"];
        assert_eq!(names(&own), own);
        // Only npm itself leaves them behind. A user can have set one on purpose.
        assert_eq!(names(&["npm_config_registry"]), ["npm_config_registry"]);
        assert_eq!(names(&["INIT_CWD", "NPM_LIFECYCLE_EVENT", "npm_config_x"]), [""; 0]);
    }
}
