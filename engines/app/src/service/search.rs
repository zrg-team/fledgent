//! Finds what was said in conversations, also in those that ended long ago.
use super::{
    asks::Find,
    storage::{mark, word, Stored},
    Service,
};
use crate::{fault::Res, history::live::Finder, home::World};
use fledgent_js::{self as js, words::fold};
use serde::{Deserialize, Serialize};
use serde_json::{json, value::RawValue, Value};
use std::{
    collections::HashMap,
    sync::{mpsc::channel, Arc},
    thread,
    time::{Duration, Instant},
};

/// So many rows of one conversation, and of each one when all are searched.
const MANY: usize = 500;
const FEW: usize = 3;
/// One answer looks through so many conversations, or bytes of them. That takes about half a second.
/// The first one is smaller, because most people look for something recent.
const FIRST: (usize, f64) = (40, 3e8);
const NEXT: (usize, f64) = (300, 1e9);
/// What runs is only known after the first look at everything. No search waits for that.
const PATIENCE: Duration = Duration::from_millis(500);

/// Whether a text has all words of another one, in any order.
fn has_words(text: &str, words: &str) -> bool {
    let all = fold(text);
    fold(words).split(js::is_space).all(|word| all.contains(word))
}

#[derive(Deserialize)]
struct Found {
    of: usize,
    hits: Box<RawValue>,
    count: f64,
}
/// `count` also has those that are left out.
#[derive(Serialize)]
pub struct Matches {
    hits: Box<RawValue>,
    count: f64,
}
#[derive(Serialize)]
pub struct Page {
    pub list: Vec<Value>,
    /// How many conversations were looked through, and how many there are.
    pub looked: usize,
    pub total: f64,
    pub next: Option<usize>,
}
pub struct Search(Finder);
impl Search {
    pub fn new(world: &Arc<World>) -> Self {
        Search(Finder::new(world))
    }
    pub fn compacts(&self, sessions: Value) -> Res<Box<RawValue>> {
        self.0.compacts(sessions)
    }
    pub fn one(&self, app: &Service, q: &Find) -> Res<Matches> {
        let mut session = json!({ "client": q.client, "key": q.key });
        if let Some(run) = app.runs.file(&q.key) {
            session["run"] = run.into();
        }
        if let Some(task) = &q.task {
            session["task"] = task.as_str().into();
        }
        let mut find = json!({ "text": q.text, "sessions": [session], "most": MANY });
        if let Some(role) = &q.role {
            find["role"] = role.as_str().into();
        } else if let Some(tools) = q.tools {
            find["tools"] = tools.into();
        }
        let found = self.0.find::<Vec<Found>>(find)?.into_iter().next();
        let none = || Matches { hits: RawValue::from_string("[]".into()).unwrap(), count: 0.0 };
        Ok(found.map_or_else(none, |x| Matches { hits: x.hits, count: x.count }))
    }
    /// The same rows, for somebody who chooses among them. The newest is the first.
    pub fn hits(&self, app: &Service, q: &Find) -> Res<Vec<Value>> {
        Ok(serde_json::from_str(self.one(app, q)?.hits.get())?)
    }
    pub fn all(
        &self,
        app: &Arc<Service>,
        text: &str,
        // Which sessions are looked through.
        mut query: Value,
        from: usize,
    ) -> Res<Page> {
        let (count, bytes) = if from > 0 { NEXT } else { FIRST };
        let ((done, running), own, start) = (channel(), app.clone(), Instant::now());
        thread::spawn(move || done.send(own.storage.running(&own).unwrap_or_default()));
        let part = [("own", true.into()), ("sort", "new".into()), ("from", from.into())];
        for (name, value) in part.into_iter().chain([("count", count.into())]) {
            query[name] = value;
        }
        let page = app.storage.sessions(app, query)?;
        let mut size = 0.0;
        let amount = |s: &Stored, name: &str| s.get(name).and_then(Value::as_f64).unwrap_or(0.0);
        let end = page.list.iter().position(|s| {
            size += Some(amount(s, "full")).filter(|n| *n > 0.0).unwrap_or(amount(s, "bytes"));
            size > bytes
        });
        let mut sessions = page.list;
        sessions.truncate(end.map_or(usize::MAX, |end| end + 1));
        let mut by: HashMap<usize, Found> = HashMap::new();
        if !sessions.is_empty() {
            let keys = sessions.iter().map(|s| json!({ "client": s["client"], "key": s["key"] }));
            let keys: Vec<Value> = keys.collect();
            let found = json!({ "text": text, "most": FEW, "sessions": keys });
            by.extend(self.0.find::<Vec<Found>>(found)?.into_iter().map(|x| (x.of, x)));
        }
        let looked = from + sessions.len();
        let next = (!sessions.is_empty() && (looked as f64) < page.total).then_some(looked);
        let running = running.recv_timeout(PATIENCE.saturating_sub(start.elapsed()));
        let running = running.unwrap_or_default();
        let mut list = vec![];
        for (i, mut s) in sessions.into_iter().enumerate() {
            let found = by.remove(&i);
            let count = found.as_ref().map_or(0.0, |x| x.count);
            let shown = |name| word(&s, name).unwrap_or_default();
            if count == 0.0 && !has_words(&format!("{} {}", shown("title"), shown("prompt")), text)
            {
                continue;
            }
            let hits = found.map(|x| serde_json::from_str(x.hits.get())).transpose()?;
            s.insert("hits".into(), hits.unwrap_or_else(|| json!([])));
            s.insert("count".into(), js::number(count));
            mark(&running, &mut s);
            list.push(s.into());
        }
        Ok(Page { list, looked, total: page.total, next })
    }
    pub fn close(&self) {
        self.0.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn words_are_found_without_their_accents_and_in_any_order() {
        assert!(has_words("Đường phố Sài Gòn", "sai DUONG"));
        assert!(has_words("Cafe\u{301}  bar", "café"));
        assert!(!has_words("Sài Gòn", "sai ha"));
        assert!(has_words("anything", "  "));
    }
}
