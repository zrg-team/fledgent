//! A failure that the interface can translate: a code and the values for its text.
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize, Debug)]
pub struct Fault {
    pub code: &'static str,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub params: BTreeMap<&'static str, String>,
}
impl Fault {
    pub fn new(code: &'static str) -> Self {
        Fault { code, params: BTreeMap::new() }
    }
    pub fn with(mut self, key: &'static str, value: impl ToString) -> Self {
        self.params.insert(key, value.to_string());
        self
    }
}
impl From<rusqlite::Error> for Fault {
    fn from(e: rusqlite::Error) -> Self {
        Fault::new("skillStoreFailed").with("detail", e)
    }
}
/// A folder or file that could not be changed, often because a program has it open.
pub fn disk(e: std::io::Error) -> Fault {
    Fault::new("skillFolderBusy").with("detail", e.kind())
}
pub type Result<T> = std::result::Result<T, Fault>;
