//! Downloads from the public skill registries and GitHub. Requests hold search words and the
//! names of skills, and nothing about the user or the project.
use crate::store::{now, Store};
use serde::Deserialize;
use std::{
    sync::atomic::{AtomicUsize, Ordering::Relaxed},
    time::Duration,
};

const LIMIT: u64 = 16 << 20;
const THREADS: usize = 8;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Miss {
    /// The site answered that it does not have this.
    Gone,
    /// No usable answer.
    Down,
}
pub struct Web {
    agent: ureq::Agent,
    pub skills: String,
    pub skillmd: String,
    pub github: String,
    pub raw: String,
}
#[derive(Deserialize, Default, Clone)]
pub struct Sites {
    /// One server that stands in for all of them, for tests and mirrors.
    pub base: Option<String>,
}
/// A file to download, and how old a saved copy may be.
pub struct Want {
    pub key: String,
    pub url: String,
    pub age: i64,
}
pub struct Got {
    pub at: i64,
    pub text: String,
    /// The site did not answer, so this is an older copy.
    pub old: bool,
}
impl Web {
    pub fn new(sites: &Sites) -> Self {
        let config = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(25)))
            .timeout_connect(Some(Duration::from_secs(8)))
            .http_status_as_error(false)
            .user_agent(env!("CARGO_PKG_NAME"))
            .build();
        let base = sites.base.as_deref().map(|b| b.trim_end_matches('/').to_owned());
        let site = |name: &str, real: &str| match &base {
            Some(b) => format!("{b}/{name}"),
            None => real.to_owned(),
        };
        Web {
            agent: config.into(),
            skills: site("skills", "https://skills.sh/api"),
            skillmd: site("skillmd", "https://api.skillmd.com"),
            github: site("github", "https://api.github.com"),
            raw: site("raw", "https://raw.githubusercontent.com"),
        }
    }
    pub fn get(&self, url: &str) -> Result<Vec<u8>, Miss> {
        let mut answer = self.agent.get(url).call().map_err(|_| Miss::Down)?;
        match answer.status().as_u16() {
            200 => {}
            404 | 410 => return Err(Miss::Gone),
            _ => return Err(Miss::Down),
        }
        answer.body_mut().with_config().limit(LIMIT).read_to_vec().map_err(|_| Miss::Down)
    }
    pub fn text(&self, url: &str) -> Result<String, Miss> {
        String::from_utf8(self.get(url)?).map_err(|_| Miss::Down)
    }
    /// Several downloads at once. A saved copy is used while it is young, or when a site is down.
    pub fn all(&self, store: &Store, wants: &[Want], fresh: bool) -> Vec<Result<Got, Miss>> {
        let saved: Vec<_> = wants.iter().map(|w| store.web(&w.key)).collect();
        let young =
            |i: usize| !fresh && saved[i].as_ref().is_some_and(|s| now() - s.0 < wants[i].age);
        let todo: Vec<usize> = (0..wants.len()).filter(|i| !young(*i)).collect();
        let mut new = many(&todo, |i| self.text(&wants[*i].url));
        let mut out = Vec::new();
        for (i, old) in saved.into_iter().enumerate() {
            let answer = todo.iter().position(|n| *n == i).and_then(|n| new[n].take());
            out.push(match (answer, old) {
                (Some(Ok(text)), _) => {
                    let _ = store.save_web(&wants[i].key, &text);
                    Ok(Got { at: now(), text, old: false })
                }
                (Some(Err(Miss::Gone)), _) => Err(Miss::Gone),
                (Some(Err(_)), Some((at, text))) => Ok(Got { at, text, old: true }),
                (Some(Err(miss)), None) => Err(miss),
                (None, Some((at, text))) => Ok(Got { at, text, old: false }),
                (None, None) => Err(Miss::Down),
            });
        }
        out
    }
}
/// Runs the same work for every item, a few at a time, and keeps the order.
pub fn many<T: Sync, R: Send>(items: &[T], work: impl Fn(&T) -> R + Sync) -> Vec<Option<R>> {
    let next = AtomicUsize::new(0);
    let mut out: Vec<Option<R>> = items.iter().map(|_| None).collect();
    std::thread::scope(|s| {
        let run = || {
            let take = || Some(next.fetch_add(1, Relaxed)).filter(|i| *i < items.len());
            std::iter::from_fn(take).map(|i| (i, work(&items[i]))).collect::<Vec<_>>()
        };
        let threads: Vec<_> = (0..THREADS.min(items.len())).map(|_| s.spawn(run)).collect();
        for t in threads {
            for (i, r) in t.join().unwrap_or_default() {
                out[i] = Some(r);
            }
        }
    });
    out
}
/// Makes text safe to put into an address.
pub fn escape(text: &str) -> String {
    let plain = |b: u8| b.is_ascii_alphanumeric() || b"-_.~".contains(&b);
    text.bytes()
        .map(|b| if plain(b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}
/// The same for a path: its slashes stay.
pub fn escape_path(path: &str) -> String {
    path.split('/').map(escape).collect::<Vec<_>>().join("/")
}
