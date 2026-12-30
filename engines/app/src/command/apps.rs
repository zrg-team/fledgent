//! Everything the Apps page does, for the terminal and for scripts.
use super::{again, help, options::usage, Options};
use crate::{
    contracts::{app_of, App, ALL},
    fault,
    fault::Res,
    paths::{real, resolve},
    project::name_of,
    say::Say,
    service::Service,
};
use fledgent_js as js;
use serde_json::{json, Value};
use std::sync::Arc;

fn text(app: &App, part: &str, s: &Service) -> String {
    Say::new(&s.world).say(&format!("appText.{}_{part}", app.id), Value::Null)
}
fn row(app: &App, s: &Service) -> Res<Value> {
    let mut projects = vec![];
    for a in s.pool.get()?.list()? {
        if a.policy.apps().iter().any(|used| used.id == app.id) {
            projects.push(a.root);
        }
    }
    let (name, about) = (text(app, "name", s), text(app, "line", s));
    Ok(json!({ "id": app.id, "name": name, "about": about, "projects": projects }))
}
fn show(app: &App, s: &Service) -> Res<Value> {
    let mut all = row(app, s)?;
    let programs = app.programs.iter().map(|p| {
        let title = ALL.programs.iter().find(|x| x["id"] == *p.id).map(|x| &x["title"]);
        json!({ "name": title, "needed": p.need == "must" })
    });
    all["skills"] = app.skills.iter().map(|x| &*x.id).collect();
    all["tools"] = app.tools.iter().map(String::as_str).collect();
    all["programs"] = programs.collect();
    all["requests"] = ["try1", "try2", "try3"].iter().map(|part| text(app, part, s)).collect();
    all["instructions"] = app.brief.clone().into();
    Ok(all)
}
pub fn apps(s: &Arc<Service>, root: &str, o: &Options) -> Res<Value> {
    let (client, words) = (o.client()?, o.rest());
    let word = |at: usize| words.get(at).copied().unwrap_or_default();
    let (what, id, dir) = (word(0), word(1), word(2));
    let own = || help::of(&Say::new(&s.world), "apps");
    if matches!(what, "" | "list") {
        return ALL.apps.iter().map(|app| row(app, s)).collect();
    }
    if !matches!(what, "show" | "new" | "use" | "remove") {
        return Err(usage(own()));
    }
    let app = match app_of(id) {
        Some(app) => Some(app),
        None if what == "remove" => None,
        None => {
            let ids: Vec<&str> = ALL.apps.iter().map(|app| &*app.id).collect();
            return Err(usage(format!("{}\nAPP: {}", own(), ids.join(", "))));
        }
    };
    if let ("show", Some(app)) = (what, app) {
        return show(app, s);
    }
    let mut root = root.to_owned();
    if what == "new" {
        if dir.is_empty() {
            return Err(usage(own()));
        }
        root = resolve(&[&root, dir]);
        let name = o.some("name").map_or_else(|| name_of(&root), str::to_owned);
        s.apply(js::row([
            ("op", Some("create".into())),
            ("root", Some(root.clone().into())),
            ("name", Some(name.into())),
            ("client", client.map(|c| c.name().into())),
            ("make", Some(json!({ "git": !o.is("no-git") }))),
        ]))?;
        root = real(&root)?;
    }
    let a = s.pool.get()?.find(&root)?;
    let used = |id: &str| -> Res<_> {
        Ok(s.pool.get()?.get(&a.id)?.policy.apps().iter().find(|x| x.id == id).cloned())
    };
    let Some(app) = app.filter(|_| what != "remove") else {
        if used(id)?.is_none() {
            return Err(fault!("appNotUsed"));
        }
        let keep = o.is("keep");
        again(s, &a.id, |a| {
            s.apply(json!({
                "op": "dropApp", "id": a.id, "version": a.version, "app": id, "skills": !keep,
                "tools": !keep
            }))
        })?;
        let left = s.pool.get()?.get(&a.id)?;
        let left: Vec<&str> = left.policy.apps().iter().map(|x| &*x.id).collect();
        return Ok(json!({ "project": a.root, "apps": left }));
    };
    again(s, &a.id, |a| {
        let mut order = json!({
            "op": "useApp", "id": a.id, "version": a.version, "app": app.id,
            "client": client.unwrap_or(a.client).name()
        });
        if o.is("allow-risk") {
            order["risks"] = app.skills.iter().map(|x| &*x.id).collect();
        }
        s.apply(order)
    })?;
    let x = used(&app.id)?.ok_or_else(|| fault!("appNotUsed"))?;
    let names = |parts: &[crate::types::AppPart]| parts.iter().map(|x| &*x.name).collect::<Value>();
    Ok(js::row([
        ("project", Some(a.root.clone().into())),
        ("app", Some(app.id.clone().into())),
        ("skills", Some(names(&x.skills))),
        ("tools", Some(names(&x.tools))),
        ("missed", serde_json::to_value(&x)?.get("missed").cloned()),
    ]))
}
