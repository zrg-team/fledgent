//! What a session that the user started with "Optimize project" can change in its Bash.
use super::{kit::some, options::usage, Desk};
use crate::{
    clients::{
        routes::{routing, Route, Routing, Seen},
        start::executable,
    },
    contracts::{Preset, ALL},
    fault,
    fault::Res,
    schema::check,
    skills::market,
    types::Client,
};
use fledgent_js as js;
use serde_json::{json, Value};

const INSTRUCTIONS: &str = "freehand instructions | instructions set \"TEXT\" | instructions clear";
const SERVERS: &str =
    "freehand mcp search [WORDS] | mcp add NAME [FOLDER] | mcp add JSON | mcp remove NAME";
const SKILLS: &str = "freehand skills search WORDS | skills add NAME or LINK | skills remove NAME | skills restore NAME";

fn parts(tokens: &[String]) -> (&str, &str, &[String]) {
    let word = |at: usize| tokens.get(at).map_or("", String::as_str);
    (word(0), word(1), tokens.get(2..).unwrap_or_default())
}
/// The commands about what an agent has. Any session may look at its instructions.
pub fn manages(tokens: &[String]) -> bool {
    match parts(tokens) {
        ("instructions", ..) => true,
        ("mcp", what, _) => matches!(what, "search" | "add" | "remove"),
        ("skills", what, _) => matches!(what, "search" | "add" | "remove" | "restore"),
        _ => false,
    }
}
/// The ones among them that only the session of "Optimize project" may use.
pub fn changes(tokens: &[String]) -> bool {
    manages(tokens) && !matches!(parts(tokens), ("instructions", "", _))
}
pub fn manage(d: &Desk, tokens: &[String], allowed: bool) -> Res<Value> {
    let (cmd, what, rest) = parts(tokens);
    let text = rest.join(" ");
    let text = js::trim(&text);
    if !changes(tokens) {
        return Ok(json!({ "instructions": d.a.policy.instructions.as_deref().unwrap_or("") }));
    }
    if !allowed {
        return Err(fault!("optimizeOnly"));
    }
    match (cmd, what) {
        ("instructions", "set") if !text.is_empty() => instructions(d, text),
        ("instructions", "clear") => instructions(d, ""),
        ("instructions", _) => Err(usage(INSTRUCTIONS)),
        ("mcp", "search") => Ok(servers(&look(d), text)),
        ("mcp", "add") => add_server(d, rest),
        ("mcp", _) => {
            let all = look(d).shown.routes;
            let row = all.iter().find(|r| r.name == text).ok_or_else(|| usage(SERVERS))?;
            if row.enabled {
                d.ask_now("route", json!({ "key": row.key, "enabled": false }))?;
            }
            Ok(json!({ "name": row.name, "state": "off" }))
        }
        _ if text.is_empty() => Err(usage(SKILLS)),
        (_, "search") => find_skills(d, text),
        _ => change_skills(d, what, text),
    }
}
fn instructions(d: &Desk, text: &str) -> Res<Value> {
    d.ask_now("instructions", json!({ "text": text }))?;
    let now = d.now()?.policy.instructions.unwrap_or_default();
    Ok(json!({ "instructions": now, "from": "the next session" }))
}
fn look(d: &Desk) -> Routing {
    routing(&d.app.world, &d.a, &mut Seen::default())
}
fn change_skills(d: &Desk, what: &str, text: &str) -> Res<Value> {
    let world = &d.app.world;
    let named = |list: &Value| -> Vec<Value> {
        let all = list.as_array().into_iter().flatten();
        all.filter(|k| k["name"] == text).cloned().collect()
    };
    let load = || d.app.read_kit(&d.a, false);
    match what {
        "add" => {
            // Folders of clients that are not there would only be clutter in the project.
            let there = |c: &&Client| executable(world, &d.a.root, **c, &d.a.root).is_ok();
            let mut clients: Vec<&str> =
                Client::ALL.iter().filter(there).map(|c| c.name()).collect();
            if clients.is_empty() {
                clients.push(d.a.client.name());
            }
            let from = source_of(text);
            d.ask_now(
                "installSkill",
                json!({ "from": from, "clients": clients, "scope": "repo" }),
            )?;
        }
        "remove" => {
            let own = named(&load()?["skills"]).into_iter().filter(|k| k["scope"] != "user");
            let ids: Vec<Value> = own.map(|k| k["id"].clone()).collect();
            if ids.is_empty() {
                return Err(fault!("skillNotFound"));
            }
            d.ask_now("removeSkills", json!({ "ids": ids }))?;
        }
        _ => {
            let removed = named(&load()?["removed"]);
            let removed = removed.first().ok_or_else(|| fault!("skillNotFound"))?;
            d.ask_now("restoreSkill", json!({ "removed": removed["id"] }))?;
        }
    }
    let kit = load()?;
    let own = kit["skills"].as_array().into_iter().flatten().filter(|k| k["scope"] != "user");
    let own: Vec<Value> = own.map(|k| some(k, &["name", "grade", "description"])).collect();
    Ok(json!({ "skills": own }))
}

