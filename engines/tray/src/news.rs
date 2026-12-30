//! What is worth a notification: a session that needs an answer, has finished or closed with an error.
//! It waits a moment first, because a session often goes on by itself, and somebody who looks at the
//! window needs no notification.
use crate::{
    desk::{small, Mood, Now},
    shell::send,
    Event,
};
use std::{collections::HashMap, thread, time::Duration};

/// Most of what changes back does so sooner.
const MOMENT: Duration = Duration::from_secs(3);
/// More lines than this are cut off by every system.
const LINES: usize = 4;

#[derive(Debug, PartialEq)]
pub struct Note {
    pub title: String,
    pub body: String,
    /// The session that a click opens. Without it, only the window.
    pub show: Option<String>,
}
/// In the language of the user.
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct Texts {
    pub waiting: String,
    pub done: String,
    pub failed: String,
}

#[derive(Default)]
pub struct News {
    /// How each session was at the last look. None before the first one, when everything would be new.
    known: Option<HashMap<String, Mood>>,
    /// The sessions with something new, and how they were then.
    due: Vec<(String, Mood)>,
}
/// The same as on the page, see `eventOf` in `apps/ui/src/features/terminals/useTerminals.ts`.
fn new(before: Option<Mood>, now: Mood) -> bool {
    match now {
        Mood::Waiting | Mood::Failed => before != Some(now),
        Mood::Idle => before == Some(Mood::Working),
        _ => false,
    }
}
impl News {
    /// Takes note of what is different. `seen` means that the user looks at the window.
    pub fn look(&mut self, now: &Now, seen: bool) {
        let next: HashMap<_, _> = now.sessions.iter().map(|x| (x.id.clone(), x.mood)).collect();
        let before = self.known.replace(next);
        // What has changed again meanwhile is not worth a word any more.
        self.due.retain(|(id, mood)| now.sessions.iter().any(|x| x.id == *id && x.mood == *mood));
        if seen {
            return self.due.clear();
        }
        let Some(before) = before else { return };
        let count = self.due.len();
        for x in &now.sessions {
            let known = before.get(&x.id).copied();
            // One that failed before anybody knew it is old news.
            if new(known, x.mood) && !(known.is_none() && x.mood == Mood::Failed) {
                self.due.push((x.id.clone(), x.mood));
            }
        }
        if self.due.len() > count {
            small("moment", || {
                thread::sleep(MOMENT);
                send(Event::Due);
            });
        }
    }
    /// What the user gets to hear now, all in one.
    pub fn take(&mut self, now: &Now, texts: &Texts) -> Option<Note> {
        let text = |mood| match mood {
            Mood::Waiting => &texts.waiting,
            Mood::Failed => &texts.failed,
            _ => &texts.done,
        };
        let due = std::mem::take(&mut self.due);
        let all: Vec<_> = now.sessions.iter().filter(|x| due.iter().any(|(id, _)| *id == x.id)).collect();
        match all[..] {
            [] => None,
            [x] => {
                let place = x.project.iter().map(|name| format!("{name} · "));
                let body = place.collect::<String>() + text(x.mood);
                Some(Note { title: x.name.clone(), body, show: Some(x.id.clone()) })
            }
            _ => {
                let mut lines: Vec<_> =
                    all.iter().take(LINES).map(|x| format!("{}: {}", x.name, text(x.mood))).collect();
                if all.len() > LINES {
                    lines.push(format!("+{}", all.len() - LINES));
                }
                Some(Note { title: "Fledgent".into(), body: lines.join("\n"), show: None })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::desk::Session;

    fn now(all: &[(&str, Mood)]) -> Now {
        let one = |(id, mood): &(&str, Mood)| Session {
            id: (*id).into(),
            name: format!("Session {id}"),
            project: (*id == "a").then(|| "shop".into()),
            mood: *mood,
            bare: false,
        };
        Now { sessions: all.iter().map(one).collect() }
    }
    fn texts() -> Texts {
        Texts { waiting: "needs you".into(), done: "is done".into(), failed: "failed".into() }
    }
    fn after(steps: &[(&[(&str, Mood)], bool)]) -> Option<Note> {
        let mut news = News::default();
        for (all, seen) in steps {
            news.look(&now(all), *seen);
        }
        news.take(&now(steps.last().unwrap().0), &texts())
    }
    use Mood::*;

    #[test]
    fn says_what_a_session_needs_and_what_is_done() {
        let note = after(&[(&[("a", Working)], false), (&[("a", Waiting)], false)]).unwrap();
        assert_eq!((note.title.as_str(), note.body.as_str()), ("Session a", "shop · needs you"));
        assert_eq!(note.show.as_deref(), Some("a"));
        let note = after(&[(&[("b", Working)], false), (&[("b", Idle)], false)]).unwrap();
        assert_eq!(note.body, "is done");
        assert_eq!(after(&[(&[("b", Idle)], false), (&[("b", Failed)], false)]).unwrap().body, "failed");
    }
    #[test]
    fn is_quiet_about_what_the_user_sees_or_what_is_old() {
        // At the first look everything would be new.
        assert_eq!(after(&[(&[("a", Waiting)], false)]), None);
        assert_eq!(after(&[(&[("a", Working)], true), (&[("a", Idle)], true)]), None);
        // It happened while the user was looking, and then the window was closed.
        let steps: &[(&[(&str, Mood)], bool)] =
            &[(&[("a", Working)], true), (&[("a", Idle)], true), (&[("a", Idle)], false)];
        assert_eq!(after(steps), None);
        // Only a session that has worked has finished something.
        assert_eq!(after(&[(&[("a", Open)], false), (&[("a", Idle)], false)]), None);
        assert_eq!(after(&[(&[], false), (&[("a", Failed)], false)]), None);
    }
    #[test]
    fn forgets_what_goes_on_by_itself() {
        let steps: &[(&[(&str, Mood)], bool)] =
            &[(&[("a", Working)], false), (&[("a", Idle)], false), (&[("a", Working)], false)];
        assert_eq!(after(steps), None);
    }
    #[test]
    fn many_are_one() {
        let ids = ["a", "b", "c", "d", "e", "f"];
        let (before, done) = (ids.map(|id| (id, Working)), ids.map(|id| (id, Idle)));
        let note = after(&[(&before, false), (&done, false)]).unwrap();
        assert_eq!(note.show, None);
        assert_eq!(note.body.lines().count(), 5);
        assert!(note.body.ends_with("\n+2"));
    }
}
