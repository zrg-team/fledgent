//! New versions of the app, from the releases on GitHub. The page asks and shows, this does the work.
//! A download waits on the disk until the user wants to reload. So it needs no memory, and it is
//! still there when the app was closed meanwhile. On Windows the installer takes over at the end, see
//! `installer.nsh`.
use crate::Slot;
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};
use tauri::{
    async_runtime::spawn_blocking,
    utils::{config::BundleType, platform::bundle_type},
    AppHandle, Manager,
};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// Nobody waits for the answer, but it should not come much later than the first page.
const ANSWER: Duration = Duration::from_secs(20);
/// A connection that says nothing for so long is broken.
const SILENCE: Duration = Duration::from_secs(45);

#[derive(Serialize, Clone, Copy, PartialEq, Default, Debug)]
#[serde(rename_all = "camelCase")]
enum Stage {
    #[default]
    Idle,
    Looking,
    /// There is a new version, and nobody has asked for it yet.
    Found,
    Loading,
    /// It is on the disk, and its signature is right.
    Ready,
    Placing,
}
#[derive(Serialize, Clone)]
struct Failed {
    /// What was tried.
    at: Stage,
    why: String,
}
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct News {
    /// Whether this copy can replace itself. One that somebody has built can not.
    able: bool,
    current: String,
    stage: Stage,
    version: Option<String>,
    notes: Option<String>,
    /// How many bytes are here, and how many it will be.
    done: u64,
    total: Option<u64>,
    failed: Option<Failed>,
}
#[derive(Default)]
struct Held {
    news: News,
    update: Option<Update>,
}
#[derive(Default)]
pub struct Updates(Mutex<Held>);

impl Updates {
    /// Changes what is known, and says how it is then.
    fn tell(&self, app: &AppHandle, change: impl FnOnce(&mut Held)) -> News {
        let mut held = self.0.lock().unwrap_or_else(|broken| broken.into_inner());
        change(&mut held);
        let current = app.package_info().version.to_string();
        News { able: able(), current, ..held.news.clone() }
    }
    /// Goes on to `next`, unless something else is going on. Two clicks are one download.
    fn go(&self, from: &[Stage], next: Stage) -> bool {
        let mut held = self.0.lock().unwrap_or_else(|broken| broken.into_inner());
        let free = from.contains(&held.news.stage);
        if free {
            held.news = News { stage: next, done: 0, total: None, failed: None, ..held.news.clone() };
        }
        free
    }
}

/// An installer has left its name in the program. There is no release for the other kinds.
fn able() -> bool {
    use BundleType::*;
    !cfg!(debug_assertions) && matches!(bundle_type(), Some(Nsis | App | Deb))
}
fn folder(app: &AppHandle) -> Result<PathBuf, Error> {
    Ok(app.path().app_cache_dir()?.join("update"))
}
/// Where the download of a version waits. A version has only letters, digits, `.`, `-` and `+`.
fn place(dir: &Path, version: &str) -> PathBuf {
    dir.join(format!("{version}.package"))
}
/// Removes the downloads of other versions, and those that were cut off.
fn tidy(dir: &Path, keep: Option<&Path>) {
    for file in fs::read_dir(dir).into_iter().flatten().flatten() {
        if Some(&*file.path()) != keep {
            let _ = fs::remove_file(file.path());
        }
    }
}
fn save(dir: &Path, file: &Path, bytes: &[u8]) -> Result<(), Error> {
    fs::create_dir_all(dir)?;
    let part = file.with_extension("part");
    fs::write(&part, bytes)?;
    Ok(fs::rename(part, file)?)
}

async fn find(app: &AppHandle) -> Result<Option<(Update, bool)>, Error> {
    let going = app.clone();
    let updater = app
        .updater_builder()
        .timeout(ANSWER)
        .configure_client(|client| client.read_timeout(SILENCE))
        // The installer needs the place of the background program.
        .on_before_exit(move || {
            if let Ok(mut slot) = going.state::<Slot>().lock() {
                slot.take();
            }
        })
        .build()?;
    let dir = folder(app)?;
    let found = match updater.check().await {
        // The new version is not for this system.
        Err(Error::TargetNotFound(_) | Error::TargetsNotFound(_)) => None,
        other => other?,
    };
    let look = move || {
        let file = found.as_ref().map(|update| place(&dir, &update.version));
        tidy(&dir, file.as_deref());
        let update = found?;
        let ready = fs::read(file?).is_ok_and(|bytes| update.verify(&bytes).is_ok());
        Some((update, ready))
    };
    Ok(spawn_blocking(look).await?)
}

#[tauri::command]
pub fn update_state(app: AppHandle) -> News {
    app.state::<Updates>().tell(&app, |_| {})
}

/// Asks GitHub for the newest version. Whoever has one already, or is getting it, keeps it.
#[tauri::command]
pub async fn update_look(app: AppHandle) -> News {
    let updates = app.state::<Updates>();
    if !able() || !updates.go(&[Stage::Idle, Stage::Found], Stage::Looking) {
        return update_state(app.clone());
    }
    let found = find(&app).await;
    updates.tell(&app, |held| match found {
        Ok(found) => {
            let (update, ready) = found.unzip();
            held.news = News {
                stage: match ready {
                    None => Stage::Idle,
                    Some(false) => Stage::Found,
                    Some(true) => Stage::Ready,
                },
                version: update.as_ref().map(|u| u.version.clone()),
                notes: update.as_ref().and_then(|u| u.body.clone()),
                ..News::default()
            };
            held.update = update;
        }
        Err(why) => {
            held.news.stage = if held.update.is_some() { Stage::Found } else { Stage::Idle };
            held.news.failed = Some(Failed { at: Stage::Looking, why: why.to_string() });
        }
    })
}

