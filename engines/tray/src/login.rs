//! Registers the tray helper for automatic startup and remembers what to show at login.
use crate::{desk::Words, own_dir, own_program, Start};
use serde::{Deserialize, Serialize};
use std::{
    env, fs, io,
    path::{Path, PathBuf},
};

/// What it needs without a window that would tell it.
#[derive(Serialize, Deserialize)]
pub struct Kept {
    pub app: PathBuf,
    /// A window that has the icon turned off never sends a menu.
    pub words: Option<Words>,
    pub notify: bool,
    /// The first version of this file always meant an icon alone at login.
    #[serde(default = "yes")]
    pub login: bool,
    /// Old files could have `mini: false` even though login always started just the icon.
    #[serde(default = "yes", rename = "iconOnly")]
    pub icon_only: bool,
}
fn yes() -> bool {
    true
}
fn kept(place: &Path) -> PathBuf {
    place.with_file_name("tray-start.json")
}
pub fn read(place: &Path) -> Option<Kept> {
    serde_json::from_slice(&fs::read(kept(place)).ok()?).ok()
}

/// A second copy or a test has a home of its own, and must not change what the user has.
fn guest() -> bool {
    env::var_os("FLEDGENT_HOME").is_some_and(|dir| !dir.is_empty())
}
/// The app is about to be removed. Another copy of it keeps what it has.
pub fn leave() -> Option<()> {
    let place = crate::desk::place()?;
    let app = read(&place)?.app;
    own_dir()?.starts_with(app.parent()?).then(|| forget(&place).ok())?
}
pub fn forget(place: &Path) -> io::Result<()> {
    let _ = fs::remove_file(kept(place));
    if guest() { Ok(()) } else { system::forget() }
}
/// Does what the user has chosen, and changes only what is different. A choice that this window does not
/// know stays as it is, because another one can have it.
pub fn keep(
    start: &Start,
    words: Option<&Words>,
    notify: bool,
    login: Option<bool>,
    icon_only: Option<bool>,
) -> io::Result<()> {
    let (file, old) = (kept(&start.file), read(&start.file));
    let kept = Kept {
        app: start.app.clone(),
        words: words.cloned(),
        notify,
        login: login.unwrap_or(old.as_ref().is_some_and(|old| old.login)),
        icon_only: icon_only.unwrap_or(old.is_none_or(|old| old.icon_only)),
    };
    if kept.login {
        let text = serde_json::to_string(&kept)?;
        if fs::read_to_string(&file).ok().as_deref() != Some(&text) {
            fs::write(&file, text)?;
        }
    } else {
        let _ = fs::remove_file(&file);
    }
    match login {
        Some(on) if !guest() && on => system::keep(&own_program().ok_or(io::ErrorKind::NotFound)?),
        Some(false) if !guest() => system::forget(),
        _ => Ok(()),
    }
}

#[cfg(windows)]
mod system {
    use std::{io, os::windows::ffi::OsStrExt, path::Path, ptr::null_mut};
    use windows_sys::Win32::System::Registry::*;

    const PLACE: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    const NAME: &str = "Fledgent";
    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain([0]).collect()
    }
    fn told(code: u32) -> io::Result<()> {
        if code == 0 { Ok(()) } else { Err(io::Error::from_raw_os_error(code as i32)) }
    }
    /// Somebody who turns it off in the Task Manager keeps that. Windows has another list for it.
    pub fn keep(program: &Path) -> io::Result<()> {
        let quote = || [u16::from(b'"')].into_iter();
        let path = quote().chain(program.as_os_str().encode_wide()).chain(quote());
        let line: Vec<u16> = path.chain(wide(" --start")).collect();
        let (place, name) = (wide(PLACE), wide(NAME));
        let size = (line.len() * 2) as u32;
        told(unsafe {
            RegSetKeyValueW(HKEY_CURRENT_USER, place.as_ptr(), name.as_ptr(), REG_SZ, line.as_ptr().cast(), size)
        })
    }
    pub fn forget() -> io::Result<()> {
        let (place, name) = (wide(PLACE), wide(NAME));
        let there = unsafe {
            let (what, none) = (RRF_RT_REG_SZ, null_mut());
            RegGetValueW(HKEY_CURRENT_USER, place.as_ptr(), name.as_ptr(), what, none, null_mut(), null_mut())
        };
        if there != 0 {
            return Ok(());
        }
        told(unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, place.as_ptr(), name.as_ptr()) })
    }
}

