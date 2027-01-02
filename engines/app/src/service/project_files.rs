//! Who looks at the files of a project, and when: before a session, now and then for the project on
//! the screen, and in the background for one that learns. The list of all projects never does.
use super::Service;
use crate::{
    clients::profile::{refresh, share, unshare},
    fault,
    fault::Res,
    paths::join,
    written::{Choice, Keep, Plan, Shown, When, Wish, QUIET},
};
use fledgent_files::{glance, Place};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::{
    sync::Arc,
    thread,
    time::{Duration, Instant},
};

/// How often the files of the project on the screen are looked at. It takes under a millisecond.
const LOOK: Duration = Duration::from_secs(2);
/// How often files are tried again that could not be written.
const AGAIN: Duration = Duration::from_secs(15);
/// The page says every few seconds which project it shows. After this it is closed or asleep.
const SHOWN: Duration = Duration::from_secs(60);

/// The project on the screen, and what its files looked like.
#[derive(Default)]
pub(super) struct Screen(Mutex<Option<Open>>);
struct Open {
    id: String,
    heard: Instant,
    mark: Option<String>,
}
impl Screen {
    pub fn shows(&self, id: &str) {
        let mut open = self.0.lock();
        let mark = open.take().filter(|open| open.id == id).and_then(|open| open.mark);
        *open = Some(Open { id: id.to_owned(), heard: Instant::now(), mark });
    }
}
/// See `packages/contracts/written.ts`.
#[derive(Deserialize)]
pub(super) struct Ask {
    act: Option<Act>,
    /// Which text stays, for `decide`.
    keep: Option<Keep>,
    /// Only in these files.
    files: Option<Vec<String>>,
    /// Where the files go, for `plan` and `move`.
    #[serde(flatten)]
    wish: Wish,
}
/// What the page gets: how it is, or what would happen.
#[derive(Serialize)]
#[serde(untagged)]
pub(super) enum Said {
    Shown(Shown),
    Plan(Plan),
}
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Act {
    Restore,
    Folder,
    Decide,
    Plan,
    Move,
    Share,
    /// What only looks like a key goes into the files too.
    Allow,
    /// Gives a file the text again from before a change outside.
    Undo,
}
impl Service {
    /// Takes over what somebody has changed in the files of a project, and tells its clients. True when
    /// the project is another one now.
    pub fn look_at_files(&self, id: &str, when: When) -> Res<bool> {
        let store = self.pool.get()?;
        // Without the rule, the next person to share the project would share these files too.
        let _ = store.keep_out(&self.world, id);
        let took = store.look_at_files(id, when)?;
        if took {
            self.tell_clients(id)?;
        }
        Ok(took)
    }
    /// Decides which text stays where both have changed one.
    pub fn decide_files(&self, id: &str, only: Option<&[String]>, keep: Keep) -> Res<()> {
        self.pool.get()?.decide_files(id, only, keep)?;
        self.tell_clients(id)
    }
    /// Puts the files of a project in another place, and tells its clients when there were some.
    pub fn move_files(&self, id: &str, wish: &Wish) -> Res<()> {
        let took = self.pool.get()?.move_to(&self.world, id, wish)?;
        let (place, mut a) = (self.shared_place(id)?, self.agent(id)?);
        let before = a.profiles.clone();
        match &place {
            Some(place) => share(&self.world, &mut a, place),
            None => unshare(&mut a),
        }
        if a.profiles != before {
            self.commit(id, |x| {
                x.profiles = a.profiles;
                Ok(())
            })?;
        }
        if took {
            self.tell_clients(id)?;
        }
        Ok(())
    }
    /// Where the files of a project are, when others see them and the profiles of its clients too.
    pub(super) fn shared_place(&self, id: &str) -> Res<Option<Place>> {
        self.pool.get()?.shared_place(id)
    }
    /// For a folder that is new here: files that are there already count.
    pub fn start_files(&self, id: &str, to: Choice, agreed: Vec<String>) -> Res<()> {
        let wish = Wish { to, agreed, join: true, theirs: true, ..Wish::default() };
        self.move_files(id, &wish)
    }
    fn tell_clients(&self, id: &str) -> Res<()> {
        let mut a = self.agent(id)?;
        let before = a.profiles.clone();
        // A profile that can not be written now is shown as an old one.
        let _ = refresh(&self.world, &mut a);
        if a.profiles != before {
            self.commit(id, |x| {
                x.profiles = a.profiles;
                Ok(())
            })?;
        }
        Ok(())
    }
    pub(super) fn project_files(&self, id: &str, ask: Ask) -> Res<Said> {
        let (a, act) = (self.agent(id)?, ask.act);
        self.look_at_files(&a.id, When::Now)?;
        if act == Some(Act::Plan) {
            let plan = self.pool.get()?.plan_files(&self.world, &a.id, ask.wish.to)?;
            return Ok(Said::Plan(plan));
        }
        if act == Some(Act::Move) {
            self.move_files(&a.id, &ask.wish)?;
        }
        if act == Some(Act::Share) {
            self.pool.get()?.share_files(&a.id, ask.files.as_deref())?;
        }
        if act == Some(Act::Decide) {
            let keep = ask.keep.ok_or_else(|| fault!("invalidInput"))?;
            self.decide_files(&a.id, ask.files.as_deref(), keep)?;
        }
        if act == Some(Act::Allow) {
            self.pool.get()?.allow_keys(&a.id, &ask.wish.no_keys)?;
        }
        if act == Some(Act::Undo) {
            for file in ask.files.iter().flatten() {
                self.pool.get()?.undo_edit(&a.id, file)?;
            }
            self.tell_clients(&a.id)?;
        }
        let shown = self.pool.get()?.show_files(&self.world, &a.id, act == Some(Act::Restore))?;
        if act == Some(Act::Folder) {
            // With the name of a file, that one is chosen among the others.
            let file =
                ask.files.iter().flatten().find(|file| shown.all.iter().any(|x| x.file == **file));
            match file {
                Some(file) => crate::programs::show_folder(&join(&[&shown.folder, file]), true)?,
                None => crate::programs::show_folder(&shown.folder, false)?,
            }
        }
        Ok(Said::Shown(shown))
    }
    /// Looks at the project on the screen when one of its files is another one.
    pub(super) fn look_at_screen(&self) -> Res<bool> {
        let (id, seen) = match &*self.screen.0.lock() {
            Some(open) if open.heard.elapsed() < SHOWN => (open.id.clone(), open.mark.clone()),
            _ => return Ok(false),
        };
        let now = glance(&self.pool.get()?.place_of(&id)?);
        // Somebody who is writing is not disturbed. The next look comes soon.
        if Some(&now.mark) == seen.as_ref() || !now.is_quiet(QUIET) {
            return Ok(false);
        }
        let took = self.look_at_files(&id, When::Quiet)?;
        if let Some(open) = self.screen.0.lock().as_mut().filter(|open| open.id == id) {
            open.mark = Some(now.mark);
        }
        Ok(took)
    }
    /// Makes the files of the projects that have none yet, tries again what another program held, and
    /// looks at the project on the screen. Nothing waits for it.
    pub(super) fn look_after_files(self: &Arc<Self>) {
        let app = Arc::downgrade(self);
        thread::spawn(move || {
            let mut last = None::<Instant>;
            while let Some(app) = app.upgrade() {
                // When this fails, the next look tries again.
                if last.is_none_or(|last| last.elapsed() >= AGAIN) {
                    let _ = app.pool.get().and_then(|store| match last {
                        None => {
                            store.finish_moves(&app.world);
                            store.settle_files()
                        }
                        Some(_) => store.write_waiting(),
                    });
                    last = Some(Instant::now());
                }
                let _ = app.look_at_screen();
                drop(app);
                thread::sleep(LOOK);
            }
        });
    }
}