fn known(r: &Route) -> Value {
    let told = r.description.as_deref().filter(|text| !text.is_empty());
    let listed = || r.preset.as_ref().and_then(|id| ALL.preset_about.get(id));
    let state = match (r.enabled, &r.issue) {
        (true, _) => "on",
        (false, Some(_)) => "unavailable",
        (false, None) => "off",
    };
    let mut all = json!({
        "name": r.name, "state": state,
        "about": told.or_else(|| listed().map(String::as_str)).unwrap_or("")
    });
    if let Some(issue) = r.issue.as_ref().filter(|issue| !issue.is_empty()) {
        all["issue"] = issue.shown().into();
    }
    if r.locked == Some(true) {
        all["needs"] = "the passcode of the user at the start of a session".into();
    }
    all
}
fn new_one(p: &Preset, runners: &[&str]) -> Value {
    let mut all = json!({
        "name": p.id, "state": "not added yet", "about": ALL.preset_about.get(&p.id),
        "site": p.site
    });
    if let Some(command) = p.command.as_ref().filter(|c| !runners.contains(&c.as_str())) {
        all["missing"] = command.clone().into();
    }
    if p.folder {
        all["needs"] = format!("a folder: freehand mcp add {} FOLDER", p.id).into();
    }
    if let Some(setup) = p.setup.as_ref().filter(|text| !text.is_empty()) {
        all["setup"] = setup.clone().into();
    }
    all
}
/// The start of a word that its plural has too, so "library" also finds "libraries".
fn stem(word: &str) -> &str {
    let short = ["ies", "y", "s"].iter().find_map(|end| word.strip_suffix(end));
    short.filter(|short| short.chars().count() > 2).unwrap_or(word)
}
/// The servers of the user and those from the list that need no key.
fn servers(all: &Routing, words: &str) -> Value {
    let routes = &all.shown.routes;
    let there = |p: &&Preset| routes.iter().any(|r| r.preset.as_ref() == Some(&p.id));
    let more = ALL.presets.iter().filter(|p| !there(p)).map(|p| new_one(p, &all.runners));
    let all: Vec<Value> = routes.iter().map(known).chain(more).collect();
    let words = words.to_lowercase();
    let wanted = words.split(js::is_space).filter(|word| !word.is_empty());
    let wanted: Vec<&str> = wanted.map(stem).collect();
    if wanted.is_empty() {
        return json!({ "servers": all });
    }
    let points = |x: &Value| {
        let said = format!("{} {}", js::name(x.get("name")), js::name(x.get("about")));
        let said = said.to_lowercase();
        wanted.iter().filter(|word| said.contains(**word)).count()
    };
    let mut found: Vec<&Value> = all.iter().filter(|x| points(x) > 0).collect();
    found.sort_by_key(|x| std::cmp::Reverse(points(x)));
    if found.is_empty() {
        // Without a match the names still help to choose other words.
        let names: Vec<&Value> = all.iter().map(|x| &x["name"]).collect();
        return json!({ "servers": [], "all": names });
    }
    json!({ "servers": found })
}
fn add_server(d: &Desk, words: &[String]) -> Res<Value> {
    let text = words.join(" ");
    let text = js::trim(&text);
    if text.is_empty() {
        return Err(usage(SERVERS));
    }
    let on = |name: &str| {
        let next = format!("freehand mcp tools {name} shows whether it answers");
        Ok(json!({ "name": name, "state": "on", "next": next }))
    };
    let save = |spec: Value| d.ask_now("saveMcp", json!({ "spec": spec, "enable": true }));
    if text.starts_with('{') {
        let spec = js::parse(text).and_then(|spec| check("LocalSpec", spec));
        let spec = spec.map_err(|_| fault!("toolConfigInvalid"))?;
        let name = js::name(spec.get("name"));
        save(spec)?;
        return on(&name);
    }
    let (name, folder) = (&words[0], words[1..].join(" "));
    let all = look(d);
    let mut routes = all.shown.routes.iter();
    let row = routes.clone().find(|r| r.name == *name);
    if let Some(row) = row.or_else(|| routes.find(|r| r.preset.as_ref() == Some(name))) {
        if !row.enabled {
            d.ask_now("route", json!({ "key": row.key, "enabled": true }))?;
        }
        return on(&row.name);
    }
    let preset = ALL.presets.iter().find(|p| p.id == *name).ok_or_else(|| usage(SERVERS))?;
    if preset.command.as_ref().is_some_and(|c| !all.runners.contains(&c.as_str())) {
        return Err(fault!("mcpCommandNotFound"));
    }
    let place = js::trim(&folder);
    if preset.folder && place.is_empty() {
        return Err(usage(SERVERS));
    }
    save(preset.spec_in(place))?;
    on(&preset.id)
}