#[cfg(unix)]
mod system {
    use std::{env, fs, io, path::Path, path::PathBuf};

    #[cfg(target_os = "macos")]
    fn file() -> Option<PathBuf> {
        Some(env::home_dir()?.join("Library/LaunchAgents/app.fledgent.desktop.tray.plist"))
    }
    #[cfg(not(target_os = "macos"))]
    fn file() -> Option<PathBuf> {
        let dir = env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|dir| dir.is_absolute());
        Some(dir.or_else(|| Some(env::home_dir()?.join(".config")))?.join("autostart/fledgent.desktop"))
    }
    pub fn keep(program: &Path) -> io::Result<()> {
        let file = file().ok_or(io::ErrorKind::NotFound)?;
        let text = super::entry(&program.to_string_lossy());
        if fs::read_to_string(&file).ok().as_deref() == Some(&text) {
            return Ok(());
        }
        fs::create_dir_all(file.parent().ok_or(io::ErrorKind::NotFound)?)?;
        fs::write(file, text)
    }
    pub fn forget() -> io::Result<()> {
        match fs::remove_file(file().ok_or(io::ErrorKind::NotFound)?) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }
}

/// `AbandonProcessGroup`: a window that a click has opened goes on when the icon ends.
#[cfg(any(target_os = "macos", test))]
fn agent(program: &str) -> String {
    let program = program.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>app.fledgent.desktop.tray</string>
  <key>ProgramArguments</key><array><string>{program}</string><string>--start</string></array>
  <key>RunAtLoad</key><true/>
  <key>AbandonProcessGroup</key><true/>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
"#
    )
}
/// Without the program, `TryExec` makes the desktop skip it.
#[cfg(any(all(unix, not(target_os = "macos")), test))]
fn desktop(program: &str) -> String {
    let mut quoted = String::new();
    for c in program.chars() {
        match c {
            '"' | '`' | '$' => quoted.extend(['\\', '\\', c]),
            '\\' => quoted.push_str(r"\\\\"),
            '%' => quoted.push_str("%%"),
            _ => quoted.push(c),
        }
    }
    format!(
        "[Desktop Entry]\nType=Application\nName=Fledgent\nIcon=fledgent\nExec=\"{quoted}\" --start\nTryExec={}\nX-GNOME-Autostart-enabled=true\n",
        program.replace('\\', r"\\")
    )
}
#[cfg(target_os = "macos")]
use agent as entry;
#[cfg(all(unix, not(target_os = "macos")))]
use desktop as entry;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_system_gets_the_whole_path() {
        let text = agent("/Applications/A & B.app/fledgent-tray");
        assert!(text.contains("<string>/Applications/A &amp; B.app/fledgent-tray</string><string>--start</string>"));
        let text = desktop("/opt/100% $mine/fledgent-tray");
        assert!(text.contains("\nExec=\"/opt/100%% \\\\$mine/fledgent-tray\" --start\n"), "{text}");
        assert!(text.contains("\nTryExec=/opt/100% $mine/fledgent-tray\n"));
    }
    #[test]
    fn what_is_kept_can_be_read_again() {
        let dir = env::temp_dir().join(format!("fledgent-login-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let place = dir.join("tray.json");
        assert!(read(&place).is_none());
        let words = crate::tray::tests::words();
        let start = Start { app: "app".into(), file: place.clone() };
        // Nothing here chooses the start with the computer, so the system of whoever tests this stays as it is.
        let now = |login, icon_only| {
            keep(&start, Some(&words), true, login, icon_only).unwrap();
            read(&place).map(|kept| (kept.login, kept.icon_only))
        };
        assert_eq!(now(None, Some(true)), None, "the icon choice alone never enables login");
        // From the version that only knew the start with the computer.
        let old = serde_json::json!({ "app": "app", "words": words, "notify": true });
        fs::write(kept(&place), old.to_string()).unwrap();
        assert_eq!(now(None, None), Some((true, true)));
        assert_eq!(read(&place).unwrap().words, Some(words.clone()));
        let previous = serde_json::json!({ "app": "app", "words": words, "notify": true, "login": true, "mini": false });
        fs::write(kept(&place), previous.to_string()).unwrap();
        assert_eq!(now(None, None), Some((true, true)), "an upgrade keeps login quiet");
        assert_eq!(now(None, Some(false)), Some((true, false)));
        assert_eq!(now(None, None), Some((true, false)), "another window does not know the choice");
        assert_eq!(now(None, Some(true)), Some((true, true)));
        fs::remove_dir_all(dir).unwrap();
    }
}