async fn load(app: &AppHandle, update: Update) -> Result<(), Error> {
    let updates = app.state::<Updates>();
    let count = |more: usize, total| {
        updates.tell(app, |held| {
            held.news.done += more as u64;
            held.news.total = total;
        });
    };
    // This also checks the signature.
    let bytes = update.download(count, || {}).await?;
    let dir = folder(app)?;
    spawn_blocking(move || save(&dir, &place(&dir, &update.version), &bytes)).await?
}
/// Downloads the version that was found.
#[tauri::command]
pub async fn update_load(app: AppHandle) -> News {
    let updates = app.state::<Updates>();
    if !updates.go(&[Stage::Found], Stage::Loading) {
        return update_state(app.clone());
    }
    let mut update = None;
    updates.tell(&app, |held| update = held.update.clone());
    let done = match update {
        Some(update) => load(&app, update).await,
        None => Err(Error::ReleaseNotFound),
    };
    updates.tell(&app, |held| match done {
        Ok(()) => held.news.stage = Stage::Ready,
        Err(why) => {
            held.news.stage = Stage::Found;
            held.news.failed = Some(Failed { at: Stage::Loading, why: why.to_string() });
        }
    })
}

/// Installs what was downloaded and opens the app again. It only answers when that did not work.
#[tauri::command]
pub async fn update_place(app: AppHandle) -> News {
    let updates = app.state::<Updates>();
    if !updates.go(&[Stage::Ready], Stage::Placing) {
        return update_state(app.clone());
    }
    let mut update = None;
    updates.tell(&app, |held| update = held.update.clone());
    let file = update.as_ref().zip(folder(&app).ok()).map(|(u, dir)| place(&dir, &u.version));
    let work = {
        let (update, file) = (update, file.clone());
        move || {
            let (Some(update), Some(file)) = (update, file) else { return Err(Error::ReleaseNotFound) };
            // On Windows this ends the app.
            update.install(fs::read(file)?)
        }
    };
    let done = spawn_blocking(work).await.map_err(Error::from).and_then(|done| done);
    let Err(why) = done else { app.restart() };
    updates.tell(&app, |held| {
        let whole = file.and_then(|file| fs::read(file).ok()).zip(held.update.as_ref());
        // What was damaged on the disk has to be downloaded again.
        let ready = whole.is_some_and(|(bytes, update)| update.verify(&bytes).is_ok());
        held.news.stage = if ready { Stage::Ready } else { Stage::Found };
        held.news.failed = Some(Failed { at: Stage::Placing, why: why.to_string() });
    })
}

/// Goes all the way without a click, and writes each step into the file that `FLEDGENT_TRIAL` names.
#[cfg(feature = "trial")]
pub fn trial(app: AppHandle) {
    use std::io::Write;
    let Some(diary) = std::env::var_os("FLEDGENT_TRIAL") else { return };
    let note = move |news: News| {
        let why = news.failed.map(|failed| format!(" {}", failed.why)).unwrap_or_default();
        let stage = format!("{:?}", news.stage).to_lowercase();
        let mut file = fs::OpenOptions::new().create(true).append(true).open(&diary).unwrap();
        writeln!(file, "{stage} {}{why}", news.current).unwrap();
    };
    tauri::async_runtime::spawn(async move {
        note(update_look(app.clone()).await);
        note(update_load(app.clone()).await);
        note(update_place(app).await);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(stage: Stage) -> Updates {
        let news = News { stage, version: Some("2.0.0".into()), done: 7, ..News::default() };
        Updates(Mutex::new(Held { news, update: None }))
    }

    #[test]
    fn two_clicks_are_one_download() {
        let updates = at(Stage::Found);
        assert!(updates.go(&[Stage::Found], Stage::Loading));
        assert!(!updates.go(&[Stage::Found], Stage::Loading));
        let held = updates.0.lock().unwrap();
        assert_eq!((held.news.stage, held.news.done), (Stage::Loading, 0));
        assert_eq!(held.news.version.as_deref(), Some("2.0.0"));
    }

    #[test]
    fn looking_again_does_not_lose_what_is_downloaded() {
        for stage in [Stage::Loading, Stage::Ready, Stage::Placing] {
            assert!(!at(stage).go(&[Stage::Idle, Stage::Found], Stage::Looking));
        }
    }

    #[test]
    fn only_the_download_of_this_version_stays() {
        let dir = std::env::temp_dir().join(format!("fledgent-update-{}", std::process::id()));
        for version in ["1.0.0", "1.1.0"] {
            save(&dir, &place(&dir, version), b"all of it").unwrap();
        }
        fs::write(dir.join("1.2.0.part"), "cut off").unwrap();
        let keep = place(&dir, "1.1.0");
        tidy(&dir, Some(&keep));
        let left: Vec<_> = fs::read_dir(&dir).unwrap().map(|f| f.unwrap().path()).collect();
        assert_eq!(left, [keep]);
        tidy(&dir, None);
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        fs::remove_dir(&dir).unwrap();
        // Nothing was ever downloaded.
        tidy(&dir, None);
    }
}
