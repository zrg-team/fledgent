//! What this program and the interface have to agree on. `scripts/contracts.mjs` writes it from
//! `packages/contracts` and the catalogs of texts, so nothing in here is written twice.
use crate::types::Client;
use fledgent_js as js;
use indexmap::IndexMap;
use serde::Deserialize;
use serde_json::{Map, Value};
use std::{
    collections::{BTreeSet, HashMap},
    sync::LazyLock,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Contracts {
    pub names: HashMap<String, usize>,
    pub schemas: Vec<Value>,
    pub clients: IndexMap<String, Facts>,
    /// What the command line shows, in each language of the app.
    pub texts: HashMap<String, Texts>,
    /// What agents read about the listed servers.
    pub preset_about: HashMap<String, String>,
    /// The endings of files that count as documents.
    pub document_types: Vec<String>,
    /// The endings of 3D files that Fledgent draws itself.
    pub model_ends: Vec<String>,
    /// The script that runs in every page that is shown.
    pub review_script: String,
    limits: HashMap<String, f64>,
    pub builtins: Vec<Builtin>,
    pub presets: Vec<Preset>,
    /// Where skills come from.
    pub shops: Vec<String>,
    pub apps: Vec<App>,
    pub programs: Vec<Value>,
}
#[derive(Deserialize)]
pub struct Texts {
    /// Between the thousands of a number, and before its decimals.
    pub marks: [String; 2],
    /// By the same names as in the interface: `drive.title` is `groups["drive"]["title"]`.
    #[serde(flatten)]
    pub groups: HashMap<String, Map<String, Value>>,
}
/// The language of everybody who has not chosen one, and of all agents.
pub fn english() -> &'static Texts {
    &ALL.texts["en"]
}
/// What the interface knows about a client, and this program needs too.
#[derive(Deserialize)]
pub struct Facts {
    /// The name of the product.
    pub name: String,
    /// The files with instructions that it looks for in a project.
    pub guides: Vec<String>,
    /// What the Bash tool of Freehand is called there.
    pub bash: String,
    /// It reads a skill when it needs it, and before that it knows little more than the name.
    #[serde(default, rename = "readsSkills")]
    pub reads_skills: bool,
    pub off: Off,
    pub options: Option<RunChoices>,
    /// How somebody gets it. Without this it cannot be installed here.
    pub get: Option<Get>,
}
#[derive(Deserialize)]
pub struct RunChoices {
    pub efforts: Vec<String>,
    #[serde(default)]
    pub provider: bool,
}
/// The same thing on Windows, and on macOS and Linux.
#[derive(Deserialize)]
pub struct Both {
    windows: String,
    unix: String,
}
impl Both {
    pub fn here(&self) -> &str {
        if cfg!(windows) {
            &self.windows
        } else {
            &self.unix
        }
    }
}
/// The commands of its maker to install it, to sign in and to ask whether somebody is.
#[derive(Deserialize)]
pub struct Get {
    pub install: Both,
    /// The command for Windows needs Bash.
    #[serde(default)]
    pub bash: bool,
    /// Variables that keep it from asking about something else at its end.
    #[serde(default)]
    pub quiet: IndexMap<String, String>,
    /// Where its program is then, with `{home}` and `{local}` for folders of the user.
    pub folder: Both,
    pub services: Vec<Account>,
    pub check: SignedIn,
}
#[derive(Deserialize)]
pub struct Account {
    pub id: String,
    pub login: Vec<String>,
}
#[derive(Deserialize)]
pub struct SignedIn {
    pub args: Vec<String>,
    /// What it prints when nobody is. Without it the exit code says so.
    pub nobody: Option<String>,
}
/// What a session of the client goes without.
#[derive(Deserialize)]
pub struct Off {
    /// The tools that Freehand takes the place of.
    pub tools: Without,
    /// Everything that the client would load by itself: MCP servers, plugins and skills.
    pub strict: Without,
}
/// How it is taken away: by the names of the tools, with options, or in a configuration.
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Without {
    pub names: Vec<String>,
    pub args: Vec<String>,
    pub config: Map<String, Value>,
}
#[derive(Deserialize)]
pub struct Builtin {
    pub name: String,
    pub tool: String,
    pub description: String,
}
#[derive(Deserialize)]
pub struct Preset {
    pub id: String,
    pub title: String,
    pub site: Option<String>,
    pub url: Option<String>,
    pub command: Option<String>,
    /// The name of the package without a version.
    pub pkg: Option<String>,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub folder: bool,
    pub env: Option<Map<String, Value>>,
    /// What has to be run once before it is of use.
    pub setup: Option<String>,
}
impl Preset {
    /// What is saved about it on this computer.
    pub fn spec(&self) -> Value {
        self.spec_in("")
    }
    /// The same for a server that works in a folder.
    pub fn spec_in(&self, folder: &str) -> Value {
        let folder = self.folder.then_some(folder);
        let args: Vec<&str> = self.args.iter().map(String::as_str).chain(folder).collect();
        match &self.url {
            Some(url) => serde_json::json!({
                "name": self.id, "description": "", "transport": "http", "url": url
            }),
            None => serde_json::json!({
                "name": self.id, "description": "", "transport": "stdio",
                "command": self.command, "args": args, "env": []
            }),
        }
    }
}
#[derive(Deserialize)]
pub struct App {
    pub id: String,
    pub skills: Vec<Picked>,
    pub tools: Vec<String>,
    pub programs: Vec<Needed>,
    pub brief: String,
}
#[derive(Deserialize, Clone, PartialEq)]
pub struct Picked {
    pub registry: String,
    pub id: String,
}
#[derive(Deserialize)]
pub struct Needed {
    pub id: String,
    pub need: String,
}

