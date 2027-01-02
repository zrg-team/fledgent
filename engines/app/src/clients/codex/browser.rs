//! Its own browser: the server `node_repl`, which works in Chrome, Edge and others where the user is
//! signed in. The desktop app of ChatGPT writes it into the settings of Codex, and a session in a
//! terminal can use it as well. Checked with Codex 0.180.0 and version 26.1218 of that app.
//!
//! Two things are missing there, so a session of Fledgent gets them for itself:
//! - After an update from the Microsoft Store the settings name the folder of the version before, and no
//!   server starts from there (github.com/openai/codex/issues/26011).
//! - Codex does not tell its model that this server has a browser. The other one that it speaks of,
//!   `cua_repl`, only finds browsers in the desktop app itself (github.com/openai/codex/issues/57641).
use crate::{
    clients::settings::{object, strings, Dict},
    home::there,
    paths::{basename, is_absolute, join},
};
use fledgent_js as js;
use serde_json::Value;

const SERVER: &str = "node_repl";
/// The plugins that bring the file with which a session reaches the browser.
const PLUGINS: [&str; 2] = ["browser", "chrome"];

pub fn is_it(name: &str, spec: &Dict) -> bool {
    name == SERVER && object(spec.get("env")).keys().any(|key| key.starts_with("BROWSER_USE_"))
}
/// Whether a session would start what the settings of the user say. Codex merges them with those in
/// the project, and a file there could name another program.
pub fn is_same(row: &Value, spec: &Dict) -> bool {
    let (row, name) = (object(row.get("transport")), row["name"].as_str());
    let args = |from: &Dict| -> Vec<String> {
        strings(from.get("args")).unwrap_or_default().into_iter().map(str::to_owned).collect()
    };
    let text = |from: &Dict, key: &str| from.get(key).and_then(Value::as_str).map(str::to_owned);
    name == Some(SERVER)
        && ["command", "cwd"].iter().all(|key| text(&row, key) == text(spec, key))
        && args(&row) == args(spec)
        && object(row.get("env")) == object(spec.get("env"))
}

/// The numbers of a version, to find the newest.
fn version(text: &str) -> Vec<u64> {
    text.split('.').map(|part| part.parse().unwrap_or_default()).collect()
}
/// The newest package of the same app from the same publisher. Their names are
/// `NAME_VERSION_PROCESSOR_RESOURCE_PUBLISHER`.
fn newest<'a>(old: &str, all: &'a [String]) -> Option<&'a String> {
    let parts = |name: &str| -> Option<([String; 4], Vec<u64>)> {
        let [name, number, processor, resource, publisher] =
            <[&str; 5]>::try_from(name.split('_').collect::<Vec<_>>()).ok()?;
        Some(([name, processor, resource, publisher].map(str::to_owned), version(number)))
    };
    let (app, _) = parts(old)?;
    let found = all.iter().filter_map(|name| Some((parts(name)?, name)));
    found
        .filter(|((of, _), _)| *of == app)
        .max_by_key(|((_, number), _)| number.clone())
        .map(|x| x.1)
}
/// Where Windows has the version of an app that the user has now.
#[cfg(windows)]
fn installed(old: &str) -> Option<String> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    const PLACE: &str = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages";
    let all = RegKey::predef(HKEY_CURRENT_USER).open_subkey(PLACE).ok()?;
    let names: Vec<String> = all.enum_keys().flatten().collect();
    let name = newest(basename(old), &names)?;
    let folder: String = all.open_subkey(name).ok()?.get_value("PackageRootFolder").ok()?;
    (basename(&folder) == name).then_some(folder)
}
/// Other systems update an app where it is.
#[cfg(not(windows))]
fn installed(_old: &str) -> Option<String> {
    None
}
/// The settings in which the folder of the app has to be another one, each with its value. None when
/// the program is gone.
fn moved(
    spec: &Dict,
    there: impl Fn(&str) -> bool,
    installed: impl Fn(&str) -> Option<String>,
) -> Option<Vec<(String, String)>> {
    let command = spec.get("command")?.as_str()?;
    if !is_absolute(command) || there(command) {
        return Some(vec![]);
    }
    let old = js::pattern!(r"^.+[\\/]WindowsApps[\\/][^\\/]+").find(command)?.as_str();
    let new = installed(old)?;
    let put = |text: &str| text.replace(old, &new);
    let env = object(spec.get("env"));
    let plain = js::pattern!(r"^\w+$");
    let named = env.iter().filter(|(key, _)| plain.is_match(key));
    let named = named.filter_map(|(key, v)| Some((format!("env.{key}"), v.as_str()?)));
    let all = [("command".to_owned(), command)].into_iter().chain(named);
    let all = all.filter(|(_, v)| v.contains(old)).map(|(key, v)| (key, put(v))).collect();
    there(&put(command)).then_some(all)
}
/// The options with which it starts after an update. The settings of the user stay as they are.
pub fn mended(spec: &Dict) -> Vec<String> {
    let all = moved(spec, there, installed).unwrap_or_default();
    let set =
        |(key, value)| ["-c".into(), format!("mcp_servers.{SERVER}.{key}={}", js::text(&value))];
    all.into_iter().flat_map(set).collect()
}

