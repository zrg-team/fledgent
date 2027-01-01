#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        mpsc::{channel, Sender},
        Arc, Mutex,
    },
    time::SystemTime,
};
#[cfg(windows)]
use std::sync::atomic::AtomicBool;
use tauri::Manager;
mod opening;
#[cfg(windows)]
mod sight;
mod tray;
mod update;

#[tauri::command]
async fn folder() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .pick_folder()
            .map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn documents() -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        rfd::FileDialog::new()
            .add_filter("Markdown, text", &["md", "mdx", "markdown", "txt", "rst"])
            .pick_files()
            .unwrap_or_default()
            .into_iter()
            .map(|p| p.to_string_lossy().into_owned())
            .collect()
    })
    .await
    .map_err(|e| e.to_string())
}

// One JSON-lines channel keeps vault material in the memory of `fledgent-app` for the app lifetime.
// Requests are numbered, so a long scan does not hold up the others. A broken pipe
// drops the session, without replaying writes.
struct Session {
    child: Mutex<Child>,
    input: Mutex<ChildStdin>,
    /// When the program it runs was built.
    built: Option<SystemTime>,
    /// Who waits for which reply. None once the channel has closed.
    waiting: Arc<Mutex<Option<HashMap<u64, Sender<Value>>>>>,
    next: AtomicU64,
}

fn closed<E>(_: E) -> String {
    "desktopSessionClosed".to_string()
}

fn runtime(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    runtime_of(app.package_info(), &app.env())
}
/// The same before there is an app.
fn runtime_of(about: &tauri::PackageInfo, env: &tauri::Env) -> Result<PathBuf, String> {
    let dir = if cfg!(debug_assertions) {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
    } else {
        tauri::utils::platform::resource_dir(about, env).map_err(|e| e.to_string())?
    };
    Ok(plain(dir.join("runtime")))
}

/// The folder with the data, see `World::now` in `engines/app/src/home.rs`.
fn data() -> Option<PathBuf> {
    let moved = std::env::var_os("FLEDGENT_HOME").filter(|dir| !dir.is_empty()).map(PathBuf::from);
    let dir = moved.or_else(|| Some(std::env::home_dir()?.join(".fledgent")))?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir)
}

