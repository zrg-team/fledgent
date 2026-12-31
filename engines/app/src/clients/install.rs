//! Puts a server of Fledgent into the settings of a client, because the user asked for exactly that.
//! The client does it with its own command, so its files keep their form. No feature does this by
//! itself, and turning one on or off never changes such a file.
use super::{own, routes::registry, settings::strings, start::executable};
use crate::{
    contracts::facts,
    fault,
    fault::Res,
    home::World,
    programs::{run, Job},
    types::{Agent, Client},
};
use std::time::Duration;

/// A server without anything secret: its variables are only named.
#[derive(Debug, Default, PartialEq)]
pub struct Plain {
    pub name: String,
    /// It is reached here, or it is started with this command.
    pub url: Option<String>,
    pub command: Vec<String>,
    /// The variable with the key for its address.
    pub bearer: Option<String>,
    pub env: Vec<String>,
}
/// The arguments with which the client takes it. The name of the server comes with them.
fn asked(world: &World, a: &Agent, key: &str, client: Client) -> Res<(String, Vec<String>)> {
    let all = registry(world, a).routes;
    let row = all.iter().find(|e| e.view.key == key && e.view.origin == "local");
    let row = row.ok_or_else(|| fault!("routeUnavailable"))?;
    // Its key is only in the vault, and it stays there.
    if row.view.bound.is_some() || row.view.issue.is_some() {
        return Err(fault!("serverStaysHere", name = row.view.name));
    }
    let text = |key: &str| row.spec.get(key).and_then(|v| v.as_str()).map(str::to_owned);
    let list = |key: &str| -> Vec<String> {
        strings(row.spec.get(key)).unwrap_or_default().into_iter().map(str::to_owned).collect()
    };
    let server = Plain {
        name: row.raw.clone(),
        url: text("url"),
        command: text("command").into_iter().chain(list("args")).collect(),
        bearer: text("bearer_token_env_var"),
        env: list("env_vars"),
    };
    let args = own(client).takes_server(&server);
    let args = args.ok_or_else(|| {
        fault!("serverNeedsVariables", client = facts(client).name, name = server.name)
    })?;
    Ok((server.name, args))
}
pub fn install(world: &World, a: &Agent, key: &str, client: Client) -> Res<String> {
    let (name, args) = asked(world, a, key, client)?;
    let there = || {
        let all = registry(world, a).routes;
        all.iter().any(|e| e.view.origin == client.name() && e.raw == name)
    };
    // The one that is there belongs to the user.
    if there() {
        return Err(fault!("nameTaken"));
    }
    let mut line = executable(world, &a.root, client, &a.root)?;
    let program = line.remove(0);
    line.extend(args);
    let mut job = Job::new(&program, &line, Duration::from_secs(45));
    job.dir = Some(&a.root);
    let said = run(job).ok().filter(|said| said.ok());
    match said.is_some() && there() {
        true => Ok(name),
        false => Err(fault!("serverNotTaken", client = facts(client).name, name = name)),
    }
}
/// A variable in the words of a client, such as `${TOKEN}`.
pub fn named(name: &str, before: &str) -> String {
    format!("{before}{name}}}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{agent, world, Desk};
    use fledgent_js as js;
    use serde_json::json;
    fn server(env: &[&str]) -> Plain {
        let words = |all: &[&str]| all.iter().map(|w| w.to_string()).collect();
        Plain {
            name: "docs".into(),
            command: words(&["npx", "-y", "docs@1.0.0"]),
            env: words(env),
            ..Plain::default()
        }
    }
    #[test]
    fn each_client_is_asked_in_its_own_words() {
        let line = |c: Client, s: &Plain| own(c).takes_server(s).map(|all| all.join(" "));
        let claude = line(Client::Claude, &server(&["TOKEN"])).unwrap();
        let (head, spec) = claude.split_at(claude.find('{').unwrap());
        assert_eq!(head, "mcp add-json --scope local docs ");
        let spec = js::parse(spec).unwrap();
        assert_eq!(spec["env"], json!({ "TOKEN": "${TOKEN}" }));
        assert_eq!(spec["args"], json!(["-y", "docs@1.0.0"]));
        assert_eq!(line(Client::Codex, &server(&[])).unwrap(), "mcp add docs -- npx -y docs@1.0.0");
        // It would write the value of the variable into its file.
        assert_eq!(line(Client::Codex, &server(&["TOKEN"])), None);
        assert_eq!(
            line(Client::Opencode, &server(&["TOKEN"])).unwrap(),
            "mcp add docs --env TOKEN={env:TOKEN} -- npx -y docs@1.0.0"
        );
        let web = Plain {
            name: "web".into(),
            url: Some("https://example.com/mcp".into()),
            bearer: Some("KEY".into()),
            ..Plain::default()
        };
        assert_eq!(
            line(Client::Codex, &web).unwrap(),
            "mcp add web --url https://example.com/mcp --bearer-token-env-var KEY"
        );
        assert_eq!(
            line(Client::Opencode, &web).unwrap(),
            "mcp add web --url https://example.com/mcp --header Authorization=Bearer {env:KEY}"
        );
    }
    #[test]
    fn only_a_server_of_fledgent_can_be_installed() {
        let desk = Desk::new("install");
        let (w, a) = (world(&desk, &[]), agent(&desk));
        desk.write(".claude.json", r#"{"mcpServers":{"mine":{"command":"mine"}}}"#);
        let all = registry(&w, &a).routes;
        let mine = &all.iter().find(|e| e.raw == "mine").unwrap().view.key;
        assert!(asked(&w, &a, mine, Client::Codex).is_err());
    }
}