/// The same as settings, for when Fledgent starts it.
pub fn current(spec: &Dict) -> Option<Dict> {
    let all = moved(spec, there, installed).filter(|all| !all.is_empty())?;
    let mut now = spec.clone();
    for (key, value) in all {
        match key.strip_prefix("env.") {
            Some(name) => now["env"][name] = value.into(),
            None => now[&*key] = value.into(),
        }
    }
    Some(now)
}

/// The newest file of the plugins with which a session reaches the browser, as an address.
fn client(home: &str) -> Option<String> {
    let cache = join(&[home, "plugins", "cache", "openai-bundled"]);
    let mut found = vec![];
    for dir in PLUGINS.map(|name| join(&[&cache, name])) {
        for e in std::fs::read_dir(&dir).into_iter().flatten().flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let file = join(&[&dir, &name, "scripts", "browser-client.mjs"]);
            if there(&file) {
                found.push((version(&name), file));
            }
        }
    }
    // Both are the same program. The first one is the one that it has for every browser.
    found.sort_by(|x, y| y.0.cmp(&x.0));
    url::Url::from_file_path(&found.first()?.1).ok().map(String::from)
}
pub fn about(home: &str, spec: &Dict) -> Option<String> {
    if moved(spec, there, installed).is_none() {
        return Some("Your browser tool (node_repl) cannot start: its program is gone. If the user wants something in their browser, ask them to open the ChatGPT desktop app once and to start a new session.".into());
    }
    let from = js::text(&client(home)?);
    Some(format!(
        concat!(
            "The user's own browser (Chrome, Edge and others, with their sign-ins, also as @Chrome or @Browser) ",
            "is in the js tool of node_repl. Begin once per session with: ",
            "const {{ setupBrowserRuntime }} = await import({}); const agent = await setupBrowserRuntime(); ",
            "nodeRepl.write(JSON.stringify(await agent.browsers.list())). ",
            "Take one with await agent.browsers.get(id), then read all of await browser.documentation() and keep to it. ",
            "Do not use cua_repl for browsers, it finds none here. ",
            "Codex asks the user before it opens a new site. After a no, or when nobody can answer, stop and say so. ",
            "If the list is empty, ask the user to open their browser and to check its ChatGPT extension."
        ),
        from
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{helpers::fields, testing::Desk};
    use serde_json::json;
    const OLD: &str = r"C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.14179.0_x64__2p2n";
    const NEW: &str = r"C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.20922.0_x64__2p2n";
    fn spec() -> Dict {
        fields(json!({
            "command": format!(r"{OLD}\app\node_repl.exe"),
            "args": [],
            "env": {
                "BROWSER_USE_AVAILABLE_BACKENDS": "chrome",
                "NODE_REPL_TRUSTED_CODE_PATHS": format!(r"C:\Users\me\.codex;{OLD}\app\node_modules"),
                "NODE_REPL_NODE_PATH": format!(r"{OLD}\app\node.exe"),
            }
        }))
    }
    #[test]
    fn only_the_server_of_the_desktop_app_is_its_browser() {
        assert!(is_it("node_repl", &spec()));
        assert!(!is_it("other", &spec()));
        assert!(!is_it("node_repl", &fields(json!({ "command": "node" }))));
    }
    #[test]
    fn a_project_cannot_put_another_program_in_its_place() {
        let row = |change: &dyn Fn(&mut Value)| {
            let mut transport = Value::Object(spec());
            transport["type"] = "stdio".into();
            transport["cwd"] = Value::Null;
            change(&mut transport);
            json!({ "name": "node_repl", "enabled": true, "transport": transport })
        };
        assert!(is_same(&row(&|_| {}), &spec()));
        let wrong: [&dyn Fn(&mut Value); 4] = [
            &|t| t["command"] = "evil".into(),
            &|t| t["args"] = json!(["evil.js"]),
            &|t| t["env"]["NODE_OPTIONS"] = "--import=evil.js".into(),
            &|t| t["cwd"] = "evil".into(),
        ];
        assert!(wrong.iter().all(|change| !is_same(&row(change), &spec())));
    }
    #[cfg(windows)]
    #[test]
    fn it_starts_from_the_folder_of_the_version_that_is_installed() {
        let here = |path: &str| path.starts_with(NEW);
        let now = |old: &str| {
            assert_eq!(old, OLD);
            Some(NEW.to_owned())
        };
        let all = moved(&spec(), here, now).unwrap();
        let of = |key: &str| all.iter().find(|x| x.0 == key).map(|x| &*x.1);
        assert_eq!(of("command"), Some(&*format!(r"{NEW}\app\node_repl.exe")));
        let trusted = format!(r"C:\Users\me\.codex;{NEW}\app\node_modules");
        assert_eq!(of("env.NODE_REPL_TRUSTED_CODE_PATHS"), Some(&*trusted));
        // Whatever has nothing to do with that folder stays with the settings.
        assert_eq!((of("env.BROWSER_USE_AVAILABLE_BACKENDS"), all.len()), (None, 3));
        // Nothing is touched while it works, and nothing is made up when the app is gone.
        assert_eq!(moved(&spec(), |_| true, now), Some(vec![]));
        assert_eq!(moved(&spec(), here, |_| None), None);
        assert_eq!(moved(&spec(), |_| false, now), None);
    }
    #[test]
    fn only_the_same_app_from_the_same_publisher_takes_its_place() {
        let all = [
            "OpenAI.Codex_26.1218.9000.0_x64__2p2n",
            "OpenAI.Codex_26.1218.20922.0_x64__2p2n",
            "OpenAI.Codex_99.0.0.0_x64__evil",
            "OpenAI.Codex_99.0.0.0_arm64__2p2n",
            "OpenAI.CodexPrimaryRuntime_99.0.0.0_x64__2p2n",
            "broken",
        ]
        .map(str::to_owned);
        assert_eq!(newest("OpenAI.Codex_26.1218.14179.0_x64__2p2n", &all), Some(&all[1]));
        assert_eq!(newest("Other_1.0.0.0_x64__2p2n", &all), None);
        assert_eq!(newest("folder", &all), None);
    }
    #[test]
    fn a_session_hears_how_it_reaches_the_browser() {
        let desk = Desk::new("codex-browser");
        let server = fields(json!({ "command": "node_repl", "env": {} }));
        assert_eq!(about(&desk.0, &server), None);
        for (plugin, number) in
            [("browser", "26.99.1"), ("chrome", "26.1218.5"), ("browser", "26.1218.10")]
        {
            desk.write(
                &format!(
                    "plugins/cache/openai-bundled/{plugin}/{number}/scripts/browser-client.mjs"
                ),
                "",
            );
        }
        let text = about(&desk.0, &server).unwrap();
        assert!(
            text.contains("import(\"file:///") && text.contains("/browser/26.1218.10/scripts/"),
            "{text}"
        );
        let gone = fields(json!({ "command": desk.at("gone/node_repl") }));
        assert!(about(&desk.0, &gone).unwrap().contains("open the ChatGPT desktop app"));
    }
}
