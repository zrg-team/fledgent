//! Which MCP servers and skills a session of one client gets, and how. This is found out again for
//! each session from what the client has at that moment. Nothing about it is saved, and no settings
//! file changes, so there is nothing to put back when a feature is turned off or a session breaks off.
use super::{
    direct::{self, Direct},
    members::Member,
    own,
    routes::{registry, Entry, Registry},
    settings::Dict,
    shelf,
    ways::Ways,
};
use crate::{
    contracts::{facts, limit},
    fault::Res,
    home::World,
    skills::{self, Named},
    types::{Agent, Client, OnDemand},
};
use fledgent_js as js;
use fledgent_sync::servers::{same, Server};

fn compared(e: &Entry) -> Server<'_> {
    Server {
        client: Client::of(&e.view.origin),
        name: &e.raw,
        preset: e.view.preset.as_deref(),
        key: &e.view.key,
        on: e.view.issue.is_none(),
        shared: false,
        spec: &e.spec,
    }
}
/// Two entries for one server, so a session needs only one of them.
pub fn twins(a: &Entry, b: &Entry) -> bool {
    // A matching executable or endpoint does not make two vault entries interchangeable.
    if a.view.locked == Some(true) || b.view.locked == Some(true) {
        return a.view.key == b.view.key;
    }
    same(&compared(a), &compared(b))
}
impl Entry {
    /// The client starts it by itself, unless a session is told otherwise.
    pub(super) fn starts(&self) -> bool {
        self.view.used == Some(true) || (self.view.used.is_none() && self.view.native.is_some())
    }
}
impl Registry {
    /// A client that refuses the server of Fledgent has to load everything itself.
    pub fn mode(&self, client: Client, set: OnDemand) -> OnDemand {
        match self.held[client].all && set == OnDemand::All {
            true => OnDemand::Off,
            false => set,
        }
    }
    /// The servers that a session of this client reaches through Fledgent.
    pub fn routed(self, client: Client, set: OnDemand) -> Vec<Entry> {
        match self.mode(client, set) {
            OnDemand::Off => vec![],
            OnDemand::Chosen => self.routes.into_iter().filter(|e| e.view.enabled).collect(),
            OnDemand::All => self.on_demand(client),
        }
    }
    fn on_demand(self, client: Client) -> Vec<Entry> {
        let (own, others): (Vec<Entry>, Vec<Entry>) =
            self.routes.into_iter().partition(|e| e.view.origin == client.name());
        let mut all: Vec<Entry> = vec![];
        for e in own.into_iter().filter(Entry::starts) {
            // The client takes the one from the later file. A rule for a name is for both of them.
            let before = all.iter().position(|known| known.raw == e.raw).map(|i| all.remove(i));
            let mut e = e;
            e.view.native = e.view.native.or(before.and_then(|b| b.view.native));
            all.push(e);
        }
        // What the client has comes first, also when it stays with the client: once is enough.
        for e in others.into_iter().filter(|e| e.view.enabled) {
            if !all.iter().any(|known| twins(known, &e)) {
                all.push(e);
            }
        }
        all.retain(|e| e.view.native.is_none() || e.view.origin != client.name());
        // Whoever calls one asks whether it is on. For this session it is.
        all.iter_mut().for_each(|e| e.view.enabled = true);
        all
    }
}

/// Everything that a session of one client needs for its options and its instructions.
pub struct Supply {
    pub ways: Ways,
    /// It gets nothing from the settings of its client. That is how a member works, and a project
    /// from before these were two features.
    pub strict: bool,
    /// The server in the settings of the client that is its own browser. It stays in every session.
    pub browser: Option<Dict>,
    /// The servers that it reaches on demand.
    pub routed: Vec<Entry>,
    /// The servers that the client starts itself in addition to its own.
    pub direct: Vec<Direct>,
    /// The servers in the settings of the client that this session does without, by their names there.
    pub hidden: Vec<String>,
    /// The skills that it reads on demand.
    pub skills: Vec<Named>,
    /// Those of them that the client does not list itself in this session.
    pub hidden_skills: Vec<String>,
    /// The skills that this project does without, in the words of the client.
    pub unused_skills: Vec<String>,
}
impl Supply {
    /// The variables that the settings of its servers name. Not every client passes all of them on.
    pub fn variables(&self) -> Vec<String> {
        let mut all: Vec<String> = vec![];
        let open = self.routed.iter().filter(|e| e.view.locked != Some(true));
        for name in open.flat_map(|e| direct::named(&e.spec)) {
            if !all.contains(&name) {
                all.push(name);
            }
        }
        all
    }
}
/// The skills that a session of this client reads on demand.
pub fn skills(world: &World, a: &Agent, client: Client, set: OnDemand) -> Vec<Named> {
    let all = registry(world, a);
    skills_of(world, a, client, all.mode(client, set), &all)
}
fn unused(a: &Agent, s: &Named) -> bool {
    a.unused_skills.iter().flatten().any(|name| *name == s.name)
}
fn skills_of(
    world: &World,
    a: &Agent,
    client: Client,
    mode: OnDemand,
    all: &Registry,
) -> Vec<Named> {
    // A client that does this well by itself goes on with it, and the user can still call one by its name.
    if mode == OnDemand::Off || (mode == OnDemand::All && facts(client).reads_skills) {
        return vec![];
    }
    let mut found = skills::names(world, a, client).unwrap_or_default();
    found.retain(|s| !unused(a, s));
    if mode == OnDemand::All {
        // Windows allows about 32,000 characters for a whole command line. The client goes on
        // listing the skills that come after these.
        let mut room = limit("maxSkillNames");
        found.retain(|s| {
            let size = js::length(&s.name) + limit("skillNameRoom");
            let fits = s.plain && !all.held[client].skill(&s.name) && size <= room;
            room -= if fits { size } else { 0 };
            fits
        });
    }
    found
}

