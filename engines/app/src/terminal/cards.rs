//! What is written down about a terminal, so that the app finds it again after a restart: a small
//! file for each. Only the user can read them, because they hold its key.
use super::host::Address;
use crate::{
    fault::Res,
    home::{private, there},
    paths::join,
    types::{now, Client},
};
use fledgent_js as js;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_with::skip_serializing_none;
use std::{
    fs,
    sync::Arc,
    time::{Duration, Instant, SystemTime},
};

/// The files are read again after this long, even when their folder looks the same.
const TRUSTED: Duration = Duration::from_secs(30);
/// An ended session can be resumed from the list for this long.
const SHELF: f64 = 7.0 * 86_400_000.0;

/// `code` is 0 when all went well. `stopped` means that the user ended it. `lost` means that it
/// ended while the app was closed, for example with the computer.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Ended {
    pub at: f64,
    pub code: f64,
    pub lost: Option<bool>,
    pub stopped: Option<bool>,
}
/// A terminal. It stays after its program has ended, until it is closed or the next one starts.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct State {
    pub id: String,
    pub client: Client,
    pub since: f64,
    pub ended: Option<Ended>,
}
/// One agent in a terminal of the app.
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct About {
    /// Identity and label at launch stay on the terminal even if the member leaves.
    pub member: Option<String>,
    pub member_name: Option<String>,
    /// The ID of the agent in Fledgent.
    pub agent: String,
    pub client: Client,
    /// The first line of the task that it was started with.
    pub task: Option<String>,
    /// What the session was called when it was last seen.
    pub title: Option<String>,
    /// The session that it is a copy of. Another program still has that one open.
    pub copy_of: Option<String>,
    /// Where it runs, when that is not the folder of the agent itself.
    pub dir: Option<String>,
    /// It may change what its own agent has, and it keeps that when it goes on.
    pub optimize: Option<bool>,
    /// The client's own ID of the session. With it, an ended session can go on.
    pub resume: Option<String>,
    /// The ID of the shell in a terminal of **Files**, see `shells.rs`. No client runs there.
    pub shell: Option<String>,
    pub id: String,
    pub since: f64,
    pub ended: Option<Ended>,
}
impl About {
    pub fn new(agent: &str, client: Client) -> Self {
        About {
            agent: agent.to_owned(),
            member: None,
            member_name: None,
            client,
            task: None,
            title: None,
            copy_of: None,
            dir: None,
            optimize: None,
            resume: None,
            shell: None,
            id: String::new(),
            since: 0.0,
            ended: None,
        }
    }
    pub fn state(&self) -> State {
        State {
            id: self.id.clone(),
            client: self.client,
            since: self.since,
            ended: self.ended.clone(),
        }
    }
}
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// Tests a skill draft.
    Check,
    /// A session that the user works with.
    Agent,
    /// The website of a project while it is looked at. It is not written down, because it ends with
    /// the app.
    Site,
    /// Installs a client or signs in with it, for the page that waits for it. Not written down either.
    Get,
    /// A shell that somebody works in themselves, in **Files**.
    Shell,
}
impl Kind {
    /// Whether other windows and the next start find it.
    pub fn is_kept(self) -> bool {
        matches!(self, Kind::Check | Kind::Agent | Kind::Shell)
    }
    /// Whether it runs on without the app. The others end, because nobody would see what they do.
    pub fn goes_on(self) -> bool {
        matches!(self, Kind::Agent | Kind::Shell)
    }
}
#[skip_serializing_none]
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Card {
    #[serde(flatten)]
    pub about: About,
    pub kind: Kind,
    /// Where its program listens. None after it has ended.
    pub at: Option<Address>,
    /// The hash of the word that only the program in it has, see `crate::messages::PROOF`.
    pub post: Option<String>,
}

