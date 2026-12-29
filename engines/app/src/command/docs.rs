//! `docs add PATH | read [FILE] | remove PATH | every off|hourly|daily|weekly | test [NAME] | stop |
//! accept NAME | dismiss NAME`
use super::{options::usage, Desk, Options};
use crate::{fault, fault::Res, learning::evaluate::test_client};
use serde_json::{json, Value};

pub fn documents(d: &Desk, o: &Options) -> Res<Value> {
    let (a, value) = (&d.a, o.word(2));
    match o.word(1) {
        "add" => d.ask(a, "readDocuments", json!({ "add": [value] }))?,
        "read" => {
            let mut what = json!({});
            if !value.is_empty() {
                what["file"] = value.into();
            }
            if let Some(topic) = o.text("query") {
                what["topic"] = topic.into();
            }
            d.ask(a, "readDocuments", what)?;
        }
        "remove" => d.ask(a, "documents", json!({ "remove": value }))?,
        "every" => {
            let every = match value {
                "off" => 0,
                "hourly" => 3600,
                "daily" => 86400,
                "weekly" => 604_800,
                _ => return Err(usage("docs every off | hourly | daily | weekly")),
            };
            d.ask(a, "documents", json!({ "every": every }))?;
        }
        "test" => {
            // The background process does it, and adds the ones that help.
            let drafts = a.documents.iter().flat_map(|d| &d.drafts);
            let names: Vec<&str> = match value {
                "" => drafts.map(|draft| &*draft.skill.name).collect(),
                name => vec![name],
            };
            if names.is_empty() {
                return Err(fault!("draftMissing"));
            }
            let client = test_client(&d.app.world, a)?.name();
            d.ask(a, "testDrafts", json!({ "names": names, "client": client }))?;
        }
        "stop" => d.ask(a, "stopTests", json!({}))?,
        what @ ("accept" | "dismiss") => {
            let accept = what == "accept";
            d.ask(a, "documentDraft", json!({ "names": [value], "accept": accept }))?;
        }
        "" => {}
        _ => {
            return Err(usage("docs add | read | remove | every | test | stop | accept | dismiss"))
        }
    }
    Ok(serde_json::to_value(d.now()?.documents)?)
}
