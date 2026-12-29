//! What one model call made by Fledgent used, read from the reply of the client.
//! These calls leave no session log, so this is the only record of them.
use crate::clients::own;
use fledgent_clients::Client;
use fledgent_scan::session::Tokens;
use serde_json::Value;

pub struct Receipt {
    pub text: String,
    pub calls: Vec<Call>,
}
#[derive(Debug, PartialEq)]
pub struct Call {
    pub model: Option<String>,
    pub tokens: Tokens,
    /// Set when the client itself named an amount.
    pub usd: Option<f64>,
}

pub fn read(client: &str, output: &str) -> Option<Receipt> {
    own(Client::of(client)?).receipt(output)
}
pub fn count(v: &Value) -> u64 {
    v.as_u64().unwrap_or(0)
}
