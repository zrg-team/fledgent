//! Single-use, in-memory questions owned by the app that started the terminal.
//! A missing window, expired answer or stopped session always means no.
use crate::{fault, fault::Res, home::random, types::now};
use parking_lot::Mutex;
use serde_json::Value;
use std::{
    collections::BTreeMap,
    sync::{
        mpsc::{self, RecvTimeoutError, SyncSender},
        LazyLock,
    },
    time::{Duration, Instant},
};

struct Request {
    shown: Value,
    answer: SyncSender<bool>,
}
static WAITING: LazyLock<Mutex<BTreeMap<String, Request>>> = LazyLock::new(Mutex::default);

pub fn pending() -> Vec<Value> {
    WAITING.lock().values().map(|r| r.shown.clone()).collect()
}

pub fn resolve(id: &str, allow: bool) -> Res<()> {
    let expired = || fault!("permissionChanged");
    let request = WAITING.lock().remove(id).ok_or_else(expired)?;
    request.answer.send(allow).map_err(|_| expired())
}

pub(super) fn ask(shown: Value, live: &dyn Fn() -> bool) -> bool {
    wait(shown, live, Duration::from_secs(90))
}

fn wait(mut shown: Value, live: &dyn Fn() -> bool, timeout: Duration) -> bool {
    let id = random(16);
    let (answer, reply) = mpsc::sync_channel(1);
    shown["id"] = id.clone().into();
    shown["at"] = now().into();
    WAITING.lock().insert(id.clone(), Request { shown, answer });
    let end = Instant::now() + timeout;
    let mut allow = false;
    while live() && Instant::now() < end {
        let left = end.saturating_duration_since(Instant::now());
        match reply.recv_timeout(left.min(Duration::from_millis(300))) {
            Ok(value) => {
                allow = value;
                break;
            }
            Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => continue,
        }
    }
    WAITING.lock().remove(&id);
    allow && live() && Instant::now() < end
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::thread;
    #[test]
    fn an_answer_counts_once_only_and_only_while_the_session_is_open() {
        for yes in [false, true] {
            let handle = thread::spawn(|| ask(json!({"member":"approval-test"}), &|| true));
            let mut id = None;
            for _ in 0..200 {
                if let Some(r) = pending().iter().find(|r| r["member"] == "approval-test") {
                    id = Some(r["id"].as_str().unwrap().to_owned());
                    break;
                }
                thread::sleep(Duration::from_millis(10));
            }
            let id = id.unwrap();
            resolve(&id, yes).unwrap();
            assert!(resolve(&id, true).is_err());
            assert_eq!(handle.join().unwrap(), yes);
        }
        assert!(!ask(json!({"member":"stopped"}), &|| false));
        assert!(!wait(json!({"member":"timeout"}), &|| true, Duration::from_millis(5)));
        assert!(!pending().iter().any(|r| r["member"] == "timeout"));
    }
}