/// Tauri names the folder of an installed app in the long form of Windows, `\\?\C:\…`. Many programs
/// that are started from there can not work in such a folder.
fn plain(dir: PathBuf) -> PathBuf {
    match dir.to_str().and_then(|d| d.strip_prefix(r"\\?\")) {
        Some(short) if short.as_bytes().get(1) == Some(&b':') => short.into(),
        _ => dir,
    }
}

/// A program of ours. A development window reloads its screen after every build, so it takes the
/// programs from the same build. An older one would reject new requests.
fn program(runtime: &Path, name: &str) -> PathBuf {
    let name = format!("fledgent-{name}{}", std::env::consts::EXE_SUFFIX);
    if cfg!(debug_assertions) {
        if let Some(root) = Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(3) {
            let file = root.join("dist").join(&name);
            if file.is_file() {
                return file;
            }
        }
    }
    runtime.join(name)
}

fn built(file: &Path) -> Option<SystemTime> {
    std::fs::metadata(file).ok()?.modified().ok()
}

impl Session {
    /// Whether a newer build is complete. Always false in an installed app.
    fn outdated(&self, app: &tauri::AppHandle) -> bool {
        if !cfg!(debug_assertions) {
            return false;
        }
        let now = runtime(app).ok().and_then(|dir| built(&program(&dir, "app")));
        now.is_some_and(|at| {
            self.built != Some(at) && at.elapsed().is_ok_and(|age| age.as_secs() >= 2)
        })
    }

    fn start(app: &tauri::AppHandle) -> Result<Self, String> {
        let dir = runtime(app)?;
        let file = program(&dir, "app");
        let mut cmd = Command::new(&file);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let mut child = cmd
            .current_dir(&dir)
            .arg("--session")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        let input = child.stdin.take().ok_or("desktopSessionMissing")?;
        let output = BufReader::new(child.stdout.take().ok_or("stdout")?);
        let waiting = Arc::new(Mutex::new(Some(HashMap::<u64, Sender<Value>>::new())));
        let inbox = waiting.clone();
        std::thread::spawn(move || {
            for line in output.lines() {
                let Ok(mut row) = line.map_err(closed).and_then(|l| {
                    serde_json::from_str::<Value>(&l).map_err(closed)
                }) else {
                    break;
                };
                let Ok(mut open) = inbox.lock() else { break };
                let call = row["call"].as_u64();
                if let Some(reply) = call.and_then(|n| open.as_mut()?.remove(&n)) {
                    let _ = reply.send(row["reply"].take());
                }
            }
            // Dropping the senders ends every request that is still waiting.
            if let Ok(mut open) = inbox.lock() {
                *open = None;
            }
        });
        Ok(Self {
            child: Mutex::new(child),
            input: Mutex::new(input),
            built: built(&file),
            waiting,
            next: AtomicU64::new(1),
        })
    }

    fn exchange(&self, message: Value) -> Result<Value, String> {
        let call = self.next.fetch_add(1, Ordering::Relaxed);
        let (send, receive) = channel();
        self.waiting.lock().map_err(closed)?.as_mut().ok_or(()).map_err(closed)?.insert(call, send);
        let line = json!({ "call": call, "message": message }).to_string() + "\n";
        self.input.lock().map_err(closed)?.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
        receive.recv().map_err(closed)
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        if let Ok(child) = self.child.get_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

type Slot = Mutex<Option<Arc<Session>>>;

#[tauri::command]
async fn request(app: tauri::AppHandle, message: Value) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Slot>();
        // Hold the slot only to find the session, never while waiting for a reply.
        let session = {
            let mut slot = state.lock().map_err(|_| "desktopSessionFailed".to_string())?;
            // Requests that still run keep the old program until they end.
            slot.take_if(|open| open.outdated(&app));
            match slot.as_ref() {
                Some(open) => open.clone(),
                None => slot.insert(Arc::new(Session::start(&app)?)).clone(),
            }
        };
        let result = session.exchange(message);
        if result.is_err() {
            if let Ok(mut slot) = state.lock() {
                if slot.as_ref().is_some_and(|open| Arc::ptr_eq(open, &session)) {
                    *slot = None;
                }
            }
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

/// A minimized window lets go of what it needs only to be seen. Nobody else tells the page, which
/// would go on asking for news and drawing.
#[cfg(windows)]
fn rest(window: &tauri::Window, resting: &AtomicBool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW as LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL as NORMAL,
    };
    use windows_core::Interface;
    let rests = window.is_minimized().unwrap_or(false);
    if resting.swap(rests, Ordering::Relaxed) == rests {
        return;
    }
    let Some(view) = window.app_handle().get_webview_window(window.label()) else { return };
    let _ = view.with_webview(move |view| unsafe {
        let controller = view.controller();
        let _ = controller.SetIsVisible(!rests);
        // Older versions of the browser do not know this one. Then it only stops drawing.
        if let Ok(page) = controller.CoreWebView2().and_then(|v| v.cast::<ICoreWebView2_19>()) {
            let _ = page.SetMemoryUsageTargetLevel(if rests { LOW } else { NORMAL });
        }
    });
}

fn main() {
    let mut context = tauri::generate_context!();
    // The end of a development window would also end `tauri dev`.
    if !cfg!(debug_assertions) && tray::instead(context.package_info()) {
        return;
    }
    if let Some(window) = context.config_mut().app.windows.first_mut() {
        opening::dress(window);
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(update::Updates::default())
        .manage(tray::Tray::default())
        .manage(Slot::new(None));
    #[cfg(windows)]
    let app = {
        let resting = AtomicBool::new(false);
        let tell = |app: &tauri::AppHandle, news| {
            if let Some(sight) = app.try_state::<Sender<sight::News>>() {
                let _ = sight.send(news);
            }
        };
        app.setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                opening::settle(&window);
                app.manage(sight::watch(window));
            }
            Ok(())
        })
        .on_page_load(move |view, _| tell(view.app_handle(), sight::News::Loaded))
        .on_window_event(move |window, event| match event {
            tauri::WindowEvent::Resized(_) => rest(window, &resting),
            tauri::WindowEvent::Focused(on) => tell(window.app_handle(), sight::News::Focus(*on)),
            _ => {}
        })
    };
    #[cfg(not(windows))]
    let app = app.setup(|app| {
        if let Some(window) = app.get_webview_window("main") {
            opening::settle(&window);
        }
        Ok(())
    });
    let app = app
        .invoke_handler(tauri::generate_handler![
            request,
            folder,
            documents,
            opening::drawn,
            opening::theme,
            tray::tray_tell,
            tray::tray_end,
            update::update_state,
            update::update_look,
            update::update_load,
            update::update_place
        ])
        .build(context)
        .expect("Fledgent desktop");
    // The first answer is there before the page asks for it. When it fails, the first request tries
    // again and tells the page why.
    let early = app.handle().clone();
    std::thread::spawn(move || {
        if let Ok(mut slot) = early.state::<Slot>().lock() {
            if slot.is_none() {
                *slot = Session::start(&early).ok().map(Arc::new);
            }
        }
    });
    #[cfg(feature = "trial")]
    update::trial(app.handle().clone());
    app.run(|_, _| {});
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn programs_get_a_folder_that_they_can_use() {
        for (from, to) in [
            (r"\\?\C:\Program Files\Fledgent\runtime", r"C:\Program Files\Fledgent\runtime"),
            (r"\\?\UNC\server\apps\runtime", r"\\?\UNC\server\apps\runtime"),
            (r"C:\Fledgent\runtime", r"C:\Fledgent\runtime"),
            ("/usr/lib/Fledgent/runtime", "/usr/lib/Fledgent/runtime"),
        ] {
            assert_eq!(plain(from.into()), PathBuf::from(to));
        }
    }
}
