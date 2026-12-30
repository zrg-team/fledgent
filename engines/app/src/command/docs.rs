//! `docs add PATH | read [FILE] | remove PATH | every off|hourly|daily|weekly | test [NAME] | stop |
//! accept NAME | dismiss NAME`
use super::{options::usage, Desk, Options};
use crate::{fault, fault::Res, learning::evaluate::test_client};
use serde_json::{json, Value};

pub fn documents(d: &Desk, o: &Options) -> Res<Value> {
    let value = o.word(2);
    match o.word(1) {
        "add" => d.ask("readDocuments", json!({ "add": [value] }))?,
        "read" => {
            let mut what = json!({});
            if !value.is_empty() {
                what["file"] = value.into();
            }
            if let Some(topic) = o.text("query") {
                what["topic"] = topic.into();
            }
            d.ask("readDocuments", what)?;
        }
        "remove" => d.ask("documents", json!({ "remove": value }))?,
        "every" => {
            let every = match value {
                "off" => 0,
                "hourly" => 3600,
                "daily" => 86400,
                "weekly" => 604_800,
                _ => return Err(usage("docs every off | hourly | daily | weekly")),
            };
            d.ask("documents", json!({ "every": every }))?;
        }
        "test" => {
            // The background process does it, and adds the ones that help.
            d.ask_with("testDrafts", |a| {
                let drafts = a.documents.iter().flat_map(|d| &d.drafts);
                let names: Vec<&str> = match value {
                    "" => drafts.map(|draft| &*draft.skill.name).collect(),
                    name => vec![name],
                };
                if names.is_empty() {
                    return Err(fault!("draftMissing"));
                }
                let client = test_client(&d.app.world, a)?.name();
                Ok(json!({ "names": names, "client": client }))
            })?;
        }
        "stop" => d.ask("stopTests", json!({}))?,
        what @ ("accept" | "dismiss") => {
            let accept = what == "accept";
            d.ask("documentDraft", json!({ "names": [value], "accept": accept }))?;
        }
        "" => {}
        _ => {
            return Err(usage("docs add | read | remove | every | test | stop | accept | dismiss"))
        }
    }
    Ok(serde_json::to_value(d.now()?.documents)?)
}
