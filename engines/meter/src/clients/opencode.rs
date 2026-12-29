//! OpenCode has no plan of its own, so there is nothing to ask.
use super::Own;

pub struct Opencode;
impl Own for Opencode {
    /// SkillOpt-Sleep runs it in a folder of its own, and it always keeps a log.
    fn practice(&self, dir: &str) -> bool {
        dir.contains("skillopt_sleep_opencode_")
    }
}
