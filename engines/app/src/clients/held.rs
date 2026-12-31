//! What the settings of a client have rules for. Only the client itself can apply them, so the
//! servers and skills that they name stay with it when others are loaded on demand.
use crate::contracts::OWN_SERVERS;
use fledgent_js as js;

#[derive(Default, Clone, Debug, PartialEq)]
pub struct Held {
    /// It would refuse the server of Fledgent as well.
    pub all: bool,
    /// Names of tools as `SERVER_TOOL`, in which `*` stands for anything.
    pub tools: Vec<String>,
    /// Names of skills, also with `*`.
    pub skills: Vec<String>,
}
impl Held {
    pub fn server(&self, name: &str) -> bool {
        self.all || self.tools.iter().any(|rule| touches(rule, name))
    }
    pub fn skill(&self, name: &str) -> bool {
        let fits = |rule: &String| match rule.split_once('*') {
            Some((start, _)) => name.starts_with(start),
            None => rule == name,
        };
        self.all || self.skills.iter().any(fits)
    }
    /// A rule that forbids these tools. It can be so wide that it forbids those of Fledgent too.
    pub fn forbid(&mut self, rule: String) {
        self.all |= rule.contains('*') && OWN_SERVERS.iter().any(|own| touches(&rule, own));
        self.tools.push(rule);
    }
    /// Text with names of tools such as `mcp__SERVER__TOOL`, which can also be a pattern.
    pub fn mentions(&mut self, text: &str) {
        for found in js::pattern!(r"mcp__([\w-]*)").captures_iter(text) {
            self.tools.push(tool_of(&found[1]));
        }
    }
    /// The head of a file that describes an agent of the client. Such an agent has only what is
    /// named there, so everything that is named has to come from the client.
    pub fn agent(&mut self, head: &str) {
        self.mentions(head);
        let mut part = "";
        for line in head.lines() {
            let (own, rest) = match line.split_once(':') {
                Some((key, rest)) if !line.starts_with([' ', '\t', '-', '#']) => (key.trim(), rest),
                _ => (part, line),
            };
            part = own;
            let names = js::pattern!(r"[\w*-]+").find_iter(rest).map(|m| m.as_str().to_owned());
            match own {
                "skills" => self.skills.extend(names),
                "mcpServers" | "mcp_servers" => self.tools.extend(names.map(|n| format!("{n}_*"))),
                "tools" | "permission" => self.tools.extend(names.filter(|n| n.contains('_'))),
                _ => {}
            }
        }
    }
}
/// `docs__read` as `docs_read`, and `docs` as `docs_*`.
pub fn tool_of(name: &str) -> String {
    match name.split_once("__") {
        Some((server, tool)) => format!("{server}_{tool}"),
        None if name.is_empty() => "*".into(),
        None => format!("{name}_*"),
    }
}
fn touches(rule: &str, server: &str) -> bool {
    let own = format!("{server}_");
    match rule.split_once('*') {
        Some((start, _)) => own.starts_with(start) || start.starts_with(&own),
        None => rule.starts_with(&own),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn held(set: impl FnOnce(&mut Held)) -> Held {
        let mut held = Held::default();
        set(&mut held);
        held
    }
    #[test]
    fn a_rule_holds_the_server_that_it_names() {
        for rule in ["docs_read", "docs_*", "do*", "*", "docs_re*"] {
            let one = held(|h| h.tools.push(rule.into()));
            assert!(one.server("docs"), "{rule}");
        }
        for rule in ["docs2_*", "other_docs", "doc_*", "docs"] {
            let one = held(|h| h.tools.push(rule.into()));
            assert!(!one.server("docs"), "{rule}");
        }
        assert!(!Held::default().server("docs") && !Held::default().skill("alpha"));
    }
    #[test]
    fn a_wide_ban_also_counts_for_fledgent() {
        assert!(held(|h| h.forbid("*".into())).all);
        assert!(held(|h| h.forbid("fledgent_*".into())).all);
        assert!(!held(|h| h.forbid("docs_*".into())).all);
        // An allowed tool of Fledgent holds nothing.
        assert!(!held(|h| h.mentions("mcp__fledgent__Bash")).server("docs"));
    }
    #[test]
    fn hooks_and_agents_name_tools() {
        let hook = held(|h| h.mentions(r#"{"matcher":"mcp__docs__.*|mcp__web-search__find"}"#));
        assert!(hook.server("docs") && hook.server("web-search") && !hook.server("other"));
        assert!(held(|h| h.mentions("mcp__.*__write")).server("anything"));
        let agent = held(|h| {
            h.agent("name: x\nskills: alpha, beta\nmcpServers:\n  - docs\ntools: Read, mcp__web__find\n")
        });
        assert!(agent.skill("alpha") && agent.skill("beta") && !agent.skill("x"));
        assert!(agent.server("docs") && agent.server("web") && !agent.server("alpha"));
        let rules = held(|h| h.agent("tools:\n  linear_*: false\n  write: false\n"));
        assert!(rules.server("linear") && !rules.server("write"));
    }
}