fn find_skills(d: &Desk, query: &str) -> Res<Value> {
    let ask = json!({ "op": "market", "view": "popular", "query": query, "count": 12 });
    let found = js::parse(market(&d.app.world, &ask, Some(&d.a))?.get())?;
    let has = |v: &Value, name: &str| js::truthy(v.get(name));
    let one = |k: &Value| {
        let name = format!("{}:{}", js::name(k.get("registry")), js::name(k.get("id")));
        let about = [&k["description"], &k["note"]["description"], &k["name"]];
        let about = about.into_iter().find(|v| !v.is_null()).cloned();
        js::row([
            ("name", Some(name.into())),
            ("about", about),
            ("by", k.get("source").cloned()),
            ("installs", k.get("installs").filter(|_| has(k, "installs")).cloned()),
            ("grade", k["note"].get("grade").cloned()),
            ("official", has(k, "official").then_some(true.into())),
            ("installed", has(k, "installed").then_some(true.into())),
        ])
    };
    let items = found["items"].as_array().into_iter().flatten().map(one);
    let mut all = json!({ "skills": items.collect::<Vec<_>>() });
    if found["missing"].as_array().is_some_and(|missing| !missing.is_empty()) {
        all["noAnswer"] = found["missing"].clone();
    }
    Ok(all)
}
/// `skills.sh:owner/repo/skill` as the search names it, or a link.
fn source_of(text: &str) -> Value {
    let shop = ALL.shops.iter().find_map(|shop| Some((shop, text.strip_prefix(&**shop)?)));
    match shop.and_then(|(shop, rest)| Some((shop, rest.strip_prefix(':')?))) {
        Some((shop, id)) => json!({ "registry": shop, "id": id }),
        None => json!({ "link": text }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn words(line: &str) -> Vec<String> {
        line.split(' ').map(str::to_owned).collect()
    }
    #[test]
    fn a_session_may_look_but_not_change() {
        assert!(manages(&words("instructions")) && !changes(&words("instructions")));
        for line in ["instructions set x", "mcp search", "mcp add x", "skills remove x"] {
            assert!(changes(&words(line)), "{line}");
        }
        for line in ["mcp list", "mcp call a b", "skills", "skill x", "profile"] {
            assert!(!manages(&words(line)), "{line}");
        }
    }
    #[test]
    fn a_skill_is_named_with_its_shop_or_its_link() {
        let named = json!({ "registry": "skills.sh", "id": "a/b/c" });
        assert_eq!(source_of("skills.sh:a/b/c"), named);
        let link = "https://github.com/a/b";
        assert_eq!(source_of(link), json!({ "link": link }));
    }
    #[test]
    fn the_best_match_comes_first() {
        let route = Route {
            name: "own".into(),
            enabled: true,
            description: Some("Draws a svelte thing".into()),
            ..Route::default()
        };
        let shown = crate::clients::routes::Shown { routes: vec![route], warnings: vec![] };
        let all = Routing { shown, commands: vec![], runners: vec![] };
        let found = servers(&all, "own svelte");
        assert_eq!(found["servers"][0]["name"], "own");
        // The built-in servers stand first in the list, and one of them reads library coordinates.
        assert_eq!(servers(&all, "library documentation")["servers"][0]["name"], "context7");
        assert!(found["servers"].as_array().unwrap().iter().any(|x| x["name"] == "svelte"));
        assert_eq!(servers(&all, "qqqq")["servers"], json!([]));
        assert!(servers(&all, "qqqq")["all"].as_array().unwrap().len() > 10);
        assert_eq!(servers(&all, "")["servers"][0]["state"], "on");
    }
}
