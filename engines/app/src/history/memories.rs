//! What the agents of this computer remember. `engines/memory` keeps all of it in its own memory
//! while somebody looks at it, and only reads what has changed since.
use crate::{
    fault,
    fault::{Fault, Res, Text},
    helpers::{fields, Steady},
    home::World,
    types::ToldMemory,
};
use serde::{Deserialize, Serialize};
use serde_json::{value::RawValue, Value};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};

/// What Fledgent tells the sessions of one project.
#[derive(Deserialize, Serialize, Clone)]
pub struct Told {
    #[serde(flatten)]
    pub memory: ToldMemory,
    pub agent: String,
}
/// What a change needs from Fledgent: what has to be told, or not any more.
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct ToTell {
    pub tell: Vec<Told>,
    pub untell: Vec<(String, String)>,
}
/// Why a change was not made.
fn reason(e: Fault) -> Fault {
    let Text::Coded { params: Some(params), .. } = &e.0 else { return e };
    let detail = params.get("detail").and_then(Value::as_str).unwrap_or_default();
    match detail {
        "changed" => fault!("memoryChanged"),
        "gone" => fault!("memoryGone"),
        "fixed" => fault!("memoryFixed"),
        "noway" => fault!("memoryNoWay"),
        "empty" => fault!("memoryEmpty"),
        "long" => fault!("memoryLong"),
        "full" => fault!("memoryFull"),
        "secret" => fault!("memorySecret"),
        "answer" => fault!("tidyAnswer"),
        _ => match detail.strip_prefix("write ") {
            Some(detail) => fault!("memoryWrite", detail = detail),
            None => e,
        },
    }
}
pub struct Memories {
    program: Steady,
    /// The program looks again after each change, even when it has just looked.
    changes: AtomicU64,
}
impl Memories {
    pub fn new(world: &Arc<World>) -> Self {
        let program = Steady::new(world, "memory", &["serve"], Some("data"), 30);
        Memories { program, changes: AtomicU64::new(0) }
    }
    /// `at` has the folders of the clients and what Fledgent tells itself.
    pub fn ask(&self, question: Value, at: Value) -> Res<Box<RawValue>> {
        let mut question = fields(question);
        question.insert("at".into(), at);
        question.insert("changes".into(), self.changes.load(Ordering::Relaxed).into());
        self.program.raw(&question).map_err(reason)
    }
    pub fn change(&self, question: Value, at: Value) -> Res<Value> {
        let done = self.ask(question, at);
        self.changes.fetch_add(1, Ordering::Relaxed);
        Ok(serde_json::from_str(done?.get())?)
    }
    pub fn close(&self) {
        self.program.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_refused_change_says_why() {
        let of = |detail: &str| reason(fault!("scannerFailed", detail = detail));
        assert!(of("gone").is("memoryGone") && of("noway").is("memoryNoWay"));
        assert_eq!(of("write no room").0, fault!("memoryWrite", detail = "no room").0);
        assert!(of("something else").is("scannerFailed"));
        assert!(reason(fault!("invalidInput")).is("invalidInput"));
    }
}