pub static ALL: LazyLock<Contracts> = LazyLock::new(|| {
    let text = include_str!("../contracts.json");
    serde_json::from_str(text).expect("scripts/contracts.mjs writes what is read here")
});

/// One of the fixed numbers, such as how many skills an agent can have.
pub fn limit(name: &str) -> usize {
    ALL.limits.get(name).copied().unwrap_or_else(|| panic!("no limit {name}")) as usize
}
pub fn facts(client: Client) -> &'static Facts {
    &ALL.clients[client.name()]
}
/// What the files with instructions are called that some client looks for: "agents", "claude".
pub static GUIDES: LazyLock<BTreeSet<String>> = LazyLock::new(|| {
    let stem = |name: &String| name.split('.').find(|part| !part.is_empty()).map(str::to_lowercase);
    ALL.clients.values().flat_map(|c| &c.guides).filter_map(stem).collect()
});
/// The server that carries the one Bash tool into every client.
pub const FREEHAND: &str = "fledgent";
/// The MCP server that looks up and calls what a session loads on demand.
pub const LOADER: &str = "fledgent_tools";
/// No server of the user can have these names.
pub const OWN_SERVERS: [&str; 2] = [FREEHAND, LOADER];
pub fn app_of(id: &str) -> Option<&'static App> {
    ALL.apps.iter().find(|a| a.id == id)
}
fn is_package(word: &Value, pkg: &str) -> bool {
    let rest = word.as_str().and_then(|w| w.strip_prefix(pkg));
    rest.is_some_and(|rest| js::pattern!(r"^(\[[\w,-]+\])?($|@|==)").is_match(rest))
}
/// Recognizes a listed server in the configuration of any client, whatever its version.
pub fn preset_of(spec: &Map<String, Value>) -> Option<&'static Preset> {
    if js::truthy(spec.get("url")) {
        let url = spec["url"].as_str()?;
        return ALL.presets.iter().find(|p| p.url.as_deref() == Some(url));
    }
    let words: Vec<&Value> = ["command", "args"]
        .into_iter()
        .filter_map(|key| spec.get(key))
        .flat_map(|v| v.as_array().map_or_else(|| vec![v], |list| list.iter().collect()))
        .collect();
    let known = |p: &&Preset| {
        p.pkg.as_deref().is_some_and(|pkg| words.iter().any(|word| is_package(word, pkg)))
    };
    ALL.presets.iter().find(known)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn preset(spec: Value) -> Option<&'static str> {
        preset_of(spec.as_object().unwrap()).map(|p| &*p.id)
    }
    #[test]
    fn the_programs_and_the_interface_have_the_same_clients() {
        let ours: Vec<_> = Client::ALL.iter().map(|c| (c.name(), c.title())).collect();
        let theirs: Vec<_> = ALL.clients.iter().map(|(id, c)| (&**id, &*c.name)).collect();
        assert_eq!(theirs, ours, "packages/contracts/clients and engines/clients differ");
    }
    #[test]
    fn everything_the_interface_knows_is_here() {
        assert_eq!((ALL.apps.len(), ALL.builtins.len(), ALL.programs.len()), (88, 91, 14));
        assert!(app_of("logo").is_some_and(|a| !a.brief.is_empty()) && app_of("x").is_none());
    }
    #[test]
    fn a_listed_server_is_known_by_its_package_or_address() {
        assert_eq!(preset(json!({ "url": "https://mcp.svelte.dev/mcp" })), Some("svelte"));
        assert_eq!(preset(json!({ "url": "https://example.com" })), None);
        for p in ALL.presets.iter().filter(|p| p.pkg.is_some()) {
            let pkg = p.pkg.as_ref().unwrap();
            assert_eq!(preset(json!({ "command": "npx", "args": ["-y", pkg] })), Some(&*p.id));
            let versioned = format!("{pkg}@9.9.9");
            assert_eq!(preset(json!({ "command": ["npx", versioned] })), Some(&*p.id));
            assert_eq!(preset(json!({ "command": format!("{pkg}-other") })), None);
        }
    }
}