/// Where a program of the session says how to hand something over to it, see `engines/tools/src/inbox.rs`.
pub fn inbox(dir: &str, id: &str) -> String {
    join(&[dir, &format!("{id}.inbox")])
}
/// The last look, and what the folder was like then. Every new name in it changes its time.
struct Seen {
    at: Instant,
    changed: SystemTime,
    list: Arc<Vec<Card>>,
}
pub struct Cards {
    dir: String,
    seen: Mutex<Option<Seen>>,
}
impl Cards {
    pub fn new(data: &str) -> Self {
        Cards { dir: join(&[data, "terminals"]), seen: Mutex::default() }
    }
    pub fn save(&self, card: &Card) -> Res<()> {
        if !there(&self.dir) {
            fs::create_dir_all(&self.dir)?;
            private(&self.dir, 0o700)?;
        }
        let file = self.file(&card.about.id);
        let temp = format!("{file}.{}", std::process::id());
        fs::write(&temp, js::text(card))?;
        private(&temp, 0o600)?;
        Ok(fs::rename(&temp, file)?)
    }
    pub fn remove(&self, id: &str) {
        // It is not there when it was never saved, or when another window was faster.
        let _ = fs::remove_file(self.file(id));
        let _ = fs::remove_file(inbox(&self.dir, id));
    }
    pub fn has(&self, id: &str) -> bool {
        there(&self.file(id))
    }
    pub fn all(&self) -> Arc<Vec<Card>> {
        let Ok(changed) = fs::metadata(&self.dir).and_then(|m| m.modified()) else {
            return Arc::default();
        };
        let mut seen = self.seen.lock();
        if let Some(seen) = &*seen {
            if seen.changed == changed && seen.at.elapsed() < TRUSTED {
                return seen.list.clone();
            }
        }
        let list = Arc::new(self.read());
        // One that is written at this moment can have the same time, so a folder that has just
        // changed is not trusted yet.
        if changed.elapsed().is_ok_and(|ago| ago > Duration::from_millis(100)) {
            *seen = Some(Seen { at: Instant::now(), changed, list: list.clone() });
        }
        list
    }
    fn read(&self) -> Vec<Card> {
        let names = fs::read_dir(&self.dir).into_iter().flatten().flatten();
        let mut names: Vec<_> =
            names.map(|e| e.file_name().to_string_lossy().into_owned()).collect();
        names.sort_unstable();
        names.retain(|name| js::pattern!(r"^[0-9a-f]{16}\.json$").is_match(name));
        let read = |name: &String| -> Option<Card> {
            let text = fs::read_to_string(join(&[&self.dir, name])).ok()?;
            let card: Card = serde_json::from_str(&text).ok()?;
            if card.about.ended.as_ref().is_some_and(|ended| now() - ended.at > SHELF) {
                self.remove(&card.about.id);
                return None;
            }
            Some(card)
        };
        names.iter().filter_map(read).collect()
    }
    fn file(&self, id: &str) -> String {
        join(&[&self.dir, &format!("{id}.json")])
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::Desk;
    fn card(id: &str) -> Card {
        let about = About { id: id.into(), since: 5.0, ..About::new("a", Client::Claude) };
        Card { about, kind: Kind::Agent, at: None, post: None }
    }
    #[test]
    fn cards_are_found_again_until_they_are_old() {
        let desk = Desk::new("cards");
        let cards = Cards::new(&desk.0);
        assert_eq!(cards.all().len(), 0);
        let mut one = card("0123456789abcdef");
        one.at = Some(Address { port: 5, v: None, key: "k".into(), proof: "p".into() });
        cards.save(&one).unwrap();
        let mut old = card("0000000000000000");
        old.about.ended = Some(Ended { at: 5.0, code: 0.0, lost: None, stopped: None });
        cards.save(&old).unwrap();
        desk.write("terminals/1111111111111111.json", "half of it");
        desk.write("terminals/other.json", "{}");
        assert_eq!(*cards.all(), [one.clone()]);
        assert!(cards.has("0123456789abcdef") && !cards.has("0000000000000000"));
        // The same list as long as nothing has come or gone.
        std::thread::sleep(Duration::from_millis(150));
        let first = cards.all();
        assert!(Arc::ptr_eq(&first, &cards.all()));
        cards.remove("0123456789abcdef");
        assert_eq!(cards.all().len(), 0);
    }
    #[test]
    fn a_card_of_the_earlier_program_is_understood() {
        let text = r#"{"agent":"a","client":"codex","kind":"agent","title":"t","copyOf":"k","optimize":true,"id":"0123456789abcdef","since":1767000000000,"at":{"port":4000,"v":1,"key":"k","proof":"p"},"ended":{"at":1,"code":1,"lost":true}}"#;
        let card: Card = serde_json::from_str(text).unwrap();
        assert_eq!(card.about.copy_of.as_deref(), Some("k"));
        assert_eq!(serde_json::from_str::<Card>(&js::text(&card)).unwrap(), card);
    }
}