pub fn supply(
    world: &World,
    a: &Agent,
    client: Client,
    optimize: bool,
    member: Option<&Member>,
) -> Res<Supply> {
    let mut ways = Ways::of(a, optimize);
    let all = registry(world, a);
    match member {
        None => ways.on_demand = all.mode(client, ways.on_demand),
        // The client of a member loads nothing itself, so what it has rules for comes along, too.
        Some(_) if ways.loads() => ways.on_demand = OnDemand::Chosen,
        Some(_) => {}
    }
    ways.shelf = !ways.loads()
        && member.is_none()
        && own(client).takes_skills()
        && shelf::on_it(a).next().is_some();
    let strict = ways.on_demand == OnDemand::Chosen;
    let of_it = |e: &&Entry| e.view.origin == client.name();
    let mut hidden: Vec<String> = match strict {
        true => vec![],
        false => {
            let unused = all.routes.iter().filter(of_it).filter(|e| e.view.used == Some(false));
            unused.map(|e| e.raw.clone()).collect()
        }
    };
    // One that comes from a file of the project could be any program.
    let of_user = |e: &&Entry| e.view.used == Some(true) && e.view.project_file.is_none();
    let browser = all.routes.iter().filter(of_it).filter(of_user);
    let browser =
        browser.map(|e| (&e.raw, &e.spec)).find(|(name, x)| own(client).is_browser(name, x));
    let browser = browser.map(|(_, spec)| spec.clone());
    // The rights of a member only hold in Fledgent, so nothing is handed out around them.
    let direct = match ways.loads() || member.is_some() {
        true => vec![],
        false => direct::servers(world, a, client, &all),
    };
    let mut skills = skills_of(world, a, client, ways.on_demand, &all);
    skills.retain(|s| member.is_none_or(|m| m.skills.from_project(&s.name)));
    let routed = match member {
        Some(m) if ways.loads() => m.routes(world, a)?,
        Some(_) => vec![],
        None => all.routed(client, ways.on_demand),
    };
    // Most projects use all of them, and then nobody has to look.
    let unused_skills = match &a.unused_skills {
        Some(_) => {
            let all = skills::names(world, a, client).unwrap_or_default();
            all.into_iter().filter(|s| unused(a, s)).map(|s| s.called).collect()
        }
        None => vec![],
    };
    let mut hidden_skills = vec![];
    if ways.loads() && !strict {
        hidden.extend(routed.iter().filter(of_it).map(|e| e.raw.clone()));
        hidden_skills = skills.iter().map(|s| s.name.clone()).collect();
    }
    hidden.sort();
    hidden.dedup();
    Ok(Supply {
        ways,
        strict,
        browser,
        routed,
        direct,
        hidden,
        skills,
        hidden_skills,
        unused_skills,
    })
}
/// The servers that a session reaches through Fledgent, as `freehand mcp` lists them.
pub fn routed(world: &World, a: &Agent, client: Client, set: OnDemand) -> Vec<Entry> {
    registry(world, a).routed(client, set)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        clients::routes::{switch, use_own},
        testing::{agent, world, Desk},
    };
    use serde_json::json;
    const ALL: OnDemand = OnDemand::All;
    /// Servers in the settings of two clients, and one in a file of the project.
    fn shop(name: &str) -> (Desk, World, Agent) {
        let desk = Desk::new(&format!("supply-{name}"));
        let mut a = agent(&desk);
        a.settings.on_demand = Some(ALL);
        let docs =
            |version: &str| json!({ "command": "npx", "args": ["-y", format!("docs@{version}")] });
        let servers = json!({
            "docs": docs("1.2.0"), "web": { "url": "https://example.com/mcp" },
            "login": { "url": "https://example.org/mcp", "oauth": {} }, "a.b": { "command": "ab" },
        });
        desk.write(".claude.json", &js::text(&json!({ "mcpServers": servers })));
        desk.write(
            ".codex/config.toml",
            "[mcp_servers.docs]\ncommand='npx'\nargs=['-y','docs@1.2.0']\n[mcp_servers.off]\ncommand='off'\nenabled=false\n",
        );
        let team = json!({ "mcpServers": { "team": { "command": "team" } } });
        desk.write("project/.mcp.json", &js::text(&team));
        let w = world(&desk, &[]);
        (desk, w, a)
    }
    fn key(w: &World, a: &Agent, name: &str) -> String {
        let all = registry(w, a).routes;
        let found = all.iter().find(|e| e.view.name == name);
        found.unwrap_or_else(|| panic!("no server {name}")).view.key.clone()
    }
    fn names(all: Vec<Entry>) -> Vec<String> {
        all.into_iter().map(|e| e.view.name).collect()
    }
    fn of(w: &World, a: &Agent, client: Client) -> (Vec<String>, Vec<String>) {
        let s = supply(w, a, client, false, None).unwrap();
        (names(s.routed), s.hidden)
    }
    fn list(all: &[&str]) -> Vec<String> {
        all.iter().map(|s| s.to_string()).collect()
    }
    #[test]
    fn on_demand_keeps_separate_credentials_for_the_same_server() {
        let (_desk, w, a) = shop("protected-routes");
        let mut all = registry(&w, &a);
        let entry = |name: &str, locked| Entry {
            view: crate::clients::routes::Route {
                name: name.into(),
                key: name.into(),
                origin: "local".into(),
                local_id: Some(name.into()),
                locked: Some(locked),
                enabled: true,
                ..Default::default()
            },
            spec: json!({"command":"node","args":["server.cjs"]}).as_object().unwrap().clone(),
            raw: name.into(),
        };
        all.routes = vec![
            entry("alpha", true),
            entry("beta", true),
            entry("plain", false),
            entry("duplicate", false),
        ];
        assert_eq!(names(all.routed(Client::Claude, ALL)), ["alpha", "beta", "plain"]);
    }
    #[test]
    fn a_session_loads_what_its_own_client_has() {
        let (_desk, w, a) = shop("own");
        // One that needs a login of the client, one with another name and one of the project stay.
        assert_eq!(
            of(&w, &a, Client::Claude),
            (list(&["claude.user.docs", "web"]), list(&["docs", "web"]))
        );
        // What another client has stays there, and one that is off stays off.
        assert_eq!(of(&w, &a, Client::Codex), (list(&["codex.user.docs"]), list(&["docs"])));
        assert_eq!(of(&w, &a, Client::Opencode), (vec![], vec![]));
        let why = |name: &str| {
            let all = registry(&w, &a).routes;
            let row = all.into_iter().find(|e| e.view.name == name).unwrap().view;
            (row.used, row.native.and_then(|n| n.code().map(str::to_owned)))
        };
        assert_eq!(why("login"), (Some(true), Some("oauthRequired".into())));
        assert_eq!(why("a.b"), (None, Some("nativeName".into())));
        assert_eq!(why("team"), (None, Some("nativeFile".into())));
        assert_eq!(why("off"), (None, None));
    }
    #[test]
    fn what_is_shared_reaches_every_client_once() {
        let (_desk, w, mut a) = shop("shared");
        for name in ["claude.user.docs", "web", "team", "repo-files"] {
            let key = key(&w, &a, name);
            switch(&w, &mut a, &key, true).unwrap();
        }
        assert_eq!(of(&w, &a, Client::Claude).0, ["claude.user.docs", "web", "repo-files"]);
        // It has the same server itself.
        assert_eq!(of(&w, &a, Client::Codex).0, ["codex.user.docs", "web", "team", "repo-files"]);
        let twins = registry(&w, &a).routes.into_iter().find(|e| e.view.name == "claude.user.docs");
        assert_eq!(twins.unwrap().view.twins, Some(vec![Client::Codex]));
        let all = ["claude.user.docs", "web", "team", "repo-files"];
        assert_eq!(of(&w, &a, Client::Opencode).0, all);
    }
    #[test]
    fn a_project_can_do_without_a_server_of_its_client() {
        let (desk, w, mut a) = shop("unused");
        let before = std::fs::read(desk.at(".claude.json")).unwrap();
        let docs = key(&w, &a, "claude.user.docs");
        switch(&w, &mut a, &docs, true).unwrap();
        use_own(&w, &mut a, &docs, false).unwrap();
        assert_eq!(a.unused, Some(list(&["claude/docs"])));
        // It is hidden, and it is not for the other clients any more.
        assert_eq!(of(&w, &a, Client::Claude), (list(&["web"]), list(&["docs", "web"])));
        assert_eq!(a.route_keys, Some(vec![]));
        // The same without the feature. The client then starts all others itself.
        a.settings.on_demand = Some(OnDemand::Off);
        assert_eq!(of(&w, &a, Client::Claude), (vec![], list(&["docs"])));
        // A new version of it is still off, because the user said so about this server.
        desk.write(".claude.json", r#"{"mcpServers":{"docs":{"command":"docs-2"}}}"#);
        assert_eq!(of(&w, &a, Client::Claude), (vec![], list(&["docs"])));
        desk.write(".claude.json", &String::from_utf8(before).unwrap());
        a.settings.on_demand = Some(ALL);
        let docs = key(&w, &a, "claude.user.docs");
        use_own(&w, &mut a, &docs, true).unwrap();
        assert_eq!((of(&w, &a, Client::Claude).0.len(), &a.unused), (2, &None));
        assert!(use_own(&w, &mut a, &"0".repeat(32), false).is_err());
    }
    #[test]
    fn a_change_in_a_client_counts_for_the_next_session() {
        let (desk, w, a) = shop("outside");
        desk.write(".claude.json", r#"{"mcpServers":{"new":{"command":"new"}}}"#);
        assert_eq!(of(&w, &a, Client::Claude), (list(&["new"]), list(&["new"])));
        desk.write(".claude.json", "{}");
        assert_eq!(of(&w, &a, Client::Claude), (vec![], vec![]));
    }
    #[test]
    fn rules_of_the_client_stay_with_it() {
        let (desk, w, a) = shop("rules");
        let rules = |text: &str| desk.write(".claude/settings.json", text);
        rules(r#"{"permissions":{"deny":["mcp__docs__write"]}}"#);
        assert_eq!(of(&w, &a, Client::Claude), (list(&["web"]), list(&["web"])));
        rules(r#"{"hooks":{"PreToolUse":[{"matcher":"mcp__.*"}]}}"#);
        assert_eq!(of(&w, &a, Client::Claude), (vec![], vec![]));
        // It would refuse the server of Fledgent as well, so the client loads everything.
        rules(r#"{"allowedMcpServers":[{"serverName":"docs"}]}"#);
        let s = supply(&w, &a, Client::Claude, false, None).unwrap();
        assert!(!s.ways.loads() && s.hidden.is_empty() && s.skills.is_empty());
        rules("{}");
        desk.write(".claude/agents/x.md", "---\nname: x\nmcpServers: [docs]\n---\nText");
        assert_eq!(of(&w, &a, Client::Claude).0, ["web"]);
    }
    #[test]
    fn a_name_that_is_there_twice_has_one_server() {
        let (desk, w, a) = shop("twice");
        let user = json!({ "docs": { "command": "user" } });
        let here = json!({ "docs": { "command": "here" } });
        let root = a.root.replace('\\', "/");
        let file = json!({ "mcpServers": user, "projects": { root: { "mcpServers": here } } });
        desk.write(".claude.json", &js::text(&file));
        let s = supply(&w, &a, Client::Claude, false, None).unwrap();
        assert_eq!((s.routed.len(), s.hidden), (1, list(&["docs"])));
        assert_eq!(s.routed[0].spec["command"], "here");
        // A file of the project has this name as well, so the client decides which one starts.
        desk.write("project/.mcp.json", &js::text(&json!({ "mcpServers": user })));
        assert_eq!(of(&w, &a, Client::Claude), (vec![], vec![]));
    }
    #[test]
    fn a_project_from_before_goes_on_as_it_did() {
        let (_desk, w, mut a) = shop("before");
        a.settings.on_demand = None;
        let before = supply(&w, &a, Client::Claude, false, None).unwrap();
        assert!(before.strict && before.routed.is_empty() && before.hidden.is_empty());
        let web = key(&w, &a, "web");
        switch(&w, &mut a, &web, true).unwrap();
        assert_eq!(of(&w, &a, Client::Codex), (list(&["web"]), vec![]));
        a.settings.freehand = Some(false);
        let off = supply(&w, &a, Client::Codex, false, None).unwrap();
        assert!(!off.strict && !off.ways.reaches() && off.routed.is_empty());
        assert_eq!(off.direct.len(), 1);
    }
}
