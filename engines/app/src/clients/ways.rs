//! The two optional features that make the requests of a session smaller. Each works without the
//! other: one replaces built-in tools with Bash, and the other loads MCP servers and skills on demand.
use crate::{
    contracts::LOADER,
    types::{Agent, OnDemand},
};

/// What a session gets from them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ways {
    /// Freehand Bash instead of the tools whose work it can do.
    pub bash: bool,
    pub on_demand: OnDemand,
    /// The client itself loads the skills that Fledgent keeps for the project.
    pub shelf: bool,
}
impl Ways {
    /// A session that changes what its project has needs both, also when they are off otherwise.
    pub fn of(a: &Agent, optimize: bool) -> Self {
        let on_demand = match a.on_demand() {
            OnDemand::Off if optimize => OnDemand::All,
            set => set,
        };
        Ways { bash: optimize || a.uses_freehand(), on_demand, shelf: false }
    }
    /// Its MCP servers and skills come only when it needs them.
    pub fn loads(self) -> bool {
        self.on_demand != OnDemand::Off
    }
    /// It has the two tools that look something up and call a server. A session with Bash that gets nothing
    /// from its client reaches its servers in Bash alone, as it did before these were two features.
    pub fn looks_up(self) -> bool {
        self.loads() && (!self.bash || self.on_demand == OnDemand::All)
    }
    /// It can ask Fledgent for something, in Bash or with a tool of its own.
    pub fn reaches(self) -> bool {
        self.bash || self.loads()
    }
    /// How a session reads a skill from Fledgent.
    pub fn skill(self, name: &str) -> String {
        match self.bash {
            true => format!("freehand skill {name}"),
            false => format!(r#"the find tool of {LOADER} and {{"skill":"{name}"}}"#),
        }
    }
}
