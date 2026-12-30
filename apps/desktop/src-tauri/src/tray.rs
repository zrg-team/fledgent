//! Speaks with `fledgent-tray`, the icon beside the clock. That program stays when this window ends, so
//! the browser in here does not have to. It is started by the first window and found again by the next
//! one. See `engines/tray`.
use crate::{program, runtime, runtime_of};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    env, fs,
    io::{self, BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpStream},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    time::Duration,
};
use tauri::{async_runtime::spawn_blocking, AppHandle, Manager};

/// It is on the same computer. A program that does not answer by then is not there any more.
const PATIENCE: Duration = Duration::from_secs(2);

/// Where it listens, and the word that lets a window in.
#[derive(Deserialize)]
struct Place {
    port: u16,
    key: String,
    version: String,
}
/// The connection. It also says that this window is still open.
#[derive(Default)]
pub struct Tray(Mutex<Option<TcpStream>>);

/// What the icon asks of the window.
struct Wish {
    /// The user wants to see the window, and maybe this session.
    show: Option<Option<String>>,
    quit: bool,
}
/// Tells `{"show":null}` from a line without it.
fn wish(line: &str) -> Option<Wish> {
    let said: Value = serde_json::from_str(line).ok()?;
    let show = said.get("show").map(|x| x.as_str().map(str::to_owned));
    Some(Wish { show, quit: said["quit"] == true })
}

/// In the folder with the data, see `World::now` in `engines/app/src/home.rs`.
fn file() -> Option<PathBuf> {
    let moved = env::var_os("FLEDGENT_HOME").filter(|dir| !dir.is_empty()).map(PathBuf::from);
    let dir = moved.or_else(|| Some(env::home_dir()?.join(".fledgent")))?;
    fs::create_dir_all(&dir).ok()?;
    Some(dir.join("tray.json"))
}
fn join(place: &Place) -> io::Result<TcpStream> {
    let window = TcpStream::connect_timeout(
        &SocketAddr::from((Ipv4Addr::LOCALHOST, place.port)),
        PATIENCE,
    )?;
    window.set_nodelay(true)?;
    window.set_write_timeout(Some(PATIENCE))?;
    Ok(window)
}
fn say(mut window: &TcpStream, what: &Value) -> io::Result<()> {
    window.write_all(format!("{what}\n").as_bytes())
}
/// Two windows with different versions would otherwise replace the icon of each other for ever.
fn older<V: std::str::FromStr + PartialOrd>(version: &str, own: &V) -> bool {
    version.parse::<V>().map_or(true, |other| other < *own)
}
/// The one that runs already. One from an older version of the app makes room.
fn found(file: &PathBuf, app: &AppHandle) -> Option<(TcpStream, Place)> {
    let place: Place = serde_json::from_slice(&fs::read(file).ok()?).ok()?;
    let window = join(&place).ok()?;
    if !older(&place.version, &app.package_info().version) {
        return Some((window, place));
    }
    say(&window, &json!({ "key": place.key, "quit": true })).ok()?;
    // It closes the connection when it ends.
    let _ = window.set_read_timeout(Some(PATIENCE));
    let _ = (&window).read(&mut [0; 64]);
    None
}
/// `first` is what it hears from the window. Without one it takes what the last window has left.
fn start(dir: &Path, file: &Path, first: Option<Value>) -> io::Result<Place> {
    // A Mac only shows notifications of a program in a bundle, see `BUNDLE` in `engines/tray/src/main.rs`.
    let dressed = dir.join("Fledgent.app/Contents/MacOS/fledgent-tray");
    let there = cfg!(target_os = "macos") && dressed.is_file();
    let mut tray = Command::new(if there { dressed } else { program(dir, "tray") });
    if first.is_none() {
        tray.arg("--start");
    }
    tray.current_dir(file.parent().unwrap_or(dir));
    tray.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // DETACHED_PROCESS and CREATE_NEW_PROCESS_GROUP.
        tray.creation_flags(0x208);
    }
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut tray, 0);
    let mut tray = tray.spawn()?;
    let (input, output) = (tray.stdin.take(), tray.stdout.take());
    let (mut input, output) = input.zip(output).ok_or(io::ErrorKind::BrokenPipe)?;
    if let Some(first) = first {
        input.write_all(format!("{first}\n").as_bytes())?;
    }
    let mut line = String::new();
    BufReader::new(output).read_line(&mut line)?;
    // Somebody has to take note of its end, or a dead process stays on the list of the system.
    #[cfg(unix)]
    std::thread::spawn(move || tray.wait());
    Ok(serde_json::from_str(&line)?)
}
/// Starts only the icon when the user has chosen that, and says whether it is there. When it runs already,
/// whoever opens the app wants the window: a click on the icon does the same, and a system can hide it.
pub fn instead(about: &tauri::PackageInfo) -> bool {
    let start = || -> Option<Place> {
        let (file, env) = (file()?, tauri::Env::default());
        let kept = file.with_file_name("tray-start.json");
        let mut choice: Value = serde_json::from_slice(&fs::read(&kept).ok()?).ok()?;
        let running = || join(&serde_json::from_slice(&fs::read(&file).ok()?).ok()?).ok();
        if choice["mini"] != true || running().is_some() {
            return None;
        }
        // The app can have moved since its last window.
        let own = json!(tauri::process::current_binary(&env).ok()?);
        if choice["app"] != own {
            choice["app"] = own;
            fs::write(&kept, choice.to_string()).ok()?;
        }
        start(&runtime_of(about, &env).ok()?, &file, None).ok()
    };
    start().is_some()
}

