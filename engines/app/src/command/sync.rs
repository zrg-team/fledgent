//! What the clients of a project do not have in common, in a terminal.
use super::{
    options::{usage, Options},
    Desk,
};
use crate::{
    fault,
    fault::Res,
    service::sync::{Look, Mismatch},
    types::Rule,
};
use serde_json::{json, Value};

const USAGE: &str = "sync [show ID] | sync solve ID [--with NUMBER] | sync solve --all [--rest newer | most | CLIENT] | sync leave ID | sync undo ID | sync memory on | off | sync auto newer | most | CLIENT | off";

fn of<'a>(look: &'a Look, id: &str) -> Res<&'a Mismatch> {
    look.gaps.iter().find(|g| g.id == id).ok_or_else(|| fault!("syncChanged"))
}
/// A session can look, but it would decide for the user who is told what.
fn only_the_user(d: &Desk) -> Res<()> {
    match d.app.world.var("FLEDGENT_SESSION_AGENT") {
        Some(_) => Err(fault!("syncOutsideSession")),
        None => Ok(()),
    }
}
pub fn sync(d: &Desk, o: &Options) -> Res<Value> {
    let (a, id) = (&d.a, o.word(2));
    let look = || d.app.sync_look(a);
    match (o.word(1), id) {
        ("", _) => return Ok(serde_json::to_value(look()?)?),
        ("show", id) if !id.is_empty() => return Ok(serde_json::to_value(of(&look()?, id)?)?),
        _ => only_the_user(d)?,
    }
    match (o.word(1), id) {
        ("memory", "on" | "off") => {
            d.ask("syncShare", json!({ "on": id == "on" }))?;
            Ok(json!({ "memory": id }))
        }
        ("auto", "off") => {
            d.ask("syncAuto", json!({}))?;
            Ok(json!({ "auto": "off" }))
        }
        ("auto", rule) if serde_json::from_value::<Rule>(json!(rule)).is_ok() => {
            d.ask("syncAuto", json!({ "rule": rule }))?;
            Ok(json!({ "auto": rule }))
        }
        ("solve", "") if o.is("all") => {
            let rest = o.some("rest").map(|rule| serde_json::from_value(json!(rule)));
            let rest = rest.transpose().map_err(|_| usage(USAGE))?;
            Ok(json!({ "solved": d.app.sync_solve(a, None, rest)?.gaps }))
        }
        ("solve", id) if !id.is_empty() => {
            // The sides are counted from 1, in the order in which `show` has them.
            let side = match o.some("with") {
                Some(number) => {
                    let at = number.parse::<usize>().ok().and_then(|n| n.checked_sub(1));
                    let look = look()?;
                    let side = at.and_then(|at| of(&look, id).ok()?.sides.get(at));
                    Some(side.ok_or_else(|| fault!("syncSide"))?.key.clone())
                }
                None => None,
            };
            let side = side.map_or(json!({ "gap": id }), |key| json!({ "gap": id, "side": key }));
            d.ask("syncSolve", json!({ "picks": [side] }))?;
            Ok(json!({ "solved": [id] }))
        }
        ("leave", id) if !id.is_empty() => {
            d.ask("syncLeave", json!({ "gap": id }))?;
            Ok(json!({ "left": id }))
        }
        ("undo", id) if !id.is_empty() => {
            let left = a.sync.as_ref().and_then(|s| s.left.as_ref());
            if left.is_some_and(|all| all.iter().any(|x| x == id)) {
                d.ask("syncLeave", json!({ "gap": id, "back": true }))?;
            } else {
                d.ask("syncUndo", json!({ "gaps": [id] }))?;
            }
            Ok(json!({ "undone": id }))
        }
        _ => Err(usage(USAGE)),
    }
}