fn listen(app: AppHandle, window: TcpStream) {
    for line in BufReader::new(window).lines() {
        let Some(wish) = line.ok().and_then(|line| wish(&line)) else { break };
        if wish.quit {
            return app.exit(0);
        }
        if let (Some(session), Some(view)) = (wish.show, app.get_webview_window("main")) {
            let _ = view.unminimize();
            let _ = view.show();
            let _ = view.set_focus();
            if let Some(session) = session {
                let news = json!({ "detail": session });
                let _ = view.eval(format!("dispatchEvent(new CustomEvent('tray', {news}))"));
            }
        }
    }
    // The next news of the page starts it again.
    if let Ok(mut held) = app.state::<Tray>().0.lock() {
        *held = None;
    }
}

/// Says how things stand. Everything comes every time, so a new icon knows it all at once.
#[tauri::command]
pub async fn tray_tell(app: AppHandle, news: Value) -> Result<(), String> {
    let tell = move || -> io::Result<()> {
        let tray = app.state::<Tray>();
        let mut held = tray.0.lock().map_err(|_| io::ErrorKind::Other)?;
        if held.as_ref().is_some_and(|window| say(window, &news).is_ok()) {
            return Ok(());
        }
        let file = file().ok_or(io::ErrorKind::NotFound)?;
        let own = tauri::process::current_binary(&app.env())?;
        let (window, place) = match found(&file, &app) {
            Some(known) => known,
            None => {
                let dir = runtime(&app).map_err(io::Error::other)?;
                let place = start(&dir, &file, Some(json!({ "app": own, "file": file })))?;
                (join(&place)?, place)
            }
        };
        let mut first = news;
        first["key"] = place.key.into();
        first["app"] = json!(own);
        say(&window, &first)?;
        let (ear, going) = (window.try_clone()?, app.clone());
        std::thread::spawn(move || listen(going, ear));
        *held = Some(window);
        Ok(())
    };
    spawn_blocking(tell).await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())
}
/// The user does not want the icon.
#[tauri::command]
pub async fn tray_end(app: AppHandle) {
    let end = move || {
        let known = app.state::<Tray>().0.lock().ok().and_then(|mut held| held.take());
        if let Some(window) = known {
            let _ = say(&window, &json!({ "quit": true }));
        } else if let Some((window, place)) = file().and_then(|file| found(&file, &app)) {
            let _ = say(&window, &json!({ "key": place.key, "quit": true }));
        }
    };
    let _ = spawn_blocking(end).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_click_can_mean_a_session_or_only_the_window() {
        assert_eq!(wish(r#"{"show":null}"#).unwrap().show, Some(None));
        assert_eq!(wish(r#"{"show":"a7"}"#).unwrap().show, Some(Some("a7".into())));
        let end = wish(r#"{"quit":true}"#).unwrap();
        assert!(end.quit && end.show.is_none());
        assert!(wish("nonsense").is_none());
    }
    #[test]
    fn only_an_older_icon_makes_room() {
        // The app compares versions. Here a number is enough: as a text, 9 would be more than 16.
        assert!(older("9", &16) && older("nonsense", &16));
        assert!(!older("16", &16) && !older("17", &16));
    }
}
